import test from "node:test";
import assert from "node:assert/strict";
import {
  mergeDepartamentosSinDuplicados,
  getDefaultTiposConsumo,
  getDefaultResponsables,
  ensureLicIrisAybarPresent,
  getPersonalPorDepartamento,
  getResponsablesTitularesPorDepartamento,
  registrarNuevoResponsableRapido,
  validarRelacionResponsableDepartamento,
  validateConsumoOperation,
  procesarConsumoEnMemoria,
  calcularResumenPorDepartamento,
  agregarNotaCorreccionConsumo,
  mergeResponsablesLists,
  buscarDepartamentosInteligente,
  crearDepartamentoSinDuplicados,
  renombrarDepartamentoYAsociaciones,
  withFirestoreTimeout,
  getEffectivePhysicalStock,
  getEffectiveLotAvailableStock
} from "./consumosUtils";
import {
  Producto,
  RegistroConsumo,
  Usuario,
  getModulePermission,
  canUserEditModule,
  isModuleViewOnly
} from "../types";

function createMockInventory(): Producto[] {
  return [
    {
      codigo: "MED-001",
      nombre: "Paracetamol 500mg Tabletas",
      descripcion: "Analgésico y antipirético",
      updatedAt: 1700000000000,
      lotes: [
        {
          id: "lote-1a",
          numeroLote: "L2026-A",
          fechaVencimiento: "2027-06-30",
          cantidad: 100,
          cantidadF: 100,
          precio: 12.5
        },
        {
          id: "lote-1b",
          numeroLote: "L2026-B",
          fechaVencimiento: "2027-12-31",
          cantidad: 50,
          cantidadF: 50,
          precio: 12.5
        }
      ]
    },
    {
      codigo: "QUIR-010",
      nombre: "Guantes Quirúrgicos Estériles Talla M",
      descripcion: "Guantes de látex estériles",
      updatedAt: 1700000000000,
      lotes: [
        {
          id: "lote-2a",
          numeroLote: "GQ-990",
          fechaVencimiento: "2028-01-15",
          cantidad: 40,
          cantidadF: 40,
          precio: 45
        }
      ]
    }
  ];
}

test("1. Existencia del registro inicial de prueba 'Lic. Iris Aybar' asociado a un departamento y fusión sin duplicados", () => {
  const departamentos = mergeDepartamentosSinDuplicados([
    { id: "d1", nombre: "Enfermería", activo: true, createdAt: 1700000000000 },
    { id: "d2", nombre: "Laboratorio", activo: true, createdAt: 1700000000000 }
  ]);

  const nombres = departamentos.map((d) => d.nombre);
  assert.ok(nombres.includes("Farmacia"), "Debe incluir Farmacia");
  assert.ok(nombres.includes("Laboratorio"), "Debe incluir Laboratorio");
  assert.ok(nombres.includes("Enfermería"), "Debe incluir Enfermería");
  assert.ok(nombres.includes("Administración"), "Debe incluir Administración");
  assert.ok(nombres.includes("Emergencia"), "Debe incluir Emergencia");

  const enfermeriaCount = departamentos.filter((d) => d.nombre.toLowerCase() === "enfermería").length;
  assert.equal(enfermeriaCount, 1, "No debe duplicar departamentos existentes");

  const responsables = ensureLicIrisAybarPresent(getDefaultResponsables("sede-central"), "sede-central");
  const licIris = responsables.find((r) => r.nombre === "Lic. Iris Aybar");

  assert.ok(licIris, "Debe existir el registro inicial 'Lic. Iris Aybar'");
  assert.equal(licIris.departamentoNombre, "Enfermería", "Lic. Iris Aybar debe estar asociada al departamento Enfermería");
  assert.equal(licIris.activo, true, "Lic. Iris Aybar debe estar activa por defecto");
});

test("2. Creación de un nuevo responsable desde el botón 'Nuevo' y asociación correcta con su departamento", async () => {
  const iniciales = getDefaultResponsables("sede-central");

  const creacion = await registrarNuevoResponsableRapido({
    nombre: "Dr. Carlos Méndez",
    cargo: "Coordinador de Laboratorio",
    departamentoId: "dept-laboratorio",
    departamentoNombre: "Laboratorio",
    telefono: "809-555-0144",
    sedeId: "sede-central",
    existingResponsables: iniciales
  });

  assert.equal(creacion.exito, true);
  assert.ok(creacion.responsable);
  assert.equal(creacion.responsable.nombre, "Dr. Carlos Méndez");
  assert.equal(creacion.responsable.departamentoNombre, "Laboratorio");

  // Intentar duplicar el mismo responsable en el mismo departamento debe ser rechazado
  const duplicado = await registrarNuevoResponsableRapido({
    nombre: "Dr. Carlos Méndez",
    departamentoId: "dept-laboratorio",
    departamentoNombre: "Laboratorio",
    sedeId: "sede-central",
    existingResponsables: creacion.listaActualizada
  });
  assert.equal(duplicado.exito, false);
});

test("3. Validación de relación departamento-responsable y asignación especial por Administrador", () => {
  const responsables = getDefaultResponsables("sede-central");
  const licIris = responsables.find((r) => r.nombre === "Lic. Iris Aybar")!;

  // Coincidencia válida (Enfermería)
  const validMatch = validarRelacionResponsableDepartamento({
    responsable: licIris,
    departamentoNombre: "Enfermería",
    esAdmin: false
  });
  assert.equal(validMatch.valido, true);

  // Departamento distinto sin autorización especial -> inválido
  const mismatch = validarRelacionResponsableDepartamento({
    responsable: licIris,
    departamentoNombre: "Laboratorio",
    esAdmin: false
  });
  assert.equal(mismatch.valido, false);

  // Departamento distinto CON asignación especial de Administrador -> válido
  const adminOverride = validarRelacionResponsableDepartamento({
    responsable: licIris,
    departamentoNombre: "Laboratorio",
    esAdmin: true,
    asignacionEspecialAdmin: true
  });
  assert.equal(adminOverride.valido, true);
});

test("4. Registro de consumo Interno y descuento exacto del inventario", () => {
  const inventory = createMockInventory();
  const responsables = getDefaultResponsables("sede-central");
  const tipos = getDefaultTiposConsumo("sede-central");
  const licIris = responsables.find((r) => r.nombre === "Lic. Iris Aybar")!;
  const tipoInterno = tipos.find((t) => t.categoria === "Interno")!;

  const result = procesarConsumoEnMemoria({
    sedeId: "sede-central",
    sedeNombre: "Hospital Central",
    departamentoId: licIris.departamentoId,
    departamentoNombre: "Enfermería",
    responsable: licIris,
    tipoConsumo: tipoInterno,
    catalogId: "meds",
    catalogNombre: "Medicamentos",
    fecha: "2026-11-19",
    observaciones: "Entrega de turno matutino",
    usuarioRegistro: "admin_farmacia",
    productosActuales: inventory,
    consumosActuales: [],
    items: [
      {
        id: "item-1",
        productoCodigo: "MED-001",
        productoNombre: "Paracetamol 500mg Tabletas",
        catalogId: "meds",
        loteId: "lote-1a",
        numeroLote: "L2026-A",
        fechaVencimiento: "2027-06-30",
        stockDisponibleAlMomento: 100,
        stockFisicoAlMomento: 100,
        cantidadEntregada: 25,
        precioUnitario: 12.5,
        subtotal: 312.5
      }
    ]
  });

  assert.equal(result.exito, true);
  assert.ok(result.consumo);
  assert.equal(result.consumo.numeroOperacion, "CON-00001");
  assert.equal(result.consumo.categoriaConsumo, "Interno");
  assert.equal(result.consumo.responsableNombre, "Lic. Iris Aybar");

  const updatedProd = result.productosActualizados.find((p) => p.codigo === "MED-001")!;
  const updatedLote = updatedProd.lotes.find((l) => l.id === "lote-1a")!;
  assert.equal(updatedLote.cantidad, 75, "El stock del sistema debe descontar exactamente 25 unidades (100 - 25 = 75)");
  assert.equal(updatedLote.cantidadF, 75, "El stock físico debe descontar exactamente 25 unidades (100 - 25 = 75)");
  assert.equal(result.movimientosGenerados.length, 1, "Debe generar el movimiento de Salida correspondiente");
  assert.equal(result.movimientosGenerados[0].tipoMovimiento, "Salida");
});

test("5. Registro de consumo Externo y validación de destino externo", () => {
  const inventory = createMockInventory();
  const responsables = getDefaultResponsables("sede-central");
  const tipos = getDefaultTiposConsumo("sede-central");
  const licIris = responsables.find((r) => r.nombre === "Lic. Iris Aybar")!;
  const tipoExterno = tipos.find((t) => t.categoria === "Externo")!;

  // 5a. Consumo externo sin institución receptora debe fallar
  const failedExternal = procesarConsumoEnMemoria({
    sedeId: "sede-central",
    sedeNombre: "Hospital Central",
    departamentoId: licIris.departamentoId,
    departamentoNombre: "Enfermería",
    responsable: licIris,
    tipoConsumo: tipoExterno,
    destinoExternoInstitucion: "",
    destinoExternoPersona: "",
    catalogId: "quir",
    fecha: "2026-11-19",
    usuarioRegistro: "admin",
    productosActuales: inventory,
    consumosActuales: [],
    items: [
      {
        id: "item-ext-1",
        productoCodigo: "QUIR-010",
        productoNombre: "Guantes Quirúrgicos Estériles Talla M",
        catalogId: "quir",
        loteId: "lote-2a",
        numeroLote: "GQ-990",
        fechaVencimiento: "2028-01-15",
        stockDisponibleAlMomento: 40,
        stockFisicoAlMomento: 40,
        cantidadEntregada: 10
      }
    ]
  });

  assert.equal(failedExternal.exito, false, "Debe rechazar consumo Externo sin institución/destino externo");

  // 5b. Consumo externo con destino externo completo debe aprobarse
  const validExternal = procesarConsumoEnMemoria({
    sedeId: "sede-central",
    sedeNombre: "Hospital Central",
    departamentoId: licIris.departamentoId,
    departamentoNombre: "Enfermería",
    responsable: licIris,
    tipoConsumo: tipoExterno,
    destinoExternoInstitucion: "Centro Diagnóstico Municipal",
    destinoExternoPersona: "Dra. Laura Gómez",
    destinoExternoDocumento: "OF-2026-88",
    catalogId: "quir",
    fecha: "2026-11-19",
    usuarioRegistro: "admin",
    productosActuales: inventory,
    consumosActuales: [],
    items: [
      {
        id: "item-ext-2",
        productoCodigo: "QUIR-010",
        productoNombre: "Guantes Quirúrgicos Estériles Talla M",
        catalogId: "quir",
        loteId: "lote-2a",
        numeroLote: "GQ-990",
        fechaVencimiento: "2028-01-15",
        stockDisponibleAlMomento: 40,
        stockFisicoAlMomento: 40,
        cantidadEntregada: 10
      }
    ]
  });

  assert.equal(validExternal.exito, true);
  assert.equal(validExternal.consumo?.categoriaConsumo, "Externo");
  assert.equal(validExternal.consumo?.destinoExternoInstitucion, "Centro Diagnóstico Municipal");
});

test("6. Consumo con múltiples productos y rechazo cuando cantidad supera stock disponible", () => {
  const inventory = createMockInventory();
  const responsables = getDefaultResponsables("sede-central");
  const tipos = getDefaultTiposConsumo("sede-central");
  const licIris = responsables.find((r) => r.nombre === "Lic. Iris Aybar")!;
  const tipoInterno = tipos.find((t) => t.categoria === "Interno")!;

  // 6a. Múltiples productos válidos
  const multiResult = procesarConsumoEnMemoria({
    sedeId: "sede-central",
    sedeNombre: "Hospital Central",
    departamentoId: licIris.departamentoId,
    departamentoNombre: "Enfermería",
    responsable: licIris,
    tipoConsumo: tipoInterno,
    catalogId: "meds",
    fecha: "2026-11-19",
    usuarioRegistro: "admin",
    productosActuales: inventory,
    consumosActuales: [],
    items: [
      {
        id: "m1",
        productoCodigo: "MED-001",
        productoNombre: "Paracetamol 500mg Tabletas",
        catalogId: "meds",
        loteId: "lote-1a",
        numeroLote: "L2026-A",
        fechaVencimiento: "2027-06-30",
        stockDisponibleAlMomento: 100,
        stockFisicoAlMomento: 100,
        cantidadEntregada: 15
      },
      {
        id: "m2",
        productoCodigo: "QUIR-010",
        productoNombre: "Guantes Quirúrgicos Estériles Talla M",
        catalogId: "quir",
        loteId: "lote-2a",
        numeroLote: "GQ-990",
        fechaVencimiento: "2028-01-15",
        stockDisponibleAlMomento: 40,
        stockFisicoAlMomento: 40,
        cantidadEntregada: 5
      }
    ]
  });

  assert.equal(multiResult.exito, true);
  assert.equal(multiResult.consumo?.totalProductos, 2);
  assert.equal(multiResult.consumo?.totalUnidades, 20);

  // 6b. Intento de entregar más que el stock disponible (40 disponibles, pide 45)
  const overStockResult = procesarConsumoEnMemoria({
    sedeId: "sede-central",
    sedeNombre: "Hospital Central",
    departamentoId: licIris.departamentoId,
    departamentoNombre: "Enfermería",
    responsable: licIris,
    tipoConsumo: tipoInterno,
    catalogId: "quir",
    fecha: "2026-11-19",
    usuarioRegistro: "admin",
    productosActuales: inventory,
    consumosActuales: [],
    items: [
      {
        id: "over1",
        productoCodigo: "QUIR-010",
        productoNombre: "Guantes Quirúrgicos Estériles Talla M",
        catalogId: "quir",
        loteId: "lote-2a",
        numeroLote: "GQ-990",
        fechaVencimiento: "2028-01-15",
        stockDisponibleAlMomento: 40,
        stockFisicoAlMomento: 40,
        cantidadEntregada: 45
      }
    ]
  });

  assert.equal(overStockResult.exito, false, "No debe permitir entregar una cantidad superior al stock disponible");
});

test("7. Prevención de duplicados por doble clic o solicitudes simultáneas", () => {
  const inventory = createMockInventory();
  const responsables = getDefaultResponsables("sede-central");
  const tipos = getDefaultTiposConsumo("sede-central");
  const licIris = responsables.find((r) => r.nombre === "Lic. Iris Aybar")!;
  const tipoInterno = tipos.find((t) => t.categoria === "Interno")!;

  const first = procesarConsumoEnMemoria({
    sedeId: "sede-central",
    sedeNombre: "Hospital Central",
    departamentoId: licIris.departamentoId,
    departamentoNombre: "Enfermería",
    responsable: licIris,
    tipoConsumo: tipoInterno,
    catalogId: "meds",
    fecha: "2026-11-19",
    usuarioRegistro: "admin",
    productosActuales: inventory,
    consumosActuales: [],
    items: [
      {
        id: "dup1",
        productoCodigo: "MED-001",
        productoNombre: "Paracetamol 500mg Tabletas",
        catalogId: "meds",
        loteId: "lote-1a",
        numeroLote: "L2026-A",
        fechaVencimiento: "2027-06-30",
        stockDisponibleAlMomento: 100,
        stockFisicoAlMomento: 100,
        cantidadEntregada: 10
      }
    ]
  });

  assert.equal(first.exito, true);

  // Segunda solicitud idéntica inmediata (simulando doble clic en < 8 segundos)
  const duplicate = procesarConsumoEnMemoria({
    sedeId: "sede-central",
    sedeNombre: "Hospital Central",
    departamentoId: licIris.departamentoId,
    departamentoNombre: "Enfermería",
    responsable: licIris,
    tipoConsumo: tipoInterno,
    catalogId: "meds",
    fecha: "2026-11-19",
    usuarioRegistro: "admin",
    productosActuales: first.productosActualizados,
    consumosActuales: [first.consumo!],
    items: [
      {
        id: "dup1",
        productoCodigo: "MED-001",
        productoNombre: "Paracetamol 500mg Tabletas",
        catalogId: "meds",
        loteId: "lote-1a",
        numeroLote: "L2026-A",
        fechaVencimiento: "2027-06-30",
        stockDisponibleAlMomento: 90,
        stockFisicoAlMomento: 90,
        cantidadEntregada: 10
      }
    ]
  });

  assert.equal(duplicate.exito, false, "Debe bloquear el registro duplicado por doble clic");
});

test("8. Integración con Pedidos: generación automática del Consumo al entregar pedido sin descontar inventario dos veces", () => {
  const inventory = createMockInventory();
  const responsables = getDefaultResponsables("sede-central");
  const tipos = getDefaultTiposConsumo("sede-central");
  const licIris = responsables.find((r) => r.nombre === "Lic. Iris Aybar")!;
  const tipoInterno = tipos.find((t) => t.categoria === "Interno")!;

  // Cuando el pedido se procesa/entrega, el flujo de Pedidos ya descontó 20 unidades del lote-1a (quedando 80).
  const inventoryAfterOrderDelivery = structuredClone(inventory);
  inventoryAfterOrderDelivery[0].lotes[0].cantidad = 80;
  inventoryAfterOrderDelivery[0].lotes[0].cantidadF = 80;

  // El pedido entregado dispara el registro automático en Consumos con descontarInventario: false
  const orderConsumo = procesarConsumoEnMemoria({
    sedeId: "sede-central",
    sedeNombre: "Hospital Central",
    departamentoId: licIris.departamentoId,
    departamentoNombre: "Enfermería",
    responsable: licIris,
    tipoConsumo: tipoInterno,
    catalogId: "meds",
    fecha: "2026-11-19",
    usuarioRegistro: "admin",
    origenOperacion: "SOLICITUD_ORDEN",
    pedidoReferenciaId: "sol-9001",
    numeroPedidoReferencia: "SOL-1042",
    descontarInventario: false,
    productosActuales: inventoryAfterOrderDelivery,
    consumosActuales: [],
    items: [
      {
        id: "ord-item-1",
        productoCodigo: "MED-001",
        productoNombre: "Paracetamol 500mg Tabletas",
        catalogId: "meds",
        loteId: "lote-1a",
        numeroLote: "L2026-A",
        fechaVencimiento: "2027-06-30",
        stockDisponibleAlMomento: 100,
        stockFisicoAlMomento: 100,
        cantidadEntregada: 20
      }
    ]
  });

  assert.equal(orderConsumo.exito, true);
  assert.equal(orderConsumo.consumo?.origenOperacion, "SOLICITUD_ORDEN");
  assert.equal(orderConsumo.consumo?.pedidoReferenciaId, "sol-9001");
  assert.equal(orderConsumo.consumo?.numeroPedidoReferencia, "SOL-1042");

  // Verificar que el stock NO se descontó por segunda vez (sigue en 80)
  const loteAfter = orderConsumo.productosActualizados[0].lotes[0];
  assert.equal(loteAfter.cantidad, 80, "El stock no debe descontarse dos veces al integrar con Pedidos");
  assert.equal(orderConsumo.movimientosGenerados.length, 0, "No debe duplicar movimientos de inventario ya generados por el pedido");
});

test("9. Consistencia del Resumen por Departamento, Responsable e Interno vs Externo y notas de auditoría", async () => {
  const sampleConsumos: RegistroConsumo[] = [
    {
      id: "c1",
      numeroOperacion: "CON-00001",
      sedeId: "sede-central",
      sedeNombre: "Hospital Central",
      fecha: "2026-11-18",
      hora: "09:30",
      timestamp: 1731900000000,
      departamentoId: "dept-enfermeria",
      departamentoNombre: "Enfermería",
      responsableId: "resp-iris",
      responsableNombre: "Lic. Iris Aybar",
      tipoConsumoId: "tipo-interno",
      tipoConsumoNombre: "Interno",
      categoriaConsumo: "Interno",
      catalogId: "meds",
      items: [
        {
          id: "i1",
          productoCodigo: "MED-001",
          productoNombre: "Paracetamol 500mg Tabletas",
          catalogId: "meds",
          loteId: "lote-1a",
          numeroLote: "L2026-A",
          fechaVencimiento: "2027-06-30",
          stockDisponibleAlMomento: 100,
          stockFisicoAlMomento: 100,
          cantidadEntregada: 30,
          precioUnitario: 10,
          subtotal: 300
        }
      ],
      totalProductos: 1,
      totalUnidades: 30,
      costoTotalEstimado: 300,
      usuarioRegistro: "admin",
      origenOperacion: "DIRECTO",
      estado: "CONFIRMADO"
    },
    {
      id: "c2",
      numeroOperacion: "CON-00002",
      sedeId: "sede-central",
      sedeNombre: "Hospital Central",
      fecha: "2026-11-19",
      hora: "14:15",
      timestamp: 1731980000000,
      departamentoId: "dept-enfermeria",
      departamentoNombre: "Enfermería",
      responsableId: "resp-iris",
      responsableNombre: "Lic. Iris Aybar",
      tipoConsumoId: "tipo-externo",
      tipoConsumoNombre: "Externo",
      categoriaConsumo: "Externo",
      destinoExternoInstitucion: "Hospital Regional",
      catalogId: "meds",
      items: [
        {
          id: "i2",
          productoCodigo: "MED-001",
          productoNombre: "Paracetamol 500mg Tabletas",
          catalogId: "meds",
          loteId: "lote-1a",
          numeroLote: "L2026-A",
          fechaVencimiento: "2027-06-30",
          stockDisponibleAlMomento: 70,
          stockFisicoAlMomento: 70,
          cantidadEntregada: 10,
          precioUnitario: 10,
          subtotal: 100
        }
      ],
      totalProductos: 1,
      totalUnidades: 10,
      costoTotalEstimado: 100,
      usuarioRegistro: "admin",
      origenOperacion: "PEDIDO_ALMACEN",
      numeroPedidoReferencia: "PED-001",
      estado: "CONFIRMADO"
    }
  ];

  const stats = calcularResumenPorDepartamento(sampleConsumos);
  assert.equal(stats.resumenDepartamentos.length, 1);
  assert.equal(stats.resumenDepartamentos[0].departamentoNombre, "Enfermería");
  assert.equal(stats.resumenDepartamentos[0].totalOperaciones, 2);
  assert.equal(stats.resumenDepartamentos[0].totalUnidades, 40);
  assert.equal(stats.resumenDepartamentos[0].operacionesInternas, 1);
  assert.equal(stats.resumenDepartamentos[0].unidadesInternas, 30);
  assert.equal(stats.resumenDepartamentos[0].operacionesExternas, 1);
  assert.equal(stats.resumenDepartamentos[0].unidadesExternas, 10);
  assert.equal(stats.resumenDepartamentos[0].consumoPorResponsable[0].responsableNombre, "Lic. Iris Aybar");
  assert.equal(stats.resumenDepartamentos[0].consumoPorResponsable[0].totalUnidades, 40);

  // Verificar trazabilidad de nota de corrección sin alterar silenciosamente el consumo confirmado
  const corr = await agregarNotaCorreccionConsumo({
    consumoId: "c1",
    motivo: "Ajuste documental en número de oficio interno autorizado por Dirección",
    usuario: "admin",
    sedeId: "sede-central",
    consumosActuales: sampleConsumos
  });
  assert.equal(corr.exito, true);
  assert.equal(corr.consumoActualizado?.estado, "CORREGIDO");
  assert.equal(corr.consumoActualizado?.historialCorrecciones?.length, 1);
  assert.equal(corr.consumoActualizado?.totalUnidades, 30, "Las unidades entregadas originales se mantienen auditables");
});

test("10. Gestión de subalternos por departamento, relación con su responsable y filtrado estricto por departamento", async () => {
  let lista = getDefaultResponsables("sede-central"); // Lic. Iris Aybar (Responsable de Enfermería)

  // 1. Crear un subalterno en Enfermería (checkbox 'Es subalterno' = true)
  const sub1 = await registrarNuevoResponsableRapido({
    nombre: "Aux. Pedro Santana",
    departamentoNombre: "Enfermería",
    cargo: "Auxiliar de Enfermería",
    esSubalterno: true,
    sedeId: "sede-central",
    existingResponsables: lista
  });

  assert.equal(sub1.exito, true);
  assert.ok(sub1.responsable);
  assert.equal(sub1.responsable.esSubalterno, true);
  assert.equal(sub1.responsable.departamentoNombre, "Enfermería");
  assert.equal(sub1.responsable.responsableSuperiorNombre, "Lic. Iris Aybar", "El subalterno debe quedar asociado automáticamente a Lic. Iris Aybar");
  lista = sub1.listaActualizada;

  // 2. Crear un segundo subalterno en Enfermería
  const sub2 = await registrarNuevoResponsableRapido({
    nombre: "Enf. Luisa Fernández",
    departamentoNombre: "Enfermería",
    esSubalterno: true,
    sedeId: "sede-central",
    existingResponsables: lista
  });
  assert.equal(sub2.exito, true);
  lista = sub2.listaActualizada;

  // 3. Crear un responsable titular y un subalterno en Laboratorio
  const respLab = await registrarNuevoResponsableRapido({
    nombre: "Lic. Roberto Díaz",
    departamentoNombre: "Laboratorio",
    esSubalterno: false,
    sedeId: "sede-central",
    existingResponsables: lista
  });
  assert.equal(respLab.exito, true);
  assert.equal(respLab.responsable?.esSubalterno, false);
  lista = respLab.listaActualizada;

  const subLab = await registrarNuevoResponsableRapido({
    nombre: "Téc. Ana Marte",
    departamentoNombre: "Laboratorio",
    esSubalterno: true,
    sedeId: "sede-central",
    existingResponsables: lista
  });
  assert.equal(subLab.exito, true);
  assert.equal(subLab.responsable?.responsableSuperiorNombre, "Lic. Roberto Díaz");
  lista = subLab.listaActualizada;

  // 4. Al seleccionar el departamento 'Enfermería', solo deben aparecer Lic. Iris Aybar y sus 2 subalternos (ninguno de Laboratorio)
  const personalEnfermeria = getPersonalPorDepartamento(lista, "Enfermería");
  assert.equal(personalEnfermeria.length, 3, "Enfermería debe tener 1 responsable y 2 subalternos");
  assert.equal(personalEnfermeria[0].nombre, "Lic. Iris Aybar", "El responsable titular debe listarse primero");
  assert.equal(
    personalEnfermeria.some((p) => p.departamentoNombre !== "Enfermería"),
    false,
    "No deben aparecer responsables ni subalternos de otros departamentos"
  );

  // 5. Al seleccionar el departamento 'Laboratorio', solo deben aparecer Lic. Roberto Díaz y Téc. Ana Marte
  const personalLaboratorio = getPersonalPorDepartamento(lista, "Laboratorio");
  assert.equal(personalLaboratorio.length, 2);
  assert.equal(personalLaboratorio[0].nombre, "Lic. Roberto Díaz");
  assert.equal(personalLaboratorio[1].nombre, "Téc. Ana Marte");

  // 6. getResponsablesTitularesPorDepartamento solo devuelve al responsable titular
  const titularesEnf = getResponsablesTitularesPorDepartamento(lista, "Enfermería");
  assert.equal(titularesEnf.length, 1);
  assert.equal(titularesEnf[0].nombre, "Lic. Iris Aybar");

  // 7. Ningún objeto responsable o subalterno debe tener valores 'undefined' (para evitar fallo de setDoc en Firestore)
  for (const r of lista) {
    for (const [k, v] of Object.entries(r)) {
      assert.notEqual(v, undefined, `El campo ${k} en ${r.nombre} no puede ser undefined para Firestore`);
    }
  }

  // 8. Al salir y volver a entrar al módulo de Consumos, incluso si Firestore devuelve inicialmente una lista anterior, mergeResponsablesLists conserva todos los responsables y subalternos creados
  const staleFirestoreList = getDefaultResponsables("sede-central");
  const mergedOnRemount = mergeResponsablesLists(staleFirestoreList, lista, "sede-central");
  const labPersonalAfterRemount = getPersonalPorDepartamento(mergedOnRemount, "Laboratorio");
  assert.equal(labPersonalAfterRemount.length, 2, "Debe conservar el responsable y subalterno de Laboratorio al volver a entrar");
  assert.equal(labPersonalAfterRemount[0].nombre, "Lic. Roberto Díaz");
  assert.equal(labPersonalAfterRemount[1].nombre, "Téc. Ana Marte");
});

test("11. Buscador inteligente de departamentos: coincidencias parciales, sin distinción de acentos ni mayúsculas", () => {
  const departamentos = mergeDepartamentosSinDuplicados([
    { id: "d1", nombre: "Administración", activo: true, createdAt: 1700000000000 },
    { id: "d2", nombre: "Enfermería", activo: true, createdAt: 1700000000000 },
    { id: "d3", nombre: "Almacén y Suministro", activo: true, createdAt: 1700000000000 },
    { id: "d4", nombre: "Unidad de Cuidados Intensivos", activo: true, createdAt: 1700000000000 }
  ]);

  // 1. Sin acento ("Administracion" debe encontrar "Administración")
  const resSinAcento = buscarDepartamentosInteligente(departamentos, "Administracion");
  assert.equal(resSinAcento.length, 1);
  assert.equal(resSinAcento[0].nombre, "Administración");

  // 2. Solo algunas letras ("adm", "ADMI", "cion")
  assert.equal(buscarDepartamentosInteligente(departamentos, "adm")[0]?.nombre, "Administración");
  assert.equal(buscarDepartamentosInteligente(departamentos, "ADMI")[0]?.nombre, "Administración");
  assert.equal(buscarDepartamentosInteligente(departamentos, "cion")[0]?.nombre, "Administración");

  // 3. Enfermería sin acento y parcial ("enfermeria", "enf", "meria")
  assert.equal(buscarDepartamentosInteligente(departamentos, "enfermeria")[0]?.nombre, "Enfermería");
  assert.equal(buscarDepartamentosInteligente(departamentos, "enf")[0]?.nombre, "Enfermería");
  assert.equal(buscarDepartamentosInteligente(departamentos, "meria")[0]?.nombre, "Enfermería");

  // 4. Búsqueda multi-palabra parcial ("cuidados int", "almacen sum")
  assert.equal(
    buscarDepartamentosInteligente(departamentos, "cuidados int")[0]?.nombre,
    "Unidad de Cuidados Intensivos"
  );
  assert.equal(
    buscarDepartamentosInteligente(departamentos, "almacen sum")[0]?.nombre,
    "Almacen"
  );
});

test("12. Eliminación total de departamentos duplicados (mayúsculas/minúsculas, con o sin acentos, IDs distintos)", () => {
  const dirtyList = [
    { id: "dept-1", nombre: "emergencia", activo: true, createdAt: 1700000000000 },
    { id: "dept-emergencia", nombre: "Emergencia", activo: true, createdAt: 1700000000100 },
    { id: "dept-3", nombre: "EMERGENCIA", activo: true, createdAt: 1700000000200 },
    { id: "dept-4", nombre: "enfermeria", activo: true, createdAt: 1700000000300 },
    { id: "dept-5", nombre: "Enfermería", activo: true, createdAt: 1700000000400 },
    { id: "dept-6", nombre: "rayos x", activo: true, createdAt: 1700000000500 },
    { id: "dept-7", nombre: "Rayos X", activo: true, createdAt: 1700000000600 },
    { id: "dept-8", nombre: "administracion", activo: true, createdAt: 1700000000700 }
  ];

  const merged = mergeDepartamentosSinDuplicados(
    dirtyList,
    ["emergencia", "Emergencia", "rayos x", "Rayos x", "Administración"]
  );

  const countByNorm = (norm: string) =>
    merged.filter((d) => d.nombre.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "") === norm).length;

  assert.equal(countByNorm("emergencia"), 1, "Emergencia no debe duplicarse aunque exista en minúscula y mayúscula");
  assert.equal(countByNorm("enfermeria"), 1, "Enfermería no debe duplicarse aunque exista con y sin acento");
  assert.equal(countByNorm("rayos x"), 1, "Rayos X no debe duplicarse aunque empiece con minúscula o mayúscula");
  assert.equal(countByNorm("administracion"), 1, "Administración no debe duplicarse");

  const emergencia = merged.find((d) => d.id === "dept-emergencia");
  assert.ok(emergencia, "El ID canónico debe conservarse como dept-emergencia");
  assert.equal(emergencia.nombre, "Emergencia", "El nombre debe conservar formato capitalizado limpio");

  const rayosx = merged.find((d) => d.nombre === "Rayos X");
  assert.ok(rayosx, "Debe conservar la versión con mayúscula inicial 'Rayos X'");
  assert.equal(rayosx.id, "dept-7");
});

test("13. Unificación de variantes y plurales del usuario Ivelyn (cero duplicados entre Firestore, localStorage y lista base)", () => {
  const remoteAndLocalVariants = [
    { id: "dept-almac-n-y-suministro", nombre: "Almacén y Suministro", activo: true, createdAt: 1700000000000 },
    { id: "dept-almacen", nombre: "Almacen", activo: true, createdAt: 1700000000100 },
    { id: "dept-cirug-a-general", nombre: "Cirugía General", activo: true, createdAt: 1700000000200 },
    { id: "dept-cirujia", nombre: "Cirujia", activo: true, createdAt: 1700000000300 },
    { id: "dept-consulta-adolescente-mwxr2hn2", nombre: "Consulta Adolescente", activo: true, createdAt: 1700000000400 },
    { id: "dept-consulta-adolecentes", nombre: "Consulta Adolecentes", activo: true, createdAt: 1700000000500 },
    { id: "dept-farmacia-cl-nica", nombre: "Farmacia Clínica", activo: true, createdAt: 1700000000600 },
    { id: "dept-farmacia", nombre: "Farmacia", activo: true, createdAt: 1700000000700 },
    { id: "dept-farmacia-emergencias-mwtbd5l2", nombre: "Farmacia Emergencias", activo: true, createdAt: 1700000000800 },
    { id: "dept-farmacia-emergencia", nombre: "Farmacia Emergencia", activo: true, createdAt: 1700000000900 },
    { id: "dept-salud-mental-mx3b6ks8", nombre: "Salud mental", activo: true, createdAt: 1700000001000 },
    { id: "dept-salud-mental-consulta", nombre: "Salud Mental(Consulta)", activo: true, createdAt: 1700000001100 },
    { id: "dept-urgencias", nombre: "Urgencias", activo: true, createdAt: 1700000001200 },
    { id: "dept-emergencia", nombre: "Emergencia", activo: true, createdAt: 1700000001300 },
    { id: "dept-archiv", nombre: "archiv", activo: true, createdAt: 1700000001400 },
    { id: "dept-archivo", nombre: "Archivo", activo: true, createdAt: 1700000001500 },
    { id: "dept-cocina-lower", nombre: "cocina", activo: true, createdAt: 1700000001600 },
    { id: "dept-cocina", nombre: "Cocina", activo: true, createdAt: 1700000001700 }
  ];

  const merged = mergeDepartamentosSinDuplicados(remoteAndLocalVariants);

  // Ninguno de los nombres duplicados/variantes antiguos debe coexistir como segundo ítem
  assert.equal(merged.filter((d) => d.nombre.toLowerCase().includes("almac")).length, 1);
  assert.equal(merged.filter((d) => d.nombre.toLowerCase().includes("ciru")).length, 1);
  assert.equal(merged.filter((d) => d.nombre.toLowerCase().includes("adole")).length, 1);
  assert.equal(merged.filter((d) => d.nombre === "Farmacia" || d.nombre === "Farmacia Clínica").length, 1);
  assert.equal(merged.filter((d) => d.nombre.toLowerCase().includes("farmacia emergencia")).length, 1);
  assert.equal(merged.filter((d) => d.nombre.toLowerCase().includes("salud mental") && !d.nombre.toLowerCase().includes("sala")).length, 1);
  assert.equal(merged.filter((d) => d.nombre === "Emergencia" || d.nombre === "Urgencias").length, 1);
  assert.equal(merged.filter((d) => d.nombre.toLowerCase().startsWith("archiv")).length, 1);
  assert.equal(merged.filter((d) => d.nombre.toLowerCase() === "cocina").length, 1);

  // Verificar que los responsables registrados bajo variantes antiguas se resuelven bajo el departamento canónico
  const responsablesVariantes = [
    {
      id: "r1",
      nombre: "Lic. Elicia Melia Luciano",
      cargo: "Responsable",
      departamentoId: "dept-farmacia-emergencias-mwtbd5l2",
      departamentoNombre: "Farmacia Emergencias",
      sedeId: "sede-1",
      activo: true,
      createdAt: 1700000000000
    },
    {
      id: "r2",
      nombre: "Hilda",
      cargo: "Responsable",
      departamentoId: "dept-archiv",
      departamentoNombre: "archiv",
      sedeId: "sede-1",
      activo: true,
      createdAt: 1700000000000
    },
    {
      id: "r3",
      nombre: "Micaela",
      cargo: "Responsable",
      departamentoId: "dept-salud-mental",
      departamentoNombre: "salud mental",
      sedeId: "sede-1",
      activo: true,
      createdAt: 1700000000000
    }
  ];

  assert.equal(
    getPersonalPorDepartamento(responsablesVariantes, "Farmacia Emergencia")[0]?.nombre,
    "Lic. Elicia Melia Luciano"
  );
  assert.equal(
    getPersonalPorDepartamento(responsablesVariantes, "Archivo")[0]?.nombre,
    "Hilda"
  );
  assert.equal(
    getPersonalPorDepartamento(responsablesVariantes, "Salud Mental(Consulta)")[0]?.nombre,
    "Micaela"
  );
});

test("14. Creación, edición y renombrado de departamentos manteniendo la relación intacta con sus responsables y subalternos", async () => {
  const deptsIniciales = mergeDepartamentosSinDuplicados([]);
  const respIniciales = getDefaultResponsables("sede-central");

  // 1. Crear un departamento nuevo ("Unidad de Hemodiálisis")
  const nuevoDeptRes = await crearDepartamentoSinDuplicados({
    nombre: "Unidad de Hemodiálisis",
    existingDepartamentos: deptsIniciales,
    sedeId: "sede-central"
  });

  assert.equal(nuevoDeptRes.exito, true);
  assert.equal(nuevoDeptRes.yaExistia, false);
  assert.ok(nuevoDeptRes.departamento);
  assert.equal(nuevoDeptRes.departamento.nombre, "Unidad de Hemodiálisis");

  // 2. Intentar crear el mismo departamento (en minúsculas o sin acento) no debe duplicarlo
  const dupDeptRes = await crearDepartamentoSinDuplicados({
    nombre: "unidad de hemodialisis",
    existingDepartamentos: nuevoDeptRes.listaActualizada,
    sedeId: "sede-central"
  });
  assert.equal(dupDeptRes.exito, true);
  assert.equal(dupDeptRes.yaExistia, true);
  assert.equal(
    dupDeptRes.listaActualizada.filter((d) =>
      d.nombre.toLowerCase().includes("hemodi")
    ).length,
    1,
    "No debe crear un segundo departamento duplicado"
  );

  // 3. Registrar un responsable titular y un subalterno para el nuevo departamento
  const respTitular = await registrarNuevoResponsableRapido({
    nombre: "Dra. Valeria Núñez",
    departamentoNombre: nuevoDeptRes.departamento.nombre,
    cargo: "Encargada de Hemodiálisis",
    esSubalterno: false,
    sedeId: "sede-central",
    existingResponsables: respIniciales
  });
  assert.equal(respTitular.exito, true);

  const respSub = await registrarNuevoResponsableRapido({
    nombre: "Enf. Marcos Peña",
    departamentoNombre: nuevoDeptRes.departamento.nombre,
    cargo: "Enfermero Clínico",
    esSubalterno: true,
    sedeId: "sede-central",
    existingResponsables: respTitular.listaActualizada
  });
  assert.equal(respSub.exito, true);
  assert.equal(respSub.responsable?.responsableSuperiorNombre, "Dra. Valeria Núñez");

  // 4. Editar / renombrar el departamento ("Unidad de Hemodiálisis" -> "Nefrología y Hemodiálisis")
  const renameRes = await renombrarDepartamentoYAsociaciones({
    departamentoActualNombreOrId: "Unidad de Hemodiálisis",
    nuevoNombre: "Nefrología y Hemodiálisis",
    existingDepartamentos: nuevoDeptRes.listaActualizada,
    existingResponsables: respSub.listaActualizada,
    sedeId: "sede-central"
  });

  assert.equal(renameRes.exito, true);
  assert.equal(renameRes.departamento?.nombre, "Nefrología y Hemodiálisis");

  // Verificar que tanto el responsable titular como su subalterno quedaron asociados al nuevo nombre del departamento
  const personalRenombrado = getPersonalPorDepartamento(
    renameRes.listaResponsables,
    "Nefrología y Hemodiálisis"
  );
  assert.equal(personalRenombrado.length, 2, "Debe conservar sus 2 integrantes tras renombrar el departamento");
  assert.equal(personalRenombrado[0].nombre, "Dra. Valeria Núñez");
  assert.equal(personalRenombrado[1].nombre, "Enf. Marcos Peña");
});

test("15. Flujo completo de validación y ventana emergente (UserForm) al confirmar un consumo sin departamento o sin responsable", async () => {
  const inventory = createMockInventory();
  const tipos = getDefaultTiposConsumo("sede-central");
  const tipoInterno = tipos.find((t) => t.categoria === "Interno")!;
  const itemsParaConsumir = [
    {
      id: "uf-1",
      productoCodigo: "MED-001",
      productoNombre: "Paracetamol 500mg Tabletas",
      catalogId: "meds",
      loteId: "lote-1a",
      numeroLote: "L2026-A",
      fechaVencimiento: "2027-06-30",
      stockDisponibleAlMomento: 100,
      stockFisicoAlMomento: 100,
      cantidadEntregada: 12
    }
  ];

  // Escenario A: Intentar confirmar consumo con Departamento y Responsable vacíos -> Bloqueado
  const checkAmbosVacios = validateConsumoOperation({
    sedeId: "sede-central",
    departamentoNombre: "",
    responsable: null,
    tipoConsumo: tipoInterno,
    items: itemsParaConsumir,
    productosInventario: inventory
  });
  assert.equal(checkAmbosVacios.valido, false, "No debe permitir confirmar consumo sin departamento ni responsable");

  // Escenario B: Intentar confirmar consumo con Departamento seleccionado pero SIN responsable -> Bloqueado
  const checkSinResponsable = validateConsumoOperation({
    sedeId: "sede-central",
    departamentoNombre: "Odontologia",
    responsable: null,
    tipoConsumo: tipoInterno,
    items: itemsParaConsumir,
    productosInventario: inventory
  });
  assert.equal(checkSinResponsable.valido, false, "No debe permitir confirmar consumo sin responsable asignado");

  // Escenario C: Desde el UserForm emergente se crea un departamento nuevo y un responsable nuevo in-situ
  const deptCreadoEnModal = await crearDepartamentoSinDuplicados({
    nombre: "Cardiología Clínica",
    existingDepartamentos: mergeDepartamentosSinDuplicados([]),
    sedeId: "sede-central"
  });
  assert.equal(deptCreadoEnModal.exito, true);

  const respCreadoEnModal = await registrarNuevoResponsableRapido({
    nombre: "Dr. Héctor Almánzar",
    departamentoNombre: deptCreadoEnModal.departamento!.nombre,
    cargo: "Jefe de Cardiología",
    esSubalterno: false,
    sedeId: "sede-central",
    existingResponsables: getDefaultResponsables("sede-central")
  });
  assert.equal(respCreadoEnModal.exito, true);

  // Escenario D: Una vez seleccionados y validados ambos datos desde el UserForm, el consumo se confirma conservando los productos
  const consumoConfirmado = procesarConsumoEnMemoria({
    sedeId: "sede-central",
    sedeNombre: "Hospital Central",
    departamentoId: deptCreadoEnModal.departamento!.id,
    departamentoNombre: deptCreadoEnModal.departamento!.nombre,
    responsable: respCreadoEnModal.responsable!,
    tipoConsumo: tipoInterno,
    catalogId: "meds",
    fecha: "2026-11-30",
    usuarioRegistro: "admin",
    productosActuales: inventory,
    consumosActuales: [],
    items: itemsParaConsumir
  });

  assert.equal(consumoConfirmado.exito, true);
  assert.equal(consumoConfirmado.consumo?.departamentoNombre, "Cardiología Clínica");
  assert.equal(consumoConfirmado.consumo?.responsableNombre, "Dr. Héctor Almánzar");
  assert.equal(consumoConfirmado.consumo?.totalUnidades, 12);
});

test("16. Protección anti-bloqueo (withFirestoreTimeout) cuando Firestore excede cuota o tarda en responder", async () => {
  const start = Date.now();
  // Simulamos una promesa de Firestore colgada indefinidamente (como ocurre en backoff por resource-exhausted)
  const neverResolvingPromise = new Promise<void>(() => {});
  let timedOutCode = "";
  try {
    await withFirestoreTimeout(neverResolvingPromise, 120);
  } catch (err: any) {
    timedOutCode = err?.code || "error";
  }
  const elapsed = Date.now() - start;

  assert.equal(timedOutCode, "deadline-exceeded", "Debe cortar la espera con código deadline-exceeded sin bloquear la aplicación");
  assert.ok(elapsed < 1000, "Debe liberar el botón de guardado rápidamente sin quedarse en 'Guardando...'");
});

test("17. Flujo completo de salida de productos en Consumos para usuario Ivelyn y otros roles (incluyendo lotes con cantidad > 0 y cantidadF === 0 no ajustados)", () => {
  const ivelynUser: Usuario = {
    id: "user-ivelyn",
    nombre: "Lic. Ivelyn",
    usuario: "ivelyn",
    contrasenaHash: "hash",
    rol: "Administrador",
    departamento: "Almacén y Suministro",
    estado: "Activo",
    updatedAt: Date.now(),
    modulos: ["inventory", "validacion", "consumos", "carga_masiva", "solicitudes", "historial", "notificaciones", "usuarios", "configuracion"],
    // Incluso si existiera un registro antiguo con permisosModulos.consumos = "visualizar", al ser Administrador debe tener edición
    permisosModulos: {
      consumos: "visualizar"
    }
  };

  assert.equal(getModulePermission(ivelynUser, "consumos"), "editar");
  assert.equal(canUserEditModule(ivelynUser, "consumos"), true);
  assert.equal(isModuleViewOnly(ivelynUser, "consumos"), false);

  // Producto con lote importado o inicial donde cantidad = 60 pero cantidadF = 0 (aún sin conteo físico separado)
  const legacyProduct: Producto = {
    codigo: "INS-505",
    nombre: "Jeringuilla Desechable 5ml",
    descripcion: "Caja x 100 unidades",
    updatedAt: Date.now(),
    lotes: [
      {
        id: "lote-legacy-1",
        numeroLote: "JER-2026",
        fechaVencimiento: "2028-05-01",
        cantidad: 60,
        cantidadF: 0,
        precio: 8.5,
        articuloAjustado: false
      }
    ]
  };

  assert.equal(getEffectivePhysicalStock(legacyProduct.lotes[0]), 60);
  assert.equal(getEffectiveLotAvailableStock(legacyProduct.lotes[0]), 60);

  const responsables = getDefaultResponsables("principal");
  const tipos = getDefaultTiposConsumo("principal");
  const licIris = responsables.find((r) => r.nombre === "Lic. Iris Aybar")!;
  const tipoInterno = tipos.find((t) => t.categoria === "Interno")!;

  const resIvelyn = procesarConsumoEnMemoria({
    sedeId: "principal",
    sedeNombre: "Sede Principal",
    departamentoId: licIris.departamentoId,
    departamentoNombre: "Enfermería",
    responsable: licIris,
    tipoConsumo: tipoInterno,
    catalogId: "default-cat",
    catalogNombre: "Medicamentos e Insumos",
    usuarioRegistro: `${ivelynUser.nombre} (${ivelynUser.usuario})`,
    usuarioRegistroId: ivelynUser.id,
    rolUsuarioRegistro: ivelynUser.rol,
    esAdmin: true,
    productosActuales: [legacyProduct],
    consumosActuales: [],
    items: [
      {
        id: "item-ivelyn-1",
        productoCodigo: "INS-505",
        productoNombre: "Jeringuilla Desechable 5ml",
        catalogId: "default-cat",
        loteId: "lote-legacy-1",
        numeroLote: "JER-2026",
        fechaVencimiento: "2028-05-01",
        cantidadEntregada: 15,
        precioUnitario: 8.5,
        subtotal: 127.5
      }
    ]
  });

  assert.equal(resIvelyn.exito, true, "El consumo de Ivelyn debe procesarse y guardarse sin bloquearse");
  assert.ok(resIvelyn.consumo);
  assert.equal(resIvelyn.consumo.usuarioRegistro, "Lic. Ivelyn (ivelyn)");
  assert.equal(resIvelyn.productosActualizados[0].lotes[0].cantidad, 45);
  assert.equal(resIvelyn.productosActualizados[0].lotes[0].cantidadF, 45);
  assert.equal(resIvelyn.movimientosGenerados.length, 1);
  assert.equal(resIvelyn.movimientosGenerados[0].tipoMovimiento, "Salida");
  assert.equal(resIvelyn.movimientosGenerados[0].cantidad, 15);
  assert.equal(resIvelyn.movimientosGenerados[0].departamentoDestino, "Enfermería");
});


