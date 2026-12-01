import React, { useEffect, useMemo, useState } from "react";
import {
  Bell,
  BellOff,
  BellRing,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  Filter,
  Laptop,
  Monitor,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  Smartphone,
  Sliders,
  Sparkles,
  Trash2,
  UserCheck,
  Wifi,
  AlertTriangle,
  CheckCircle2,
  Info,
  Package,
  ClipboardList,
  ArrowLeftRight,
  DollarSign,
  Settings
} from "lucide-react";
import {
  CanalesNotificacionConfig,
  CategoriaNotificacionId,
  DispositivoPushRegistrado,
  NotificacionSistema,
  PreferenciasNotificacionUsuario,
  ResultadoEnvioPushLog,
  TipoEventoNotificacionId,
  User
} from "../types";
import {
  CATEGORIAS_NOTIFICACION_CATALOG,
  EVENTOS_NOTIFICACION_CATALOG,
  EVENTOS_META_MAP,
  cleanupInvalidSubscriptions,
  createDefaultPreferenciasUsuario,
  detectCurrentDeviceInfo,
  eliminarNotificacionParaUsuario,
  emitirNotificacionSistema,
  fetchPushDeliveryLogs,
  limpiarNotificacionesLeidasParaUsuario,
  loadUserNotificationPreferences,
  loadUserPushDevices,
  marcarNotificacionLeida,
  marcarTodasNotificacionesLeidas,
  saveUserNotificationPreferences,
  sendTestPushNotification,
  setAllPreferencesState,
  shouldUserReceiveNotification,
  subscribeCurrentDeviceToPush,
  unsubscribeDeviceFromPush
} from "../utils/notificacionesUtils";

interface NotificacionesPanelProps {
  currentUser: User;
  sedeId: string;
  registeredUsers: User[];
  notifications: NotificacionSistema[];
  userPreferences: PreferenciasNotificacionUsuario;
  onUpdateNotifications: (next: NotificacionSistema[]) => void;
  onUpdatePreferences: (next: PreferenciasNotificacionUsuario) => void;
  onNavigateToRelatedRecord: (notif: NotificacionSistema) => void;
  readOnly?: boolean;
}

type SubTabId = "centro" | "preferencias" | "dispositivos" | "auditoria";

export const NotificacionesPanel: React.FC<NotificacionesPanelProps> = ({
  currentUser,
  sedeId,
  registeredUsers,
  notifications,
  userPreferences,
  onUpdateNotifications,
  onUpdatePreferences,
  onNavigateToRelatedRecord
}) => {
  const [activeSubTab, setActiveSubTab] = useState<SubTabId>("centro");
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<"todas" | "no_leidas" | CategoriaNotificacionId>("todas");
  const [searchQuery, setSearchQuery] = useState("");
  const [prefSearchQuery, setPrefSearchQuery] = useState("");
  const [expandedCategories, setExpandedCategories] = useState<Record<CategoriaNotificacionId, boolean>>({
    ordenes_pedidos: true,
    movimientos_operaciones: true,
    inventario: true,
    administrativas: false,
    financieras: false
  });
  const [autoSaveStatus, setAutoSaveStatus] = useState<"idle" | "saving" | "saved">("saved");
  const [devices, setDevices] = useState<DispositivoPushRegistrado[]>([]);
  const [loadingDevices, setLoadingDevices] = useState(false);
  const [subscribingDevice, setSubscribingDevice] = useState(false);
  const [testingPush, setTestingPush] = useState(false);
  const [customDeviceAlias, setCustomDeviceAlias] = useState("");
  const [statusFeedback, setStatusFeedback] = useState<{
    type: "success" | "warning" | "error";
    text: string;
  } | null>(null);
  const [deliveryLogs, setDeliveryLogs] = useState<ResultadoEnvioPushLog[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);

  const currentDeviceInfo = useMemo(() => detectCurrentDeviceInfo(), [devices.length, subscribingDevice]);

  useEffect(() => {
    let mounted = true;
    const fetchInitial = async () => {
      setLoadingDevices(true);
      const list = await loadUserPushDevices(currentUser.id, sedeId);
      if (mounted) {
        setDevices(list);
        setLoadingDevices(false);
      }
    };
    fetchInitial();
    return () => {
      mounted = false;
    };
  }, [currentUser.id, sedeId]);

  useEffect(() => {
    if (activeSubTab === "auditoria") {
      setLoadingLogs(true);
      fetchPushDeliveryLogs(sedeId).then((logs) => {
        setDeliveryLogs(logs);
        setLoadingLogs(false);
      });
    }
  }, [activeSubTab, sedeId, notifications.length]);

  const showTemporaryFeedback = (type: "success" | "warning" | "error", text: string) => {
    setStatusFeedback({ type, text });
    window.setTimeout(() => {
      setStatusFeedback((prev) => (prev?.text === text ? null : prev));
    }, 6000);
  };

  // Filtrar notificaciones autorizadas para el usuario actual según su rol, sede, departamento y preferencias In-App
  const visibleNotifications = useMemo(() => {
    return notifications
      .filter((n) => shouldUserReceiveNotification(currentUser, userPreferences, n, "inApp"))
      .sort((a, b) => b.timestamp - a.timestamp);
  }, [notifications, currentUser, userPreferences]);

  const unreadCount = useMemo(() => {
    return visibleNotifications.filter(
      (n) => !Array.isArray(n.leidaPor) || !n.leidaPor.includes(currentUser.id)
    ).length;
  }, [visibleNotifications, currentUser.id]);

  const filteredNotifications = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return visibleNotifications.filter((n) => {
      const isUnread = !Array.isArray(n.leidaPor) || !n.leidaPor.includes(currentUser.id);
      if (selectedCategoryFilter === "no_leidas" && !isUnread) return false;
      if (
        selectedCategoryFilter !== "todas" &&
        selectedCategoryFilter !== "no_leidas" &&
        n.categoria !== selectedCategoryFilter
      ) {
        return false;
      }
      if (!q) return true;
      const evMeta = EVENTOS_META_MAP[n.tipoEvento];
      return (
        n.titulo.toLowerCase().includes(q) ||
        n.mensaje.toLowerCase().includes(q) ||
        (n.usuarioOrigenNombre || "").toLowerCase().includes(q) ||
        (n.moduloOrigen || "").toLowerCase().includes(q) ||
        (n.departamentoDestino || "").toLowerCase().includes(q) ||
        (evMeta?.titulo || "").toLowerCase().includes(q)
      );
    });
  }, [visibleNotifications, selectedCategoryFilter, searchQuery, currentUser.id]);

  // Guardado automático de preferencias
  const persistPreferencesChange = async (nextPrefs: PreferenciasNotificacionUsuario) => {
    setAutoSaveStatus("saving");
    onUpdatePreferences(nextPrefs);
    await saveUserNotificationPreferences(nextPrefs);
    setAutoSaveStatus("saved");
  };

  const handleToggleGlobal = async () => {
    const next: PreferenciasNotificacionUsuario = {
      ...userPreferences,
      globalEnabled: !userPreferences.globalEnabled,
      updatedAt: Date.now()
    };
    await persistPreferencesChange(next);
  };

  const handleActivateAll = async () => {
    const next = setAllPreferencesState(userPreferences, true);
    await persistPreferencesChange(next);
    showTemporaryFeedback("success", "Todas las notificaciones y canales han sido activados.");
  };

  const handleDeactivateAll = async () => {
    const next = setAllPreferencesState(userPreferences, false);
    await persistPreferencesChange(next);
    showTemporaryFeedback("warning", "Todas las notificaciones han sido desactivadas para tu usuario.");
  };

  const handleRestoreDefaults = async () => {
    const defaults = createDefaultPreferenciasUsuario(currentUser.id, sedeId);
    await persistPreferencesChange(defaults);
    showTemporaryFeedback("success", "Preferencias restauradas a los valores predeterminados.");
  };

  const handleToggleCategoryMaster = async (catId: CategoriaNotificacionId) => {
    const currentCat = userPreferences.categorias[catId];
    const nextEnabled = !currentCat.enabled;

    const nextEventos = { ...userPreferences.eventos };
    for (const ev of EVENTOS_NOTIFICACION_CATALOG) {
      if (ev.categoria === catId) {
        nextEventos[ev.id] = {
          ...nextEventos[ev.id],
          enabled: nextEnabled
        };
      }
    }

    const next: PreferenciasNotificacionUsuario = {
      ...userPreferences,
      globalEnabled: nextEnabled ? true : userPreferences.globalEnabled,
      categorias: {
        ...userPreferences.categorias,
        [catId]: {
          ...currentCat,
          enabled: nextEnabled
        }
      },
      eventos: nextEventos,
      updatedAt: Date.now()
    };
    await persistPreferencesChange(next);
  };

  const handleToggleCategoryChannel = async (
    catId: CategoriaNotificacionId,
    channel: keyof CanalesNotificacionConfig
  ) => {
    const currentCat = userPreferences.categorias[catId];
    const nextVal = !currentCat.canales[channel];

    const nextEventos = { ...userPreferences.eventos };
    for (const ev of EVENTOS_NOTIFICACION_CATALOG) {
      if (ev.categoria === catId) {
        nextEventos[ev.id] = {
          ...nextEventos[ev.id],
          canales: {
            ...nextEventos[ev.id].canales,
            [channel]: nextVal
          }
        };
      }
    }

    const next: PreferenciasNotificacionUsuario = {
      ...userPreferences,
      categorias: {
        ...userPreferences.categorias,
        [catId]: {
          ...currentCat,
          canales: {
            ...currentCat.canales,
            [channel]: nextVal
          }
        }
      },
      eventos: nextEventos,
      updatedAt: Date.now()
    };
    await persistPreferencesChange(next);
  };

  const handleToggleEvent = async (evId: TipoEventoNotificacionId, catId: CategoriaNotificacionId) => {
    const currentEv = userPreferences.eventos[evId];
    const nextEnabled = !currentEv.enabled;

    const next: PreferenciasNotificacionUsuario = {
      ...userPreferences,
      globalEnabled: nextEnabled ? true : userPreferences.globalEnabled,
      categorias: {
        ...userPreferences.categorias,
        [catId]: {
          ...userPreferences.categorias[catId],
          enabled: nextEnabled ? true : userPreferences.categorias[catId].enabled
        }
      },
      eventos: {
        ...userPreferences.eventos,
        [evId]: {
          ...currentEv,
          enabled: nextEnabled
        }
      },
      updatedAt: Date.now()
    };
    await persistPreferencesChange(next);
  };

  const handleToggleEventChannel = async (
    evId: TipoEventoNotificacionId,
    channel: keyof CanalesNotificacionConfig
  ) => {
    const currentEv = userPreferences.eventos[evId];
    const nextVal = !currentEv.canales[channel];
    const next: PreferenciasNotificacionUsuario = {
      ...userPreferences,
      eventos: {
        ...userPreferences.eventos,
        [evId]: {
          ...currentEv,
          canales: {
            ...currentEv.canales,
            [channel]: nextVal
          }
        }
      },
      updatedAt: Date.now()
    };
    await persistPreferencesChange(next);
  };

  const handleSubscribeThisDevice = async () => {
    setSubscribingDevice(true);
    const res = await subscribeCurrentDeviceToPush(currentUser, sedeId, customDeviceAlias);
    const list = await loadUserPushDevices(currentUser.id, sedeId);
    setDevices(list);
    setSubscribingDevice(false);

    if (res.ok) {
      setCustomDeviceAlias("");
      showTemporaryFeedback(
        "success",
        `Dispositivo «${res.device?.deviceLabel}» vinculado y activo para notificaciones Push en segundo plano.`
      );
    } else {
      showTemporaryFeedback("error", res.error || "No se pudo vincular el dispositivo.");
    }
  };

  const handleUnlinkDevice = async (deviceId: string) => {
    setLoadingDevices(true);
    const updated = await unsubscribeDeviceFromPush(deviceId, currentUser.id, sedeId);
    setDevices(updated);
    setLoadingDevices(false);
    showTemporaryFeedback("warning", "Dispositivo desvinculado correctamente.");
  };

  const handleCleanupInvalidDevices = async () => {
    setLoadingDevices(true);
    const res = await cleanupInvalidSubscriptions(currentUser.id, sedeId);
    setDevices(res.devices);
    setLoadingDevices(false);
    showTemporaryFeedback(
      "success",
      res.removedCount > 0
        ? `Se eliminaron ${res.removedCount} suscripción(es) inválida(s) o expirada(s).`
        : "Todas las suscripciones vinculadas se encuentran válidas y activas."
    );
  };

  const handleSendTestNotification = async (deviceId?: string) => {
    setTestingPush(true);
    const res = await sendTestPushNotification(currentUser, sedeId, deviceId);
    await emitirNotificacionSistema({
      sedeId,
      tipoEvento: "alertas_sistema",
      titulo: "Verificación de Notificación en Tiempo Real",
      mensaje: `Prueba ejecutada por ${currentUser.nombre} en ${currentDeviceInfo.deviceLabel}. Los canales In-App y Push están operativos.`,
      moduloOrigen: "Notificaciones",
      targetTab: "notificaciones",
      currentUser,
      registeredUsers,
      existingNotifications: notifications,
      onLocalStreamUpdate: onUpdateNotifications,
      dedupWindowMs: 1000
    });
    setTestingPush(false);
    showTemporaryFeedback(res.ok ? "success" : "warning", res.message);
  };

  const isThisDeviceLinked = useMemo(() => {
    return devices.some((d) => d.id === currentDeviceInfo.deviceId && d.active);
  }, [devices, currentDeviceInfo.deviceId]);

  const getCategoryIcon = (catId: CategoriaNotificacionId) => {
    switch (catId) {
      case "ordenes_pedidos":
        return <ClipboardList className="w-4 h-4 text-indigo-400" />;
      case "movimientos_operaciones":
        return <ArrowLeftRight className="w-4 h-4 text-emerald-400" />;
      case "inventario":
        return <Package className="w-4 h-4 text-amber-400" />;
      case "administrativas":
        return <Settings className="w-4 h-4 text-purple-400" />;
      case "financieras":
        return <DollarSign className="w-4 h-4 text-sky-400" />;
    }
  };

  const getPriorityBadge = (prio: NotificacionSistema["prioridad"]) => {
    switch (prio) {
      case "critica":
        return (
          <span className="px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded bg-rose-500/20 text-rose-300 border border-rose-500/30">
            Crítica
          </span>
        );
      case "alta":
        return (
          <span className="px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded bg-amber-500/20 text-amber-300 border border-amber-500/30">
            Alta
          </span>
        );
      case "normal":
        return (
          <span className="px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider rounded bg-sky-500/15 text-sky-300 border border-sky-500/25">
            Normal
          </span>
        );
      default:
        return (
          <span className="px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider rounded bg-slate-700/60 text-slate-300 border border-slate-600">
            Info
          </span>
        );
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Encabezado Principal del Módulo */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 sm:p-6 shadow-xl">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-2xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center shrink-0">
              <BellRing className="w-6 h-6 text-indigo-400" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
                  Centro de Notificaciones Push y Preferencias
                </h1>
                {unreadCount > 0 && (
                  <span className="px-2.5 py-0.5 text-xs font-bold rounded-full bg-indigo-600 text-white shadow-sm">
                    {unreadCount} sin leer
                  </span>
                )}
              </div>
              <p className="text-xs sm:text-sm text-slate-400 mt-1">
                Alertas en tiempo real multidispositivo (Android, iPhone/iPad PWA, Windows y Mac) con preferencias independientes para{" "}
                <span className="text-slate-200 font-semibold">{currentUser.nombre}</span>.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => handleSendTestNotification()}
              disabled={testingPush}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-semibold transition-all shadow-sm cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              {testingPush ? "Enviando prueba..." : "Probar Notificación Push"}
            </button>

            <button
              type="button"
              onClick={handleToggleGlobal}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                userPreferences.globalEnabled
                  ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/25"
                  : "bg-rose-500/15 text-rose-300 border-rose-500/30 hover:bg-rose-500/25"
              }`}
            >
              {userPreferences.globalEnabled ? (
                <>
                  <Bell className="w-3.5 h-3.5" />
                  Alertas Activas
                </>
              ) : (
                <>
                  <BellOff className="w-3.5 h-3.5" />
                  Alertas Pausadas
                </>
              )}
            </button>
          </div>
        </div>

        {/* Estado de permisos y dispositivo actual */}
        <div className="mt-5 pt-4 border-t border-slate-800/80 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-slate-950/60 border border-slate-800/80 rounded-xl p-3 flex items-center gap-3">
            {currentDeviceInfo.deviceType === "mobile" ? (
              <Smartphone className="w-5 h-5 text-indigo-400 shrink-0" />
            ) : (
              <Laptop className="w-5 h-5 text-indigo-400 shrink-0" />
            )}
            <div className="min-w-0">
              <div className="text-[11px] text-slate-400">Dispositivo Actual</div>
              <div className="text-xs font-semibold text-slate-200 truncate">
                {currentDeviceInfo.deviceLabel}
              </div>
            </div>
          </div>

          <div className="bg-slate-950/60 border border-slate-800/80 rounded-xl p-3 flex items-center gap-3">
            <ShieldCheck
              className={`w-5 h-5 shrink-0 ${
                currentDeviceInfo.permissionState === "granted"
                  ? "text-emerald-400"
                  : currentDeviceInfo.permissionState === "denied"
                  ? "text-rose-400"
                  : "text-amber-400"
              }`}
            />
            <div className="min-w-0">
              <div className="text-[11px] text-slate-400">Permiso del Navegador</div>
              <div className="text-xs font-semibold text-slate-200 truncate">
                {currentDeviceInfo.permissionState === "granted"
                  ? "Concedido (Push habilitado)"
                  : currentDeviceInfo.permissionState === "denied"
                  ? "Bloqueado en navegador"
                  : currentDeviceInfo.permissionState === "default"
                  ? "Pendiente de conceder permiso"
                  : "Requiere instalar PWA"}
              </div>
            </div>
          </div>

          <div className="bg-slate-950/60 border border-slate-800/80 rounded-xl p-3 flex items-center gap-3">
            <Wifi
              className={`w-5 h-5 shrink-0 ${
                isThisDeviceLinked ? "text-emerald-400" : "text-amber-400"
              }`}
            />
            <div className="min-w-0">
              <div className="text-[11px] text-slate-400">Estado de Vinculación Push</div>
              <div className="text-xs font-semibold text-slate-200 truncate">
                {isThisDeviceLinked
                  ? `Vinculado (${devices.length} disp. en tu cuenta)`
                  : "Sin vincular en segundo plano"}
              </div>
            </div>
          </div>

          <div className="bg-slate-950/60 border border-slate-800/80 rounded-xl p-3 flex items-center justify-between gap-2">
            <div>
              <div className="text-[11px] text-slate-400">Guardado Automático</div>
              <div className="text-xs font-semibold text-emerald-400 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5" />
                {autoSaveStatus === "saving" ? "Sincronizando..." : "Preferencias sincronizadas"}
              </div>
            </div>
            {!isThisDeviceLinked && (
              <button
                type="button"
                onClick={handleSubscribeThisDevice}
                disabled={subscribingDevice}
                className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold transition-all cursor-pointer shrink-0"
              >
                {subscribingDevice ? "Activando..." : "Vincular ahora"}
              </button>
            )}
          </div>
        </div>

        {statusFeedback && (
          <div
            className={`mt-4 px-4 py-3 rounded-xl border text-xs font-medium flex items-center justify-between gap-3 ${
              statusFeedback.type === "success"
                ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
                : statusFeedback.type === "warning"
                ? "bg-amber-500/10 border-amber-500/30 text-amber-300"
                : "bg-rose-500/10 border-rose-500/30 text-rose-300"
            }`}
          >
            <div className="flex items-center gap-2">
              {statusFeedback.type === "success" ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0" />
              )}
              <span>{statusFeedback.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setStatusFeedback(null)}
              className="text-[11px] underline opacity-80 hover:opacity-100 cursor-pointer"
            >
              Cerrar
            </button>
          </div>
        )}
      </div>

      {/* Pestañas de Navegación del Módulo */}
      <div className="flex flex-wrap items-center gap-2 bg-slate-900/80 border border-slate-800 p-1.5 rounded-2xl">
        <button
          type="button"
          onClick={() => setActiveSubTab("centro")}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
            activeSubTab === "centro"
              ? "bg-indigo-600 text-white shadow-sm"
              : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/60"
          }`}
        >
          <Bell className="w-4 h-4" />
          <span>Centro de Notificaciones</span>
          {unreadCount > 0 && (
            <span
              className={`px-1.5 py-0.2 text-[11px] rounded-full font-bold ${
                activeSubTab === "centro"
                  ? "bg-white text-indigo-700"
                  : "bg-indigo-500/20 text-indigo-300"
              }`}
            >
              {unreadCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab("preferencias")}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
            activeSubTab === "preferencias"
              ? "bg-indigo-600 text-white shadow-sm"
              : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/60"
          }`}
        >
          <Sliders className="w-4 h-4" />
          <span>Configuración y Preferencias (50 Eventos)</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab("dispositivos")}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
            activeSubTab === "dispositivos"
              ? "bg-indigo-600 text-white shadow-sm"
              : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/60"
          }`}
        >
          <Smartphone className="w-4 h-4" />
          <span>Mis Dispositivos Push ({devices.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab("auditoria")}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
            activeSubTab === "auditoria"
              ? "bg-indigo-600 text-white shadow-sm"
              : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/60"
          }`}
        >
          <Wifi className="w-4 h-4" />
          <span>Auditoría de Envíos Push</span>
        </button>
      </div>

      {/* ============================================================================
          SUB-TAB 1: CENTRO DE NOTIFICACIONES DENTRO DE LA APLICACIÓN
         ============================================================================ */}
      {activeSubTab === "centro" && (
        <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 space-y-5">
          {/* Barra de Filtros y Acciones Masivas */}
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedCategoryFilter("todas")}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                  selectedCategoryFilter === "todas"
                    ? "bg-indigo-600 text-white"
                    : "bg-slate-800/80 text-slate-300 hover:bg-slate-800"
                }`}
              >
                Todas ({visibleNotifications.length})
              </button>
              <button
                type="button"
                onClick={() => setSelectedCategoryFilter("no_leidas")}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                  selectedCategoryFilter === "no_leidas"
                    ? "bg-indigo-600 text-white"
                    : "bg-slate-800/80 text-slate-300 hover:bg-slate-800"
                }`}
              >
                No leídas ({unreadCount})
              </button>
              {CATEGORIAS_NOTIFICACION_CATALOG.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategoryFilter(cat.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                    selectedCategoryFilter === cat.id
                      ? "bg-indigo-600 text-white"
                      : "bg-slate-800/80 text-slate-300 hover:bg-slate-800"
                  }`}
                >
                  {getCategoryIcon(cat.id)}
                  <span>{cat.titulo.replace("Notificaciones de ", "").replace("Notificaciones ", "")}</span>
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar por orden, producto, usuario..."
                  className="w-full pl-8 pr-3 py-1.5 bg-slate-950 border border-slate-800 rounded-xl text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
                />
              </div>

              <button
                type="button"
                onClick={() =>
                  marcarTodasNotificacionesLeidas(
                    currentUser.id,
                    sedeId,
                    notifications,
                    onUpdateNotifications
                  )
                }
                disabled={unreadCount === 0}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 text-xs font-semibold transition-all cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5 text-emerald-400" />
                <span>Marcar todas leídas</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  limpiarNotificacionesLeidasParaUsuario(
                    currentUser.id,
                    sedeId,
                    notifications,
                    onUpdateNotifications
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-rose-950/60 text-slate-300 hover:text-rose-300 text-xs font-semibold transition-all cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Limpiar leídas</span>
              </button>
            </div>
          </div>

          {/* Lista de Notificaciones */}
          {filteredNotifications.length === 0 ? (
            <div className="py-14 text-center border border-dashed border-slate-800 rounded-2xl bg-slate-950/40">
              <Bell className="w-10 h-10 text-slate-600 mx-auto mb-3" />
              <p className="text-sm font-semibold text-slate-300">
                No hay notificaciones en esta vista
              </p>
              <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                Las alertas de órdenes, consumos, movimientos, inventario, usuarios y finanzas aparecerán aquí en tiempo real según tus preferencias.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredNotifications.map((notif) => {
                const isUnread =
                  !Array.isArray(notif.leidaPor) || !notif.leidaPor.includes(currentUser.id);
                const evMeta = EVENTOS_META_MAP[notif.tipoEvento];
                return (
                  <div
                    key={notif.id}
                    className={`group rounded-2xl border p-4 transition-all ${
                      isUnread
                        ? "bg-indigo-950/20 border-indigo-500/40 hover:border-indigo-400/60"
                        : "bg-slate-950/50 border-slate-800/80 hover:border-slate-700"
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div
                        className="flex items-start gap-3.5 flex-1 cursor-pointer"
                        onClick={() => {
                          if (isUnread) {
                            marcarNotificacionLeida(
                              notif.id,
                              currentUser.id,
                              sedeId,
                              notifications,
                              onUpdateNotifications
                            );
                          }
                          onNavigateToRelatedRecord(notif);
                        }}
                      >
                        <div
                          className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5 border ${
                            isUnread
                              ? "bg-indigo-500/20 border-indigo-500/40"
                              : "bg-slate-900 border-slate-800"
                          }`}
                        >
                          {getCategoryIcon(notif.categoria)}
                        </div>

                        <div className="space-y-1 min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            {isUnread && (
                              <span
                                className="w-2 h-2 rounded-full bg-indigo-400 shrink-0"
                                title="No leída"
                              />
                            )}
                            <span className="text-sm font-bold text-white">
                              {notif.titulo}
                            </span>
                            {getPriorityBadge(notif.prioridad)}
                            {evMeta && (
                              <span className="px-2 py-0.5 text-[10px] rounded bg-slate-800 text-slate-300 border border-slate-700">
                                {evMeta.titulo}
                              </span>
                            )}
                          </div>

                          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                            {notif.mensaje}
                          </p>

                          <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px] text-slate-400">
                            <span className="inline-flex items-center gap-1">
                              <Clock className="w-3 h-3 text-slate-500" />
                              {new Date(notif.timestamp).toLocaleString("es-DO", {
                                dateStyle: "short",
                                timeStyle: "short"
                              })}
                            </span>
                            {notif.usuarioOrigenNombre && (
                              <span className="inline-flex items-center gap-1">
                                <UserCheck className="w-3 h-3 text-slate-500" />
                                Por: <strong className="text-slate-300">{notif.usuarioOrigenNombre}</strong>
                              </span>
                            )}
                            {notif.moduloOrigen && (
                              <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-800 text-slate-300">
                                Módulo: {notif.moduloOrigen}
                              </span>
                            )}
                            {notif.departamentoDestino && (
                              <span className="px-2 py-0.5 rounded bg-indigo-500/10 border border-indigo-500/20 text-indigo-300">
                                Dpto: {notif.departamentoDestino}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                        <button
                          type="button"
                          onClick={() => {
                            if (isUnread) {
                              marcarNotificacionLeida(
                                notif.id,
                                currentUser.id,
                                sedeId,
                                notifications,
                                onUpdateNotifications
                              );
                            }
                            onNavigateToRelatedRecord(notif);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600/20 hover:bg-indigo-600 text-indigo-300 hover:text-white border border-indigo-500/30 text-xs font-semibold transition-all cursor-pointer"
                          title="Abrir registro o módulo relacionado"
                        >
                          <span>Abrir</span>
                          <ExternalLink className="w-3 h-3" />
                        </button>

                        {isUnread && (
                          <button
                            type="button"
                            onClick={() =>
                              marcarNotificacionLeida(
                                notif.id,
                                currentUser.id,
                                sedeId,
                                notifications,
                                onUpdateNotifications
                              )
                            }
                            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-emerald-300 transition-all cursor-pointer"
                            title="Marcar como leída"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() =>
                            eliminarNotificacionParaUsuario(
                              notif.id,
                              currentUser.id,
                              sedeId,
                              notifications,
                              onUpdateNotifications
                            )
                          }
                          className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-950 text-slate-400 hover:text-rose-300 transition-all cursor-pointer"
                          title="Eliminar notificación"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ============================================================================
          SUB-TAB 2: PREFERENCIAS INDIVIDUALES POR CATEGORÍA, EVENTO Y CANAL
         ============================================================================ */}
      {activeSubTab === "preferencias" && (
        <div className="space-y-5">
          {/* Controles Globales de Preferencias */}
          <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div>
              <h2 className="text-base font-bold text-white">
                Personalización Individual de Alertas y Canales ({currentUser.nombre})
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Tus cambios se guardan automáticamente y aplican únicamente a tu usuario sin afectar a los demás.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-full sm:w-56">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={prefSearchQuery}
                  onChange={(e) => setPrefSearchQuery(e.target.value)}
                  placeholder="Filtrar evento..."
                  className="w-full pl-8 pr-3 py-1.5 bg-slate-950 border border-slate-800 rounded-xl text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
                />
              </div>

              <button
                type="button"
                onClick={handleActivateAll}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/30 text-xs font-semibold transition-all cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>Activar todas</span>
              </button>

              <button
                type="button"
                onClick={handleDeactivateAll}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-600/20 hover:bg-rose-600/30 text-rose-300 border border-rose-500/30 text-xs font-semibold transition-all cursor-pointer"
              >
                <BellOff className="w-3.5 h-3.5" />
                <span>Desactivar todas</span>
              </button>

              <button
                type="button"
                onClick={handleRestoreDefaults}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold transition-all cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Restaurar predeterminadas</span>
              </button>
            </div>
          </div>

          {/* Tarjetas por Categoría (A, B, C, D, E) */}
          {CATEGORIAS_NOTIFICACION_CATALOG.map((cat) => {
            const catPref = userPreferences.categorias[cat.id];
            const catEvents = EVENTOS_NOTIFICACION_CATALOG.filter((ev) => {
              if (ev.categoria !== cat.id) return false;
              const q = prefSearchQuery.trim().toLowerCase();
              if (!q) return true;
              return (
                ev.titulo.toLowerCase().includes(q) ||
                ev.descripcion.toLowerCase().includes(q)
              );
            });

            if (prefSearchQuery.trim() && catEvents.length === 0) return null;

            const isExpanded = expandedCategories[cat.id] || Boolean(prefSearchQuery.trim());
            const activeEventsCount = catEvents.filter(
              (ev) => userPreferences.eventos[ev.id]?.enabled
            ).length;

            return (
              <div
                key={cat.id}
                className="bg-slate-900/90 border border-slate-800 rounded-2xl overflow-hidden shadow-lg"
              >
                {/* Cabecera de la Categoría con Interruptor General y Canales de Categoría */}
                <div className="p-4 sm:p-5 bg-slate-950/60 border-b border-slate-800/80 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                  <div className="flex items-start gap-3.5">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedCategories((prev) => ({
                          ...prev,
                          [cat.id]: !prev[cat.id]
                        }))
                      }
                      className="w-9 h-9 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-center text-slate-300 hover:text-white cursor-pointer shrink-0 mt-0.5"
                    >
                      {isExpanded ? (
                        <ChevronUp className="w-4 h-4" />
                      ) : (
                        <ChevronDown className="w-4 h-4" />
                      )}
                    </button>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2 py-0.5 text-xs font-extrabold rounded-md bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                          {cat.codigoLetra}
                        </span>
                        <h3 className="text-sm sm:text-base font-bold text-white">
                          {cat.titulo}
                        </h3>
                        <span className="text-xs text-slate-400">
                          ({activeEventsCount}/{catEvents.length} activos)
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 mt-0.5">{cat.descripcion}</p>
                    </div>
                  </div>

                  {/* Controles de Canales de la Categoría + Switch Maestro */}
                  <div className="flex flex-wrap items-center gap-2 self-end lg:self-center">
                    <button
                      type="button"
                      onClick={() => handleToggleCategoryChannel(cat.id, "inApp")}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-all cursor-pointer ${
                        catPref?.canales?.inApp
                          ? "bg-indigo-500/15 text-indigo-300 border-indigo-500/30"
                          : "bg-slate-900 text-slate-500 border-slate-800"
                      }`}
                      title="Activar/desactivar notificaciones dentro de la aplicación para toda esta categoría"
                    >
                      <Bell className="w-3 h-3" />
                      <span>En la App</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleCategoryChannel(cat.id, "pushMobile")}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-all cursor-pointer ${
                        catPref?.canales?.pushMobile
                          ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                          : "bg-slate-900 text-slate-500 border-slate-800"
                      }`}
                      title="Activar/desactivar notificaciones Push en móviles (Android / iPhone) para toda esta categoría"
                    >
                      <Smartphone className="w-3 h-3" />
                      <span>Push Móvil</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleCategoryChannel(cat.id, "pushDesktop")}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-all cursor-pointer ${
                        catPref?.canales?.pushDesktop
                          ? "bg-sky-500/15 text-sky-300 border-sky-500/30"
                          : "bg-slate-900 text-slate-500 border-slate-800"
                      }`}
                      title="Activar/desactivar notificaciones Push en computadoras (Windows / Mac) para toda esta categoría"
                    >
                      <Monitor className="w-3 h-3" />
                      <span>Push PC</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleCategoryMaster(cat.id)}
                      className={`ml-2 inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                        catPref?.enabled
                          ? "bg-emerald-600 text-white border-emerald-500"
                          : "bg-slate-800 text-slate-400 border-slate-700"
                      }`}
                    >
                      <span>{catPref?.enabled ? "Categoría Activa" : "Categoría Inactiva"}</span>
                    </button>
                  </div>
                </div>

                {/* Lista de Eventos Individuales de la Categoría */}
                {isExpanded && (
                  <div className="divide-y divide-slate-800/60">
                    {catEvents.map((ev) => {
                      const evPref = userPreferences.eventos[ev.id] || {
                        enabled: ev.defaultEnabled,
                        canales: ev.defaultCanales
                      };
                      const isEffectiveEnabled =
                        userPreferences.globalEnabled && catPref?.enabled && evPref.enabled;

                      return (
                        <div
                          key={ev.id}
                          className={`p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                            isEffectiveEnabled ? "bg-slate-900/40" : "bg-slate-950/40 opacity-65"
                          }`}
                        >
                          <div className="space-y-0.5 pr-4">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-xs sm:text-sm font-semibold text-slate-100">
                                {ev.titulo}
                              </span>
                              {ev.soloAdminPorDefecto && (
                                <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-purple-500/15 text-purple-300 border border-purple-500/30">
                                  Administrativo
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-400">{ev.descripcion}</p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0 self-end sm:self-center">
                            {/* Canales por Evento */}
                            <button
                              type="button"
                              onClick={() => handleToggleEventChannel(ev.id, "inApp")}
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium border transition-all cursor-pointer ${
                                evPref.canales?.inApp
                                  ? "bg-indigo-500/15 text-indigo-300 border-indigo-500/30"
                                  : "bg-slate-950 text-slate-500 border-slate-800"
                              }`}
                              title="Recibir dentro de la aplicación"
                            >
                              <Bell className="w-3 h-3" />
                              <span>App</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleToggleEventChannel(ev.id, "pushMobile")}
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium border transition-all cursor-pointer ${
                                evPref.canales?.pushMobile
                                  ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                                  : "bg-slate-950 text-slate-500 border-slate-800"
                              }`}
                              title="Recibir Push en Móviles (Android / iOS)"
                            >
                              <Smartphone className="w-3 h-3" />
                              <span>Móvil</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleToggleEventChannel(ev.id, "pushDesktop")}
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium border transition-all cursor-pointer ${
                                evPref.canales?.pushDesktop
                                  ? "bg-sky-500/15 text-sky-300 border-sky-500/30"
                                  : "bg-slate-950 text-slate-500 border-slate-800"
                              }`}
                              title="Recibir Push en Computadoras (Windows / Mac)"
                            >
                              <Monitor className="w-3 h-3" />
                              <span>PC</span>
                            </button>

                            {/* Interruptor Individual del Evento */}
                            <button
                              type="button"
                              role="switch"
                              aria-checked={evPref.enabled}
                              onClick={() => handleToggleEvent(ev.id, cat.id)}
                              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
                                evPref.enabled ? "bg-indigo-600" : "bg-slate-700"
                              }`}
                            >
                              <span
                                className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                                  evPref.enabled ? "translate-x-5" : "translate-x-0"
                                }`}
                              />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* ============================================================================
          SUB-TAB 3: GESTIÓN DE DISPOSITIVOS VINCULADOS (ANDROID, IOS, WINDOWS, MAC)
         ============================================================================ */}
      {activeSubTab === "dispositivos" && (
        <div className="space-y-5">
          {/* Tarjeta para Vincular o Reactivar el Dispositivo Actual */}
          <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
              <div>
                <h2 className="text-base font-bold text-white flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-indigo-400" />
                  <span>Vincular Dispositivo Actual para Notificaciones Push en Segundo Plano</span>
                </h2>
                <p className="text-xs text-slate-400 mt-1">
                  Permite recibir alertas automáticas incluso cuando el navegador esté minimizado o la aplicación esté cerrada.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={customDeviceAlias}
                  onChange={(e) => setCustomDeviceAlias(e.target.value)}
                  placeholder={`Alias opcional (ej. ${currentDeviceInfo.platform} de ${currentUser.nombre})`}
                  className="px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500 w-64"
                />
                <button
                  type="button"
                  onClick={handleSubscribeThisDevice}
                  disabled={subscribingDevice}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold transition-all cursor-pointer shadow-sm"
                >
                  <BellRing className="w-4 h-4" />
                  <span>
                    {subscribingDevice
                      ? "Vinculando..."
                      : isThisDeviceLinked
                      ? "Reactivar / Actualizar Suscripción Push"
                      : "Activar y Vincular este Dispositivo"}
                  </span>
                </button>
              </div>
            </div>

            {/* Guía rápida de compatibilidad multidispositivo */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 pt-2">
              <div className="p-3.5 rounded-xl bg-slate-950/60 border border-slate-800/80 space-y-1">
                <div className="text-xs font-bold text-emerald-400 flex items-center gap-1.5">
                  <Smartphone className="w-3.5 h-3.5" />
                  <span>Android (Chrome / Edge)</span>
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Soporte completo de Web Push en segundo plano y con la aplicación cerrada mediante Service Worker.
                </p>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-950/60 border border-slate-800/80 space-y-1">
                <div className="text-xs font-bold text-indigo-400 flex items-center gap-1.5">
                  <Smartphone className="w-3.5 h-3.5" />
                  <span>iPhone y iPad (iOS 16.4+)</span>
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Abre en Safari, pulsa <strong>Compartir → Agregar a pantalla de inicio</strong>, abre la PWA instalada y activa aquí tus notificaciones.
                </p>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-950/60 border border-slate-800/80 space-y-1">
                <div className="text-xs font-bold text-sky-400 flex items-center gap-1.5">
                  <Monitor className="w-3.5 h-3.5" />
                  <span>Windows (Chrome / Edge)</span>
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Entrega notificaciones nativas en el Centro de Actividades de Windows 10/11 aun con la ventana minimizada.
                </p>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-950/60 border border-slate-800/80 space-y-1">
                <div className="text-xs font-bold text-purple-400 flex items-center gap-1.5">
                  <Laptop className="w-3.5 h-3.5" />
                  <span>macOS (Safari / Chrome)</span>
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Integración directa con el Centro de Notificaciones de macOS con apertura rápida del registro relacionado.
                </p>
              </div>
            </div>
          </div>

          {/* Lista de Dispositivos Vinculados del Usuario */}
          <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm sm:text-base font-bold text-white">
                  Dispositivos Registrados en tu Cuenta ({devices.length})
                </h3>
                <p className="text-xs text-slate-400">
                  Puedes mantener varios teléfonos, tabletas y computadoras vinculados simultáneamente.
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCleanupInvalidDevices}
                  disabled={loadingDevices}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition-all cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingDevices ? "animate-spin" : ""}`} />
                  <span>Limpiar suscripciones inválidas</span>
                </button>
              </div>
            </div>

            {devices.length === 0 ? (
              <div className="py-10 text-center border border-dashed border-slate-800 rounded-2xl bg-slate-950/40">
                <Smartphone className="w-9 h-9 text-slate-600 mx-auto mb-2" />
                <p className="text-sm font-semibold text-slate-300">
                  Aún no tienes dispositivos vinculados para Push en segundo plano
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  Haz clic en «Activar y Vincular este Dispositivo» arriba para registrar este navegador.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {devices.map((dev) => {
                  const isCurrent = dev.id === currentDeviceInfo.deviceId;
                  const hasEncryptedKeys = Boolean(dev.endpoint && dev.keys?.p256dh && dev.keys?.auth);

                  return (
                    <div
                      key={dev.id}
                      className={`p-4 rounded-2xl border flex flex-col justify-between gap-3 ${
                        isCurrent
                          ? "bg-indigo-950/20 border-indigo-500/40"
                          : "bg-slate-950/60 border-slate-800"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3">
                          <div className="w-10 h-10 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-center shrink-0">
                            {dev.deviceType === "mobile" ? (
                              <Smartphone className="w-5 h-5 text-emerald-400" />
                            ) : (
                              <Laptop className="w-5 h-5 text-sky-400" />
                            )}
                          </div>
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-bold text-white">
                                {dev.deviceLabel}
                              </span>
                              {isCurrent && (
                                <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-indigo-600 text-white">
                                  Este dispositivo
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-slate-400 mt-0.5">
                              Tipo:{" "}
                              <strong className="text-slate-300">
                                {dev.deviceType === "mobile" ? "Móvil (Android / iOS)" : "Computadora (PC / Mac)"}
                              </strong>{" "}
                              • {dev.browser}
                            </div>
                            <div className="text-[11px] text-slate-500 mt-1">
                              Última actividad:{" "}
                              {new Date(dev.lastActiveAt).toLocaleString("es-DO", {
                                dateStyle: "short",
                                timeStyle: "short"
                              })}
                            </div>
                          </div>
                        </div>

                        <span
                          className={`px-2 py-0.5 text-[10px] font-bold rounded-md border ${
                            hasEncryptedKeys
                              ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                              : "bg-amber-500/15 text-amber-300 border-amber-500/30"
                          }`}
                        >
                          {hasEncryptedKeys ? "Web Push Activo" : "SW Local Activo"}
                        </span>
                      </div>

                      <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800/70">
                        <button
                          type="button"
                          onClick={() => handleSendTestNotification(dev.id)}
                          disabled={testingPush}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600/20 hover:bg-indigo-600 text-indigo-300 hover:text-white text-xs font-semibold transition-all cursor-pointer"
                        >
                          <Send className="w-3 h-3" />
                          <span>Probar</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleUnlinkDevice(dev.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-rose-950 text-slate-300 hover:text-rose-300 text-xs font-semibold transition-all cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Desvincular</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ============================================================================
          SUB-TAB 4: HISTORIAL Y AUDITORÍA DE ENVÍOS PUSH EN TIEMPO REAL
         ============================================================================ */}
      {activeSubTab === "auditoria" && (
        <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-white">
                Registro de Entregas y Filtrado de Permisos Push
              </h3>
              <p className="text-xs text-slate-400">
                Muestra cómo el motor evalúa preferencias de usuario, canales (Móvil vs PC), roles y limpieza automática de suscripciones expiradas.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setLoadingLogs(true);
                fetchPushDeliveryLogs(sedeId).then((logs) => {
                  setDeliveryLogs(logs);
                  setLoadingLogs(false);
                });
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingLogs ? "animate-spin" : ""}`} />
              <span>Actualizar</span>
            </button>
          </div>

          {deliveryLogs.length === 0 ? (
            <div className="py-10 text-center border border-dashed border-slate-800 rounded-2xl bg-slate-950/40">
              <Info className="w-8 h-8 text-slate-600 mx-auto mb-2" />
              <p className="text-sm font-semibold text-slate-300">
                Sin registros de despacho Push recientes
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Cuando se genere una orden, consumo, movimiento o prueba Push, el resultado de entrega por dispositivo aparecerá aquí.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {deliveryLogs.map((log) => (
                <div
                  key={log.id}
                  className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-white">{log.titulo}</span>
                      <span className="px-2 py-0.5 text-[10px] rounded bg-slate-800 text-slate-300">
                        {log.tipoEvento}
                      </span>
                    </div>
                    <span className="text-[11px] text-slate-400">
                      {new Date(log.timestamp).toLocaleString("es-DO", {
                        dateStyle: "short",
                        timeStyle: "medium"
                      })}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 text-xs">
                    <span className="text-slate-400">
                      Evaluados: <strong className="text-white">{log.totalDispositivosEvaluados}</strong>
                    </span>
                    <span className="text-emerald-400">
                      Enviados Push: <strong>{log.enviadosExitosos}</strong>
                    </span>
                    <span className="text-amber-400">
                      Omitidos por Preferencia/Canal: <strong>{log.omitidosPorPreferencia}</strong>
                    </span>
                    <span className="text-purple-400">
                      Omitidos por Rol/Dpto: <strong>{log.omitidosPorPermisoRol}</strong>
                    </span>
                    {log.suscripcionesInvalidasEliminadas > 0 && (
                      <span className="text-rose-400">
                        Suscripciones expiradas limpiadas: <strong>{log.suscripcionesInvalidasEliminadas}</strong>
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
