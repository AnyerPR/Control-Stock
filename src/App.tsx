import React, { useState, useEffect, useRef, useMemo, startTransition } from "react";
import { doc, onSnapshot, getDocs, getDoc, writeBatch, updateDoc, setDoc, deleteDoc, runTransaction } from "firebase/firestore";
import { onAuthStateChanged, signOut } from "firebase/auth";
import {
  db,
  auth,
  tenantCollection,
  tenantDoc,
  getActiveFarmaciaId,
  setActiveFarmaciaId,
  DEFAULT_FARMACIA_ID,
  provisionUserInFirebaseAuth
} from "./firebase";
import {
  Producto,
  Usuario,
  Lote,
  Movimiento,
  ColoresConfig,
  Departamento,
  ConceptoFactura,
  DEFAULT_CONCEPTOS_FACTURA,
  getEnabledModules,
  getUserAvailableCatalogos,
  isModuleAuthorized,
  NivelPermisoModulo,
  canUserEditModule,
  isModuleViewOnly,
  resolveModuleFromSlug,
  matchesCatalog,
  APP_VERSION,
  NotificacionSistema,
  PreferenciasNotificacionUsuario
} from "./types";
import { playSound, setMuteState } from "./utils/audio";
import { loadDraft, saveDraft } from "./utils/draftPersistence";
import { hashPassword } from "./components/Login";

// Componentes modulares
import MarqueeText from "./components/MarqueeText";
import CargaMasiva from "./components/CargaMasiva";
import HistorialMovimientos from "./components/HistorialMovimientos";
import BlockPanel from "./components/BlockPanel";
import OrderPanel, { OrderConsumoMetadata } from "./components/OrderPanel";
import UserPanel from "./components/UserPanel";
import Login from "./components/Login";
import SolicitudesPanel from "./components/SolicitudesPanel";
import ConsumosPanel from "./components/ConsumosPanel";
import ConfiguracionPanel from "./components/ConfiguracionPanel";
import VentaPanel from "./components/VentaPanel";
import FiscalDGIIPanel from "./components/FiscalDGIIPanel";
import DashboardPanel from "./components/DashboardPanel";
import ChatLateral, { triggerOpenChatForProductValidation } from "./components/ChatLateral";
import ValidacionPanel from "./components/ValidacionPanel";
import ProductPhotosEditor from "./components/ProductPhotosEditor";
import ImageLightbox from "./components/ImageLightbox";
import Sidebar from "./components/Sidebar";
import { NotificacionesPanel } from "./components/NotificacionesPanel";
import {
  createDefaultPreferenciasUsuario,
  detectCurrentDeviceInfo,
  emitirNotificacionSistema,
  loadLocalNotificationsStream,
  loadUserNotificationPreferences,
  marcarNotificacionLeida,
  saveLocalNotificationsStream,
  shouldUserReceiveNotification,
  syncPushSubscriptionInBackground,
  triggerLocalServiceWorkerNotification
} from "./utils/notificacionesUtils";
import {
  deduplicateDepartamentosList,
  formatDepartamentoNombre,
  getCanonicalDepartamentoId,
  getEffectivePhysicalStock,
  loadLocalConsumos,
  mergeDepartamentosSinDuplicados,
  normalizeTextToken,
  registrarConsumoAtomico
} from "./utils/consumosUtils";
import { PWAInstallButton, OfflineIndicator, APP_ICON_PATH } from "./components/PWAInstallButton";
import { logSystemEvent } from "./utils/chatHelper";
import { exportToWord, exportToPDF } from "./utils/exportUtils";
import { createAdjustedLot, getProductImages } from "./utils/productPhotos";
import { isLotExpiredWithStock } from "./utils/inventoryStatus";
import {
  loadCompras606,
  saveCompras606List,
  appendAuditoriaFiscal,
  validateRncOrCedulaDGII,
  validateNCFFormat,
  FORMAS_PAGO_DGII,
  TIPOS_BIENES_SERVICIOS_606
} from "./utils/dgiiUtils";
import { FormaPagoDGII, RegistroCompra606 } from "./types";

// Suministros predefinidos para autosembrado (si la base de datos está vacía)
import { bH as DEFAULT_PRODUCTS } from "./defaultProducts";

// Iconos de Lucide
import {
  Layers,
  LayoutDashboard,
  ShoppingCart,
  Trash2,
  RefreshCw,
  Search,
  Plus,
  X,
  FileDown,
  FileSpreadsheet,
  FileText,
  History,
  Lock,
  LogOut,
  MapPin,
  PackageSearch,
  Package,
  PlusCircle,
  TrendingDown,
  TriangleAlert,
  Upload,
  UserPlus,
  User,
  Users,
  CheckCircle2,
  Settings,
  Shield,
  Volume2,
  VolumeX,
  LoaderCircle,
  ClipboardList,
  Clock,
  AlertCircle,
  Receipt,
  Menu,
  ShieldCheck,
  Eye,
  Bell
} from "lucide-react";

// Filtros del catálogo
const FILTROS_CATALOGO: Record<string, string> = {
  todos: "Todos",
  prioridad: "Prioridad Vence",
  bajo: "Stock bajo",
  proximo: "Por vencer",
  vencido: "Vencidos",
  fisico: "Diferencias físicas",
  sinStock: "Sin Stock",
  verificado: "Verificados",
  sinVerificar: "Sin verificar",
  ajustado: "Ajustados"
};

const BLOQUES = Array.from({ length: 26 }, (_, i) => String.fromCharCode(65 + i));

export default function App() {
  const [products, setProducts] = useState<Producto[]>([]);
  const [blocks, setBlocks] = useState<any[]>([]);
  const [users, setUsers] = useState<Usuario[]>([]);
  const [departamentos, setDepartamentos] = useState<Departamento[]>([]);
  const [catalogos, setCatalogos] = useState<any[]>([]);
  const [conceptos, setConceptos] = useState<ConceptoFactura[]>(DEFAULT_CONCEPTOS_FACTURA);
  const [activeFarmaciaId, setActiveFarmaciaIdState] = useState<string>(() => getActiveFarmaciaId());
  const appWorkDraftKey = `app_work_draft_${activeFarmaciaId}`;
  const initialAppWorkDraft = useMemo(
    () =>
      loadDraft(appWorkDraftKey, {
        activeTab: "inventory",
        activeCatalogId: "default-cat",
        catalogFilter: "todos",
        searchQuery: "",
        showUnverifiedOnly: false,
        showOrder: false,
        orderItems: [] as any[],
        orderSelectedProduct: null as string | null,
        orderSelectedLot: null as string | null,
        orderSelectedQuantity: null as number | null,
        orderProductSearch: "",
        orderCatalogId: "",
        showLotAdd: false,
        newLotNum: "",
        newLotQty: "",
        newLotQtyF: "",
        newLotLocation: "",
        newLotExpDate: "",
        newLotPhysExpDate: "",
        newLotPrice: "",
        showProductAdd: false,
        invoiceNum: "",
        invoiceDate: new Date().toISOString().slice(0, 10),
        invoiceSupplier: "",
        invoiceIncluirEn606: false,
        invoiceRncSuplidor: "",
        invoiceNcfCompra: "",
        invoiceItbisFacturado: "",
        invoiceTipoBienes606: "09",
        invoiceFormaPago606: "04" as FormaPagoDGII,
        pendingEntryItems: [] as any[],
        newProdCode: "",
        newProdName: "",
        newProdDesc: "",
        newProdLotNum: "",
        newProdLotQty: "",
        newProdLotQtyF: "",
        newProdLotLocation: "",
        newProdLotExpDate: "",
        newProdLotPhysExpDate: "",
        newProdLotPrice: ""
      }),
    [appWorkDraftKey]
  );

  const [activeCatalogId, setActiveCatalogId] = useState<string>(
    initialAppWorkDraft.activeCatalogId || "default-cat"
  );
  const [currentUser, setCurrentUser] = useState<Usuario | null>(() => {
    const saved = localStorage.getItem("current_user");
    if (saved) {
      try { return JSON.parse(saved); } catch { return null; }
    }
    return null;
  });
  const [farmaciaMeta, setFarmaciaMeta] = useState<{ nombre: string; subtitulo: string; logoUrl?: string }>(() => {
    let savedInstLogo = "";
    try {
      const savedInst = localStorage.getItem("active_institucion_info");
      if (savedInst) {
        const parsedInst = JSON.parse(savedInst);
        if (parsedInst?.logoUrl) savedInstLogo = parsedInst.logoUrl;
      }
    } catch {}
    const saved = localStorage.getItem("active_farmacia_meta");
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        return {
          ...parsed,
          logoUrl: parsed.logoUrl || savedInstLogo || ""
        };
      } catch {}
    }
    return {
      nombre: "Control de Stock",
      subtitulo: "Suministros Hospitalarios • Dr. José Manuel Rodríguez",
      logoUrl: savedInstLogo || ""
    };
  });
  const [authReady, setAuthReady] = useState(false);
  const [isFirebaseAuthed, setIsFirebaseAuthed] = useState(false);

  const [activeTab, setActiveTab] = useState<string>(
    initialAppWorkDraft.activeTab || "inventory"
  );
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return localStorage.getItem("sidebar_collapsed") === "true";
  });
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [catalogFilter, setCatalogFilter] = useState(
    initialAppWorkDraft.catalogFilter || "todos"
  );
  const [searchQuery, setSearchTerm] = useState(
    initialAppWorkDraft.searchQuery || ""
  );
  const [showUnverifiedOnly, setShowUnverifiedOnly] = useState(
    Boolean(initialAppWorkDraft.showUnverifiedOnly)
  );
  const [inventoryVisibleCount, setInventoryVisibleCount] = useState<number>(36);

  // Edit / Details Modal State
  const [selectedProductCode, setSelectedProductCode] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [editLotes, setEditLotes] = useState<Lote[]>([]);
  const [editImages, setEditImages] = useState<string[]>([]);
  const [zoomProductImage, setZoomProductImage] = useState<{ url: string; alt: string } | null>(null);
  const [adjustingLotIds, setAdjustingLotIds] = useState<string[]>([]);
  const [isPhotoUploading, setIsPhotoUploading] = useState(false);
  const [pendingDetailPhoto, setPendingDetailPhoto] = useState<string | null>(null);
  const [coincidenLotesMap, setCoincidenLotesMap] = useState<Record<string, boolean>>({});

  // Order / Pedido State
  const [showOrder, setShowOrder] = useState(Boolean(initialAppWorkDraft.showOrder));
  const [orderItems, setOrderItems] = useState<any[]>(() =>
    Array.isArray(initialAppWorkDraft.orderItems) ? initialAppWorkDraft.orderItems : []
  );
  const [orderSelectedProduct, setOrderSelectedProduct] = useState<string | null>(
    initialAppWorkDraft.orderSelectedProduct || null
  );
  const [orderSelectedLot, setOrderSelectedLot] = useState<string | null>(
    initialAppWorkDraft.orderSelectedLot || null
  );
  const [orderSelectedQuantity, setOrderSelectedQuantity] = useState<number | null>(
    initialAppWorkDraft.orderSelectedQuantity ?? null
  );
  const [orderProductSearch, setOrderProductSearch] = useState(
    initialAppWorkDraft.orderProductSearch || ""
  );
  const [orderCatalogId, setOrderCatalogId] = useState<string>(
    initialAppWorkDraft.orderCatalogId || ""
  );

  // Blocks State
  const [showBlocks, setShowBlocks] = useState(false);
  const [selectedBlock, setSelectedBlock] = useState<string | null>(null);
  const [blockLevelFilter, setBlockLevelFilter] = useState("todos");
  const [blockAddMode, setBlockAddMode] = useState<"selectProduct" | "selectLevel" | null>(null);
  const [blockAddProduct, setBlockAddProduct] = useState<string | null>(null);
  const [blockProductSearch, setBlockProductSearch] = useState("");

  // Lot Create Form inside Details
  const [showLotAdd, setShowLotAdd] = useState(Boolean(initialAppWorkDraft.showLotAdd));
  const [newLotNum, setNewLotNum] = useState(initialAppWorkDraft.newLotNum || "");
  const [newLotQty, setNewLotQty] = useState(initialAppWorkDraft.newLotQty || "");
  const [newLotQtyF, setNewLotQtyF] = useState(initialAppWorkDraft.newLotQtyF || "");
  const [newLotLocation, setNewLotLocation] = useState(initialAppWorkDraft.newLotLocation || "");
  const [newLotExpDate, setNewLotExpDate] = useState(initialAppWorkDraft.newLotExpDate || "");
  const [newLotPhysExpDate, setNewLotPhysExpDate] = useState(
    initialAppWorkDraft.newLotPhysExpDate || ""
  );
  const [newLotPrice, setNewLotPrice] = useState(initialAppWorkDraft.newLotPrice || "");

  // Product / Invoice Entry Form (Imagen 3: Registro de Entrada de Productos)
  const [showProductAdd, setShowProductAdd] = useState(
    Boolean(initialAppWorkDraft.showProductAdd)
  );
  const [invoiceNum, setInvoiceNum] = useState(initialAppWorkDraft.invoiceNum || "");
  const [invoiceDate, setInvoiceDate] = useState(
    () => initialAppWorkDraft.invoiceDate || new Date().toISOString().slice(0, 10)
  );
  const [invoiceSupplier, setInvoiceSupplier] = useState(
    initialAppWorkDraft.invoiceSupplier || ""
  );
  const [invoiceIncluirEn606, setInvoiceIncluirEn606] = useState(
    Boolean(initialAppWorkDraft.invoiceIncluirEn606)
  );
  const [invoiceRncSuplidor, setInvoiceRncSuplidor] = useState(
    initialAppWorkDraft.invoiceRncSuplidor || ""
  );
  const [invoiceNcfCompra, setInvoiceNcfCompra] = useState(
    initialAppWorkDraft.invoiceNcfCompra || ""
  );
  const [invoiceItbisFacturado, setInvoiceItbisFacturado] = useState(
    initialAppWorkDraft.invoiceItbisFacturado || ""
  );
  const [invoiceTipoBienes606, setInvoiceTipoBienes606] = useState(
    initialAppWorkDraft.invoiceTipoBienes606 || "09"
  );
  const [invoiceFormaPago606, setInvoiceFormaPago606] = useState<FormaPagoDGII>(
    (initialAppWorkDraft.invoiceFormaPago606 as FormaPagoDGII) || "04"
  );
  const [pendingEntryItems, setPendingEntryItems] = useState<
    Array<{
      tempId: string;
      codigo: string;
      nombre: string;
      descripcion: string;
      numeroLote: string;
      loteFisico: string;
      cantidad: number;
      cantidadF: number;
      precio: number;
      fechaVencimiento: string;
      fechaFisica: string;
      imagen?: string;
      imagenes?: string[];
    }>
  >(() =>
    Array.isArray(initialAppWorkDraft.pendingEntryItems)
      ? initialAppWorkDraft.pendingEntryItems
      : []
  );
  const [confirmingEntry, setConfirmingEntry] = useState(false);

  const [newProdCode, setNewProdCode] = useState(initialAppWorkDraft.newProdCode || "");
  const [newProdName, setNewProdName] = useState(initialAppWorkDraft.newProdName || "");
  const [newProdDesc, setNewProdDesc] = useState(initialAppWorkDraft.newProdDesc || "");
  const [newProdLotNum, setNewProdLotNum] = useState(initialAppWorkDraft.newProdLotNum || "");
  const [newProdLotQty, setNewProdLotQty] = useState(initialAppWorkDraft.newProdLotQty || "");
  const [newProdLotQtyF, setNewProdLotQtyF] = useState(initialAppWorkDraft.newProdLotQtyF || "");
  const [newProdLotLocation, setNewProdLotLocation] = useState(
    initialAppWorkDraft.newProdLotLocation || ""
  );
  const [newProdLotExpDate, setNewProdLotExpDate] = useState(
    initialAppWorkDraft.newProdLotExpDate || ""
  );
  const [newProdLotPhysExpDate, setNewProdLotPhysExpDate] = useState(
    initialAppWorkDraft.newProdLotPhysExpDate || ""
  );
  const [newProdLotPrice, setNewProdLotPrice] = useState(initialAppWorkDraft.newProdLotPrice || "");
  const [newProdPhotos, setNewProdPhotos] = useState<string[]>([]);
  const [newProdPhotoProductCode, setNewProdPhotoProductCode] = useState<string | null>(null);
  const [newProdPhoto, setNewProdPhoto] = useState("");
  const [pendingNewProdPhoto, setPendingNewProdPhoto] = useState<string | null>(null);

  // Guardar borrador automático de módulo activo, entrada de productos/facturas, pedido y lotes
  useEffect(() => {
    const safePendingEntryItems = (pendingEntryItems || []).map((item) => ({
      ...item,
      imagen: item.imagen && item.imagen.length < 150000 ? item.imagen : undefined,
      imagenes: undefined
    }));
    const currentDraft = {
      activeTab,
      activeCatalogId,
      catalogFilter,
      searchQuery,
      showUnverifiedOnly,
      showOrder,
      orderItems,
      orderSelectedProduct,
      orderSelectedLot,
      orderSelectedQuantity,
      orderProductSearch,
      orderCatalogId,
      showLotAdd,
      newLotNum,
      newLotQty,
      newLotQtyF,
      newLotLocation,
      newLotExpDate,
      newLotPhysExpDate,
      newLotPrice,
      showProductAdd,
      invoiceNum,
      invoiceDate,
      invoiceSupplier,
      invoiceIncluirEn606,
      invoiceRncSuplidor,
      invoiceNcfCompra,
      invoiceItbisFacturado,
      invoiceTipoBienes606,
      invoiceFormaPago606,
      pendingEntryItems: safePendingEntryItems,
      newProdCode,
      newProdName,
      newProdDesc,
      newProdLotNum,
      newProdLotQty,
      newProdLotQtyF,
      newProdLotLocation,
      newProdLotExpDate,
      newProdLotPhysExpDate,
      newProdLotPrice
    };
    saveDraft(appWorkDraftKey, currentDraft);

    const flushDraft = () => saveDraft(appWorkDraftKey, currentDraft);
    window.addEventListener("pagehide", flushDraft);
    document.addEventListener("visibilitychange", flushDraft);
    return () => {
      window.removeEventListener("pagehide", flushDraft);
      document.removeEventListener("visibilitychange", flushDraft);
    };
  }, [
    appWorkDraftKey,
    activeTab,
    activeCatalogId,
    catalogFilter,
    searchQuery,
    showUnverifiedOnly,
    showOrder,
    orderItems,
    orderSelectedProduct,
    orderSelectedLot,
    orderSelectedQuantity,
    orderProductSearch,
    orderCatalogId,
    showLotAdd,
    newLotNum,
    newLotQty,
    newLotQtyF,
    newLotLocation,
    newLotExpDate,
    newLotPhysExpDate,
    newLotPrice,
    showProductAdd,
    invoiceNum,
    invoiceDate,
    invoiceSupplier,
    invoiceIncluirEn606,
    invoiceRncSuplidor,
    invoiceNcfCompra,
    invoiceItbisFacturado,
    invoiceTipoBienes606,
    invoiceFormaPago606,
    pendingEntryItems,
    newProdCode,
    newProdName,
    newProdDesc,
    newProdLotNum,
    newProdLotQty,
    newProdLotQtyF,
    newProdLotLocation,
    newProdLotExpDate,
    newProdLotPhysExpDate,
    newProdLotPrice
  ]);

  // Global Config (Cierre de mes & Colores)
  const [activePeriod, setActivePeriod] = useState<string>("Julio 2026");
  const [colores, setColores] = useState<ColoresConfig>({
    primary: "#0d9488", // Teal 600
    sidebar: "#115e59", // Teal 800
    buttons: "#0f766e", // Teal 700
    headers: "#115e59", // Teal 800
    cards: "#ffffff",
    tables: "#f8fafc",
    elements: "#0d9488"
  });

  const [loading, setLoading] = useState(true);
  const [isMuted, setIsMuted] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = useRef<any>(null);

  const [showExportMenu, setShowExportMenu] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement>(null);

  const [showNameSuggestions, setShowNameSuggestions] = useState(false);
  const nameSuggestionsRef = useRef<HTMLDivElement>(null);

  // Estado centralizado del Sistema de Notificaciones en Tiempo Real y Preferencias de Usuario
  const [notifications, setNotifications] = useState<NotificacionSistema[]>(() =>
    loadLocalNotificationsStream(activeFarmaciaId)
  );
  const [userPreferences, setUserPreferences] = useState<PreferenciasNotificacionUsuario>(() =>
    createDefaultPreferenciasUsuario(currentUser?.id || "anon", activeFarmaciaId)
  );
  const [selectedMovementIdFromNotif, setSelectedMovementIdFromNotif] = useState<string | null>(null);
  const [selectedMovementFilterFromNotif, setSelectedMovementFilterFromNotif] = useState<string | null>(null);
  const [facebookToastNotif, setFacebookToastNotif] = useState<NotificacionSistema | null>(null);
  const facebookToastTimerRef = useRef<any>(null);
  const shownFacebookToastIdsRef = useRef<Set<string>>(new Set());
  const inventoryAlertCacheRef = useRef<Set<string>>(new Set());

  const knownRemoteNotifIdsRef = useRef<Set<string>>(new Set());
  const initialNotifLoadDoneRef = useRef<boolean>(false);

  // Cargar preferencias individuales y sincronizar suscripción Web Push en segundo plano cuando cambia el usuario o la sede
  useEffect(() => {
    if (!currentUser) return;
    let mounted = true;
    loadUserNotificationPreferences(currentUser.id, activeFarmaciaId).then((prefs) => {
      if (mounted) setUserPreferences(prefs);
    });

    // Sincronizar silenciosamente la suscripción Push del dispositivo si el navegador ya concedió permiso
    syncPushSubscriptionInBackground(currentUser, activeFarmaciaId).catch(() => {});

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === "visible") {
        syncPushSubscriptionInBackground(currentUser, activeFarmaciaId).catch(() => {});
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityOrFocus);
    window.addEventListener("focus", handleVisibilityOrFocus);

    return () => {
      mounted = false;
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
      window.removeEventListener("focus", handleVisibilityOrFocus);
    };
  }, [currentUser?.id, activeFarmaciaId]);

  // Suscripción en tiempo real a notificaciones de la sede (Firestore + eventos locales)
  useEffect(() => {
    const initialLocal = loadLocalNotificationsStream(activeFarmaciaId);
    initialLocal.forEach((n) => {
      if (n && n.id) knownRemoteNotifIdsRef.current.add(n.id);
    });
    setNotifications(initialLocal);

    const handleLocalStreamEvent = (ev: Event) => {
      const customEv = ev as CustomEvent<{ sedeId: string; items: NotificacionSistema[] }>;
      if (customEv.detail?.sedeId === activeFarmaciaId && Array.isArray(customEv.detail.items)) {
        customEv.detail.items.forEach((n) => {
          if (n && n.id) knownRemoteNotifIdsRef.current.add(n.id);
        });
        setNotifications(customEv.detail.items);
      }
    };
    window.addEventListener("notificacion_stream_updated", handleLocalStreamEvent);

    let unsubFirestore: (() => void) | undefined;
    try {
      const streamRef = tenantDoc("configuracion", "notificaciones_stream", activeFarmaciaId);
      unsubFirestore = onSnapshot(
        streamRef,
        (snap) => {
          if (snap.exists()) {
            const remoteItems = snap.data()?.items;
            if (Array.isArray(remoteItems)) {
              const nowTs = Date.now();
              const newlyArrived: NotificacionSistema[] = [];

              for (const item of remoteItems as NotificacionSistema[]) {
                if (!item || !item.id) continue;
                const isKnown = knownRemoteNotifIdsRef.current.has(item.id);
                knownRemoteNotifIdsRef.current.add(item.id);

                if (
                  !isKnown &&
                  (initialNotifLoadDoneRef.current || Math.abs(nowTs - Number(item.timestamp || 0)) < 45000)
                ) {
                  newlyArrived.push(item);
                }
              }
              initialNotifLoadDoneRef.current = true;

              setNotifications((prev) => {
                const map = new Map<string, NotificacionSistema>();
                for (const item of [...remoteItems, ...prev]) {
                  if (item && item.id) {
                    const existing = map.get(item.id);
                    if (!existing) {
                      map.set(item.id, item);
                    } else {
                      map.set(item.id, {
                        ...existing,
                        ...item,
                        leidaPor: Array.from(
                          new Set([...(existing.leidaPor || []), ...(item.leidaPor || [])])
                        ),
                        eliminadaPor: Array.from(
                          new Set([...(existing.eliminadaPor || []), ...(item.eliminadaPor || [])])
                        )
                      });
                    }
                  }
                }
                const merged = Array.from(map.values())
                  .sort((a, b) => b.timestamp - a.timestamp)
                  .slice(0, 220);
                try {
                  localStorage.setItem(
                    `notificaciones_stream_v1_${activeFarmaciaId}`,
                    JSON.stringify(merged)
                  );
                } catch {}
                return merged;
              });

              // Si llegaron notificaciones nuevas (ej. de otro usuario o mientras la pestaña estaba minimizada / en segundo plano),
              // mostrar el aviso flotante y disparar la notificación nativa del sistema operativo vía Service Worker
              if (currentUser && newlyArrived.length > 0) {
                const devInfo = detectCurrentDeviceInfo();
                const pushChannel = devInfo.deviceType === "mobile" ? "pushMobile" : "pushDesktop";
                const isBackgroundOrUnfocused =
                  typeof document !== "undefined" &&
                  (document.visibilityState === "hidden" || !document.hasFocus());

                for (const incoming of newlyArrived) {
                  if (
                    !shownFacebookToastIdsRef.current.has(incoming.id) &&
                    shouldUserReceiveNotification(currentUser, userPreferences, incoming, "inApp")
                  ) {
                    shownFacebookToastIdsRef.current.add(incoming.id);
                    setFacebookToastNotif(incoming);
                    if (facebookToastTimerRef.current) clearTimeout(facebookToastTimerRef.current);
                    facebookToastTimerRef.current = setTimeout(() => {
                      setFacebookToastNotif((curr) => (curr?.id === incoming.id ? null : curr));
                    }, 7000);
                  }

                  const isFromAnotherUser =
                    !incoming.usuarioOrigenId || incoming.usuarioOrigenId !== currentUser.id;

                  if (
                    (isBackgroundOrUnfocused || isFromAnotherUser) &&
                    shouldUserReceiveNotification(currentUser, userPreferences, incoming, pushChannel)
                  ) {
                    triggerLocalServiceWorkerNotification({
                      title: incoming.titulo,
                      body: incoming.mensaje,
                      notificationId: incoming.id,
                      targetTab: incoming.targetTab,
                      targetRecordId: incoming.targetRecordId,
                      targetProductCode: incoming.targetProductCode,
                      targetFilter: incoming.targetFilter,
                      requireInteraction:
                        incoming.prioridad === "critica" || incoming.prioridad === "alta"
                    }).catch(() => {});
                  }
                }
              }
            }
          } else {
            initialNotifLoadDoneRef.current = true;
          }
        },
        () => {}
      );
    } catch {}

    const handleNotifEmitida = (ev: Event) => {
      const customEv = ev as CustomEvent<NotificacionSistema>;
      const incoming = customEv.detail;
      if (!incoming || !incoming.id || incoming.sedeId !== activeFarmaciaId) return;
      knownRemoteNotifIdsRef.current.add(incoming.id);
      if (shownFacebookToastIdsRef.current.has(incoming.id)) return;
      if (currentUser && shouldUserReceiveNotification(currentUser, userPreferences, incoming, "inApp")) {
        shownFacebookToastIdsRef.current.add(incoming.id);
        setFacebookToastNotif(incoming);
        if (facebookToastTimerRef.current) clearTimeout(facebookToastTimerRef.current);
        facebookToastTimerRef.current = setTimeout(() => {
          setFacebookToastNotif((curr) => (curr?.id === incoming.id ? null : curr));
        }, 7000);
      }
    };
    window.addEventListener("notificacion_emitida", handleNotifEmitida);

    return () => {
      window.removeEventListener("notificacion_stream_updated", handleLocalStreamEvent);
      window.removeEventListener("notificacion_emitida", handleNotifEmitida);
      if (unsubFirestore) unsubFirestore();
    };
  }, [activeFarmaciaId, currentUser, userPreferences]);

  // Contador en tiempo real de notificaciones no leídas para el usuario actual
  const unreadNotificationsCount = useMemo(() => {
    if (!currentUser) return 0;
    return notifications.filter(
      (n) =>
        shouldUserReceiveNotification(currentUser, userPreferences, n, "inApp") &&
        (!Array.isArray(n.leidaPor) || !n.leidaPor.includes(currentUser.id))
    ).length;
  }, [notifications, currentUser, userPreferences]);

  // Click outside export menu / name suggestions to close them
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (exportMenuRef.current && !exportMenuRef.current.contains(event.target as Node)) {
        setShowExportMenu(false);
      }
      if (nameSuggestionsRef.current && !nameSuggestionsRef.current.contains(event.target as Node)) {
        setShowNameSuggestions(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  // Reset progressive inventory count when filter, search, or catalog changes
  useEffect(() => {
    setInventoryVisibleCount(36);
  }, [activeCatalogId, catalogFilter, searchQuery, showUnverifiedOnly]);

  // Safe module navigation helper that enforces user permissions and blocks unauthorized URL access
  const navigateToTab = (targetTab: string) => {
    if (!currentUser) return;
    if (targetTab === "dashboard") {
      startTransition(() => {
        setActiveTab("dashboard");
        setShowBlocks(false);
        setSelectedBlock(null);
        setShowOrder(false);
      });
      return;
    }
    const enabled = getEnabledModules(currentUser);
    if (!enabled.includes(targetTab)) {
      playSound("negative");
      showToast("Acceso denegado: No tienes permisos para acceder a ese módulo.");
      const fallback = enabled[0] || "dashboard";
      startTransition(() => {
        setActiveTab(fallback);
      });
      return;
    }
    startTransition(() => {
      setActiveTab(targetTab);
      setShowBlocks(false);
      setSelectedBlock(null);
      setShowOrder(false);
    });
  };

  // Navegación directa al hacer clic en una notificación (In-App o Push del Service Worker)
  const handleNavigateFromNotification = (notif: Partial<NotificacionSistema>) => {
    if (!currentUser) return;
    if (notif.id) {
      marcarNotificacionLeida(
        notif.id,
        currentUser.id,
        activeFarmaciaId,
        notifications,
        setNotifications
      );
    }

    const rawTarget = String(notif.targetTab || "notificaciones").trim();
    const resolvedTab = resolveModuleFromSlug(rawTarget) || rawTarget;
    const enabled = getEnabledModules(currentUser);
    const finalTab = enabled.includes(resolvedTab) ? resolvedTab : "notificaciones";

    navigateToTab(finalTab);

    if (finalTab === "historial") {
      if (notif.targetRecordId) {
        setSelectedMovementIdFromNotif(notif.targetRecordId);
      }
      if (notif.targetFilter) {
        setSelectedMovementFilterFromNotif(notif.targetFilter);
      }
    }

    if (notif.targetFilter && finalTab === "inventory") {
      setCatalogFilter(notif.targetFilter);
    }
    if (notif.targetProductCode && finalTab === "inventory") {
      const targetProd = products.find((p) => p.codigo === notif.targetProductCode);
      if (targetProd) {
        if (targetProd.catalogId && targetProd.catalogId !== activeCatalogId) {
          setActiveCatalogId(targetProd.catalogId);
        }
        window.setTimeout(() => {
          handleOpenDetails(targetProd.codigo);
        }, 120);
      } else {
        setSearchTerm(notif.targetProductCode);
      }
    }
  };

  // Escuchar clics desde notificaciones Push nativas (Service Worker y parámetros URL)
  useEffect(() => {
    if (!currentUser || typeof window === "undefined") return;

    const params = new URLSearchParams(window.location.search);
    const notifTab = params.get("notifTab");
    const notifProduct = params.get("notifProduct");
    const notifRecord = params.get("notifRecord");
    const notifFilter = params.get("notifFilter");
    const notifId = params.get("notifId");

    if (notifTab || notifProduct || notifRecord || notifId) {
      handleNavigateFromNotification({
        id: notifId || undefined,
        targetTab: notifTab || "notificaciones",
        targetProductCode: notifProduct || undefined,
        targetRecordId: notifRecord || undefined,
        targetFilter: notifFilter || undefined
      });
      try {
        const cleanUrl = window.location.pathname;
        window.history.replaceState(null, "", cleanUrl);
      } catch {}
    }

    const handleSwMessage = (event: MessageEvent) => {
      if (event.data?.type === "NOTIFICATION_CLICK" && event.data?.payload) {
        const p = event.data.payload;
        handleNavigateFromNotification({
          id: p.notificationId,
          targetTab: p.targetTab || "notificaciones",
          targetRecordId: p.targetRecordId,
          targetProductCode: p.targetProductCode,
          targetFilter: p.targetFilter
        });
      }
    };

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.addEventListener("message", handleSwMessage);
    }
    return () => {
      if ("serviceWorker" in navigator) {
        navigator.serviceWorker.removeEventListener("message", handleSwMessage);
      }
    };
  }, [currentUser?.id, products.length]);

  // Monitoreo automático de salud de inventario (agotados, stock bajo, vencimientos y diferencias)
  useEffect(() => {
    if (!currentUser || products.length === 0) return;

    const nowMs = Date.now();
    const soonThresholdMs = nowMs + 60 * 24 * 60 * 60 * 1000; // 60 días
    let agotadosCount = 0;
    let bajosCount = 0;
    let porVencerCount = 0;
    let diferenciasCount = 0;
    let sampleAgotado: Producto | null = null;
    let sampleBajo: Producto | null = null;
    let sampleVencer: Producto | null = null;
    let sampleDiferencia: Producto | null = null;

    for (const prod of products) {
      const lotes = Array.isArray(prod.lotes) ? prod.lotes : [];
      const totalSys = lotes.reduce((acc, l) => acc + Number(l.cantidad || 0), 0);
      const totalFis = lotes.reduce((acc, l) => acc + Number(l.cantidadF ?? l.cantidad ?? 0), 0);

      if (totalSys <= 0) {
        agotadosCount++;
        if (!sampleAgotado) sampleAgotado = prod;
      } else if (totalSys <= 5) {
        bajosCount++;
        if (!sampleBajo) sampleBajo = prod;
      }

      if (totalSys !== totalFis) {
        diferenciasCount++;
        if (!sampleDiferencia) sampleDiferencia = prod;
      }

      const hasExpiring = lotes.some((l) => {
        if (Number(l.cantidad || 0) <= 0 || !l.fechaVencimiento) return false;
        const expMs = new Date(`${l.fechaVencimiento}T00:00:00`).getTime();
        return !isNaN(expMs) && expMs <= soonThresholdMs;
      });
      if (hasExpiring) {
        porVencerCount++;
        if (!sampleVencer) sampleVencer = prod;
      }
    }

    const todayKey = new Date().toISOString().slice(0, 10);

    if (agotadosCount > 0 && sampleAgotado) {
      const fp = `${activeFarmaciaId}::agotados::${todayKey}::${agotadosCount}`;
      if (!inventoryAlertCacheRef.current.has(fp)) {
        inventoryAlertCacheRef.current.add(fp);
        emitirNotificacionSistema({
          sedeId: activeFarmaciaId,
          tipoEvento: "producto_agotado",
          titulo: `Productos Agotados en Inventario (${agotadosCount})`,
          mensaje: `Se detectaron ${agotadosCount} producto(s) sin existencias disponibles (ej. ${sampleAgotado.nombre}).`,
          prioridad: "critica",
          moduloOrigen: "Suministros",
          targetTab: "inventory",
          targetFilter: "sinStock",
          targetProductCode: sampleAgotado.codigo,
          fingerprint: fp,
          dedupWindowMs: 60000,
          currentUser,
          registeredUsers: users
        }).catch(() => {});
      }
    }

    if (bajosCount > 0 && sampleBajo) {
      const fp = `${activeFarmaciaId}::bajos::${todayKey}::${bajosCount}`;
      if (!inventoryAlertCacheRef.current.has(fp)) {
        inventoryAlertCacheRef.current.add(fp);
        emitirNotificacionSistema({
          sedeId: activeFarmaciaId,
          tipoEvento: "producto_existencia_baja",
          titulo: `Alerta de Existencia Baja (${bajosCount} productos)`,
          mensaje: `${bajosCount} suministro(s) presentan nivel crítico de stock (<= 5 und.), incluyendo ${sampleBajo.nombre}.`,
          prioridad: "alta",
          moduloOrigen: "Suministros",
          targetTab: "inventory",
          targetFilter: "bajo",
          targetProductCode: sampleBajo.codigo,
          fingerprint: fp,
          dedupWindowMs: 60000,
          currentUser,
          registeredUsers: users
        }).catch(() => {});
      }
    }

    if (porVencerCount > 0 && sampleVencer) {
      const fp = `${activeFarmaciaId}::vencer::${todayKey}::${porVencerCount}`;
      if (!inventoryAlertCacheRef.current.has(fp)) {
        inventoryAlertCacheRef.current.add(fp);
        emitirNotificacionSistema({
          sedeId: activeFarmaciaId,
          tipoEvento: "vencimiento_proximo_productos",
          titulo: `Vencimiento Próximo o Vencidos (${porVencerCount} productos)`,
          mensaje: `Hay ${porVencerCount} producto(s) con lotes vencidos o próximos a vencer (ej. ${sampleVencer.nombre}).`,
          prioridad: "critica",
          moduloOrigen: "Suministros",
          targetTab: "inventory",
          targetFilter: "proximo",
          targetProductCode: sampleVencer.codigo,
          fingerprint: fp,
          dedupWindowMs: 60000,
          currentUser,
          registeredUsers: users
        }).catch(() => {});
      }
    }

    if (diferenciasCount > 0 && sampleDiferencia) {
      const fp = `${activeFarmaciaId}::diferencias::${todayKey}::${diferenciasCount}`;
      if (!inventoryAlertCacheRef.current.has(fp)) {
        inventoryAlertCacheRef.current.add(fp);
        emitirNotificacionSistema({
          sedeId: activeFarmaciaId,
          tipoEvento: "diferencias_inventario",
          titulo: `Diferencias Físicas Detectadas (${diferenciasCount})`,
          mensaje: `Se encontraron discrepancias entre stock físico y sistema en ${diferenciasCount} producto(s) (ej. ${sampleDiferencia.nombre}).`,
          prioridad: "alta",
          moduloOrigen: "Suministros / Validación",
          targetTab: "inventory",
          targetFilter: "fisico",
          targetProductCode: sampleDiferencia.codigo,
          fingerprint: fp,
          dedupWindowMs: 60000,
          currentUser,
          registeredUsers: users
        }).catch(() => {});
      }
    }
  }, [products, currentUser?.id, activeFarmaciaId]);

  // Auto-redirect to first enabled module (or verify URL route permissions) upon login or permission update
  useEffect(() => {
    if (!currentUser) return;
    const enabled = getEnabledModules(currentUser);

    const enforceRoutePermissions = () => {
      if (typeof window === "undefined") return false;
      const urlParams = new URLSearchParams(window.location.search);
      const tabParam = urlParams.get("tab") || urlParams.get("modulo") || urlParams.get("module");
      const hashSlug = window.location.hash ? window.location.hash.replace(/^#\/?/, "") : "";

      // On GitHub Pages (e.g. /repo-name/), only treat a trailing path segment after the base directory as a route slug
      const isGitHubPages = window.location.hostname.includes("github.io");
      const pathSegments = (window.location.pathname || "").split("/").filter(Boolean);
      const pathSlug = isGitHubPages
        ? pathSegments.length > 1
          ? pathSegments[pathSegments.length - 1]
          : ""
        : pathSegments[0] || "";

      const candidateSlug = tabParam || hashSlug || pathSlug;
      if (candidateSlug) {
        const resolvedMod = resolveModuleFromSlug(candidateSlug);
        if (resolvedMod) {
          if (resolvedMod === "dashboard") {
            setActiveTab("dashboard");
            return true;
          }
          if (enabled.includes(resolvedMod)) {
            setActiveTab(resolvedMod);
            return true;
          } else {
            // Clean query/hash without stripping the repository base pathname
            try {
              const safeBasePath = isGitHubPages && pathSegments.length > 0
                ? `/${pathSegments[0]}/`
                : "/";
              window.history.replaceState(null, "", safeBasePath);
            } catch {}
            setToastMessage("Acceso restringido: No tienes autorización para abrir ese módulo.");
            const fallback = enabled[0] || "dashboard";
            setActiveTab(fallback);
            return true;
          }
        }
      }
      return false;
    };

    const handledByUrl = enforceRoutePermissions();
    if (!handledByUrl) {
      if (activeTab !== "dashboard" && !enabled.includes(activeTab)) {
        setActiveTab(enabled[0] || "dashboard");
      }
    }

    const onUrlChange = () => {
      enforceRoutePermissions();
    };
    window.addEventListener("hashchange", onUrlChange);
    window.addEventListener("popstate", onUrlChange);
    return () => {
      window.removeEventListener("hashchange", onUrlChange);
      window.removeEventListener("popstate", onUrlChange);
    };
  }, [currentUser, activeTab]);

  // Keep currentUser state in sync with users list from DB (including modulos and catalogos)
  useEffect(() => {
    if (currentUser && users.length > 0) {
      const dbUser = users.find(
        (u) =>
          u.id === currentUser.id &&
          (u.farmaciaId || DEFAULT_FARMACIA_ID) === (currentUser.farmaciaId || activeFarmaciaId)
      );
      if (dbUser) {
        const dbModulos = dbUser.modulos || [];
        const currentModulos = currentUser.modulos || [];
        const modulosChanged = JSON.stringify(dbModulos) !== JSON.stringify(currentModulos);

        const dbCatalogos = dbUser.catalogos || [];
        const currentCatalogos = currentUser.catalogos || [];
        const catalogosChanged = JSON.stringify(dbCatalogos) !== JSON.stringify(currentCatalogos);

        const dbPermisos = dbUser.permisosModulos || {};
        const currentPermisos = currentUser.permisosModulos || {};
        const permisosChanged = JSON.stringify(dbPermisos) !== JSON.stringify(currentPermisos);

        if (
          dbUser.nombre !== currentUser.nombre ||
          dbUser.rol !== currentUser.rol ||
          dbUser.estado !== currentUser.estado ||
          dbUser.departamento !== currentUser.departamento ||
          modulosChanged ||
          catalogosChanged ||
          permisosChanged
        ) {
          setCurrentUser(dbUser);
          localStorage.setItem("current_user", JSON.stringify(dbUser));
        }
      }
    }
  }, [users, currentUser, activeFarmaciaId]);

  // Listen to Firebase Auth session state (with mobile safety timeout so IndexedDB locks never hang startup)
  useEffect(() => {
    const isLocalFileMode = typeof window !== "undefined" && window.location.protocol === "file:";
    if (isLocalFileMode) {
      setAuthReady(true);
      setIsFirebaseAuthed(true);
      return;
    }

    let resolved = false;
    const safetyTimer = window.setTimeout(() => {
      if (!resolved) {
        resolved = true;
        const hasCachedUser = !!localStorage.getItem("current_user");
        setIsFirebaseAuthed(hasCachedUser);
        setAuthReady(true);
        setLoading(false);
      }
    }, 3500);

    let unsubAuth = () => {};
    try {
      unsubAuth = onAuthStateChanged(
        auth,
        (fbUser) => {
          resolved = true;
          window.clearTimeout(safetyTimer);
          if (fbUser) {
            setIsFirebaseAuthed(true);
          } else {
            setIsFirebaseAuthed(false);
            // Clear any stale local session that isn't backed by Firebase Auth
            setCurrentUser(null);
            localStorage.removeItem("current_user");
            setLoading(false);
          }
          setAuthReady(true);
        },
        (err) => {
          console.warn("Firebase Auth state check error on startup:", err);
          resolved = true;
          window.clearTimeout(safetyTimer);
          setIsFirebaseAuthed(false);
          setAuthReady(true);
          setLoading(false);
        }
      );
    } catch (err) {
      console.warn("Error subscribing to onAuthStateChanged:", err);
      resolved = true;
      window.clearTimeout(safetyTimer);
      setAuthReady(true);
      setLoading(false);
    }

    return () => {
      window.clearTimeout(safetyTimer);
      unsubAuth();
    };
  }, []);

  // Catalog Auto-Migration (only after authenticated in principal tenant)
  useEffect(() => {
    const isLocalFileMode = typeof window !== "undefined" && window.location.protocol === "file:";
    if (isLocalFileMode || !authReady || !isFirebaseAuthed || !currentUser) return;

    const runCatalogMigration = async () => {
      const localMigrationKey = `migracion_catalogos_v2_done_${activeFarmaciaId}`;
      if (localStorage.getItem(localMigrationKey) === "1") return;
      try {
        const migrationRef = tenantDoc("configuracion", "migracion_catalogos_v2", activeFarmaciaId);
        const migrationSnap = await getDoc(migrationRef);
        
        // If already run, cache locally and do nothing
        if (migrationSnap.exists() && migrationSnap.data()?.completada) {
          localStorage.setItem(localMigrationKey, "1");
          return;
        }

        // 1. Ensure the default catalog "Medicamentos e Insumos" exists and has ID "default-cat"
        const defaultCatRef = tenantDoc("catalogos", "default-cat", activeFarmaciaId);
        await setDoc(defaultCatRef, {
          id: "default-cat",
          nombre: "Medicamentos e Insumos",
          descripcion: "Catálogo de Medicamentos e Insumos",
          activo: true,
          createdAt: Date.now()
        }, { merge: true });

        if (activeFarmaciaId === DEFAULT_FARMACIA_ID) {
          // Ensure "laboratorio" exists in principal hospital
          const labRef = tenantDoc("catalogos", "laboratorio", activeFarmaciaId);
          await setDoc(labRef, {
            id: "laboratorio",
            nombre: "Laboratorio",
            descripcion: "Catálogo de Laboratorio",
            activo: true,
            createdAt: Date.now()
          }, { merge: true });

          // Ensure "odontologia" exists in principal hospital
          const odRef = tenantDoc("catalogos", "odontologia", activeFarmaciaId);
          await setDoc(odRef, {
            id: "odontologia",
            nombre: "Odontología",
            descripcion: "Catálogo de Odontología",
            activo: true,
            createdAt: Date.now()
          }, { merge: true });
        }

        // Helper to update collection documents that are missing catalogId
        const migrateCollection = async (collectionName: string) => {
          const colRef = tenantCollection(collectionName, activeFarmaciaId);
          const snapshot = await getDocs(colRef);
          
          let batch = writeBatch(db);
          let batchCount = 0;

          for (const docSnap of snapshot.docs) {
            const data = docSnap.data();
            if (!data.catalogId) {
              const docRef = tenantDoc(collectionName, docSnap.id, activeFarmaciaId);
              batch.update(docRef, { catalogId: "default-cat" });
              batchCount++;

              if (batchCount === 400) {
                await batch.commit();
                batch = writeBatch(db);
                batchCount = 0;
              }
            }
          }

          if (batchCount > 0) {
            await batch.commit();
          }
        };

        await migrateCollection("productos");
        await migrateCollection("movimientos");
        await migrateCollection("solicitudes");
        await migrateCollection("historial");

        await setDoc(migrationRef, {
          completada: true,
          timestamp: Date.now(),
          migratedCollections: ["productos", "movimientos", "solicitudes", "historial"]
        });
        localStorage.setItem(localMigrationKey, "1");
      } catch (err) {
        console.error("Error running catalog migration:", err);
      }
    };

    runCatalogMigration();
  }, [authReady, isFirebaseAuthed, currentUser, activeFarmaciaId]);

  // Real-time synchronization
  useEffect(() => {
    const isLocalFileMode = typeof window !== "undefined" && window.location.protocol === "file:";
    
    if (isLocalFileMode) {
      console.log("Running in offline local file mode (file://). Bypassing Firebase.");
      setLoading(true);
      
      // 1. Configuración de colores por defecto
      const storedColores = localStorage.getItem("offline_colores");
      if (storedColores) {
        try { setColores(JSON.parse(storedColores)); } catch(e) {}
      } else {
        const defaultColores: ColoresConfig = {
          primary: "#0d9488",
          sidebar: "#134e4a",
          buttons: "#0d9488",
          headers: "#0f766e",
          cards: "#ffffff",
          tables: "#f8fafc",
          elements: "#14b8a6"
        };
        setColores(defaultColores);
        localStorage.setItem("offline_colores", JSON.stringify(defaultColores));
      }

      const storedPeriod = localStorage.getItem("offline_periodoActual");
      if (storedPeriod) {
        setActivePeriod(storedPeriod);
      } else {
        const currentYear = new Date().getFullYear().toString();
        setActivePeriod(currentYear);
        localStorage.setItem("offline_periodoActual", currentYear);
      }
      
      // 2. Cargar productos semilla (DEFAULT_PRODUCTS)
      const storedProducts = localStorage.getItem("offline_productos");
      if (storedProducts) {
        try { setProducts(JSON.parse(storedProducts)); } catch(e) {}
      } else {
        setProducts(DEFAULT_PRODUCTS);
        localStorage.setItem("offline_productos", JSON.stringify(DEFAULT_PRODUCTS));
      }
      
      // 3. Cargar bloques
      const storedBlocks = localStorage.getItem("offline_bloques");
      if (storedBlocks) {
        try { setBlocks(JSON.parse(storedBlocks)); } catch(e) {}
      } else {
        const initBlocks = BLOQUES.map((id) => ({ id, items: [], updatedAt: Date.now() }));
        setBlocks(initBlocks);
        localStorage.setItem("offline_bloques", JSON.stringify(initBlocks));
      }
      
      // 4. Inicializar usuarios locales ( Anyer, Francisco, Ivelyn )
      const storedUsers = localStorage.getItem("offline_usuarios");
      if (storedUsers) {
        try { setUsers(JSON.parse(storedUsers)); } catch(e) {}
      } else {
        const initLocalUsers = async () => {
          const defaultUsers = [
            { nombre: "Anyer", usuario: "Anyer", pass: "303005", rol: "Administrador" as const },
            { nombre: "Francisco", usuario: "Francisco", pass: "14147", rol: "Administrador" as const },
            { nombre: "Ivelyn", usuario: "Ivelyn", pass: "6606", rol: "Administrador" as const }
          ];
          const loadedUsers = [];
          for (const def of defaultUsers) {
            const hash = await hashPassword(def.pass);
            loadedUsers.push({
              id: `user-${def.usuario.toLowerCase()}`,
              nombre: def.nombre,
              usuario: def.usuario,
              contrasenaHash: hash,
              rol: def.rol,
              estado: "Activo" as const,
              updatedAt: Date.now(),
              departamento: "Almacén y Suministro"
            });
          }
          setUsers(loadedUsers);
          localStorage.setItem("offline_usuarios", JSON.stringify(loadedUsers));
        };
        initLocalUsers();
      }

      // 5. Cargar departamentos por defecto (siempre deduplicados sin importar mayúsculas/minúsculas o acentos)
      const storedDepts = localStorage.getItem("offline_departamentos");
      if (storedDepts) {
        try {
          const parsed = JSON.parse(storedDepts);
          const cleanDepts = mergeDepartamentosSinDuplicados(Array.isArray(parsed) ? parsed : []);
          setDepartamentos(cleanDepts);
          localStorage.setItem("offline_departamentos", JSON.stringify(cleanDepts));
        } catch (e) {}
      } else {
        const initialDepts = mergeDepartamentosSinDuplicados([]);
        setDepartamentos(initialDepts);
        localStorage.setItem("offline_departamentos", JSON.stringify(initialDepts));
      }

      // 6. Cargar catálogo por defecto
      const storedCatalogos = localStorage.getItem("offline_catalogos");
      if (storedCatalogos) {
        try { 
          const cats = JSON.parse(storedCatalogos);
          setCatalogos(cats);
        } catch(e) {}
      } else {
        const defaultCatalogos = [
          { id: "default-cat", nombre: "Medicamentos e Insumos", activo: true, createdAt: Date.now() }
        ];
        setCatalogos(defaultCatalogos);
        localStorage.setItem("offline_catalogos", JSON.stringify(defaultCatalogos));
      }
      setActiveCatalogId("default-cat");

      const handleOfflineProductsUpdate = () => {
        const stored = localStorage.getItem("offline_productos");
        if (stored) {
          try {
            const parsed = JSON.parse(stored);
            setProducts(parsed);
          } catch (e) {}
        }
      };

      const handleOfflineDeptsUpdate = () => {
        const stored = localStorage.getItem("offline_departamentos");
        if (stored) {
          try {
            const parsed = JSON.parse(stored);
            const cleanDepts = mergeDepartamentosSinDuplicados(Array.isArray(parsed) ? parsed : []);
            setDepartamentos(cleanDepts);
          } catch (e) {}
        }
      };

      const handleOfflineCatsUpdate = () => {
        const stored = localStorage.getItem("offline_catalogos");
        if (stored) {
          try { setCatalogos(JSON.parse(stored)); } catch (e) {}
        }
      };

      const storedConceptos = localStorage.getItem("offline_conceptos_venta");
      if (storedConceptos) {
        try {
          const parsed = JSON.parse(storedConceptos);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setConceptos(parsed);
          }
        } catch (e) {}
      } else {
        setConceptos(DEFAULT_CONCEPTOS_FACTURA);
        localStorage.setItem("offline_conceptos_venta", JSON.stringify(DEFAULT_CONCEPTOS_FACTURA));
      }

      const handleOfflineConceptosUpdate = () => {
        const stored = localStorage.getItem("offline_conceptos_venta");
        if (stored) {
          try { setConceptos(JSON.parse(stored)); } catch (e) {}
        }
      };

      window.addEventListener("offline_productos_update", handleOfflineProductsUpdate);
      window.addEventListener("offline_departamentos_update", handleOfflineDeptsUpdate);
      window.addEventListener("offline_catalogos_update", handleOfflineCatsUpdate);
      window.addEventListener("offline_conceptos_update", handleOfflineConceptosUpdate);

      setLoading(false);
      return () => {
        window.removeEventListener("offline_productos_update", handleOfflineProductsUpdate);
        window.removeEventListener("offline_departamentos_update", handleOfflineDeptsUpdate);
        window.removeEventListener("offline_catalogos_update", handleOfflineCatsUpdate);
        window.removeEventListener("offline_conceptos_update", handleOfflineConceptosUpdate);
      };
    }

    if (!authReady) {
      setLoading(true);
      return;
    }

    // Only subscribe to Firestore collections after Firebase Authentication is active
    if (!isFirebaseAuthed || !currentUser) {
      setLoading(false);
      return;
    }

    setLoading(true);
    // Mobile network safety timeout: unlock UI within 4s even if cellular Firestore snapshot is still connecting
    const loadingSafetyTimer = window.setTimeout(() => {
      setLoading(false);
    }, 4000);

    // 1. Sync configuration (Colores & Periodo)
    const unsubColores = onSnapshot(
      tenantDoc("configuracion", "colores", activeFarmaciaId),
      (docSnap) => {
        if (docSnap.exists() && docSnap.data().colores) {
          setColores(docSnap.data().colores);
        }
      },
      (err) => console.error("Error listening to colores:", err)
    );

    const unsubPeriodo = onSnapshot(
      tenantDoc("configuracion", "periodo", activeFarmaciaId),
      (docSnap) => {
        if (docSnap.exists() && docSnap.data().periodoActual) {
          setActivePeriod(docSnap.data().periodoActual);
        }
      },
      (err) => console.error("Error listening to periodo:", err)
    );

    const unsubInstitucion = onSnapshot(
      tenantDoc("configuracion", "institucion", activeFarmaciaId),
      async (docSnap) => {
        if (docSnap.exists()) {
          const data = docSnap.data();
          localStorage.setItem("active_institucion_info", JSON.stringify(data));
          let resolvedLogo = data.logoUrl || "";
          if (!resolvedLogo && activeFarmaciaId !== DEFAULT_FARMACIA_ID) {
            try {
              const fSnap = await getDoc(doc(db, "farmacias", activeFarmaciaId));
              if (fSnap.exists() && fSnap.data().logoUrl) {
                resolvedLogo = fSnap.data().logoUrl;
              }
            } catch {}
          }
          const nextMeta = {
            nombre: "Control de Stock",
            subtitulo:
              data.nombre ||
              (activeFarmaciaId === DEFAULT_FARMACIA_ID
                ? "Suministros Hospitalarios • Dr. José Manuel Rodríguez"
                : `Sede: ${activeFarmaciaId}`),
            logoUrl: resolvedLogo
          };
          setFarmaciaMeta(nextMeta);
          localStorage.setItem("active_farmacia_meta", JSON.stringify(nextMeta));
        } else if (activeFarmaciaId !== DEFAULT_FARMACIA_ID) {
          try {
            const fSnap = await getDoc(doc(db, "farmacias", activeFarmaciaId));
            if (fSnap.exists()) {
              const fData = fSnap.data();
              const nextMeta = {
                nombre: "Control de Stock",
                subtitulo: fData.nombre || fData.subtitulo || `Sede: ${activeFarmaciaId}`,
                logoUrl: fData.logoUrl || ""
              };
              setFarmaciaMeta(nextMeta);
              localStorage.setItem("active_farmacia_meta", JSON.stringify(nextMeta));
            }
          } catch {}
        }
      },
      (err) => console.error("Error listening to institucion:", err)
    );

    // 2. Sync Products (con respaldo sincronizado desde offline_productos cuando la cuota diaria de Firestore se alcanza)
    const mergeProductsWithLocalOverrides = (remoteProds: Producto[]): Producto[] => {
      try {
        const rawLocal = localStorage.getItem("offline_productos");
        if (!rawLocal) return remoteProds;
        const localProds = JSON.parse(rawLocal);
        if (!Array.isArray(localProds) || localProds.length === 0) return remoteProds;

        const localByCode = new Map<string, Producto>();
        for (const lp of localProds) {
          if (lp && lp.codigo) localByCode.set(lp.codigo, lp);
        }

        return remoteProds.map((rp) => {
          const lp = localByCode.get(rp.codigo);
          if (lp && Number(lp.updatedAt || 0) > Number(rp.updatedAt || 0)) {
            return lp;
          }
          return rp;
        });
      } catch {
        return remoteProds;
      }
    };

    const handleSyncLocalProductsEvent = () => {
      try {
        const rawLocal = localStorage.getItem("offline_productos");
        if (rawLocal) {
          const parsed = JSON.parse(rawLocal);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setProducts((prev) =>
              prev.length > 0 ? mergeProductsWithLocalOverrides(prev) : parsed
            );
          }
        }
      } catch {}
    };
    window.addEventListener("offline_productos_update", handleSyncLocalProductsEvent);

    const unsubProducts = onSnapshot(
      tenantCollection("productos", activeFarmaciaId),
      async (snapshot) => {
        if (snapshot.empty) {
          // Only seed DEFAULT_PRODUCTS for the original principal hospital
          if (activeFarmaciaId === DEFAULT_FARMACIA_ID) {
            try {
              const batch = writeBatch(db);
              const colRef = tenantCollection("productos", activeFarmaciaId);
              DEFAULT_PRODUCTS.forEach((p) => {
                const docRef = doc(colRef, p.codigo.replace(/\//g, "_"));
                batch.set(docRef, { ...p, updatedAt: Date.now() });
              });
              await batch.commit();
            } catch (err) {
              console.error("Error seeding products database:", err);
              setProducts(mergeProductsWithLocalOverrides(DEFAULT_PRODUCTS));
              setLoading(false);
            }
          } else {
            setProducts([]);
            setLoading(false);
          }
        } else {
          const list: Producto[] = [];
          snapshot.forEach((d) => {
            list.push(d.data() as Producto);
          });
          setProducts(mergeProductsWithLocalOverrides(list));
          setLoading(false);
        }
      },
      (err) => {
        console.error("Error listening to productos:", err);
        setLoading(false);
      }
    );

    const userMods = getEnabledModules(currentUser);

    // 3. Sync Blocks (only if user has inventory module enabled to avoid unnecessary listeners)
    const unsubBlocks = userMods.includes("inventory")
      ? onSnapshot(
          tenantCollection("bloques", activeFarmaciaId),
          (snapshot) => {
            const dbBlocks: Record<string, any> = {};
            snapshot.forEach((d) => {
              dbBlocks[d.id] = d.data();
            });

            const fullBlocks = BLOQUES.map((id) => ({
              id,
              items: dbBlocks[id]?.items || [],
              updatedAt: dbBlocks[id]?.updatedAt || Date.now()
            }));

            setBlocks(fullBlocks);
          },
          (err) => console.error("Error listening to bloques:", err)
        )
      : () => {};

    // 4. Sync Users & background Firebase Auth provisioning
    const unsubUsers = onSnapshot(
      tenantCollection("usuarios", activeFarmaciaId),
      async (snapshot) => {
        const list: Usuario[] = [];

        snapshot.forEach((d) => {
          const u = d.data() as Usuario;
          if (!u.departamento) {
            u.departamento = "Almacén y Suministro";
          }
          list.push(u);
        });

        // Auto-create default users ONLY in the principal hospital
        if (activeFarmaciaId === DEFAULT_FARMACIA_ID) {
          const defaultUsers = [
            { nombre: "Anyer", usuario: "Anyer", pass: "303005", rol: "Administrador" as const },
            { nombre: "Francisco", usuario: "Francisco", pass: "14147", rol: "Administrador" as const },
            { nombre: "Ivelyn", usuario: "Ivelyn", pass: "6606", rol: "Administrador" as const }
          ];

          for (const def of defaultUsers) {
            if (!list.some((u) => u.usuario.toLowerCase() === def.usuario.toLowerCase())) {
              try {
                const hash = await hashPassword(def.pass);
                const newUser: Usuario = {
                  id: `user-${def.usuario.toLowerCase()}`,
                  nombre: def.nombre,
                  usuario: def.usuario,
                  contrasenaHash: hash,
                  rol: def.rol,
                  estado: "Activo",
                  updatedAt: Date.now(),
                  departamento: "Almacén y Suministro",
                  farmaciaId: activeFarmaciaId
                };
                await setDoc(tenantDoc("usuarios", newUser.id, activeFarmaciaId), newUser);
                list.push(newUser);
              } catch (err) {
                console.error("Error seeding default users:", err);
              }
            }
          }
        }

        // Ensure all active users in this pharmacy are provisioned in Firebase Auth in the background
        list.forEach((u) => {
          if (u.usuario && u.contrasenaHash && u.estado === "Activo") {
            provisionUserInFirebaseAuth(u.usuario, u.contrasenaHash, activeFarmaciaId).catch(() => {});
          }
        });

        setUsers(list);
      },
      (err) => console.error("Error listening to usuarios:", err)
    );

    // 5. Sync Departments (con deduplicación estricta insensible a mayúsculas/minúsculas y acentos, sin bucles de escritura)
    const handleSyncLocalDeptsEvent = () => {
      const stored = localStorage.getItem("offline_departamentos");
      if (stored) {
        try {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed)) {
            setDepartamentos((prev) => mergeDepartamentosSinDuplicados([...prev, ...parsed]));
          }
        } catch {}
      }
    };
    window.addEventListener("offline_departamentos_update", handleSyncLocalDeptsEvent);

    const unsubDepts = onSnapshot(
      tenantCollection("departamentos", activeFarmaciaId),
      async (snapshot) => {
        const remoteList: Departamento[] = [];
        snapshot.forEach((d) => {
          const data = d.data() as Departamento;
          remoteList.push({
            ...data,
            id: d.id
          });
        });

        // Deduplicar documentos remotos de Firestore (por si existían duplicados con mayúscula/minúscula o IDs distintos)
        const { deduplicated: deduplicatedRemote, duplicateIdsToRemove } =
          deduplicateDepartamentosList(remoteList);

        // Limpiar de Firestore cualquier documento duplicado sobrante una sola vez por sesión
        const dedupSessionKey = `depts_dedup_done_${activeFarmaciaId}`;
        if (
          duplicateIdsToRemove.length > 0 &&
          typeof sessionStorage !== "undefined" &&
          !sessionStorage.getItem(dedupSessionKey)
        ) {
          try {
            sessionStorage.setItem(dedupSessionKey, "1");
          } catch {}
          for (const dupId of duplicateIdsToRemove) {
            deleteDoc(tenantDoc("departamentos", dupId, activeFarmaciaId)).catch(() => {});
          }
        }

        // Combinar también con departamentos locales o base requeridos sin duplicar jamás
        let localStored: Departamento[] = [];
        try {
          const rawLocal = localStorage.getItem("offline_departamentos");
          if (rawLocal) {
            const parsed = JSON.parse(rawLocal);
            if (Array.isArray(parsed)) localStored = parsed;
          }
        } catch {}

        const finalDepts = mergeDepartamentosSinDuplicados([
          ...deduplicatedRemote,
          ...localStored
        ]);

        setDepartamentos(finalDepts);
        try {
          localStorage.setItem("offline_departamentos", JSON.stringify(finalDepts));
        } catch {}
      },
      (err) => console.error("Error listening to departamentos:", err)
    );

    // 6. Sync Catalogos
    const unsubCatalogos = onSnapshot(
      tenantCollection("catalogos", activeFarmaciaId),
      (snapshot) => {
        const list: any[] = [];
        snapshot.forEach((d) => {
          list.push({ id: d.id, ...d.data() });
        });
        list.sort((a, b) => {
          const activeA = a.activo ? 1 : 0;
          const activeB = b.activo ? 1 : 0;
          return activeB - activeA || a.nombre.localeCompare(b.nombre);
        });
        setCatalogos(list);

        if (list.length > 0) {
          const allowedForUser = getUserAvailableCatalogos(currentUser, list);
          const stored = localStorage.getItem("active_catalog_id");
          const storedAllowed = allowedForUser.find((c) => c.id === stored && c.activo !== false);
          if (storedAllowed) {
            setActiveCatalogId(storedAllowed.id);
          } else if (allowedForUser.length > 0) {
            setActiveCatalogId(allowedForUser[0].id);
            localStorage.setItem("active_catalog_id", allowedForUser[0].id);
          } else {
            const activeItem = list.find((c) => c.activo);
            const fallbackId = activeItem ? activeItem.id : list[0].id;
            setActiveCatalogId(fallbackId);
            localStorage.setItem("active_catalog_id", fallbackId);
          }
        } else {
          // Seed default catalogs if empty
          const defaultCatRef = tenantDoc("catalogos", "default-cat", activeFarmaciaId);
          setDoc(defaultCatRef, {
            id: "default-cat",
            nombre: "Medicamentos e Insumos",
            descripcion: "Catálogo por defecto del sistema de stock",
            activo: true,
            createdAt: Date.now()
          }).catch(err => console.error("Error seeding default catalog:", err));
        }
      },
      (err) => console.error("Error listening to catalogos:", err)
    );

    // 7. Sync Conceptos de Facturación (only when Venta or Configuracion is enabled for user)
    const unsubConceptos =
      userMods.includes("venta") || userMods.includes("configuracion")
        ? onSnapshot(
            tenantDoc("configuracion", "conceptos_venta", activeFarmaciaId),
            (docSnap) => {
              if (docSnap.exists() && Array.isArray(docSnap.data().items) && docSnap.data().items.length > 0) {
                setConceptos(docSnap.data().items);
              } else {
                setConceptos(DEFAULT_CONCEPTOS_FACTURA);
                setDoc(
                  tenantDoc("configuracion", "conceptos_venta", activeFarmaciaId),
                  { items: DEFAULT_CONCEPTOS_FACTURA, updatedAt: Date.now() },
                  { merge: true }
                ).catch(() => {});
              }
            },
            (err) => console.error("Error listening to conceptos_venta:", err)
          )
        : () => {};

    return () => {
      window.clearTimeout(loadingSafetyTimer);
      unsubColores();
      unsubPeriodo();
      unsubInstitucion();
      unsubProducts();
      unsubBlocks();
      unsubUsers();
      unsubDepts();
      unsubCatalogos();
      unsubConceptos();
      window.removeEventListener("offline_productos_update", handleSyncLocalProductsEvent);
      window.removeEventListener("offline_departamentos_update", handleSyncLocalDeptsEvent);
    };
  }, [activePeriod, authReady, isFirebaseAuthed, currentUser?.id, activeFarmaciaId]);

  // Auto-saving observers for offline mode
  useEffect(() => {
    const isLocalFileMode = typeof window !== "undefined" && window.location.protocol === "file:";
    if (isLocalFileMode && products && products.length > 0) {
      const existing = localStorage.getItem("offline_productos");
      const serialized = JSON.stringify(products);
      if (existing !== serialized) {
        localStorage.setItem("offline_productos", serialized);
        window.dispatchEvent(new Event("offline_productos_update"));
      }
    }
  }, [products]);

  useEffect(() => {
    const isLocalFileMode = typeof window !== "undefined" && window.location.protocol === "file:";
    if (isLocalFileMode && blocks && blocks.length > 0) {
      localStorage.setItem("offline_bloques", JSON.stringify(blocks));
    }
  }, [blocks]);

  useEffect(() => {
    const isLocalFileMode = typeof window !== "undefined" && window.location.protocol === "file:";
    if (isLocalFileMode && users && users.length > 0) {
      localStorage.setItem("offline_usuarios", JSON.stringify(users));
    }
  }, [users]);

  useEffect(() => {
    const isLocalFileMode = typeof window !== "undefined" && window.location.protocol === "file:";
    if (isLocalFileMode && departamentos && departamentos.length > 0) {
      localStorage.setItem("offline_departamentos", JSON.stringify(departamentos));
    }
  }, [departamentos]);

  useEffect(() => {
    const isLocalFileMode = typeof window !== "undefined" && window.location.protocol === "file:";
    if (isLocalFileMode && catalogos && catalogos.length > 0) {
      localStorage.setItem("offline_catalogos", JSON.stringify(catalogos));
    }
  }, [catalogos]);

  useEffect(() => {
    const isLocalFileMode = typeof window !== "undefined" && window.location.protocol === "file:";
    if (isLocalFileMode && colores) {
      localStorage.setItem("offline_colores", JSON.stringify(colores));
    }
  }, [colores]);

  useEffect(() => {
    const isLocalFileMode = typeof window !== "undefined" && window.location.protocol === "file:";
    if (isLocalFileMode && activePeriod) {
      localStorage.setItem("offline_periodoActual", activePeriod);
    }
  }, [activePeriod]);

  // Synchronize active catalog and order catalog when currentUser or catalogos changes
  useEffect(() => {
    if (currentUser && catalogos.length > 0) {
      const allowed = getAvailableCatalogos();
      const isAllowed = allowed.some((c) => c.id === activeCatalogId);
      const effectiveCatId = isAllowed ? activeCatalogId : (allowed[0]?.id || activeCatalogId);
      if (!isAllowed && allowed.length > 0) {
        setActiveCatalogId(allowed[0].id);
        localStorage.setItem("active_catalog_id", allowed[0].id);
      }
      if (!orderCatalogId && orderItems.length === 0 && effectiveCatId) {
        setOrderCatalogId(effectiveCatId);
      }
    }
  }, [currentUser, catalogos, activeCatalogId, orderCatalogId, orderItems.length]);

  const showToast = (message: string) => {
    setToastMessage(message);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setToastMessage(null);
    }, 2500);
  };

  const getDaysToExpiration = (dateStr: string) => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const expDate = new Date(dateStr + "T00:00:00");
    return Math.ceil((expDate.getTime() - today.getTime()) / 86400000);
  };

  const getEarliestExpiration = (p: Producto) => {
    if (!p.lotes || p.lotes.length === 0) return Infinity;
    let earliest = Infinity;
    p.lotes.forEach((l) => {
      if (Number(l.cantidad || 0) <= 0 || !l.fechaVencimiento) return;
      const t = new Date(l.fechaVencimiento + "T00:00:00").getTime();
      if (!isNaN(t) && t < earliest) earliest = t;
    });
    return earliest;
  };

  // Precompute stats per product in a memoized Map for fast O(1) lookup during filtering and rendering
  const productStatsMap = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayMs = today.getTime();

    const map = new Map<string, {
      totalStock: number;
      physicalStock: number;
      hasExpired: boolean;
      hasSoonToExpire: boolean;
      hasNextToExpire: boolean;
      hasAdjusted: boolean;
      lowStock: boolean;
      noStockBoth: boolean;
      noStockSystem: boolean;
      noStockPhysical: boolean;
      wideMismatch: boolean;
      verificado: boolean;
      earliestExp: number;
    }>();

    for (const p of products) {
      let totalStock = 0;
      let physicalStock = 0;
      let hasExpired = false;
      let hasSoonToExpire = false;
      let hasNextToExpire = false;
      let hasAdjusted = false;
      let wideMismatch = false;
      let earliestExp = Infinity;

      for (const l of p.lotes) {
        const cSys = Number(l.cantidad || 0);
        const cFis = Number(l.cantidadF || 0);
        totalStock += cSys;
        physicalStock += cFis;
        if (cFis !== cSys) wideMismatch = true;
        if (l.articuloAjustado) hasAdjusted = true;
        if (l.fechaVencimiento) {
          const expMs = new Date(l.fechaVencimiento + "T00:00:00").getTime();
          if (!isNaN(expMs)) {
            if (Number(l.cantidad || 0) > 0 && expMs < earliestExp) earliestExp = expMs;
            const days = Math.ceil((expMs - todayMs) / 86400000);
            if (days < 0) {
              if (isLotExpiredWithStock(l, today)) hasExpired = true;
            } else if (cSys > 0 && days <= 30) hasSoonToExpire = true;
            else if (cSys > 0 && days <= 90) hasNextToExpire = true;
          }
        }
      }

      map.set(p.codigo, {
        totalStock,
        physicalStock,
        hasExpired,
        hasSoonToExpire,
        hasNextToExpire,
        hasAdjusted,
        lowStock: totalStock < 20,
        noStockBoth: totalStock === 0 && physicalStock === 0,
        noStockSystem: totalStock === 0,
        noStockPhysical: physicalStock === 0,
        wideMismatch,
        verificado: !!p.verificado,
        earliestExp
      });
    }
    return map;
  }, [products]);

  // Get details and lots status for a product (uses memoized Map when available)
  const getProductStats = (p: Producto) => {
    const cached = productStatsMap.get(p.codigo);
    if (cached) return cached;

    const totalStock = p.lotes.reduce((sum, l) => sum + Number(l.cantidad || 0), 0);
    const physicalStock = p.lotes.reduce((sum, l) => sum + Number(l.cantidadF || 0), 0);
    const hasExpired = p.lotes.some((l) => isLotExpiredWithStock(l));
    const hasSoonToExpire = p.lotes.some((l) => {
      if (Number(l.cantidad || 0) <= 0) return false;
      const days = getDaysToExpiration(l.fechaVencimiento);
      return days >= 0 && days <= 30;
    });
    const hasNextToExpire = p.lotes.some((l) => {
      if (Number(l.cantidad || 0) <= 0) return false;
      const days = getDaysToExpiration(l.fechaVencimiento);
      return days > 30 && days <= 90;
    });

    return {
      totalStock,
      physicalStock,
      hasExpired,
      hasSoonToExpire,
      hasNextToExpire,
      hasAdjusted: p.lotes.some((l) => !!l.articuloAjustado),
      lowStock: totalStock < 20,
      noStockBoth: totalStock === 0 && physicalStock === 0,
      noStockSystem: totalStock === 0,
      noStockPhysical: physicalStock === 0,
      wideMismatch: p.lotes.some((l) => Number(l.cantidadF || 0) !== Number(l.cantidad || 0)),
      verificado: !!p.verificado
    };
  };

  const handleToggleMute = () => {
    setIsMuted((prev) => {
      const next = !prev;
      setMuteState(next);
      return next;
    });
  };

  const availableCatalogosMemo = useMemo(() => {
    return getUserAvailableCatalogos(currentUser, catalogos);
  }, [catalogos, currentUser]);

  const getAvailableCatalogos = () => availableCatalogosMemo;

  // Memoized Filter & Search Logic
  const filteredProductsMemo = useMemo(() => {
    const search = searchQuery.trim().toLowerCase();
    
    let filtered = products.filter((p) => {
      if (!matchesCatalog(p.catalogId, activeCatalogId, catalogos)) return false;

      if (search) {
        const matchesMain =
          p.nombre.toLowerCase().includes(search) ||
          (p.descripcion || "").toLowerCase().includes(search) ||
          p.codigo.toLowerCase().includes(search);

        const matchesLotes = p.lotes.some(
          (l) =>
            l.numeroLote.toLowerCase().includes(search) ||
            (l.loteFisico || "").toLowerCase().includes(search)
        );

        if (!matchesMain && !matchesLotes) return false;
      }

      if (showUnverifiedOnly && p.verificado) {
        return false;
      }

      if (catalogFilter === "todos") return true;

      const stats = productStatsMap.get(p.codigo) || getProductStats(p);
      switch (catalogFilter) {
        case "bajo":
          return stats.lowStock;
        case "proximo":
          return stats.hasSoonToExpire;
        case "vencido":
          return stats.hasExpired;
        case "fisico":
          return stats.wideMismatch;
        case "sinStock":
          return stats.noStockBoth;
        case "verificado":
          return stats.verificado;
        case "sinVerificar":
          return !stats.verificado;
        case "ajustado":
          return stats.hasAdjusted;
        default:
          return true;
      }
    });

    if (catalogFilter === "prioridad") {
      filtered = [...filtered].sort((a, b) => {
        const timeA = productStatsMap.get(a.codigo)?.earliestExp ?? getEarliestExpiration(a);
        const timeB = productStatsMap.get(b.codigo)?.earliestExp ?? getEarliestExpiration(b);
        if (timeA === timeB) return a.nombre.localeCompare(b.nombre);
        return timeA - timeB;
      });
    } else {
      filtered = [...filtered].sort((a, b) => a.nombre.localeCompare(b.nombre));
    }

    return filtered;
  }, [products, activeCatalogId, searchQuery, showUnverifiedOnly, catalogFilter, productStatsMap]);

  const getFilteredProducts = () => filteredProductsMemo;

  // Product verifications
  const handleToggleVerification = async (e: React.MouseEvent, productCode: string) => {
    e.stopPropagation();
    if (isModuleViewOnly(currentUser, "inventory")) {
      showToast("Modo Solo Visualización: No tienes permisos para editar en Suministros.");
      playSound("negative");
      return;
    }
    const prod = products.find((p) => p.codigo === productCode);
    if (!prod) return;

    const allAdjusted = prod.lotes.length > 0 && prod.lotes.every((l) => !!l.articuloAjustado);
    if (allAdjusted && !prod.verificado) {
      showToast("No se puede verificar: todos los lotes de este producto están ajustados.");
      playSound("negative");
      return;
    }

    const isLocalFileMode = typeof window !== "undefined" && window.location.protocol === "file:";

    try {
      const nextVerificado = !prod.verificado;
      const finalVerificado = allAdjusted ? false : nextVerificado;
      const updated = { ...prod, verificado: finalVerificado, updatedAt: Date.now() };
      if (isLocalFileMode) {
        setProducts(prev => prev.map(p => p.codigo === productCode ? updated : p));
      } else {
        await updateDoc(tenantDoc("productos", productCode.replace(/\//g, "_"), activeFarmaciaId), updated);
      }
      playSound(finalVerificado ? "positive" : "negative");
      showToast(finalVerificado ? "Marcado como verificado" : "Marca de verificado removida");
    } catch (err) {
      console.error(err);
      showToast("Error al guardar estado de verificación");
    }
  };

  // General db save helper for products
  const saveProductDoc = async (prod: Producto) => {
    const isLocalFileMode = typeof window !== "undefined" && window.location.protocol === "file:";
    const ref = tenantDoc("productos", prod.codigo.replace(/\//g, "_"), activeFarmaciaId);
    const allAdjusted = prod.lotes.length > 0 && prod.lotes.every((l) => !!l.articuloAjustado);
    const prodData: Producto = {
      ...prod,
      catalogId: prod.catalogId || activeCatalogId,
      verificado: allAdjusted ? false : (prod.verificado || false),
      updatedAt: Date.now()
    };

    if (isLocalFileMode) {
      const storedProducts = localStorage.getItem("offline_productos");
      const localProducts = storedProducts ? JSON.parse(storedProducts) as Producto[] : products;
      const exists = localProducts.some((product) => product.codigo === prod.codigo);
      const updatedProducts = exists
        ? localProducts.map((product) => product.codigo === prod.codigo ? prodData : product)
        : [...localProducts, prodData];
      localStorage.setItem("offline_productos", JSON.stringify(updatedProducts));
      window.dispatchEvent(new Event("offline_productos_update"));
    } else {
      await setDoc(ref, prodData);
    }

    setProducts((previous) => {
      const exists = previous.some((product) => product.codigo === prod.codigo);
      return exists
        ? previous.map((product) => product.codigo === prod.codigo ? prodData : product)
        : [...previous, prodData];
    });
  };

  // Sincronizar movimientos en almacenamiento local para acceso inmediato en HistorialMovimientos y Dashboard
  const appendMovementsToLocalCache = (newMovs: Movimiento[]) => {
    if (!newMovs || newMovs.length === 0) return;
    try {
      const stored = localStorage.getItem("offline_movimientos");
      let list: Movimiento[] = [];
      if (stored) {
        try {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed)) list = parsed;
        } catch {}
      }
      const newIds = new Set(newMovs.map((m) => m.id));
      const merged = [...newMovs, ...list.filter((m) => m && !newIds.has(m.id))].slice(0, 1200);
      localStorage.setItem("offline_movimientos", JSON.stringify(merged));
      window.dispatchEvent(new Event("offline_movimientos_update"));
    } catch (e) {
      console.warn("No se pudo actualizar caché local de movimientos:", e);
    }
  };

  // Log single inventory movement
  const saveMovementLog = async (mov: Omit<Movimiento, "id">): Promise<Movimiento | null> => {
    const isLocalFileMode = typeof window !== "undefined" && window.location.protocol === "file:";
    try {
      const id = `mov-${mov.productoCodigo}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const movData: Movimiento = {
        id,
        catalogId: mov.catalogId || activeCatalogId,
        ...mov
      };
      appendMovementsToLocalCache([movData]);

      if (!isLocalFileMode) {
        await setDoc(tenantDoc("movimientos", id, activeFarmaciaId), movData);
      }
      logSystemEvent(`📦 **Movimiento de Inventario**: Se registró una **${mov.tipoMovimiento}** del producto **${mov.productoNombre}** (Lote: ${mov.lote}, Cantidad: ${mov.cantidad}) por el usuario ${mov.usuario}.`);
      return movData;
    } catch (err) {
      console.error("Error creating movement log:", err);
      return null;
    }
  };

  const productCoordinatesMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const b of blocks) {
      for (const item of b.items || []) {
        if (item.productCode && !map.has(item.productCode)) {
          map.set(item.productCode, `Bloque ${b.id} • Nivel ${item.nivel}`);
        }
      }
    }
    return map;
  }, [blocks]);

  const getProductCoordinates = (productCode: string) => {
    return productCoordinatesMap.get(productCode) || "No asignado";
  };

  // Comprime y optimiza la imagen en el navegador (~15-25 KB) para almacenarla directamente en Firebase Firestore sin costo extra
  const compressImageForFirestore = (file: File, maxDimension = 420, quality = 0.78): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("No se pudo leer el archivo de imagen."));
      reader.onload = () => {
        const result = reader.result as string;
        if (file.type === "image/svg+xml") {
          resolve(result);
          return;
        }
        const img = new Image();
        img.onerror = () => reject(new Error("Formato de imagen no válido."));
        img.onload = () => {
          let width = img.width;
          let height = img.height;
          if (width > maxDimension || height > maxDimension) {
            if (width > height) {
              height = Math.round((height * maxDimension) / width);
              width = maxDimension;
            } else {
              width = Math.round((width * maxDimension) / height);
              height = maxDimension;
            }
          }
          const canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d");
          if (!ctx) {
            resolve(result);
            return;
          }
          ctx.clearRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);
          // Intentar WebP primero por su alta compresión; si no, JPEG
          let dataUrl = canvas.toDataURL("image/webp", quality);
          if (!dataUrl.startsWith("data:image/webp")) {
            dataUrl = canvas.toDataURL("image/jpeg", quality);
          }
          resolve(dataUrl);
        };
        img.src = result;
      };
      reader.readAsDataURL(file);
    });
  };

  const Ni = async (file: File) => {
    // Almacenar directamente optimizado para Firebase Firestore (100% independiente de servicios externos)
    return await compressImageForFirestore(file, 420, 0.78);
  };

  const handleAddUser = async (data: {
    nombre: string;
    usuario: string;
    passwordText: string;
    rol: "Administrador" | "Operador";
    estado: "Activo" | "Inactivo";
    departamento: string;
    modulos?: string[];
    permisosModulos?: Record<string, NivelPermisoModulo>;
    catalogos?: string[];
  }) => {
    if (!canUserEditModule(currentUser, "usuarios")) {
      showToast("No tienes permisos de edición para administrar usuarios.");
      return;
    }
    const isLocalFileMode = typeof window !== "undefined" && window.location.protocol === "file:";
    try {
      const hash = await hashPassword(data.passwordText);
      const assignedModulos =
        data.modulos ||
        (data.rol === "Administrador"
          ? ["inventory", "carga_masiva", "solicitudes", "historial", "usuarios", "configuracion"]
          : ["solicitudes", "historial"]);
      const newUser: Usuario = {
        id: `user-${data.usuario.toLowerCase()}`,
        nombre: data.nombre,
        usuario: data.usuario,
        contrasenaHash: hash,
        rol: data.rol,
        estado: data.estado,
        updatedAt: Date.now(),
        departamento: data.departamento,
        farmaciaId: activeFarmaciaId,
        modulos: assignedModulos,
        permisosModulos: data.permisosModulos || {},
        catalogos: data.catalogos || []
      };
      if (isLocalFileMode) {
        setUsers(prev => [...prev, newUser]);
      } else {
        await provisionUserInFirebaseAuth(data.usuario, hash, activeFarmaciaId);
        await setDoc(tenantDoc("usuarios", newUser.id, activeFarmaciaId), newUser);
      }
      playSound("positive");
      showToast(`Usuario "${data.usuario}" registrado con éxito.`);

      emitirNotificacionSistema({
        sedeId: activeFarmaciaId,
        tipoEvento: "nuevo_usuario_registrado",
        titulo: `Nuevo Usuario Registrado: ${data.nombre}`,
        mensaje: `Se creó la cuenta @${data.usuario} con rol ${data.rol} en el departamento ${data.departamento}.`,
        moduloOrigen: "Personal (Usuarios)",
        targetTab: "usuarios",
        targetRecordId: newUser.id,
        soloAdmin: true,
        currentUser,
        registeredUsers: [...users, newUser]
      }).catch(() => {});
    } catch (err) {
      console.error(err);
      alert("Error al registrar el usuario.");
    }
  };

  const handleUpdateUser = async (id: string, data: Partial<Usuario>) => {
    if (!canUserEditModule(currentUser, "usuarios")) {
      showToast("No tienes permisos de edición para modificar usuarios.");
      return;
    }
    const isLocalFileMode = typeof window !== "undefined" && window.location.protocol === "file:";
    try {
      const targetPrev = users.find((u) => u.id === id);
      if (isLocalFileMode) {
        setUsers(prev => prev.map(u => u.id === id ? { ...u, ...data, updatedAt: Date.now() } : u));
      } else {
        await updateDoc(tenantDoc("usuarios", id, activeFarmaciaId), { ...data, updatedAt: Date.now() });
      }
      playSound("positive");
      showToast("Usuario actualizado con éxito.");

      if (data.estado === "Inactivo" && targetPrev?.estado !== "Inactivo") {
        emitirNotificacionSistema({
          sedeId: activeFarmaciaId,
          tipoEvento: "usuario_desactivado",
          titulo: `Usuario Desactivado: ${data.nombre || targetPrev?.nombre || id}`,
          mensaje: `La cuenta de ${data.nombre || targetPrev?.nombre || id} fue marcada como Inactiva por ${currentUser?.nombre}.`,
          moduloOrigen: "Personal (Usuarios)",
          targetTab: "usuarios",
          targetRecordId: id,
          soloAdmin: true,
          currentUser,
          registeredUsers: users
        }).catch(() => {});
      } else {
        emitirNotificacionSistema({
          sedeId: activeFarmaciaId,
          tipoEvento: "cambios_permisos",
          titulo: `Actualización de Permisos: ${data.nombre || targetPrev?.nombre || id}`,
          mensaje: `Se actualizaron los módulos habilitados, permisos o perfil del usuario ${data.nombre || targetPrev?.nombre || id}.`,
          moduloOrigen: "Personal (Usuarios)",
          targetTab: "usuarios",
          targetRecordId: id,
          usuariosDestinoIds: [id],
          currentUser,
          registeredUsers: users
        }).catch(() => {});
      }
    } catch (err) {
      console.error(err);
      alert("Error al actualizar el usuario.");
    }
  };

  const handleChangeUserPassword = async (id: string, passwordText: string) => {
    if (!canUserEditModule(currentUser, "usuarios")) {
      showToast("No tienes permisos de edición para cambiar contraseñas.");
      return;
    }
    const isLocalFileMode = typeof window !== "undefined" && window.location.protocol === "file:";
    try {
      const hash = await hashPassword(passwordText);
      if (isLocalFileMode) {
        setUsers(prev => prev.map(u => u.id === id ? { ...u, contrasenaHash: hash, updatedAt: Date.now() } : u));
      } else {
        const targetUser = users.find((u) => u.id === id);
        if (targetUser) {
          await provisionUserInFirebaseAuth(targetUser.usuario, hash, activeFarmaciaId);
        }
        await updateDoc(tenantDoc("usuarios", id, activeFarmaciaId), { contrasenaHash: hash, updatedAt: Date.now() });
      }
      playSound("positive");
      showToast("Contraseña actualizada con éxito.");
    } catch (err) {
      console.error(err);
      alert("Error al actualizar la contraseña.");
    }
  };

  const handleDeleteUser = async (id: string) => {
    if (!canUserEditModule(currentUser, "usuarios")) {
      showToast("No tienes permisos de edición para eliminar usuarios.");
      return;
    }
    const isLocalFileMode = typeof window !== "undefined" && window.location.protocol === "file:";
    try {
      const deletedTarget = users.find((u) => u.id === id);
      if (isLocalFileMode) {
        setUsers(prev => prev.filter(u => u.id !== id));
      } else {
        await deleteDoc(tenantDoc("usuarios", id, activeFarmaciaId));
      }
      playSound("negative");
      showToast("Usuario eliminado del sistema.");

      emitirNotificacionSistema({
        sedeId: activeFarmaciaId,
        tipoEvento: "usuario_desactivado",
        titulo: `Usuario Eliminado: ${deletedTarget?.nombre || id}`,
        mensaje: `El usuario ${deletedTarget?.nombre || id} fue retirado del sistema por ${currentUser?.nombre}.`,
        moduloOrigen: "Personal (Usuarios)",
        targetTab: "usuarios",
        soloAdmin: true,
        currentUser,
        registeredUsers: users
      }).catch(() => {});
    } catch (err) {
      console.error(err);
      alert("Error al eliminar el usuario.");
    }
  };

  // Open Product Details / Edit Panel
  const handleOpenDetails = (code: string) => {
    const prod = products.find((p) => p.codigo === code);
    if (!prod) return;

    setSelectedProductCode(code);
    setEditName(prod.nombre);
    setEditDesc(prod.descripcion || "");
    setEditLotes(JSON.parse(JSON.stringify(prod.lotes))); // deep clone
    setEditImages(getProductImages(prod));

    // Initialize "coinciden" checkboxes based on whether system & physical lots match
    const matchMap: Record<string, boolean> = {};
    prod.lotes.forEach((l) => {
      matchMap[l.id] = Number(l.cantidadF || 0) === Number(l.cantidad || 0);
    });
    setCoincidenLotesMap(matchMap);
    setShowLotAdd(false);
    playSound("open");
  };

  // Delete product entirely
  const handleDeleteProduct = async () => {
    if (!selectedProductCode) return;
    if (isModuleViewOnly(currentUser, "inventory")) {
      showToast("Modo Solo Visualización: No tienes permisos para eliminar suministros.");
      playSound("negative");
      return;
    }
    const prod = products.find((p) => p.codigo === selectedProductCode);
    if (!prod) return;

    const motivo = window.prompt(`Indica el motivo para eliminar "${prod.nombre}":`)?.trim();
    if (motivo === undefined) return;
    if (!motivo) {
      showToast("Debes indicar el motivo para eliminar el producto.");
      return;
    }
    if (!confirm(`¿Eliminar por completo "${prod.nombre}" y todos sus lotes registrados?`)) return;

    const now = Date.now();
    const movementId = `mov-${prod.codigo}-${now}-${Math.random().toString(36).slice(2, 8)}`;
    const movement: Movimiento = {
      id: movementId,
      productoCodigo: prod.codigo,
      productoNombre: prod.nombre,
      descripcion: `Motivo de eliminación: ${motivo}`,
      lote: "—",
      cantidad: 0,
      precio: 0,
      tipoMovimiento: "Producto eliminado",
      usuario: currentUser ? `${currentUser.nombre} (${currentUser.usuario})` : "Sistema",
      fecha: new Date(now).toISOString(),
      timestamp: now,
      catalogId: prod.catalogId || activeCatalogId
    };

    try {
      const isLocalFileMode = typeof window !== "undefined" && window.location.protocol === "file:";
      appendMovementsToLocalCache([movement]);

      if (isLocalFileMode) {
        const storedProducts = localStorage.getItem("offline_productos");
        const localProducts = storedProducts ? JSON.parse(storedProducts) as Producto[] : products;
        const updatedProducts = localProducts.filter((product) => product.codigo !== prod.codigo);
        localStorage.setItem("offline_productos", JSON.stringify(updatedProducts));
        window.dispatchEvent(new Event("offline_productos_update"));
      } else {
        const batch = writeBatch(db);
        batch.delete(tenantDoc("productos", selectedProductCode.replace(/\//g, "_"), activeFarmaciaId));
        batch.set(tenantDoc("movimientos", movementId, activeFarmaciaId), movement);
        await batch.commit();
      }

      setProducts((previous) => previous.filter((product) => product.codigo !== prod.codigo));
      setSelectedProductCode(null);
      playSound("negative");
      showToast("Producto eliminado y registrado en el historial.");

      emitirNotificacionSistema({
        sedeId: activeFarmaciaId,
        tipoEvento: "modificaciones_registros",
        titulo: `Se eliminó un registro: ${prod.nombre}`,
        mensaje: `El usuario ${currentUser?.nombre || "Sistema"} eliminó el suministro ${prod.nombre} (${prod.codigo}). Motivo: ${motivo}.`,
        prioridad: "alta",
        moduloOrigen: "Suministros",
        targetTab: "historial",
        targetRecordId: movementId,
        targetProductCode: prod.codigo,
        targetFilter: "Producto eliminado",
        currentUser,
        registeredUsers: users
      }).catch(() => {});
    } catch (err) {
      console.error("Error deleting product:", err);
      showToast("Error al eliminar producto y registrar el motivo en el historial.");
    }
  };

  // Coincide state toggler
  const handleToggleCoincide = (lotId: string, checked: boolean) => {
    setCoincidenLotesMap((prev) => ({ ...prev, [lotId]: checked }));
    if (checked) {
      setEditLotes((prev) =>
        prev.map((l) =>
          l.id === lotId
            ? { ...l, cantidadF: l.cantidad, fechaFisica: l.fechaVencimiento, loteFisico: l.numeroLote }
            : l
        )
      );
    }
  };

  // Lot field editor inside Detail Modal
  const handleEditLotField = (lotId: string, field: keyof Lote, value: any) => {
    setEditLotes((prev) =>
      prev.map((l) => {
        if (l.id === lotId) {
          const updated = { ...l, [field]: value };
          if (coincidenLotesMap[lotId]) {
            if (field === "cantidad") updated.cantidadF = Number(value);
            else if (field === "fechaVencimiento") updated.fechaFisica = String(value);
            else if (field === "numeroLote") updated.loteFisico = String(value);
          }
          return updated;
        }
        return l;
      })
    );
  };

  const handleToggleAdjusted = async (lotId: string, checked: boolean) => {
    if (!selectedProductCode || !currentUser || !canUserEditModule(currentUser, "inventory")) {
      showToast("Modo Solo Visualización: No tienes permisos para ajustar este inventario.");
      playSound("negative");
      return;
    }

    const sourceProduct = products.find((product) => product.codigo === selectedProductCode);
    const sourceLot = sourceProduct?.lotes.find((lot) => lot.id === lotId);
    const draftLot = editLotes.find((lot) => lot.id === lotId);
    if (!sourceProduct || !sourceLot || !draftLot) return;

    const normalizePhysicalValue = (value: string | number | undefined) => String(value ?? "").trim();
    if (checked && (
      normalizePhysicalValue(draftLot.cantidadF) !== normalizePhysicalValue(sourceLot.cantidadF) ||
      normalizePhysicalValue(draftLot.loteFisico) !== normalizePhysicalValue(sourceLot.loteFisico) ||
      normalizePhysicalValue(draftLot.fechaFisica) !== normalizePhysicalValue(sourceLot.fechaFisica)
    )) {
      showToast("Guarda primero los cambios de los datos físicos y luego aplica el ajuste.");
      playSound("negative");
      return;
    }
    if (checked) {
      try {
        createAdjustedLot(sourceLot, true);
      } catch (error) {
        showToast(error instanceof Error ? error.message : "Los datos físicos del lote no son válidos.");
        playSound("negative");
        return;
      }
    }
    if (adjustingLotIds.includes(lotId)) return;

    setAdjustingLotIds((previous) => [...previous, lotId]);
    try {
      const nowTs = Date.now();
      const nowIso = new Date(nowTs).toISOString();
      const movementId = `ajuste-${selectedProductCode.replace(/\//g, "_")}-${lotId.replace(/\//g, "_")}-${nowTs}`;
      const isLocalFileMode = typeof window !== "undefined" && window.location.protocol === "file:";
      let updatedProduct: Producto | null = null;
      let adjustmentMovement: Movimiento | null = null;

      if (isLocalFileMode) {
        const storedProducts = localStorage.getItem("offline_productos");
        if (!storedProducts) throw new Error("No se encontró el inventario local para guardar el ajuste.");
        const localProducts = JSON.parse(storedProducts) as Producto[];
        const localProduct = localProducts.find((product) => product.codigo === selectedProductCode);
        const localLot = localProduct?.lotes.find((lot) => lot.id === lotId);
        if (!localProduct || !localLot) throw new Error("El producto o lote ya no existe en el inventario local.");
        if (checked && localLot.articuloAjustado) {
          updatedProduct = localProduct;
        } else {
          const nextLot = createAdjustedLot(localLot, checked);
          const difference = Number(nextLot.cantidad) - Number(localLot.cantidad);
          const nextLots = localProduct.lotes.map((lot) => lot.id === lotId ? nextLot : lot);
          updatedProduct = {
            ...localProduct,
            lotes: nextLots,
            verificado: nextLots.every((lot) => !!lot.articuloAjustado) ? false : !!localProduct.verificado,
            updatedAt: nowTs
          };
          const storedMovements = localStorage.getItem("offline_movimientos");
          const movements = storedMovements ? JSON.parse(storedMovements) as Movimiento[] : [];
          adjustmentMovement = {
            id: movementId,
            productoCodigo: localProduct.codigo,
            productoNombre: localProduct.nombre,
            descripcion: checked
              ? difference !== 0
                ? `Ajuste de inventario aplicado en lote ${nextLot.numeroLote} (Diferencia: ${difference > 0 ? `+${difference}` : difference} und.)`
                : `Lote ${nextLot.numeroLote} verificado y marcado como ajustado (${nextLot.cantidad} und.)`
              : `Marca de ajuste retirada en lote ${nextLot.numeroLote}`,
            lote: nextLot.numeroLote,
            loteFisico: nextLot.loteFisico,
            cantidad: difference !== 0 ? Math.abs(difference) : Number(nextLot.cantidad || 0),
            cantidadF: Number(nextLot.cantidadF ?? nextLot.cantidad ?? 0),
            fechaVencimiento: nextLot.fechaVencimiento,
            fechaFisica: nextLot.fechaFisica,
            precio: localLot.precio,
            tipoMovimiento: "Ajuste",
            usuario: `${currentUser.nombre} (${currentUser.usuario})`,
            fecha: nowIso,
            timestamp: nowTs,
            catalogId: localProduct.catalogId || activeCatalogId
          };

          const originalMovements = storedMovements;
          try {
            localStorage.setItem("offline_productos", JSON.stringify(
              localProducts.map((product) => product.codigo === selectedProductCode ? updatedProduct : product)
            ));
            if (adjustmentMovement) {
              localStorage.setItem("offline_movimientos", JSON.stringify([adjustmentMovement, ...movements]));
            }
          } catch (error) {
            try {
              localStorage.setItem("offline_productos", storedProducts);
              if (originalMovements === null) localStorage.removeItem("offline_movimientos");
              else localStorage.setItem("offline_movimientos", originalMovements);
            } catch (rollbackError) {
              console.error("No se pudo revertir el ajuste local:", rollbackError);
            }
            throw error;
          }
          window.dispatchEvent(new Event("offline_productos_update"));
          if (adjustmentMovement) window.dispatchEvent(new Event("offline_movimientos_update"));
        }
      } else {
        const productRef = tenantDoc("productos", selectedProductCode.replace(/\//g, "_"), activeFarmaciaId);
        await runTransaction(db, async (transaction) => {
          const snapshot = await transaction.get(productRef);
          if (!snapshot.exists()) throw new Error("El producto ya no existe en esta sede.");
          const serverProduct = snapshot.data() as Producto;
          const currentLot = serverProduct.lotes.find((lot) => lot.id === lotId);
          if (!currentLot) throw new Error("El lote ya no existe en esta sede.");

          if (checked && currentLot.articuloAjustado) {
            updatedProduct = serverProduct;
            return;
          }

          const nextLot = createAdjustedLot(currentLot, checked);
          const difference = Number(nextLot.cantidad) - Number(currentLot.cantidad);
          const nextLots = serverProduct.lotes.map((lot) => lot.id === lotId ? nextLot : lot);
          const nextProduct: Producto = {
            ...serverProduct,
            lotes: nextLots,
            verificado: nextLots.every((lot) => !!lot.articuloAjustado) ? false : !!serverProduct.verificado,
            updatedAt: nowTs
          };

          transaction.update(productRef, {
            lotes: nextLots,
            verificado: nextProduct.verificado,
            updatedAt: nowTs
          });
          adjustmentMovement = {
            id: movementId,
            productoCodigo: serverProduct.codigo,
            productoNombre: serverProduct.nombre,
            descripcion: checked
              ? difference !== 0
                ? `Ajuste de inventario aplicado en lote ${nextLot.numeroLote} (Diferencia: ${difference > 0 ? `+${difference}` : difference} und.)`
                : `Lote ${nextLot.numeroLote} verificado y marcado como ajustado (${nextLot.cantidad} und.)`
              : `Marca de ajuste retirada en lote ${nextLot.numeroLote}`,
            lote: nextLot.numeroLote,
            loteFisico: nextLot.loteFisico,
            cantidad: difference !== 0 ? Math.abs(difference) : Number(nextLot.cantidad || 0),
            cantidadF: Number(nextLot.cantidadF ?? nextLot.cantidad ?? 0),
            fechaVencimiento: nextLot.fechaVencimiento,
            fechaFisica: nextLot.fechaFisica,
            precio: currentLot.precio,
            tipoMovimiento: "Ajuste",
            usuario: `${currentUser.nombre} (${currentUser.usuario})`,
            fecha: nowIso,
            timestamp: nowTs,
            catalogId: serverProduct.catalogId || activeCatalogId
          };
          transaction.set(tenantDoc("movimientos", movementId, activeFarmaciaId), adjustmentMovement);
          updatedProduct = nextProduct;
        });
        if (adjustmentMovement) {
          appendMovementsToLocalCache([adjustmentMovement]);
        }
      }

      if (!updatedProduct) throw new Error("No se pudo confirmar el ajuste del lote.");
      setProducts((previous) => previous.map((product) =>
        product.codigo === selectedProductCode ? updatedProduct! : product
      ));
      const adjustedLot = updatedProduct.lotes.find((lot) => lot.id === lotId);
      if (adjustedLot) {
        setEditLotes((previous) => previous.map((lot) =>
          lot.id === lotId
            ? {
                ...lot,
                cantidad: adjustedLot.cantidad,
                numeroLote: adjustedLot.numeroLote,
                fechaVencimiento: adjustedLot.fechaVencimiento,
                articuloAjustado: adjustedLot.articuloAjustado
              }
            : lot
        ));
      }
      if (adjustmentMovement) {
        const opCode = movementId.slice(-6).toUpperCase();
        logSystemEvent(`📦 **Ajuste de Inventario (#${opCode})**: ${sourceProduct.nombre}, lote ${adjustmentMovement.lote}, cantidad ${adjustmentMovement.cantidad} por ${currentUser.nombre}.`);
        playSound("positive");
        showToast(
          checked
            ? `Ajuste realizado correctamente en lote ${adjustmentMovement.lote} (Operación #${opCode}).`
            : `Marca «Ajustado» retirada en lote ${adjustmentMovement.lote} (Operación #${opCode}).`
        );
        emitirNotificacionSistema({
          sedeId: activeFarmaciaId,
          tipoEvento: "ajustes_inventario",
          titulo: "Ajuste realizado correctamente",
          mensaje: `Se realizó un ajuste en la operación #${opCode}: ${sourceProduct.nombre} (Lote ${adjustmentMovement.lote}, ${adjustmentMovement.cantidad} und.) por ${currentUser.nombre}.`,
          prioridad: "alta",
          moduloOrigen: "Suministros • Ajustes",
          targetTab: "historial",
          targetRecordId: adjustmentMovement.id,
          targetProductCode: sourceProduct.codigo,
          targetFilter: "Ajuste",
          currentUser,
          registeredUsers: users
        }).catch(() => {});
      } else {
        playSound("positive");
        showToast(checked ? "Lote ajustado y guardado correctamente." : "Marca «Ajustado» retirada.");
      }
    } catch (error) {
      console.error("Error ajustando inventario:", error);
      playSound("negative");
      showToast(error instanceof Error ? error.message : "No se pudo guardar el ajuste del inventario.");
    } finally {
      setAdjustingLotIds((previous) => previous.filter((id) => id !== lotId));
    }
  };

  // Delete Lot inside Detail Modal
  const handleDeleteLot = (lotId: string) => {
    if (isModuleViewOnly(currentUser, "inventory")) {
      showToast("Modo Solo Visualización: No tienes permisos para eliminar lotes.");
      playSound("negative");
      return;
    }
    if (confirm("¿Deseas eliminar este lote? Esta acción no se puede deshacer.")) {
      setEditLotes((prev) => prev.filter((l) => l.id !== lotId));
      playSound("negative");
    }
  };

  // Add Lot inside Detail Modal
  const handleAddLot = async () => {
    if (!selectedProductCode) return;
    if (isModuleViewOnly(currentUser, "inventory")) {
      showToast("Modo Solo Visualización: No tienes permisos para agregar lotes.");
      playSound("negative");
      return;
    }
    const lotNum = newLotNum.trim();
    const qty = Number(newLotQty);
    const qtyF = newLotQtyF.trim() !== "" ? Number(newLotQtyF) : qty;
    const exp = newLotExpDate;
    const price = Number(newLotPrice);

    if (!lotNum || isNaN(qty) || qty < 0 || !exp || isNaN(price)) {
      alert("Completa todos los campos obligatorios (*) para añadir el lote.");
      return;
    }

    const lotId = `lote-${selectedProductCode}-${Date.now()}`;
    const newLot: Lote = {
      id: lotId,
      numeroLote: lotNum,
      cantidad: qty,
      cantidadF: qtyF,
      fechaVencimiento: exp,
      precio: price,
      loteFisico: newLotLocation.trim() || "Almacén",
      fechaFisica: newLotPhysExpDate || exp
    };

    setEditLotes((prev) => [...prev, newLot]);
    setCoincidenLotesMap((prev) => ({ ...prev, [lotId]: qty === qtyF }));

    // Log the movement as Input (Entrada)
    const activeProd = products.find((p) => p.codigo === selectedProductCode)!;
    const movLog: Omit<Movimiento, "id"> = {
      productoCodigo: activeProd.codigo,
      productoNombre: activeProd.nombre,
      lote: lotNum,
      cantidad: qty,
      precio: price,
      tipoMovimiento: "Entrada",
      usuario: currentUser ? `${currentUser.nombre} (${currentUser.usuario})` : "Sistema",
      fecha: new Date().toISOString(),
      timestamp: Date.now()
    };
    await saveMovementLog(movLog);

    setShowLotAdd(false);
    setNewLotNum("");
    setNewLotQty("");
    setNewLotQtyF("");
    setNewLotLocation("");
    setNewLotExpDate("");
    setNewLotPhysExpDate("");
    setNewLotPrice("");
    playSound("action");
    showToast(`Lote "${lotNum}" añadido temporalmente. Guarda los cambios para aplicar.`);
  };

  // Save details and lot changes
  const handleSaveDetails = async () => {
    if (!selectedProductCode) return;
    if (isModuleViewOnly(currentUser, "inventory")) {
      showToast("Modo Solo Visualización: No tienes permisos para guardar cambios en Suministros.");
      playSound("negative");
      return;
    }
    const prod = products.find((p) => p.codigo === selectedProductCode);
    if (!prod) return;

    // Detect adjustments and modifications across lots and fields to log them in Movimientos y Operaciones
    const adjustments: Omit<Movimiento, "id">[] = [];
    const userLabel = currentUser ? `${currentUser.nombre} (${currentUser.usuario})` : "Sistema";
    const nowIso = new Date().toISOString();
    const nowTs = Date.now();

    editLotes.forEach((l) => {
      const orig = prod.lotes.find((ol) => ol.id === l.id);
      if (orig) {
        const diffSys = Number(l.cantidad || 0) - Number(orig.cantidad || 0);
        const diffFis = Number(l.cantidadF ?? l.cantidad ?? 0) - Number(orig.cantidadF ?? orig.cantidad ?? 0);
        const lotChanged =
          diffSys !== 0 ||
          diffFis !== 0 ||
          Number(l.precio || 0) !== Number(orig.precio || 0) ||
          String(l.numeroLote || "") !== String(orig.numeroLote || "") ||
          String(l.loteFisico || "") !== String(orig.loteFisico || "") ||
          String(l.fechaVencimiento || "") !== String(orig.fechaVencimiento || "") ||
          String(l.fechaFisica || "") !== String(orig.fechaFisica || "");

        if (lotChanged) {
          const detallesCambio: string[] = [];
          if (diffSys !== 0) detallesCambio.push(`Cant. Sistema: ${orig.cantidad} → ${l.cantidad}`);
          if (diffFis !== 0) detallesCambio.push(`Cant. Física: ${orig.cantidadF ?? orig.cantidad} → ${l.cantidadF ?? l.cantidad}`);
          if (Number(l.precio || 0) !== Number(orig.precio || 0)) detallesCambio.push(`Precio: RD$ ${orig.precio} → RD$ ${l.precio}`);
          if (String(l.fechaVencimiento || "") !== String(orig.fechaVencimiento || "")) detallesCambio.push(`Vence: ${orig.fechaVencimiento} → ${l.fechaVencimiento}`);
          if (String(l.loteFisico || "") !== String(orig.loteFisico || "")) detallesCambio.push(`Ubicación/Lote F: ${orig.loteFisico || "—"} → ${l.loteFisico || "—"}`);

          adjustments.push({
            productoCodigo: prod.codigo,
            productoNombre: editName.trim() || prod.nombre,
            descripcion: `Ajuste / modificación en lote ${l.numeroLote}: ${detallesCambio.join(" • ") || "Datos actualizados"}`,
            lote: l.numeroLote,
            loteFisico: l.loteFisico,
            cantidad: diffSys !== 0 ? Math.abs(diffSys) : diffFis !== 0 ? Math.abs(diffFis) : Number(l.cantidad || 0),
            cantidadF: Number(l.cantidadF ?? l.cantidad ?? 0),
            fechaVencimiento: l.fechaVencimiento,
            fechaFisica: l.fechaFisica,
            precio: l.precio,
            tipoMovimiento: "Ajuste",
            usuario: userLabel,
            fecha: nowIso,
            timestamp: nowTs,
            catalogId: prod.catalogId || activeCatalogId
          });
        }
      }
    });

    // Detect deleted lots
    prod.lotes.forEach((origLot) => {
      if (!editLotes.some((el) => el.id === origLot.id)) {
        adjustments.push({
          productoCodigo: prod.codigo,
          productoNombre: editName.trim() || prod.nombre,
          descripcion: `Eliminación de lote ${origLot.numeroLote} (${origLot.cantidad} und.)`,
          lote: origLot.numeroLote,
          loteFisico: origLot.loteFisico,
          cantidad: Number(origLot.cantidad || 0),
          cantidadF: Number(origLot.cantidadF ?? origLot.cantidad ?? 0),
          fechaVencimiento: origLot.fechaVencimiento,
          precio: origLot.precio,
          tipoMovimiento: "Ajuste",
          usuario: userLabel,
          fecha: nowIso,
          timestamp: nowTs,
          catalogId: prod.catalogId || activeCatalogId
        });
      }
    });

    // If product name or description changed without lot changes, also log the record modification
    if (
      adjustments.length === 0 &&
      ((editName.trim() && editName.trim() !== prod.nombre) ||
        editDesc.trim() !== (prod.descripcion || ""))
    ) {
      const firstLot = editLotes[0];
      adjustments.push({
        productoCodigo: prod.codigo,
        productoNombre: editName.trim() || prod.nombre,
        descripcion: `Modificación de ficha de suministro (${prod.nombre} → ${editName.trim() || prod.nombre})`,
        lote: firstLot?.numeroLote || "GENERAL",
        cantidad: editLotes.reduce((s, l) => s + Number(l.cantidad || 0), 0),
        precio: firstLot?.precio || 0,
        tipoMovimiento: "Ajuste",
        usuario: userLabel,
        fecha: nowIso,
        timestamp: nowTs,
        catalogId: prod.catalogId || activeCatalogId
      });
    }

    const productWithoutLegacyImages = { ...prod };
    delete productWithoutLegacyImages.imagen;
    delete productWithoutLegacyImages.imagenURL;
    const updatedProduct: Producto = {
      ...productWithoutLegacyImages,
      ...(editImages[0] ? { imagen: editImages[0], imagenURL: editImages[0] } : {}),
      imagenes: editImages,
      nombre: editName.trim() || prod.nombre,
      descripcion: editDesc.trim(),
      lotes: editLotes
    };

    try {
      await saveProductDoc(updatedProduct);
      let lastCreatedMovement: Movimiento | null = null;
      for (const adj of adjustments) {
        const created = await saveMovementLog(adj);
        if (created) lastCreatedMovement = created;
      }

      setSelectedProductCode(null);
      playSound("positive");
      showToast("Los cambios del suministro se han guardado con éxito.");

      const priceChanged = editLotes.some((l) => {
        const orig = prod.lotes.find((ol) => ol.id === l.id);
        return orig && Number(orig.precio || 0) !== Number(l.precio || 0);
      });

      const opRefCode = lastCreatedMovement
        ? lastCreatedMovement.id.slice(-6).toUpperCase()
        : updatedProduct.codigo;

      emitirNotificacionSistema({
        sedeId: activeFarmaciaId,
        tipoEvento: priceChanged
          ? "cambios_precios"
          : adjustments.length > 0
          ? "ajustes_inventario"
          : "modificaciones_registros",
        titulo:
          adjustments.length > 0
            ? "Ajuste realizado correctamente"
            : priceChanged
            ? `Cambio de Precio: ${updatedProduct.nombre}`
            : `Se modificó un registro: ${updatedProduct.nombre}`,
        mensaje:
          adjustments.length > 0
            ? `Se realizó un ajuste en la operación #${opRefCode} (${updatedProduct.nombre} • ${adjustments[0].descripcion || "Inventario actualizado"}) por ${currentUser?.nombre || "Sistema"}.`
            : `El suministro ${updatedProduct.nombre} (${updatedProduct.codigo}) fue actualizado por ${currentUser?.nombre || "Sistema"}.`,
        prioridad: adjustments.length > 0 ? "alta" : "normal",
        moduloOrigen: "Suministros",
        targetTab: lastCreatedMovement ? "historial" : "inventory",
        targetRecordId: lastCreatedMovement?.id,
        targetProductCode: updatedProduct.codigo,
        targetFilter: lastCreatedMovement ? "Ajuste" : undefined,
        currentUser,
        registeredUsers: users
      }).catch(() => {});
    } catch (error) {
      console.error("Error guardando los cambios del suministro:", error);
      playSound("negative");
      showToast(error instanceof Error ? error.message : "Error al guardar cambios. Inténtalo nuevamente.");
    }
  };

  // Confirm & Save Photo directly to Firebase Firestore (compressed WebP/JPEG)
  const handleConfirmProductPhoto = async (compressedDataUrl: string) => {
    if (!selectedProductCode) return;

    setIsPhotoUploading(true);
    try {
      const prod = products.find((p) => p.codigo === selectedProductCode);
      if (prod) {
        const updated = { ...prod, imagen: compressedDataUrl, imagenURL: compressedDataUrl };
        await saveProductDoc(updated);
        setPendingDetailPhoto(null);
        showToast("Foto confirmada y guardada en Firebase correctamente");
        playSound("positive");
      }
    } catch (err) {
      console.error(err);
      showToast(err instanceof Error ? err.message : "Error al guardar la imagen");
      playSound("negative");
    } finally {
      setIsPhotoUploading(false);
    }
  };

  // Upload Photo directly to Firebase Firestore (compressed WebP/JPEG)
  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedProductCode) return;

    setIsPhotoUploading(true);
    playSound("open");

    try {
      const compressedDataUrl = await Ni(file);
      await handleConfirmProductPhoto(compressedDataUrl);
    } catch (err) {
      console.error(err);
      showToast(err instanceof Error ? err.message : "Error al procesar la imagen");
      playSound("negative");
    } finally {
      setIsPhotoUploading(false);
      e.target.value = "";
    }
  };

  const handlePhotoDelete = async (e?: React.MouseEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    if (!selectedProductCode) return;

    const prod = products.find((p) => p.codigo === selectedProductCode);
    if (prod) {
      const { imagen, imagenURL, ...cleaned } = prod;
      await saveProductDoc(cleaned as Producto);
      setPendingDetailPhoto(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
      showToast("Foto eliminada correctamente");
      playSound("negative");
    }
  };

  const generateNextCode = (currentCatalogId: string, customPrefix?: string): string => {
    const catalogProducts = products.filter(p => matchesCatalog(p.catalogId, currentCatalogId, catalogos));
    let prefix = customPrefix || "B";

    if (!customPrefix && catalogProducts.length > 0) {
      const prefixCount: Record<string, number> = {};
      catalogProducts.forEach(p => {
        const match = p.codigo.match(/^([A-Z]+)/i);
        if (match) {
          const pref = match[1].toUpperCase();
          prefixCount[pref] = (prefixCount[pref] || 0) + 1;
        }
      });

      let maxCount = 0;
      let bestPrefix = "";
      for (const pref in prefixCount) {
        if (prefixCount[pref] > maxCount) {
          maxCount = prefixCount[pref];
          bestPrefix = pref;
        }
      }
      if (bestPrefix) {
        prefix = bestPrefix;
      }
    }

    const numbers: number[] = [];
    products.forEach(p => {
      const regex = new RegExp(`^${prefix}(\\d+)`, "i");
      const match = p.codigo.match(regex);
      if (match) {
        numbers.push(parseInt(match[1], 10));
      }
    });

    let nextNum = 1;
    if (numbers.length > 0) {
      nextNum = Math.max(...numbers) + 1;
    }

    let padLength = 3;
    const samePrefixProducts = products.filter(p => p.codigo.toUpperCase().startsWith(prefix));
    if (samePrefixProducts.length > 0) {
      const firstCode = samePrefixProducts[0].codigo;
      const digitMatch = firstCode.match(/\d+/);
      if (digitMatch) {
        padLength = digitMatch[0].length;
      }
    }

    const formattedNum = String(nextNum).padStart(padLength, "0");
    const candidateCode = `${prefix}${formattedNum}`;

    let finalCode = candidateCode;
    let increment = 1;
    while (products.some(p => p.codigo === finalCode)) {
      finalCode = `${prefix}${String(nextNum + increment).padStart(padLength, "0")}`;
      increment++;
    }

    return finalCode;
  };

  // Add a product to the temporary pending invoice list (Section 2 -> Section 3 of Image 3)
  const handleAddPendingEntryItem = () => {
    let code = newProdCode.trim().toUpperCase();
    const name = newProdName.trim();
    const desc = newProdDesc.trim();
    const lotNum = newProdLotNum.trim();
    const qty = Number(newProdLotQty);
    const qtyF = newProdLotQtyF.trim() !== "" ? Number(newProdLotQtyF) : qty;
    const exp = newProdLotExpDate;
    const price = Number(newProdLotPrice);

    if (!name || !lotNum || isNaN(qty) || qty <= 0 || !exp || isNaN(price) || price < 0) {
      alert("Completa los campos obligatorios del producto (*): Nombre, Lote, Cantidad (>0), Costo Unitario y Fecha de Vencimiento.");
      return;
    }

    if (!code) {
      // Check if an existing product matches by name or generate next code taking pending items into account
      const existingByName = products.find(
        (p) =>
          matchesCatalog(p.catalogId, activeCatalogId, catalogos) &&
          p.nombre.toLowerCase() === name.toLowerCase()
      );
      if (existingByName) {
        code = existingByName.codigo;
      } else {
        let baseCode = generateNextCode(activeCatalogId);
        let suffix = 1;
        while (pendingEntryItems.some((it) => it.codigo === baseCode)) {
          const match = baseCode.match(/^([A-Z]+)(\d+)$/i);
          if (match) {
            const pref = match[1];
            const num = parseInt(match[2], 10) + suffix;
            baseCode = `${pref}${String(num).padStart(match[2].length, "0")}`;
          } else {
            baseCode = `${baseCode}-${suffix}`;
          }
          suffix++;
        }
        code = baseCode;
      }
    }

    const existingProduct = products.find((product) => product.codigo === code);
    const existingImages = existingProduct ? getProductImages(existingProduct) : [];
    const finalPhotos = existingProduct && newProdPhotoProductCode !== existingProduct.codigo
      ? [...existingImages, ...newProdPhotos]
      : newProdPhotos;
    if (finalPhotos.length > 3) {
      showToast(`El producto admite hasta 3 fotografías. Ya tiene ${existingImages.length}; elimina o reemplaza alguna antes de continuar.`);
      playSound("negative");
      return;
    }

    const newItem = {
      tempId: `pend-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      codigo: code,
      nombre: name,
      descripcion: desc,
      numeroLote: lotNum,
      loteFisico: newProdLotLocation.trim() || "Almacén",
      cantidad: qty,
      cantidadF: qtyF,
      precio: price,
      fechaVencimiento: exp,
      fechaFisica: newProdLotPhysExpDate || exp,
      ...(finalPhotos.length > 0 ? { imagen: finalPhotos[0], imagenes: finalPhotos } : {})
    };

    setPendingEntryItems((prev) => [...prev, newItem]);

    // Clear only product fields so user can keep adding more items under the same invoice
    setNewProdCode("");
    setNewProdName("");
    setNewProdDesc("");
    setNewProdLotNum("");
    setNewProdLotQty("");
    setNewProdLotQtyF("");
    setNewProdLotLocation("");
    setNewProdLotExpDate("");
    setNewProdLotPhysExpDate("");
    setNewProdLotPrice("");
    setNewProdPhoto("");
    setPendingNewProdPhoto(null);
    setNewProdPhotos([]);
    setNewProdPhotoProductCode(null);
    playSound("action");
    showToast(`"${name}" añadido a la lista de entrada.`);
  };

  const handleRemovePendingEntryItem = (tempId: string) => {
    setPendingEntryItems((prev) => prev.filter((it) => it.tempId !== tempId));
    playSound("click");
  };

  // Limpiar por completo el formulario de Registro de Entrada de Productos (sin afectar la base de datos)
  const handleClearProductRegistrationForm = () => {
    const hasEnteredData =
      invoiceNum.trim() !== "" ||
      invoiceSupplier.trim() !== "" ||
      invoiceIncluirEn606 ||
      invoiceRncSuplidor.trim() !== "" ||
      invoiceNcfCompra.trim() !== "" ||
      invoiceItbisFacturado.trim() !== "" ||
      newProdCode.trim() !== "" ||
      newProdName.trim() !== "" ||
      newProdDesc.trim() !== "" ||
      newProdLotNum.trim() !== "" ||
      newProdLotLocation.trim() !== "" ||
      newProdLotQty.trim() !== "" ||
      newProdLotQtyF.trim() !== "" ||
      newProdLotPrice.trim() !== "" ||
      newProdLotExpDate.trim() !== "" ||
      newProdLotPhysExpDate.trim() !== "" ||
      newProdPhotos.length > 0 ||
      pendingEntryItems.length > 0;

    if (hasEnteredData) {
      const confirmed = window.confirm(
        "¿Estás seguro de que deseas limpiar todo el formulario de registro de productos? Se borrarán los datos escritos en los campos actuales (no se eliminará ningún producto ya guardado en la base de datos)."
      );
      if (!confirmed) return;
    }

    const todayStr = new Date().toISOString().slice(0, 10);
    setInvoiceNum("");
    setInvoiceDate(todayStr);
    setInvoiceSupplier("");
    setInvoiceIncluirEn606(false);
    setInvoiceRncSuplidor("");
    setInvoiceNcfCompra("");
    setInvoiceItbisFacturado("");
    setInvoiceTipoBienes606("09");
    setInvoiceFormaPago606("04");
    setNewProdCode("");
    setNewProdName("");
    setNewProdDesc("");
    setNewProdLotNum("");
    setNewProdLotLocation("");
    setNewProdLotQty("");
    setNewProdLotQtyF("");
    setNewProdLotPrice("");
    setNewProdLotExpDate("");
    setNewProdLotPhysExpDate("");
    setNewProdPhoto("");
    setPendingNewProdPhoto(null);
    setNewProdPhotos([]);
    setNewProdPhotoProductCode(null);
    setShowNameSuggestions(false);
    setPendingEntryItems([]);
    playSound("click");
    showToast("Formulario de registro de productos limpiado.");
  };

  // Confirm entire invoice entry (Section 3 Footer of Image 3)
  const handleAddProductSubmit = async () => {
    if (confirmingEntry) return;
    if (isModuleViewOnly(currentUser, "inventory")) {
      showToast("Modo Solo Visualización: No tienes permisos para registrar entradas en Suministros.");
      playSound("negative");
      return;
    }

    const cleanInvoiceNum = invoiceNum.trim().toUpperCase();
    const cleanInvoiceDate = invoiceDate || new Date().toISOString().slice(0, 10);
    const cleanSupplier = invoiceSupplier.trim();

    if (!cleanInvoiceNum) {
      alert("Ingresa el N.º de Factura / Comprobante (*) en la sección 1 antes de confirmar la entrada.");
      return;
    }

    if (pendingEntryItems.length === 0) {
      alert('Agrega al menos un producto a la lista usando el botón "+ Añadir a la Lista de Entrada".');
      return;
    }

    const cleanRncSuplidor = invoiceRncSuplidor.replace(/[^0-9]/g, "");
    const cleanNcfCompra = invoiceNcfCompra.trim().toUpperCase();
    const shouldRegister606 = invoiceIncluirEn606 || (cleanRncSuplidor.length >= 9 && cleanNcfCompra.length >= 11);

    let existing606: RegistroCompra606[] = [];
    if (shouldRegister606) {
      const rncCheck = validateRncOrCedulaDGII(cleanRncSuplidor);
      if (!rncCheck.valid) {
        alert(`Error Fiscal DGII (606): ${rncCheck.message}`);
        return;
      }
      const ncfCheck = validateNCFFormat(cleanNcfCompra);
      if (!ncfCheck.valid) {
        alert(`Error Fiscal DGII (606): ${ncfCheck.message}`);
        return;
      }
      existing606 = await loadCompras606(activeFarmaciaId);
      if (existing606.some((c) => c.ncf === cleanNcfCompra && c.rncCedulaProveedor === cleanRncSuplidor && !c.anulado)) {
        alert(`Duplicado Fiscal DGII: El comprobante ${cleanNcfCompra} del suplidor RNC ${cleanRncSuplidor} ya está registrado en el Formato 606.`);
        return;
      }
    }

    setConfirmingEntry(true);
    playSound("action");

    try {
      // Group pending items by product code so multiple lots for the same product merge cleanly
      const updatedProductsMap = new Map<string, Producto>();

      for (const item of pendingEntryItems) {
        const existingProd =
          updatedProductsMap.get(item.codigo) ||
          products.find((p) => p.codigo === item.codigo);

        const newLot: Lote = {
          id: `lote-${item.codigo}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          numeroLote: item.numeroLote,
          cantidad: item.cantidad,
          cantidadF: item.cantidadF,
          fechaVencimiento: item.fechaVencimiento,
          precio: item.precio,
          loteFisico: item.loteFisico || "Almacén",
          fechaFisica: item.fechaFisica || item.fechaVencimiento
        };

        if (existingProd) {
          const merged: Producto = {
            ...existingProd,
            nombre: item.nombre || existingProd.nombre,
            descripcion: item.descripcion || existingProd.descripcion || "",
            lotes: [...existingProd.lotes, newLot],
            ...(item.imagenes?.length
              ? { imagen: item.imagenes[0], imagenURL: item.imagenes[0], imagenes: item.imagenes }
              : item.imagen ? { imagen: item.imagen, imagenURL: item.imagen } : {}),
            updatedAt: Date.now()
          };
          updatedProductsMap.set(item.codigo, merged);
        } else {
          const created: Producto = {
            codigo: item.codigo,
            nombre: item.nombre,
            descripcion: item.descripcion,
            lotes: [newLot],
            ...(item.imagenes?.length
              ? { imagen: item.imagenes[0], imagenURL: item.imagenes[0], imagenes: item.imagenes }
              : item.imagen ? { imagen: item.imagen, imagenURL: item.imagen } : {}),
            updatedAt: Date.now(),
            catalogId: activeCatalogId
          };
          updatedProductsMap.set(item.codigo, created);
        }
      }

      const totalMontoBienes = Number(
        pendingEntryItems.reduce((sum, it) => sum + Number(it.cantidad || 0) * Number(it.precio || 0), 0).toFixed(2)
      );
      const itbisCompraVal = Number(Number(invoiceItbisFacturado || 0).toFixed(2));
      const compra606Id = shouldRegister606 ? `606-inv-${Date.now()}` : undefined;

      if (shouldRegister606 && compra606Id) {
        const periodoMes = cleanInvoiceDate.replace(/-/g, "").slice(0, 6);
        const newCompra606: RegistroCompra606 = {
          id: compra606Id,
          periodoMes,
          rncCedulaProveedor: cleanRncSuplidor,
          tipoIdentificacion: cleanRncSuplidor.length === 9 ? "1" : "2",
          nombreProveedor: cleanSupplier || "Suplidor de Inventario",
          tipoBienesServicios: invoiceTipoBienes606 || "09",
          ncf: cleanNcfCompra,
          fechaComprobante: cleanInvoiceDate,
          fechaPago: cleanInvoiceDate,
          montoFacturadoServicios: 0,
          montoFacturadoBienes: totalMontoBienes,
          totalMontoFacturado: totalMontoBienes,
          itbisFacturado: itbisCompraVal,
          itbisRetenido: 0,
          itbisSujetoProporcionalidad: 0,
          itbisLlevadoAlCosto: 0,
          itbisPorAdelantar: itbisCompraVal,
          itbisPercibidoEnCompras: 0,
          montoRetencionRenta: 0,
          isrPercibidoEnCompras: 0,
          impuestoSelectivoConsumo: 0,
          otrosImpuestosTasas: 0,
          montoPropinaLegal: 0,
          formaPago: invoiceFormaPago606,
          numeroFacturaInterna: cleanInvoiceNum,
          catalogId: activeCatalogId,
          observaciones: pendingEntryItems.map((it) => `${it.cantidad}x ${it.nombre} (Lote ${it.numeroLote})`).join(", "),
          usuarioRegistro: currentUser ? `${currentUser.nombre} (${currentUser.usuario})` : "Sistema",
          createdAt: Date.now(),
          anulado: false
        };
        const current606 = existing606.length > 0 ? existing606 : await loadCompras606(activeFarmaciaId);
        await saveCompras606List([newCompra606, ...current606], activeFarmaciaId);
        await appendAuditoriaFiscal(
          {
            tipoAccion: "REGISTRO_COMPRA_606",
            comprobanteNcf: cleanNcfCompra,
            documentoReferenciaId: compra606Id,
            descripcion: `Entrada de inventario vinculada a Formato 606: ${cleanNcfCompra} (${cleanSupplier || cleanRncSuplidor}) por RD$ ${totalMontoBienes.toFixed(2)}`,
            usuario: currentUser?.usuario || "sistema",
            rolUsuario: currentUser?.rol || "Operador",
            ambienteDGII: "TesteCF",
            resultado: "EXITO"
          },
          activeFarmaciaId
        );
      }

      const isLocalFileMode = typeof window !== "undefined" && window.location.protocol === "file:";
      if (isLocalFileMode) {
        for (const prod of updatedProductsMap.values()) {
          await saveProductDoc(prod);
        }
        for (const item of pendingEntryItems) {
          const movLog: Omit<Movimiento, "id"> = {
            productoCodigo: item.codigo,
            productoNombre: item.nombre,
            descripcion: item.descripcion,
            lote: item.numeroLote,
            loteFisico: item.loteFisico,
            cantidad: item.cantidad,
            cantidadF: item.cantidadF,
            fechaVencimiento: item.fechaVencimiento,
            fechaFisica: item.fechaFisica,
            precio: item.precio,
            tipoMovimiento: "Entrada",
            usuario: currentUser ? `${currentUser.nombre} (${currentUser.usuario})` : "Sistema",
            fecha: new Date().toISOString(),
            timestamp: Date.now(),
            catalogId: activeCatalogId,
            numeroFactura: cleanInvoiceNum,
            fechaEntrada: cleanInvoiceDate,
            proveedor: cleanSupplier,
            ...(shouldRegister606
              ? {
                  rncProveedor: cleanRncSuplidor,
                  ncfCompra: cleanNcfCompra,
                  itbisCompra: itbisCompraVal,
                  tipoBienesServicios606: invoiceTipoBienes606,
                  formaPagoDGII: invoiceFormaPago606,
                  compra606Id
                }
              : {})
          };
          await saveMovementLog(movLog);
        }
      } else {
        // Save all affected products and movement logs in a single atomic batch for instant response
        const batch = writeBatch(db);
        const nowTs = Date.now();
        const nowIso = new Date(nowTs).toISOString();
        const userLabel = currentUser ? `${currentUser.nombre} (${currentUser.usuario})` : "Sistema";

        for (const prod of updatedProductsMap.values()) {
          const ref = tenantDoc("productos", prod.codigo.replace(/\//g, "_"), activeFarmaciaId);
          const allAdjusted = prod.lotes.length > 0 && prod.lotes.every((l) => !!l.articuloAjustado);
          const finalVerified = allAdjusted ? false : (prod.verificado || false);
          batch.set(ref, {
            ...prod,
            catalogId: prod.catalogId || activeCatalogId,
            verificado: finalVerified,
            updatedAt: nowTs
          });
        }

        const createdMovementsBatch: Movimiento[] = [];
        for (const item of pendingEntryItems) {
          const movId = `mov-${item.codigo}-${nowTs}-${Math.random().toString(36).slice(2, 6)}`;
          const movData: Movimiento = {
            id: movId,
            productoCodigo: item.codigo,
            productoNombre: item.nombre,
            descripcion: item.descripcion,
            lote: item.numeroLote,
            loteFisico: item.loteFisico,
            cantidad: item.cantidad,
            cantidadF: item.cantidadF,
            fechaVencimiento: item.fechaVencimiento,
            fechaFisica: item.fechaFisica,
            precio: item.precio,
            tipoMovimiento: "Entrada",
            usuario: userLabel,
            fecha: nowIso,
            timestamp: nowTs,
            catalogId: activeCatalogId,
            numeroFactura: cleanInvoiceNum,
            fechaEntrada: cleanInvoiceDate,
            proveedor: cleanSupplier,
            ...(shouldRegister606
              ? {
                  rncProveedor: cleanRncSuplidor,
                  ncfCompra: cleanNcfCompra,
                  itbisCompra: itbisCompraVal,
                  tipoBienesServicios606: invoiceTipoBienes606,
                  formaPagoDGII: invoiceFormaPago606,
                  compra606Id
                }
              : {})
          };
          createdMovementsBatch.push(movData);
          batch.set(tenantDoc("movimientos", movId, activeFarmaciaId), movData);
        }

        appendMovementsToLocalCache(createdMovementsBatch);
        await batch.commit();
        logSystemEvent(`📦 **Movimiento de Inventario**: Se registró una **Entrada** de ${pendingEntryItems.length} producto(s) bajo la factura **${cleanInvoiceNum}**${shouldRegister606 ? ` (NCF 606: **${cleanNcfCompra}**)` : ""} por el usuario ${userLabel}.`);
      }

      const count = pendingEntryItems.length;
      setPendingEntryItems([]);
      setInvoiceNum("");
      setInvoiceDate(new Date().toISOString().slice(0, 10));
      setInvoiceSupplier("");
      setInvoiceIncluirEn606(false);
      setInvoiceRncSuplidor("");
      setInvoiceNcfCompra("");
      setInvoiceItbisFacturado("");
      setShowProductAdd(false);
      playSound("positive");
      showToast(
        shouldRegister606
          ? `Entrada confirmada (${count} prod.) y vinculada al Formato 606 (${cleanNcfCompra}).`
          : `Entrada confirmada: ${count} producto(s) registrados bajo la factura ${cleanInvoiceNum}.`
      );

      emitirNotificacionSistema({
        sedeId: activeFarmaciaId,
        tipoEvento: "entrada_inventario",
        titulo: `Entrada de Inventario — Factura ${cleanInvoiceNum}`,
        mensaje: `Se ingresaron ${count} producto(s) al inventario${cleanSupplier ? ` del suplidor ${cleanSupplier}` : ""} por ${currentUser?.nombre || "Sistema"}.`,
        moduloOrigen: "Suministros",
        targetTab: "inventory",
        targetProductCode: pendingEntryItems[0]?.codigo,
        currentUser,
        registeredUsers: users
      }).catch(() => {});

      if (shouldRegister606) {
        emitirNotificacionSistema({
          sedeId: activeFarmaciaId,
          tipoEvento: "cuentas_por_pagar",
          titulo: `Compra Fiscal 606 Registrada: ${cleanNcfCompra}`,
          mensaje: `Factura ${cleanInvoiceNum} (${cleanSupplier || cleanRncSuplidor}) vinculada al Formato 606 por RD$ ${totalMontoBienes.toFixed(2)}.`,
          moduloOrigen: "Cumplimiento DGII",
          targetTab: "dgii",
          currentUser,
          registeredUsers: users
        }).catch(() => {});
      }
    } catch (err) {
      console.error("Error confirming invoice entry:", err);
      alert("Ocurrió un error al confirmar la entrada de productos.");
    } finally {
      setConfirmingEntry(false);
    }
  };

  // Block Selection
  const handleSelectBlock = (blockId: string | null) => {
    setSelectedBlock(blockId);
    setBlockLevelFilter("todos");
    setBlockAddMode(null);
  };

  const handleAddSupplyToBlockConfirm = async (level: number) => {
    if (!selectedBlock || !blockAddProduct) return;
    const block = blocks.find((b) => b.id === selectedBlock) || { id: selectedBlock, items: [] };

    if ((block.items || []).some((item: any) => item.productCode === blockAddProduct)) {
      alert("Este medicamento ya está asignado a este bloque.");
      return;
    }

    const newItem = {
      id: `blockitem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      productCode: blockAddProduct,
      nivel: level
    };

    const updatedItems = [...(block.items || []), newItem];
    const isLocalFileMode = typeof window !== "undefined" && window.location.protocol === "file:";

    if (isLocalFileMode) {
      setBlocks(prev => prev.map(b => b.id === selectedBlock ? { ...b, items: updatedItems, updatedAt: Date.now() } : b));
    } else {
      const docRef = tenantDoc("bloques", selectedBlock, activeFarmaciaId);
      await updateDoc(docRef, { items: updatedItems, updatedAt: Date.now() });
    }

    setBlockAddProduct(null);
    setBlockAddMode(null);
    playSound("positive");
    showToast("Medicamento posicionado en el bloque");
  };

  const handleRemoveSupplyFromBlock = async (itemId: string) => {
    if (!selectedBlock) return;
    const block = blocks.find((b) => b.id === selectedBlock)!;
    const updatedItems = block.items.filter((item: any) => item.id !== itemId);
    const isLocalFileMode = typeof window !== "undefined" && window.location.protocol === "file:";
    
    if (isLocalFileMode) {
      setBlocks(prev => prev.map(b => b.id === selectedBlock ? { ...b, items: updatedItems, updatedAt: Date.now() } : b));
    } else {
      const docRef = tenantDoc("bloques", selectedBlock, activeFarmaciaId);
      await updateDoc(docRef, { items: updatedItems, updatedAt: Date.now() });
    }
    playSound("negative");
    showToast("Medicamento removido del bloque");
  };

  // Order List item modifiers
  const handleSetOrderCatalogId = (catId: string) => {
    const allowedCats = getUserAvailableCatalogos(currentUser, catalogos);
    const allowed = allowedCats.some((c: any) => c.id === catId);
    if (catId && !allowed) {
      showToast("No tiene permisos para acceder a este catálogo.");
      return;
    }

    if (orderItems.length > 0) {
      const confirmChange = window.confirm("Cambiar el catálogo eliminará los productos ya seleccionados en el pedido actual. ¿Desea continuar?");
      if (!confirmChange) return;
      setOrderItems([]);
    }
    setOrderCatalogId(catId);
    playSound("click");
  };

  const handleSelectOrderProduct = (code: string | null) => {
    setOrderSelectedProduct(code);
    setOrderSelectedLot(null);
    setOrderSelectedQuantity(null);
  };

  const handleAddOrderItem = () => {
    if (!orderSelectedProduct || !orderSelectedLot || !orderSelectedQuantity) return;
    const prod = products.find((p) => p.codigo === orderSelectedProduct);
    const lot = prod?.lotes.find((l) => l.id === orderSelectedLot);

    if (!prod || !lot) return;

    if (orderItems.some((item) => item.productCode === prod.codigo && item.loteId === lot.id)) {
      playSound("negative");
      showToast("Este lote ya ha sido añadido al pedido actual. Puedes ajustar su cantidad en la tabla.");
      return;
    }

    const stockSistema = Number(lot.cantidad || 0);
    const stockFisico = getEffectivePhysicalStock(lot);
    const maxAvailableBoth = Math.min(stockSistema, stockFisico);

    if (orderSelectedQuantity <= 0) {
      playSound("negative");
      showToast("La cantidad solicitada debe ser mayor a cero.");
      return;
    }

    if (stockSistema <= 0 || stockFisico <= 0 || orderSelectedQuantity > stockSistema || orderSelectedQuantity > stockFisico) {
      playSound("negative");
      const msg =
        `No se puede agregar "${prod.nombre}" (Lote ${lot.numeroLote}): cantidad solicitada (${orderSelectedQuantity} und.) supera las existencias disponibles. ` +
        `Disponible en Sistema: ${stockSistema} und. | Disponible en Físico: ${stockFisico} und. (Máximo permitido: ${maxAvailableBoth} und.)`;
      showToast(msg);
      return;
    }

    const newItem = {
      productCode: prod.codigo,
      codigo: prod.codigo,
      nombre: prod.nombre,
      descripcion: prod.descripcion,
      loteId: lot.id,
      loteNumero: lot.numeroLote,
      fecha: lot.fechaVencimiento,
      precio: lot.precio,
      cantidadAprobada: orderSelectedQuantity
    };

    setOrderItems((prev) => [...prev, newItem]);
    setOrderSelectedLot(null);
    setOrderSelectedQuantity(null);
    playSound("action");
    showToast("Añadido al pedido");
  };

  const handleCompleteOrder = async (consumoMeta?: OrderConsumoMetadata) => {
    if (orderItems.length === 0) return;

    // 1. Validación en la interfaz (UI) verificando tanto inventario del sistema como inventario físico
    const lotTotalsMap = new Map<string, { productCode: string; loteId: string; loteNumero: string; nombre: string; totalQty: number }>();
    for (const item of orderItems) {
      const key = `${item.productCode}::${item.loteId}`;
      const prev = lotTotalsMap.get(key);
      if (prev) {
        prev.totalQty += Number(item.cantidadAprobada || 0);
      } else {
        lotTotalsMap.set(key, {
          productCode: item.productCode,
          loteId: item.loteId,
          loteNumero: item.loteNumero,
          nombre: item.nombre,
          totalQty: Number(item.cantidadAprobada || 0)
        });
      }
    }

    for (const entry of lotTotalsMap.values()) {
      const prod = products.find((p) => p.codigo === entry.productCode);
      const lot = prod?.lotes.find((l) => l.id === entry.loteId);
      const stockSistema = lot ? Number(lot.cantidad || 0) : 0;
      const stockFisico = lot ? getEffectivePhysicalStock(lot) : 0;
      if (!prod || !lot || entry.totalQty <= 0 || entry.totalQty > stockSistema || entry.totalQty > stockFisico) {
        playSound("negative");
        showToast(
          `Stock insuficiente en lote "${entry.loteNumero}" de "${entry.nombre}". Solicitado: ${entry.totalQty} und. | Disponible en Sistema: ${stockSistema} und. | Físico: ${stockFisico} und.`
        );
        return;
      }
    }

    const isLocalFileMode = typeof window !== "undefined" && window.location.protocol === "file:";

    try {
      if (isLocalFileMode) {
        // 1. Process products and update React state directly
        const nowTs = Date.now();
        const nowIso = new Date(nowTs).toISOString();
        const userLabel = currentUser ? `${currentUser.nombre} (${currentUser.usuario})` : "Sistema";
        const updatedProducts = products.map((p) => {
          const matchingItems = orderItems.filter((item) => item.productCode === p.codigo);
          if (matchingItems.length > 0) {
            let nextLotes = [...p.lotes];
            for (const item of matchingItems) {
              nextLotes = nextLotes.map((l) => {
                if (l.id === item.loteId) {
                  const nextQty = Math.max(0, Number(l.cantidad || 0) - item.cantidadAprobada);
                  const nextQtyF = Math.max(0, getEffectivePhysicalStock(l) - item.cantidadAprobada);
                  return { ...l, cantidad: nextQty, cantidadF: nextQtyF };
                }
                return l;
              });
            }
            return { ...p, lotes: nextLotes, verificado: false, updatedAt: nowTs };
          }
          return p;
        });
        setProducts(updatedProducts);
        const createdLocalMovs: Movimiento[] = orderItems.map((item) => ({
          id: `mov-${item.productCode}-${nowTs}-${Math.random().toString(36).slice(2, 6)}`,
          productoCodigo: item.productCode,
          productoNombre: item.nombre,
          lote: item.loteNumero,
          cantidad: item.cantidadAprobada,
          cantidadF: item.cantidadAprobada,
          precio: item.precio,
          tipoMovimiento: "Salida",
          usuario: userLabel,
          fecha: nowIso,
          timestamp: nowTs,
          catalogId: orderCatalogId || activeCatalogId,
          ...(consumoMeta
            ? {
                departamentoDestino: consumoMeta.departamentoNombre,
                responsableDestino: consumoMeta.responsable.nombre,
                tipoConsumo: consumoMeta.tipoConsumo.nombre
              }
            : {})
        }));
        appendMovementsToLocalCache(createdLocalMovs);
      } else {
        // 2. Validación e integridad transaccional en el servidor (Firestore runTransaction)
        // Evita registros con cantidades superiores a las disponibles incluso ante solicitudes simultáneas
        const uniqueProductCodes = Array.from(new Set<string>(orderItems.map((it) => it.productCode)));
        const nowTs = Date.now();
        const nowIso = new Date(nowTs).toISOString();
        const userLabel = currentUser ? `${currentUser.nombre} (${currentUser.usuario})` : "Sistema";
        const createdOrderMovements: Movimiento[] = [];

        await runTransaction(db, async (transaction) => {
          // Leer documentos actuales desde el servidor dentro de la transacción
          const prodSnaps = await Promise.all(
            uniqueProductCodes.map((code) =>
              transaction.get(tenantDoc("productos", code.replace(/\//g, "_"), activeFarmaciaId))
            )
          );

          const serverProductsMap = new Map<string, Producto>();
          prodSnaps.forEach((snap, idx) => {
            const code = uniqueProductCodes[idx];
            if (!snap.exists()) {
              throw new Error(`El producto "${code}" ya no existe en el servidor.`);
            }
            serverProductsMap.set(code, snap.data() as Producto);
          });

          // Verificar existencias en tiempo real en ambos inventarios (Sistema y Físico) y descontar
          for (const item of orderItems) {
            const serverProd = serverProductsMap.get(item.productCode);
            if (!serverProd) {
              throw new Error(`Producto "${item.nombre}" no encontrado en el servidor.`);
            }
            const targetLot = (serverProd.lotes || []).find((l) => l.id === item.loteId);
            if (!targetLot) {
              throw new Error(`El lote "${item.loteNumero}" de "${item.nombre}" no se encontró en el servidor.`);
            }

            const serverSistema = Number(targetLot.cantidad || 0);
            const serverFisico = getEffectivePhysicalStock(targetLot);
            const reqQty = Number(item.cantidadAprobada || 0);

            if (reqQty <= 0 || reqQty > serverSistema || reqQty > serverFisico) {
              throw new Error(
                `Stock insuficiente en el servidor para "${item.nombre}" (Lote ${item.loteNumero}). Solicitado: ${reqQty} und. | Disponible en Sistema: ${serverSistema} und. | Disponible en Físico: ${serverFisico} und.`
              );
            }

            targetLot.cantidad = serverSistema - reqQty;
            targetLot.cantidadF = Math.max(0, serverFisico - reqQty);
          }

          // Escribir los productos actualizados y los movimientos de salida atómicamente
          for (const [code, updatedProd] of serverProductsMap.entries()) {
            const prodRef = tenantDoc("productos", code.replace(/\//g, "_"), activeFarmaciaId);
            transaction.set(prodRef, {
              ...updatedProd,
              verificado: false,
              updatedAt: nowTs
            });
          }

          for (const item of orderItems) {
            const movId = `mov-${item.productCode}-${nowTs}-${Math.random().toString(36).slice(2, 6)}`;
            const movRef = tenantDoc("movimientos", movId, activeFarmaciaId);
            const mov: Movimiento = {
              id: movId,
              productoCodigo: item.productCode,
              productoNombre: item.nombre,
              lote: item.loteNumero,
              cantidad: item.cantidadAprobada,
              cantidadF: item.cantidadAprobada,
              precio: item.precio,
              tipoMovimiento: "Salida",
              usuario: userLabel,
              fecha: nowIso,
              timestamp: nowTs,
              catalogId: orderCatalogId || activeCatalogId,
              ...(consumoMeta
                ? {
                    departamentoDestino: consumoMeta.departamentoNombre,
                    responsableDestino: consumoMeta.responsable.nombre,
                    tipoConsumo: consumoMeta.tipoConsumo.nombre
                  }
                : {})
            };
            createdOrderMovements.push(mov);
            transaction.set(movRef, mov);
          }
        });
        appendMovementsToLocalCache(createdOrderMovements);
      }

      // 3. Registrar automáticamente el Consumo vinculado al Pedido sin descontar el inventario dos veces
      let consumoOpMsg = "";
      if (consumoMeta && currentUser) {
        try {
          const effectiveCatId = orderCatalogId || activeCatalogId;
          const catObj = catalogos.find((c) => c.id === effectiveCatId);
          const pedidoRefNum = `PED-${Date.now().toString().slice(-5)}`;
          const resConsumo = await registrarConsumoAtomico({
            sedeId: activeFarmaciaId,
            sedeNombre: farmaciaMeta.subtitulo || farmaciaMeta.nombre || activeFarmaciaId,
            catalogId: effectiveCatId,
            catalogNombre: catObj?.nombre || "Catálogo Principal",
            departamentoNombre: consumoMeta.departamentoNombre,
            responsable: consumoMeta.responsable,
            asignacionEspecialAdmin: consumoMeta.asignacionEspecialAdmin,
            tipoConsumo: consumoMeta.tipoConsumo,
            destinoExternoInstitucion: consumoMeta.destinoExternoInstitucion,
            destinoExternoPersona: consumoMeta.destinoExternoPersona,
            fecha: new Date().toLocaleDateString("en-CA"),
            hora: new Date().toLocaleTimeString("es-DO", { hour12: false }).slice(0, 5),
            items: orderItems.map((it, idx) => ({
              id: `citem-ped-${Date.now()}-${idx}`,
              productoCodigo: it.productCode,
              productoNombre: it.nombre,
              descripcion: it.descripcion,
              loteId: it.loteId,
              numeroLote: it.loteNumero,
              fechaVencimiento: it.fecha,
              cantidadEntregada: it.cantidadAprobada,
              stockDisponibleAlMomento: it.cantidadAprobada,
              stockFisicoAlMomento: it.cantidadAprobada,
              precioUnitario: it.precio,
              subtotal: it.precio * it.cantidadAprobada,
              catalogId: effectiveCatId
            })),
            observaciones: `Registrado automáticamente desde Pedido de Almacén (${pedidoRefNum})`,
            usuarioRegistro: `${currentUser.nombre} (${currentUser.usuario})`,
            rolUsuarioRegistro: currentUser.rol,
            esAdmin: currentUser.rol === "Administrador",
            origenOperacion: "PEDIDO_ALMACEN",
            pedidoReferenciaId: pedidoRefNum,
            numeroPedidoReferencia: pedidoRefNum,
            productosActuales: products,
            consumosActuales: loadLocalConsumos(activeFarmaciaId),
            descontarInventario: false
          });
          if (resConsumo.consumo) {
            consumoOpMsg = ` • Consumo ${resConsumo.consumo.numeroOperacion} registrado para ${resConsumo.consumo.departamentoNombre}`;
          }
        } catch (cErr) {
          console.warn("Advertencia vinculando consumo al pedido:", cErr);
        }
      }

      // Download plain TXT file
      downloadOrderFile();
      setOrderItems([]);
      setOrderCatalogId("");
      setShowOrder(false);
      playSound("positive");
      showToast(`Pedido completado e inventario actualizado${consumoOpMsg}.`);

      emitirNotificacionSistema({
        sedeId: activeFarmaciaId,
        tipoEvento: "orden_completada",
        titulo: `Pedido de Almacén Despachado`,
        mensaje: `Se completó el despacho de pedido${consumoMeta ? ` para ${consumoMeta.departamentoNombre} (Responsable: ${consumoMeta.responsable.nombre})` : ""} por ${currentUser?.nombre || "Sistema"}.`,
        moduloOrigen: "Pedido de Almacén",
        targetTab: consumoMeta ? "consumos" : "historial",
        departamentoDestino: consumoMeta?.departamentoNombre,
        currentUser,
        registeredUsers: users
      }).catch(() => {});
    } catch (err: any) {
      console.error("Error completing order:", err);
      playSound("negative");
      showToast(err?.message || "Error al completar el pedido");
    }
  };

  const downloadOrderFile = () => {
    const textLines = ["PEDIDO DE SALIDA DE MEDICAMENTOS Y SUMINISTROS", `Fecha: ${new Date().toLocaleString()}`, ""];
    orderItems.forEach((item, idx) => {
      textLines.push(`${idx + 1}. Código: ${item.codigo}`);
      textLines.push(`   Nombre: ${item.nombre}`);
      textLines.push(`   Lote: ${item.loteNumero}`);
      textLines.push(`   Fecha Vencimiento: ${new Date(item.fecha + "T00:00:00").toLocaleDateString()}`);
      textLines.push(`   Cantidad Despachada: ${item.cantidadAprobada}`);
      textLines.push(`   Precio: RD$ ${item.precio.toFixed(2)}`);
      textLines.push("");
    });

    const blob = new Blob([textLines.join("\r\n")], { type: "text/plain;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `Pedido_Stock_${new Date().toISOString().slice(0, 10)}.txt`;
    a.click();
  };

  const handleShareWhatsApp = () => {
    const textLines = ["*PEDIDO DE SALIDA DE MEDICAMENTOS*", ""];
    orderItems.forEach((item, idx) => {
      textLines.push(`*${idx + 1}. ${item.nombre}*`);
      textLines.push(`Código: ${item.codigo} • Lote: ${item.loteNumero}`);
      textLines.push(`Cantidad Despachada: ${item.cantidadAprobada}`);
      textLines.push("");
    });

    const url = `https://wa.me/?text=${encodeURIComponent(textLines.join("\n"))}`;
    window.open(url, "_blank");
  };

  const handleExport = (format: "pdf" | "word") => {
    const filtered = getFilteredProducts();
    if (filtered.length === 0) {
      showToast("No hay registros para exportar.");
      return;
    }
    
    const filterName = FILTROS_CATALOGO[catalogFilter] || catalogFilter;
    const activeCatalogName = catalogos.find((c) => c.id === activeCatalogId)?.nombre || "Medicamentos e Insumos";
    
    if (format === "pdf") {
      exportToPDF(filtered, filterName, activeCatalogName);
      showToast("Reporte PDF generado.");
    } else {
      exportToWord(filtered, filterName, activeCatalogName);
      showToast("Reporte Word generado.");
    }
    playSound("action");
  };

  const fileInputRef = useRef<HTMLInputElement>(null);
  const triggerFileInput = () => {
    if (isPhotoUploading) return;
    fileInputRef.current?.click();
  };

  const enabledModules = getEnabledModules(currentUser);

  return (
    <>
      <style>{`
        :root {
          --color-primary: ${colores.primary};
          --color-sidebar: ${colores.sidebar};
          --color-buttons: ${colores.buttons};
          --color-headers: ${colores.headers};
          --color-cards: ${colores.cards};
          --color-tables: ${colores.tables};
          --color-elements: ${colores.elements};
        }
        
        .bg-custom-primary { background-color: var(--color-primary); }
        .text-custom-primary { color: var(--color-primary); }
        .border-custom-primary { border-color: var(--color-primary); }
        
        .bg-custom-sidebar { background-color: var(--color-sidebar); }
        .bg-custom-buttons { background-color: var(--color-buttons); }
        .bg-custom-headers { background-color: var(--color-headers); }
        .bg-custom-cards { background-color: var(--color-cards); }
        .bg-custom-tables { background-color: var(--color-tables); }
        .text-custom-headers { color: var(--color-headers); }

        .anim-card-in {
          animation: cardIn 0.35s cubic-bezier(0.16, 1, 0.3, 1) forwards;
        }

        .anim-pop-in {
          animation: popIn 0.3s cubic-bezier(0.34, 1.56, 0.64, 1) forwards;
        }

        .anim-slide-up {
          animation: slideUp 0.3s cubic-bezier(0.16, 1, 0.3, 1) forwards;
        }

        @keyframes cardIn {
          from { opacity: 0; transform: translateY(12px); }
          to { opacity: 1; transform: translateY(0); }
        }

        @keyframes popIn {
          from { opacity: 0; transform: scale(0.95); }
          to { opacity: 1; transform: scale(1); }
        }

        @keyframes slideUp {
          from { transform: translateY(100%); }
          to { transform: translateY(0); }
        }

        .card-tap {
          transition: transform 0.22s cubic-bezier(0.16, 1, 0.3, 1), box-shadow 0.22s cubic-bezier(0.16, 1, 0.3, 1), border-color 0.22s ease;
        }
        .card-tap:hover {
          transform: translateY(-2px);
          box-shadow: 0 12px 24px -10px rgba(15, 23, 42, 0.1), 0 4px 8px -4px rgba(15, 23, 42, 0.05);
          border-color: #cbd5e1;
        }
        .card-tap:active {
          transform: translateY(0px);
        }
        
        /* Custom scrollbar for chips filter */
        .chip-scroll::-webkit-scrollbar {
          height: 0px;
        }
      `}</style>

      {loading ? (
        <div className="bg-slate-100 text-slate-800 min-h-screen flex flex-col items-center justify-center p-6 font-sans">
          <div className="bg-white p-8 rounded-3xl shadow-md border border-slate-200/80 flex flex-col items-center max-w-sm w-full text-center">
            <div className="w-16 h-16 rounded-2xl bg-slate-50 border border-slate-200 p-2 mb-4 shadow-xs flex items-center justify-center">
              <img src={APP_ICON_PATH} alt="Farmacia" className="w-full h-full object-contain" />
            </div>
            <LoaderCircle className="w-7 h-7 animate-spin text-teal-600 mb-3" />
            <p className="text-base font-extrabold text-slate-800">Conectando con el sistema</p>
            <p className="text-xs font-semibold text-slate-500 mt-1">Verificando credenciales y catálogo activo...</p>
            <button
              type="button"
              onClick={() => {
                setAuthReady(true);
                setLoading(false);
              }}
              className="mt-5 text-[11px] font-extrabold text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 px-4 py-2 rounded-xl transition cursor-pointer"
            >
              Continuar ahora
            </button>
          </div>
        </div>
      ) : !currentUser ? (
        <Login
          users={users}
          isInitializingUsers={loading}
          onLoginSuccess={(user, farmaciaId, meta) => {
            const cleanTenant = setActiveFarmaciaId(farmaciaId || user.farmaciaId || DEFAULT_FARMACIA_ID);
            setActiveFarmaciaIdState(cleanTenant);
            if (meta) {
              setFarmaciaMeta(meta);
              localStorage.setItem("active_farmacia_meta", JSON.stringify(meta));
            }
            setIsFirebaseAuthed(true);
            setCurrentUser({ ...user, farmaciaId: cleanTenant });
            localStorage.setItem("current_user", JSON.stringify({ ...user, farmaciaId: cleanTenant }));
            showToast(`¡Bienvenido, ${user.nombre}!`);
            playSound("positive");
          }}
        />
      ) : (
        <div className="bg-slate-100/90 text-slate-800 min-h-screen font-sans selection:bg-teal-600 selection:text-white flex flex-row">
          {/* 1. Barra Lateral Retráctil (Sidebar) */}
          <Sidebar
            activeTab={activeTab}
            onSelectTab={(tabId) => {
              navigateToTab(tabId);
              playSound("click");
            }}
            currentUser={currentUser}
            enabledModules={enabledModules}
            isCollapsed={isSidebarCollapsed}
            onToggleCollapse={() => {
              setIsSidebarCollapsed((prev) => {
                const next = !prev;
                try {
                  localStorage.setItem("sidebar_collapsed", String(next));
                } catch {}
                return next;
              });
              playSound("click");
            }}
            isMobileOpen={isMobileSidebarOpen}
            onCloseMobile={() => setIsMobileSidebarOpen(false)}
            onOpenMobile={() => setIsMobileSidebarOpen(true)}
            orderCount={orderItems.length}
            showOrder={showOrder}
            showBlocks={showBlocks}
            onToggleBlocks={() => {
              startTransition(() => {
                setActiveTab("inventory");
                setShowOrder(false);
                setShowBlocks((prev) => !prev);
                setSelectedBlock(null);
              });
              playSound("click");
            }}
            onOpenOrder={() => {
              startTransition(() => {
                setActiveTab("inventory");
                setShowBlocks(false);
                setSelectedBlock(null);
                setShowOrder((prev) => !prev);
              });
              playSound("click");
            }}
            onLogout={async () => {
              try {
                await signOut(auth);
              } catch (e) {}
              setCurrentUser(null);
              setUsers([]);
              setProducts([]);
              localStorage.removeItem("current_user");
              playSound("close");
              showToast("Sesión cerrada correctamente");
            }}
            isMuted={isMuted}
            onToggleMute={handleToggleMute}
            farmaciaNombre={farmaciaMeta.nombre || "Control de Stock"}
            farmaciaSubtitulo={farmaciaMeta.subtitulo || "Suministros Hospitalarios"}
            farmaciaLogo={farmaciaMeta.logoUrl}
            activeCatalogName={catalogos.find((c) => c.id === activeCatalogId)?.nombre || "Catálogo Principal"}
            unreadNotificationsCount={unreadNotificationsCount}
          />

          {/* 2. Área Principal de Contenido */}
          <div
            className={`flex-1 w-full max-w-full min-w-0 flex flex-col min-h-screen pb-28 transition-[padding] duration-200 ease-out ${
              !isSidebarCollapsed ? "lg:pl-64" : "lg:pl-0"
            }`}
          >
            <header className="sticky top-0 z-30 text-white shadow-lg bg-custom-sidebar border-b border-white/10 w-full min-w-0">
              <div className="max-w-7xl mx-auto pl-9 pr-3.5 sm:px-6 pt-3 pb-2.5 flex flex-col md:flex-row md:items-center justify-between gap-2.5 sm:gap-3.5">
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <div
                      className="cursor-pointer group flex items-center gap-2.5 min-w-0"
                      onClick={() => {
                        startTransition(() => {
                          setActiveTab("dashboard");
                          setShowBlocks(false);
                          setSelectedBlock(null);
                        });
                      }}
                    >
                      <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-white p-1.5 shadow-sm flex items-center justify-center shrink-0 border border-white/20">
                        <img
                          src={farmaciaMeta.logoUrl || APP_ICON_PATH}
                          alt="Logo de la Sede"
                          className="w-full h-full object-contain"
                          onError={(e) => {
                            const target = e.currentTarget;
                            if (target.src !== APP_ICON_PATH) {
                              target.src = APP_ICON_PATH;
                            }
                          }}
                        />
                      </div>
                      <div className="min-w-0">
                        <h1 className="text-sm sm:text-xl font-extrabold tracking-tight leading-tight flex items-center gap-2 group-hover:text-teal-200 transition-colors truncate">
                          <span className="truncate">{farmaciaMeta.nombre || "Control de Stock"}</span>
                          <span className="text-[10px] sm:text-xs font-mono font-black bg-teal-400/20 text-teal-200 border border-teal-300/30 px-2 py-0.5 rounded-lg shrink-0">
                            v{APP_VERSION}
                          </span>
                        </h1>
                        <p className="text-teal-100/95 text-[10px] sm:text-xs font-semibold truncate">
                          {farmaciaMeta.subtitulo || "Suministros Hospitalarios • Dr. José Manuel Rodríguez"}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>

              {/* Selector Global de Catálogo */}
              <div className="flex flex-col gap-1 md:max-w-[280px] w-full md:mx-4 bg-black/15 px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-2xl border border-white/15">
                <label className="text-[10px] font-extrabold uppercase text-teal-200 tracking-wider">
                  Catálogo Activo de Trabajo
                </label>
                <select
                  id="global-catalog-selector"
                  value={activeCatalogId}
                  onChange={(e) => {
                    setActiveCatalogId(e.target.value);
                    localStorage.setItem("active_catalog_id", e.target.value);
                    playSound("action");
                    showToast(`Catálogo: ${catalogos.find(c => c.id === e.target.value)?.nombre || "Cargando..."}`);
                  }}
                  className="bg-white/95 border border-white/40 rounded-xl px-3 py-1.5 text-xs sm:text-[13px] font-bold text-slate-900 outline-none focus:ring-2 focus:ring-teal-300 w-full cursor-pointer transition shadow-2xs"
                >
                  {getAvailableCatalogos().map((cat) => (
                    <option key={cat.id} value={cat.id} className="text-slate-800 font-semibold bg-white">
                      {cat.nombre}
                    </option>
                  ))}
                  {getAvailableCatalogos().length === 0 && (
                    <option value="default-cat" className="text-slate-800 font-semibold bg-white">
                      Medicamentos e Insumos Médicos
                    </option>
                  )}
                </select>
              </div>

              <div className="flex items-center justify-end gap-1.5 sm:gap-2.5 flex-wrap self-end md:self-auto w-full md:w-auto">
                <div className="text-left sm:text-right bg-black/15 px-2.5 py-1 sm:px-3.5 sm:py-1.5 rounded-xl border border-white/10 mr-auto md:mr-0">
                  <p className="text-[11px] sm:text-xs font-extrabold leading-tight text-white truncate max-w-[120px] sm:max-w-none">{currentUser.nombre}</p>
                  <p className="text-[9px] sm:text-[10px] font-bold text-teal-200 uppercase tracking-wider mt-0.5">{currentUser.rol}</p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    navigateToTab("notificaciones");
                    playSound("click");
                  }}
                  className="relative flex items-center gap-1.5 bg-white/15 hover:bg-white/25 text-white active:scale-95 transition rounded-xl px-2.5 py-2 sm:px-3 sm:py-2 text-xs font-extrabold border border-white/20 cursor-pointer shrink-0"
                  title="Centro de Notificaciones Push y Preferencias"
                >
                  <Bell className="w-4 h-4 text-teal-200" />
                  <span className="hidden sm:inline">Alertas</span>
                  {unreadNotificationsCount > 0 && (
                    <span className="px-1.5 py-0.2 text-[10px] font-black rounded-full bg-rose-500 text-white shadow-xs">
                      {unreadNotificationsCount}
                    </span>
                  )}
                </button>

                <PWAInstallButton variant="header" />

                {activeFarmaciaId !== DEFAULT_FARMACIA_ID &&
                  currentUser.usuario.toLowerCase() === "anyer" && (
                    <button
                      onClick={() => {
                        const cleanTenant = setActiveFarmaciaId(DEFAULT_FARMACIA_ID);
                        setActiveFarmaciaIdState(cleanTenant);
                        const defaultMeta = {
                          nombre: "Control de Stock",
                          subtitulo: "Suministros Hospitalarios • Dr. José Manuel Rodríguez",
                          logoUrl: ""
                        };
                        setFarmaciaMeta(defaultMeta);
                        localStorage.setItem("active_farmacia_meta", JSON.stringify(defaultMeta));
                        const updatedUser = { ...currentUser, farmaciaId: cleanTenant };
                        setCurrentUser(updatedUser);
                        localStorage.setItem("current_user", JSON.stringify(updatedUser));
                        setActiveCatalogId("default-cat");
                        setActiveTab("configuracion");
                        playSound("positive");
                        showToast("Regresaste a la Sede Principal.");
                      }}
                      className="flex items-center gap-1.5 bg-amber-400 hover:bg-amber-300 text-slate-950 active:scale-95 transition rounded-xl px-2.5 py-2 sm:px-3.5 sm:py-2.5 text-[11px] sm:text-xs font-extrabold uppercase tracking-wider shadow-sm cursor-pointer shrink-0"
                      title="Volver a la Sede Principal"
                    >
                      <span>🏥 Principal</span>
                    </button>
                  )}
              </div>
            </div>

            {showBlocks && enabledModules.includes("inventory") && (
              <div id="blockSelector" className="anim-card-in bg-black/20 border-t border-white/10">
                <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center gap-2">
                  <span className="text-xs text-teal-200 font-extrabold self-center mr-2 uppercase tracking-wider">
                    Módulos de Almacén:
                  </span>
                  {BLOQUES.map((id) => {
                    const hasAssigned = blocks.find((b) => b.id === id)?.items.length > 0;
                    const isSelected = selectedBlock === id;
                    return (
                      <button
                        key={id}
                        onClick={() => handleSelectBlock(isSelected ? null : id)}
                        className={`rounded-xl px-3.5 py-1.5 text-xs font-extrabold transition cursor-pointer ${
                          isSelected
                            ? "bg-white text-teal-950 shadow-md scale-105"
                            : hasAssigned
                            ? "bg-teal-600/90 hover:bg-teal-500 text-white border border-teal-300/40"
                            : "bg-white/10 text-teal-100 hover:bg-white/20 border border-white/10"
                        }`}
                      >
                        B.{id}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </header>

          {/* Buscador y Filtros del Catálogo */}
          {activeTab === "inventory" && enabledModules.includes("inventory") && !selectedBlock && !showOrder && (
            <div className="bg-white border-b border-slate-200/90 shadow-2xs">
              <div className="max-w-6xl mx-auto px-4 sm:px-6 py-4 space-y-3.5">
                <div className="flex flex-col sm:flex-row gap-3">
                  <div className="relative flex-1">
                    <Search className="w-5 h-5 absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                    <input
                      type="text"
                      placeholder="Buscar medicamentos, insumos, códigos, lotes o presentación..."
                      value={searchQuery}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      className="w-full bg-slate-50/90 hover:bg-white focus:bg-white text-slate-900 text-sm rounded-2xl border border-slate-300 pl-12 pr-10 py-3 outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-600 placeholder:text-slate-400 font-semibold transition"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchTerm("")}
                        className="absolute right-3.5 top-1/2 -translate-y-1/2 p-1 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition cursor-pointer"
                        title="Limpiar búsqueda"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setShowUnverifiedOnly(prev => !prev);
                      playSound("click");
                    }}
                    className={`rounded-2xl px-5 py-3 text-xs font-extrabold transition flex items-center justify-center gap-2.5 cursor-pointer border shrink-0 ${
                      showUnverifiedOnly
                        ? "bg-amber-100 text-amber-900 border-amber-400 shadow-xs"
                        : "bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-300"
                    }`}
                  >
                    <span className={`w-2.5 h-2.5 rounded-full ${showUnverifiedOnly ? "bg-amber-600 animate-pulse" : "bg-slate-400"}`}></span>
                    <span>Sin verificar</span>
                  </button>
                </div>

                <div className="flex gap-2 overflow-x-auto chip-scroll pb-1">
                  {Object.keys(FILTROS_CATALOGO).map((key) => {
                    const isSelected = catalogFilter === key;
                    return (
                      <button
                        key={key}
                        onClick={() => {
                          setCatalogFilter(key);
                          playSound("click");
                        }}
                        className={`whitespace-nowrap text-xs font-extrabold px-4 py-2 rounded-xl border transition cursor-pointer ${
                          isSelected
                            ? "bg-teal-800 text-white border-teal-800 shadow-xs"
                            : "bg-slate-100/90 hover:bg-slate-200/80 text-slate-700 border-slate-200/80"
                        }`}
                      >
                        {FILTROS_CATALOGO[key]}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          <main
            className="w-full min-w-0 max-w-6xl mx-auto px-3 sm:px-6 py-4 sm:py-6"
            onSubmitCapture={(e) => {
              if (isModuleViewOnly(currentUser, activeTab)) {
                e.preventDefault();
                e.stopPropagation();
                playSound("negative");
                showToast("Modo Solo Visualización: No tienes permisos de edición en este módulo.");
              }
            }}
            onClickCapture={(e) => {
              if (!isModuleViewOnly(currentUser, activeTab)) return;
              const target = e.target as HTMLElement | null;
              const btn = target?.closest("button") as HTMLButtonElement | null;
              if (!btn) return;
              if (btn.type === "submit") {
                e.preventDefault();
                e.stopPropagation();
                playSound("negative");
                showToast("Modo Solo Visualización: No tienes permisos de edición en este módulo.");
                return;
              }
              const text = (btn.innerText || btn.getAttribute("title") || btn.getAttribute("aria-label") || "")
                .trim()
                .toLowerCase();
              const isSafeReadAction =
                /^(ver|detalles|cerrar|cancelar|limpiar|exportar|pdf|excel|word|imprimir|descargar|filtrar|buscar|cargar más|ver todos|anterior|siguiente|volver)\b/i.test(
                  text
                ) ||
                /\b(exportar|descargar|pdf|excel|word|imprimir|vista previa)\b/i.test(text);
              if (isSafeReadAction) return;
              const isWriteAction =
                /\b(guardar|registrar|crear|eliminar|borrar|editar|modificar|actualizar|confirmar|aprobar|rechazar|autorizar|aplicar|añadir|agregar|importar|procesar|emitir|anular|despachar|entregar|nuevo|nueva|subir|escanear|analizar)\b/i.test(
                  text
                );
              if (isWriteAction) {
                e.preventDefault();
                e.stopPropagation();
                playSound("negative");
                showToast("Modo Solo Visualización: No tienes permisos de edición en este módulo.");
              }
            }}
          >
            {isModuleViewOnly(currentUser, activeTab) && (
              <div className="mb-4 rounded-2xl bg-amber-50 border border-amber-300 px-4 py-3 flex items-center gap-3 text-amber-900 shadow-2xs">
                <Eye className="w-5 h-5 text-amber-600 shrink-0" />
                <div className="text-xs sm:text-sm font-bold leading-snug">
                  <span className="font-black uppercase tracking-wider">Modo Solo Visualización:</span>{" "}
                  Tienes este módulo habilitado únicamente para consulta. Las funciones de edición, creación y eliminación están desactivadas para tu usuario.
                </div>
              </div>
            )}

            {/* Contenido Principal */}
            {activeTab === "dashboard" && (
              <DashboardPanel
                currentUser={currentUser}
                products={products}
                catalogos={catalogos}
                activeCatalogId={activeCatalogId}
                activePeriod={activePeriod}
                onSelectCatalog={(catId) => {
                  setActiveCatalogId(catId);
                  localStorage.setItem("active_catalog_id", catId);
                  playSound("action");
                }}
                onNavigateTab={(tabId) => {
                  navigateToTab(tabId);
                  playSound("click");
                }}
                onNavigateInventoryFilter={(filterKey, catId) => {
                  if (catId) {
                    setActiveCatalogId(catId);
                    localStorage.setItem("active_catalog_id", catId);
                  }
                  setCatalogFilter(filterKey);
                  navigateToTab("inventory");
                  playSound("click");
                }}
                onOpenProductDetail={(code) => {
                  if (enabledModules.includes("inventory")) {
                    handleOpenDetails(code);
                  }
                }}
              />
            )}

            {activeTab === "venta" && enabledModules.includes("venta") && (
              <VentaPanel
                currentUser={currentUser}
                products={products}
                catalogos={catalogos}
                activeCatalogId={activeCatalogId}
                onSelectCatalog={(catId) => {
                  setActiveCatalogId(catId);
                  localStorage.setItem("active_catalog_id", catId);
                }}
                conceptos={conceptos}
                showToast={showToast}
                onProductsUpdated={(updated) => setProducts(updated)}
              />
            )}

            {activeTab === "dgii" && enabledModules.includes("dgii") && (
              <FiscalDGIIPanel
                currentUser={currentUser}
                showToast={showToast}
              />
            )}

            {activeTab === "validacion" && enabledModules.includes("validacion") && (
              <ValidacionPanel
                products={products}
                currentUser={currentUser}
                activeCatalogId={activeCatalogId}
                catalogos={catalogos}
                departamentos={departamentos}
                onProductsUpdated={(updated) => setProducts(updated)}
                showToast={showToast}
              />
            )}

            {activeTab === "carga_masiva" && enabledModules.includes("carga_masiva") && (
              <CargaMasiva
                products={products}
                currentUser={currentUser}
                onImportComplete={(updated) => setProducts(updated)}
                showToast={showToast}
                activeCatalogId={activeCatalogId}
                catalogos={getAvailableCatalogos()}
                onSelectCatalog={(catId) => {
                  setActiveCatalogId(catId);
                  localStorage.setItem("active_catalog_id", catId);
                }}
              />
            )}

            {activeTab === "historial" && enabledModules.includes("historial") && (
              <HistorialMovimientos
                activeCatalogId={activeCatalogId}
                currentUser={currentUser}
                catalogos={catalogos}
                initialSelectedMovementId={selectedMovementIdFromNotif}
                initialFilterType={selectedMovementFilterFromNotif}
              />
            )}

            {activeTab === "usuarios" && enabledModules.includes("usuarios") && (
              <UserPanel
                users={users}
                departamentos={departamentos}
                currentUser={currentUser}
                onAddUser={handleAddUser}
                onUpdateUser={handleUpdateUser}
                onChangeUserPassword={handleChangeUserPassword}
                onDeleteUser={handleDeleteUser}
                catalogos={catalogos}
              />
            )}

            {activeTab === "solicitudes" && enabledModules.includes("solicitudes") && (
              <SolicitudesPanel
                currentUser={currentUser}
                activePeriod={activePeriod}
                showToast={showToast}
                products={products}
                departamentos={departamentos}
                activeCatalogId={activeCatalogId}
                catalogos={catalogos}
                onSelectCatalog={(catId) => {
                  setActiveCatalogId(catId);
                  localStorage.setItem("active_catalog_id", catId);
                }}
              />
            )}

            {activeTab === "consumos" && enabledModules.includes("consumos") && (
              <ConsumosPanel
                currentUser={currentUser}
                activePeriod={activePeriod}
                products={products}
                departamentos={departamentos}
                catalogos={catalogos}
                activeCatalogId={activeCatalogId}
                onSelectCatalog={(catId) => {
                  setActiveCatalogId(catId);
                  localStorage.setItem("active_catalog_id", catId);
                }}
                onProductsUpdated={(updated) => setProducts(updated)}
                showToast={showToast}
                sedeNombre={farmaciaMeta.subtitulo || farmaciaMeta.nombre}
              />
            )}

            {activeTab === "notificaciones" && (
              <NotificacionesPanel
                currentUser={currentUser}
                sedeId={activeFarmaciaId}
                registeredUsers={users}
                notifications={notifications}
                userPreferences={userPreferences}
                onUpdateNotifications={setNotifications}
                onUpdatePreferences={setUserPreferences}
                onNavigateToRelatedRecord={handleNavigateFromNotification}
                readOnly={isModuleViewOnly(currentUser, "notificaciones")}
              />
            )}

            {activeTab === "configuracion" && enabledModules.includes("configuracion") && (
              <ConfiguracionPanel
                currentUser={currentUser}
                activePeriod={activePeriod}
                colores={colores}
                onUpdatePeriod={(p) => setActivePeriod(p)}
                onUpdateColores={(c) => setColores(c)}
                showToast={showToast}
                departamentos={departamentos}
                catalogos={catalogos}
                conceptos={conceptos}
                onUpdateConceptos={(list) => setConceptos(list)}
                onUpdateInstitucion={(info) => {
                  const nextMeta = {
                    nombre: "Control de Stock",
                    subtitulo: info.nombre || farmaciaMeta.subtitulo,
                    logoUrl: info.logoUrl || ""
                  };
                  setFarmaciaMeta(nextMeta);
                  localStorage.setItem("active_farmacia_meta", JSON.stringify(nextMeta));
                }}
                onSwitchFarmacia={(targetId, targetName, targetLogoUrl) => {
                  const cleanTenant = setActiveFarmaciaId(targetId);
                  setActiveFarmaciaIdState(cleanTenant);
                  const nextMeta = {
                    nombre: "Control de Stock",
                    subtitulo: targetName || `Sede: ${cleanTenant}`,
                    logoUrl: targetLogoUrl || ""
                  };
                  setFarmaciaMeta(nextMeta);
                  localStorage.setItem("active_farmacia_meta", JSON.stringify(nextMeta));
                  const updatedUser = { ...currentUser, farmaciaId: cleanTenant };
                  setCurrentUser(updatedUser);
                  localStorage.setItem("current_user", JSON.stringify(updatedUser));
                  setActiveCatalogId("default-cat");
                  setActiveTab("inventory");
                  playSound("positive");
                  showToast(`Has accedido a la sede: ${targetName || cleanTenant}`);
                }}
              />
            )}

            {activeTab === "inventory" && enabledModules.includes("inventory") && (
              <div className="space-y-6">
                <BlockPanel
                  products={products}
                  blocks={blocks}
                  selectedBlock={selectedBlock}
                  blockLevelFilter={blockLevelFilter}
                  blockAddMode={blockAddMode}
                  blockAddProduct={blockAddProduct}
                  blockProductSearch={blockProductSearch}
                  onSelectBlock={handleSelectBlock}
                  onSetBlockLevelFilter={(l) => setBlockLevelFilter(l)}
                  onAddSupplyToBlock={() => setBlockAddMode("selectProduct")}
                  onUpdateBlockProductSearch={setBlockProductSearch}
                  onStartBlockAddProduct={(p) => {
                    setBlockAddProduct(p);
                    setBlockAddMode("selectLevel");
                  }}
                  onCancelBlockAdd={() => {
                    setBlockAddMode(null);
                    setBlockAddProduct(null);
                  }}
                  onBackToBlockProductSelection={() => setBlockAddMode("selectProduct")}
                  onConfirmBlockLevelAssignment={handleAddSupplyToBlockConfirm}
                  onRemoveSupplyFromBlock={handleRemoveSupplyFromBlock}
                  onOpenProductDetail={handleOpenDetails}
                />

                {showOrder && (
                  <OrderPanel
                    products={products}
                    orderItems={orderItems}
                    orderSelectedProduct={orderSelectedProduct}
                    orderSelectedLot={orderSelectedLot}
                    orderSelectedQuantity={orderSelectedQuantity}
                    orderProductSearch={orderProductSearch}
                    onCloseOrderPanel={() => setShowOrder(false)}
                    onClearOrder={() => setOrderItems([])}
                    onCompleteOrder={handleCompleteOrder}
                    onShareOrderByWhatsApp={handleShareWhatsApp}
                    onUpdateOrderItemQuantity={(idx, qty) => {
                      const item = orderItems[idx];
                      if (!item) return;
                      const prod = products.find((p) => p.codigo === item.productCode);
                      const lot = prod?.lotes.find((l) => l.id === item.loteId);
                      if (!prod || !lot) return;
                      if (qty <= 0) {
                        playSound("negative");
                        showToast("La cantidad debe ser mayor que 0.");
                        return;
                      }
                      const stockSistema = Number(lot.cantidad || 0);
                      const stockFisico = Number(lot.cantidadF || 0);
                      const maxAvailableBoth = Math.min(stockSistema, stockFisico);
                      if (qty > stockSistema || qty > stockFisico) {
                        playSound("negative");
                        showToast(
                          `Stock insuficiente en lote ${lot.numeroLote} (${prod.nombre}). Disponible en Sistema: ${stockSistema} und. | Físico: ${stockFisico} und. (Máx: ${maxAvailableBoth} und.)`
                        );
                        return;
                      }
                      setOrderItems((prev) =>
                        prev.map((it, i) => (i === idx ? { ...it, cantidadAprobada: qty } : it))
                      );
                    }}
                    onRemoveOrderItem={(idx) => setOrderItems((prev) => prev.filter((_, i) => i !== idx))}
                    onUpdateOrderProductSearch={setOrderProductSearch}
                    onSelectOrderProduct={handleSelectOrderProduct}
                    onSetOrderSelectedLot={setOrderSelectedLot}
                    onSetOrderSelectedQuantity={setOrderSelectedQuantity}
                    onAddOrderItem={handleAddOrderItem}
                    blocks={blocks}
                    availableCatalogos={getAvailableCatalogos()}
                    orderCatalogId={orderCatalogId}
                    onSetOrderCatalogId={handleSetOrderCatalogId}
                    departamentos={departamentos}
                    currentUser={currentUser}
                    showToast={showToast}
                  />
                )}

                {/* Vista del Catálogo de Insumos */}
                {!selectedBlock && !showOrder && (
                  <div className="space-y-4">
                    <div className="bg-white rounded-2xl border border-slate-200/90 px-4 sm:px-5 py-3 shadow-2xs flex flex-wrap justify-between items-center gap-3 relative">
                      <div className="flex items-center gap-2.5">
                        <span className="w-2.5 h-2.5 rounded-full bg-teal-600"></span>
                        <span className="text-xs sm:text-sm text-slate-700 font-extrabold uppercase tracking-wider">
                          Catálogo de Suministros ({getFilteredProducts().length})
                        </span>
                      </div>
                      
                      <div className="flex items-center gap-2.5">
                        {catalogFilter === "prioridad" && (
                          <span className="text-rose-700 bg-rose-50 border border-rose-200 px-3 py-1 rounded-xl text-[11px] font-extrabold tracking-normal normal-case">
                            Orden de Prioridad por Vencimiento
                          </span>
                        )}
                        
                        <div className="relative" ref={exportMenuRef}>
                          <button
                            type="button"
                            onClick={() => {
                              setShowExportMenu(!showExportMenu);
                              playSound("click");
                            }}
                            className="inline-flex items-center gap-2 bg-teal-50 border border-teal-300 text-teal-900 hover:bg-teal-100 active:scale-95 transition rounded-xl px-3.5 py-2 text-xs font-extrabold cursor-pointer shadow-2xs uppercase tracking-wider"
                          >
                            <FileDown className="w-4 h-4 text-teal-700" />
                            <span>Exportar</span>
                          </button>
                          
                          {showExportMenu && (
                            <div className="absolute right-0 mt-2 w-52 bg-white border border-slate-200 rounded-2xl shadow-xl z-20 py-1.5 normal-case tracking-normal text-slate-700 font-bold anim-pop-in">
                              <button
                                type="button"
                                onClick={() => {
                                  handleExport("pdf");
                                  setShowExportMenu(false);
                                }}
                                className="w-full text-left px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 hover:text-teal-700 transition flex items-center gap-2.5 cursor-pointer border-b border-slate-100"
                              >
                                <span className="w-2.5 h-2.5 rounded-full bg-rose-500 inline-block"></span>
                                <span>Documento PDF (.pdf)</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  handleExport("word");
                                  setShowExportMenu(false);
                                }}
                                className="w-full text-left px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 hover:text-teal-700 transition flex items-center gap-2.5 cursor-pointer"
                              >
                                <span className="w-2.5 h-2.5 rounded-full bg-blue-500 inline-block"></span>
                                <span>Microsoft Word (.docx)</span>
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {getFilteredProducts()
                        .slice(0, inventoryVisibleCount)
                        .map((p, idx) => {
                          const stats = getProductStats(p);
                          const coords = getProductCoordinates(p.codigo);
                          const productImage = getProductImages(p)[0];

                          return (
                            <div
                              key={p.codigo}
                              onClick={() => handleOpenDetails(p.codigo)}
                              className="cv-card card-tap bg-white rounded-2xl shadow-xs border border-slate-200/90 p-4 sm:p-5 cursor-pointer relative flex flex-col justify-between"
                            >
                              <div className="flex flex-col xs:flex-row sm:flex-row justify-between items-start gap-3 sm:gap-4">
                                <div className="flex items-start gap-3 min-w-0 flex-1 w-full">
                                  {productImage ? (
                                    <button
                                      type="button"
                                      aria-label={`Ampliar fotografía de ${p.nombre}`}
                                      onClick={(event) => {
                                        event.preventDefault();
                                        event.stopPropagation();
                                        setZoomProductImage({ url: productImage, alt: p.nombre });
                                      }}
                                      className="h-12 w-12 shrink-0 cursor-zoom-in overflow-hidden rounded-2xl border border-slate-200 shadow-2xs sm:h-14 sm:w-14"
                                    >
                                      <img
                                        src={productImage}
                                        alt={p.nombre}
                                        loading="lazy"
                                        decoding="async"
                                        className="h-full w-full object-cover"
                                      />
                                    </button>
                                ) : (
                                  <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-slate-50 border border-slate-200/90 flex items-center justify-center shrink-0 text-teal-600/70 shadow-2xs">
                                    <Package className="w-5 h-5 sm:w-6 sm:h-6" />
                                  </div>
                                )}
                                <div className="min-w-0 flex-1">
                                  <span className="inline-block font-mono text-[11px] font-extrabold text-teal-800 bg-teal-50 border border-teal-200/80 px-2 py-0.5 rounded-md tracking-wider uppercase mb-1">
                                    {p.codigo}
                                  </span>
                                  <MarqueeText
                                    text={p.nombre}
                                    className="w-full"
                                    textClassName="font-extrabold text-slate-900 text-sm sm:text-base leading-snug"
                                  />
                                  <p className="text-xs text-slate-500 mt-1 line-clamp-1 font-medium">
                                    {p.descripcion || "Sin descripción adicional"}
                                  </p>
                                  {coords !== "No asignado" && (
                                    <div className="inline-flex items-center gap-1.5 mt-2 text-[11px] font-bold text-slate-600 bg-slate-100 px-2.5 py-0.5 rounded-lg uppercase tracking-wider">
                                      <MapPin className="w-3.5 h-3.5 text-teal-600" />
                                      <span>{coords}</span>
                                    </div>
                                  )}
                                </div>
                              </div>

                              <div className="flex items-center gap-2 shrink-0 self-end xs:self-start sm:self-start">
                                <div className="text-center bg-slate-50 border border-slate-200/90 rounded-xl px-2.5 py-1.5 sm:px-3 sm:py-2 min-w-[58px] sm:min-w-[64px]">
                                  <p className="text-base sm:text-lg font-black text-slate-900 leading-none tabular-nums">{stats.totalStock}</p>
                                  <span className="block text-[9px] text-slate-500 font-extrabold uppercase tracking-wider mt-1">
                                    Sistema
                                  </span>
                                </div>
                                <div className="text-center bg-amber-50/60 border border-amber-200/80 rounded-xl px-2.5 py-1.5 sm:px-3 sm:py-2 min-w-[58px] sm:min-w-[64px]">
                                  <p className="text-base sm:text-lg font-black text-amber-900 leading-none tabular-nums">{stats.physicalStock}</p>
                                  <span className="block text-[9px] text-amber-700 font-extrabold uppercase tracking-wider mt-1">
                                    Físico
                                  </span>
                                </div>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 mt-4 pt-3.5 border-t border-slate-100">
                              <span className="inline-flex items-center gap-1 text-[11px] font-extrabold px-3 py-1 rounded-xl bg-slate-100 text-slate-700 border border-slate-200/80 tabular-nums">
                                <Layers className="w-3.5 h-3.5 text-slate-500" />
                                {p.lotes.length > 0
                                  ? `${p.lotes.length} ${p.lotes.length === 1 ? "lote" : "lotes"}`
                                  : "No hay lotes existentes del producto"}
                              </span>

                              <button
                                type="button"
                                onClick={(e) => handleToggleVerification(e, p.codigo)}
                                className={`inline-flex items-center gap-1 text-[11px] font-extrabold px-3 py-1 rounded-xl transition cursor-pointer ${
                                  p.verificado
                                    ? "bg-emerald-600 text-white shadow-2xs"
                                    : "bg-slate-50 text-slate-600 border border-dashed border-slate-300 hover:border-emerald-500 hover:text-emerald-700 hover:bg-emerald-50/40"
                                }`}
                              >
                                {p.verificado ? (
                                  <>
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    <span>Verificado</span>
                                  </>
                                ) : (
                                  <>
                                    <X className="w-3.5 h-3.5" />
                                    <span>Verificar</span>
                                  </>
                                )}
                              </button>

                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  triggerOpenChatForProductValidation(
                                    p,
                                    coords !== "No asignado" ? coords : undefined
                                  );
                                  playSound("open");
                                }}
                                className="inline-flex items-center gap-1 text-[11px] font-extrabold px-3 py-1 rounded-xl bg-teal-50 text-teal-800 border border-teal-300 hover:bg-teal-600 hover:text-white hover:border-teal-600 transition cursor-pointer shadow-2xs"
                                title="Solicitar verificación física y validación por Chat Interno"
                              >
                                <ShieldCheck className="w-3.5 h-3.5" />
                                <span>Validar</span>
                              </button>

                              {stats.hasExpired && (
                                <span className="inline-flex items-center gap-1 text-[11px] font-extrabold px-3 py-1 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 animate-pulse">
                                  <TriangleAlert className="w-3.5 h-3.5" />
                                  <span>Vencido</span>
                                </span>
                              )}

                              {stats.hasSoonToExpire && (
                                <span className="inline-flex items-center gap-1 text-[11px] font-extrabold px-3 py-1 rounded-xl bg-amber-50 text-amber-800 border border-amber-200">
                                  <Clock className="w-3.5 h-3.5 text-amber-600" />
                                  <span>Por vencer (≤30d)</span>
                                </span>
                              )}

                              {stats.hasNextToExpire && (
                                <span className="inline-flex items-center gap-1 text-[11px] font-extrabold px-3 py-1 rounded-xl bg-yellow-50 text-yellow-800 border border-yellow-300">
                                  <Clock className="w-3.5 h-3.5 text-yellow-600" />
                                  <span>Próx. a vencer (≤90d)</span>
                                </span>
                              )}

                              {stats.lowStock && (
                                <span className="inline-flex items-center gap-1 text-[11px] font-extrabold px-3 py-1 rounded-xl bg-orange-50 text-orange-700 border border-orange-200">
                                  <TrendingDown className="w-3.5 h-3.5" />
                                  <span>Stock Bajo</span>
                                </span>
                              )}

                              {stats.wideMismatch && (
                                <span className="inline-flex items-center gap-1 text-[11px] font-extrabold px-3 py-1 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200">
                                  <AlertCircle className="w-3.5 h-3.5" />
                                  <span>Diferencia</span>
                                </span>
                              )}

                              {stats.hasAdjusted && (
                                <span className="inline-flex items-center gap-1 text-[11px] font-extrabold px-3 py-1 rounded-xl bg-amber-50 text-amber-800 border border-amber-200">
                                  <CheckCircle2 className="w-3.5 h-3.5 text-amber-600" />
                                  <span>Ajustado</span>
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {getFilteredProducts().length > inventoryVisibleCount && (
                      <div className="mt-5 flex flex-col sm:flex-row items-center justify-between gap-3 bg-white border border-slate-200/90 rounded-2xl px-4 py-3.5 shadow-2xs">
                        <p className="text-xs font-bold text-slate-600">
                          Mostrando <span className="text-teal-700 font-extrabold">{inventoryVisibleCount}</span> de{" "}
                          <span className="text-slate-900 font-extrabold">{getFilteredProducts().length}</span> suministros
                        </p>
                        <div className="flex items-center gap-2 w-full sm:w-auto">
                          <button
                            type="button"
                            onClick={() => {
                              setInventoryVisibleCount((prev) => prev + 48);
                              playSound("click");
                            }}
                            className="flex-1 sm:flex-initial px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 active:scale-95 text-white text-xs font-extrabold transition cursor-pointer shadow-xs"
                          >
                            Cargar más (+48)
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setInventoryVisibleCount(getFilteredProducts().length);
                              playSound("click");
                            }}
                            className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 active:scale-95 text-slate-700 text-xs font-bold transition cursor-pointer"
                          >
                            Ver todos ({getFilteredProducts().length})
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </main>

          {/* Floating Register Button */}
          {activeTab === "inventory" &&
            !selectedBlock &&
            !showOrder &&
            enabledModules.includes("inventory") &&
            canUserEditModule(currentUser, "inventory") && (
            <button
              onClick={() => {
                setShowProductAdd(true);
                playSound("open");
              }}
              className="fixed bottom-5 right-4 sm:bottom-6 sm:right-6 z-30 bg-teal-700 hover:bg-teal-600 active:scale-95 transition text-white rounded-2xl shadow-xl shadow-teal-950/25 border border-white/15 px-4 py-3.5 sm:px-6 sm:py-4 flex items-center gap-2 font-extrabold uppercase text-[11px] sm:text-xs tracking-wider cursor-pointer bg-custom-buttons"
            >
              <Plus className="w-5 h-5 shrink-0" />
              <span>Registrar Entrada</span>
            </button>
          )}

          {/* Offline Connectivity Indicator */}
          <OfflineIndicator />

          {/* Global Toast Alert */}
          {toastMessage && (
            <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[60] w-[92vw] sm:w-auto max-w-md bg-slate-900 text-white text-xs sm:text-sm font-extrabold px-4 py-3.5 sm:px-5 rounded-2xl shadow-2xl border border-slate-700 flex items-center gap-2.5 anim-toast">
              <CheckCircle2 className="w-4.5 h-4.5 text-emerald-400 shrink-0" />
              <span className="leading-snug">{toastMessage}</span>
            </div>
          )}

          {/* Notificación Push Flotante en Tiempo Real (Estilo Facebook / WhatsApp) */}
          {facebookToastNotif && (
            <div className="fixed top-4 right-3 sm:right-5 z-[75] w-[94vw] sm:w-96 bg-white rounded-2xl shadow-2xl border border-slate-200/95 overflow-hidden anim-pop-in">
              <div className="bg-gradient-to-r from-blue-600 to-teal-600 px-3.5 py-2 flex items-center justify-between text-white">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-2 h-2 rounded-full bg-emerald-300 animate-ping shrink-0" />
                  <span className="text-[10px] font-black uppercase tracking-wider truncate">
                    Notificación Push • {facebookToastNotif.moduloOrigen || "Sistema"}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-[10px] font-bold text-blue-100">
                    {new Date(facebookToastNotif.timestamp || Date.now()).toLocaleTimeString("es-DO", {
                      hour: "2-digit",
                      minute: "2-digit",
                      hour12: true
                    })}
                  </span>
                  <button
                    type="button"
                    onClick={() => setFacebookToastNotif(null)}
                    className="p-0.5 rounded-lg hover:bg-white/20 text-white/90 transition cursor-pointer"
                    title="Cerrar notificación"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <div
                onClick={() => {
                  const target = facebookToastNotif;
                  setFacebookToastNotif(null);
                  handleNavigateFromNotification(target);
                }}
                className="p-3.5 hover:bg-slate-50 transition cursor-pointer flex items-start gap-3"
              >
                <div className="w-10 h-10 rounded-full bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-700 font-black text-xs shrink-0 shadow-2xs">
                  <Bell className="w-5 h-5 text-blue-600" />
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="text-xs sm:text-[13px] font-black text-slate-900 leading-snug">
                    {facebookToastNotif.titulo}
                  </p>
                  <p className="text-[11px] sm:text-xs font-medium text-slate-600 leading-relaxed line-clamp-3">
                    {facebookToastNotif.mensaje}
                  </p>
                  <div className="pt-1 flex items-center justify-between text-[10px] font-bold text-slate-400">
                    <span className="truncate">
                      Por: <strong className="text-slate-700">{facebookToastNotif.usuarioOrigenNombre || "Sistema"}</strong>
                    </span>
                    <span className="text-blue-600 font-extrabold shrink-0">
                      Ver detalle →
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Modal Detalles / Edición de Producto */}
          {selectedProductCode && (
            <div className="fixed inset-0 z-40 flex items-end sm:items-center justify-center p-0 sm:p-4">
              <div className="absolute inset-0 bg-slate-950/55 backdrop-blur-xs" onClick={() => setSelectedProductCode(null)}></div>
              <div className="relative w-full sm:max-w-2xl h-[92dvh] sm:h-[86dvh] bg-slate-50 rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden anim-slide-up sm:anim-pop-in">
                <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-200 bg-white shrink-0">
                  <button
                    onClick={() => setSelectedProductCode(null)}
                    className="p-2 -ml-1.5 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-xl active:scale-90 transition cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                  <span className="font-mono text-xs font-extrabold text-teal-800 bg-teal-50 px-3.5 py-1.5 rounded-xl border border-teal-200 uppercase tracking-wider truncate max-w-[45vw]">
                    Suministro: {selectedProductCode}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        const prodObj = products.find((pr) => pr.codigo === selectedProductCode);
                        if (prodObj) {
                          const coordStr = getProductCoordinates(prodObj.codigo);
                          setSelectedProductCode(null);
                          triggerOpenChatForProductValidation(
                            prodObj,
                            coordStr !== "No asignado" ? coordStr : undefined
                          );
                          playSound("open");
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-extrabold transition cursor-pointer shadow-2xs"
                      title="Solicitar verificación física y validación por Chat Interno"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>Validar</span>
                    </button>
                    {canUserEditModule(currentUser, "inventory") && (
                      <button
                        onClick={handleDeleteProduct}
                        className="p-2 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded-xl active:scale-90 transition cursor-pointer"
                        title="Eliminar suministro"
                      >
                        <Trash2 className="w-5 h-5" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 sm:py-6 space-y-5 sm:space-y-6">
                  <ProductPhotosEditor images={editImages} onChange={setEditImages} />

                  <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/90 space-y-4 shadow-2xs">
                    <div>
                      <label className="block text-xs font-extrabold text-slate-700 uppercase tracking-wider mb-1.5">
                        Nombre del Suministro
                      </label>
                      <input
                        type="text"
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        className="w-full text-sm rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 outline-none focus:ring-2 focus:ring-teal-500/30 font-bold text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-extrabold text-slate-700 uppercase tracking-wider mb-1.5">
                        Descripción o Presentación
                      </label>
                      <input
                        type="text"
                        value={editDesc}
                        onChange={(e) => setEditDesc(e.target.value)}
                        className="w-full text-sm rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 outline-none focus:ring-2 focus:ring-teal-500/30 font-medium text-slate-800"
                      />
                    </div>
                  </div>

                  {/* Lotes de este medicamento */}
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-extrabold text-slate-800 uppercase tracking-wider">
                        Lotes Registrados ({editLotes.length})
                      </h3>
                      {canUserEditModule(currentUser, "inventory") && (
                        <button
                          onClick={() => {
                            setShowLotAdd(true);
                            playSound("open");
                          }}
                          className="flex items-center gap-1.5 text-xs font-extrabold text-teal-800 bg-teal-50 hover:bg-teal-100 px-3.5 py-2 rounded-xl active:scale-95 transition border border-teal-200 cursor-pointer"
                        >
                          <Plus className="w-4 h-4" />
                          <span>Agregar Lote</span>
                        </button>
                      )}
                    </div>

                    <div className="space-y-4">
                      {editLotes.length === 0 ? (
                        <div className="rounded-2xl border border-dashed border-amber-300 bg-amber-50/70 px-4 py-6 text-center text-sm font-bold text-amber-900">
                          No hay lotes existentes del producto.
                        </div>
                      ) : editLotes.map((l) => {
                        const daysTo = getDaysToExpiration(l.fechaVencimiento);
                        const hasStock = Number(l.cantidad || 0) > 0;
                        const status = !hasStock ? "sinStock" : daysTo < 0 ? "vencido" : daysTo <= 30 ? "proximo" : (daysTo <= 90 ? "pronto" : "ok");

                        let cardBgClass = "bg-white border-slate-200/90";
                        if (status === "vencido") {
                          cardBgClass = "bg-rose-50/70 border-rose-200";
                        } else if (status === "proximo") {
                          cardBgClass = "bg-amber-50/70 border-amber-200";
                        } else if (status === "pronto") {
                          cardBgClass = "bg-yellow-50/50 border-yellow-200";
                        }

                        return (
                          <div
                            key={l.id}
                            className={`rounded-2xl border p-4 sm:p-5 space-y-4 shadow-2xs transition-all ${cardBgClass}`}
                          >
                            <div className="flex flex-col gap-2.5 sm:flex-row sm:justify-between sm:items-center pb-3 border-b border-slate-200/70">
                              <span className="font-mono text-xs font-extrabold text-slate-800 uppercase tracking-wider">
                                N.º Lote: {l.numeroLote}
                              </span>
                              <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
                                {status === "vencido" && (
                                  <span className="text-[11px] font-extrabold text-rose-700 bg-rose-100 px-2.5 py-1 rounded-lg border border-rose-200">
                                    Vencido ({Math.abs(daysTo)} días atrás)
                                  </span>
                                )}
                                {status === "proximo" && (
                                  <span className="text-[11px] font-extrabold text-amber-800 bg-amber-100 px-2.5 py-1 rounded-lg border border-amber-300 animate-pulse">
                                    Por vencer (en {daysTo} días)
                                  </span>
                                )}
                                {status === "pronto" && (
                                  <span className="text-[11px] font-extrabold text-yellow-800 bg-yellow-100 px-2.5 py-1 rounded-lg border border-yellow-300">
                                    Vence pronto (en {daysTo} días)
                                  </span>
                                )}
                                {status === "ok" && (
                                  <span className="text-[11px] font-extrabold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-lg border border-emerald-200">
                                    Vigente ({daysTo} días rest.)
                                  </span>
                                )}
                                {status === "sinStock" && (
                                  <span className="text-[11px] font-extrabold text-slate-600 bg-slate-100 px-2.5 py-1 rounded-lg border border-slate-200">
                                    Sin existencias
                                  </span>
                                )}
                                {l.articuloAjustado && (
                                  <span className="text-[11px] font-extrabold text-amber-800 bg-amber-100 px-2.5 py-0.5 rounded-lg border border-amber-200">
                                    Ajustado
                                  </span>
                                )}

                                <label className="flex items-center gap-1.5 text-xs font-bold text-slate-600 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={!!coincidenLotesMap[l.id]}
                                    onChange={(e) => handleToggleCoincide(l.id, e.target.checked)}
                                    className="w-4 h-4 rounded text-teal-600 focus:ring-teal-500"
                                  />
                                  <span>Coincide</span>
                                </label>

                                <label className="flex items-center gap-1.5 text-xs font-bold text-slate-600 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={!!l.articuloAjustado}
                                    disabled={adjustingLotIds.includes(l.id)}
                                    onChange={(e) => void handleToggleAdjusted(l.id, e.target.checked)}
                                    className="w-4 h-4 rounded text-amber-600 focus:ring-amber-500"
                                  />
                                  <span className="text-amber-800 font-extrabold">Ajustado</span>
                                  {adjustingLotIds.includes(l.id) && <span className="text-[10px] text-slate-500">Guardando…</span>}
                                </label>

                                <button
                                  onClick={() => handleDeleteLot(l.id)}
                                  className="p-1 text-slate-400 hover:text-rose-600 active:scale-95 transition cursor-pointer"
                                  title="Eliminar lote"
                                >
                                  <Trash2 className="w-4.5 h-4.5" />
                                </button>
                              </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
                              <div>
                                <label className="block text-[11px] font-extrabold text-slate-600 uppercase mb-1">
                                  Lote (Sistema)
                                </label>
                                <input
                                  type="text"
                                  value={l.numeroLote}
                                  onChange={(e) => handleEditLotField(l.id, "numeroLote", e.target.value)}
                                  className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono font-bold text-slate-900 bg-white"
                                />
                              </div>
                              <div>
                                <label className="text-[11px] font-extrabold text-amber-700 uppercase flex items-center gap-1 mb-1">
                                  <MapPin className="w-3.5 h-3.5" /> Lote F (Físico)
                                </label>
                                <input
                                  type="text"
                                  value={l.loteFisico || ""}
                                  disabled={!!coincidenLotesMap[l.id]}
                                  onChange={(e) => handleEditLotField(l.id, "loteFisico", e.target.value)}
                                  placeholder="Ej. Estante B"
                                  className="w-full rounded-xl border border-amber-300 bg-amber-50/50 disabled:bg-slate-100 disabled:border-slate-200 px-3 py-2 font-bold text-slate-900"
                                />
                              </div>

                              <div>
                                <label className="block text-[11px] font-extrabold text-slate-600 uppercase mb-1">
                                  Cantidad (Sistema)
                                </label>
                                <input
                                  type="number"
                                  value={l.cantidad}
                                  onChange={(e) => handleEditLotField(l.id, "cantidad", Number(e.target.value))}
                                  className="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold text-slate-900 bg-white tabular-nums"
                                />
                              </div>
                              <div>
                                <label className="text-[11px] font-extrabold text-amber-700 uppercase flex items-center gap-1 mb-1">
                                  <MapPin className="w-3.5 h-3.5" /> Cantidad F (Física)
                                </label>
                                <input
                                  type="number"
                                  value={l.cantidadF || 0}
                                  disabled={!!coincidenLotesMap[l.id]}
                                  onChange={(e) => handleEditLotField(l.id, "cantidadF", Number(e.target.value))}
                                  className="w-full rounded-xl border border-amber-300 bg-amber-50/50 disabled:bg-slate-100 disabled:border-slate-200 px-3 py-2 font-bold text-slate-900 tabular-nums"
                                />
                              </div>

                              <div>
                                <label className="block text-[11px] font-extrabold text-slate-600 uppercase mb-1">
                                  Vencimiento (Sistema)
                                </label>
                                <input
                                  type="date"
                                  value={l.fechaVencimiento}
                                  onChange={(e) => handleEditLotField(l.id, "fechaVencimiento", e.target.value)}
                                  className="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold text-slate-900 bg-white text-xs"
                                />
                              </div>
                              <div>
                                <label className="text-[11px] font-extrabold text-amber-700 uppercase flex items-center gap-1 mb-1">
                                  <MapPin className="w-3.5 h-3.5" /> Vencimiento F (Física)
                                </label>
                                <input
                                  type="date"
                                  value={l.fechaFisica || ""}
                                  disabled={!!coincidenLotesMap[l.id]}
                                  onChange={(e) => handleEditLotField(l.id, "fechaFisica", e.target.value)}
                                  className="w-full rounded-xl border border-amber-300 bg-amber-50/50 disabled:bg-slate-100 disabled:border-slate-200 px-3 py-2 font-bold text-slate-900 text-xs"
                                />
                              </div>

                              <div className="sm:col-span-2">
                                <label className="block text-[11px] font-extrabold text-slate-600 uppercase mb-1">
                                  Costo Adquisición Unitario (RD$)
                                </label>
                                <input
                                  type="number"
                                  value={l.precio}
                                  onChange={(e) => handleEditLotField(l.id, "precio", Number(e.target.value))}
                                  className="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold text-slate-900 bg-white tabular-nums"
                                />
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div className="px-6 py-4 border-t border-slate-200 bg-white shrink-0">
                  {canUserEditModule(currentUser, "inventory") ? (
                    <button
                      onClick={handleSaveDetails}
                      className="w-full bg-teal-700 hover:bg-teal-600 active:scale-95 transition text-white font-extrabold text-sm rounded-xl py-3.5 uppercase tracking-wider flex items-center justify-center gap-2 shadow-sm cursor-pointer"
                    >
                      Guardar Cambios
                    </button>
                  ) : (
                    <div className="w-full bg-amber-50 border border-amber-200 text-amber-800 font-bold text-xs rounded-xl py-3 px-4 text-center flex items-center justify-center gap-2">
                      <Eye className="w-4 h-4 text-amber-600 shrink-0" />
                      <span>Modo Solo Visualización: No puedes modificar este suministro</span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Modal Añadir Lote */}
          {showLotAdd && (
            <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
              <div className="absolute inset-0 bg-slate-950/55 backdrop-blur-xs" onClick={() => setShowLotAdd(false)}></div>
              <div className="relative w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden anim-slide-up sm:anim-pop-in max-h-[88vh]">
                <div className="px-6 py-4 flex items-center justify-between border-b border-slate-200 shrink-0 bg-slate-50">
                  <h2 className="font-extrabold text-slate-900 text-base">Agregar Nuevo Lote</h2>
                  <button
                    onClick={() => setShowLotAdd(false)}
                    className="p-1.5 text-slate-500 hover:text-slate-800 hover:bg-slate-200/60 rounded-xl transition cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
                <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
                  <div>
                    <label className="block text-xs font-extrabold text-slate-700 uppercase tracking-wider mb-1.5">
                      Lote (Sistema) *
                    </label>
                    <input
                      type="text"
                      placeholder="Ej. AB-202"
                      value={newLotNum}
                      onChange={(e) => setNewLotNum(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-mono font-bold outline-none focus:ring-2 focus:ring-teal-500/30 bg-white"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-extrabold text-slate-700 uppercase tracking-wider mb-1.5">
                        Cantidad (Sistema) *
                      </label>
                      <input
                        type="number"
                        min="1"
                        placeholder="0"
                        value={newLotQty}
                        onChange={(e) => setNewLotQty(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-bold outline-none focus:ring-2 focus:ring-teal-500/30 bg-white tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-extrabold text-amber-700 uppercase tracking-wider mb-1.5">
                        Cantidad F (Física)
                      </label>
                      <input
                        type="number"
                        min="0"
                        placeholder="Vacío = igualar"
                        value={newLotQtyF}
                        onChange={(e) => setNewLotQtyF(e.target.value)}
                        className="w-full rounded-xl border border-amber-300 bg-amber-50/50 px-3.5 py-2.5 text-sm font-bold outline-none focus:ring-2 focus:ring-amber-400 tabular-nums"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-extrabold text-slate-700 uppercase tracking-wider mb-1.5">
                        Vencimiento (Sistema) *
                      </label>
                      <input
                        type="date"
                        value={newLotExpDate}
                        onChange={(e) => setNewLotExpDate(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-xs font-bold outline-none focus:ring-2 focus:ring-teal-500/30 bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-extrabold text-amber-700 uppercase tracking-wider mb-1.5">
                        Vencimiento F (Física)
                      </label>
                      <input
                        type="date"
                        value={newLotPhysExpDate}
                        onChange={(e) => setNewLotPhysExpDate(e.target.value)}
                        className="w-full rounded-xl border border-amber-300 bg-amber-50/50 px-3.5 py-2.5 text-xs font-bold outline-none focus:ring-2 focus:ring-amber-400"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-extrabold text-amber-700 uppercase tracking-wider mb-1.5">
                      Lote F (Físico) / Ubicación
                    </label>
                    <input
                      type="text"
                      placeholder="Ej. Estante B"
                      value={newLotLocation}
                      onChange={(e) => setNewLotLocation(e.target.value)}
                      className="w-full rounded-xl border border-amber-300 bg-amber-50/50 px-3.5 py-2.5 text-sm font-bold outline-none focus:ring-2 focus:ring-amber-400"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-extrabold text-slate-700 uppercase tracking-wider mb-1.5">
                      Costo Adquisición (RD$) *
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="0.00"
                      value={newLotPrice}
                      onChange={(e) => setNewLotPrice(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-bold outline-none focus:ring-2 focus:ring-teal-500/30 bg-white tabular-nums"
                    />
                  </div>
                </div>

                <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 shrink-0">
                  <button
                    onClick={handleAddLot}
                    className="w-full bg-teal-700 hover:bg-teal-600 text-white font-extrabold text-xs py-3.5 rounded-xl uppercase tracking-wider transition shadow-sm cursor-pointer"
                  >
                    Añadir Lote
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Modal Registro de Entrada de Productos (Diseño Exacto Imagen 3) */}
          {showProductAdd && (
            <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
              <div className="absolute inset-0 bg-slate-950/55 backdrop-blur-xs" onClick={() => setShowProductAdd(false)}></div>
              <div className="relative w-full sm:max-w-3xl bg-slate-50 rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden anim-slide-up sm:anim-pop-in max-h-[92dvh] border border-slate-200">
                {/* Cabecera del Modal (Imagen 3) */}
                <div className="px-4 sm:px-6 py-3.5 sm:py-4 flex items-center justify-between border-b border-slate-200 bg-white shrink-0">
                  <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0">
                    <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-2xl bg-teal-50 border border-teal-200 flex items-center justify-center text-teal-700 shrink-0">
                      <FileText className="w-4 h-4 sm:w-5 sm:h-5" />
                    </div>
                    <div className="min-w-0">
                      <h2 className="font-extrabold text-slate-900 text-xs sm:text-base uppercase tracking-wide leading-tight truncate">
                        REGISTRO DE ENTRADA DE PRODUCTOS
                      </h2>
                      <p className="text-[11px] sm:text-xs text-slate-500 font-semibold mt-0.5 line-clamp-1">
                        Agrega los productos a la lista temporal de la factura y confirma la entrada en un solo paso
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={() => setShowProductAdd(false)}
                    className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl transition cursor-pointer shrink-0"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {/* Cuerpo con Scroll */}
                <div className="flex-1 overflow-y-auto px-3.5 sm:px-6 py-4 sm:py-5 space-y-4 sm:space-y-5 bg-slate-50">
                  {/* SECCIÓN 1: INFORMACIÓN DE LA FACTURA / COMPROBANTE */}
                  <div className="bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5 shadow-2xs space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 border-b border-slate-100 pb-3">
                      <h3 className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-teal-800">
                        <FileText className="w-4 h-4 text-teal-600" />
                        <span>1. INFORMACIÓN DE LA FACTURA / COMPROBANTE</span>
                      </h3>
                      <span className="text-[11px] font-semibold text-slate-500">
                        Los productos registrados quedarán agrupados bajo esta factura
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div>
                        <label className="block text-[11px] font-extrabold text-slate-700 uppercase tracking-wider mb-1.5">
                          N.º DE FACTURA *
                        </label>
                        <input
                          type="text"
                          placeholder="EJ. F100094"
                          value={invoiceNum}
                          onChange={(e) => setInvoiceNum(e.target.value)}
                          className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-xs font-mono font-bold uppercase text-slate-900 bg-white outline-none focus:ring-2 focus:ring-teal-500/30 transition"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-extrabold text-slate-700 uppercase tracking-wider mb-1.5">
                          FECHA DE ENTRADA *
                        </label>
                        <input
                          type="date"
                          value={invoiceDate}
                          onChange={(e) => setInvoiceDate(e.target.value)}
                          className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-xs font-bold text-slate-900 bg-white outline-none focus:ring-2 focus:ring-teal-500/30 transition"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-extrabold text-slate-700 uppercase tracking-wider mb-1.5">
                          PROVEEDOR / OBSERVACIÓN (OPCIONAL)
                        </label>
                        <input
                          type="text"
                          placeholder="Ej. Laboratorio Central / Compra"
                          value={invoiceSupplier}
                          onChange={(e) => setInvoiceSupplier(e.target.value)}
                          className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-xs font-semibold text-slate-900 bg-white outline-none focus:ring-2 focus:ring-teal-500/30 transition"
                        />
                      </div>
                    </div>

                    {/* Integración Fiscal DGII (Formato 606 Opcional en Entradas de Inventario) */}
                    <div className="pt-2 border-t border-slate-100">
                      <div className="flex items-center justify-between gap-2">
                        <label className="inline-flex items-center gap-2 text-xs font-extrabold text-teal-900 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={invoiceIncluirEn606}
                            onChange={(e) => setInvoiceIncluirEn606(e.target.checked)}
                            className="w-4 h-4 rounded text-teal-600 focus:ring-teal-500 cursor-pointer"
                          />
                          <span>Registrar Comprobante Fiscal de Compra en Formato 606 (DGII)</span>
                        </label>
                        <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-teal-50 text-teal-800 border border-teal-200">
                          Norma 07-2018
                        </span>
                      </div>

                      {invoiceIncluirEn606 && (
                        <div className="mt-3 grid grid-cols-1 sm:grid-cols-4 gap-3 bg-teal-50/50 border border-teal-200/80 rounded-xl p-3.5">
                          <div>
                            <label className="block text-[10px] font-extrabold text-slate-700 uppercase tracking-wider mb-1">
                              RNC / Cédula Suplidor *
                            </label>
                            <input
                              type="text"
                              value={invoiceRncSuplidor}
                              onChange={(e) => setInvoiceRncSuplidor(e.target.value.replace(/[^0-9]/g, "").slice(0, 11))}
                              placeholder="9 u 11 dígitos"
                              className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs font-mono font-bold text-slate-900 bg-white outline-none"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-extrabold text-slate-700 uppercase tracking-wider mb-1">
                              NCF / e-CF del Suplidor *
                            </label>
                            <input
                              type="text"
                              value={invoiceNcfCompra}
                              onChange={(e) => setInvoiceNcfCompra(e.target.value.toUpperCase().slice(0, 13))}
                              placeholder="B0100000001 / E310000000001"
                              className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs font-mono font-bold uppercase text-slate-900 bg-white outline-none"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-extrabold text-slate-700 uppercase tracking-wider mb-1">
                              ITBIS Facturado (RD$)
                            </label>
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={invoiceItbisFacturado}
                              onChange={(e) => setInvoiceItbisFacturado(e.target.value)}
                              placeholder="0.00"
                              className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs font-mono font-bold text-slate-900 bg-white outline-none"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-extrabold text-slate-700 uppercase tracking-wider mb-1">
                              Tipo Gasto / Pago 606
                            </label>
                            <div className="grid grid-cols-2 gap-1.5">
                              <select
                                value={invoiceTipoBienes606}
                                onChange={(e) => setInvoiceTipoBienes606(e.target.value)}
                                className="rounded-lg border border-slate-300 px-2 py-2 text-[11px] font-bold text-slate-800 bg-white outline-none"
                                title="Tipo de Bienes y Servicios 606"
                              >
                                {TIPOS_BIENES_SERVICIOS_606.map((t) => (
                                  <option key={t.codigo} value={t.codigo}>
                                    {t.codigo} - {t.nombre}
                                  </option>
                                ))}
                              </select>
                              <select
                                value={invoiceFormaPago606}
                                onChange={(e) => setInvoiceFormaPago606(e.target.value as FormaPagoDGII)}
                                className="rounded-lg border border-slate-300 px-2 py-2 text-[11px] font-bold text-slate-800 bg-white outline-none"
                                title="Forma de Pago DGII"
                              >
                                {FORMAS_PAGO_DGII.map((f) => (
                                  <option key={f.codigo} value={f.codigo}>
                                    {f.codigo} - {f.nombre}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* SECCIÓN 2: CARGAR PRODUCTO A LA ENTRADA */}
                  <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-2xs space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 border-b border-slate-100 pb-3">
                      <h3 className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-slate-800">
                        <Package className="w-4 h-4 text-teal-600" />
                        <span>2. CARGAR PRODUCTO A LA ENTRADA</span>
                      </h3>
                      <span className="text-[11px] font-semibold text-slate-500">
                        Completa los datos y presiona "+ Añadir a la Lista"
                      </span>
                    </div>

                    {/* Fila 1: Código + Nombre del Medicamento */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div className="sm:col-span-1">
                        <label className="block text-[11px] font-extrabold text-slate-700 uppercase tracking-wider mb-1.5">
                          CÓDIGO (OPCIONAL)
                        </label>
                        <input
                          type="text"
                          placeholder="AUTO O EJ. A100"
                          value={newProdCode}
                          onChange={(e) => {
                            const code = e.target.value;
                            const matchingProduct = products.find((product) =>
                              product.codigo === code.trim().toUpperCase() &&
                              matchesCatalog(product.catalogId, activeCatalogId, catalogos)
                            );
                            setNewProdCode(code);
                            setNewProdPhotos(matchingProduct ? getProductImages(matchingProduct) : []);
                            setNewProdPhotoProductCode(matchingProduct?.codigo || null);
                          }}
                          className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-xs outline-none focus:ring-2 focus:ring-teal-500/30 bg-white font-mono font-bold uppercase text-slate-900"
                        />
                      </div>

                      <div ref={nameSuggestionsRef} className="sm:col-span-2 relative">
                        <label className="block text-[11px] font-extrabold text-slate-700 uppercase tracking-wider mb-1.5">
                          NOMBRE DEL MEDICAMENTO / INSUMO *
                        </label>
                        <input
                          type="text"
                          placeholder="Ej. Amoxicilina 500mg cápsulas"
                          value={newProdName}
                          onChange={(e) => {
                            setNewProdName(e.target.value);
                            setShowNameSuggestions(true);
                          }}
                          onFocus={() => setShowNameSuggestions(true)}
                          className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-xs font-semibold outline-none focus:ring-2 focus:ring-teal-500/30 bg-white text-slate-900"
                        />
                        {showNameSuggestions && newProdName.trim().length > 0 && (() => {
                          const filteredSuggestions = products.filter(
                            (p) =>
                              (p.catalogId || "default-cat") === activeCatalogId &&
                              p.nombre.toLowerCase().includes(newProdName.toLowerCase())
                          );
                          if (filteredSuggestions.length === 0) return null;

                          return (
                            <div className="absolute left-0 right-0 mt-1.5 bg-white border border-slate-200 rounded-xl shadow-xl z-50 max-h-52 overflow-y-auto">
                              {filteredSuggestions.map((prod) => (
                                <button
                                  key={prod.codigo}
                                  type="button"
                                  onClick={() => {
                                    setNewProdName(prod.nombre);
                                    setNewProdDesc(prod.descripcion || "");
                                    setNewProdCode(prod.codigo);
                                    setNewProdPhotos(getProductImages(prod));
                                    setNewProdPhotoProductCode(prod.codigo);
                                    setShowNameSuggestions(false);
                                    playSound("click");
                                  }}
                                  className="w-full text-left px-4 py-2.5 text-xs hover:bg-teal-50 hover:text-teal-800 transition font-bold border-b border-slate-100 last:border-0 flex justify-between items-center cursor-pointer"
                                >
                                  <span>{prod.nombre}</span>
                                  <span className="text-[11px] text-teal-700 font-mono bg-teal-50 px-2 py-0.5 rounded">{prod.codigo}</span>
                                </button>
                              ))}
                            </div>
                          );
                        })()}
                      </div>
                    </div>

                    {/* Fila 2: Descripción o Presentación */}
                    <div>
                      <label className="block text-[11px] font-extrabold text-slate-700 uppercase tracking-wider mb-1.5">
                        DESCRIPCIÓN O PRESENTACIÓN
                      </label>
                      <input
                        type="text"
                        placeholder="Ej. Caja por 100 cápsulas / Frasco 60ml"
                        value={newProdDesc}
                        onChange={(e) => setNewProdDesc(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-xs font-semibold outline-none focus:ring-2 focus:ring-teal-500/30 bg-white text-slate-900"
                      />
                    </div>

                    {/* Fila 3: Lote (Sistema) + Lote F / Ubicación Física */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-[11px] font-extrabold text-slate-700 uppercase tracking-wider mb-1.5">
                          LOTE (SISTEMA) *
                        </label>
                        <input
                          type="text"
                          placeholder="EJ. LOT-8942"
                          value={newProdLotNum}
                          onChange={(e) => setNewProdLotNum(e.target.value)}
                          className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-xs font-mono font-bold uppercase outline-none focus:ring-2 focus:ring-teal-500/30 bg-white text-slate-900"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-extrabold text-amber-700 uppercase tracking-wider mb-1.5">
                          LOTE F / UBICACIÓN FÍSICA
                        </label>
                        <input
                          type="text"
                          placeholder="EJ. ESTANTE A-2"
                          value={newProdLotLocation}
                          onChange={(e) => setNewProdLotLocation(e.target.value)}
                          className="w-full rounded-xl border border-amber-300 bg-amber-50/40 px-3.5 py-2.5 text-xs font-bold uppercase outline-none focus:ring-2 focus:ring-amber-400 text-slate-900"
                        />
                      </div>
                    </div>

                    {/* Fila 4: Cantidad (Sistema) + Cantidad F (Física) + Costo Adquisición Unit. (RD$) */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div>
                        <label className="block text-[11px] font-extrabold text-slate-700 uppercase tracking-wider mb-1.5">
                          CANTIDAD (SISTEMA) *
                        </label>
                        <input
                          type="number"
                          min="1"
                          placeholder="Ej. 10"
                          value={newProdLotQty}
                          onChange={(e) => setNewProdLotQty(e.target.value)}
                          className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-xs font-bold outline-none focus:ring-2 focus:ring-teal-500/30 bg-white text-slate-900 tabular-nums"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-extrabold text-amber-700 uppercase tracking-wider mb-1.5">
                          CANTIDAD F (FÍSICA)
                        </label>
                        <input
                          type="number"
                          min="0"
                          placeholder="Dejar vacío para igualar"
                          value={newProdLotQtyF}
                          onChange={(e) => setNewProdLotQtyF(e.target.value)}
                          className="w-full rounded-xl border border-amber-300 bg-amber-50/40 px-3.5 py-2.5 text-xs font-bold outline-none focus:ring-2 focus:ring-amber-400 text-slate-900 tabular-nums"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-extrabold text-slate-700 uppercase tracking-wider mb-1.5">
                          COSTO ADQUISICIÓN UNIT. (RD$) *
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          placeholder="0.00"
                          value={newProdLotPrice}
                          onChange={(e) => setNewProdLotPrice(e.target.value)}
                          className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-xs font-bold outline-none focus:ring-2 focus:ring-teal-500/30 bg-white text-slate-900 tabular-nums"
                        />
                      </div>
                    </div>

                    {/* Fila 5: Fecha Vencimiento (Sistema) + Fecha Vencimiento F (Física) */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-[11px] font-extrabold text-slate-700 uppercase tracking-wider mb-1.5">
                          FECHA VENCIMIENTO (SISTEMA) *
                        </label>
                        <input
                          type="date"
                          value={newProdLotExpDate}
                          onChange={(e) => setNewProdLotExpDate(e.target.value)}
                          className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-xs font-bold outline-none focus:ring-2 focus:ring-teal-500/30 bg-white text-slate-900"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-extrabold text-amber-700 uppercase tracking-wider mb-1.5">
                          FECHA VENCIMIENTO F (FÍSICA)
                        </label>
                        <input
                          type="date"
                          value={newProdLotPhysExpDate}
                          onChange={(e) => setNewProdLotPhysExpDate(e.target.value)}
                          className="w-full rounded-xl border border-amber-300 bg-amber-50/40 px-3.5 py-2.5 text-xs font-bold outline-none focus:ring-2 focus:ring-amber-400 text-slate-900"
                        />
                      </div>
                    </div>

                    {/* Fila 6: Fotografías del Producto (Opcional) */}
                    <div className="pt-1">
                      <ProductPhotosEditor images={newProdPhotos} onChange={setNewProdPhotos} />
                    </div>
                    <div className="pt-2 flex flex-col sm:flex-row items-center justify-end gap-2.5">
                      <button
                        type="button"
                        onClick={handleClearProductRegistrationForm}
                        className="w-full sm:w-auto px-4 py-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 active:scale-95 text-slate-700 font-extrabold text-xs uppercase tracking-wider transition flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <RefreshCw className="w-4 h-4 text-slate-500" />
                        <span>Limpiar formulario</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleAddPendingEntryItem}
                        className="w-full sm:w-auto px-5 py-3 bg-teal-900 hover:bg-teal-800 active:scale-95 text-white font-extrabold text-xs uppercase tracking-wider rounded-xl transition flex items-center justify-center gap-2 shadow-sm cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                        <span>+ AÑADIR A LA LISTA DE ENTRADA</span>
                      </button>
                    </div>
                  </div>

                  {/* SECCIÓN 3: PRODUCTOS PENDIENTES DE ENTRADA */}
                  <div className="space-y-3">
                    <h3 className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-slate-800 px-1">
                      <Layers className="w-4 h-4 text-teal-600" />
                      <span>3. PRODUCTOS PENDIENTES DE ENTRADA ({pendingEntryItems.length})</span>
                    </h3>

                    {pendingEntryItems.length === 0 ? (
                      <div className="bg-white rounded-2xl border-2 border-dashed border-slate-300 p-8 text-center space-y-2">
                        <Package className="w-9 h-9 text-slate-400 mx-auto stroke-[1.5]" />
                        <p className="text-xs font-extrabold text-slate-700">
                          Aún no has agregado productos a esta entrada
                        </p>
                        <p className="text-[11px] text-slate-500 max-w-md mx-auto leading-relaxed">
                          Completa los campos del formulario superior y haz clic en "+ Añadir a la Lista de Entrada". Los productos se mantendrán en esta tabla antes de aplicarse a la base de datos.
                        </p>
                      </div>
                    ) : (
                      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-2xs">
                        <div className="overflow-x-auto">
                          <table className="min-w-[640px] w-full text-left border-collapse text-xs">
                            <thead>
                              <tr className="bg-slate-100 border-b border-slate-200 text-[10px] font-extrabold uppercase text-slate-600 tracking-wider">
                                <th className="px-4 py-3">Código</th>
                                <th className="px-4 py-3">Medicamento / Insumo</th>
                                <th className="px-4 py-3">Lote / Ubic.</th>
                                <th className="px-4 py-3 text-right">Cant. (Sis/Fís)</th>
                                <th className="px-4 py-3">Vence</th>
                                <th className="px-4 py-3 text-right">Costo Unit.</th>
                                <th className="px-4 py-3 text-right">Subtotal</th>
                                <th className="px-3 py-3 text-center"></th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {pendingEntryItems.map((it) => {
                                const sub = it.cantidad * it.precio;
                                return (
                                  <tr key={it.tempId} className="hover:bg-slate-50/80">
                                    <td className="px-4 py-3 font-mono font-extrabold text-teal-800">{it.codigo}</td>
                                    <td className="px-4 py-3">
                                      <p className="font-bold text-slate-900">{it.nombre}</p>
                                      {it.descripcion && <p className="text-[10px] text-slate-500">{it.descripcion}</p>}
                                    </td>
                                    <td className="px-4 py-3 font-mono font-bold text-slate-800">
                                      {it.numeroLote}
                                      <span className="block text-[10px] text-amber-700 font-sans">
                                        {it.loteFisico}
                                      </span>
                                    </td>
                                    <td className="px-4 py-3 text-right font-bold text-slate-900 tabular-nums">
                                      {it.cantidad}{" "}
                                      <span className="text-[10px] text-amber-700">({it.cantidadF})</span>
                                    </td>
                                    <td className="px-4 py-3 text-slate-700 font-semibold tabular-nums">{it.fechaVencimiento}</td>
                                    <td className="px-4 py-3 text-right font-semibold text-slate-700 tabular-nums">
                                      RD$ {it.precio.toFixed(2)}
                                    </td>
                                    <td className="px-4 py-3 text-right font-extrabold text-teal-800 tabular-nums">
                                      RD$ {sub.toFixed(2)}
                                    </td>
                                    <td className="px-3 py-3 text-center">
                                      <button
                                        type="button"
                                        onClick={() => handleRemovePendingEntryItem(it.tempId)}
                                        className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg transition cursor-pointer"
                                        title="Quitar de la lista"
                                      >
                                        <Trash2 className="w-4 h-4" />
                                      </button>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Pie del Modal (Imagen 3: Cerrar + Limpiar formulario + CONFIRMAR ENTRADA (X PRODUCTOS)) */}
                <div className="px-6 py-4 border-t border-slate-200 bg-white flex flex-col sm:flex-row items-center justify-between gap-3 shrink-0">
                  <div className="flex flex-col sm:flex-row items-center gap-2.5 w-full sm:w-auto">
                    <button
                      type="button"
                      onClick={() => setShowProductAdd(false)}
                      className="w-full sm:w-auto px-6 py-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-extrabold text-xs transition cursor-pointer"
                    >
                      Cerrar
                    </button>
                    <button
                      type="button"
                      onClick={handleClearProductRegistrationForm}
                      className="w-full sm:w-auto px-5 py-3 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 font-extrabold text-xs transition flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5 text-amber-700" />
                      <span>Limpiar formulario</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={pendingEntryItems.length === 0 || confirmingEntry}
                    onClick={handleAddProductSubmit}
                    className={`w-full sm:w-auto px-7 py-3.5 rounded-xl font-extrabold text-xs uppercase tracking-wider transition flex items-center justify-center gap-2 ${
                      pendingEntryItems.length === 0 || confirmingEntry
                        ? "bg-slate-200 text-slate-500 cursor-not-allowed"
                        : "bg-teal-700 hover:bg-teal-800 text-white shadow-sm active:scale-95 cursor-pointer"
                    }`}
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>
                      {confirmingEntry
                        ? "CONFIRMANDO ENTRADA..."
                        : `CONFIRMAR ENTRADA (${pendingEntryItems.length} PRODUCTOS)`}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          )}
          
          <ImageLightbox
            imageUrl={zoomProductImage?.url || null}
            alt={zoomProductImage?.alt || "Fotografía del producto"}
            onClose={() => setZoomProductImage(null)}
          />

          {/* Global Lateral Chat drawer */}
          {!showProductAdd && (
            <ChatLateral
              currentUser={currentUser}
              departamentos={departamentos}
              products={products}
              showToast={showToast}
            />
          )}
          </div>
        </div>
      )}
    </>
  );
}
