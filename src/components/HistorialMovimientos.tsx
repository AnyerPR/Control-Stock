import { useState, useEffect, useMemo } from "react";
import { query, orderBy, limit, getDocs, onSnapshot } from "firebase/firestore";
import { tenantCollection, getActiveFarmaciaId } from "../firebase";
import {
  Movimiento,
  Usuario,
  Catalogo,
  RegistroConsumo,
  HistorialOperacionValidacion,
  isCatalogAllowedForUser,
  matchesCatalog
} from "../types";
import { loadLocalConsumos } from "../utils/consumosUtils";
import { playSound } from "../utils/audio";
import { exportInvoiceToPDF, exportInvoiceToWord } from "../utils/exportUtils";
import {
  Calendar,
  Search,
  History,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  User,
  FileText,
  List,
  ChevronDown,
  ChevronUp,
  FileDown,
  Building2,
  Package,
  SlidersHorizontal,
  Eye,
  X,
  CheckCircle2,
  AlertTriangle,
  ArrowUpRight,
  ArrowDownRight,
  Layers,
  Clock,
  Tag
} from "lucide-react";
import MarqueeText from "./MarqueeText";

interface HistorialMovimientosProps {
  activeCatalogId: string;
  currentUser: Usuario | null;
  catalogos?: Catalogo[];
  initialSelectedMovementId?: string | null;
  initialFilterType?: string | null;
  onClearInitialSelection?: () => void;
}

interface FacturaGroup {
  numeroFactura: string;
  fechaEntrada: string;
  proveedor: string;
  usuario: string;
  timestamp: number;
  items: Movimiento[];
  totalUnidades: number;
  totalMonto: number;
}

const cachedMovementsByTenant = new Map<string, Movimiento[]>();

function loadOfflineMovimientosList(): Movimiento[] {
  try {
    const raw = localStorage.getItem("offline_movimientos");
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function loadLocalHistorialValidacionList(tenant: string): HistorialOperacionValidacion[] {
  try {
    const raw = localStorage.getItem(`local_historial_validacion_${tenant}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * Convierte registros reales de consumo o auditoría de validación en objetos Movimiento
 * únicamente cuando aún no tienen su documento espejo en la colección `movimientos`,
 * garantizando que todas las operaciones reales del sistema aparezcan en el historial sin duplicados.
 */
function buildUnifiedRealMovements(
  firestoreMovs: Movimiento[],
  localMovs: Movimiento[],
  consumosList: RegistroConsumo[],
  validacionLogs: HistorialOperacionValidacion[]
): Movimiento[] {
  const byId = new Map<string, Movimiento>();
  const signatureSet = new Set<string>();

  const registerMov = (mov: Movimiento) => {
    if (!mov || !mov.id) return;
    const cleanMov: Movimiento = {
      ...mov,
      timestamp:
        typeof mov.timestamp === "number" && !isNaN(mov.timestamp)
          ? mov.timestamp
          : mov.fecha
          ? new Date(mov.fecha).getTime() || Date.now()
          : Date.now()
    };
    byId.set(cleanMov.id, cleanMov);
    const sig = `${cleanMov.tipoMovimiento}::${cleanMov.productoCodigo}::${cleanMov.lote}::${cleanMov.cantidad}::${Math.floor(
      (cleanMov.timestamp || 0) / 10000
    )}`;
    signatureSet.add(sig);
  };

  // Primero local, luego Firestore para que Firestore tenga prioridad en caso de mismo ID
  localMovs.forEach(registerMov);
  firestoreMovs.forEach(registerMov);

  // Integrar consumos reales que no tengan ya su movimiento espejo
  for (const con of consumosList) {
    if (!con || !Array.isArray(con.items)) continue;
    const ts =
      typeof con.timestamp === "number" && !isNaN(con.timestamp)
        ? con.timestamp
        : con.fecha
        ? new Date(`${con.fecha}T${con.hora || "00:00"}:00`).getTime() || Date.now()
        : Date.now();

    con.items.forEach((item, idx) => {
      const mirrorId = `mov-con-${ts}-${idx}-${item.productoCodigo.replace(/\//g, "_")}`;
      const sig = `Salida::${item.productoCodigo}::${item.numeroLote}::${item.cantidadEntregada}::${Math.floor(
        ts / 10000
      )}`;
      if (byId.has(mirrorId) || signatureSet.has(sig)) return;

      const syntheticFromConsumo: Movimiento = {
        id: mirrorId,
        productoCodigo: item.productoCodigo,
        productoNombre: item.productoNombre,
        descripcion: `${con.numeroOperacion} • ${con.categoriaConsumo}: ${con.tipoConsumoNombre} • Destino: ${
          con.departamentoNombre
        } (Resp: ${con.responsableNombre}${
          con.responsableCargo ? ` - ${con.responsableCargo}` : ""
        })`,
        lote: item.numeroLote || "—",
        cantidad: Number(item.cantidadEntregada || 0),
        cantidadF: Number(item.cantidadEntregada || 0),
        fechaVencimiento: item.fechaVencimiento,
        precio: Number(item.precioUnitario || 0),
        tipoMovimiento: "Salida",
        usuario: con.usuarioRegistro || "Sistema",
        fecha: new Date(ts).toISOString(),
        timestamp: ts,
        catalogId: item.catalogId || con.catalogId || "default-cat",
        numeroFactura: con.numeroOperacion
      };
      registerMov(syntheticFromConsumo);
    });
  }

  // Integrar ajustes autorizados de validación que no tengan ya su movimiento espejo
  for (const val of validacionLogs) {
    if (!val || val.tipoOperacion !== "AJUSTE_AUTORIZADO" || !val.productoCodigo) continue;
    const ts = val.timestamp || Date.now();
    const mirrorId = `mov-val-${val.id}`;
    if (byId.has(mirrorId)) continue;

    // Verificar si ya hay un ajuste del mismo producto en la misma ventana de 15 segundos
    const hasRecentAjuste = Array.from(byId.values()).some(
      (m) =>
        m.tipoMovimiento === "Ajuste" &&
        m.productoCodigo === val.productoCodigo &&
        Math.abs((m.timestamp || 0) - ts) < 15000
    );
    if (hasRecentAjuste) continue;

    registerMov({
      id: mirrorId,
      productoCodigo: val.productoCodigo,
      productoNombre: val.productoNombre || val.productoCodigo,
      descripcion: val.descripcion,
      lote: val.referenciaCodigo || "AJUSTE",
      cantidad: 0,
      precio: 0,
      tipoMovimiento: "Ajuste",
      usuario: `${val.usuarioNombre} (${val.usuarioRol})`,
      fecha: new Date(ts).toISOString(),
      timestamp: ts,
      catalogId: "default-cat",
      numeroFactura: val.referenciaCodigo
    });
  }

  return Array.from(byId.values()).sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
}

export default function HistorialMovimientos({
  activeCatalogId,
  currentUser,
  catalogos = [],
  initialSelectedMovementId,
  initialFilterType,
  onClearInitialSelection
}: HistorialMovimientosProps) {
  const tenantKey = currentUser?.farmaciaId || getActiveFarmaciaId();
  const [allMovements, setAllMovements] = useState<Movimiento[]>(
    () => cachedMovementsByTenant.get(tenantKey) || []
  );
  const [loading, setLoading] = useState<boolean>(() => !cachedMovementsByTenant.has(tenantKey));
  // Mostrar por defecto "detalle" para que el usuario vea de inmediato todos los movimientos, ajustes, salidas y entradas
  const [viewMode, setViewMode] = useState<"detalle" | "facturas">("detalle");
  const [filterType, setFilterType] = useState<string>(initialFilterType || "todos");
  const [catalogScope, setCatalogScope] = useState<"todos" | "activo">("todos");
  const [searchTerm, setSearchTerm] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [expandedInvoices, setExpandedInvoices] = useState<Record<string, boolean>>({});
  const [selectedMovementDetail, setSelectedMovementDetail] = useState<Movimiento | null>(null);
  const pageSize = 15;

  const isLocalFileMode = typeof window !== "undefined" && window.location.protocol === "file:";

  const syncMergedMovements = (remoteMovs: Movimiento[]) => {
    const localMovs = loadOfflineMovimientosList();
    const consumosList = loadLocalConsumos(tenantKey);
    const validacionLogs = loadLocalHistorialValidacionList(tenantKey);
    const unified = buildUnifiedRealMovements(remoteMovs, localMovs, consumosList, validacionLogs);
    cachedMovementsByTenant.set(tenantKey, unified);
    setAllMovements(unified);
    setLoading(false);
  };

  const fetchMovements = async (forceSpinner = false) => {
    if (forceSpinner || !cachedMovementsByTenant.has(tenantKey)) {
      setLoading(true);
    }
    if (isLocalFileMode) {
      syncMergedMovements([]);
      return;
    }

    try {
      const colRef = tenantCollection("movimientos", tenantKey);
      let list: Movimiento[] = [];
      try {
        const q = query(colRef, orderBy("timestamp", "desc"), limit(600));
        const snapshot = await getDocs(q);
        snapshot.forEach((docSnap) => {
          list.push({ id: docSnap.id, ...docSnap.data() } as Movimiento);
        });
      } catch {
        // Fallback sin orderBy por si algún documento antiguo carece del campo timestamp indexado
        const snapshot = await getDocs(colRef);
        snapshot.forEach((docSnap) => {
          list.push({ id: docSnap.id, ...docSnap.data() } as Movimiento);
        });
      }
      syncMergedMovements(list);
    } catch (err) {
      console.error("Error fetching movements:", err);
      syncMergedMovements([]);
    } finally {
      setLoading(false);
    }
  };

  // Suscripción en tiempo real a Firestore + eventos locales para actualización instantánea sin recargar
  useEffect(() => {
    fetchMovements(false);

    const handleLocalUpdate = () => {
      const currentRemote = cachedMovementsByTenant.get(tenantKey) || [];
      syncMergedMovements(currentRemote);
    };

    window.addEventListener("offline_movimientos_update", handleLocalUpdate);
    window.addEventListener("consumos_data_updated", handleLocalUpdate);
    window.addEventListener("validacion_data_updated", handleLocalUpdate);

    let unsubFirestore: (() => void) | undefined;
    if (!isLocalFileMode) {
      try {
        const colRef = tenantCollection("movimientos", tenantKey);
        const q = query(colRef, orderBy("timestamp", "desc"), limit(500));
        unsubFirestore = onSnapshot(
          q,
          (snapshot) => {
            const remoteList: Movimiento[] = [];
            snapshot.forEach((docSnap) => {
              remoteList.push({ id: docSnap.id, ...docSnap.data() } as Movimiento);
            });
            syncMergedMovements(remoteList);
          },
          () => {
            // Si falla la suscripción con orderBy, hacer fetch normal
            fetchMovements(false);
          }
        );
      } catch {}
    }

    return () => {
      window.removeEventListener("offline_movimientos_update", handleLocalUpdate);
      window.removeEventListener("consumos_data_updated", handleLocalUpdate);
      window.removeEventListener("validacion_data_updated", handleLocalUpdate);
      if (unsubFirestore) unsubFirestore();
    };
  }, [isLocalFileMode, tenantKey]);

  // Si se navega desde una notificación Push o del Centro de Notificaciones hacia un movimiento o filtro específico
  useEffect(() => {
    if (initialFilterType) {
      setViewMode("detalle");
      setFilterType(initialFilterType);
    }
    if (initialSelectedMovementId && allMovements.length > 0) {
      const found = allMovements.find(
        (m) =>
          m.id === initialSelectedMovementId ||
          m.numeroFactura === initialSelectedMovementId ||
          m.productoCodigo === initialSelectedMovementId
      );
      if (found) {
        setViewMode("detalle");
        setSelectedMovementDetail(found);
        onClearInitialSelection?.();
      }
    }
  }, [initialSelectedMovementId, initialFilterType, allMovements.length]);

  useEffect(() => {
    setCurrentPage(1);
  }, [filterType, searchTerm, viewMode, activeCatalogId, catalogScope]);

  const catalogAccessibleMovements = useMemo(() => {
    return allMovements.filter((mov) => {
      const movCatalogId = mov.catalogId || "default-cat";

      if (catalogScope === "activo" && activeCatalogId) {
        if (!matchesCatalog(movCatalogId, activeCatalogId, catalogos)) {
          return false;
        }
      }

      if (currentUser) {
        const deptNorm = String(currentUser.departamento || "")
          .trim()
          .toLowerCase()
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "");
        const canSeeAll =
          currentUser.rol === "Administrador" ||
          deptNorm.includes("almacen") ||
          deptNorm.includes("farmacia") ||
          deptNorm.includes("direccion") ||
          deptNorm.includes("administracion");
        if (!canSeeAll) {
          if (!isCatalogAllowedForUser(currentUser, movCatalogId, catalogos)) {
            return false;
          }
        }
      }
      return true;
    });
  }, [allMovements, activeCatalogId, catalogScope, currentUser, catalogos]);

  // Contadores por tipo de movimiento para las tarjetas de resumen rápido
  const statsByType = useMemo(() => {
    let entradas = 0;
    let salidas = 0;
    let ajustes = 0;
    let eliminados = 0;
    for (const m of catalogAccessibleMovements) {
      if (m.tipoMovimiento === "Entrada") entradas++;
      else if (m.tipoMovimiento === "Salida") salidas++;
      else if (m.tipoMovimiento === "Ajuste") ajustes++;
      else if (m.tipoMovimiento === "Producto eliminado") eliminados++;
    }
    return {
      total: catalogAccessibleMovements.length,
      entradas,
      salidas,
      ajustes,
      eliminados
    };
  }, [catalogAccessibleMovements]);

  // Group "Entrada" movements by numeroFactura
  const groupedInvoices = useMemo(() => {
    const map = new Map<string, FacturaGroup>();

    catalogAccessibleMovements
      .filter((m) => m.tipoMovimiento === "Entrada")
      .forEach((mov) => {
        const key =
          (mov.numeroFactura || "").trim() ||
          `ENTRADA-${(mov.fecha || "").slice(0, 10) || "DIRECTA"}`;
        const existing = map.get(key);
        const qty = Number(mov.cantidad || 0);
        const subtotal = qty * Number(mov.precio || 0);

        if (existing) {
          existing.items.push(mov);
          existing.totalUnidades += qty;
          existing.totalMonto += subtotal;
          if (mov.timestamp > existing.timestamp) {
            existing.timestamp = mov.timestamp;
          }
        } else {
          map.set(key, {
            numeroFactura: (mov.numeroFactura || "").trim() || key,
            fechaEntrada: mov.fechaEntrada || (mov.fecha ? mov.fecha.slice(0, 10) : ""),
            proveedor: mov.proveedor || "Entrada de Inventario",
            usuario: mov.usuario || "Sistema",
            timestamp: mov.timestamp || Date.now(),
            items: [mov],
            totalUnidades: qty,
            totalMonto: subtotal
          });
        }
      });

    return Array.from(map.values()).sort((a, b) => b.timestamp - a.timestamp);
  }, [catalogAccessibleMovements]);

  const filteredInvoices = useMemo(() => {
    if (!searchTerm.trim()) return groupedInvoices;
    const search = searchTerm.toLowerCase().trim();
    return groupedInvoices.filter((inv) => {
      if (inv.numeroFactura.toLowerCase().includes(search)) return true;
      if ((inv.proveedor || "").toLowerCase().includes(search)) return true;
      if ((inv.usuario || "").toLowerCase().includes(search)) return true;
      return inv.items.some(
        (it) =>
          (it.productoCodigo || "").toLowerCase().includes(search) ||
          (it.productoNombre || "").toLowerCase().includes(search) ||
          (it.lote || "").toLowerCase().includes(search)
      );
    });
  }, [groupedInvoices, searchTerm]);

  const filteredMovements = useMemo(() => {
    return catalogAccessibleMovements.filter((mov) => {
      if (filterType !== "todos" && mov.tipoMovimiento !== filterType) {
        return false;
      }
      if (!searchTerm.trim()) return true;
      const search = searchTerm.toLowerCase().trim();
      return (
        (mov.id || "").toLowerCase().includes(search) ||
        (mov.numeroFactura || "").toLowerCase().includes(search) ||
        (mov.proveedor || "").toLowerCase().includes(search) ||
        (mov.productoCodigo || "").toLowerCase().includes(search) ||
        (mov.productoNombre || "").toLowerCase().includes(search) ||
        (mov.lote || "").toLowerCase().includes(search) ||
        (mov.usuario || "").toLowerCase().includes(search) ||
        (mov.descripcion || "").toLowerCase().includes(search)
      );
    });
  }, [catalogAccessibleMovements, filterType, searchTerm]);

  const displayedMovements = filteredMovements.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize
  );

  const displayedInvoices = filteredInvoices.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize
  );

  const handleNextPage = () => {
    const totalCount =
      viewMode === "facturas" ? filteredInvoices.length : filteredMovements.length;
    if (currentPage * pageSize >= totalCount) return;
    playSound("click");
    setCurrentPage((prev) => prev + 1);
  };

  const handlePrevPage = () => {
    if (currentPage === 1) return;
    playSound("click");
    setCurrentPage((prev) => prev - 1);
  };

  const handleRefresh = () => {
    playSound("action");
    fetchMovements(true);
    setCurrentPage(1);
  };

  const toggleInvoiceExpand = (numeroFactura: string) => {
    playSound("click");
    setExpandedInvoices((prev) => ({
      ...prev,
      [numeroFactura]: !prev[numeroFactura]
    }));
  };

  const formatDateTime = (dateStr: string, timestamp?: number) => {
    if (timestamp && !isNaN(timestamp)) {
      return new Date(timestamp).toLocaleString("es-DO", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hour12: true
      });
    }
    if (!dateStr) return "—";
    const date = new Date(dateStr);
    return isNaN(date.getTime())
      ? dateStr
      : date.toLocaleString("es-DO", {
          day: "2-digit",
          month: "2-digit",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
          hour12: true
        });
  };

  const formatShortDate = (dateStr: string) => {
    if (!dateStr) return "—";
    const parts = dateStr.slice(0, 10).split("-");
    if (parts.length === 3) {
      return `${parts[2]}/${parts[1]}/${parts[0]}`;
    }
    return dateStr;
  };

  const getCatalogName = (catId?: string) => {
    if (!catId || catId === "default-cat") return "Medicamentos e Insumos";
    const found = catalogos.find((c) => c.id === catId);
    return found ? found.nombre : catId;
  };

  const getMovementBadgeClass = (type: string) => {
    switch (type) {
      case "Entrada":
        return "bg-emerald-500 text-white";
      case "Salida":
        return "bg-rose-500 text-white";
      case "Ajuste":
        return "bg-amber-500 text-slate-900";
      case "Producto eliminado":
        return "bg-rose-800 text-white";
      default:
        return "bg-slate-500 text-white";
    }
  };

  return (
    <div className="space-y-4 sm:space-y-6 w-full min-w-0 max-w-full">
      {/* Cabecera Principal */}
      <div className="bg-white rounded-2xl sm:rounded-3xl p-4 sm:p-6 border border-slate-200/90 shadow-xs space-y-4 sm:space-y-5 w-full min-w-0">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 sm:gap-4">
          <div className="min-w-0">
            <h3 className="text-base sm:text-xl font-extrabold text-slate-900 flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-teal-50 border border-teal-200 flex items-center justify-center text-teal-700 shrink-0">
                <History className="w-5 h-5" />
              </div>
              <span className="leading-snug">
                Historial de Movimientos, Ajustes y Operaciones
              </span>
            </h3>
            <p className="text-slate-500 text-xs sm:text-sm mt-1 font-medium">
              Registro auditable en tiempo real de todas las entradas, salidas, consumos, ajustes de inventario y eliminaciones
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Selector de alcance de catálogo */}
            <div className="inline-flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs font-bold">
              <button
                type="button"
                onClick={() => setCatalogScope("todos")}
                className={`px-2.5 py-1.5 rounded-lg transition cursor-pointer ${
                  catalogScope === "todos"
                    ? "bg-white text-teal-900 shadow-2xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Todos los catálogos
              </button>
              <button
                type="button"
                onClick={() => setCatalogScope("activo")}
                className={`px-2.5 py-1.5 rounded-lg transition cursor-pointer ${
                  catalogScope === "activo"
                    ? "bg-white text-teal-900 shadow-2xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Catálogo activo
              </button>
            </div>

            <button
              onClick={handleRefresh}
              className="p-2.5 border border-slate-300 hover:border-teal-500 bg-white hover:bg-teal-50 rounded-2xl transition text-slate-600 hover:text-teal-700 active:scale-95 flex items-center justify-center shadow-2xs cursor-pointer shrink-0"
              title="Sincronizar historial ahora"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            </button>
          </div>
        </div>

        {/* Tarjetas de Resumen Rápido y Filtro por Tipo de Operación */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
          <button
            type="button"
            onClick={() => {
              setViewMode("detalle");
              setFilterType("todos");
            }}
            className={`p-3 rounded-2xl border text-left transition cursor-pointer ${
              viewMode === "detalle" && filterType === "todos"
                ? "bg-teal-50/90 border-teal-400 ring-2 ring-teal-500/20"
                : "bg-slate-50/80 border-slate-200 hover:bg-white"
            }`}
          >
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 block">
              Total Operaciones
            </span>
            <span className="text-lg sm:text-xl font-black text-slate-900 tabular-nums mt-0.5 block">
              {statsByType.total}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setViewMode("detalle");
              setFilterType("Entrada");
            }}
            className={`p-3 rounded-2xl border text-left transition cursor-pointer ${
              viewMode === "detalle" && filterType === "Entrada"
                ? "bg-emerald-50 border-emerald-400 ring-2 ring-emerald-500/20"
                : "bg-slate-50/80 border-slate-200 hover:bg-white"
            }`}
          >
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-700 flex items-center gap-1">
              <ArrowUpRight className="w-3.5 h-3.5" /> Entradas
            </span>
            <span className="text-lg sm:text-xl font-black text-emerald-800 tabular-nums mt-0.5 block">
              {statsByType.entradas}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setViewMode("detalle");
              setFilterType("Salida");
            }}
            className={`p-3 rounded-2xl border text-left transition cursor-pointer ${
              viewMode === "detalle" && filterType === "Salida"
                ? "bg-rose-50 border-rose-400 ring-2 ring-rose-500/20"
                : "bg-slate-50/80 border-slate-200 hover:bg-white"
            }`}
          >
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-rose-700 flex items-center gap-1">
              <ArrowDownRight className="w-3.5 h-3.5" /> Salidas / Consumos
            </span>
            <span className="text-lg sm:text-xl font-black text-rose-800 tabular-nums mt-0.5 block">
              {statsByType.salidas}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setViewMode("detalle");
              setFilterType("Ajuste");
            }}
            className={`p-3 rounded-2xl border text-left transition cursor-pointer ${
              viewMode === "detalle" && filterType === "Ajuste"
                ? "bg-amber-50 border-amber-400 ring-2 ring-amber-500/20"
                : "bg-slate-50/80 border-slate-200 hover:bg-white"
            }`}
          >
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-amber-800 flex items-center gap-1">
              <SlidersHorizontal className="w-3.5 h-3.5" /> Ajustes
            </span>
            <span className="text-lg sm:text-xl font-black text-amber-900 tabular-nums mt-0.5 block">
              {statsByType.ajustes}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setViewMode("detalle");
              setFilterType("Producto eliminado");
            }}
            className={`p-3 rounded-2xl border text-left transition cursor-pointer col-span-2 sm:col-span-1 ${
              viewMode === "detalle" && filterType === "Producto eliminado"
                ? "bg-rose-100/80 border-rose-500 ring-2 ring-rose-500/20"
                : "bg-slate-50/80 border-slate-200 hover:bg-white"
            }`}
          >
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-rose-900 block">
              Eliminados
            </span>
            <span className="text-lg sm:text-xl font-black text-rose-950 tabular-nums mt-0.5 block">
              {statsByType.eliminados}
            </span>
          </button>
        </div>

        {/* Selector de Pestañas Segmentado */}
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:inline-flex sm:flex-wrap items-center gap-1.5 bg-slate-100 p-1.5 rounded-2xl border border-slate-200/90 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => {
                setViewMode("detalle");
                playSound("click");
              }}
              className={`inline-flex items-center justify-between sm:justify-start gap-2 px-3.5 sm:px-4 py-2.5 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                viewMode === "detalle"
                  ? "bg-white text-teal-900 shadow-xs border border-slate-200/80"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <span className="inline-flex items-center gap-2 truncate">
                <List
                  className={`w-4 h-4 shrink-0 ${
                    viewMode === "detalle" ? "text-teal-600" : "text-slate-400"
                  }`}
                />
                <span className="truncate">Todos los Movimientos y Operaciones (Detalle)</span>
              </span>
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-black tabular-nums shrink-0 ${
                  viewMode === "detalle"
                    ? "bg-teal-100 text-teal-800"
                    : "bg-slate-200 text-slate-600"
                }`}
              >
                {catalogAccessibleMovements.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setViewMode("facturas");
                playSound("click");
              }}
              className={`inline-flex items-center justify-between sm:justify-start gap-2 px-3.5 sm:px-4 py-2.5 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                viewMode === "facturas"
                  ? "bg-white text-teal-900 shadow-xs border border-slate-200/80"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <span className="inline-flex items-center gap-2 truncate">
                <FileText
                  className={`w-4 h-4 shrink-0 ${
                    viewMode === "facturas" ? "text-teal-600" : "text-slate-400"
                  }`}
                />
                <span className="truncate">Entradas Agrupadas por Factura</span>
              </span>
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-black tabular-nums shrink-0 ${
                  viewMode === "facturas"
                    ? "bg-teal-100 text-teal-800"
                    : "bg-slate-200 text-slate-600"
                }`}
              >
                {groupedInvoices.length}
              </span>
            </button>
          </div>
        </div>

        {/* Barra de Búsqueda y Filtro */}
        <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4.5 h-4.5 absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Buscar por código, producto, factura/operación, lote, responsable o motivo..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full bg-slate-50/90 hover:bg-white focus:bg-white border border-slate-300 rounded-2xl pl-11 pr-4 py-3 text-sm outline-none focus:ring-2 focus:ring-teal-500/30 text-slate-900 placeholder:text-slate-400 font-semibold transition"
            />
          </div>

          {viewMode === "detalle" && (
            <div className="sm:w-64">
              <select
                value={filterType}
                onChange={(e) => setFilterType(e.target.value)}
                className="w-full h-full bg-white border border-slate-300 rounded-2xl px-4 py-3 text-xs outline-none focus:ring-2 focus:ring-teal-500/30 font-extrabold text-slate-800 cursor-pointer"
              >
                <option value="todos">Todos los movimientos ({statsByType.total})</option>
                <option value="Entrada">Solo Entradas ({statsByType.entradas})</option>
                <option value="Salida">Solo Salidas y Consumos ({statsByType.salidas})</option>
                <option value="Ajuste">Solo Ajustes ({statsByType.ajustes})</option>
                <option value="Producto eliminado">
                  Productos eliminados ({statsByType.eliminados})
                </option>
              </select>
            </div>
          )}
        </div>
      </div>

      {/* Contenido según Pestaña */}
      {viewMode === "facturas" ? (
        <div className="space-y-4">
          {loading ? (
            <div className="bg-white rounded-3xl border border-slate-200 p-12 text-center shadow-xs">
              <div className="w-8 h-8 border-4 border-teal-600 border-t-transparent rounded-full animate-spin mx-auto mb-2.5"></div>
              <span className="text-xs text-slate-600 font-bold">
                Cargando facturas de entrada...
              </span>
            </div>
          ) : filteredInvoices.length === 0 ? (
            <div className="bg-white rounded-3xl border border-slate-200 p-12 text-center text-slate-400 shadow-xs">
              <FileText className="w-10 h-10 mx-auto mb-2.5 text-slate-300" />
              <p className="text-sm font-extrabold text-slate-700">
                No hay facturas de entrada registradas en esta vista
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Cambia a la pestaña «Todos los Movimientos y Operaciones (Detalle)» para consultar salidas, consumos y ajustes.
              </p>
            </div>
          ) : (
            displayedInvoices.map((inv) => {
              const isExpanded = !!expandedInvoices[inv.numeroFactura];
              return (
                <div
                  key={inv.numeroFactura}
                  className="bg-white rounded-3xl border border-slate-200/90 shadow-xs overflow-hidden transition hover:border-slate-300"
                >
                  <div
                    onClick={() => toggleInvoiceExpand(inv.numeroFactura)}
                    className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 cursor-pointer hover:bg-slate-50/70 transition"
                  >
                    <div className="flex items-start gap-3.5">
                      <div className="w-11 h-11 rounded-2xl bg-teal-50 border border-teal-200/80 flex items-center justify-center text-teal-700 shrink-0">
                        <FileText className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-black text-slate-900 font-mono">
                            Factura: {inv.numeroFactura}
                          </span>
                          <span className="text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 tabular-nums">
                            {inv.items.length}{" "}
                            {inv.items.length === 1 ? "Producto" : "Productos"}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 mt-1.5 font-medium">
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="w-3.5 h-3.5 text-slate-400" />
                            Fecha:{" "}
                            <strong className="text-slate-700 tabular-nums">
                              {formatShortDate(inv.fechaEntrada)}
                            </strong>
                          </span>
                          {inv.proveedor && (
                            <span className="inline-flex items-center gap-1">
                              <Building2 className="w-3.5 h-3.5 text-slate-400" />
                              Proveedor:{" "}
                              <strong className="text-slate-700">{inv.proveedor}</strong>
                            </span>
                          )}
                          <span className="inline-flex items-center gap-1">
                            <User className="w-3.5 h-3.5 text-slate-400" />
                            <strong className="text-slate-700">{inv.usuario}</strong>
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-3 border-t sm:border-t-0 pt-3 sm:pt-0 border-slate-100">
                      <div className="text-left sm:text-right mr-2">
                        <span className="block text-[10px] font-extrabold uppercase text-slate-500 tracking-wider tabular-nums">
                          Total Entrada ({inv.totalUnidades} uds)
                        </span>
                        <span className="text-sm font-black text-teal-800 tabular-nums">
                          RD$ {inv.totalMonto.toFixed(2)}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          exportInvoiceToPDF(
                            inv.numeroFactura,
                            formatShortDate(inv.fechaEntrada),
                            inv.proveedor,
                            inv.items
                          );
                          playSound("action");
                        }}
                        className="px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200 text-xs font-extrabold flex items-center gap-1.5 transition cursor-pointer"
                        title="Descargar Factura en PDF"
                      >
                        <FileDown className="w-3.5 h-3.5" />
                        <span>PDF</span>
                      </button>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          exportInvoiceToWord(
                            inv.numeroFactura,
                            formatShortDate(inv.fechaEntrada),
                            inv.proveedor,
                            inv.items
                          );
                          playSound("action");
                        }}
                        className="px-3.5 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 text-xs font-extrabold flex items-center gap-1.5 transition cursor-pointer"
                        title="Descargar Factura en Word"
                      >
                        <FileDown className="w-3.5 h-3.5" />
                        <span>Word</span>
                      </button>

                      <div className="p-1.5 text-slate-400">
                        {isExpanded ? (
                          <ChevronUp className="w-5 h-5" />
                        ) : (
                          <ChevronDown className="w-5 h-5" />
                        )}
                      </div>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="border-t border-slate-200/80 bg-slate-50/60 overflow-x-auto">
                      <table className="min-w-[700px] w-full text-left border-collapse">
                        <thead>
                          <tr className="bg-slate-100 border-b border-slate-200 text-[10px] font-extrabold text-slate-600 uppercase tracking-wider">
                            <th className="px-5 py-3">Código</th>
                            <th className="px-5 py-3">Medicamento / Insumo</th>
                            <th className="px-5 py-3">Lote</th>
                            <th className="px-5 py-3 text-right">Cantidad</th>
                            <th className="px-5 py-3 text-right">Costo Unit.</th>
                            <th className="px-5 py-3 text-right">Subtotal</th>
                            <th className="px-5 py-3 text-center">Acción</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200/60 text-xs bg-white">
                          {inv.items.map((item) => {
                            const sub =
                              Number(item.cantidad || 0) * Number(item.precio || 0);
                            return (
                              <tr
                                key={item.id}
                                className="hover:bg-slate-50/90 transition"
                              >
                                <td className="px-5 py-3 font-mono font-extrabold text-teal-800">
                                  {item.productoCodigo}
                                </td>
                                <td className="px-5 py-3">
                                  <p className="font-bold text-slate-900">
                                    {item.productoNombre}
                                  </p>
                                  {item.descripcion && (
                                    <p className="text-[11px] text-slate-500">
                                      {item.descripcion}
                                    </p>
                                  )}
                                </td>
                                <td className="px-5 py-3 font-mono font-bold text-slate-800">
                                  {item.lote}
                                  {item.loteFisico && (
                                    <span className="block text-[10px] text-amber-700 font-sans">
                                      Ubic: {item.loteFisico}
                                    </span>
                                  )}
                                </td>
                                <td className="px-5 py-3 text-right font-black text-emerald-700 tabular-nums">
                                  +{item.cantidad}
                                </td>
                                <td className="px-5 py-3 text-right font-semibold text-slate-700 tabular-nums">
                                  RD$ {Number(item.precio || 0).toFixed(2)}
                                </td>
                                <td className="px-5 py-3 text-right font-black text-slate-900 tabular-nums">
                                  RD$ {sub.toFixed(2)}
                                </td>
                                <td className="px-5 py-3 text-center">
                                  <button
                                    type="button"
                                    onClick={() => setSelectedMovementDetail(item)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-200 font-extrabold text-[11px] cursor-pointer"
                                  >
                                    <Eye className="w-3.5 h-3.5" />
                                    <span>Detalle</span>
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })
          )}

          {filteredInvoices.length > pageSize && (
            <div className="px-6 py-4 bg-white rounded-2xl border border-slate-200 flex items-center justify-between">
              <span className="text-xs text-slate-600 font-bold tabular-nums">
                Mostrando {displayedInvoices.length} de {filteredInvoices.length}{" "}
                facturas • Página {currentPage}
              </span>
              <div className="flex items-center gap-2">
                <button
                  onClick={handlePrevPage}
                  disabled={currentPage === 1}
                  className="p-2 border border-slate-300 rounded-xl bg-white hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  onClick={handleNextPage}
                  disabled={currentPage * pageSize >= filteredInvoices.length}
                  className="p-2 border border-slate-300 rounded-xl bg-white hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200/90 shadow-xs overflow-hidden w-full min-w-0 max-w-full">
          <div className="w-full max-w-full overflow-x-auto overscroll-x-contain touch-pan-x [-webkit-overflow-scrolling:touch]">
            <table className="min-w-[920px] w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-100/90 border-b border-slate-200 text-[11px] font-extrabold text-slate-600 uppercase tracking-wider">
                  <th className="px-5 py-4">Tipo</th>
                  <th className="px-5 py-4">Ref. / Factura</th>
                  <th className="px-5 py-4">Suministro / Detalle</th>
                  <th className="px-5 py-4">Lote</th>
                  <th className="px-5 py-4 text-right">Cantidad</th>
                  <th className="px-5 py-4 text-right">Costo / Precio</th>
                  <th className="px-5 py-4">Responsable</th>
                  <th className="px-5 py-4">Fecha y Hora</th>
                  <th className="px-5 py-4 text-center">Detalles</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {loading ? (
                  <tr>
                    <td colSpan={9} className="text-center py-12">
                      <div className="w-8 h-8 border-4 border-teal-600 border-t-transparent rounded-full animate-spin mx-auto mb-2"></div>
                      <span className="text-xs text-slate-600 font-bold">
                        Cargando movimientos y operaciones...
                      </span>
                    </td>
                  </tr>
                ) : filteredMovements.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="text-center py-12 text-slate-400">
                      <Package className="w-8 h-8 mx-auto mb-2 text-slate-300" />
                      <p className="text-xs font-bold text-slate-600">
                        No se encontraron movimientos con los filtros seleccionados
                      </p>
                    </td>
                  </tr>
                ) : (
                  displayedMovements.map((mov) => (
                    <tr
                      key={mov.id}
                      onClick={() => setSelectedMovementDetail(mov)}
                      className="hover:bg-teal-50/40 transition cursor-pointer"
                    >
                      <td className="px-5 py-4">
                        <span
                          className={`inline-block px-2.5 py-1 rounded-lg text-[10px] font-extrabold uppercase tracking-wider ${getMovementBadgeClass(
                            mov.tipoMovimiento
                          )}`}
                        >
                          {mov.tipoMovimiento}
                        </span>
                      </td>
                      <td className="px-5 py-4 font-mono text-xs font-bold text-slate-700">
                        {mov.numeroFactura ? (
                          <span className="bg-teal-50 text-teal-800 border border-teal-200 px-2.5 py-0.5 rounded-lg">
                            {mov.numeroFactura}
                          </span>
                        ) : (
                          <span className="text-slate-400 text-[11px]">
                            #{mov.id.slice(-6).toUpperCase()}
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-4">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[10px] font-extrabold text-teal-800">
                              {mov.productoCodigo}
                            </span>
                            <span className="text-[10px] px-1.5 py-0.2 rounded bg-slate-100 text-slate-600 font-bold">
                              {getCatalogName(mov.catalogId)}
                            </span>
                          </div>
                          <MarqueeText
                            text={mov.productoNombre}
                            className="w-full"
                            textClassName="font-bold text-slate-900 text-sm"
                          />
                          {mov.descripcion && (
                            <span className="block max-w-[320px] truncate text-xs font-medium text-slate-500">
                              {mov.descripcion}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-5 py-4 font-mono font-bold text-slate-800">
                        {mov.lote || "—"}
                      </td>
                      <td className="px-5 py-4 text-right font-extrabold text-slate-900 tabular-nums">
                        {mov.tipoMovimiento === "Producto eliminado"
                          ? "—"
                          : `${
                              mov.tipoMovimiento === "Salida"
                                ? "-"
                                : mov.tipoMovimiento === "Ajuste"
                                ? "±"
                                : "+"
                            }${mov.cantidad}`}
                      </td>
                      <td className="px-5 py-4 text-right font-semibold text-slate-700 tabular-nums">
                        {mov.precio != null && mov.precio > 0
                          ? `RD$ ${Number(mov.precio).toFixed(2)}`
                          : "—"}
                      </td>
                      <td className="px-5 py-4">
                        <div className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                          <User className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span
                            className="truncate max-w-[150px]"
                            title={mov.usuario}
                          >
                            {mov.usuario}
                          </span>
                        </div>
                      </td>
                      <td className="px-5 py-4 text-xs text-slate-600 font-medium whitespace-nowrap tabular-nums">
                        <div className="flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-slate-400" />
                          <span>{formatDateTime(mov.fecha, mov.timestamp)}</span>
                        </div>
                      </td>
                      <td
                        className="px-5 py-4 text-center"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedMovementDetail(mov)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-teal-600 text-slate-700 hover:text-white text-xs font-extrabold transition cursor-pointer"
                          title="Consultar detalles completos de la operación"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Ver</span>
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-4">
            <span className="text-xs text-slate-600 font-bold tabular-nums">
              Mostrando {displayedMovements.length} de {filteredMovements.length}{" "}
              registros • Página {currentPage} de{" "}
              {Math.max(1, Math.ceil(filteredMovements.length / pageSize))}
            </span>
            <div className="flex items-center gap-2">
              <button
                onClick={handlePrevPage}
                disabled={currentPage === 1 || loading}
                className="p-2 border border-slate-300 rounded-xl bg-white hover:bg-slate-100 disabled:opacity-50 disabled:cursor-not-allowed transition active:scale-95 text-slate-700 shrink-0 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                onClick={handleNextPage}
                disabled={
                  currentPage * pageSize >= filteredMovements.length || loading
                }
                className="p-2 border border-slate-300 rounded-xl bg-white hover:bg-slate-100 disabled:opacity-50 disabled:cursor-not-allowed transition active:scale-95 text-slate-700 shrink-0 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Detalle Completo de la Operación / Movimiento */}
      {selectedMovementDetail && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setSelectedMovementDetail(null)}
        >
          <div
            className="bg-white rounded-3xl border border-slate-200 shadow-2xl max-w-xl w-full overflow-hidden animate-in fade-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold uppercase tracking-wider ${getMovementBadgeClass(
                    selectedMovementDetail.tipoMovimiento
                  )}`}
                >
                  {selectedMovementDetail.tipoMovimiento}
                </span>
                <div>
                  <h4 className="text-sm font-black">
                    Detalle de Operación #{selectedMovementDetail.id.slice(-8).toUpperCase()}
                  </h4>
                  <p className="text-[11px] text-slate-300">
                    {formatDateTime(
                      selectedMovementDetail.fecha,
                      selectedMovementDetail.timestamp
                    )}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedMovementDetail(null)}
                className="p-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs sm:text-sm">
              <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200/80 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold uppercase text-slate-400">
                    Suministro Afectado
                  </span>
                  <span className="font-mono font-black text-teal-700 bg-teal-50 border border-teal-200 px-2.5 py-0.5 rounded-lg text-xs">
                    Código: {selectedMovementDetail.productoCodigo}
                  </span>
                </div>
                <p className="text-base font-black text-slate-900">
                  {selectedMovementDetail.productoNombre}
                </p>
                {selectedMovementDetail.descripcion && (
                  <p className="text-xs font-medium text-slate-600 bg-white p-3 rounded-xl border border-slate-200/70 leading-relaxed">
                    {selectedMovementDetail.descripcion}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200/80">
                  <span className="text-[10px] font-extrabold uppercase text-slate-400 block">
                    Lote Registrado
                  </span>
                  <span className="font-mono font-black text-slate-800 text-sm mt-0.5 block">
                    {selectedMovementDetail.lote || "—"}
                  </span>
                </div>

                <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200/80">
                  <span className="text-[10px] font-extrabold uppercase text-slate-400 block">
                    Cantidad Operada
                  </span>
                  <span className="font-black text-slate-900 text-sm mt-0.5 block tabular-nums">
                    {selectedMovementDetail.tipoMovimiento === "Producto eliminado"
                      ? "Eliminado"
                      : `${selectedMovementDetail.cantidad} und.`}
                  </span>
                </div>

                <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200/80">
                  <span className="text-[10px] font-extrabold uppercase text-slate-400 block">
                    Costo / Precio Unit.
                  </span>
                  <span className="font-black text-teal-800 text-sm mt-0.5 block tabular-nums">
                    {selectedMovementDetail.precio
                      ? `RD$ ${Number(selectedMovementDetail.precio).toFixed(2)}`
                      : "—"}
                  </span>
                </div>

                <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200/80">
                  <span className="text-[10px] font-extrabold uppercase text-slate-400 block">
                    Catálogo
                  </span>
                  <span className="font-bold text-slate-800 text-xs mt-0.5 block">
                    {getCatalogName(selectedMovementDetail.catalogId)}
                  </span>
                </div>

                <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200/80">
                  <span className="text-[10px] font-extrabold uppercase text-slate-400 block">
                    Factura / Referencia
                  </span>
                  <span className="font-mono font-bold text-slate-800 text-xs mt-0.5 block">
                    {selectedMovementDetail.numeroFactura || "Directo"}
                  </span>
                </div>

                <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200/80">
                  <span className="text-[10px] font-extrabold uppercase text-slate-400 block">
                    Vencimiento Lote
                  </span>
                  <span className="font-bold text-slate-800 text-xs mt-0.5 block">
                    {selectedMovementDetail.fechaVencimiento
                      ? formatShortDate(selectedMovementDetail.fechaVencimiento)
                      : "—"}
                  </span>
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-teal-50/60 border border-teal-200/80 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-teal-600 text-white flex items-center justify-center font-black text-xs">
                    <User className="w-4 h-4" />
                  </div>
                  <div>
                    <span className="text-[10px] font-extrabold uppercase text-teal-700 block">
                      Realizado por
                    </span>
                    <span className="text-xs font-black text-slate-900">
                      {selectedMovementDetail.usuario}
                    </span>
                  </div>
                </div>
                <div className="text-right">
                  <span className="text-[10px] font-extrabold uppercase text-teal-700 block">
                    ID de Auditoría
                  </span>
                  <span className="font-mono text-[11px] font-bold text-slate-700">
                    {selectedMovementDetail.id}
                  </span>
                </div>
              </div>
            </div>

            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedMovementDetail(null)}
                className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold transition cursor-pointer"
              >
                Cerrar Detalle
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
