import { getDoc, setDoc } from "firebase/firestore";
import { tenantDoc } from "../firebase";
import { withFirestoreTimeout } from "./consumosUtils";
import {
  CanalesNotificacionConfig,
  CategoriaNotificacionId,
  CategoriaPreferenciaConfig,
  DispositivoPushRegistrado,
  EventoPreferenciaConfig,
  NotificacionSistema,
  PreferenciasNotificacionUsuario,
  ResultadoEnvioPushLog,
  SystemModuleId,
  TipoDispositivoPush,
  TipoEventoNotificacionId,
  User,
  isModuleAuthorized
} from "../types";

export function isQuotaError(err: any): boolean {
  const code = String(err?.code || "").toLowerCase();
  const msg = String(err?.message || "").toLowerCase();
  return (
    code.includes("resource-exhausted") ||
    code.includes("deadline-exceeded") ||
    msg.includes("quota") ||
    msg.includes("resource-exhausted") ||
    msg.includes("tiempo de espera")
  );
}

export interface CategoriaNotificacionMeta {
  id: CategoriaNotificacionId;
  codigoLetra: "A" | "B" | "C" | "D" | "E";
  titulo: string;
  descripcion: string;
  colorBadge: string;
}

export interface EventoNotificacionMeta {
  id: TipoEventoNotificacionId;
  categoria: CategoriaNotificacionId;
  titulo: string;
  descripcion: string;
  defaultEnabled: boolean;
  defaultCanales: CanalesNotificacionConfig;
  requiereModulo?: SystemModuleId;
  soloAdminPorDefecto?: boolean;
  prioridadPorDefecto: "baja" | "normal" | "alta" | "critica";
}

export const CATEGORIAS_NOTIFICACION_CATALOG: CategoriaNotificacionMeta[] = [
  {
    id: "ordenes_pedidos",
    codigoLetra: "A",
    titulo: "Notificaciones de órdenes y pedidos",
    descripcion: "Recepción, confirmación, rechazo, entrega, atrasos y asignaciones de órdenes o solicitudes.",
    colorBadge: "indigo"
  },
  {
    id: "movimientos_operaciones",
    codigoLetra: "B",
    titulo: "Notificaciones de movimientos y operaciones",
    descripcion: "Entradas, salidas, consumos, transferencias, ajustes y aprobaciones operativas.",
    colorBadge: "emerald"
  },
  {
    id: "inventario",
    codigoLetra: "C",
    titulo: "Notificaciones de inventario",
    descripcion: "Existencia baja, agotados, reabastecimientos, vencimientos próximos, diferencias y cambios de precios.",
    colorBadge: "amber"
  },
  {
    id: "administrativas",
    codigoLetra: "D",
    titulo: "Notificaciones administrativas",
    descripcion: "Usuarios, empleados, responsables, departamentos, permisos, configuración y alertas del sistema.",
    colorBadge: "purple"
  },
  {
    id: "financieras",
    codigoLetra: "E",
    titulo: "Notificaciones financieras",
    descripcion: "Pagos recibidos, pendientes, cuentas por cobrar/pagar, cierres y diferencias de caja.",
    colorBadge: "sky"
  }
];

const DEFAULT_ALL_CHANNELS: CanalesNotificacionConfig = {
  inApp: true,
  pushMobile: true,
  pushDesktop: true
};

export const EVENTOS_NOTIFICACION_CATALOG: EventoNotificacionMeta[] = [
  // ============================================================================
  // A. Notificaciones de órdenes y pedidos (13 eventos)
  // ============================================================================
  {
    id: "nueva_orden_recibida",
    categoria: "ordenes_pedidos",
    titulo: "Nueva orden recibida",
    descripcion: "Alerta inmediata cuando se registra una nueva orden de compra o despacho.",
    defaultEnabled: true,
    defaultCanales: { ...DEFAULT_ALL_CHANNELS },
    requiereModulo: "solicitudes",
    prioridadPorDefecto: "alta"
  },
  {
    id: "nuevo_pedido_recibido",
    categoria: "ordenes_pedidos",
    titulo: "Nuevo pedido recibido",
    descripcion: "Notifica cuando un departamento o sucursal envía una nueva solicitud de pedido.",
    defaultEnabled: true,
    defaultCanales: { ...DEFAULT_ALL_CHANNELS },
    requiereModulo: "solicitudes",
    prioridadPorDefecto: "alta"
  },
  {
    id: "orden_confirmada",
    categoria: "ordenes_pedidos",
    titulo: "Orden confirmada",
    descripcion: "Informa cuando una orden o solicitud ha sido aprobada y confirmada.",
    defaultEnabled: true,
    defaultCanales: { ...DEFAULT_ALL_CHANNELS },
    requiereModulo: "solicitudes",
    prioridadPorDefecto: "normal"
  },
  {
    id: "orden_rechazada",
    categoria: "ordenes_pedidos",
    titulo: "Orden rechazada",
    descripcion: "Alerta cuando una orden o solicitud es rechazada con motivo de revisión.",
    defaultEnabled: true,
    defaultCanales: { ...DEFAULT_ALL_CHANNELS },
    requiereModulo: "solicitudes",
    prioridadPorDefecto: "alta"
  },
  {
    id: "orden_cancelada",
    categoria: "ordenes_pedidos",
    titulo: "Orden cancelada",
    descripcion: "Informa cuando una orden existente es anulada o cancelada.",
    defaultEnabled: true,
    defaultCanales: { ...DEFAULT_ALL_CHANNELS },
    requiereModulo: "solicitudes",
    prioridadPorDefecto: "alta"
  },
  {
    id: "orden_modificada",
    categoria: "ordenes_pedidos",
    titulo: "Orden modificada",
    descripcion: "Notifica cambios en cantidades, renglones o condiciones de una orden activa.",
    defaultEnabled: true,
    defaultCanales: { ...DEFAULT_ALL_CHANNELS },
    requiereModulo: "solicitudes",
    prioridadPorDefecto: "normal"
  },
  {
    id: "orden_pendiente_aprobacion",
    categoria: "ordenes_pedidos",
    titulo: "Orden pendiente de aprobación",
    descripcion: "Recuerda que una orden espera revisión o autorización gerencial.",
    defaultEnabled: true,
    defaultCanales: { ...DEFAULT_ALL_CHANNELS },
    requiereModulo: "solicitudes",
    prioridadPorDefecto: "alta"
  },
  {
    id: "orden_completada",
    categoria: "ordenes_pedidos",
    titulo: "Orden completada",
    descripcion: "Informa cuando todos los productos de una orden han sido procesados.",
    defaultEnabled: true,
    defaultCanales: { ...DEFAULT_ALL_CHANNELS },
    requiereModulo: "solicitudes",
    prioridadPorDefecto: "normal"
  },
  {
    id: "orden_entregada",
    categoria: "ordenes_pedidos",
    titulo: "Orden entregada",
    descripcion: "Confirma la recepción y entrega final de la orden al destinatario.",
    defaultEnabled: true,
    defaultCanales: { ...DEFAULT_ALL_CHANNELS },
    requiereModulo: "solicitudes",
    prioridadPorDefecto: "normal"
  },
  {
    id: "orden_atrasada",
    categoria: "ordenes_pedidos",
    titulo: "Orden atrasada",
    descripcion: "Alerta crítica cuando una orden supera el tiempo estimado sin ser despachada.",
    defaultEnabled: true,
    defaultCanales: { ...DEFAULT_ALL_CHANNELS },
    requiereModulo: "solicitudes",
    prioridadPorDefecto: "critica"
  },
  {
    id: "cambio_estado_orden",
    categoria: "ordenes_pedidos",
    titulo: "Cambio de estado de una orden",
    descripcion: "Notifica cualquier transición de estado en el flujo de una orden.",
    defaultEnabled: true,
    defaultCanales: { ...DEFAULT_ALL_CHANNELS },
    requiereModulo: "solicitudes",
    prioridadPorDefecto: "normal"
  },
  {
    id: "asignacion_orden_empleado",
    categoria: "ordenes_pedidos",
    titulo: "Asignación de una orden a un empleado",
    descripcion: "Informa cuando te asignan como responsable de preparar o entregar una orden.",
    defaultEnabled: true,
    defaultCanales: { ...DEFAULT_ALL_CHANNELS },
    requiereModulo: "solicitudes",
    prioridadPorDefecto: "alta"
  },
  {
    id: "orden_asignada_otro_usuario",
    categoria: "ordenes_pedidos",
    titulo: "Orden asignada a otro usuario",
    descripcion: "Notifica cuando una orden es reasignada a otro colaborador o departamento.",
    defaultEnabled: true,
    defaultCanales: { ...DEFAULT_ALL_CHANNELS },
    requiereModulo: "solicitudes",
    prioridadPorDefecto: "normal"
  },

  // ============================================================================
  // B. Notificaciones de movimientos y operaciones (11 eventos)
  // ============================================================================
  {
    id: "nuevo_movimiento_registrado",
    categoria: "movimientos_operaciones",
    titulo: "Nuevo movimiento registrado",
    descripcion: "Alerta cuando se registra una transacción en el historial de movimientos.",
    defaultEnabled: true,
    defaultCanales: { ...DEFAULT_ALL_CHANNELS },
    requiereModulo: "historial",
    prioridadPorDefecto: "normal"
  },
  {
    id: "entrada_inventario",
    categoria: "movimientos_operaciones",
    titulo: "Entrada de inventario",
    descripcion: "Notifica ingresos de mercancía, lotes o suministros al almacén.",
    defaultEnabled: true,
    defaultCanales: { ...DEFAULT_ALL_CHANNELS },
    requiereModulo: "inventory",
    prioridadPorDefecto: "normal"
  },
  {
    id: "salida_inventario",
    categoria: "movimientos_operaciones",
    titulo: "Salida de inventario",
    descripcion: "Informa despachos y consumos departamentales confirmados.",
    defaultEnabled: true,
    defaultCanales: { ...DEFAULT_ALL_CHANNELS },
    requiereModulo: "consumos",
    prioridadPorDefecto: "normal"
  },
  {
    id: "transferencia_productos",
    categoria: "movimientos_operaciones",
    titulo: "Transferencia de productos",
    descripcion: "Alerta sobre traslados de stock entre almacenes, catálogos o departamentos.",
    defaultEnabled: true,
    defaultCanales: { ...DEFAULT_ALL_CHANNELS },
    requiereModulo: "historial",
    prioridadPorDefecto: "normal"
  },
  {
    id: "ajustes_inventario",
    categoria: "movimientos_operaciones",
    titulo: "Ajustes de inventario",
    descripcion: "Notifica correcciones manuales o auditorías de existencias.",
    defaultEnabled: true,
    defaultCanales: { ...DEFAULT_ALL_CHANNELS },
    requiereModulo: "inventory",
    prioridadPorDefecto: "alta"
  },
  {
    id: "modificaciones_registros",
    categoria: "movimientos_operaciones",
    titulo: "Modificaciones en registros",
    descripcion: "Informa cuando se edita o actualiza un registro operativo existente.",
    defaultEnabled: true,
    defaultCanales: { ...DEFAULT_ALL_CHANNELS },
    requiereModulo: "historial",
    prioridadPorDefecto: "normal"
  },
  {
    id: "operaciones_realizadas",
    categoria: "movimientos_operaciones",
    titulo: "Operaciones realizadas",
    descripcion: "Confirmación de procesos masivos, importaciones o despachos completados.",
    defaultEnabled: true,
    defaultCanales: { ...DEFAULT_ALL_CHANNELS },
    prioridadPorDefecto: "normal"
  },
  {
    id: "cambios_importantes_transacciones",
    categoria: "movimientos_operaciones",
    titulo: "Cambios importantes en transacciones",
    descripcion: "Alerta de alta prioridad sobre anulaciones o reversiones de movimientos.",
    defaultEnabled: true,
    defaultCanales: { ...DEFAULT_ALL_CHANNELS },
    requiereModulo: "historial",
    prioridadPorDefecto: "alta"
  },
  {
    id: "movimientos_pendientes_aprobacion",
    categoria: "movimientos_operaciones",
    titulo: "Movimientos pendientes de aprobación",
    descripcion: "Informa sobre validaciones u operaciones que requieren visto bueno.",
    defaultEnabled: true,
    defaultCanales: { ...DEFAULT_ALL_CHANNELS },
    prioridadPorDefecto: "alta"
  },
  {
    id: "movimientos_rechazados",
    categoria: "movimientos_operaciones",
    titulo: "Movimientos rechazados",
    descripcion: "Notifica cuando un movimiento o validación de stock es descartado.",
    defaultEnabled: true,
    defaultCanales: { ...DEFAULT_ALL_CHANNELS },
    prioridadPorDefecto: "alta"
  },
  {
    id: "movimientos_completados",
    categoria: "movimientos_operaciones",
    titulo: "Movimientos completados",
    descripcion: "Confirma la aplicación definitiva de movimientos en el inventario.",
    defaultEnabled: true,
    defaultCanales: { ...DEFAULT_ALL_CHANNELS },
    prioridadPorDefecto: "normal"
  },

  // ============================================================================
  // C. Notificaciones de inventario (8 eventos)
  // ============================================================================
  {
    id: "producto_existencia_baja",
    categoria: "inventario",
    titulo: "Producto con existencia baja",
    descripcion: "Alerta preventiva cuando un producto cae en o por debajo de su stock mínimo.",
    defaultEnabled: true,
    defaultCanales: { ...DEFAULT_ALL_CHANNELS },
    requiereModulo: "inventory",
    prioridadPorDefecto: "alta"
  },
  {
    id: "producto_agotado",
    categoria: "inventario",
    titulo: "Producto agotado",
    descripcion: "Alerta crítica inmediata cuando las existencias de un producto llegan a cero (0).",
    defaultEnabled: true,
    defaultCanales: { ...DEFAULT_ALL_CHANNELS },
    requiereModulo: "inventory",
    prioridadPorDefecto: "critica"
  },
  {
    id: "producto_nuevamente_disponible",
    categoria: "inventario",
    titulo: "Producto nuevamente disponible",
    descripcion: "Informa cuando un producto que estaba agotado vuelve a tener stock disponible.",
    defaultEnabled: true,
    defaultCanales: { ...DEFAULT_ALL_CHANNELS },
    requiereModulo: "inventory",
    prioridadPorDefecto: "normal"
  },
  {
    id: "nueva_entrada_productos",
    categoria: "inventario",
    titulo: "Nueva entrada de productos",
    descripcion: "Notifica la incorporación de nuevos ítems o catálogos al inventario.",
    defaultEnabled: true,
    defaultCanales: { ...DEFAULT_ALL_CHANNELS },
    requiereModulo: "inventory",
    prioridadPorDefecto: "normal"
  },
  {
    id: "vencimiento_proximo_productos",
    categoria: "inventario",
    titulo: "Vencimiento próximo de productos",
    descripcion: "Alerta sanitaria sobre lotes o medicamentos vencidos o próximos a vencer (<= 90 días).",
    defaultEnabled: true,
    defaultCanales: { ...DEFAULT_ALL_CHANNELS },
    requiereModulo: "inventory",
    prioridadPorDefecto: "critica"
  },
  {
    id: "diferencias_inventario",
    categoria: "inventario",
    titulo: "Diferencias de inventario",
    descripcion: "Alerta cuando una validación o conteo físico detecta discrepancias de stock.",
    defaultEnabled: true,
    defaultCanales: { ...DEFAULT_ALL_CHANNELS },
    requiereModulo: "validacion",
    prioridadPorDefecto: "alta"
  },
  {
    id: "cambios_precios",
    categoria: "inventario",
    titulo: "Cambios de precios",
    descripcion: "Informa actualizaciones en el costo unitario o precio de venta de un producto.",
    defaultEnabled: true,
    defaultCanales: { ...DEFAULT_ALL_CHANNELS },
    requiereModulo: "inventory",
    prioridadPorDefecto: "normal"
  },
  {
    id: "cambios_productos",
    categoria: "inventario",
    titulo: "Cambios en productos",
    descripcion: "Notifica modificaciones en el nombre, presentación, lote o categoría de un ítem.",
    defaultEnabled: true,
    defaultCanales: { ...DEFAULT_ALL_CHANNELS },
    requiereModulo: "inventory",
    prioridadPorDefecto: "normal"
  },

  // ============================================================================
  // D. Notificaciones administrativas (8 eventos)
  // ============================================================================
  {
    id: "nuevo_usuario_registrado",
    categoria: "administrativas",
    titulo: "Nuevo usuario registrado",
    descripcion: "Notifica la creación de una nueva cuenta de usuario en el sistema.",
    defaultEnabled: true,
    defaultCanales: { ...DEFAULT_ALL_CHANNELS },
    requiereModulo: "usuarios",
    soloAdminPorDefecto: true,
    prioridadPorDefecto: "alta"
  },
  {
    id: "usuario_desactivado",
    categoria: "administrativas",
    titulo: "Usuario desactivado",
    descripcion: "Alerta cuando la cuenta de un usuario es suspendida o eliminada.",
    defaultEnabled: true,
    defaultCanales: { ...DEFAULT_ALL_CHANNELS },
    requiereModulo: "usuarios",
    soloAdminPorDefecto: true,
    prioridadPorDefecto: "alta"
  },
  {
    id: "nuevo_empleado_agregado",
    categoria: "administrativas",
    titulo: "Nuevo empleado agregado",
    descripcion: "Informa cuando se registra un nuevo responsable o subalterno en un departamento.",
    defaultEnabled: true,
    defaultCanales: { ...DEFAULT_ALL_CHANNELS },
    prioridadPorDefecto: "normal"
  },
  {
    id: "cambios_permisos",
    categoria: "administrativas",
    titulo: "Cambios de permisos",
    descripcion: "Alerta cuando se modifican los módulos habilitados o permisos de edición/lectura.",
    defaultEnabled: true,
    defaultCanales: { ...DEFAULT_ALL_CHANNELS },
    prioridadPorDefecto: "alta"
  },
  {
    id: "modificaciones_configuracion",
    categoria: "administrativas",
    titulo: "Modificaciones en la configuración",
    descripcion: "Informa cambios en parámetros generales, departamentos o políticas del sistema.",
    defaultEnabled: true,
    defaultCanales: { ...DEFAULT_ALL_CHANNELS },
    prioridadPorDefecto: "normal"
  },
  {
    id: "actividad_importante_usuarios",
    categoria: "administrativas",
    titulo: "Actividad importante de usuarios",
    descripcion: "Notifica acciones administrativas relevantes ejecutadas por usuarios autorizados.",
    defaultEnabled: true,
    defaultCanales: { ...DEFAULT_ALL_CHANNELS },
    soloAdminPorDefecto: true,
    prioridadPorDefecto: "normal"
  },
  {
    id: "nuevos_registros",
    categoria: "administrativas",
    titulo: "Nuevos registros",
    descripcion: "Informa la creación de nuevos departamentos, catálogos o entidades maestras.",
    defaultEnabled: true,
    defaultCanales: { ...DEFAULT_ALL_CHANNELS },
    prioridadPorDefecto: "normal"
  },
  {
    id: "alertas_sistema",
    categoria: "administrativas",
    titulo: "Alertas del sistema",
    descripcion: "Avisos operativos, respaldos, sincronización y estado general de la plataforma.",
    defaultEnabled: true,
    defaultCanales: { ...DEFAULT_ALL_CHANNELS },
    prioridadPorDefecto: "alta"
  },

  // ============================================================================
  // E. Notificaciones financieras (10 eventos)
  // ============================================================================
  {
    id: "nuevo_pago_recibido",
    categoria: "financieras",
    titulo: "Nuevo pago recibido",
    descripcion: "Informa cuando se registra una venta o cobro en efectivo, tarjeta o transferencia.",
    defaultEnabled: true,
    defaultCanales: { ...DEFAULT_ALL_CHANNELS },
    requiereModulo: "venta",
    prioridadPorDefecto: "normal"
  },
  {
    id: "pago_pendiente",
    categoria: "financieras",
    titulo: "Pago pendiente",
    descripcion: "Alerta cuando se registra una factura o cuenta con saldo pendiente de pago.",
    defaultEnabled: true,
    defaultCanales: { ...DEFAULT_ALL_CHANNELS },
    requiereModulo: "venta",
    prioridadPorDefecto: "alta"
  },
  {
    id: "pago_rechazado",
    categoria: "financieras",
    titulo: "Pago rechazado",
    descripcion: "Alerta cuando una transacción de cobro o comprobante fiscal es rechazado.",
    defaultEnabled: true,
    defaultCanales: { ...DEFAULT_ALL_CHANNELS },
    requiereModulo: "venta",
    prioridadPorDefecto: "alta"
  },
  {
    id: "pago_confirmado",
    categoria: "financieras",
    titulo: "Pago confirmado",
    descripcion: "Confirma la liquidación total de una venta o abono a cuenta.",
    defaultEnabled: true,
    defaultCanales: { ...DEFAULT_ALL_CHANNELS },
    requiereModulo: "venta",
    prioridadPorDefecto: "normal"
  },
  {
    id: "deudas_pendientes",
    categoria: "financieras",
    titulo: "Deudas pendientes",
    descripcion: "Recordatorio sobre clientes o entidades con balances vencidos sin saldar.",
    defaultEnabled: true,
    defaultCanales: { ...DEFAULT_ALL_CHANNELS },
    requiereModulo: "venta",
    prioridadPorDefecto: "alta"
  },
  {
    id: "cuentas_por_cobrar",
    categoria: "financieras",
    titulo: "Cuentas por cobrar",
    descripcion: "Notifica nuevos cargos o abonos en la cartera de cuentas por cobrar.",
    defaultEnabled: true,
    defaultCanales: { ...DEFAULT_ALL_CHANNELS },
    requiereModulo: "venta",
    prioridadPorDefecto: "normal"
  },
  {
    id: "cuentas_por_pagar",
    categoria: "financieras",
    titulo: "Cuentas por pagar",
    descripcion: "Informa compromisos de pago a suplidores o recepción de facturas e-CF.",
    defaultEnabled: true,
    defaultCanales: { ...DEFAULT_ALL_CHANNELS },
    requiereModulo: "dgii",
    prioridadPorDefecto: "normal"
  },
  {
    id: "movimientos_financieros",
    categoria: "financieras",
    titulo: "Movimientos financieros",
    descripcion: "Notifica emisiones de comprobantes fiscales, notas de crédito o ajustes contables.",
    defaultEnabled: true,
    defaultCanales: { ...DEFAULT_ALL_CHANNELS },
    requiereModulo: "venta",
    prioridadPorDefecto: "normal"
  },
  {
    id: "cierres_caja",
    categoria: "financieras",
    titulo: "Cierres de caja",
    descripcion: "Confirma la ejecución de cierres diarios o cierres de período mensual.",
    defaultEnabled: true,
    defaultCanales: { ...DEFAULT_ALL_CHANNELS },
    prioridadPorDefecto: "alta"
  },
  {
    id: "diferencias_caja",
    categoria: "financieras",
    titulo: "Diferencias de caja",
    descripcion: "Alerta crítica cuando se detectan descuadres o anulaciones en caja.",
    defaultEnabled: true,
    defaultCanales: { ...DEFAULT_ALL_CHANNELS },
    requiereModulo: "venta",
    prioridadPorDefecto: "critica"
  }
];

export const EVENTOS_META_MAP: Record<TipoEventoNotificacionId, EventoNotificacionMeta> =
  EVENTOS_NOTIFICACION_CATALOG.reduce((acc, item) => {
    acc[item.id] = item;
    return acc;
  }, {} as Record<TipoEventoNotificacionId, EventoNotificacionMeta>);

// ============================================================================
// PREFERENCIAS INDIVIDUALES POR USUARIO
// ============================================================================

export function createDefaultPreferenciasUsuario(
  userId: string,
  sedeId = "principal"
): PreferenciasNotificacionUsuario {
  const categorias = {} as Record<CategoriaNotificacionId, CategoriaPreferenciaConfig>;
  for (const cat of CATEGORIAS_NOTIFICACION_CATALOG) {
    categorias[cat.id] = {
      enabled: true,
      canales: { inApp: true, pushMobile: true, pushDesktop: true }
    };
  }

  const eventos = {} as Record<TipoEventoNotificacionId, EventoPreferenciaConfig>;
  for (const ev of EVENTOS_NOTIFICACION_CATALOG) {
    eventos[ev.id] = {
      enabled: ev.defaultEnabled,
      canales: { ...ev.defaultCanales }
    };
  }

  return {
    userId,
    sedeId,
    globalEnabled: true,
    sonidoHabilitado: true,
    categorias,
    eventos,
    updatedAt: Date.now()
  };
}

export function normalizePreferenciasUsuario(
  raw: Partial<PreferenciasNotificacionUsuario> | null | undefined,
  userId: string,
  sedeId = "principal"
): PreferenciasNotificacionUsuario {
  const defaults = createDefaultPreferenciasUsuario(userId, sedeId);
  if (!raw || typeof raw !== "object") return defaults;

  const categorias = { ...defaults.categorias };
  if (raw.categorias && typeof raw.categorias === "object") {
    for (const cat of CATEGORIAS_NOTIFICACION_CATALOG) {
      const incoming = raw.categorias[cat.id];
      if (incoming && typeof incoming === "object") {
        categorias[cat.id] = {
          enabled: typeof incoming.enabled === "boolean" ? incoming.enabled : true,
          canales: {
            inApp: incoming.canales?.inApp !== false,
            pushMobile: incoming.canales?.pushMobile !== false,
            pushDesktop: incoming.canales?.pushDesktop !== false
          }
        };
      }
    }
  }

  const eventos = { ...defaults.eventos };
  if (raw.eventos && typeof raw.eventos === "object") {
    for (const ev of EVENTOS_NOTIFICACION_CATALOG) {
      const incoming = raw.eventos[ev.id];
      if (incoming && typeof incoming === "object") {
        eventos[ev.id] = {
          enabled: typeof incoming.enabled === "boolean" ? incoming.enabled : ev.defaultEnabled,
          canales: {
            inApp: incoming.canales?.inApp !== false,
            pushMobile: incoming.canales?.pushMobile !== false,
            pushDesktop: incoming.canales?.pushDesktop !== false
          }
        };
      }
    }
  }

  return {
    userId: String(raw.userId || userId),
    sedeId: String(raw.sedeId || sedeId),
    globalEnabled: typeof raw.globalEnabled === "boolean" ? raw.globalEnabled : true,
    sonidoHabilitado: typeof raw.sonidoHabilitado === "boolean" ? raw.sonidoHabilitado : true,
    categorias,
    eventos,
    updatedAt: typeof raw.updatedAt === "number" ? raw.updatedAt : Date.now()
  };
}

export function setAllPreferencesState(
  prefs: PreferenciasNotificacionUsuario,
  enabled: boolean
): PreferenciasNotificacionUsuario {
  const categorias = { ...prefs.categorias };
  for (const cat of CATEGORIAS_NOTIFICACION_CATALOG) {
    categorias[cat.id] = {
      enabled,
      canales: {
        inApp: enabled,
        pushMobile: enabled,
        pushDesktop: enabled
      }
    };
  }

  const eventos = { ...prefs.eventos };
  for (const ev of EVENTOS_NOTIFICACION_CATALOG) {
    eventos[ev.id] = {
      enabled,
      canales: {
        inApp: enabled,
        pushMobile: enabled,
        pushDesktop: enabled
      }
    };
  }

  return {
    ...prefs,
    globalEnabled: enabled,
    categorias,
    eventos,
    updatedAt: Date.now()
  };
}

function getLocalPrefsKey(userId: string, sedeId: string): string {
  return `notif_prefs_v1_${sedeId}_${userId}`;
}

export function loadLocalUserNotificationPreferences(
  userId: string,
  sedeId = "principal"
): PreferenciasNotificacionUsuario {
  try {
    if (typeof localStorage !== "undefined") {
      const saved = localStorage.getItem(getLocalPrefsKey(userId, sedeId));
      if (saved) {
        return normalizePreferenciasUsuario(JSON.parse(saved), userId, sedeId);
      }
    }
  } catch {}
  return createDefaultPreferenciasUsuario(userId, sedeId);
}

export async function loadUserNotificationPreferences(
  userId: string,
  sedeId = "principal"
): Promise<PreferenciasNotificacionUsuario> {
  const localPrefs = loadLocalUserNotificationPreferences(userId, sedeId);

  try {
    const cleanId = String(userId).replace(/[^a-zA-Z0-9_-]/g, "_");
    const snap = await withFirestoreTimeout(
      getDoc(tenantDoc("configuracion", `notif_prefs_${cleanId}`, sedeId)),
      4500
    );
    if (snap.exists()) {
      const data = snap.data() as Partial<PreferenciasNotificacionUsuario>;
      const normalized = normalizePreferenciasUsuario(data, userId, sedeId);
      if (typeof localStorage !== "undefined") {
        localStorage.setItem(getLocalPrefsKey(userId, sedeId), JSON.stringify(normalized));
      }
      // Sincronizar en segundo plano con el backend Push
      fetch("/api/push/preferences", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sedeId, userId, preferences: normalized })
      }).catch(() => {});
      return normalized;
    }
  } catch {}

  try {
    const resp = await fetch(
      `/api/push/preferences?sedeId=${encodeURIComponent(sedeId)}&userId=${encodeURIComponent(userId)}`
    );
    if (resp.ok) {
      const json = await resp.json();
      if (json?.preferences) {
        const normalized = normalizePreferenciasUsuario(json.preferences, userId, sedeId);
        if (typeof localStorage !== "undefined") {
          localStorage.setItem(getLocalPrefsKey(userId, sedeId), JSON.stringify(normalized));
        }
        return normalized;
      }
    }
  } catch {}

  return localPrefs;
}

export async function saveUserNotificationPreferences(
  prefs: PreferenciasNotificacionUsuario
): Promise<PreferenciasNotificacionUsuario> {
  const updated: PreferenciasNotificacionUsuario = {
    ...prefs,
    updatedAt: Date.now()
  };

  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(
        getLocalPrefsKey(updated.userId, updated.sedeId),
        JSON.stringify(updated)
      );
    }
  } catch {}

  // Guardar en backend Push
  fetch("/api/push/preferences", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      sedeId: updated.sedeId,
      userId: updated.userId,
      preferences: updated
    })
  }).catch(() => {});

  // Guardar en Firestore bajo la colección autorizada "configuracion"
  try {
    const cleanId = String(updated.userId).replace(/[^a-zA-Z0-9_-]/g, "_");
    await withFirestoreTimeout(
      setDoc(tenantDoc("configuracion", `notif_prefs_${cleanId}`, updated.sedeId), updated),
      4500
    );
  } catch (err) {
    if (!isQuotaError(err)) {
      console.warn("Preferencias guardadas localmente; sincronización remota diferida:", err);
    }
  }

  return updated;
}

// ============================================================================
// DETECCIÓN DE DISPOSITIVO, SISTEMA OPERATIVO Y COMPATIBILIDAD MULTIDISPOSITIVO
// ============================================================================

export interface CurrentDeviceInfo {
  deviceId: string;
  deviceType: TipoDispositivoPush;
  platform: string;
  browser: string;
  deviceLabel: string;
  isIOS: boolean;
  isAndroid: boolean;
  isStandalonePWA: boolean;
  supportsServiceWorker: boolean;
  supportsPushManager: boolean;
  supportsNotifications: boolean;
  permissionState: NotificationPermission | "unsupported";
}

export function getOrCreateCurrentDeviceId(): string {
  const key = "notif_current_device_id_v1";
  try {
    if (typeof localStorage !== "undefined") {
      const existing = localStorage.getItem(key);
      if (existing && existing.trim()) return existing.trim();
      const generated = `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      localStorage.setItem(key, generated);
      return generated;
    }
  } catch {}
  return `dev-session-${Math.random().toString(36).slice(2, 9)}`;
}

export function detectCurrentDeviceInfo(): CurrentDeviceInfo {
  const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
  const isIPad = /iPad/i.test(ua) || (/Macintosh/i.test(ua) && typeof navigator !== "undefined" && navigator.maxTouchPoints > 1);
  const isIPhone = /iPhone|iPod/i.test(ua);
  const isIOS = isIPad || isIPhone;
  const isAndroid = /Android/i.test(ua);
  const isMobile = isIOS || isAndroid || /Mobile|Tablet/i.test(ua);

  let platform = "Computadora";
  if (isIPhone) platform = "iPhone (iOS)";
  else if (isIPad) platform = "iPad (iPadOS)";
  else if (isAndroid) platform = "Android";
  else if (/Windows/i.test(ua)) platform = "Windows";
  else if (/Macintosh|Mac OS X/i.test(ua)) platform = "macOS";
  else if (/Linux/i.test(ua)) platform = "Linux";

  let browser = "Navegador Web";
  if (/Edg\//i.test(ua)) browser = "Microsoft Edge";
  else if (/OPR\/|Opera/i.test(ua)) browser = "Opera";
  else if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) browser = "Google Chrome";
  else if (/Firefox\//i.test(ua)) browser = "Mozilla Firefox";
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = "Apple Safari";

  const isStandalonePWA =
    typeof window !== "undefined" &&
    (window.matchMedia?.("(display-mode: standalone)")?.matches ||
      Boolean((window.navigator as any)?.standalone));

  const supportsServiceWorker = typeof navigator !== "undefined" && "serviceWorker" in navigator;
  const supportsPushManager = typeof window !== "undefined" && "PushManager" in window;
  const supportsNotifications = typeof window !== "undefined" && "Notification" in window;
  const permissionState: NotificationPermission | "unsupported" = supportsNotifications
    ? Notification.permission
    : "unsupported";

  return {
    deviceId: getOrCreateCurrentDeviceId(),
    deviceType: isMobile ? "mobile" : "desktop",
    platform,
    browser,
    deviceLabel: `${platform} • ${browser}${isStandalonePWA ? " (PWA)" : ""}`,
    isIOS,
    isAndroid,
    isStandalonePWA,
    supportsServiceWorker,
    supportsPushManager,
    supportsNotifications,
    permissionState
  };
}

export function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = typeof window !== "undefined" ? window.atob(base64) : Buffer.from(base64, "base64").toString("binary");
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function getLocalDevicesKey(sedeId: string): string {
  return `notif_devices_v1_${sedeId}`;
}

export async function loadUserPushDevices(
  userId: string,
  sedeId = "principal"
): Promise<DispositivoPushRegistrado[]> {
  const merged = new Map<string, DispositivoPushRegistrado>();

  try {
    if (typeof localStorage !== "undefined") {
      const raw = localStorage.getItem(getLocalDevicesKey(sedeId));
      if (raw) {
        const list = JSON.parse(raw) as DispositivoPushRegistrado[];
        if (Array.isArray(list)) {
          for (const d of list) {
            if (d && d.id && (!userId || d.userId === userId)) {
              merged.set(d.id, d);
            }
          }
        }
      }
    }
  } catch {}

  try {
    const resp = await fetch(
      `/api/push/devices?sedeId=${encodeURIComponent(sedeId)}&userId=${encodeURIComponent(userId)}`
    );
    if (resp.ok) {
      const json = await resp.json();
      if (Array.isArray(json?.devices)) {
        for (const d of json.devices) {
          if (d && d.id) merged.set(d.id, d);
        }
      }
    }
  } catch {}

  try {
    const snap = await withFirestoreTimeout(
      getDoc(tenantDoc("configuracion", "notif_devices_registry", sedeId)),
      4500
    );
    if (snap.exists()) {
      const list = (snap.data()?.items || []) as DispositivoPushRegistrado[];
      if (Array.isArray(list)) {
        for (const d of list) {
          if (d && d.id && (!userId || d.userId === userId)) {
            merged.set(d.id, d);
          }
        }
      }
    }
  } catch {}

  return Array.from(merged.values()).sort((a, b) => b.lastActiveAt - a.lastActiveAt);
}

export async function subscribeCurrentDeviceToPush(
  user: User,
  sedeId = "principal",
  customLabel?: string
): Promise<{
  ok: boolean;
  device?: DispositivoPushRegistrado;
  error?: string;
  permissionState?: NotificationPermission | "unsupported";
}> {
  const info = detectCurrentDeviceInfo();

  if (!info.supportsNotifications) {
    return {
      ok: false,
      permissionState: "unsupported",
      error: info.isIOS && !info.isStandalonePWA
        ? "En iPhone/iPad (iOS), primero debes agregar esta aplicación a la Pantalla de Inicio (Compartir -> Agregar a inicio) para habilitar notificaciones Push."
        : "Este navegador no soporta la API de Notificaciones Web."
    };
  }

  let permission = Notification.permission;
  if (permission !== "granted") {
    try {
      permission = await Notification.requestPermission();
    } catch {
      permission = Notification.permission;
    }
  }

  if (permission !== "granted") {
    return {
      ok: false,
      permissionState: permission,
      error: "Permiso de notificaciones denegado en el navegador. Actívalo desde el candado de la barra de direcciones."
    };
  }

  let endpoint = "";
  let keys: { p256dh: string; auth: string } | undefined;

  if (info.supportsServiceWorker && info.supportsPushManager) {
    try {
      const reg = await navigator.serviceWorker.ready;
      const vapidResp = await fetch("/api/push/vapid-public-key");
      const vapidJson = await vapidResp.json();
      const publicKey = String(vapidJson?.publicKey || "").trim();

      if (publicKey) {
        const expectedServerKey = urlBase64ToUint8Array(publicKey);
        let sub = await reg.pushManager.getSubscription();
        if (sub) {
          // Verificar si la suscripción existente fue creada con otra llave pública VAPID
          try {
            const existingKeyBuf = sub.options?.applicationServerKey;
            if (existingKeyBuf) {
              const existingArr = new Uint8Array(existingKeyBuf);
              let mismatch = existingArr.length !== expectedServerKey.length;
              if (!mismatch) {
                for (let i = 0; i < existingArr.length; i++) {
                  if (existingArr[i] !== expectedServerKey[i]) {
                    mismatch = true;
                    break;
                  }
                }
              }
              if (mismatch) {
                await sub.unsubscribe();
                sub = null;
              }
            }
          } catch {}
        }
        if (!sub) {
          try {
            sub = await reg.pushManager.subscribe({
              userVisibleOnly: true,
              applicationServerKey: expectedServerKey
            });
          } catch {
            // Si falló por suscripción previa incompatible, desuscribir y reintentar
            const oldSub = await reg.pushManager.getSubscription();
            if (oldSub) {
              await oldSub.unsubscribe();
            }
            sub = await reg.pushManager.subscribe({
              userVisibleOnly: true,
              applicationServerKey: expectedServerKey
            });
          }
        }
        const subJson = sub.toJSON();
        endpoint = subJson.endpoint || sub.endpoint || "";
        if (subJson.keys?.p256dh && subJson.keys?.auth) {
          keys = {
            p256dh: subJson.keys.p256dh,
            auth: subJson.keys.auth
          };
        }
      }
    } catch (swErr) {
      console.warn("Suscripción PushManager con fallback a notificación de Service Worker local:", swErr);
    }
  }

  const now = Date.now();
  const deviceRecord: DispositivoPushRegistrado = {
    id: info.deviceId,
    userId: user.id,
    userNombre: user.nombre,
    sedeId,
    deviceType: info.deviceType,
    platform: info.platform,
    browser: info.browser,
    deviceLabel: customLabel?.trim() || info.deviceLabel,
    permissionState: permission,
    endpoint,
    keys,
    active: true,
    createdAt: now,
    lastActiveAt: now,
    userAgent: typeof navigator !== "undefined" ? navigator.userAgent : ""
  };

  // Persistir en localStorage
  try {
    if (typeof localStorage !== "undefined") {
      const prevRaw = localStorage.getItem(getLocalDevicesKey(sedeId));
      const prevList: DispositivoPushRegistrado[] = prevRaw ? JSON.parse(prevRaw) : [];
      const updatedList = [
        deviceRecord,
        ...prevList.filter((d) => d.id !== deviceRecord.id)
      ].slice(0, 100);
      localStorage.setItem(getLocalDevicesKey(sedeId), JSON.stringify(updatedList));
    }
  } catch {}

  const prefs = loadLocalUserNotificationPreferences(user.id, sedeId);

  // Persistir en Backend
  try {
    await fetch("/api/push/subscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sedeId,
        device: deviceRecord,
        preferences: prefs
      })
    });
  } catch {}

  // Persistir en Firestore bajo "configuracion/notif_devices_registry"
  try {
    const snap = await withFirestoreTimeout(
      getDoc(tenantDoc("configuracion", "notif_devices_registry", sedeId)),
      4500
    );
    const prevItems: DispositivoPushRegistrado[] = snap.exists()
      ? snap.data()?.items || []
      : [];
    const nextItems = [
      deviceRecord,
      ...prevItems.filter((d) => d.id !== deviceRecord.id)
    ].slice(0, 150);
    await withFirestoreTimeout(
      setDoc(tenantDoc("configuracion", "notif_devices_registry", sedeId), {
        items: nextItems,
        updatedAt: now
      }),
      4500
    );
  } catch {}

  return {
    ok: true,
    device: deviceRecord,
    permissionState: permission
  };
}

/**
 * Sincroniza silenciosamente la suscripción Web Push del dispositivo actual al iniciar sesión
 * o recuperar el foco, siempre que el navegador ya tenga Notification.permission === "granted".
 * Garantiza que el servidor siempre tenga el endpoint y llaves p256dh/auth vigentes para enviar
 * notificaciones cuando la aplicación esté cerrada o en segundo plano.
 */
export async function syncPushSubscriptionInBackground(
  user: User | null | undefined,
  sedeId = "principal"
): Promise<void> {
  if (!user || typeof window === "undefined" || !("Notification" in window)) return;
  if (Notification.permission !== "granted") return;
  try {
    await subscribeCurrentDeviceToPush(user, sedeId);
  } catch {}
}

export async function unsubscribeDeviceFromPush(
  deviceId: string,
  userId: string,
  sedeId = "principal"
): Promise<DispositivoPushRegistrado[]> {
  const currentId = getOrCreateCurrentDeviceId();
  if (deviceId === currentId && typeof navigator !== "undefined" && "serviceWorker" in navigator) {
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager?.getSubscription();
      if (sub) {
        await sub.unsubscribe();
      }
    } catch {}
  }

  try {
    if (typeof localStorage !== "undefined") {
      const raw = localStorage.getItem(getLocalDevicesKey(sedeId));
      if (raw) {
        const prev: DispositivoPushRegistrado[] = JSON.parse(raw);
        const next = prev.filter((d) => d.id !== deviceId);
        localStorage.setItem(getLocalDevicesKey(sedeId), JSON.stringify(next));
      }
    }
  } catch {}

  try {
    await fetch(`/api/push/devices/${encodeURIComponent(deviceId)}?sedeId=${encodeURIComponent(sedeId)}`, {
      method: "DELETE"
    });
  } catch {}

  try {
    const snap = await withFirestoreTimeout(
      getDoc(tenantDoc("configuracion", "notif_devices_registry", sedeId)),
      4500
    );
    if (snap.exists()) {
      const prev: DispositivoPushRegistrado[] = snap.data()?.items || [];
      const next = prev.filter((d) => d.id !== deviceId);
      await withFirestoreTimeout(
        setDoc(tenantDoc("configuracion", "notif_devices_registry", sedeId), {
          items: next,
          updatedAt: Date.now()
        }),
        4500
      );
    }
  } catch {}

  return loadUserPushDevices(userId, sedeId);
}

export async function cleanupInvalidSubscriptions(
  userId: string,
  sedeId = "principal"
): Promise<{ removedCount: number; devices: DispositivoPushRegistrado[] }> {
  let removedCount = 0;
  try {
    const resp = await fetch("/api/push/cleanup-invalid", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sedeId, userId })
    });
    if (resp.ok) {
      const json = await resp.json();
      removedCount = Number(json?.removedCount || 0);
    }
  } catch {}

  const devices = await loadUserPushDevices(userId, sedeId);
  return { removedCount, devices };
}

export async function triggerLocalServiceWorkerNotification(payload: {
  title: string;
  body: string;
  notificationId?: string;
  targetTab?: string;
  targetRecordId?: string;
  targetProductCode?: string;
  targetFilter?: string;
  requireInteraction?: boolean;
}): Promise<boolean> {
  if (typeof window === "undefined" || !("Notification" in window)) return false;
  if (Notification.permission !== "granted") return false;

  const formattedHour = new Date().toLocaleTimeString("es-DO", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true
  });
  const bodyWithTime = payload.body.includes("🕒")
    ? payload.body
    : `${payload.body}\n🕒 ${formattedHour}`;
  const deterministicTag = `notif-${payload.notificationId || Date.now()}`;

  try {
    if ("serviceWorker" in navigator) {
      const reg = await navigator.serviceWorker.ready;
      if (reg.active) {
        reg.active.postMessage({
          type: "SHOW_LOCAL_PUSH",
          payload: {
            ...payload,
            body: bodyWithTime,
            formattedTime: formattedHour,
            tag: deterministicTag
          }
        });
        return true;
      }
      await reg.showNotification(payload.title, {
        body: bodyWithTime,
        icon: "/pwa-192x192.png",
        badge: "/favicon.png",
        tag: deterministicTag,
        data: payload
      });
      return true;
    }
  } catch {}

  try {
    new Notification(payload.title, {
      body: bodyWithTime,
      icon: "/pwa-192x192.png",
      tag: deterministicTag
    });
    return true;
  } catch {
    return false;
  }
}

export async function sendTestPushNotification(
  user: User,
  sedeId = "principal",
  deviceId?: string
): Promise<{ ok: boolean; message: string }> {
  // Sincronizar suscripción actual antes de enviar la prueba
  await syncPushSubscriptionInBackground(user, sedeId);

  // 1. Disparar Push real desde el servidor Web Push (RFC 8291)
  let serverSent = 0;
  try {
    const resp = await fetch("/api/push/test", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sedeId,
        userId: user.id,
        userNombre: user.nombre,
        deviceId
      })
    });
    if (resp.ok) {
      const json = await resp.json();
      serverSent = Number(json?.enviados || 0);
    }
  } catch {}

  // 2. Disparar también a través del Service Worker activo si el permiso está concedido en este navegador
  const localTriggered = await triggerLocalServiceWorkerNotification({
    title: "Notificación Push de Prueba — Control Stock",
    body: `Hola ${user.nombre}, el sistema de alertas en tiempo real está activo en este dispositivo.`,
    notificationId: `test-${Date.now()}`,
    targetTab: "notificaciones"
  });

  if (serverSent > 0 || localTriggered) {
    return {
      ok: true,
      message:
        serverSent > 0
          ? `Notificación Push enviada exitosamente a ${serverSent} dispositivo(s) vinculado(s).`
          : "Notificación Push mostrada correctamente mediante el Service Worker del navegador."
    };
  }

  return {
    ok: false,
    message:
      "Para recibir la notificación Push en este navegador, presiona primero «Activar y Vincular este Dispositivo» y concede el permiso de notificaciones."
  };
}

// ============================================================================
// EVALUACIÓN DE PERMISOS, ROLES, DEPARTAMENTOS Y PREFERENCIAS DE USUARIO
// ============================================================================

export function shouldUserReceiveNotification(
  user: User | null | undefined,
  prefs: PreferenciasNotificacionUsuario | null | undefined,
  notif: NotificacionSistema,
  channel: "inApp" | "pushMobile" | "pushDesktop" = "inApp"
): boolean {
  if (!user || user.estado === "Inactivo" || (user as any).activo === false) return false;

  const isAdmin =
    user.rol === "Administrador" ||
    (user.rol as string) === "admin" ||
    Boolean((user as any).accesoTotal);

  // 1. Validar aislamiento de sucursal / sede
  const userSede = user.farmaciaId || (user as any).sedeId;
  if (notif.sedeId && userSede && notif.sedeId !== userSede && !isAdmin) {
    return false;
  }

  // 2. Validar restricción soloAdmin
  if (notif.soloAdmin && !isAdmin) {
    return false;
  }

  // 3. Validar destinatarios específicos
  if (
    Array.isArray(notif.usuariosDestinoIds) &&
    notif.usuariosDestinoIds.length > 0 &&
    !notif.usuariosDestinoIds.includes(user.id) &&
    !notif.usuariosDestinoIds.includes(user.usuario) &&
    !isAdmin
  ) {
    return false;
  }

  // 4. Validar aislamiento por departamento cuando aplica
  if (notif.restringirADepartamento && notif.departamentoDestino && !isAdmin) {
    const userDept = String(user.departamento || "").trim().toLowerCase();
    const targetDept = String(notif.departamentoDestino || "").trim().toLowerCase();
    if (userDept && targetDept && userDept !== targetDept) {
      return false;
    }
  }

  // 5. Validar autorización al módulo correspondiente
  if (notif.requiereModulo && !isAdmin) {
    if (!isModuleAuthorized(user, notif.requiereModulo)) {
      return false;
    }
  }

  // 6. Validar si el usuario la eliminó de su bandeja
  if (Array.isArray(notif.eliminadaPor) && notif.eliminadaPor.includes(user.id)) {
    return false;
  }

  // 7. Validar preferencias individuales del usuario y canal seleccionado
  if (prefs) {
    if (!prefs.globalEnabled) return false;

    const catConfig = prefs.categorias?.[notif.categoria];
    if (catConfig) {
      if (!catConfig.enabled) return false;
      if (catConfig.canales && catConfig.canales[channel] === false) return false;
    }

    const evConfig = prefs.eventos?.[notif.tipoEvento];
    if (evConfig) {
      if (!evConfig.enabled) return false;
      if (evConfig.canales && evConfig.canales[channel] === false) return false;
    }
  }

  return true;
}

// ============================================================================
// MOTOR DE EMISIÓN, DEDUPLICACIÓN Y GESTIÓN DEL CENTRO DE NOTIFICACIONES
// ============================================================================

const clientDedupMemory = new Map<string, number>();

function getLocalNotificationsKey(sedeId: string): string {
  return `notificaciones_stream_v1_${sedeId}`;
}

export function loadLocalNotificationsStream(sedeId = "principal"): NotificacionSistema[] {
  try {
    if (typeof localStorage !== "undefined") {
      const raw = localStorage.getItem(getLocalNotificationsKey(sedeId));
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    }
  } catch {}
  return [];
}

export function saveLocalNotificationsStream(
  sedeId: string,
  items: NotificacionSistema[]
): void {
  try {
    const sliced = items.slice(0, 250);
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(getLocalNotificationsKey(sedeId), JSON.stringify(sliced));
    }
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("notificacion_stream_updated", {
          detail: { sedeId, items: sliced }
        })
      );
    }
  } catch {}
}

export interface EmitirNotificacionParams {
  sedeId?: string;
  tipoEvento: TipoEventoNotificacionId;
  titulo: string;
  mensaje: string;
  prioridad?: "baja" | "normal" | "alta" | "critica";
  usuarioOrigenId?: string;
  usuarioOrigenNombre?: string;
  moduloOrigen: string;
  targetTab?: SystemModuleId;
  targetRecordId?: string;
  targetProductCode?: string;
  targetFilter?: string;
  departamentoDestino?: string;
  restringirADepartamento?: boolean;
  usuariosDestinoIds?: string[];
  soloAdmin?: boolean;
  requiereModulo?: SystemModuleId;
  fingerprint?: string;
  dedupWindowMs?: number;
  currentUser?: User | null;
  registeredUsers?: User[];
  existingNotifications?: NotificacionSistema[];
  onLocalStreamUpdate?: (next: NotificacionSistema[]) => void;
}

export async function emitirNotificacionSistema(
  params: EmitirNotificacionParams
): Promise<NotificacionSistema | null> {
  const sedeId = params.sedeId || "principal";
  const meta = EVENTOS_META_MAP[params.tipoEvento];
  if (!meta) return null;

  const now = Date.now();
  const dedupWindow = typeof params.dedupWindowMs === "number" ? params.dedupWindowMs : 8000;
  const fingerprint =
    params.fingerprint ||
    `${sedeId}::${params.tipoEvento}::${params.targetRecordId || ""}::${params.targetProductCode || ""}::${params.titulo.trim()}`;

  const lastEmitted = clientDedupMemory.get(fingerprint) || 0;
  if (now - lastEmitted < dedupWindow) {
    return null;
  }
  clientDedupMemory.set(fingerprint, now);

  const notif: NotificacionSistema = {
    id: `notif-${now}-${Math.random().toString(36).slice(2, 7)}`,
    sedeId,
    categoria: meta.categoria,
    tipoEvento: params.tipoEvento,
    titulo: params.titulo.trim(),
    mensaje: params.mensaje.trim(),
    fechaHora: new Date(now).toISOString(),
    timestamp: now,
    prioridad: params.prioridad || meta.prioridadPorDefecto,
    usuarioOrigenId: params.usuarioOrigenId || params.currentUser?.id,
    usuarioOrigenNombre: params.usuarioOrigenNombre || params.currentUser?.nombre || "Sistema",
    moduloOrigen: params.moduloOrigen,
    targetTab: params.targetTab || meta.requiereModulo || "notificaciones",
    targetRecordId: params.targetRecordId,
    targetProductCode: params.targetProductCode,
    targetFilter: params.targetFilter,
    departamentoDestino: params.departamentoDestino,
    restringirADepartamento: Boolean(params.restringirADepartamento),
    usuariosDestinoIds: params.usuariosDestinoIds,
    soloAdmin: typeof params.soloAdmin === "boolean" ? params.soloAdmin : Boolean(meta.soloAdminPorDefecto),
    requiereModulo: params.requiereModulo || meta.requiereModulo,
    leidaPor: [],
    eliminadaPor: [],
    fingerprint
  };

  // 1. Actualizar stream local e UI inmediata
  const baseList = params.existingNotifications || loadLocalNotificationsStream(sedeId);
  const nextList = [notif, ...baseList.filter((n) => n.id !== notif.id)].slice(0, 200);
  saveLocalNotificationsStream(sedeId, nextList);
  if (params.onLocalStreamUpdate) {
    params.onLocalStreamUpdate(nextList);
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("notificacion_emitida", { detail: notif }));
  }

  // 2. Persistir en Firestore bajo "configuracion/notificaciones_stream" para sincronización en tiempo real entre clientes conectados
  try {
    const cleanItems = JSON.parse(JSON.stringify(nextList.slice(0, 160)));
    await withFirestoreTimeout(
      setDoc(tenantDoc("configuracion", "notificaciones_stream", sedeId), {
        items: cleanItems,
        updatedAt: now
      }),
      4500
    );
  } catch (err) {
    if (!isQuotaError(err)) {
      console.warn("Notificación registrada localmente; Firestore diferido:", err);
    }
  }

  // 3. Evaluar si el navegador actual debe mostrar una notificación nativa del SO inmediatamente
  if (params.currentUser) {
    const currentPrefs = loadLocalUserNotificationPreferences(params.currentUser.id, sedeId);
    const devInfo = detectCurrentDeviceInfo();
    const pushChannel = devInfo.deviceType === "mobile" ? "pushMobile" : "pushDesktop";
    if (shouldUserReceiveNotification(params.currentUser, currentPrefs, notif, pushChannel)) {
      triggerLocalServiceWorkerNotification({
        title: notif.titulo,
        body: notif.mensaje,
        notificationId: notif.id,
        targetTab: notif.targetTab,
        targetRecordId: notif.targetRecordId,
        targetProductCode: notif.targetProductCode,
        targetFilter: notif.targetFilter,
        requireInteraction: notif.prioridad === "critica" || notif.prioridad === "alta"
      }).catch(() => {});
    }
  }

  // 4. Despachar al motor Web Push del servidor para entregas en segundo plano / app cerrada (Android, iOS PWA, Windows, Mac)
  try {
    const userPreferencesMap: Record<string, PreferenciasNotificacionUsuario> = {};
    if (params.currentUser) {
      userPreferencesMap[params.currentUser.id] = loadLocalUserNotificationPreferences(
        params.currentUser.id,
        sedeId
      );
    }
    const localDevices = await loadUserPushDevices("", sedeId);
    await fetch("/api/push/dispatch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sedeId,
        notification: notif,
        registeredUsers: params.registeredUsers || [],
        userPreferencesMap,
        extraDevices: localDevices
      })
    });
  } catch {}

  return notif;
}

export async function marcarNotificacionLeida(
  notifId: string,
  userId: string,
  sedeId: string,
  currentList: NotificacionSistema[],
  onUpdate?: (next: NotificacionSistema[]) => void
): Promise<NotificacionSistema[]> {
  const next = currentList.map((n) => {
    if (n.id !== notifId) return n;
    const prevLeida = Array.isArray(n.leidaPor) ? n.leidaPor : [];
    if (prevLeida.includes(userId)) return n;
    return {
      ...n,
      leidaPor: [...prevLeida, userId]
    };
  });

  saveLocalNotificationsStream(sedeId, next);
  if (onUpdate) onUpdate(next);

  try {
    const cleanItems = JSON.parse(JSON.stringify(next.slice(0, 160)));
    await withFirestoreTimeout(
      setDoc(tenantDoc("configuracion", "notificaciones_stream", sedeId), {
        items: cleanItems,
        updatedAt: Date.now()
      }),
      4500
    );
  } catch {}

  return next;
}

export async function marcarTodasNotificacionesLeidas(
  userId: string,
  sedeId: string,
  currentList: NotificacionSistema[],
  onUpdate?: (next: NotificacionSistema[]) => void
): Promise<NotificacionSistema[]> {
  const next = currentList.map((n) => {
    const prevLeida = Array.isArray(n.leidaPor) ? n.leidaPor : [];
    if (prevLeida.includes(userId)) return n;
    return {
      ...n,
      leidaPor: [...prevLeida, userId]
    };
  });

  saveLocalNotificationsStream(sedeId, next);
  if (onUpdate) onUpdate(next);

  try {
    const cleanItems = JSON.parse(JSON.stringify(next.slice(0, 160)));
    await withFirestoreTimeout(
      setDoc(tenantDoc("configuracion", "notificaciones_stream", sedeId), {
        items: cleanItems,
        updatedAt: Date.now()
      }),
      4500
    );
  } catch {}

  return next;
}

export async function eliminarNotificacionParaUsuario(
  notifId: string,
  userId: string,
  sedeId: string,
  currentList: NotificacionSistema[],
  onUpdate?: (next: NotificacionSistema[]) => void
): Promise<NotificacionSistema[]> {
  const next = currentList.map((n) => {
    if (n.id !== notifId) return n;
    const prevElim = Array.isArray(n.eliminadaPor) ? n.eliminadaPor : [];
    if (prevElim.includes(userId)) return n;
    return {
      ...n,
      eliminadaPor: [...prevElim, userId]
    };
  });

  saveLocalNotificationsStream(sedeId, next);
  if (onUpdate) onUpdate(next);

  try {
    await withFirestoreTimeout(
      setDoc(tenantDoc("configuracion", "notificaciones_stream", sedeId), {
        items: next.slice(0, 160),
        updatedAt: Date.now()
      }),
      4500
    );
  } catch {}

  return next;
}

export async function limpiarNotificacionesLeidasParaUsuario(
  userId: string,
  sedeId: string,
  currentList: NotificacionSistema[],
  onUpdate?: (next: NotificacionSistema[]) => void
): Promise<NotificacionSistema[]> {
  const next = currentList.map((n) => {
    const isRead = Array.isArray(n.leidaPor) && n.leidaPor.includes(userId);
    if (!isRead) return n;
    const prevElim = Array.isArray(n.eliminadaPor) ? n.eliminadaPor : [];
    if (prevElim.includes(userId)) return n;
    return {
      ...n,
      eliminadaPor: [...prevElim, userId]
    };
  });

  saveLocalNotificationsStream(sedeId, next);
  if (onUpdate) onUpdate(next);

  try {
    await withFirestoreTimeout(
      setDoc(tenantDoc("configuracion", "notificaciones_stream", sedeId), {
        items: next.slice(0, 160),
        updatedAt: Date.now()
      }),
      4500
    );
  } catch {}

  return next;
}

export async function fetchPushDeliveryLogs(
  sedeId = "principal"
): Promise<ResultadoEnvioPushLog[]> {
  try {
    const resp = await fetch(`/api/push/delivery-logs?sedeId=${encodeURIComponent(sedeId)}`);
    if (resp.ok) {
      const json = await resp.json();
      if (Array.isArray(json?.logs)) return json.logs;
    }
  } catch {}
  return [];
}
