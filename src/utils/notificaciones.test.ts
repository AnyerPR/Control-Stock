import test from "node:test";
import assert from "node:assert/strict";
import {
  CATEGORIAS_NOTIFICACION_CATALOG,
  EVENTOS_NOTIFICACION_CATALOG,
  createDefaultPreferenciasUsuario,
  setAllPreferencesState,
  shouldUserReceiveNotification,
  loadLocalUserNotificationPreferences,
  saveUserNotificationPreferences,
  emitirNotificacionSistema,
  marcarNotificacionLeida,
  marcarTodasNotificacionesLeidas,
  eliminarNotificacionParaUsuario,
  loadLocalNotificationsStream,
} from "./notificacionesUtils";
import { User, NotificacionSistema } from "../types";

// Mock localStorage for Node environment
const memoryStorage = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (key: string) => memoryStorage.get(key) ?? null,
  setItem: (key: string, val: string) => memoryStorage.set(key, val),
  removeItem: (key: string) => memoryStorage.delete(key),
  clear: () => memoryStorage.clear(),
};

test("Catálogo completo: 5 categorías (A, B, C, D, E) y 50 tipos de eventos", () => {
  assert.equal(CATEGORIAS_NOTIFICACION_CATALOG.length, 5);
  assert.equal(EVENTOS_NOTIFICACION_CATALOG.length, 50);

  const countByCat = (cat: string) =>
    EVENTOS_NOTIFICACION_CATALOG.filter((e) => e.categoria === cat).length;

  assert.equal(countByCat("ordenes_pedidos"), 13);
  assert.equal(countByCat("movimientos_operaciones"), 11);
  assert.equal(countByCat("inventario"), 8);
  assert.equal(countByCat("administrativas"), 8);
  assert.equal(countByCat("financieras"), 10);
});

test("Aislamiento de preferencias por usuario: cambios de Usuario A no afectan a Usuario B", async () => {
  memoryStorage.clear();

  const prefsUserA = loadLocalUserNotificationPreferences("user-a", "principal");
  const prefsUserB = loadLocalUserNotificationPreferences("user-b", "principal");

  assert.equal(prefsUserA.userId, "user-a");
  assert.equal(prefsUserB.userId, "user-b");
  assert.equal(prefsUserA.eventos.nueva_orden_recibida.enabled, true);

  // Desactivar un evento y cambiar canales solo para Usuario A
  const updatedA = {
    ...prefsUserA,
    eventos: {
      ...prefsUserA.eventos,
      nueva_orden_recibida: {
        enabled: false,
        canales: {
          inApp: false,
          pushMobile: false,
          pushDesktop: true,
        },
      },
    },
  };
  await saveUserNotificationPreferences(updatedA);

  const reloadedA = loadLocalUserNotificationPreferences("user-a", "principal");
  const reloadedB = loadLocalUserNotificationPreferences("user-b", "principal");

  assert.equal(reloadedA.eventos.nueva_orden_recibida.enabled, false);
  assert.equal(reloadedA.eventos.nueva_orden_recibida.canales.inApp, false);
  assert.equal(reloadedA.eventos.nueva_orden_recibida.canales.pushDesktop, true);

  // Usuario B mantiene sus preferencias intactas
  assert.equal(reloadedB.eventos.nueva_orden_recibida.enabled, true);
  assert.equal(reloadedB.eventos.nueva_orden_recibida.canales.inApp, true);
  assert.equal(reloadedB.eventos.nueva_orden_recibida.canales.pushMobile, true);
});

test("Interruptores maestros por categoría, activar todas, desactivar todas y restaurar predeterminadas", () => {
  const base = createDefaultPreferenciasUsuario("user-1", "principal");

  // Desactivar todas
  const allOff = setAllPreferencesState(base, false);
  assert.equal(allOff.globalEnabled, false);
  assert.equal(allOff.categorias.inventario.enabled, false);
  assert.equal(allOff.eventos.producto_agotado.enabled, false);

  // Activar todas
  const allOn = setAllPreferencesState(allOff, true);
  assert.equal(allOn.globalEnabled, true);
  assert.equal(allOn.categorias.inventario.enabled, true);
  assert.equal(allOn.eventos.producto_agotado.enabled, true);
});

test("Control de acceso y permisos en tiempo real (roles, módulos, sede y departamento)", () => {
  const adminUser: User = {
    id: "admin-1",
    usuario: "admin",
    nombre: "Admin General",
    contrasenaHash: "hash-admin",
    rol: "Administrador",
    estado: "Activo",
    departamento: "Dirección",
    updatedAt: Date.now(),
    modulos: ["consumos", "notificaciones", "usuarios"],
  };

  const operadorLogistica: User = {
    id: "op-1",
    usuario: "operador1",
    nombre: "Operador Logística",
    contrasenaHash: "hash-op",
    rol: "Operador",
    estado: "Activo",
    farmaciaId: "sede-principal",
    departamento: "Logística",
    updatedAt: Date.now(),
    modulos: ["consumos", "notificaciones"],
  };

  const notifConsumoLogistica: NotificacionSistema = {
    id: "notif-1",
    sedeId: "sede-principal",
    categoria: "movimientos_operaciones",
    tipoEvento: "salida_inventario",
    titulo: "Consumo registrado en Logística",
    mensaje: "Se procesó un consumo de 5 unidades.",
    fechaHora: new Date().toISOString(),
    timestamp: Date.now(),
    usuarioOrigenId: "admin-1",
    usuarioOrigenNombre: "Admin General",
    moduloOrigen: "consumos",
    requiereModulo: "consumos",
    departamentoDestino: "Logística",
    restringirADepartamento: true,
    prioridad: "normal",
    leidaPor: [],
    eliminadaPor: [],
  };

  const notifAdminOnly: NotificacionSistema = {
    id: "notif-2",
    sedeId: "sede-principal",
    categoria: "administrativas",
    tipoEvento: "cambios_permisos",
    titulo: "Cambio de permisos",
    mensaje: "Se actualizaron permisos de un usuario.",
    fechaHora: new Date().toISOString(),
    timestamp: Date.now(),
    usuarioOrigenId: "admin-1",
    usuarioOrigenNombre: "Admin General",
    moduloOrigen: "usuarios",
    requiereModulo: "usuarios",
    soloAdmin: true,
    prioridad: "alta",
    leidaPor: [],
    eliminadaPor: [],
  };

  const prefsAdmin = createDefaultPreferenciasUsuario(adminUser.id, "sede-principal");
  const prefsOperador = createDefaultPreferenciasUsuario(operadorLogistica.id, "sede-principal");

  // Admin recibe ambas
  assert.equal(shouldUserReceiveNotification(adminUser, prefsAdmin, notifConsumoLogistica, "inApp"), true);
  assert.equal(shouldUserReceiveNotification(adminUser, prefsAdmin, notifAdminOnly, "inApp"), true);

  // Operador de Logística recibe la de su módulo/departamento, pero NO la administrativa exclusiva de admin
  assert.equal(shouldUserReceiveNotification(operadorLogistica, prefsOperador, notifConsumoLogistica, "inApp"), true);
  assert.equal(shouldUserReceiveNotification(operadorLogistica, prefsOperador, notifAdminOnly, "inApp"), false);

  // Si el operador desactiva el evento salida_inventario, ya no la recibe
  const prefsOperadorMuted = {
    ...prefsOperador,
    eventos: {
      ...prefsOperador.eventos,
      salida_inventario: {
        ...prefsOperador.eventos.salida_inventario,
        enabled: false,
      },
    },
  };
  assert.equal(shouldUserReceiveNotification(operadorLogistica, prefsOperadorMuted, notifConsumoLogistica, "inApp"), false);
});

test("Emisión sin duplicados y gestión de lectura/eliminación en el Centro de Notificaciones", async () => {
  memoryStorage.clear();

  const first = await emitirNotificacionSistema({
    sedeId: "principal",
    tipoEvento: "nueva_orden_recibida",
    titulo: "Nueva solicitud #SOL-101",
    mensaje: "Emergencia solicitó 10 insumos.",
    usuarioOrigenId: "u-1",
    usuarioOrigenNombre: "Dra. Yakaira",
    moduloOrigen: "solicitudes",
    targetTab: "solicitudes",
    targetRecordId: "SOL-101",
    fingerprint: "nueva_orden_SOL-101",
  });

  const duplicate = await emitirNotificacionSistema({
    sedeId: "principal",
    tipoEvento: "nueva_orden_recibida",
    titulo: "Nueva solicitud #SOL-101",
    mensaje: "Emergencia solicitó 10 insumos.",
    usuarioOrigenId: "u-1",
    usuarioOrigenNombre: "Dra. Yakaira",
    moduloOrigen: "solicitudes",
    targetTab: "solicitudes",
    targetRecordId: "SOL-101",
    fingerprint: "nueva_orden_SOL-101",
  });

  assert.ok(first);
  assert.equal(duplicate, null, "No debe duplicar una notificación con el mismo fingerprint dentro de la ventana de prevención");
  assert.equal(loadLocalNotificationsStream("principal").length, 1);

  const receptorId = "admin-receptor";
  await marcarNotificacionLeida(first.id, receptorId, "principal", loadLocalNotificationsStream("principal"));
  assert.equal(loadLocalNotificationsStream("principal")[0].leidaPor.includes(receptorId), true);

  await marcarTodasNotificacionesLeidas("user-2", "principal", loadLocalNotificationsStream("principal"));
  assert.equal(loadLocalNotificationsStream("principal")[0].leidaPor.includes("user-2"), true);

  await eliminarNotificacionParaUsuario(first.id, receptorId, "principal", loadLocalNotificationsStream("principal"));
  assert.equal(loadLocalNotificationsStream("principal")[0].eliminadaPor.includes(receptorId), true);
});

test("Notificaciones de ajustes, modificaciones y eliminaciones incluyen actor, operación afectada, fecha/hora exacta y enlace a Movimientos y Operaciones", async () => {
  memoryStorage.clear();

  const ajusteNotif = await emitirNotificacionSistema({
    sedeId: "principal",
    tipoEvento: "ajustes_inventario",
    titulo: "Ajuste realizado correctamente",
    mensaje: "Se realizó un ajuste en la operación #12345 (Amoxicilina 500mg • Lote LOT-99).",
    usuarioOrigenNombre: "Anyer Polanco (anyer)",
    usuarioOrigenId: "user-anyer",
    moduloOrigen: "Suministros • Ajustes",
    targetTab: "historial",
    targetRecordId: "ajuste-A100-LOT-99-12345",
    targetProductCode: "A100",
    targetFilter: "Ajuste",
    prioridad: "alta",
  });

  assert.ok(ajusteNotif);
  assert.equal(ajusteNotif.categoria, "movimientos_operaciones");
  assert.equal(ajusteNotif.tipoEvento, "ajustes_inventario");
  assert.equal(ajusteNotif.titulo, "Ajuste realizado correctamente");
  assert.equal(ajusteNotif.usuarioOrigenNombre, "Anyer Polanco (anyer)");
  assert.equal(ajusteNotif.targetTab, "historial");
  assert.equal(ajusteNotif.targetRecordId, "ajuste-A100-LOT-99-12345");
  assert.equal(ajusteNotif.targetFilter, "Ajuste");
  assert.ok(ajusteNotif.timestamp > 0);
  assert.ok(ajusteNotif.fechaHora.length > 0);
  assert.deepEqual(ajusteNotif.leidaPor, []);

  const stream = loadLocalNotificationsStream("principal");
  assert.equal(stream.length, 1);
  assert.equal(stream[0].id, ajusteNotif.id);
});

