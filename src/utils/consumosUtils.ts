import {
  CategoriaConsumo,
  ConsumoItem,
  Departamento,
  Movimiento,
  Producto,
  RegistroConsumo,
  ResponsableDepartamento,
  TipoConsumoConfig
} from "../types";
import { db, DEFAULT_FARMACIA_ID, getActiveFarmaciaId, tenantCollection, tenantDoc } from "../firebase";
import { doc, getDocs, runTransaction, setDoc } from "firebase/firestore";

export const DEPARTAMENTOS_BASE_REQUERIDOS = [
  "Mantenimiento",
  "Producción",
  "Administración",
  "Logística",
  "Almacen",
  "Direccion",
  "Mama Canguro",
  "Cirujia",
  "Farmacia",
  "Farmacia Internamiento",
  "Farmacia Emergencia",
  "Laboratorio",
  "Emergencia",
  "Sub Direccion",
  "Compras",
  "Contabilidad",
  "Tecnologia",
  "Facturacion",
  "Atencion al Usuario",
  "Salud Mental(Consulta)",
  "Sala Salud Mental",
  "Archivo",
  "Cuantas por Cobrar",
  "Seguridad",
  "Mayordomia",
  "Cocina",
  "Coordinacion Medica",
  "Ucip",
  "Area de Vih",
  "Consulta Adolecentes",
  "Consulta Externa",
  "Facturacion Gerencia",
  "Area de Vacuna",
  "Lavanderia",
  "Odontologia",
  "Triaje",
  "Auditoria",
  "Epidemiologia",
  "Rayos X",
  "Recursos Humanos",
  "Planificacion",
  "Estadisticas",
  "Libre Acceso a la Informacion",
  "Enfermería",
  "Juridica",
  "Descanso Medico",
  "Pediatria",
  "Trabajo Social",
  "Residente Medico",
  "Medico General",
  "Asistente de Direccion",
  "Dra. Yakaira Garcia",
  "Vacuna",
  "Servicios Generales",
  "Central de Equipos"
] as const;

const CANONICAL_DEPARTAMENTO_ALIASES: Record<string, string> = {
  archiv: "archivo",
  "almacen y suministro": "almacen",
  "almacen y suministros": "almacen",
  cirugia: "cirujia",
  "cirugia general": "cirujia",
  "consulta adolescente": "consulta adolecentes",
  "consulta adolescentes": "consulta adolecentes",
  "consulta adolecente": "consulta adolecentes",
  "farmacia clinica": "farmacia",
  "farmacia emergencias": "farmacia emergencia",
  "salud mental": "salud mental(consulta)",
  "salud mental (consulta)": "salud mental(consulta)",
  urgencias: "emergencia",
  urgencia: "emergencia",
  emergencias: "emergencia",
  "cuentas por cobrar": "cuantas por cobrar",
  "area de vacunas": "area de vacuna",
  estadistica: "estadisticas",
  "servicio generales": "servicios generales",
  "servicio general": "servicios generales",
  "sub-direccion": "sub direccion",
  subdireccion: "sub direccion",
  "dra yakaira garcia": "dra. yakaira garcia",
  "cordinacion medica": "coordinacion medica",
  "recursos humano": "recursos humanos",
  "central de equipo": "central de equipos"
};

const CANONICAL_DEPARTAMENTO_NAMES: Record<string, string> = {
  mantenimiento: "Mantenimiento",
  produccion: "Producción",
  administracion: "Administración",
  logistica: "Logística",
  almacen: "Almacen",
  direccion: "Direccion",
  "mama canguro": "Mama Canguro",
  cirujia: "Cirujia",
  farmacia: "Farmacia",
  "farmacia internamiento": "Farmacia Internamiento",
  "farmacia emergencia": "Farmacia Emergencia",
  laboratorio: "Laboratorio",
  emergencia: "Emergencia",
  "sub direccion": "Sub Direccion",
  compras: "Compras",
  contabilidad: "Contabilidad",
  tecnologia: "Tecnologia",
  facturacion: "Facturacion",
  "atencion al usuario": "Atencion al Usuario",
  "salud mental(consulta)": "Salud Mental(Consulta)",
  "sala salud mental": "Sala Salud Mental",
  archivo: "Archivo",
  "cuantas por cobrar": "Cuantas por Cobrar",
  seguridad: "Seguridad",
  mayordomia: "Mayordomia",
  cocina: "Cocina",
  "coordinacion medica": "Coordinacion Medica",
  ucip: "Ucip",
  "area de vih": "Area de Vih",
  "consulta adolecentes": "Consulta Adolecentes",
  "consulta externa": "Consulta Externa",
  "facturacion gerencia": "Facturacion Gerencia",
  "area de vacuna": "Area de Vacuna",
  lavanderia: "Lavanderia",
  odontologia: "Odontologia",
  triaje: "Triaje",
  auditoria: "Auditoria",
  epidemiologia: "Epidemiologia",
  "rayos x": "Rayos X",
  "recursos humanos": "Recursos Humanos",
  planificacion: "Planificacion",
  estadisticas: "Estadisticas",
  "libre acceso a la informacion": "Libre Acceso a la Informacion",
  enfermeria: "Enfermería",
  juridica: "Juridica",
  "descanso medico": "Descanso Medico",
  pediatria: "Pediatria",
  "trabajo social": "Trabajo Social",
  "residente medico": "Residente Medico",
  "medico general": "Medico General",
  "asistente de direccion": "Asistente de Direccion",
  "dra. yakaira garcia": "Dra. Yakaira Garcia",
  vacuna: "Vacuna",
  "servicios generales": "Servicios Generales",
  "central de equipos": "Central de Equipos"
};

export function normalizeTextToken(value: string | undefined | null): string {
  return String(value || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ");
}

export function getCanonicalDepartamentoKey(rawName: string | undefined | null): string {
  const token = normalizeTextToken(rawName);
  if (!token) return "";
  return CANONICAL_DEPARTAMENTO_ALIASES[token] || token;
}

export function formatDepartamentoNombre(rawName: string | undefined | null): string {
  const cleaned = String(rawName || "")
    .trim()
    .replace(/\s+/g, " ");
  if (!cleaned) return "";
  const canonicalKey = getCanonicalDepartamentoKey(cleaned);
  if (CANONICAL_DEPARTAMENTO_NAMES[canonicalKey]) {
    return CANONICAL_DEPARTAMENTO_NAMES[canonicalKey];
  }
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

export function getCanonicalDepartamentoId(rawName: string | undefined | null): string {
  const token = getCanonicalDepartamentoKey(rawName);
  const slug = token
    .replace(/[^a-z0-9]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return `dept-${slug || "general"}`;
}

function hasUpperCaseInitial(text: string): boolean {
  const trimmed = String(text || "").trim();
  if (!trimmed) return false;
  return trimmed.charAt(0) === trimmed.charAt(0).toUpperCase() &&
    trimmed.charAt(0) !== trimmed.charAt(0).toLowerCase();
}

function hasDiacritics(text: string): boolean {
  return /[\u0300-\u036f]/.test(String(text || "").normalize("NFD"));
}

/**
 * Deduplica una lista de departamentos eliminando cualquier duplicado aunque difiera
 * en mayúsculas/minúsculas, acentos, plurales o variantes tipográficas, y devuelve también los IDs
 * duplicados sobrantes para poder limpiarlos de Firestore.
 */
export function deduplicateDepartamentosList(existing: Departamento[] = []): {
  deduplicated: Departamento[];
  duplicateIdsToRemove: string[];
} {
  const byToken = new Map<string, { dept: Departamento; score: number }>();
  const duplicateIdsToRemove: string[] = [];

  for (const item of existing || []) {
    if (!item || !item.nombre) continue;
    const rawToken = normalizeTextToken(item.nombre);
    const token = getCanonicalDepartamentoKey(item.nombre);
    if (!token) continue;

    const canonicalId = getCanonicalDepartamentoId(token);
    const canonicalName = formatDepartamentoNombre(item.nombre);
    const itemScore =
      (rawToken === token ? 8 : 0) +
      (item.id === canonicalId ? 4 : 0) +
      (item.nombre.trim() === canonicalName ? 2 : 0) +
      (hasDiacritics(item.nombre) ? 1 : 0) +
      (hasUpperCaseInitial(item.nombre) ? 1 : 0);

    const currentEntry = byToken.get(token);
    if (!currentEntry) {
      byToken.set(token, {
        dept: {
          ...item,
          id: item.id || canonicalId,
          nombre: canonicalName
        },
        score: itemScore
      });
      continue;
    }

    if (itemScore > currentEntry.score) {
      if (currentEntry.dept.id && currentEntry.dept.id !== item.id) {
        duplicateIdsToRemove.push(currentEntry.dept.id);
      }
      byToken.set(token, {
        dept: {
          ...item,
          id: item.id || canonicalId,
          nombre: canonicalName,
          activo: item.activo !== false && currentEntry.dept.activo !== false
        },
        score: itemScore
      });
    } else {
      if (item.id && item.id !== currentEntry.dept.id) {
        duplicateIdsToRemove.push(item.id);
      }
    }
  }

  const deduplicated = Array.from(byToken.values())
    .map((entry) => entry.dept)
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  return { deduplicated, duplicateIdsToRemove };
}

/**
 * Combina los departamentos existentes con los departamentos base requeridos
 * eliminando cualquier duplicado tanto en la lista existente como en los candidatos
 * (comparación insensible a mayúsculas, minúsculas, acentos y variantes/alias).
 */
export function mergeDepartamentosSinDuplicados(
  existing: Departamento[] = [],
  extraNames: string[] = []
): Departamento[] {
  const { deduplicated } = deduplicateDepartamentosList(existing);
  const result: Departamento[] = [...deduplicated];
  const seen = new Set<string>(result.map((d) => getCanonicalDepartamentoKey(d.nombre)));

  const allCandidates = [...DEPARTAMENTOS_BASE_REQUERIDOS, ...extraNames];
  for (const baseName of allCandidates) {
    const token = getCanonicalDepartamentoKey(baseName);
    if (token && !seen.has(token)) {
      seen.add(token);
      result.push({
        id: getCanonicalDepartamentoId(token),
        nombre: formatDepartamentoNombre(baseName),
        activo: true,
        createdAt: 1700000000000
      });
    }
  }

  return result.sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
}

/**
 * Envuelve una operación de escritura/transacción de Firestore con un tiempo límite máximo
 * para evitar que el botón "Guardar" quede congelado en "Guardando..." cuando el stream
 * de Firestore entra en backoff por cuota diaria agotada o latencia de red.
 */
export async function withFirestoreTimeout<T>(
  operation: Promise<T>,
  timeoutMs: number = 2800
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      const timeoutErr: any = new Error(
        "Tiempo de espera de sincronización con Firestore agotado (respaldo local activo)."
      );
      timeoutErr.code = "deadline-exceeded";
      reject(timeoutErr);
    }, timeoutMs);

    operation
      .then((res) => {
        clearTimeout(timer);
        resolve(res);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

/**
 * Crea un departamento nuevo validando que no exista duplicado (insensible a mayúsculas, acentos y alias),
 * lo persiste inmediatamente en localStorage y sincroniza con Firestore sin bloquear la interfaz.
 */
export async function crearDepartamentoSinDuplicados(params: {
  nombre: string;
  existingDepartamentos?: Departamento[];
  departamentosActuales?: Departamento[];
  sedeId?: string;
}): Promise<{
  exito: boolean;
  yaExistia: boolean;
  departamento?: Departamento;
  listaActualizada: Departamento[];
  error?: string;
}> {
  const tenant = (params.sedeId || getActiveFarmaciaId() || DEFAULT_FARMACIA_ID).trim();
  const rawName = String(params.nombre || "").trim().replace(/\s+/g, " ");
  let storedDepts: Departamento[] = [];
  if (typeof window !== "undefined" && window.localStorage) {
    try {
      const raw = localStorage.getItem("offline_departamentos");
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) storedDepts = parsed;
      }
    } catch {}
  }

  const inputDepts = params.existingDepartamentos || params.departamentosActuales || [];
  const baseList = mergeDepartamentosSinDuplicados([...inputDepts, ...storedDepts]);

  if (!rawName) {
    return {
      exito: false,
      yaExistia: false,
      listaActualizada: baseList,
      error: "El nombre del departamento es obligatorio."
    };
  }

  const formattedName = formatDepartamentoNombre(rawName);
  const targetKey = getCanonicalDepartamentoKey(formattedName);

  const existing = baseList.find((d) => getCanonicalDepartamentoKey(d.nombre) === targetKey);
  if (existing) {
    if (existing.activo === false) {
      const reactivated: Departamento = { ...existing, activo: true };
      const updatedList = mergeDepartamentosSinDuplicados(
        baseList.map((d) => (d.id === existing.id ? reactivated : d))
      );
      if (typeof window !== "undefined" && window.localStorage) {
        try {
          localStorage.setItem("offline_departamentos", JSON.stringify(updatedList));
          window.dispatchEvent(new Event("offline_departamentos_update"));
        } catch {}
      }
      return {
        exito: true,
        yaExistia: true,
        departamento: reactivated,
        listaActualizada: updatedList
      };
    }
    return {
      exito: true,
      yaExistia: true,
      departamento: existing,
      listaActualizada: baseList
    };
  }

  const deptId = getCanonicalDepartamentoId(formattedName);
  const newDept: Departamento = {
    id: deptId,
    nombre: formattedName,
    activo: true,
    createdAt: Date.now()
  };

  const nextList = mergeDepartamentosSinDuplicados([...baseList, newDept]);

  if (typeof window !== "undefined" && window.localStorage) {
    try {
      localStorage.setItem("offline_departamentos", JSON.stringify(nextList));
      window.dispatchEvent(new Event("offline_departamentos_update"));
    } catch {}
  }

  const canSyncFirestore = typeof window !== "undefined" && window.location.protocol !== "file:";
  if (canSyncFirestore) {
    try {
      await withFirestoreTimeout(
        setDoc(doc(tenantCollection("departamentos", tenant), deptId), newDept, { merge: true }),
        2500
      );
    } catch (err) {
      console.warn("Aviso al sincronizar nuevo departamento en Firestore (respaldo local activo):", err);
    }
  }

  return {
    exito: true,
    yaExistia: false,
    departamento: newDept,
    listaActualizada: nextList
  };
}

/**
 * Edita/renombra un departamento existente y actualiza automáticamente la referencia de departamento
 * en todos los responsables y subalternos asociados para mantener la integridad organizativa.
 */
export async function renombrarDepartamentoYAsociaciones(params: {
  departamentoActualNombreOrId?: string;
  departamentoId?: string;
  nombreAnterior?: string;
  nuevoNombre: string;
  existingDepartamentos?: Departamento[];
  departamentosActuales?: Departamento[];
  existingResponsables?: ResponsableDepartamento[];
  responsablesActuales?: ResponsableDepartamento[];
  sedeId?: string;
}): Promise<{
  exito: boolean;
  departamento?: Departamento;
  listaDepartamentos: Departamento[];
  departamentosActualizados: Departamento[];
  listaResponsables: ResponsableDepartamento[];
  responsablesActualizados: ResponsableDepartamento[];
  error?: string;
}> {
  const tenant = (params.sedeId || getActiveFarmaciaId() || DEFAULT_FARMACIA_ID).trim();
  const rawNew = String(params.nuevoNombre || "").trim().replace(/\s+/g, " ");
  const inputDepts = params.existingDepartamentos || params.departamentosActuales || [];
  const currentDepts = mergeDepartamentosSinDuplicados(inputDepts);
  const currentResps =
    params.existingResponsables || params.responsablesActuales || loadLocalResponsables(tenant);

  const refTarget = String(
    params.departamentoActualNombreOrId || params.departamentoId || params.nombreAnterior || ""
  ).trim();

  if (!refTarget || !rawNew) {
    return {
      exito: false,
      listaDepartamentos: currentDepts,
      departamentosActualizados: currentDepts,
      listaResponsables: currentResps,
      responsablesActualizados: currentResps,
      error: "Debe indicar el departamento actual y el nuevo nombre."
    };
  }

  const targetDept = currentDepts.find(
    (d) =>
      d.id === refTarget ||
      d.id === params.departamentoId ||
      getCanonicalDepartamentoKey(d.nombre) ===
        getCanonicalDepartamentoKey(params.nombreAnterior || refTarget)
  );

  if (!targetDept) {
    return {
      exito: false,
      listaDepartamentos: currentDepts,
      departamentosActualizados: currentDepts,
      listaResponsables: currentResps,
      responsablesActualizados: currentResps,
      error: "No se encontró el departamento que desea editar."
    };
  }

  const formattedNew = formatDepartamentoNombre(rawNew);
  const newKey = getCanonicalDepartamentoKey(formattedNew);
  const oldKey = getCanonicalDepartamentoKey(targetDept.nombre);

  const duplicateOther = currentDepts.find(
    (d) =>
      d.id !== targetDept.id &&
      getCanonicalDepartamentoKey(d.nombre) !== oldKey &&
      getCanonicalDepartamentoKey(d.nombre) === newKey
  );

  if (duplicateOther) {
    return {
      exito: false,
      listaDepartamentos: currentDepts,
      departamentosActualizados: currentDepts,
      listaResponsables: currentResps,
      responsablesActualizados: currentResps,
      error: `Ya existe otro departamento registrado como "${duplicateOther.nombre}".`
    };
  }

  const updatedDeptObj: Departamento = {
    ...targetDept,
    nombre: formattedNew
  };

  const updatedDepts = mergeDepartamentosSinDuplicados(
    currentDepts.map((d) =>
      d.id === targetDept.id || getCanonicalDepartamentoKey(d.nombre) === oldKey
        ? updatedDeptObj
        : d
    )
  );

  if (typeof window !== "undefined" && window.localStorage) {
    try {
      localStorage.setItem("offline_departamentos", JSON.stringify(updatedDepts));
      window.dispatchEvent(new Event("offline_departamentos_update"));
    } catch {}
  }

  // Actualizar responsables y subalternos que pertenecían al departamento editado
  const updatedResps = currentResps.map((r) => {
    if (
      r.departamentoId === targetDept.id ||
      getCanonicalDepartamentoKey(r.departamentoNombre) === oldKey
    ) {
      return sanitizeResponsableItem(
        {
          ...r,
          departamentoId: targetDept.id,
          departamentoNombre: formattedNew,
          updatedAt: Date.now()
        },
        tenant
      );
    }
    return sanitizeResponsableItem(r, tenant);
  });

  await persistConsumosConfig(updatedResps, loadLocalTiposConsumo(tenant), tenant);

  const canSyncFirestore = typeof window !== "undefined" && window.location.protocol !== "file:";
  if (canSyncFirestore) {
    try {
      await withFirestoreTimeout(
        setDoc(
          doc(tenantCollection("departamentos", tenant), targetDept.id),
          updatedDeptObj,
          { merge: true }
        ),
        2500
      );
    } catch (err) {
      console.warn("Aviso actualizando departamento en Firestore:", err);
    }
  }

  return {
    exito: true,
    departamento: updatedDeptObj,
    listaDepartamentos: updatedDepts,
    departamentosActualizados: updatedDepts,
    listaResponsables: updatedResps,
    responsablesActualizados: updatedResps
  };
}

/**
 * Buscador inteligente de departamentos:
 * - Insensible a acentos/diacríticos («Administración» == «Administracion»)
 * - Insensible a mayúsculas y minúsculas
 * - Coincidencias parciales con pocas letras, múltiples palabras o iniciales
 * - Ordenado por relevancia (coincidencia exacta -> inicio de nombre -> inicio de palabra -> coincidencia parcial)
 */
export function buscarDepartamentosInteligente(
  departamentos: Departamento[] = [],
  query: string | undefined | null
): Departamento[] {
  const { deduplicated } = deduplicateDepartamentosList(departamentos);
  const activeDepts = deduplicated.filter((d) => d && d.nombre && d.activo !== false);
  const normQuery = normalizeTextToken(query).replace(/\s+/g, " ");
  if (!normQuery) {
    return [...activeDepts].sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  }

  const canonicalQuery = getCanonicalDepartamentoKey(normQuery);
  const queryTokens = normQuery.split(/[\s,.;/()-]+/).filter(Boolean);

  const scored: Array<{ dept: Departamento; score: number }> = [];

  for (const dept of activeDepts) {
    const normName = normalizeTextToken(dept.nombre).replace(/\s+/g, " ");
    const canonicalName = getCanonicalDepartamentoKey(dept.nombre);
    if (!normName) continue;

    // Incluir sinónimos ortográficos asociados al departamento canónico para encontrar "cirugia" -> "Cirujia", "adolescente" -> "Consulta Adolecentes", etc.
    const aliasTerms: string[] = [];
    for (const [aliasKey, targetCanon] of Object.entries(CANONICAL_DEPARTAMENTO_ALIASES)) {
      if (targetCanon === canonicalName) {
        aliasTerms.push(aliasKey);
      }
    }
    const searchableCorpus = [normName, ...aliasTerms].join(" ");

    const nameWords = searchableCorpus.split(/[\s,.;/()-]+/).filter(Boolean);
    const primaryWords = normName.split(/[\s,.;/()-]+/).filter(Boolean);
    const initials = primaryWords.map((w) => w[0] || "").join("");

    const matchesExactCanonical = canonicalName === canonicalQuery;
    const matchesFullSubstring =
      normName.includes(normQuery) || searchableCorpus.includes(normQuery);
    const matchesAllTokens =
      queryTokens.length > 0 && queryTokens.every((tok) => searchableCorpus.includes(tok));
    const matchesInitials = normQuery.length >= 2 && initials.includes(normQuery);

    if (
      !matchesExactCanonical &&
      !matchesFullSubstring &&
      !matchesAllTokens &&
      !matchesInitials
    ) {
      continue;
    }

    let score = 10;
    if (normName === normQuery || matchesExactCanonical) {
      score = 100;
    } else if (normName.startsWith(normQuery) || aliasTerms.some((a) => a.startsWith(normQuery))) {
      score = 85;
    } else if (nameWords.some((w) => w.startsWith(normQuery))) {
      score = 70;
    } else if (
      queryTokens.length > 0 &&
      queryTokens.every((tok) => nameWords.some((w) => w.startsWith(tok)))
    ) {
      score = 55;
    } else if (matchesFullSubstring) {
      score = 40;
    } else if (matchesAllTokens) {
      score = 25;
    }

    scored.push({ dept, score });
  }

  return scored
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.dept.nombre.localeCompare(b.dept.nombre, "es");
    })
    .map((item) => item.dept);
}

export function getDefaultTiposConsumo(sedeId: string = DEFAULT_FARMACIA_ID): TipoConsumoConfig[] {
  return [
    {
      id: "tipo-interno",
      codigo: "INTERNO",
      nombre: "Interno",
      categoria: "Interno",
      descripcion: "Consumo realizado para uso dentro de la institución o entre sus departamentos internos.",
      requiereDestinoExterno: false,
      activo: true,
      sedeId,
      createdAt: 1700000000000
    },
    {
      id: "tipo-externo",
      codigo: "EXTERNO",
      nombre: "Externo",
      categoria: "Externo",
      descripcion: "Salida o entrega destinada a uso externo, operativo externo, centro receptor o apoyo interinstitucional.",
      requiereDestinoExterno: true,
      activo: true,
      sedeId,
      createdAt: 1700000001000
    }
  ];
}

export function getDefaultResponsables(sedeId: string = DEFAULT_FARMACIA_ID): ResponsableDepartamento[] {
  return [
    {
      id: "resp-iris-aybar",
      nombre: "Lic. Iris Aybar",
      cargo: "Encargada / Responsable Departamental",
      departamentoId: "dept-enfermeria",
      departamentoNombre: "Enfermería",
      sedeId,
      telefono: "",
      correo: "",
      permitirAsignacionEspecial: false,
      activo: true,
      createdAt: 1700000000000,
      creadoPor: "Sistema (Registro Inicial)"
    }
  ];
}

function getResponsablesStorageKey(sedeId?: string): string {
  const tenant = (sedeId || getActiveFarmaciaId() || DEFAULT_FARMACIA_ID).trim();
  return `consumos_responsables_${tenant}`;
}

function getTiposConsumoStorageKey(sedeId?: string): string {
  const tenant = (sedeId || getActiveFarmaciaId() || DEFAULT_FARMACIA_ID).trim();
  return `consumos_tipos_${tenant}`;
}

function getConsumosHistoryStorageKey(sedeId?: string): string {
  const tenant = (sedeId || getActiveFarmaciaId() || DEFAULT_FARMACIA_ID).trim();
  return `consumos_registros_${tenant}`;
}

/**
/**
 * Limpia cualquier propiedad undefined de un objeto ResponsableDepartamento
 * para que Firestore (setDoc) nunca falle con "Unsupported field value: undefined".
 */
export function sanitizeResponsableItem(
  r: ResponsableDepartamento,
  sedeId: string = DEFAULT_FARMACIA_ID
): ResponsableDepartamento {
  const isSub = Boolean(r.esSubalterno);
  const canonicalDeptName = formatDepartamentoNombre(r.departamentoNombre);
  const clean: ResponsableDepartamento = {
    id: String(r.id || `resp-${Date.now()}`),
    nombre: String(r.nombre || "").trim(),
    cargo: String(
      r.cargo || (isSub ? "Subalterno Departamental" : "Responsable del Departamento")
    ).trim(),
    departamentoId:
      r.departamentoId ||
      getCanonicalDepartamentoId(canonicalDeptName),
    departamentoNombre: canonicalDeptName,
    sedeId: r.sedeId || sedeId,
    telefono: String(r.telefono || "").trim(),
    correo: String(r.correo || "").trim(),
    esSubalterno: isSub,
    permitirAsignacionEspecial: Boolean(r.permitirAsignacionEspecial),
    activo: r.activo !== false,
    createdAt: Number(r.createdAt || 1700000000000),
    creadoPor: String(r.creadoPor || "Sistema")
  };
  if (isSub && r.responsableSuperiorId) {
    clean.responsableSuperiorId = String(r.responsableSuperiorId);
  }
  if (isSub && r.responsableSuperiorNombre) {
    clean.responsableSuperiorNombre = String(r.responsableSuperiorNombre);
  }
  if (r.updatedAt !== undefined && r.updatedAt !== null) {
    clean.updatedAt = Number(r.updatedAt);
  }
  return clean;
}

/**
 * Garantiza que "Lic. Iris Aybar" siempre exista en la lista de responsables de la sede
 * y que ningún elemento tenga campos undefined.
 */
export function ensureLicIrisAybarPresent(
  list: ResponsableDepartamento[],
  sedeId: string = DEFAULT_FARMACIA_ID
): ResponsableDepartamento[] {
  const sanitized = (Array.isArray(list) ? list : [])
    .filter((r) => r && String(r.nombre || "").trim().length > 0)
    .map((r) => sanitizeResponsableItem(r, sedeId));

  const hasIris = sanitized.some(
    (r) =>
      r.id === "resp-iris-aybar" ||
      normalizeTextToken(r.nombre) === normalizeTextToken("Lic. Iris Aybar")
  );
  if (hasIris) {
    return sanitized;
  }
  return [...getDefaultResponsables(sedeId).map((r) => sanitizeResponsableItem(r, sedeId)), ...sanitized];
}

/**
 * Fusiona dos listas de responsables (por ejemplo, Firestore y localStorage) sin perder
 * ningún responsable o subalterno agregado recientemente.
 */
export function mergeResponsablesLists(
  primaryList: ResponsableDepartamento[] = [],
  secondaryList: ResponsableDepartamento[] = [],
  sedeId: string = DEFAULT_FARMACIA_ID
): ResponsableDepartamento[] {
  const byKey = new Map<string, ResponsableDepartamento>();
  const idToKey = new Map<string, string>();

  const getSemanticKey = (r: ResponsableDepartamento): string => {
    const nameKey = normalizeTextToken(r.nombre);
    const deptKey = getCanonicalDepartamentoKey(r.departamentoNombre);
    return `${nameKey}::${deptKey}`;
  };

  const upsert = (raw: ResponsableDepartamento) => {
    if (!raw || !String(raw.nombre || "").trim()) return;
    const item = sanitizeResponsableItem(raw, sedeId);
    const semKey = getSemanticKey(item);
    const existingKeyById = idToKey.get(item.id);
    const targetKey = existingKeyById || (byKey.has(semKey) ? semKey : item.id);

    const existing = byKey.get(targetKey);
    if (!existing) {
      byKey.set(targetKey, item);
      idToKey.set(item.id, targetKey);
      byKey.set(semKey, item);
    } else {
      const existingTs = Number(existing.updatedAt || existing.createdAt || 0);
      const itemTs = Number(item.updatedAt || item.createdAt || 0);
      const winner = itemTs >= existingTs ? item : existing;
      byKey.set(targetKey, winner);
      idToKey.set(winner.id, targetKey);
      byKey.set(semKey, winner);
    }
  };

  for (const r of primaryList) upsert(r);
  for (const r of secondaryList) upsert(r);

  // Deduplicar referencias del Map conservando orden
  const uniqueMap = new Map<string, ResponsableDepartamento>();
  for (const val of byKey.values()) {
    const semKey = getSemanticKey(val);
    const prev = uniqueMap.get(semKey);
    if (!prev) {
      uniqueMap.set(semKey, val);
    } else {
      const prevTs = Number(prev.updatedAt || prev.createdAt || 0);
      const valTs = Number(val.updatedAt || val.createdAt || 0);
      if (valTs >= prevTs) {
        uniqueMap.set(semKey, val);
      }
    }
  }

  return ensureLicIrisAybarPresent(Array.from(uniqueMap.values()), sedeId);
}

export function ensureDefaultTiposConsumoPresent(
  list: TipoConsumoConfig[],
  sedeId: string = DEFAULT_FARMACIA_ID
): TipoConsumoConfig[] {
  const defaults = getDefaultTiposConsumo(sedeId);
  const result = [...(Array.isArray(list) ? list : [])];
  for (const def of defaults) {
    const exists = result.some(
      (t) =>
        t.id === def.id ||
        normalizeTextToken(t.codigo) === normalizeTextToken(def.codigo) ||
        normalizeTextToken(t.nombre) === normalizeTextToken(def.nombre)
    );
    if (!exists) {
      result.unshift(def);
    }
  }
  return result;
}

export function mergeTiposConsumoLists(
  primaryList: TipoConsumoConfig[] = [],
  secondaryList: TipoConsumoConfig[] = [],
  sedeId: string = DEFAULT_FARMACIA_ID
): TipoConsumoConfig[] {
  const map = new Map<string, TipoConsumoConfig>();
  for (const t of [...primaryList, ...secondaryList]) {
    if (!t || !String(t.nombre || "").trim()) continue;
    const key = normalizeTextToken(t.nombre);
    const prev = map.get(key);
    if (!prev) {
      map.set(key, t);
    } else {
      const prevTs = Number(prev.updatedAt || prev.createdAt || 0);
      const currTs = Number(t.updatedAt || t.createdAt || 0);
      if (currTs >= prevTs) {
        map.set(key, t);
      }
    }
  }
  return ensureDefaultTiposConsumoPresent(Array.from(map.values()), sedeId);
}

export function loadLocalResponsables(sedeId?: string): ResponsableDepartamento[] {
  const tenant = (sedeId || getActiveFarmaciaId() || DEFAULT_FARMACIA_ID).trim();
  if (typeof window === "undefined" || !window.localStorage) {
    return getDefaultResponsables(tenant);
  }
  try {
    const raw = localStorage.getItem(getResponsablesStorageKey(tenant));
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return ensureLicIrisAybarPresent(parsed, tenant);
      }
    }
  } catch {}
  const initial = getDefaultResponsables(tenant);
  try {
    localStorage.setItem(getResponsablesStorageKey(tenant), JSON.stringify(initial));
  } catch {}
  return initial;
}

export function saveLocalResponsables(
  list: ResponsableDepartamento[],
  sedeId?: string,
  dispatchEvent: boolean = true
): ResponsableDepartamento[] {
  const tenant = (sedeId || getActiveFarmaciaId() || DEFAULT_FARMACIA_ID).trim();
  const normalized = ensureLicIrisAybarPresent(list, tenant);
  if (typeof window !== "undefined" && window.localStorage) {
    try {
      localStorage.setItem(getResponsablesStorageKey(tenant), JSON.stringify(normalized));
      if (dispatchEvent) {
        window.dispatchEvent(new Event("consumos_config_updated"));
      }
    } catch {}
  }
  return normalized;
}

export function loadLocalTiposConsumo(sedeId?: string): TipoConsumoConfig[] {
  const tenant = (sedeId || getActiveFarmaciaId() || DEFAULT_FARMACIA_ID).trim();
  if (typeof window === "undefined" || !window.localStorage) {
    return getDefaultTiposConsumo(tenant);
  }
  try {
    const raw = localStorage.getItem(getTiposConsumoStorageKey(tenant));
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return ensureDefaultTiposConsumoPresent(parsed, tenant);
      }
    }
  } catch {}
  const initial = getDefaultTiposConsumo(tenant);
  try {
    localStorage.setItem(getTiposConsumoStorageKey(tenant), JSON.stringify(initial));
  } catch {}
  return initial;
}

export function saveLocalTiposConsumo(
  list: TipoConsumoConfig[],
  sedeId?: string,
  dispatchEvent: boolean = true
): TipoConsumoConfig[] {
  const tenant = (sedeId || getActiveFarmaciaId() || DEFAULT_FARMACIA_ID).trim();
  const normalized = ensureDefaultTiposConsumoPresent(list, tenant);
  if (typeof window !== "undefined" && window.localStorage) {
    try {
      localStorage.setItem(getTiposConsumoStorageKey(tenant), JSON.stringify(normalized));
      if (dispatchEvent) {
        window.dispatchEvent(new Event("consumos_config_updated"));
      }
    } catch {}
  }
  return normalized;
}

export function loadLocalConsumos(sedeId?: string): RegistroConsumo[] {
  const tenant = (sedeId || getActiveFarmaciaId() || DEFAULT_FARMACIA_ID).trim();
  if (typeof window === "undefined" || !window.localStorage) {
    return [];
  }
  try {
    const raw = localStorage.getItem(getConsumosHistoryStorageKey(tenant));
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
      }
    }
  } catch {}
  return [];
}

export function mergeConsumosLists(
  primary: RegistroConsumo[] = [],
  secondary: RegistroConsumo[] = []
): RegistroConsumo[] {
  const map = new Map<string, RegistroConsumo>();
  for (const item of [...(primary || []), ...(secondary || [])]) {
    if (!item || !item.id) continue;
    const prev = map.get(item.id);
    if (!prev) {
      map.set(item.id, item);
    } else {
      const prevNotes = prev.historialCorrecciones?.length || 0;
      const currNotes = item.historialCorrecciones?.length || 0;
      if (currNotes >= prevNotes) {
        map.set(item.id, item);
      }
    }
  }
  return Array.from(map.values()).sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
}

export function saveLocalConsumos(list: RegistroConsumo[], sedeId?: string): RegistroConsumo[] {
  const tenant = (sedeId || getActiveFarmaciaId() || DEFAULT_FARMACIA_ID).trim();
  const sorted = [...list].sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
  if (typeof window !== "undefined" && window.localStorage) {
    try {
      localStorage.setItem(getConsumosHistoryStorageKey(tenant), JSON.stringify(sorted));
      window.dispatchEvent(new Event("consumos_registros_updated"));
    } catch {
      try {
        localStorage.setItem(
          getConsumosHistoryStorageKey(tenant),
          JSON.stringify(sorted.slice(0, 300))
        );
        window.dispatchEvent(new Event("consumos_registros_updated"));
      } catch {}
    }
  }
  return sorted;
}

/**
 * Sincroniza configuración de responsables y tipos de consumo con Firestore y localStorage.
 * Garantiza que ningún campo undefined sea enviado a Firestore.
 */
export async function persistConsumosConfig(
  responsables: ResponsableDepartamento[],
  tiposConsumo: TipoConsumoConfig[],
  sedeId?: string
): Promise<void> {
  const tenant = (sedeId || getActiveFarmaciaId() || DEFAULT_FARMACIA_ID).trim();
  const cleanResp = saveLocalResponsables(responsables, tenant, true);
  const cleanTipos = saveLocalTiposConsumo(tiposConsumo, tenant, true);

  const canSyncFirestore = typeof window !== "undefined" && window.location.protocol !== "file:";
  if (canSyncFirestore) {
    try {
      const firestoreSafeResp = JSON.parse(JSON.stringify(cleanResp));
      const firestoreSafeTipos = JSON.parse(JSON.stringify(cleanTipos));
      await withFirestoreTimeout(
        setDoc(
          tenantDoc("configuracion", "consumos_config", tenant),
          {
            responsables: firestoreSafeResp,
            tiposConsumo: firestoreSafeTipos,
            updatedAt: Date.now()
          },
          { merge: true }
        ),
        2500
      );
    } catch (err) {
      console.warn("Aviso al sincronizar configuración de consumos en Firestore (respaldo local activo):", err);
    }
  }
}

export function getResponsablesTitularesPorDepartamento(
  responsables: ResponsableDepartamento[],
  departamentoNombre: string
): ResponsableDepartamento[] {
  const deptNorm = getCanonicalDepartamentoKey(departamentoNombre);
  if (!deptNorm) return [];
  return responsables
    .filter(
      (r) =>
        r.activo !== false &&
        !r.esSubalterno &&
        getCanonicalDepartamentoKey(r.departamentoNombre) === deptNorm
    )
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
}

/**
 * Obtiene únicamente al responsable asignado a un departamento y sus subalternos activos,
 * ordenando primero al responsable titular y después a sus subalternos.
 * No incluye responsables ni subalternos pertenecientes a otros departamentos.
 */
export function getPersonalPorDepartamento(
  responsables: ResponsableDepartamento[],
  departamentoNombre: string
): ResponsableDepartamento[] {
  const deptNorm = getCanonicalDepartamentoKey(departamentoNombre);
  if (!deptNorm) return [];
  return responsables
    .filter(
      (r) =>
        r.activo !== false &&
        getCanonicalDepartamentoKey(r.departamentoNombre) === deptNorm
    )
    .sort((a, b) => {
      const aSub = a.esSubalterno ? 1 : 0;
      const bSub = b.esSubalterno ? 1 : 0;
      if (aSub !== bSub) return aSub - bSub;
      return a.nombre.localeCompare(b.nombre, "es");
    });
}

/**
 * Registra un nuevo responsable o subalterno rápidamente desde el botón "Nuevo" en Consumos, Pedidos o Configuración
 */
export async function registrarNuevoResponsableRapido(params: {
  nombre: string;
  departamentoNombre: string;
  departamentoId?: string;
  cargo?: string;
  telefono?: string;
  correo?: string;
  esSubalterno?: boolean;
  responsableSuperiorId?: string;
  responsableSuperiorNombre?: string;
  sedeId?: string;
  creadoPor?: string;
  existingResponsables?: ResponsableDepartamento[];
}): Promise<{ exito: boolean; responsable?: ResponsableDepartamento; listaActualizada: ResponsableDepartamento[]; error?: string }> {
  const tenant = (params.sedeId || getActiveFarmaciaId() || DEFAULT_FARMACIA_ID).trim();
  const cleanName = String(params.nombre || "").trim();
  const cleanDept = String(params.departamentoNombre || "").trim();
  const isSubalterno = Boolean(params.esSubalterno);

  const localStoredList = loadLocalResponsables(tenant);
  const currentList = params.existingResponsables
    ? mergeResponsablesLists(params.existingResponsables, localStoredList, tenant)
    : localStoredList;

  if (!cleanName) {
    return {
      exito: false,
      listaActualizada: currentList,
      error: isSubalterno
        ? "El nombre del subalterno es obligatorio."
        : "El nombre del responsable es obligatorio."
    };
  }

  if (!cleanDept) {
    return {
      exito: false,
      listaActualizada: currentList,
      error: "Debe seleccionar un departamento para asociar al personal."
    };
  }

  const titularesDept = getResponsablesTitularesPorDepartamento(currentList, cleanDept);

  let resolvedSuperiorId: string | undefined = undefined;
  let resolvedSuperiorNombre: string | undefined = undefined;

  if (isSubalterno) {
    const chosenSuperior =
      (params.responsableSuperiorId
        ? titularesDept.find((t) => t.id === params.responsableSuperiorId)
        : undefined) || titularesDept[0];

    if (chosenSuperior) {
      resolvedSuperiorId = chosenSuperior.id;
      resolvedSuperiorNombre = chosenSuperior.nombre;
    } else if (params.responsableSuperiorNombre) {
      resolvedSuperiorId = params.responsableSuperiorId;
      resolvedSuperiorNombre = params.responsableSuperiorNombre;
    }
  }

  const duplicate = currentList.find(
    (r) =>
      normalizeTextToken(r.nombre) === normalizeTextToken(cleanName) &&
      getCanonicalDepartamentoKey(r.departamentoNombre) === getCanonicalDepartamentoKey(cleanDept)
  );

  if (duplicate) {
    if (!duplicate.activo) {
      const reactivatedObj = sanitizeResponsableItem(
        {
          ...duplicate,
          activo: true,
          esSubalterno: isSubalterno,
          responsableSuperiorId: isSubalterno ? resolvedSuperiorId : undefined,
          responsableSuperiorNombre: isSubalterno ? resolvedSuperiorNombre : undefined,
          cargo: params.cargo?.trim() || duplicate.cargo,
          updatedAt: Date.now()
        },
        tenant
      );
      const reactivated = currentList.map((r) =>
        r.id === duplicate.id ? reactivatedObj : r
      );
      await persistConsumosConfig(reactivated, loadLocalTiposConsumo(tenant), tenant);
      return {
        exito: true,
        responsable: reactivatedObj,
        listaActualizada: reactivated
      };
    }
    return {
      exito: false,
      responsable: duplicate,
      listaActualizada: currentList,
      error: `La persona "${cleanName}" ya está registrada en el departamento "${formatDepartamentoNombre(cleanDept)}".`
    };
  }

  const defaultCargo = isSubalterno
    ? "Subalterno Departamental"
    : "Responsable del Departamento";

  const nowTs = Date.now();
  const canonicalDept = formatDepartamentoNombre(cleanDept);
  const newResp = sanitizeResponsableItem(
    {
      id: `resp-${normalizeTextToken(cleanName).replace(/[^a-z0-9]/g, "-")}-${nowTs.toString(36)}`,
      nombre: cleanName,
      cargo: (params.cargo || defaultCargo).trim(),
      departamentoId:
        params.departamentoId ||
        getCanonicalDepartamentoId(canonicalDept),
      departamentoNombre: canonicalDept,
      sedeId: tenant,
      telefono: (params.telefono || "").trim(),
      correo: (params.correo || "").trim(),
      esSubalterno: isSubalterno,
      responsableSuperiorId: isSubalterno ? resolvedSuperiorId : undefined,
      responsableSuperiorNombre: isSubalterno ? resolvedSuperiorNombre : undefined,
      permitirAsignacionEspecial: false,
      activo: true,
      createdAt: nowTs,
      updatedAt: nowTs,
      creadoPor: params.creadoPor || "Sistema"
    },
    tenant
  );

  // Si se acaba de registrar un Responsable titular y en ese departamento ya había subalternos sin responsable asociado, vincularlos automáticamente
  const nextList = [...currentList, newResp].map((r) => {
    if (
      !isSubalterno &&
      r.esSubalterno &&
      getCanonicalDepartamentoKey(r.departamentoNombre) === getCanonicalDepartamentoKey(cleanDept) &&
      !r.responsableSuperiorId
    ) {
      return sanitizeResponsableItem(
        {
          ...r,
          responsableSuperiorId: newResp.id,
          responsableSuperiorNombre: newResp.nombre,
          updatedAt: nowTs
        },
        tenant
      );
    }
    return sanitizeResponsableItem(r, tenant);
  });

  await persistConsumosConfig(nextList, loadLocalTiposConsumo(tenant), tenant);

  return {
    exito: true,
    responsable: newResp,
    listaActualizada: nextList
  };
}

/**
 * Verifica si un responsable pertenece al departamento seleccionado o si tiene autorización especial.
 */
export function validarRelacionResponsableDepartamento(params: {
  responsable: ResponsableDepartamento | null | undefined;
  departamentoNombre: string;
  esAdmin?: boolean;
  asignacionEspecialAdmin?: boolean;
}): { valido: boolean; requiereConfirmacionEspecial?: boolean; mensaje?: string } {
  const { responsable, departamentoNombre, esAdmin, asignacionEspecialAdmin } = params;

  if (!responsable) {
    return { valido: false, mensaje: "Debe seleccionar un responsable del departamento." };
  }

  if (!responsable.activo) {
    return {
      valido: false,
      mensaje: `El responsable "${responsable.nombre}" se encuentra inactivo en Configuración.`
    };
  }

  const cleanTargetDept = getCanonicalDepartamentoKey(departamentoNombre);
  const cleanRespDept = getCanonicalDepartamentoKey(responsable.departamentoNombre);

  if (!cleanTargetDept) {
    return { valido: false, mensaje: "Debe seleccionar un departamento destinatario." };
  }

  // Coincidencia directa canónica o entre "Farmacia" y "Farmacia Clínica"
  const sameDept =
    cleanRespDept === cleanTargetDept ||
    (cleanRespDept.includes("farmacia") && cleanTargetDept.includes("farmacia")) ||
    (cleanRespDept.includes("emergencia") && cleanTargetDept.includes("urgencia")) ||
    (cleanRespDept.includes("urgencia") && cleanTargetDept.includes("emergencia"));

  if (sameDept) {
    return { valido: true };
  }

  if (responsable.permitirAsignacionEspecial || (esAdmin && asignacionEspecialAdmin)) {
    return { valido: true };
  }

  return {
    valido: false,
    requiereConfirmacionEspecial: Boolean(esAdmin),
    mensaje: `El responsable "${responsable.nombre}" está asignado al departamento "${responsable.departamentoNombre}" y no a "${departamentoNombre}".${
      esAdmin
        ? " Como Administrador, puede activar la casilla de asignación especial o cambiar el responsable."
        : " Seleccione un responsable de este departamento o registre uno con el botón «Nuevo»."
    }`
  };
}

export interface ValidacionConsumoInput {
  sedeId: string;
  departamentoNombre: string;
  responsable: ResponsableDepartamento | null | undefined;
  tipoConsumo: TipoConsumoConfig | null | undefined;
  destinoExternoInstitucion?: string;
  destinoExternoPersona?: string;
  items: ConsumoItem[];
  productosInventario: Producto[];
  esAdmin?: boolean;
  asignacionEspecialAdmin?: boolean;
  validarExistenciasInventario?: boolean;
}

export interface ValidacionConsumoResult {
  valido: boolean;
  errores: string[];
}

/**
 * Valida integralmente una operación de consumo antes de su confirmación.
 * Comprueba: sede, departamento, relación responsable-departamento, tipo de consumo
 * (incluyendo campos de destino externo si es Externo) y disponibilidad real de stock por lote.
 */
export function validateConsumoOperation(input: ValidacionConsumoInput): ValidacionConsumoResult {
  const errores: string[] = [];

  if (!String(input.sedeId || "").trim()) {
    errores.push("La sede de la operación es obligatoria.");
  }

  if (!String(input.departamentoNombre || "").trim()) {
    errores.push("Debe seleccionar el departamento destinatario del consumo.");
  }

  const relCheck = validarRelacionResponsableDepartamento({
    responsable: input.responsable,
    departamentoNombre: input.departamentoNombre,
    esAdmin: input.esAdmin,
    asignacionEspecialAdmin: input.asignacionEspecialAdmin
  });

  if (!relCheck.valido && relCheck.mensaje) {
    errores.push(relCheck.mensaje);
  }

  if (!input.tipoConsumo) {
    errores.push("Debe seleccionar el tipo de consumo (Interno o Externo).");
  } else if (!input.tipoConsumo.activo) {
    errores.push(`El tipo de consumo "${input.tipoConsumo.nombre}" se encuentra inactivo.`);
  } else if (
    input.tipoConsumo.categoria === "Externo" ||
    input.tipoConsumo.requiereDestinoExterno
  ) {
    const destInst = String(input.destinoExternoInstitucion || "").trim();
    const destPers = String(input.destinoExternoPersona || "").trim();
    if (!destInst && !destPers) {
      errores.push(
        "Para un Consumo Externo debe especificar la institución/destino externo o la persona receptora externa."
      );
    }
  }

  if (!Array.isArray(input.items) || input.items.length === 0) {
    errores.push("Debe agregar al menos un producto o insumo al consumo.");
  } else {
    // Acumular cantidades por producto + lote para evitar que dos filas del mismo lote superen el stock
    const lotAccumulator = new Map<
      string,
      {
        productoCodigo: string;
        productoNombre: string;
        loteId: string;
        numeroLote: string;
        totalCantidad: number;
      }
    >();

    for (const item of input.items) {
      const qty = Number(item.cantidadEntregada || 0);
      if (!Number.isFinite(qty) || qty <= 0) {
        errores.push(`La cantidad entregada para "${item.productoNombre}" debe ser mayor que cero.`);
        continue;
      }
      if (!item.productoCodigo) {
        errores.push("Se encontró un ítem sin código de producto válido.");
        continue;
      }
      if (!item.loteId) {
        errores.push(`Debe seleccionar un lote válido para "${item.productoNombre}".`);
        continue;
      }

      const key = `${item.productoCodigo}::${item.loteId}`;
      const prev = lotAccumulator.get(key);
      if (prev) {
        prev.totalCantidad += qty;
      } else {
        lotAccumulator.set(key, {
          productoCodigo: item.productoCodigo,
          productoNombre: item.productoNombre,
          loteId: item.loteId,
          numeroLote: item.numeroLote,
          totalCantidad: qty
        });
      }
    }

    if (input.validarExistenciasInventario !== false) {
      for (const entry of lotAccumulator.values()) {
        const prod = input.productosInventario.find((p) => p.codigo === entry.productoCodigo);
        if (!prod) {
          errores.push(`El producto "${entry.productoNombre}" (${entry.productoCodigo}) no existe en el inventario.`);
          continue;
        }
        const lot = (prod.lotes || []).find((l) => l.id === entry.loteId);
        if (!lot) {
          errores.push(
            `El lote "${entry.numeroLote}" del producto "${entry.productoNombre}" no existe en el inventario.`
          );
          continue;
        }
        const stockSistema = Number(lot.cantidad || 0);
        const stockFisico = getEffectivePhysicalStock(lot);
        const disponibleReal = Math.min(stockSistema, stockFisico);

        if (entry.totalCantidad > stockSistema || entry.totalCantidad > stockFisico) {
          errores.push(
            `Stock insuficiente para "${entry.productoNombre}" (Lote ${lot.numeroLote}). Solicitado: ${entry.totalCantidad} und. | Disponible: ${disponibleReal} und. (Sistema: ${stockSistema} / Físico: ${stockFisico}).`
          );
        }
      }
    }
  }

  return {
    valido: errores.length === 0,
    errores
  };
}

/**
 * Calcula la existencia física efectiva de un lote.
 * Si un lote tiene `cantidad > 0` pero `cantidadF === 0` y no ha sido marcado como `articuloAjustado`,
 * significa que aún no ha pasado por un conteo físico separado y su stock disponible equivale al del sistema.
 */
export function getEffectivePhysicalStock(lot: {
  cantidad?: number;
  cantidadF?: number;
  articuloAjustado?: boolean;
} | null | undefined): number {
  if (!lot) return 0;
  const sis = Number(lot.cantidad || 0);
  if (lot.cantidadF === undefined || lot.cantidadF === null) return sis;
  const fis = Number(lot.cantidadF);
  if (fis === 0 && sis > 0 && !lot.articuloAjustado) {
    return sis;
  }
  return fis;
}

export function getEffectiveLotAvailableStock(lot: {
  cantidad?: number;
  cantidadF?: number;
  articuloAjustado?: boolean;
} | null | undefined): number {
  if (!lot) return 0;
  const sis = Number(lot.cantidad || 0);
  const fis = getEffectivePhysicalStock(lot);
  return Math.max(0, Math.min(sis, fis));
}

/**
 * Genera el próximo número correlativo de operación de consumo (ej. CON-00001)
 */
export function generarSiguienteNumeroConsumo(existentes: RegistroConsumo[]): string {
  const maxNum = (existentes || []).reduce((maxAcc, c) => {
    const match = String(c.numeroOperacion || "").match(/(\d+)/);
    const num = match ? parseInt(match[1], 10) : 0;
    return num > maxAcc ? num : maxAcc;
  }, 0);
  return `CON-${String(maxNum + 1).padStart(5, "0")}`;
}

/**
 * Construye una huella única (fingerprint) de la operación para prevenir registros duplicados
 * por doble clic o envíos simultáneos idénticos.
 */
export function buildConsumoFingerprint(params: {
  sedeId: string;
  departamentoNombre: string;
  responsableId: string;
  tipoConsumoId: string;
  origenOperacion: string;
  pedidoReferenciaId?: string;
  items: ConsumoItem[];
}): string {
  const itemsSig = [...params.items]
    .map((it) => `${it.productoCodigo}:${it.loteId}:${it.cantidadEntregada}`)
    .sort()
    .join("|");
  return [
    normalizeTextToken(params.sedeId),
    normalizeTextToken(params.departamentoNombre),
    normalizeTextToken(params.responsableId),
    normalizeTextToken(params.tipoConsumoId),
    params.origenOperacion,
    params.pedidoReferenciaId || "directo",
    itemsSig
  ].join("::");
}

// Candado en memoria contra ejecuciones simultáneas de la misma huella
const activeConsumoLocks = new Set<string>();

/**
 * Procesador atómico en memoria (utilizado en modo local/offline y en la batería de pruebas automatizadas).
 * Verifica bloqueo de concurrencia, duplicados por pedido o huella reciente, valida stock,
 * descuenta inventario cuando `descontarInventario !== false`, genera movimientos de salida y registra el consumo.
 */
export function procesarConsumoEnMemoria(params: {
  sedeId: string;
  sedeNombre: string;
  fecha?: string;
  hora?: string;
  periodo?: string;
  departamentoId?: string;
  departamentoNombre: string;
  responsable: ResponsableDepartamento;
  asignacionEspecialAdmin?: boolean;
  tipoConsumo: TipoConsumoConfig;
  destinoExternoInstitucion?: string;
  destinoExternoPersona?: string;
  destinoExternoDocumento?: string;
  catalogId: string;
  catalogNombre?: string;
  items: ConsumoItem[];
  observaciones?: string;
  usuarioRegistro: string;
  usuarioRegistroId?: string;
  rolUsuarioRegistro?: string;
  esAdmin?: boolean;
  origenOperacion?: "DIRECTO" | "PEDIDO_ALMACEN" | "SOLICITUD_ORDEN";
  pedidoReferenciaId?: string;
  numeroPedidoReferencia?: string;
  descontarInventario?: boolean;
  productosActuales: Producto[];
  consumosActuales: RegistroConsumo[];
  movimientosActuales?: Movimiento[];
}): {
  exito: boolean;
  error?: string;
  errores?: string[];
  consumo?: RegistroConsumo;
  productosActualizados: Producto[];
  consumosActualizados: RegistroConsumo[];
  movimientosGenerados: Movimiento[];
} {
  const origen = params.origenOperacion || "DIRECTO";
  const descontar = params.descontarInventario !== false;

  const fingerprint = buildConsumoFingerprint({
    sedeId: params.sedeId,
    departamentoNombre: params.departamentoNombre,
    responsableId: params.responsable?.id || "",
    tipoConsumoId: params.tipoConsumo?.id || "",
    origenOperacion: origen,
    pedidoReferenciaId: params.pedidoReferenciaId,
    items: params.items || []
  });

  if (activeConsumoLocks.has(fingerprint)) {
    return {
      exito: false,
      error: "Operación en curso: ya se está procesando este mismo consumo.",
      errores: ["Operación en curso: ya se está procesando este mismo consumo."],
      productosActualizados: params.productosActuales,
      consumosActualizados: params.consumosActuales,
      movimientosGenerados: []
    };
  }

  activeConsumoLocks.add(fingerprint);
  try {
    // 1. Si proviene de un pedido/solicitud con ID de referencia, verificar que no se haya registrado ya
    if (params.pedidoReferenciaId) {
      const existingFromOrder = params.consumosActuales.find(
        (c) => c.pedidoReferenciaId === params.pedidoReferenciaId
      );
      if (existingFromOrder) {
        return {
          exito: false,
          error: `El pedido ${params.numeroPedidoReferencia || params.pedidoReferenciaId} ya generó el consumo ${existingFromOrder.numeroOperacion}.`,
          errores: [
            `El pedido ${params.numeroPedidoReferencia || params.pedidoReferenciaId} ya generó el consumo ${existingFromOrder.numeroOperacion}.`
          ],
          consumo: existingFromOrder,
          productosActualizados: params.productosActuales,
          consumosActualizados: params.consumosActuales,
          movimientosGenerados: []
        };
      }
    }

    // 1b. Prevenir doble clic / envío simultáneo con la misma huella en los últimos 8 segundos
    const nowCheckTs = Date.now();
    const recentDuplicate = params.consumosActuales.find(
      (c) => c.fingerprint === fingerprint && Math.abs(nowCheckTs - Number(c.timestamp || 0)) < 8000
    );
    if (recentDuplicate) {
      return {
        exito: false,
        error: `Operación duplicada detectada (${recentDuplicate.numeroOperacion}). Este consumo ya fue registrado hace unos instantes.`,
        errores: [
          `Operación duplicada detectada (${recentDuplicate.numeroOperacion}). Este consumo ya fue registrado hace unos instantes.`
        ],
        consumo: recentDuplicate,
        productosActualizados: params.productosActuales,
        consumosActualizados: params.consumosActuales,
        movimientosGenerados: []
      };
    }

    // 2. Validar reglas de negocio y stock
    const validation = validateConsumoOperation({
      sedeId: params.sedeId,
      departamentoNombre: params.departamentoNombre,
      responsable: params.responsable,
      tipoConsumo: params.tipoConsumo,
      destinoExternoInstitucion: params.destinoExternoInstitucion,
      destinoExternoPersona: params.destinoExternoPersona,
      items: params.items,
      productosInventario: params.productosActuales,
      esAdmin: params.esAdmin,
      asignacionEspecialAdmin: params.asignacionEspecialAdmin,
      validarExistenciasInventario: descontar
    });

    if (!validation.valido) {
      return {
        exito: false,
        error: validation.errores[0],
        errores: validation.errores,
        productosActualizados: params.productosActuales,
        consumosActualizados: params.consumosActuales,
        movimientosGenerados: []
      };
    }

    const now = new Date();
    const nowTs = now.getTime();
    const fecha = params.fecha || now.toLocaleDateString("en-CA");
    const hora = params.hora || now.toLocaleTimeString("es-DO", { hour12: false }).slice(0, 5);
    const numeroOperacion = generarSiguienteNumeroConsumo(params.consumosActuales);
    const consumoId = `con-${nowTs}-${Math.random().toString(36).slice(2, 7)}`;

    // 3. Clonar y descontar inventario si corresponde
    const movimientosGenerados: Movimiento[] = [];
    const productosActualizados: Producto[] = params.productosActuales.map((prod) => ({
      ...prod,
      lotes: (prod.lotes || []).map((l) => ({ ...l }))
    }));

    const itemsNormalizados: ConsumoItem[] = params.items.map((it, idx) => {
      const qty = Number(it.cantidadEntregada || 0);
      const price = Number(it.precioUnitario || 0);
      return {
        ...it,
        id: it.id || `citem-${nowTs}-${idx}`,
        cantidadEntregada: qty,
        precioUnitario: price,
        subtotal: Number((qty * price).toFixed(2))
      };
    });

    if (descontar) {
      for (const item of itemsNormalizados) {
        const targetProd = productosActualizados.find((p) => p.codigo === item.productoCodigo);
        if (!targetProd) {
          throw new Error(`Producto ${item.productoCodigo} no encontrado al descontar stock.`);
        }
        const targetLot = targetProd.lotes.find((l) => l.id === item.loteId);
        if (!targetLot) {
          throw new Error(`Lote ${item.numeroLote} no encontrado al descontar stock.`);
        }
        const sis = Number(targetLot.cantidad || 0);
        const fis = getEffectivePhysicalStock(targetLot);
        if (item.cantidadEntregada > sis || item.cantidadEntregada > fis) {
          throw new Error(`Stock insuficiente en lote ${targetLot.numeroLote} de ${targetProd.nombre}.`);
        }
        targetLot.cantidad = sis - item.cantidadEntregada;
        targetLot.cantidadF = Math.max(0, fis - item.cantidadEntregada);
        targetProd.verificado = false;
        targetProd.updatedAt = nowTs;

        const movId = `mov-con-${item.productoCodigo}-${nowTs}-${Math.random().toString(36).slice(2, 6)}`;
        movimientosGenerados.push({
          id: movId,
          productoCodigo: item.productoCodigo,
          productoNombre: item.productoNombre,
          descripcion: item.descripcion || targetProd.descripcion,
          lote: item.numeroLote,
          loteFisico: item.loteFisico || targetLot.loteFisico,
          cantidad: item.cantidadEntregada,
          cantidadF: item.cantidadEntregada,
          fechaVencimiento: item.fechaVencimiento || targetLot.fechaVencimiento,
          precio: item.precioUnitario,
          tipoMovimiento: "Salida",
          usuario: params.usuarioRegistro,
          fecha: now.toISOString(),
          timestamp: nowTs,
          catalogId: item.catalogId || params.catalogId,
          consumoId,
          numeroOperacionConsumo: numeroOperacion,
          departamentoDestino: params.departamentoNombre,
          responsableDestino: params.responsable.nombre,
          tipoConsumo: params.tipoConsumo.nombre
        });
      }
    }

    const uniqueProds = new Set(itemsNormalizados.map((i) => i.productoCodigo)).size;
    const totalUnidades = itemsNormalizados.reduce((acc, i) => acc + Number(i.cantidadEntregada || 0), 0);
    const costoTotalEstimado = Number(
      itemsNormalizados.reduce((acc, i) => acc + Number(i.subtotal || 0), 0).toFixed(2)
    );

    const nuevoConsumo: RegistroConsumo = {
      id: consumoId,
      numeroOperacion,
      sedeId: params.sedeId,
      sedeNombre: params.sedeNombre,
      fecha,
      hora,
      timestamp: nowTs,
      periodo: params.periodo,
      departamentoId: params.departamentoId,
      departamentoNombre: params.departamentoNombre,
      responsableId: params.responsable.id,
      responsableNombre: params.responsable.nombre,
      responsableCargo: params.responsable.cargo,
      asignacionEspecialAdmin: Boolean(params.asignacionEspecialAdmin),
      tipoConsumoId: params.tipoConsumo.id,
      tipoConsumoNombre: params.tipoConsumo.nombre,
      categoriaConsumo: params.tipoConsumo.categoria,
      destinoExternoInstitucion: params.destinoExternoInstitucion?.trim() || undefined,
      destinoExternoPersona: params.destinoExternoPersona?.trim() || undefined,
      destinoExternoDocumento: params.destinoExternoDocumento?.trim() || undefined,
      catalogId: params.catalogId,
      catalogNombre: params.catalogNombre,
      items: itemsNormalizados,
      totalProductos: uniqueProds,
      totalUnidades,
      costoTotalEstimado,
      observaciones: params.observaciones?.trim() || undefined,
      usuarioRegistro: params.usuarioRegistro,
      usuarioRegistroId: params.usuarioRegistroId,
      rolUsuarioRegistro: params.rolUsuarioRegistro,
      origenOperacion: origen,
      pedidoReferenciaId: params.pedidoReferenciaId,
      numeroPedidoReferencia: params.numeroPedidoReferencia,
      movimientoIds: movimientosGenerados.map((m) => m.id),
      fingerprint,
      estado: "CONFIRMADO"
    };

    const consumosActualizados = [nuevoConsumo, ...params.consumosActuales];

    return {
      exito: true,
      consumo: nuevoConsumo,
      productosActualizados,
      consumosActualizados,
      movimientosGenerados
    };
  } finally {
    activeConsumoLocks.delete(fingerprint);
  }
}

/**
 * Registra un consumo de manera atómica en Firestore y/o localStorage.
 * Cuando `descontarInventario === true` (registro directo desde el módulo Consumos),
 * realiza una transacción Firestore verificando el stock real en el servidor, descontando los lotes,
 * guardando los movimientos de salida y creando el documento en `consumos`.
 * Cuando `descontarInventario === false` (integración desde Pedidos/Solicitudes que ya descontaron stock
 * en su propia transacción), registra el consumo vinculado sin descontar dos veces.
 */
export async function registrarConsumoAtomico(params: {
  sedeId?: string;
  sedeNombre: string;
  fecha?: string;
  hora?: string;
  periodo?: string;
  departamentoId?: string;
  departamentoNombre: string;
  responsable: ResponsableDepartamento;
  asignacionEspecialAdmin?: boolean;
  tipoConsumo: TipoConsumoConfig;
  destinoExternoInstitucion?: string;
  destinoExternoPersona?: string;
  destinoExternoDocumento?: string;
  catalogId: string;
  catalogNombre?: string;
  items: ConsumoItem[];
  observaciones?: string;
  usuarioRegistro: string;
  usuarioRegistroId?: string;
  rolUsuarioRegistro?: string;
  esAdmin?: boolean;
  origenOperacion?: "DIRECTO" | "PEDIDO_ALMACEN" | "SOLICITUD_ORDEN";
  pedidoReferenciaId?: string;
  numeroPedidoReferencia?: string;
  descontarInventario?: boolean;
  productosActuales: Producto[];
  consumosActuales?: RegistroConsumo[];
}): Promise<{
  exito: boolean;
  error?: string;
  errores?: string[];
  consumo?: RegistroConsumo;
  productosActualizados?: Producto[];
}> {
  const tenant = (params.sedeId || getActiveFarmaciaId() || DEFAULT_FARMACIA_ID).trim();
  const existingConsumos = params.consumosActuales || loadLocalConsumos(tenant);
  const descontar = params.descontarInventario !== false;

  // 1. Validación previa y procesamiento en memoria
  const memResult = procesarConsumoEnMemoria({
    ...params,
    sedeId: tenant,
    consumosActuales: existingConsumos,
    descontarInventario: descontar
  });

  if (!memResult.exito || !memResult.consumo) {
    return {
      exito: false,
      error: memResult.error,
      errores: memResult.errores
    };
  }

  const syncLocalConsumoCache = () => {
    saveLocalConsumos(memResult.consumosActualizados, tenant);
    if (descontar && typeof window !== "undefined" && window.localStorage) {
      try {
        localStorage.setItem("offline_productos", JSON.stringify(memResult.productosActualizados));
        const rawMovs = localStorage.getItem("offline_movimientos");
        const movList: Movimiento[] = rawMovs ? JSON.parse(rawMovs) : [];
        const newIds = new Set(memResult.movimientosGenerados.map((m) => m.id));
        const mergedMovs = [
          ...memResult.movimientosGenerados,
          ...movList.filter((m) => m && !newIds.has(m.id))
        ].slice(0, 500);
        localStorage.setItem("offline_movimientos", JSON.stringify(mergedMovs));
        window.dispatchEvent(new Event("offline_productos_update"));
        window.dispatchEvent(new Event("offline_movimientos_update"));
      } catch {}
    }
  };

  const isLocalFileMode = typeof window !== "undefined" && window.location.protocol === "file:";

  if (isLocalFileMode) {
    syncLocalConsumoCache();
    return {
      exito: true,
      consumo: memResult.consumo,
      productosActualizados: memResult.productosActualizados
    };
  }

  // 2. Transacción en Firestore para garantizar atomicidad frente a solicitudes concurrentes
  const consumoDoc = memResult.consumo;
  const movimientos = memResult.movimientosGenerados;

  try {
    if (descontar) {
      const uniqueCodes = Array.from(new Set<string>(consumoDoc.items.map((it) => it.productoCodigo)));

      await withFirestoreTimeout(
        runTransaction(db, async (transaction) => {
          const prodSnaps = await Promise.all(
            uniqueCodes.map((code) =>
              transaction.get(tenantDoc("productos", code.replace(/\//g, "_"), tenant))
            )
          );

          const serverProdsMap = new Map<string, Producto>();
          prodSnaps.forEach((snap, idx) => {
            const code = uniqueCodes[idx];
            if (!snap.exists()) {
              throw new Error(`El producto "${code}" no existe en el servidor.`);
            }
            serverProdsMap.set(code, snap.data() as Producto);
          });

          // Verificar y descontar por cada ítem del consumo
          for (const item of consumoDoc.items) {
            const serverProd = serverProdsMap.get(item.productoCodigo);
            if (!serverProd) {
              throw new Error(`Producto "${item.productoNombre}" no encontrado en el servidor.`);
            }
            const targetLot = (serverProd.lotes || []).find((l) => l.id === item.loteId);
            if (!targetLot) {
              throw new Error(`Lote "${item.numeroLote}" de "${item.productoNombre}" no encontrado en el servidor.`);
            }
            const serverSis = Number(targetLot.cantidad || 0);
            const serverFis = getEffectivePhysicalStock(targetLot);
            const reqQty = Number(item.cantidadEntregada || 0);

            if (reqQty <= 0 || reqQty > serverSis || reqQty > serverFis) {
              throw new Error(
                `Stock insuficiente en el servidor para "${item.productoNombre}" (Lote ${item.numeroLote}). Solicitado: ${reqQty} und. | Disponible Sistema: ${serverSis} und. | Físico: ${serverFis} und.`
              );
            }

            targetLot.cantidad = serverSis - reqQty;
            targetLot.cantidadF = Math.max(0, serverFis - reqQty);
          }

          // Persistir productos actualizados
          for (const [code, updatedProd] of serverProdsMap.entries()) {
            const prodRef = tenantDoc("productos", code.replace(/\//g, "_"), tenant);
            transaction.set(prodRef, {
              ...updatedProd,
              verificado: false,
              updatedAt: consumoDoc.timestamp
            });
          }

          // Persistir movimientos de salida vinculados al consumo
          for (const mov of movimientos) {
            const movRef = tenantDoc("movimientos", mov.id, tenant);
            const cleanMov = JSON.parse(JSON.stringify(mov));
            transaction.set(movRef, cleanMov);
          }

          // Persistir registro de consumos dentro de la colección autorizada /configuracion/registro_consumos
          const regRef = tenantDoc("configuracion", "registro_consumos", tenant);
          const cleanConsumosList = JSON.parse(
            JSON.stringify(memResult.consumosActualizados.slice(0, 500))
          );
          transaction.set(
            regRef,
            {
              consumos: cleanConsumosList,
              updatedAt: consumoDoc.timestamp
            },
            { merge: true }
          );
        }),
        3500
      );
    } else {
      // El inventario ya fue descontado por la transacción del Pedido/Solicitud; solo guardamos el registro de consumo
      const regRef = tenantDoc("configuracion", "registro_consumos", tenant);
      const cleanConsumosList = JSON.parse(
        JSON.stringify(memResult.consumosActualizados.slice(0, 500))
      );
      await withFirestoreTimeout(
        setDoc(
          regRef,
          {
            consumos: cleanConsumosList,
            updatedAt: consumoDoc.timestamp
          },
          { merge: true }
        ),
        3000
      );
    }

    // Sincronizar copia local de consumos, productos y movimientos para respuesta inmediata en UI y reportes
    syncLocalConsumoCache();

    return {
      exito: true,
      consumo: consumoDoc,
      productosActualizados: memResult.productosActualizados
    };
  } catch (err: any) {
    const errMsg = String(err?.message || "");
    const errLower = errMsg.toLowerCase();
    const isFallbackEligibleError =
      err?.code === "permission-denied" ||
      err?.code === "resource-exhausted" ||
      err?.code === "unavailable" ||
      err?.code === "deadline-exceeded" ||
      err?.code === "failed-precondition" ||
      errMsg.includes("Missing or insufficient permissions") ||
      errLower.includes("quota") ||
      errLower.includes("cuota") ||
      errLower.includes("resource-exhausted") ||
      errLower.includes("exceeded");

    if (isFallbackEligibleError) {
      // Respaldo seguro en almacenamiento local si la cuota gratuita diaria de Firestore se agotó temporalmente o hay restricción de red/permisos
      console.warn(
        "Cuota de Firestore o conexión temporalmente limitada al registrar consumo; aplicando respaldo local sincronizado:",
        errMsg
      );
      saveLocalConsumos(memResult.consumosActualizados, tenant);
      if (descontar && typeof window !== "undefined" && window.localStorage) {
        try {
          localStorage.setItem("offline_productos", JSON.stringify(memResult.productosActualizados));
          const rawMovs = localStorage.getItem("offline_movimientos");
          const movList: Movimiento[] = rawMovs ? JSON.parse(rawMovs) : [];
          localStorage.setItem(
            "offline_movimientos",
            JSON.stringify([...memResult.movimientosGenerados, ...movList].slice(0, 500))
          );
          window.dispatchEvent(new Event("offline_productos_update"));
          window.dispatchEvent(new Event("offline_movimientos_update"));
        } catch {}
      }
      return {
        exito: true,
        consumo: consumoDoc,
        productosActualizados: memResult.productosActualizados
      };
    }

    console.error("Error en registrarConsumoAtomico:", err);
    return {
      exito: false,
      error: err?.message || "Error al confirmar el consumo en el servidor.",
      errores: [err?.message || "Error al confirmar el consumo en el servidor."]
    };
  }
}

/**
 * Registra una nota de corrección auditada sobre un consumo confirmado,
 * sin eliminar ni sobrescribir silenciosamente la operación original.
 */
export async function agregarNotaCorreccionConsumo(params: {
  consumoId: string;
  motivo: string;
  usuario: string;
  sedeId?: string;
  consumosActuales?: RegistroConsumo[];
}): Promise<{ exito: boolean; consumoActualizado?: RegistroConsumo; error?: string }> {
  const tenant = (params.sedeId || getActiveFarmaciaId() || DEFAULT_FARMACIA_ID).trim();
  const cleanMotivo = String(params.motivo || "").trim();
  if (!cleanMotivo) {
    return { exito: false, error: "Debe indicar el motivo documentado de la corrección o aclaración." };
  }

  const list = params.consumosActuales || loadLocalConsumos(tenant);
  const target = list.find((c) => c.id === params.consumoId);
  if (!target) {
    return { exito: false, error: "No se encontró el registro de consumo especificado." };
  }

  const now = new Date();
  const nuevaNota = {
    fecha: now.toLocaleDateString("en-CA"),
    hora: now.toLocaleTimeString("es-DO", { hour12: false }).slice(0, 5),
    usuario: params.usuario,
    motivo: cleanMotivo
  };

  const actualizado: RegistroConsumo = {
    ...target,
    estado: "CORREGIDO",
    historialCorrecciones: [...(target.historialCorrecciones || []), nuevaNota]
  };

  const nextList = list.map((c) => (c.id === params.consumoId ? actualizado : c));
  saveLocalConsumos(nextList, tenant);

  const canSyncFirestore = typeof window !== "undefined" && window.location.protocol !== "file:";
  if (canSyncFirestore) {
    try {
      const cleanConsumosList = JSON.parse(JSON.stringify(nextList.slice(0, 500)));
      await withFirestoreTimeout(
        setDoc(
          tenantDoc("configuracion", "registro_consumos", tenant),
          {
            consumos: cleanConsumosList,
            updatedAt: Date.now()
          },
          { merge: true }
        ),
        2500
      );
    } catch (err) {
      console.warn("Aviso al guardar nota de corrección en Firestore:", err);
    }
  }

  return { exito: true, consumoActualizado: actualizado };
}

export interface ResumenDepartamentoStats {
  departamentoNombre: string;
  totalOperaciones: number;
  totalUnidades: number;
  costoTotalEstimado: number;
  operacionesInternas: number;
  unidadesInternas: number;
  operacionesExternas: number;
  unidadesExternas: number;
  productosEntregados: Array<{
    productoCodigo: string;
    productoNombre: string;
    cantidadTotal: number;
    costoTotal: number;
    operacionesCount: number;
  }>;
  consumoPorResponsable: Array<{
    responsableId: string;
    responsableNombre: string;
    totalOperaciones: number;
    totalUnidades: number;
    costoTotal: number;
    ultimaEntrega: string;
  }>;
  historialCronologico: RegistroConsumo[];
}

/**
 * Calcula el resumen analítico de consumo por cada departamento y consolidado general
 * a partir de una lista filtrada de registros de consumo.
 */
export function calcularResumenPorDepartamento(
  consumos: RegistroConsumo[]
): {
  resumenDepartamentos: ResumenDepartamentoStats[];
  totalOperacionesGlobal: number;
  totalUnidadesGlobal: number;
  costoTotalGlobal: number;
  totalInternoUnidades: number;
  totalExternoUnidades: number;
  totalInternoOperaciones: number;
  totalExternoOperaciones: number;
} {
  const byDept = new Map<string, RegistroConsumo[]>();

  let totalOperacionesGlobal = 0;
  let totalUnidadesGlobal = 0;
  let costoTotalGlobal = 0;
  let totalInternoUnidades = 0;
  let totalExternoUnidades = 0;
  let totalInternoOperaciones = 0;
  let totalExternoOperaciones = 0;

  for (const con of consumos) {
    const rawDeptName = (con.departamentoNombre || "Sin Departamento").trim();
    const deptName =
      rawDeptName === "Sin Departamento"
        ? "Sin Departamento"
        : formatDepartamentoNombre(rawDeptName) || "Sin Departamento";
    if (!byDept.has(deptName)) {
      byDept.set(deptName, []);
    }
    byDept.get(deptName)!.push(con);

    totalOperacionesGlobal += 1;
    totalUnidadesGlobal += Number(con.totalUnidades || 0);
    costoTotalGlobal += Number(con.costoTotalEstimado || 0);

    if (con.categoriaConsumo === "Externo") {
      totalExternoOperaciones += 1;
      totalExternoUnidades += Number(con.totalUnidades || 0);
    } else {
      totalInternoOperaciones += 1;
      totalInternoUnidades += Number(con.totalUnidades || 0);
    }
  }

  const resumenDepartamentos: ResumenDepartamentoStats[] = [];

  for (const [departamentoNombre, registros] of byDept.entries()) {
    let totalUnidades = 0;
    let costoTotalEstimado = 0;
    let operacionesInternas = 0;
    let unidadesInternas = 0;
    let operacionesExternas = 0;
    let unidadesExternas = 0;

    const prodMap = new Map<
      string,
      {
        productoCodigo: string;
        productoNombre: string;
        cantidadTotal: number;
        costoTotal: number;
        operacionesSet: Set<string>;
      }
    >();

    const respMap = new Map<
      string,
      {
        responsableId: string;
        responsableNombre: string;
        totalOperaciones: number;
        totalUnidades: number;
        costoTotal: number;
        ultimaEntrega: string;
      }
    >();

    const sortedCronologico = [...registros].sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));

    for (const reg of sortedCronologico) {
      const regUnits = Number(reg.totalUnidades || 0);
      const regCost = Number(reg.costoTotalEstimado || 0);
      totalUnidades += regUnits;
      costoTotalEstimado += regCost;

      if (reg.categoriaConsumo === "Externo") {
        operacionesExternas += 1;
        unidadesExternas += regUnits;
      } else {
        operacionesInternas += 1;
        unidadesInternas += regUnits;
      }

      // Agrupar por responsable
      const respKey = normalizeTextToken(reg.responsableNombre || reg.responsableId || "Sin Responsable");
      const prevResp = respMap.get(respKey);
      if (prevResp) {
        prevResp.totalOperaciones += 1;
        prevResp.totalUnidades += regUnits;
        prevResp.costoTotal = Number((prevResp.costoTotal + regCost).toFixed(2));
        if (`${reg.fecha} ${reg.hora}` > prevResp.ultimaEntrega) {
          prevResp.ultimaEntrega = `${reg.fecha} ${reg.hora}`;
        }
      } else {
        respMap.set(respKey, {
          responsableId: reg.responsableId,
          responsableNombre: reg.responsableNombre || "Sin Responsable",
          totalOperaciones: 1,
          totalUnidades: regUnits,
          costoTotal: Number(regCost.toFixed(2)),
          ultimaEntrega: `${reg.fecha} ${reg.hora}`
        });
      }

      // Agrupar por producto
      for (const item of reg.items || []) {
        const prodKey = item.productoCodigo;
        const prevProd = prodMap.get(prodKey);
        const itemQty = Number(item.cantidadEntregada || 0);
        const itemSub = Number(item.subtotal || itemQty * Number(item.precioUnitario || 0));
        if (prevProd) {
          prevProd.cantidadTotal += itemQty;
          prevProd.costoTotal = Number((prevProd.costoTotal + itemSub).toFixed(2));
          prevProd.operacionesSet.add(reg.id);
        } else {
          prodMap.set(prodKey, {
            productoCodigo: item.productoCodigo,
            productoNombre: item.productoNombre,
            cantidadTotal: itemQty,
            costoTotal: Number(itemSub.toFixed(2)),
            operacionesSet: new Set([reg.id])
          });
        }
      }
    }

    resumenDepartamentos.push({
      departamentoNombre,
      totalOperaciones: registros.length,
      totalUnidades,
      costoTotalEstimado: Number(costoTotalEstimado.toFixed(2)),
      operacionesInternas,
      unidadesInternas,
      operacionesExternas,
      unidadesExternas,
      productosEntregados: Array.from(prodMap.values())
        .map((p) => ({
          productoCodigo: p.productoCodigo,
          productoNombre: p.productoNombre,
          cantidadTotal: p.cantidadTotal,
          costoTotal: p.costoTotal,
          operacionesCount: p.operacionesSet.size
        }))
        .sort((a, b) => b.cantidadTotal - a.cantidadTotal),
      consumoPorResponsable: Array.from(respMap.values()).sort(
        (a, b) => b.totalUnidades - a.totalUnidades
      ),
      historialCronologico: sortedCronologico
    });
  }

  resumenDepartamentos.sort((a, b) => b.totalUnidades - a.totalUnidades);

  return {
    resumenDepartamentos,
    totalOperacionesGlobal,
    totalUnidadesGlobal,
    costoTotalGlobal: Number(costoTotalGlobal.toFixed(2)),
    totalInternoUnidades,
    totalExternoUnidades,
    totalInternoOperaciones,
    totalExternoOperaciones
  };
}
