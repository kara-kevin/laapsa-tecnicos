/* LAAPSA Servicio Tecnico — multiuser PWA (static, Supabase direct).
 * Tables are now applied in Supabase (see ../supabase-schema.sql).
 * TEST MODE ("Probar sin cuenta"): the app works with NO Auth users
 * at all — everything is saved only locally (IndexedDB outbox) and
 * no Supabase insert/select is made. Test rows are marked testOnly
 * in the outbox so they are NEVER uploaded, even after login.
 * No password / service_role key is in this file. Auth is
 * email + password via Supabase Auth, anon/publishable key only.
 */
'use strict';
const CFG = window.LAAPSA_CONFIG || {};
const SUPABASE_URL = CFG.SUPABASE_URL;
const SUPABASE_ANON_KEY = CFG.SUPABASE_ANON_KEY;
const ZAFRA = CFG.ZAFRA || '2025-2026';
const BUCKET = CFG.STORAGE_BUCKET_ANOMALIES || 'anomaly-photos';
/* Sesión persistente (Kevin 20/12/2026): queda iniciada al cerrar y
 * abrir la APK/PWA; solo el botón Salir la cierra. */
const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
    storage: window.localStorage,
  },
});

/* ---------- Reference data (fallback when Supabase is empty/offline) ---------- */
const INGENIOS = [
  { name: 'San Rafael de Pucte', tandem: null, molinos: 6, tecnico: 'José Octavio Arcique' },
  { name: 'Ameca', tandem: null, molinos: 5, tecnico: 'Ramiro Martínez' },
  { name: 'Santa Rosalía la Chontalpa', tandem: null, molinos: 6, tecnico: '' },
  { name: 'El Naranjo', tandem: null, molinos: 6, tecnico: 'Enrique Alejandro Espinoza' },
  { name: 'San Nicolás', tandem: null, molinos: 5, tecnico: '' },
  { name: 'Pánuco', tandem: null, molinos: 5, tecnico: 'Daniel del Ángel' },
  { name: 'El Mante', tandem: null, molinos: 6, tecnico: 'Enrique Alejandro Espinoza' },
  { name: 'Pedernales', tandem: null, molinos: 5, tecnico: '' },
  { name: 'Tres Valles', tandem: null, molinos: 7, tecnico: 'Eric Arturo Castillo' },
  { name: 'Plan de San Luis', tandem: null, molinos: 6, tecnico: 'Jaime Alberto Vázquez' },
  { name: 'Adolfo López Mateos', tandem: null, molinos: 6, tecnico: 'Alberto Domínguez Cruz' },
  { name: 'Tala', tandem: 'A', molinos: 6, tecnico: 'Ramiro Martínez' },
  { name: 'Tala', tandem: 'B', molinos: 5, tecnico: 'Raymundo Figueroa' },
];
// Checador dropdown: the 9 names Kevin gave (8 technicians + Kevin).
const TECNICOS_CHECADOR = [
  'Jaime Alberto Vázquez', 'Enrique Alejandro Espinoza', 'Ramiro Martínez',
  'Raymundo Figueroa', 'José Octavio Arcique', 'Eric Arturo Castillo',
  'Alberto Domínguez Cruz', 'Kevin Israel García Montané', 'Daniel del Ángel',
];
const TECNICOS_TODOS = [...new Set([...TECNICOS_CHECADOR, ...INGENIOS.map((i) => i.tecnico).filter(Boolean)])];
const POSITIONS = [
  { label: 'Bagacera', db: 'Bagacera' }, { label: 'Superior', db: 'Superior' },
  { label: 'Cañera', db: 'Canera' }, { label: '4ª Maza', db: '4a Maza' },
  { label: 'Donelly', db: 'Donelly' },
];
const DENSITIES = { Viscopren: 0.889, BR25000: 0.892, '46K': 0.9 };
/* Lubricante por ingenio y aplicación, confirmado por Kevin el
 * 20/12/2026. Es el valor por defecto de los selectores de Consumo
 * del día y el lubricante de la tabla de stock: al cambiar de
 * ingenio se pone el del mapa. null = LAAPSA no lubrica esa aplicación en ese ingenio
 * (El Naranjo solo coronas; San Nicolás solo chumaceras): no sale en
 * la tabla de stock. Claves normalizadas sin acentos (normTexto),
 * Tala igual en ambos tándems. Densidades: 46K 0.9, Viscopren NTX
 * 0.889, BR25000 0.892. */
const LUBRICANTE_POR_INGENIO = {
  'san rafael de pucte': { chumaceras: '46K', coronas: '46K' },
  'ameca': { chumaceras: '46K', coronas: 'BR25000', transmisiones: '46K' },
  'santa rosalia la chontalpa': { chumaceras: 'BR25000', coronas: 'BR25000' },
  'el naranjo': { chumaceras: null, coronas: 'BR25000' },
  'san nicolas': { chumaceras: 'BR25000', coronas: null },
  'panuco': { chumaceras: 'Viscopren', coronas: 'Viscopren' },
  'el mante': { chumaceras: 'Viscopren', coronas: 'Viscopren' },
  'pedernales': { chumaceras: 'BR25000', coronas: 'BR25000' },
  'tres valles': { chumaceras: '46K', coronas: '46K' },
  'plan de san luis': { chumaceras: '46K', coronas: '46K' },
  'adolfo lopez mateos': { chumaceras: '46K', coronas: '46K' },
  'tala': { chumaceras: '46K', coronas: 'Viscopren' },
};
function lubricantesDeIngenio(key) {
  const nombre = normTexto(String(key || '').split('·')[0]);
  return LUBRICANTE_POR_INGENIO[nombre] || { chumaceras: '46K', coronas: '46K' };
}
/* El BR25000 siempre se cuenta en litros, no en kilos (Kevin
 * 21/12/2026, en toda la app y reportes). Interno y BD siguen en
 * kg; la conversión es solo de entrada/salida: mostrar kg ÷ 0.892
 * = litros, capturar litros × 0.892 = kg. Tambo BR = 200 litros. */
const DENSIDAD_BR25000 = 0.892;
function esLubricanteBR(lubricante) {
  return normTexto(lubricante || '').includes('25000');
}
function lubricanteDeAplicacion(ingenio, sistema) {
  const lubs = lubricantesDeIngenio(ingenio || '');
  return lubs[sistema] || null;
}
function unidadDeLubricante(lubricante) {
  return esLubricanteBR(lubricante) ? 'litros' : 'kg';
}
function kgAUnidadVisible(kg, lubricante) {
  if (kg === null || kg === undefined || isNaN(Number(kg))) return null;
  return esLubricanteBR(lubricante) ? Number(kg) / DENSIDAD_BR25000 : Number(kg);
}
function unidadVisibleAKg(valor, lubricante) {
  if (valor === null || valor === undefined || valor === '' || isNaN(Number(valor))) return null;
  return esLubricanteBR(lubricante) ? Number(valor) * DENSIDAD_BR25000 : Number(valor);
}
/* «10.1 litros» si la aplicación usa BR25000, «9.0 kg» si no. */
function fmtKgVisible(kg, lubricante, decimales = 1) {
  const v = kgAUnidadVisible(kg, lubricante);
  if (v === null) return '—';
  return `${v.toFixed(decimales)} ${unidadDeLubricante(lubricante)}`;
}
function fmtKgDiaVisible(kgDia, lubricante, decimales = 1) {
  const v = kgAUnidadVisible(kgDia, lubricante);
  if (v === null) return '—';
  return `${v.toFixed(decimales)} ${unidadDeLubricante(lubricante)}/día`;
}
const PUMPS_DEFAULT = ['Bomba 1', 'Bomba 2'];
const PUMPS_PANUCO = ['Bomba para molinos 1 y 2', 'Bomba para molinos 3, 4 y 5', 'Bomba auxiliar 1', 'Bomba auxiliar 2'];
// Temperaturas en todos los ingenios excepto El Naranjo (Kevin
// 23/12/2026: solo lubrica coronas, no se toman temperaturas).
const INGENIOS_SIN_TEMPERATURAS = ['El Naranjo'];
function ingenioSinTemperaturas(nombre) { return INGENIOS_SIN_TEMPERATURAS.some((n) => normTexto(n) === normTexto(nombre || '')); }
function ingenioKey(i) { return i.tandem ? `${i.name} · Tándem ${i.tandem}` : i.name; }
/* La BD guarda los nombres SIN acentos ('Panuco', 'Adolfo Lopez Mateos',
 * 'Santa Rosalia la Chontalpa', 'San Nicolas') y la app los muestra CON
 * acentos; comparar texto exacto dejaba ingenio_id en null y la subida
 * fallaba (not-null en temperature_readings/captures). Todo el mapeo
 * nombre->id compara normalizado: sin acentos, minúsculas, sin signos. */
function normTexto(s) {
  return String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}
/* 'Tala · Tándem B' / 'Tala Tandem B' / 'Tala B' -> {nombre:'tala', tandem:'B'} */
function parseIngenioKey(key) {
  const t = normTexto(key);
  const m = /^(.*?)\s+(?:tandem\s+)?([ab])$/.exec(t);
  if (m && m[1] === 'tala') return { nombre: 'tala', tandem: m[2].toUpperCase() };
  return { nombre: t, tandem: null };
}
function todayMX() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Mexico_City' });
}
/* Limpieza única pedida por Kevin 20/12/2026: su consumo de prueba
 * Tres Valles 20/12/2026 (chumaceras 44, coronas 46.9 kg/día) ya se
 * borró de Supabase, pero seguía en este teléfono (historial/canónico)
 * y Hoy lo mostraba; además podía re-subirse como pendiente. Se quita
 * solo esa coincidencia exacta de las copias locales, sin tocar otros
 * ingenios, fechas, medidas previas ni configuración. */
const LIMPIEZA_CONSUMO_PRUEBA = {
  fecha: '2026-12-20', ingenio: 'tres valles',
  valores: { chumaceras: 44, coronas: 46.9 },
  ingenioId: '525100e5-b36d-4f89-93af-80f52e6b8b3a',
};
function esConsumoPruebaLocal(ingenio, fecha, sistema, valor) {
  const esperado = LIMPIEZA_CONSUMO_PRUEBA.valores[normTexto(sistema)];
  return fecha === LIMPIEZA_CONSUMO_PRUEBA.fecha &&
    normTexto(ingenio) === LIMPIEZA_CONSUMO_PRUEBA.ingenio &&
    esperado !== undefined && Math.abs(Number(valor) - esperado) < 0.001;
}
(function limpiarConsumoPruebaLocalStorage() {
  const leer = (k, alt) => {
    try { return JSON.parse(localStorage.getItem(k) || alt); } catch (e) { return JSON.parse(alt); }
  };
  const guardar = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* */ } };
  const hist = leer('laapsa_consumo_guiado_v1', '[]');
  if (Array.isArray(hist)) {
    guardar('laapsa_consumo_guiado_v1', hist.filter((r) => !r ||
      !esConsumoPruebaLocal(r.ingenio, r.fecha, r.sistema, r.kgDia)));
  }
  const canon = leer('laapsa_consumo_canonico_v1', '{}');
  if (canon && typeof canon === 'object' && !Array.isArray(canon)) {
    Object.entries(canon).forEach(([clave, reg]) => {
      if (!reg || reg.fecha !== LIMPIEZA_CONSUMO_PRUEBA.fecha ||
          normTexto(reg.ingenio) !== LIMPIEZA_CONSUMO_PRUEBA.ingenio || !reg.sistemas) return;
      Object.entries(reg.sistemas).forEach(([sistema, s]) => {
        if (esConsumoPruebaLocal(reg.ingenio, reg.fecha, sistema, s && s.final)) {
          delete reg.sistemas[sistema];
        }
      });
      if (!Object.keys(reg.sistemas).length) delete canon[clave];
    });
    guardar('laapsa_consumo_canonico_v1', canon);
  }
  /* Registro del día local: solo se retiran las cifras de consumo de
   * esa prueba; el resto del registro (si existe) se conserva. */
  const limpiarRegistro = (r) => {
    if (!r || r.capture_date !== LIMPIEZA_CONSUMO_PRUEBA.fecha ||
        normTexto(r.ingenio) !== LIMPIEZA_CONSUMO_PRUEBA.ingenio) return r;
    const copia = { ...r };
    if (esConsumoPruebaLocal(r.ingenio, r.capture_date, 'chumaceras', r.consumption_day_kg)) {
      copia.consumption_day_kg = null;
    }
    if (typeof copia.notes === 'string') {
      copia.notes = copia.notes
        .replace(/consumo chumaceras\s*44(?:[.,]0)?\s*kg,\s*coronas\s*46[.,]9\s*kg/i,
          'consumo chumaceras — kg, coronas — kg');
    }
    return copia;
  };
  const registros = leer('laapsa_registros_locales_v1', '[]');
  if (Array.isArray(registros)) guardar('laapsa_registros_locales_v1', registros.map(limpiarRegistro));
})();
function uuid() {
  return (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
  }));
}
function esc(s) { return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function $(id) { return document.getElementById(id); }
function showErr(msg) { const el = $('app-error'); el.textContent = msg; el.classList.remove('hidden'); setTimeout(() => el.classList.add('hidden'), 8000); }

/* Tiempos de trabajo/descanso: se aceptan minutos decimales ("2.5")
 * y formato minutos:segundos ("2:30" = 2.5 min; "1:20" = 1.3333 min).
 * Al guardar siempre se convierten a minutos decimales. */
function parseTiempoMinutos(valor) {
  const redondear = (n) => Math.round(n * 10000) / 10000;
  if (typeof valor === 'number') {
    return Number.isFinite(valor) && valor >= 0 ? redondear(valor) : null;
  }
  const txt = String(valor ?? '').trim();
  if (!txt) return null;
  const reloj = /^(\d+):([0-5]\d)(?::([0-5]\d))?$/.exec(txt);
  if (reloj) {
    const minutos = reloj[3] !== undefined
      ? Number(reloj[1]) * 60 + Number(reloj[2]) + Number(reloj[3]) / 60
      : Number(reloj[1]) + Number(reloj[2]) / 60;
    return redondear(minutos);
  }
  if (/^(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(txt)) {
    return redondear(Number(txt.replace(',', '.')));
  }
  const conUnidad = /^(?:(\d+(?:[.,]\d+)?)\s*min(?:utos?)?)?\s*(?:(\d+(?:[.,]\d+)?)\s*(?:s|seg(?:undos?)?))?$/i.exec(txt);
  if (conUnidad && (conUnidad[1] !== undefined || conUnidad[2] !== undefined)) {
    const minutos = (conUnidad[1] ? Number(conUnidad[1].replace(',', '.')) : 0) +
      (conUnidad[2] ? Number(conUnidad[2].replace(',', '.')) / 60 : 0);
    return redondear(minutos);
  }
  return null;
}
/* Forma consistente de mostrar un tiempo ya capturado/revisado:
 * "1:20" se queda "1:20", "2,50" pasa a "2.5" y "1 min 20 s" a "1:20". */
function tiempoParaMostrar(valor) {
  const minutos = parseTiempoMinutos(valor);
  if (minutos === null) return valor;
  const txt = String(valor).trim();
  const reloj = /^(\d+):([0-5]\d)(?::([0-5]\d))?$/.exec(txt);
  if (reloj) {
    return reloj[3] !== undefined
      ? `${Number(reloj[1])}:${reloj[2]}:${reloj[3]}`
      : `${Number(reloj[1])}:${reloj[2]}`;
  }
  if (/(min|seg|\bs\b)/i.test(txt)) {
    const totalSegundos = Math.round(minutos * 60);
    return `${Math.floor(totalSegundos / 60)}:${String(totalSegundos % 60).padStart(2, '0')}`;
  }
  return String(minutos);
}
function tiempoMinutosTexto(valor) {
  const minutos = parseTiempoMinutos(valor);
  if (minutos === null) return '—';
  const mostrado = tiempoParaMostrar(valor);
  return String(mostrado).includes(':')
    ? `${mostrado} min (${minutos} min)`
    : `${minutos} min`;
}

/* ---------- IndexedDB outbox (offline queue) ---------- */
const DB_NAME = 'laapsa-pwa', DB_VER = 2;
let dbPromise = null;
function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VER);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('outbox')) db.createObjectStore('outbox', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('cache')) db.createObjectStore('cache', { keyPath: 'key' });
      if (!db.objectStoreNames.contains('report_photos')) db.createObjectStore('report_photos', { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}
async function idb(store, mode, fn) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const res = fn(tx.objectStore(store));
    tx.oncomplete = () => resolve(res && res.result !== undefined ? res.result : undefined);
    tx.onerror = () => reject(tx.error);
  });
}
async function outboxAdd(table, payload, photoBlob, testOnly) {
  const item = { id: uuid(), table, payload, photoBlob: photoBlob || null, testOnly: !!testOnly, createdAt: new Date().toISOString(), attempts: 0 };
  await idb('outbox', 'readwrite', (s) => s.add(item));
  await updateSyncBar();
  return item;
}
async function outboxAll() {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const req = db.transaction('outbox', 'readonly').objectStore('outbox').getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}
async function outboxRemove(id) { await idb('outbox', 'readwrite', (s) => s.delete(id)); }
/* La misma limpieza única en la cola offline: que el consumo de
 * prueba no se re-suba a tank_logs/captures al volver internet. */
const limpiezaConsumoPruebaOutbox = (async () => {
  try {
    const items = await outboxAll();
    for (const item of items) {
      const p = item.payload || {};
      const esTank = item.table === 'tank_logs' &&
        p.log_date === LIMPIEZA_CONSUMO_PRUEBA.fecha &&
        p.ingenio_id === LIMPIEZA_CONSUMO_PRUEBA.ingenioId &&
        esConsumoPruebaLocal('Tres Valles', p.log_date, p.circuit, p.consumption_24h_kg);
      const esCapture = item.table === 'captures' &&
        p.capture_date === LIMPIEZA_CONSUMO_PRUEBA.fecha &&
        p.ingenio_id === LIMPIEZA_CONSUMO_PRUEBA.ingenioId &&
        esConsumoPruebaLocal('Tres Valles', p.capture_date, 'chumaceras', p.consumption_day_kg) &&
        /coronas\s*46[.,]9\s*kg/i.test(p.notes || '');
      if (esTank || esCapture) await outboxRemove(item.id);
    }
  } catch (e) { /* sin IndexedDB: localStorage ya quedó limpio */ }
})();
async function outboxCount() { return (await outboxAll()).length; }
/* Local rows (test mode + pending queue): the full outbox entries for a table. */
async function localRows(table) {
  return (await outboxAll()).filter((i) => i.table === table);
}
async function outboxUpdate(id, patch) {
  const db = await openDB();
  const item = await new Promise((resolve, reject) => {
    const req = db.transaction('outbox', 'readonly').objectStore('outbox').get(id);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  if (!item) return;
  item.payload = { ...item.payload, ...patch };
  await idb('outbox', 'readwrite', (s) => s.put(item));
  await updateSyncBar();
}

let currentUser = null;
let currentProfile = null;
/* Test mode: no Auth users needed. Everything stays local; nothing
 * is sent to Supabase. Persisted in localStorage so a reload stays
 * in test mode until the user exits it. */
let testMode = false;
const TEST_MODE_KEY = 'laapsa_test_mode';
const TEST_USER = { id: 'test-user', email: 'prueba@local' };
const TEST_PROFILE = { full_name: 'Prueba' };
let densities = { ...DENSITIES };
const INGENIOS_CACHE_KEY = 'laapsa_ingenios_db_v1';
let ingeniosFromDb = (() => {
  try { const r = JSON.parse(localStorage.getItem(INGENIOS_CACHE_KEY) || 'null'); return Array.isArray(r) && r.length ? r : null; }
  catch (e) { return null; }
})(); // {id, name, tandem, molinos}[] desde Supabase (con caché local)
let flushing = false;

/* Perfil propio en public.profiles: TODAS las tablas de captura tienen
 * FK a profiles (technician_id/reported_by/recorded_by/tecnico_id), así
 * que sin fila de perfil cualquier subida revienta con
 * "..._technician_id_fkey". El upsert anterior (usuarios.js) no mandaba
 * `email` (columna NOT NULL) y el error de Supabase se ignoraba en
 * silencio: ningún usuario tenía perfil. Aquí se asegura para TODOS los
 * usuarios precargados: id=auth uid, nombre y rol de la lista, email
 * interno. Se llama al iniciar sesión/crear contraseña, al restaurar
 * sesión, antes de guardar/subir y como reparación si un FK falla. */
let perfilAseguradoUid = null;
function usuarioPrecargadoDe(user) {
  const correo = String((user && user.email) || '').toLowerCase();
  try {
    if (typeof USUARIOS_PRE !== 'undefined') {
      const u = USUARIOS_PRE.find((x) => x.correo.toLowerCase() === correo);
      if (u) return u;
    }
  } catch (e) { /* usuarios.js aún no carga */ }
  try {
    const id = (typeof identidadGuardada === 'function') ? identidadGuardada() : null;
    if (id && String(id.correo || '').toLowerCase() === correo) {
      return { nombre: id.nombre, correo: id.correo, rol: id.rol };
    }
  } catch (e) { /* */ }
  return null;
}
async function asegurarPerfilPropio(forzar) {
  if (testMode || !currentUser || !currentUser.id) return false;
  if (!forzar && perfilAseguradoUid === currentUser.id) return true;
  const pre = usuarioPrecargadoDe(currentUser);
  const meta = currentUser.user_metadata || {};
  const fila = {
    id: currentUser.id,
    full_name: (pre && pre.nombre) || meta.full_name || currentUser.email || 'Técnico LAAPSA',
    email: (pre && pre.correo) || currentUser.email,
    role: (pre && pre.rol) || meta.role || 'technician',
    nivel: (pre && pre.nivel) || ((pre && pre.rol === 'admin') ? 3 : 2),
  };
  if (!fila.email) return false;
  try {
    // Si el perfil ya existe NO se pisan role/nivel (un admin pudo
    // cambiarlos en BD); solo se refrescan nombre/correo. Si la
    // columna nivel aún no existe en BD, se inserta sin ella.
    const { data: existente } = await sb.from('profiles').select('id').eq('id', fila.id).maybeSingle();
    let error = null;
    if (existente) {
      ({ error } = await sb.from('profiles')
        .update({ full_name: fila.full_name, email: fila.email }).eq('id', fila.id));
    } else {
      ({ error } = await sb.from('profiles').insert(fila));
      if (error && /nivel/i.test(error.message || '')) {
        const sinNivel = { ...fila }; delete sinNivel.nivel;
        ({ error } = await sb.from('profiles').insert(sinNivel));
      }
    }
    if (error) throw error;
    perfilAseguradoUid = currentUser.id;
    if (!currentProfile) currentProfile = { ...fila };
    return true;
  } catch (e) {
    console.warn('No se pudo asegurar el perfil:', e.message || e);
    return false;
  }
}
function esErrorFkPerfil(e) {
  const txt = String((e && (e.message || e.details || e.code)) || e || '');
  return (e && e.code === '23503') || /foreign key|_fkey/i.test(txt);
}

/* Insert one row; on duplicate client_uuid (23505) treat as success (idempotent retry). */
async function sbInsert(table, row) {
  /* Sin .select(): pedir la fila de vuelta exige politica SELECT y
   * Ramiro (20/12/2026) quedo con 40 temperaturas sin subir por
   * "new row violates row-level security" aunque el insert era suyo. */
  const { data, error } = await sb.from(table).insert(row);
  if (error) {
    if (error.code === '23505') return { data: row, dup: true };
    throw error;
  }
  return { data };
}

/* Flush the outbox in order. Remove an item only after Supabase confirms it.
 * Test-mode rows (testOnly) are NEVER uploaded — they stay local forever. */
async function flushOutbox() {
  const resumen = { subidos: 0, pendientes: 0, error: null };
  if (testMode) { resumen.error = 'Modo prueba: nada se sube.'; return resumen; }
  if (!navigator.onLine) { resumen.pendientes = await outboxCount().catch(() => 0); resumen.error = 'Sin internet.'; return resumen; }
  if (!currentUser) { resumen.pendientes = await outboxCount().catch(() => 0); resumen.error = 'Sin sesión iniciada.'; return resumen; }
  if (flushing) { resumen.pendientes = await outboxCount().catch(() => 0); resumen.error = 'Ya se está subiendo.'; return resumen; }
  flushing = true;
  try {
    await limpiezaConsumoPruebaOutbox;
    // Si la lista de ingenios no cargó al abrir (red/RLS), reintentar
    // ahora: sin ella ningún pendiente con ingenio_id nulo se repara.
    if (!ingeniosFromDb) await loadReferenceData();
    // Sin fila en profiles todo insert con FK revienta: asegurarla antes.
    await asegurarPerfilPropio();
    const items = await outboxAll();
    for (const item of items) {
      if (item.testOnly) continue; // local test data, never syncs
      try {
        let payload = { ...item.payload };
        /* Pendientes guardados sin sesion traen technician_id nulo y
         * RLS los rechaza: al subir son del usuario en sesion. */
        if ('technician_id' in payload && currentUser) payload.technician_id = currentUser.id;
        // Reparar pendientes viejos guardados sin ingenio_id (mapeo
        // nombre->id fallaba): se resuelve desde el registro local /
        // snapshot del mismo día y se persiste en la cola.
        if (TABLAS_CON_INGENIO.has(item.table) && !payload.ingenio_id) {
          const reparado = repararIngenioId(item, items);
          if (!reparado) {
            const fecha = payload.capture_date || payload.log_date || payload.anomaly_date || payload.movement_date || '';
            resumen.error = `No se pudo identificar el ingenio de un registro pendiente${fecha ? ' del ' + fecha : ''}; queda guardado en este teléfono, sin perder datos. Abre Registro del día, elige el ingenio y vuelve a guardar, o avísale a Kara.`;
            continue; // no bloquea el resto de la cola ni se pierde
          }
          payload.ingenio_id = reparado;
          await outboxUpdate(item.id, { ingenio_id: reparado }).catch(() => {});
        }
        if (item.table === 'anomalies' && item.photoBlob) {
          const path = `${payload.ingenio_id || 'sin-ingenio'}/${payload.client_uuid}.jpg`;
          const { error: upErr } = await sb.storage.from(BUCKET).upload(path, item.photoBlob, { contentType: 'image/jpeg', upsert: true });
          if (upErr) throw upErr;
          payload.photo_path = path;
        }
        try {
          await sbInsert(item.table, payload);
        } catch (e) {
          // FK a profiles: crear el perfil y reintentar UNA vez.
          if (!esErrorFkPerfil(e) || !(await asegurarPerfilPropio(true))) throw e;
          await sbInsert(item.table, payload);
        }
        await outboxRemove(item.id);
        resumen.subidos++;
        if (item.table === 'captures') marcarRegistroLocal(payload.client_uuid, 'sincronizado', null);
      } catch (e) {
        console.warn('Flush falló (queda en cola):', item.table, e.message || e);
        resumen.error = e.message || String(e);
        if (item.table === 'captures') marcarRegistroLocal(item.payload.client_uuid, 'pendiente', resumen.error);
        break;
      }
    }
  } finally {
    flushing = false;
    resumen.pendientes = (await outboxAll().catch(() => [])).filter((i) => !i.testOnly).length;
    await updateSyncBar();
  }
  return resumen;
}

/* Historial local permanente: el outbox se vacía al sincronizar, así que
 * cada Registro del día queda también aquí con su estado. Sin esto, un
 * registro pendiente (o ya subido pero no visible por red/RLS) no salía
 * en Historial. */
const REG_LOCAL_KEY = 'laapsa_registros_locales_v1';
function registrosLocales() {
  try { const r = JSON.parse(localStorage.getItem(REG_LOCAL_KEY) || '[]'); return Array.isArray(r) ? r : []; }
  catch (e) { return []; }
}
function guardarRegistrosLocales(rows) {
  try { localStorage.setItem(REG_LOCAL_KEY, JSON.stringify(rows.slice(0, 300))); return true; }
  catch (e) { return false; }
}
function snapshotRegistroDia(fecha, ingenio, tecnico) {
  try {
    const snaps = JSON.parse(localStorage.getItem('laapsa_registro_dia_v1') || '[]');
    const lista = Array.isArray(snaps) ? snaps : [];
    return lista.find((x) => x.fecha === fecha && x.ingenio === ingenio &&
      (!tecnico || !x.tecnico || normTexto(x.tecnico) === normTexto(tecnico))) ||
      lista.find((x) => x.fecha === fecha && x.ingenio === ingenio) || null;
  } catch (e) { return null; }
}
function agregarRegistroLocal(capture, ingenioNombre) {
  const rows = registrosLocales().filter((r) => r.client_uuid !== capture.client_uuid);
  rows.unshift({
    ...capture,
    ingenio: ingenioNombre || '',
    estado: testMode ? 'local' : 'pendiente', error: null,
    snapshot: snapshotRegistroDia(capture.capture_date, ingenioNombre, capture.technician_name),
    guardadoAt: new Date().toISOString(),
  });
  return guardarRegistrosLocales(rows);
}
function marcarRegistroLocal(clientUuid, estado, error) {
  if (!clientUuid) return;
  const rows = registrosLocales();
  const r = rows.find((x) => x.client_uuid === clientUuid);
  if (r) { r.estado = estado; r.error = error || null; guardarRegistrosLocales(rows); }
}
async function subirAhora() {
  const msgs = [$('sync-msg'), $('hist-sync-msg'), $('rd-sync-msg')].filter(Boolean);
  const decir = (t) => msgs.forEach((m) => { m.textContent = t; });
  if (testMode) { decir('Modo prueba: nada se sube a Supabase. Los datos quedan en este teléfono.'); return null; }
  if (!navigator.onLine) { decir('Sin internet: queda pendiente en este teléfono y se sube solo al volver la conexión.'); return null; }
  decir('Subiendo pendientes a Supabase…');
  const r = await flushOutbox();
  if (r.error && r.pendientes) decir(`No se pudo subir todo: ${r.error} · Quedan ${r.pendientes} pendiente(s) en este teléfono.`);
  else if (r.pendientes) decir(`Subidos ${r.subidos}. Quedan ${r.pendientes} pendiente(s).`);
  else decir(r.subidos ? `✅ Subido a Supabase (${r.subidos} registro(s)). Todo sincronizado.` : '✅ Todo sincronizado, no había pendientes.');
  if ($('view-historial')?.classList.contains('active')) loadHistorial();
  loadHoy();
  return r;
}

/* Queue-first save: always stored locally first, then flushed when online.
 * In test mode the row stays in the local outbox only (testOnly: true). */
async function saveQueued(table, payload, photoBlob) {
  const item = await outboxAdd(table, payload, photoBlob, testMode);
  return item;
}

async function updateSyncBar() {
  const bar = $('syncbar'); if (!bar) return;
  const n = await outboxCount().catch(() => 0);
  if (testMode) {
    bar.classList.remove('online');
    $('sync-status').textContent = 'Modo prueba · Solo en este teléfono';
    const badge = $('sync-pending');
    badge.textContent = `${n} registro(s) local(es)`;
    badge.className = 'badge warn';
    return;
  }
  bar.classList.toggle('online', navigator.onLine);
  $('sync-status').textContent = navigator.onLine
    ? (n ? `Con internet · ${n} pendiente(s) por subir` : 'Con internet · Todo subido')
    : 'Sin internet · Todo guardado en este teléfono';
  const badge = $('sync-pending');
  badge.textContent = `${n} pendiente(s)`;
  badge.className = 'badge ' + (n ? 'warn' : 'ok');
}
window.addEventListener('online', () => { updateSyncBar(); flushOutbox(); });
window.addEventListener('offline', updateSyncBar);
setInterval(() => { if (navigator.onLine) flushOutbox(); }, 45000);

/* ---------- Auth ---------- */
async function loadProfile() {
  if (!currentUser) return;
  const { data } = await sb.from('profiles').select('*').eq('id', currentUser.id).maybeSingle();
  currentProfile = data || null;
}
async function showApp() {
  $('login-view').classList.add('hidden');
  $('app-view').classList.remove('hidden');
  $('test-banner').classList.toggle('hidden', !testMode);
  $('flush-btn').classList.toggle('hidden', testMode);
  $('logout-btn').textContent = testMode ? 'Salir del modo prueba' : 'Salir';
  const pill = $('user-pill');
  pill.style.display = '';
  pill.textContent = testMode ? 'Prueba · Modo prueba' : ((typeof identidadGuardada === 'function' && identidadGuardada()) ? identidadGuardada().nombre : (currentProfile ? currentProfile.full_name : (currentUser.email || '')));
  await loadReferenceData();
  buildSelectors();
  aplicarVisibilidadChecador();
  // v47 (Kevin 20/12/2026): nivel 3 abre en Hoy (primera pestaña);
  // nivel 2 sigue abriendo en Checador, primera visible para él.
  showView(!testMode && esAdminChecador() ? 'hoy' : 'checador');
  await updateSyncBar();
  subscribeRealtime();
  if (typeof pintarAdmin === 'function') pintarAdmin();
  if (typeof aplicarAsignacion === 'function') aplicarAsignacion();
  if (typeof cargarPermisos === 'function') cargarPermisos();
  if (!testMode && navigator.onLine) { await asegurarPerfilPropio(); flushOutbox(); }
  if (typeof pedirConfirmacionPasswordSiFalta === 'function') {
    setTimeout(() => pedirConfirmacionPasswordSiFalta(), 1200);
  }
}
function showLogin() {
  $('login-view').classList.remove('hidden');
  $('app-view').classList.add('hidden');
  $('test-banner').classList.add('hidden');
}
/* Test mode: enter as a local user "Prueba", no Supabase Auth at all. */
async function enterTestMode() {
  testMode = true;
  currentUser = TEST_USER;
  currentProfile = TEST_PROFILE;
  try { localStorage.setItem(TEST_MODE_KEY, '1'); } catch (e) { /* private mode */ }
  showApp();
}
async function exitTestMode() {
  testMode = false;
  currentUser = null;
  currentProfile = null;
  try { localStorage.removeItem(TEST_MODE_KEY); } catch (e) { /* private mode */ }
  showLogin();
}
$('test-mode-btn').addEventListener('click', enterTestMode);
$('exit-test-btn').addEventListener('click', exitTestMode);
/* Login: usuarios precargados en usuarios.js */
$('logout-btn').addEventListener('click', async () => {
  if (testMode) { await exitTestMode(); return; }
  await sb.auth.signOut(); currentUser = null; currentProfile = null; perfilAseguradoUid = null;
  if (typeof grantsIngenioKeys !== 'undefined') { grantsIngenioKeys = []; try { localStorage.removeItem(GRANTS_CACHE_KEY); } catch (e) { /* */ } }
  showLogin();
});
sb.auth.onAuthStateChange(async (_ev, session) => {
  if (session && !currentUser) { currentUser = session.user; await loadProfile(); showApp(); }
});

/* ---------- Reference data (Supabase first, hardcoded fallback) ---------- */
async function loadReferenceData() {
  if (testMode) return; // test mode: no Supabase calls at all — use the hardcoded fallback
  try {
    const { data: ing, error } = await sb.from('ingenios').select('id,name,tandem,molinos').order('name');
    if (error) throw error;
    if (ing && ing.length) {
      ingeniosFromDb = ing;
      try { localStorage.setItem(INGENIOS_CACHE_KEY, JSON.stringify(ing)); } catch (e) { /* private mode */ }
    }
  } catch (e) { /* sin red/permiso: queda la caché local si existe */ }
  try {
    const { data: den } = await sb.from('density_settings').select('lubricant,density');
    if (den && den.length) den.forEach((d) => { densities[d.lubricant] = Number(d.density); });
  } catch (e) { /* fallback densities above */ }
}
function ingenioIdByKey(key) {
  if (!key || !ingeniosFromDb) return null;
  const buscado = parseIngenioKey(key);
  const row = ingeniosFromDb.find((r) => normTexto(r.name) === buscado.nombre &&
    (r.tandem || null) === buscado.tandem);
  return row ? row.id : null;
}
function ingenioIdByName(name, tandem) {
  if (!name || !ingeniosFromDb) return null;
  const row = ingeniosFromDb.find((r) => normTexto(r.name) === normTexto(name) &&
    (r.tandem || null) === (tandem || null));
  return row ? row.id : null;
}
/* Tablas cuyo ingenio_id es NOT NULL en el esquema. */
const TABLAS_CON_INGENIO = new Set(['captures', 'temperature_readings', 'anomalies', 'tank_logs', 'stock_movements']);
/* Rescata el ingenio de un pendiente viejo sin ingenio_id usando, en
 * orden: nombre guardado en el payload, historial local (mismo
 * client_uuid o misma fecha), snapshot del Registro del día de esa
 * fecha y la captura hermana en la cola. Solo se aplica si todos los
 * candidatos del día coinciden en UN ingenio (nunca adivinar). */
function repararIngenioId(item, items) {
  const payload = item.payload || {};
  const directo = ingenioIdByKey(payload.ingenio || payload.ingenio_nombre || '');
  if (directo) return directo;
  const fecha = payload.capture_date || payload.log_date || payload.anomaly_date || payload.movement_date || '';
  const candidatos = new Set();
  const agregar = (nombre) => { if (nombre) candidatos.add(normTexto(nombre)); };
  const locales = registrosLocales();
  const propio = locales.find((r) => r.client_uuid && r.client_uuid === payload.client_uuid);
  if (propio) { agregar(propio.ingenio); if (propio.ingenio_id) return propio.ingenio_id; }
  if (fecha) {
    locales.filter((r) => r.capture_date === fecha).forEach((r) => agregar(r.ingenio));
    try {
      const snaps = JSON.parse(localStorage.getItem('laapsa_registro_dia_v1') || '[]');
      (Array.isArray(snaps) ? snaps : []).filter((x) => x.fecha === fecha).forEach((x) => agregar(x.ingenio));
    } catch (e) { /* snapshot ilegible */ }
    (items || []).filter((i) => i.table === 'captures' && i.payload && i.payload.capture_date === fecha)
      .forEach((i) => { if (i.payload.ingenio_id) candidatos.add('id:' + i.payload.ingenio_id); });
  }
  if (candidatos.size !== 1) return null;
  const unico = [...candidatos][0];
  return unico.startsWith('id:') ? unico.slice(3) : ingenioIdByKey(unico);
}

/* ---------- Navigation ---------- */
function showView(name) {
  if (['hoy', 'reportes-fisicos', 'admin', 'compendio'].includes(name) &&
      typeof esAdminChecador === 'function' && !esAdminChecador()) name = 'checador';
  document.body.classList.toggle('viendo-detalle-for021', name === 'detalle-registro');
  document.querySelectorAll('#nav button[data-view]').forEach((b) => b.classList.toggle('active',
    b.dataset.view === name || (name === 'detalle-registro' && b.dataset.view === 'historial')));
  document.querySelectorAll('section.view').forEach((s) => s.classList.toggle('active', s.id === 'view-' + name));
  if (name === 'hoy') loadHoy();
  if (name === 'historial') loadHistorial();
  if (name === 'anomalias') loadAnomalias();
  if (name === 'consumos') loadConsumos();
  if (name === 'reporte') loadReporte();
  if (name === 'checador') loadChecador();
  if (name === 'mi-dia' && typeof laapsaPintarMiDia === 'function') laapsaPintarMiDia();
  if (name === 'reportes-fisicos') loadReportesFisicos();
  if (name === 'admin' && typeof pintarAdmin === 'function') pintarAdmin();
  if (name === 'compendio' && typeof loadCompendio === 'function') loadCompendio();
}
document.querySelectorAll('#nav button[data-view]').forEach((b) => b.addEventListener('click', () => showView(b.dataset.view)));

function fillSelect(el, items, placeholder) {
  el.innerHTML = '';
  if (placeholder) { const o = document.createElement('option'); o.value = ''; o.textContent = placeholder; el.appendChild(o); }
  items.forEach((it) => { const o = document.createElement('option'); o.value = it.value ?? it; o.textContent = it.label ?? it; el.appendChild(o); });
}
function buildSelectors() {
  const ingItems = INGENIOS.map((i) => ({ value: ingenioKey(i), label: i.tandem ? `${ingenioKey(i)} (${i.molinos} molinos)` : ingenioKey(i) }));
  fillSelect($('reg-ingenio'), ingItems, 'Elige el ingenio');
  fillSelect($('an-ingenio'), ingItems, 'Elige el ingenio');
  fillSelect($('an-filtro-ingenio'), [{ value: '', label: 'Todos los ingenios' }, ...ingItems]);
  if ($('tk-ingenio')) fillSelect($('tk-ingenio'), ingItems, 'Elige el ingenio');
  fillSelect($('rep-ingenio'), ingItems);
  fillSelect($('hist-ingenio'), [{ value: '', label: 'Todos' }, ...ingItems]);
  // Checador (Kevin 22/12/2026): ingenio que se visita, arriba de
  // todo. Si hoy ya se eligió uno (p. ej. para la salida), se
  // conserva; si no, aplicarAsignacion pone el asignado por defecto.
  if ($('chk-ingenio')) {
    fillSelect($('chk-ingenio'), ingItems, 'Elige el ingenio que visitas');
    try {
      const ult = JSON.parse(localStorage.getItem('laapsa_chk_ingenio_v1') || 'null');
      if (ult && ult.fecha === todayMX() && [...$('chk-ingenio').options].some((o) => o.value === ult.ingenio)) {
        $('chk-ingenio').value = ult.ingenio;
      }
    } catch (e) { /* */ }
  }
  if ($('chk-hist-ingenio')) fillSelect($('chk-hist-ingenio'), [{ value: '', label: 'Todos los ingenios' }, ...ingItems]);
  // In test mode the test user "Prueba" is selectable from the same technician list.
  const checadorNames = testMode ? ['Prueba', ...TECNICOS_CHECADOR] : TECNICOS_CHECADOR;
  fillSelect($('chk-tecnico'), checadorNames, 'Elige el técnico');
  if (testMode) $('chk-tecnico').value = 'Prueba';
  const datalistNames = testMode ? ['Prueba', ...TECNICOS_TODOS] : TECNICOS_TODOS;
  $('tecnicos-list').innerHTML = datalistNames.map((t) => `<option value="${esc(t)}">`).join('');
  $('reg-fecha').value = todayMX();
  const anFecha = $('an-fecha'); if (anFecha) anFecha.value = todayMX();
  $('hoy-fecha').textContent = todayMX();
  rdActualizarUnidadesBR();
  updatePumpOptions();
  buildTempGrid();
}
/* Etiquetas de consumo de Registro del día según lubricante: el
 * BR25000 se captura y se ve en litros, lo demás en kg (Kevin
 * 21/12/2026). El valor del campo es la unidad visible; al guardar
 * se convierte a kg interno. */
function rdActualizarUnidadesBR() {
  const ing = currentIngenio();
  const lubs = lubricantesDeIngenio(ing ? ingenioKey(ing) : '');
  const poner = (id, texto) => {
    const lab = document.querySelector(`label[for="${id}"]`);
    if (lab) lab.textContent = texto;
  };
  poner('reg-consumo-dia', `Consumo del día chumaceras (${unidadDeLubricante(lubs.chumaceras)})`);
  poner('rd-consumo-coronas', `Consumo del día coronas (${unidadDeLubricante(lubs.coronas)})`);
  poner('rd-consumo-transmisiones',
    `Consumo transmisiones abiertas (${unidadDeLubricante(lubs.transmisiones)}, opcional — solo Ameca)`);
  const presentes = [lubs.chumaceras, lubs.coronas, lubs.transmisiones].filter(Boolean);
  const todoBR = presentes.length > 0 && presentes.every((l) => esLubricanteBR(l));
  poner('rd-consumo-calc',
    `Consumo calculado total (${todoBR ? 'litros/día' : 'kg/día'}, de Consumo del día)`);
  const cor = $('rd-consumo-coronas');
  if (cor) cor.placeholder = `${unidadDeLubricante(lubs.coronas) === 'litros' ? 'Litros' : 'Kg'} de coronas del reporte (no la medida en cm)`;
  const nota = $('rd-consumo-nota');
  if (nota) nota.textContent = 'Si aún no mediste en Consumo del día, escribe el consumo del día ' +
    (presentes.some((l) => esLubricanteBR(l))
      ? 'en la unidad de cada aplicación (BR25000 en litros, lo demás en kg).'
      : 'en kg.') + ' Sin este dato no se puede guardar.';
}
$('reg-ingenio').addEventListener('change', () => {
  const ing = INGENIOS.find((i) => ingenioKey(i) === $('reg-ingenio').value);
  if (ing) $('reg-tecnico').value = ing.tecnico || '';
  rdActualizarUnidadesBR();
  updatePumpOptions();
  buildTempGrid();
  if (typeof rdBuildChecklist === 'function') rdBuildChecklist();
  if (typeof rdValidar === 'function') rdValidar();
});
function currentIngenio() {
  const sel = $('reg-ingenio').value;
  if (!sel) return null;
  return INGENIOS.find((i) => ingenioKey(i) === sel) || null;
}
function updatePumpOptions() {
  const ing = currentIngenio();
  const pumps = ing && ing.name === 'Pánuco' ? PUMPS_PANUCO : PUMPS_DEFAULT;
  fillSelect($('reg-bomba'), pumps);
}
/* Orden fluido de captura, como rodean el tándem (Kevin, 15/12/2026):
 * empieza por el lado elegido recorriendo molino 1 → N, cruza al final
 * y regresa por el otro lado molino N → 1. En cada molino, las
 * posiciones en el orden del formato FOR-021: Bagacera, Superior,
 * Cañera, 4ª Maza, Donelly. Cada casilla guarda molino/posición/lado
 * en sus data-*, así el dato guardado es correcto sin importar el
 * orden en que se capturó. */
const TEMP_LADO_KEY = 'laapsa_temp_lado_inicio_v1';
function tempLadoInicio() {
  const sel = $('reg-temp-lado-inicio');
  if (sel && (sel.value === 'Libre' || sel.value === 'Cople')) return sel.value;
  try {
    const guardado = localStorage.getItem(TEMP_LADO_KEY);
    if (guardado === 'Libre' || guardado === 'Cople') return guardado;
  } catch (e) { /* private mode */ }
  return 'Libre';
}
function buildTempGrid() {
  const wrap = $('reg-temps');
  const ing = currentIngenio();
  // Conserva lo ya capturado al reconstruir por cambio de lado de inicio;
  // al cambiar de ingenio no se arrastran temperaturas del anterior.
  const previos = {};
  if (ing && (wrap.dataset.ingenio === ingenioKey(ing) ||
      (ing.name === 'Tala' && String(wrap.dataset.ingenio || '').startsWith('Tala')))) {
    // Al cambiar A↔B se conserva lo capturado de molinos 1-5; el molino 6
    // simplemente no se reconstruye en B y no se arrastra ni se valida.
    wrap.querySelectorAll('input[type="number"]').forEach((inp) => {
      const k = `${inp.dataset.molino}|${inp.dataset.pos}|${inp.dataset.side}`;
      if (inp.value !== '') previos[k] = inp.value;
      const chk = inp.closest('.temp-cell')?.querySelector('.temp-no-tomada');
      if (chk && chk.checked) previos[k] = 'NT';
    });
  }
  wrap.innerHTML = '';
  wrap.dataset.ingenio = ing ? ingenioKey(ing) : '';
  const note = $('reg-temp-note');
  if (!ing) { note.textContent = 'Elige un ingenio para ver sus chumaceras.'; return; }
  if (ingenioSinTemperaturas(ing.name)) {
    note.textContent = `${ingenioKey(ing)}: solo coronas, no se toman temperaturas.`;
    wrap.innerHTML = '<p class="muted small">Sin temperaturas en este ingenio.</p>';
    return;
  }
  const n = ing.molinos;
  const ladoInicio = tempLadoInicio();
  const otroLado = ladoInicio === 'Libre' ? 'Cople' : 'Libre';
  const sel = $('reg-temp-lado-inicio');
  if (sel) sel.value = ladoInicio;
  note.textContent = `${ingenioKey(ing)}: ${n} molinos · temperaturas del tándem · empiezas por el lado ${ladoInicio.toLowerCase()} (molino 1 → ${n}) y regresas por el lado ${otroLado.toLowerCase()} (molino ${n} → 1).`;
  /* Ameca: las Donelly no se lubrican con grasa LAAPSA, no se les
   * solicita temperatura (Kevin, 20/12/2026). */
  const posiciones = ing.name === 'Ameca'
    ? POSITIONS.filter((pos) => pos.db !== 'Donelly') : POSITIONS;
  const recorrido = [
    { side: ladoInicio, molinos: Array.from({ length: n }, (_, i) => i + 1) },
    { side: otroLado, molinos: Array.from({ length: n }, (_, i) => n - i) },
  ];
  let paso = 0;
  const total = n * posiciones.length * 2;
  recorrido.forEach((tramo) => {
    const head = document.createElement('div');
    head.className = 'temp-tramo';
    head.textContent = `Lado ${tramo.side} · Molino ${tramo.molinos[0]} → Molino ${tramo.molinos[tramo.molinos.length - 1]}`;
    wrap.appendChild(head);
    tramo.molinos.forEach((m) => {
      posiciones.forEach((pos) => {
        paso++;
        const div = document.createElement('div');
        div.className = 'temp-cell';
        const valor = previos[`${m}|${pos.db}|${tramo.side}`];
        const noTomada = valor === 'NT';
        div.innerHTML = `<label>${paso}. M${m} · ${pos.label} · ${tramo.side}</label>` +
          `<input type="number" step="any" inputmode="decimal" enterkeyhint="${paso < total ? 'next' : 'done'}" ` +
          `data-molino="${m}" data-pos="${pos.db}" data-side="${tramo.side}" data-paso="${paso}" ` +
          `aria-label="Molino ${m}, ${pos.label}, lado ${tramo.side}" placeholder="°C" required` +
          `${valor !== undefined && !noTomada ? ` value="${esc(valor)}"` : ''}${noTomada ? ' disabled' : ''}>` +
          `<label class="temp-nt"><input type="checkbox" class="temp-no-tomada"${noTomada ? ' checked' : ''}> No se pudo tomar</label>`;
        wrap.appendChild(div);
      });
    });
  });
}
/* Avance automático: Enter pasa a la siguiente casilla del recorrido
 * (sin enviar el formulario). El botón "siguiente" del teclado móvil
 * también sigue este orden porque es el orden del DOM. */
$('reg-temps').addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || !e.target.matches('#reg-temps input')) return;
  e.preventDefault();
  const inputs = [...document.querySelectorAll('#reg-temps input[type="number"]:not(:disabled)')];
  const idx = inputs.indexOf(e.target);
  const siguiente = inputs[idx + 1];
  if (siguiente) { siguiente.focus(); siguiente.select(); }
  else e.target.blur();
});
$('reg-temp-lado-inicio').addEventListener('change', () => {
  try { localStorage.setItem(TEMP_LADO_KEY, $('reg-temp-lado-inicio').value); } catch (e) { /* private mode */ }
  buildTempGrid();
  if (typeof rdValidar === 'function') rdValidar();
  const primera = document.querySelector('#reg-temps input[type="number"]:not(:disabled)');
  if (primera) primera.focus();
});

/* ---------- Registrar ---------- */
$('registrar-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const ing = currentIngenio();
  if (!ing) { showErr('Elige un ingenio.'); return; }
  const btn = $('rd-guardar'); if (btn) btn.disabled = true;
  try {
    if (!ingeniosFromDb && !testMode && navigator.onLine) await loadReferenceData();
    const ingenioId = ingenioIdByKey(ingenioKey(ing));
    const clientUuid = uuid();
    const coronasModo = $('rd-coronas-modo').value;
    /* Campos en unidad visible (BR25000 en litros): a kg interno. */
    const lubsRD = lubricantesDeIngenio(ingenioKey(ing));
    const aKgRD = (id, sistema) => {
      const el = $(id);
      if (!el || el.value === '' || el.value === null || el.value === undefined) return null;
      const kg = unidadVisibleAKg(el.value, lubsRD[sistema]);
      return kg === null ? null : Math.round(kg * 10) / 10;
    };
    const consumoChKg = aKgRD('reg-consumo-dia', 'chumaceras');
    const consumoCorKg = aKgRD('rd-consumo-coronas', 'coronas');
    const consumoTraKg = aKgRD('rd-consumo-transmisiones', 'transmisiones');
    const presentesRD = [lubsRD.chumaceras, lubsRD.coronas, lubsRD.transmisiones].filter(Boolean);
    const todoBRRD = presentesRD.length > 0 && presentesRD.every((l) => esLubricanteBR(l));
    const consumoCalcKg = (() => {
      const el = $('rd-consumo-calc');
      if (!el || el.value === '') return null;
      const kg = todoBRRD ? unidadVisibleAKg(el.value, 'BR25000') : Number(el.value);
      return kg === null || isNaN(kg) ? null : Math.round(kg * 10) / 10;
    })();
    const coronasDetalle = coronasModo === 'tiempo'
      ? `coronas por tiempo (sin válvulas dosificadoras; bombeo regulado con válvulas de aguja), ` +
        `trabajo ${tiempoMinutosTexto($('rd-coronas-trabajo').value)}, descanso/paro ${tiempoMinutosTexto($('rd-coronas-descanso').value)}`
      : `coronas por ciclos (válvulas dosificadoras), ciclos ${$('rd-coronas-ciclos').value || '—'}, ` +
        `trabajo ${tiempoMinutosTexto($('rd-coronas-trabajo').value)}, descanso/paro ${tiempoMinutosTexto($('rd-coronas-descanso').value)}`;
    const capture = {
      client_uuid: clientUuid,
      capture_date: $('reg-fecha').value || todayMX(),
      ingenio_id: ingenioId,
      zafra: $('reg-zafra').value || ZAFRA,
      technician_id: currentUser ? currentUser.id : null,
      technician_name: $('reg-tecnico').value.trim(),
      farval_pump: $('reg-bomba').value || null,
      pressure: $('reg-presion').value ? Number($('reg-presion').value) : null,
      work_cycles: $('reg-ciclos').value || null,
      work_minutes: parseTiempoMinutos($('reg-trabajo').value),
      rest_minutes: parseTiempoMinutos($('reg-descanso').value),
      cooling_ok: !(typeof rdChecklistAlgunSi === 'function' && rdChecklistAlgunSi('enfriamiento')),
      dosifier_ok: !(typeof rdChecklistAlgunSi === 'function' && rdChecklistAlgunSi('dosificador')),
      juice_contamination: typeof rdChecklistAlgunSi === 'function' && rdChecklistAlgunSi('jugo'),
      leaks: typeof rdChecklistAlgunSi === 'function' && rdChecklistAlgunSi('fuga'),
      corona_contamination: typeof rdChecklistAlgunSi === 'function' && rdChecklistAlgunSi('corona'),
      mechanical_ok: !(typeof rdChecklistAlgunSi === 'function' && rdChecklistAlgunSi('mecanico')),
      consumption_day_kg: consumoChKg,
      consumption_previous_day_kg: null,
      notes: [$('reg-notas').value.trim(),
        `Registro del día: ${coronasDetalle}; ` +
        `inventario tambos 46K ${$('rd-inv-46k').value || '—'}, NTX ${$('rd-inv-ntx').value || '—'}, 25000 ${$('rd-inv-25000').value || '—'}; ` +
        `entradas tambos 46K ${($('rd-ent-46k')||{}).value || 0}, NTX ${($('rd-ent-ntx')||{}).value || 0}, 25000 ${($('rd-ent-25000')||{}).value || 0}; ` +
        `medidas (${$('rd-unidad').value}) trasvase ${$('rd-med-trasvase').value || '—'}, coronas ${$('rd-med-coronas').value || '—'}, ` +
        `Farval 1 ${$('rd-med-farval1').value || '—'}, Farval 2 ${$('rd-med-farval2').value || '—'}; ` +
        `existencias kg trasvase ${($('rd-med-trasvase-kg')||{}).value || '—'}, coronas ${($('rd-med-coronas-kg')||{}).value || '—'}, ` +
        `Farval 1 ${($('rd-med-farval1-kg')||{}).value || '—'}, Farval 2 ${($('rd-med-farval2-kg')||{}).value || '—'}; ` +
        (() => { const v = ($('rd-med-transmision')||{}).value;
          if (v === undefined || v === null || v === '') return 'transmisión medida —; ';
          const cm = $('rd-unidad').value === 'pulgadas' ? Number(v) * 2.54 : Number(v);
          const lub = (typeof lubricantesDeIngenio === 'function' ? lubricantesDeIngenio(ingenioKey(ing)).transmisiones : null) || '46K';
          const kg = (typeof cgFactorKgCm === 'function') ? cm * cgFactorKgCm('tambor', lub, ingenioKey(ing)) : cm * 2.345;
          return `transmisión medida ${v} ${$('rd-unidad').value}, existencia kg ${Math.round(kg * 10) / 10}; `; })() +
        `consumo chumaceras ${consumoChKg ?? '—'} kg, coronas ${consumoCorKg ?? '—'} kg, transmisiones ${consumoTraKg ?? '—'} kg; ` +
        `consumo calculado ${consumoCalcKg ?? '—'} kg/día; ` +
        `parámetro chumaceras: ${(($('rd-parametro-chumaceras')||{}).value || 'sin parámetro registrado').trim().replace(/[;\n]/g, ',')}; ` +
        `parámetro coronas: ${(($('rd-parametro-coronas')||{}).value || 'sin parámetro registrado').trim().replace(/[;\n]/g, ',')}.`,
        (() => { try {
          const canon = JSON.parse(localStorage.getItem('laapsa_consumo_canonico_v1') || '{}');
          const reg = canon[normTexto(ingenioKey(ing)) + '|' + ($('reg-fecha').value || todayMX())];
          if (!reg || !reg.sistemas) return '';
          const campoRD = { chumaceras: 'reg-consumo-dia', coronas: 'rd-consumo-coronas', transmisiones: 'rd-consumo-transmisiones' };
          const det = Object.entries(reg.sistemas).map(([sis, v]) => {
            const enRD = $(campoRD[sis]) && $(campoRD[sis]).value !== ''
              ? Math.round(unidadVisibleAKg($(campoRD[sis]).value, lubsRD[sis]) * 10) / 10 : v.final;
            return `${sis}: calculado ${v.calculado} kg, reporte a mano ${v.reporte === null || v.reporte === undefined ? '—' : v.reporte + ' kg'}, final ${enRD} kg (${enRD === v.final ? v.fuente : 'ajustado en Registro del día'})`;
          }).join('; ');
          return `cotejo consumo: ${reg.estado}; ${det}.`;
        } catch (e) { return ''; } })(),
        (typeof rdChecklistResumen === 'function' ? rdChecklistResumen() : ''),
        (typeof rdTempsNoTomadasResumen === 'function' ? rdTempsNoTomadasResumen() : '')].filter(Boolean).join('\n'),
    };
    // Primero historial local + cola offline: visible en Historial desde ya.
    agregarRegistroLocal(capture, ingenioKey(ing));
    await saveQueued('captures', capture);
    const temps = [];
    document.querySelectorAll('#reg-temps input[type="number"]').forEach((inp) => {
      if (inp.value === '' || inp.disabled) return;
      temps.push({
        client_uuid: uuid(), capture_id: null,
        capture_date: capture.capture_date, ingenio_id: ingenioId, zafra: capture.zafra,
        technician_id: capture.technician_id, molino: Number(inp.dataset.molino),
        position: inp.dataset.pos, side: inp.dataset.side, temperature_c: Number(inp.value),
      });
    });
    for (const t of temps) await saveQueued('temperature_readings', t);
    // Con internet sube en este momento, sin esperar el intervalo.
    let estadoTxt;
    if (testMode) estadoTxt = 'guardado en este teléfono (modo prueba, no se sube).';
    else if (!navigator.onLine) estadoTxt = 'guardado en este teléfono, pendiente de subir cuando haya internet.';
    else if (!currentUser) estadoTxt = 'guardado en este teléfono, pendiente: inicia sesión y toca Subir ahora.';
    else if (!ingenioId) estadoTxt = 'guardado en este teléfono, pendiente: no se encontró el ingenio en Supabase.';
    else {
      const r = await flushOutbox();
      const mio = registrosLocales().find((x) => x.client_uuid === clientUuid);
      estadoTxt = (mio && mio.estado === 'sincronizado')
        ? 'guardado y subido a Supabase ✅'
        : `guardado en este teléfono, pendiente de subir${r.error ? ': ' + r.error : ''}. Toca Subir ahora para reintentar.`;
    }
    $('sync-msg').textContent = 'Registro ' + estadoTxt;
    const rdMsg = $('rd-msg');
    if (rdMsg) { rdMsg.className = 'notice info'; rdMsg.textContent = 'Registro del día ' + estadoTxt + ' Ya aparece en Historial.'; }
    e.target.reset(); $('reg-fecha').value = todayMX(); $('reg-zafra').value = ZAFRA;
    buildTempGrid(); updatePumpOptions();
    if (typeof rdActualizarModoCoronas === 'function') rdActualizarModoCoronas();
    await updateSyncBar();
  } catch (err) {
    // Nunca silencio: si no se pudo guardar, el formulario NO se limpia.
    const txt = 'No se pudo guardar el registro: ' + (err.message || err) + '. Tus datos siguen en pantalla, inténtalo de nuevo.';
    showErr(txt);
    const rdMsg = $('rd-msg');
    if (rdMsg) { rdMsg.className = 'notice error'; rdMsg.textContent = txt; }
    $('sync-msg').textContent = txt;
    if (btn) btn.disabled = false;
  }
});


/* ---------- Técnicos hoy (solo nivel 3): semáforo de chequeo ----------
 * Azul: ya checó salida hoy. Verde: entrada hoy, aún sin salida.
 * Rojo: última entrada hace 2 días o más (o nunca). Amarillo: aún
 * no checa entrada hoy pero sí ayer. Prioridad azul > verde > rojo
 * > amarillo. Días = días calendario America/Mexico_City entre la
 * fecha de la última entrada y hoy. checkins: type entrada/salida,
 * recorded_at, user_id -> profiles y nombre en note ("Nombre · lugar"). */
function fechaMXde(ts) {
  return new Date(ts).toLocaleDateString('en-CA', { timeZone: 'America/Mexico_City' });
}
function horaMXde(ts) {
  return new Date(ts).toLocaleTimeString('es-MX', { timeZone: 'America/Mexico_City', hour: '2-digit', minute: '2-digit' });
}
function diasCalendario(desde, hasta) {
  return Math.round((Date.parse(hasta + 'T00:00:00Z') - Date.parse(desde + 'T00:00:00Z')) / 86400000);
}
async function loadTecnicosHoy() {
  const el = $('hoy-tecnicos');
  if (!el) return;
  const tecnicos = (typeof USUARIOS_PRE !== 'undefined' ? USUARIOS_PRE : [])
    .filter((u) => (u.nivel || (u.rol === 'admin' ? 3 : 2)) === 2);
  const ingenioDe = (u) => {
    const a = (typeof ASIGNACIONES !== 'undefined') ? ASIGNACIONES[u.correo] : null;
    return a && a.ingenios.length ? a.ingenios.join(' / ') : 'Sin ingenio asignado';
  };
  if (testMode) {
    el.innerHTML = '<p class="muted small">Modo prueba: el semáforo de chequeo se llena con los chequeos reales de Supabase.</p>' +
      tecnicos.map((u) => `<div class="list-item tecnico-hoy"><span class="estado-circulo rojo"></span><div><strong>${esc(u.nombre)}</strong> <span class="muted small">· ${esc(ingenioDe(u))}</span><div class="muted small">Sin registro</div></div></div>`).join('');
    return;
  }
  try {
    const desde = new Date(Date.now() - 7 * 86400000).toISOString();
    const [chk, ult, prof] = await Promise.all([
      sb.from('checkins').select('user_id,type,ingenio_id,recorded_at,note')
        .gte('recorded_at', desde).order('recorded_at', { ascending: true }).limit(1000),
      // Últimas entradas sin límite de fecha: para decir la fecha real
      // de la última entrada aunque haya sido hace más de 7 días.
      sb.from('checkins').select('user_id,type,ingenio_id,recorded_at,note')
        .eq('type', 'entrada').order('recorded_at', { ascending: false }).limit(500),
      sb.from('profiles').select('id,full_name,email'),
    ]);
    if (chk.error) throw chk.error;
    const perfilPorId = new Map((prof.data || []).map((x) => [x.id, x]));
    const pending = (await outboxAll()).filter((i) => i.table === 'checkins' && !i.testOnly)
      .map((i) => ({ ...i.payload, _pending: true }));
    const vistos = new Set();
    const rows = [...(chk.data || []), ...(ult.data || []), ...pending]
      .filter((r) => { const k = `${r.user_id}|${r.type}|${r.recorded_at}`; if (vistos.has(k)) return false; vistos.add(k); return true; })
      .sort((a, b) => String(a.recorded_at).localeCompare(String(b.recorded_at)));
    // Nombre corto precargado vs nombre completo en note/perfil:
    // coincide si nombre y primer apellido aparecen en el texto.
    const esDe = (r, u) => {
      const perfil = perfilPorId.get(r.user_id);
      if (perfil && String(perfil.email || '').toLowerCase() === u.correo) return true;
      const texto = normTexto(`${(r.note || '').split(' · ')[0]} ${(perfil && perfil.full_name) || ''}`);
      const partes = normTexto(u.nombre).split(' ');
      return texto.includes(partes[0]) && texto.includes(partes[1]);
    };
    const hoy = todayMX();
    el.innerHTML = tecnicos.map((u) => {
      const suyos = rows.filter((r) => esDe(r, u));
      const entradas = suyos.filter((r) => r.type === 'entrada');
      const entradaHoy = entradas.filter((r) => fechaMXde(r.recorded_at) === hoy).pop();
      const salidaHoy = suyos.filter((r) => r.type === 'salida' && fechaMXde(r.recorded_at) === hoy).pop();
      const ultimaEntrada = entradas[entradas.length - 1];
      const dias = ultimaEntrada ? diasCalendario(fechaMXde(ultimaEntrada.recorded_at), hoy) : null;
      let color, estado;
      if (salidaHoy && /NO FUI HOY/.test(salidaHoy.note || '')) {
        color = 'amarillo';
        estado = 'No fue hoy / no se pudo entrar · ' + ((salidaHoy.note.split('NO FUI HOY · ')[1]) || '');
      } else if (salidaHoy) {
        color = 'azul';
        estado = `Ya checó salida hoy · Salida ${horaMXde(salidaHoy.recorded_at)}` +
          (entradaHoy ? ` · Entrada ${horaMXde(entradaHoy.recorded_at)}` : '');
      } else if (entradaHoy) {
        color = 'verde';
        estado = `Ya checó entrada hoy · Entrada ${horaMXde(entradaHoy.recorded_at)} · Aún sin salida`;
      } else if (dias === null || dias >= 2) {
        color = 'rojo';
        estado = ultimaEntrada
          ? `Sin entrada hace ${dias} días · Última entrada: ${fechaMXde(ultimaEntrada.recorded_at)} ${horaMXde(ultimaEntrada.recorded_at)}`
          : 'Sin registro de entrada';
      } else {
        color = 'amarillo';
        estado = `Aún no checa entrada hoy · Última entrada: ayer ${horaMXde(ultimaEntrada.recorded_at)}`;
      }
      const visitadoHoy = chkIngenioDeCheckin(salidaHoy || entradaHoy);
      return `<div class="list-item tecnico-hoy"><span class="estado-circulo ${color}" title="${esc(estado)}"></span><div><strong>${esc(u.nombre)}</strong> <span class="muted small">· ${esc(visitadoHoy ? 'Hoy: ' + visitadoHoy : ingenioDe(u))}</span><div class="muted small">${esc(estado)}</div></div></div>`;
    }).join('');
  } catch (e) {
    el.innerHTML = `<p class="muted small">No se pudo cargar el chequeo de los técnicos (${esc(e.message || e)}). Si es por permisos, falta aplicar en Supabase la policy de checkins propio-o-administrador.</p>`;
  }
}

/* Consumos del día por ingenio (solo nivel 3, en Hoy): monitor que
 * se reinicia cada día porque solo lee registros de hoy
 * (America/Mexico_City); no borra históricos.
 * Fuentes, por sistema: manda el Consumo del día calculado por el
 * técnico con las medidas de tambores (tank_logs de hoy en Supabase,
 * consumption_24h_kg por circuit, fuente compartida entre teléfonos,
 * y el historial/canónico local de este teléfono); el Registro del
 * día en captures solo respalda sistemas sin cálculo de tambores. Antes Hoy solo
 * leía captures y un consumo guardado en Consumo del día (que va a
 * tank_logs) no aparecía hasta guardar también el Registro del día
 * (bug reportado por Kevin 20/12/2026, Tres Valles 44/46.9).
 * Último valor del día por ingenio y sistema, sin sumar duplicados. */
function fusionarConsumosHoy(capturas, consumos) {
  const porIngenio = new Map();
  const asegurar = (ingenio) => {
    const k = normTexto(ingenio);
    if (!porIngenio.has(k)) {
      porIngenio.set(k, { ingenio, kg: { chumaceras: null, coronas: null, transmisiones: null },
        technician_name: '', hora: null });
    }
    return porIngenio.get(k);
  };
  /* Registro del día (captures): queda como respaldo en los
   * sistemas que el Consumo del día no traiga. */
  [...(capturas || [])]
    .filter((c) => c && c.ingenio && c.kg)
    .sort((a, b) => String(a.hora || '').localeCompare(String(b.hora || '')))
    .forEach((c) => {
      const sistemas = ['chumaceras', 'coronas', 'transmisiones']
        .filter((k) => c.kg[k] !== null && c.kg[k] !== undefined && !isNaN(Number(c.kg[k])));
      if (!sistemas.length) return;
      const r = asegurar(c.ingenio);
      sistemas.forEach((k) => { r.kg[k] = Number(c.kg[k]); });
      if (c.technician_name) r.technician_name = c.technician_name;
      if (c.hora) r.hora = c.hora;
    });
  /* Consumo del día calculado con medidas de tambores (tank_logs/
   * local): manda sobre el Registro del día (Kevin 20/12/2026). */
  [...(consumos || [])]
    .filter((c) => c && c.ingenio && c.sistema && c.kgDia !== null && c.kgDia !== undefined && !isNaN(Number(c.kgDia)))
    .sort((a, b) => String(a.hora || '').localeCompare(String(b.hora || '')))
    .forEach((c) => {
      const r = asegurar(c.ingenio);
      r.kg[c.sistema] = Number(c.kgDia);
      if (c.technician_name) r.technician_name = c.technician_name;
      if (c.hora) r.hora = c.hora;
    });
  return porIngenio;
}
async function loadConsumosHoy() {
  const el = $('hoy-consumos');
  if (!el) return;
  const hoy = todayMX();
  const fechaEl = $('hoy-consumos-fecha');
  if (fechaEl) fechaEl.textContent = hoy;
  const num = (v) => (v === null || v === undefined || v === '' || isNaN(Number(v))) ? null : Number(v);
  const parseKg = (c) => {
    const m = /consumo chumaceras\s*([0-9]+(?:[.,][0-9]+)?|—)\s*kg,\s*coronas\s*([0-9]+(?:[.,][0-9]+)?|—)\s*kg/i.exec(c.notes || '');
    const mt = /transmisi[oó]n(?:es)?(?:\s+abiertas)?\s*([0-9]+(?:[.,][0-9]+)?|—)\s*kg/i.exec(c.notes || '');
    const deNota = (s) => (!s || s === '—') ? null : num(s.replace(',', '.'));
    return {
      chumaceras: num(c.consumption_day_kg) ?? (m ? deNota(m[1]) : null),
      coronas: m ? deNota(m[2]) : null,
      transmisiones: mt ? deNota(mt[1]) : null,
    };
  };
  try {
    await limpiezaConsumoPruebaOutbox;
    /* Reintentar subir consumos pendientes de Consumo del día para
     * que tank_logs (fuente compartida) quede al día antes de leer. */
    if (typeof cgSincronizarPendientes === 'function') {
      await cgSincronizarPendientes().catch(() => {});
    }
    /* 1) Captures de hoy (servidor + pendientes locales). */
    let rows = [];
    if (!testMode) {
      try {
        const { data, error } = await sb.from('captures')
          .select('client_uuid,ingenio_id,technician_name,consumption_day_kg,notes,created_at')
          .eq('capture_date', hoy).order('created_at', { ascending: true }).limit(500);
        if (error) throw error;
        rows = (data || []).map((c) => ({ ...c, ingenio: ingenioNombrePorId(c.ingenio_id), hora: c.created_at }));
      } catch (e) { /* sigue con tank_logs/locales */ }
    }
    const locales = registrosLocales().filter((r) => r.capture_date === hoy)
      .map((r) => ({ ...r, hora: r.guardadoAt || null }));
    const porUuid = new Map();
    [...rows, ...locales].forEach((r) => {
      const k = r.client_uuid || `${r.ingenio}|${r.hora}`;
      porUuid.set(k, r);
    });
    const capturas = [...porUuid.values()]
      .filter((r) => r.ingenio)
      .map((r) => ({ ingenio: r.ingenio, hora: r.hora, technician_name: r.technician_name || '', kg: parseKg(r) }));

    /* 2) Consumo del día sin Registro del día: tank_logs de hoy. */
    const consumos = [];
    const tankUuids = new Set();
    if (!testMode) {
      try {
        const { data, error } = await sb.from('tank_logs')
          .select('client_uuid,ingenio_id,circuit,consumption_24h_kg,consumption_kg,hours_measured,notes,created_at')
          .eq('log_date', hoy).order('created_at', { ascending: true }).limit(1000);
        if (error) throw error;
        const circuitoSistema = { chumaceras: 'chumaceras', coronas: 'coronas', transmisiones: 'transmisiones' };
        (data || []).forEach((t) => {
          const ingenio = ingenioNombrePorId(t.ingenio_id);
          const sistema = circuitoSistema[normTexto(t.circuit)];
          if (!ingenio || !sistema) return;
          let kgDia = num(t.consumption_24h_kg);
          if (kgDia === null && num(t.consumption_kg) !== null) {
            const horas = num(t.hours_measured) || 24;
            kgDia = Math.round((Number(t.consumption_kg) / (horas / 24)) * 10) / 10;
          }
          if (kgDia === null) return;
          if (t.client_uuid) tankUuids.add(t.client_uuid);
          const mTec = /tecnico:\s*([^·]+)/i.exec(t.notes || '');
          consumos.push({ ingenio, sistema, kgDia, hora: t.created_at,
            technician_name: mTec ? mTec[1].trim() : '' });
        });
      } catch (e) { /* sigue con lo local de este teléfono */ }
    }
    /* 3) Este teléfono: historial y dato canónico de Consumo del día
     * (cubre offline/modo prueba y el guardado recién hecho). */
    try {
      const hist = JSON.parse(localStorage.getItem('laapsa_consumo_guiado_v1') || '[]');
      (Array.isArray(hist) ? hist : []).forEach((r) => {
        if (r.fecha !== hoy || !r.ingenio || !r.sistema || tankUuids.has(r.id)) return;
        const kgDia = num(r.kgDia);
        if (kgDia !== null) consumos.push({ ingenio: r.ingenio, sistema: r.sistema, kgDia,
          hora: r.createdAt || null, technician_name: r.tecnico || '' });
      });
    } catch (e) { /* sin historial local */ }
    try {
      const canon = JSON.parse(localStorage.getItem('laapsa_consumo_canonico_v1') || '{}');
      Object.values(canon || {}).forEach((reg) => {
        if (!reg || reg.fecha !== hoy || !reg.ingenio || !reg.sistemas) return;
        Object.entries(reg.sistemas).forEach(([sistema, s]) => {
          const kgDia = num(s && s.final);
          if (kgDia !== null) consumos.push({ ingenio: reg.ingenio, sistema, kgDia,
            hora: reg.actualizado || null, technician_name: '' });
        });
      });
    } catch (e) { /* sin canónico local */ }

    const porIngenio = fusionarConsumosHoy(capturas, consumos);
    /* Totales sin mezclar unidades: el BR25000 siempre en litros,
     * lo demás en kg (Kevin 21/12/2026). */
    const totKg = { chumaceras: 0, coronas: 0, transmisiones: 0 };
    const totLitrosBR = { chumaceras: 0, coronas: 0, transmisiones: 0 };
    let conReporte = 0;
    const filas = INGENIOS.map((ing) => {
      const nombre = ingenioKey(ing);
      const r = porIngenio.get(normTexto(nombre));
      const kg = r ? r.kg : { chumaceras: null, coronas: null, transmisiones: null };
      if (!r || (kg.chumaceras === null && kg.coronas === null && kg.transmisiones === null)) {
        return `<tr class="sin-reporte"><td><span class="estado-circulo gris"></span> ${esc(nombre)}</td><td colspan="3" class="muted">sin reporte hoy</td></tr>`;
      }
      conReporte++;
      const lubsHoy = lubricantesDeIngenio(nombre);
      ['chumaceras', 'coronas', 'transmisiones'].forEach((sistema) => {
        if (kg[sistema] === null) return;
        if (esLubricanteBR(lubsHoy[sistema])) totLitrosBR[sistema] += kg[sistema] / DENSIDAD_BR25000;
        else totKg[sistema] += kg[sistema];
      });
      const fmt = (v, sistema) => v === null ? '—' : fmtKgVisible(v, lubsHoy[sistema]);
      return `<tr><td><span class="estado-circulo verde"></span> <strong>${esc(nombre)}</strong><div class="muted small">${esc(r.technician_name || '')}${r.hora ? ' · ' + horaMXde(r.hora) : ''}</div></td><td><strong>${fmt(kg.chumaceras, 'chumaceras')}</strong></td><td><strong>${fmt(kg.coronas, 'coronas')}</strong></td><td><strong>${fmt(kg.transmisiones, 'transmisiones')}</strong></td></tr>`;
    }).join('');
    const fmtTot = (sistema) => {
      const partes = [`${Math.round(totKg[sistema] * 10) / 10} kg`];
      if (totLitrosBR[sistema] > 0) partes.push(`+ ${Math.round(totLitrosBR[sistema] * 10) / 10} litros BR`);
      return partes.join('<br>');
    };
    el.innerHTML = `<table class="tabla-consumos tabla-hoy"><thead><tr><th>Ingenio</th><th>Chumaceras</th><th>Coronas</th><th>Transmisiones abiertas</th></tr></thead><tbody>${filas}</tbody><tfoot><tr><td>Total del día (${conReporte} con reporte; BR25000 en litros)</td><td><strong>${fmtTot('chumaceras')}</strong></td><td><strong>${fmtTot('coronas')}</strong></td><td><strong>${fmtTot('transmisiones')}</strong></td></tr></tfoot></table>`;
  } catch (e) {
    el.innerHTML = `<p class="muted small">No se pudieron cargar los consumos de hoy (${esc(e.message || e)}).</p>`;
  }
}

/* Anomalías abiertas (solo nivel 3, en Hoy): tabla breve de todos
 * los ingenios, la más vieja primero. Reusa tabla anomalies +
 * pendientes locales, igual que loadAnomalias, sin filtro por
 * ingenio porque Hoy es de administradores. Si falla, solo esta
 * tarjeta lo indica y el resto de Hoy sigue. */
async function loadAnomaliasAbiertasHoy() {
  const el = $('hoy-anomalias');
  if (!el) return;
  const conteoEl = $('hoy-anomalias-conteo');
  try {
    let rows = [];
    if (!testMode) {
      const { data, error } = await sb.from('anomalies')
        .select('id,client_uuid,title,status,anomaly_date,ingenio_id,responsible,created_at')
        .eq('status', 'abierta').order('anomaly_date', { ascending: true }).limit(500);
      if (error) throw error;
      rows = data || [];
    }
    const enServidor = new Set(rows.map((a) => a.client_uuid));
    for (const it of await localRows('anomalies')) {
      if (it.payload.status !== 'abierta' || enServidor.has(it.payload.client_uuid)) continue;
      if (!testMode && it.testOnly) continue;
      rows.push({ ...it.payload, createdAt: it.createdAt, _pendiente: !testMode });
    }
    const abiertas = rows
      .map((a) => ({ ...a, _dias: anDiasAbierto(a) }))
      .sort((a, b) => (b._dias ?? -1) - (a._dias ?? -1));
    if (conteoEl) conteoEl.textContent = abiertas.length;
    if (!abiertas.length) { el.innerHTML = '<p class="muted">Sin anomalías abiertas</p>'; return; }
    const filas = abiertas.map((a) => `<tr>
      <td><strong>${esc(anIngenioNombre(a))}</strong></td>
      <td>${esc(a.title || '—')}${a._pendiente ? ' <span class="badge warn">pendiente de subir</span>' : ''}
        <div class="muted small">Creada: ${esc(anFechaCreacion(a))}${a.responsible ? ' · Reportada a: ' + esc(a.responsible) : ''}</div></td>
      <td><strong>${a._dias === null ? '—' : a._dias}</strong></td></tr>`).join('');
    el.innerHTML = `<table class="tabla-consumos tabla-anomalias"><thead><tr><th>Ingenio</th><th>Hallazgo</th><th>Días abierto</th></tr></thead><tbody>${filas}</tbody></table>`;
  } catch (e) {
    if (conteoEl) conteoEl.textContent = '';
    el.innerHTML = `<p class="muted small">No se pudieron cargar las anomalías abiertas (${esc(e.message || e)}).</p>`;
  }
}

/* ---------- Hoy / Historial ---------- */
async function loadHoy() {
  $('hoy-fecha').textContent = todayMX();
  loadTecnicosHoy();
  loadConsumosHoy();
  loadAnomaliasAbiertasHoy();
  if (testMode) {
    // Local only: counts come from the outbox, no Supabase calls.
    const today = todayMX();
    const caps = (await localRows('captures')).map((i) => i.payload).filter((c) => c.capture_date === today);
    const anoms = (await localRows('anomalies')).map((i) => i.payload).filter((a) => a.status === 'abierta');
    const temps = (await localRows('temperature_readings')).map((i) => i.payload).filter((t) => t.capture_date === today);
    const maxT = temps.length ? Math.max(...temps.map((t) => Number(t.temperature_c))) : null;
    $('hoy-resumen').innerHTML = `<p>Registros hoy: <strong>${caps.length}</strong> · Anomalías abiertas: <strong>${anoms.length}</strong> · Temp. máxima hoy: <strong>${maxT === null ? '—' : maxT + ' °C'}</strong></p><p class="muted small">Modo prueba — solo datos de este teléfono.</p>`;
    $('hoy-ingenios').textContent = caps.length ? [...new Set(caps.map((c) => c.technician_name || 'Prueba'))].join(', ') : 'Aún no hay registros hoy.';
    return;
  }
  try {
    const today = todayMX();
    const { data: caps } = await sb.from('captures').select('id,ingenio_id,technician_name').eq('capture_date', today).limit(100);
    const { data: anoms } = await sb.from('anomalies').select('id,title,ingenio_id').eq('status', 'abierta').limit(50);
    const { data: temps } = await sb.from('temperature_readings').select('temperature_c,ingenio_id').eq('capture_date', today).limit(1000);
    const capsV = filtrarPorIngenio(caps, null, (c) => c.ingenio_id);
    const anomsV = filtrarPorIngenio(anoms, null, (a) => a.ingenio_id);
    const tempsV = filtrarPorIngenio(temps, null, (t) => t.ingenio_id);
    const maxT = tempsV.length ? Math.max(...tempsV.map((t) => Number(t.temperature_c))) : null;
    $('hoy-resumen').innerHTML = `<p>Registros hoy: <strong>${capsV.length}</strong> · Anomalías abiertas: <strong>${anomsV.length}</strong> · Temp. máxima hoy: <strong>${maxT === null ? '—' : maxT + ' °C'}</strong></p>`;
    $('hoy-ingenios').textContent = capsV.length ? [...new Set(capsV.map((c) => c.technician_name || c.ingenio_id))].join(', ') : 'Aún no hay registros hoy.';
  } catch (e) {
    $('hoy-resumen').textContent = 'Sin conexión a Supabase (¿esquema aún no aplicado?). Los datos guardados en el teléfono se subirán al volver internet.';
  }
}
function ingenioNombrePorId(id) {
  if (!id || !ingeniosFromDb) return '';
  const r = ingeniosFromDb.find((x) => x.id === id);
  return r ? ingenioKey({ name: r.name, tandem: r.tandem }) : '';
}
async function loadHistorial() {
  const list = $('hist-list'); list.textContent = 'Cargando…';
  const filtroIngenio = $('hist-ingenio').value;
  const filtroFecha = $('hist-fecha').value;
  const porUuid = new Map();
  const agregar = (r) => {
    const k = r.client_uuid || `${r.capture_date}|${r.ingenio}|${r.technician_name}|${r.guardadoAt || ''}`;
    const prev = porUuid.get(k);
    // Sincronizado gana sobre pendiente; local conserva nombre de ingenio.
    if (!prev || r.estado === 'sincronizado' || prev.estado !== 'sincronizado') {
      porUuid.set(k, { ...prev, ...r, ingenio: r.ingenio || (prev && prev.ingenio) || '' });
    }
  };
  // 1) Historial local permanente + snapshots viejos (rescata lo ya guardado).
  registrosLocales().forEach(agregar);
  try {
    const snaps = JSON.parse(localStorage.getItem('laapsa_registro_dia_v1') || '[]');
    (Array.isArray(snaps) ? snaps : []).forEach((s) => agregar({
      client_uuid: null, capture_date: s.fecha || '', ingenio: s.ingenio || '',
      technician_name: s.tecnico || '', farval_pump: (s.campos || {})['reg-bomba'] || null,
      consumption_day_kg: (() => { const v = (s.campos || {})['reg-consumo-dia'];
        return v === null || v === undefined || v === '' ? null
          : Math.round(unidadVisibleAKg(v, lubricanteDeAplicacion(s.ingenio || '', 'chumaceras')) * 10) / 10; })(),
      snapshot: s, estado: 'local', guardadoAt: s.guardadoAt || '',
    }));
  } catch (e) { /* snapshot ilegible: sigue con lo demás */ }
  // 2) Cola offline pendiente.
  try {
    (await localRows('captures')).forEach((i) => agregar({
      ...i.payload, ingenio: ingenioNombrePorId(i.payload.ingenio_id),
      estado: i.testOnly ? 'local' : 'pendiente', guardadoAt: i.createdAt,
    }));
  } catch (e) { /* IndexedDB no disponible */ }
  // 3) Supabase si hay sesión/red; si falla, lo local se sigue viendo.
  let avisoRemoto = '';
  if (testMode) avisoRemoto = 'Modo prueba: solo registros de este teléfono.';
  else if (!currentUser) avisoRemoto = 'Sin sesión: ves los registros de este teléfono. Inicia sesión para ver también los de Supabase.';
  else if (!navigator.onLine) avisoRemoto = 'Sin internet: ves los registros de este teléfono; los de Supabase se cargan al volver la conexión.';
  else {
    try {
      let q = sb.from('captures')
        .select('*')
        .order('capture_date', { ascending: false }).limit(200);
      if (filtroFecha) q = q.eq('capture_date', filtroFecha);
      const { data, error } = await q;
      if (error) throw error;
      (data || []).forEach((c) => agregar({
        ...c, ingenio: ingenioNombrePorId(c.ingenio_id), estado: 'sincronizado', guardadoAt: c.created_at,
      }));
    } catch (e) {
      avisoRemoto = 'No se pudo cargar Supabase (' + (e.message || e) + '). Ves los registros de este teléfono.';
    }
  }
  let rows = filtrarPorIngenio([...porUuid.values()], (c) => c.ingenio, (c) => c.ingenio_id);
  /* Entrada/salida y hallazgos del día (v86, lista simple). */
  const chkPorDia = {}, hallPorDia = {};
  if (!testMode && currentUser && navigator.onLine) {
    try {
      const [chk, an] = await Promise.all([
        sb.from('checkins').select('type,ingenio_id,recorded_at,note').order('recorded_at', { ascending: false }).limit(1000),
        sb.from('anomalies').select('ingenio_id,anomaly_date,title').order('anomaly_date', { ascending: false }).limit(1000)]);
      (chk.data || []).forEach((c) => {
        const f = typeof fechaMXde === 'function' ? fechaMXde(c.recorded_at) : String(c.recorded_at || '').slice(0, 10);
        const k = `${f}|${ingenioNombrePorId(c.ingenio_id)}`;
        chkPorDia[k] = chkPorDia[k] || {};
        const hora = new Date(c.recorded_at).toLocaleTimeString('es-MX', { timeZone: 'America/Mexico_City', hour: '2-digit', minute: '2-digit' });
        if (c.type === 'entrada' && !chkPorDia[k].entrada) chkPorDia[k].entrada = hora;
        if (c.type === 'salida' && !chkPorDia[k].salida) chkPorDia[k].salida = hora;
      });
      (an.data || []).forEach((a) => {
        const k = `${a.anomaly_date}|${ingenioNombrePorId(a.ingenio_id)}`;
        hallPorDia[k] = (hallPorDia[k] || 0) + 1;
      });
    } catch (e) { /* historial sigue sin checador/hallazgos */ }
  }
  if (filtroFecha) rows = rows.filter((c) => c.capture_date === filtroFecha);
  if (filtroIngenio) rows = rows.filter((c) => c.ingenio === filtroIngenio ||
    (c.ingenio_id && ingenioIdByKey(filtroIngenio) === c.ingenio_id));
  rows.sort((a, b) => String(b.capture_date).localeCompare(String(a.capture_date)) ||
    String(b.guardadoAt || '').localeCompare(String(a.guardadoAt || '')));
  const estadoTxt = { sincronizado: '✅ Sincronizado', pendiente: '⏳ Pendiente de subir', local: '📱 En este teléfono' };
  historialRowsActuales = rows;
  list.innerHTML = (avisoRemoto ? `<p class="notice warn">${esc(avisoRemoto)}</p>` : '') + (rows.length
    ? rows.map((c, idx) => `<div class="list-item hist-item"><button class="hist-main" type="button" data-hist-idx="${idx}" aria-label="Abrir formato FOR-021 del ${esc(c.capture_date)} en ${esc(c.ingenio || '')}"><strong>${esc(c.capture_date)}</strong> · ${esc(c.ingenio || 'Ingenio —')} · ${esc(c.technician_name || '')} · Consumo día: ${c.consumption_day_kg === null || c.consumption_day_kg === undefined ? '—' : fmtKgVisible(c.consumption_day_kg, lubricanteDeAplicacion(c.ingenio || '', 'chumaceras'))} · Entrada: ${(chkPorDia[`${c.capture_date}|${c.ingenio}`] || {}).entrada || '—'} · Salida: ${(chkPorDia[`${c.capture_date}|${c.ingenio}`] || {}).salida || '—'} · Hallazgos: ${hallPorDia[`${c.capture_date}|${c.ingenio}`] || 0} · ${estadoTxt[c.estado] || esc(c.estado || '')}<span class="hist-abrir">Abrir formato FOR-021 ›</span>${c.error ? `<br><span class="muted small">Error al subir: ${esc(c.error)}</span>` : ''}</button><button class="btn btn-yellow hist-descargar" type="button" data-hist-descargar="${idx}" aria-label="Descargar registro" title="Descargar registro"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12"/><path d="m7 11 5 5 5-5"/><path d="M4 21h16"/></svg></button></div>`).join('')
    : 'Sin registros para ese filtro. Al guardar un Registro del día aparece aquí de inmediato.');
  list.querySelectorAll('[data-hist-idx]').forEach((btn) => btn.addEventListener('click', () => {
    const registro = historialRowsActuales[Number(btn.dataset.histIdx)];
    if (registro) abrirDetalleRegistro(registro);
  }));
  list.querySelectorAll('[data-hist-descargar]').forEach((btn) => btn.addEventListener('click', () => {
    const registro = historialRowsActuales[Number(btn.dataset.histDescargar)];
    if (registro) abrirDetalleRegistro(registro, true);
  }));
}
$('hist-reload').addEventListener('click', loadHistorial);
$('hist-ingenio').addEventListener('change', loadHistorial);
$('hist-fecha').addEventListener('change', loadHistorial);
const histSubir = $('hist-subir'); if (histSubir) histSubir.addEventListener('click', subirAhora);
const rdSubir = $('rd-subir'); if (rdSubir) rdSubir.addEventListener('click', subirAhora);

/* ---------- Detalle Historial: formato FOR-021 fiel al archivo ---------- */
let historialRowsActuales = [];
let detalleRegistroActual = null;
const FOR021_CHECK = [
  { key:'enfriamiento', label:'Presenta deficiencia el enfriamiento de la chumacera?' },
  { key:'dosificador', label:'Presenta dificultad para moverse el pistón del dosificador?' },
  { key:'jugo', label:'Presenta contaminación de jugo la chumacera?' },
  { key:'fuga', label:'Presenta fuga de lubricante en líneas?' },
  { key:'corona', label:'Presenta contaminación la corona?' },
  { key:'mecanico', label:'Presenta un problema mecánico el equipo?' },
];
function for021Ingenio(nombre, id) {
  const porNombre = INGENIOS.find((i) => normTexto(ingenioKey(i)) === normTexto(nombre));
  if (porNombre) return porNombre;
  if (id && ingeniosFromDb) {
    const r = ingeniosFromDb.find((x) => x.id === id);
    if (r) return INGENIOS.find((i) => normTexto(i.name) === normTexto(r.name) && (i.tandem || null) === (r.tandem || null)) ||
      { name:r.name, tandem:r.tandem, molinos:r.molinos || 5 };
  }
  return { name:nombre || 'Ingenio', tandem:null, molinos:5 };
}
function for021Fecha(fecha) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(fecha || ''));
  return m ? `${m[3]}/${m[2]}/${m[1]}` : String(fecha || '');
}
function for021NombreArchivo(d) {
  const limpio = String(d.ingenioNombre || 'ingenio').normalize('NFD').replace(/[\u0300-\u036f]/g,'')
    .replace(/[^a-zA-Z0-9]+/g,'-').replace(/^-+|-+$/g,'');
  return `FOR-021.${d.molinos}-${limpio}-${d.fecha || 'sin-fecha'}.pdf`;
}
function for021ParseNotes(notes, ingenioNombre) {
  const lubsF = lubricantesDeIngenio(ingenioNombre || '');
  const aVisible = (kg, sistema) => {
    const v = kgAUnidadVisible(parseFloat(String(kg).replace(',', '.')), lubsF[sistema]);
    return v === null ? kg : Math.round(v * 10) / 10;
  };
  const txt = String(notes || '');
  const out = { observaciones:'', checklist:{}, tempsNT:{}, campos:{} };
  const lineas = txt.split(/\n/).map((x) => x.trim()).filter(Boolean);
  out.observaciones = lineas.filter((l) => !/^Registro del día:|^Checklist página 2|^Temperaturas no tomadas|^No viene\/no revisado:/i.test(l)).join('\n');
  const inv = /inventario tambos 46K\s*([^,;]+),\s*NTX\s*([^,;]+),\s*25000\s*([^;]+)/i.exec(txt);
  if (inv) { out.campos['rd-inv-46k']=inv[1].trim(); out.campos['rd-inv-ntx']=inv[2].trim(); out.campos['rd-inv-25000']=inv[3].trim(); }
  const med = /medidas \((cm|pulgadas)\) trasvase\s*([^,;]+),\s*coronas\s*([^,;]+),\s*Farval 1\s*([^,;]+),\s*Farval 2\s*([^;]+)/i.exec(txt);
  if (med) { out.campos['rd-unidad']=med[1]; out.campos['rd-med-trasvase']=med[2].trim(); out.campos['rd-med-coronas']=med[3].trim(); out.campos['rd-med-farval1']=med[4].trim(); out.campos['rd-med-farval2']=med[5].trim(); }
  const calc = /consumo calculado\s*([0-9]+(?:[.,][0-9]+)?)/i.exec(txt);
  if (calc) {
    const presentes = [lubsF.chumaceras, lubsF.coronas, lubsF.transmisiones].filter(Boolean);
    const todoBR = presentes.length > 0 && presentes.every((l) => esLubricanteBR(l));
    out.campos['rd-consumo-calc'] = todoBR ? aVisible(calc[1], 'chumaceras') : calc[1];
  }
  const cons = /consumo chumaceras\s*([0-9]+(?:[.,][0-9]+)?)\s*kg,\s*coronas\s*([0-9]+(?:[.,][0-9]+)?)\s*kg/i.exec(txt);
  if (cons) { out.campos['reg-consumo-dia']=aVisible(cons[1], 'chumaceras');
    out.campos['rd-consumo-coronas']=aVisible(cons[2], 'coronas'); }
  const tra = /transmisi[oó]n(?:es)?(?:\s+abiertas)?\s*([0-9]+(?:[.,][0-9]+)?)\s*kg/i.exec(txt);
  if (tra) out.campos['rd-consumo-transmisiones']=aVisible(tra[1], 'transmisiones');
  const ex = /existencias kg trasvase\s*([^,;]+),\s*coronas\s*([^,;]+),\s*Farval 1\s*([^,;]+),\s*Farval 2\s*([^;]+)/i.exec(txt);
  if (ex) { out.campos['rd-med-trasvase-kg']=ex[1].trim(); out.campos['rd-med-coronas-kg']=ex[2].trim(); out.campos['rd-med-farval1-kg']=ex[3].trim(); out.campos['rd-med-farval2-kg']=ex[4].trim(); }
  const cor = /coronas por (tiempo|ciclos).*?(?:ciclos\s*([^,;]+),)?\s*trabajo\s*([^,;]+),\s*descanso\/paro\s*([^;]+)/i.exec(txt);
  if (cor) {
    out.campos['rd-coronas-modo']=cor[1].toLowerCase();
    if (cor[2]) out.campos['rd-coronas-ciclos']=cor[2].trim();
    out.campos['rd-coronas-trabajo']=cor[3].trim().replace(/\s*min.*$/i,'');
    out.campos['rd-coronas-descanso']=cor[4].trim().replace(/\s*min.*$/i,'');
  }
  const posPorTexto = (t) => POSITIONS.find((p) => normTexto(p.db) === normTexto(t) || normTexto(p.label) === normTexto(t));
  const itemPorTexto = (t) => {
    const n = normTexto(t);
    if (n.includes('enfriamiento')) return 'enfriamiento';
    if (n.includes('dosificador') || n.includes('piston')) return 'dosificador';
    if (n.includes('jugo')) return 'jugo';
    if (n.includes('fuga')) return 'fuga';
    if (n.includes('corona')) return 'corona';
    if (n.includes('mecanico')) return 'mecanico';
    return null;
  };
  const aplicarLista = (lista, valor) => String(lista || '').split(';').forEach((parte) => {
    const m = /M\s*(\d+)\s+([^:]+):\s*(.+)/i.exec(parte.trim());
    if (!m) return;
    const pos = posPorTexto(m[2]); const item = itemPorTexto(m[3]);
    if (pos && item) out.checklist[`${m[1]}|${pos.db}|${item}`]=valor;
  });
  const si = /Checklist página 2 con SI:\s*([^\n.]+(?:\.[^\n]*)?)/i.exec(txt);
  if (si && !/sin SI/i.test(si[0])) aplicarLista(si[1].replace(/\.\s*No viene.*$/i,''), 'SI');
  const nv = /No viene\/no revisado:\s*([^\n]+)/i.exec(txt);
  if (nv) aplicarLista(nv[1].replace(/\.$/,''), 'NV');
  if (/Checklist página 2:/i.test(txt)) out.checklistConocido = true;
  const nt = /Temperaturas no tomadas[^:]*:\s*([^\n]+)/i.exec(txt);
  if (nt) nt[1].split(';').forEach((parte) => {
    const m = /M\s*(\d+)\s+(.+?)\s+(Libre|Cople)\.?$/i.exec(parte.trim());
    if (!m) return;
    const pos = posPorTexto(m[2]);
    if (pos) out.tempsNT[`${m[1]}|${pos.db}|${m[3]}`]='NT';
  });
  return out;
}
async function for021DatosRegistro(registro) {
  const ing = for021Ingenio(registro.ingenio, registro.ingenio_id);
  const ingenioNombre = ingenioKey(ing);
  const fecha = registro.capture_date || (registro.snapshot && registro.snapshot.fecha) || '';
  const tecnico = registro.technician_name || (registro.snapshot && registro.snapshot.tecnico) || '';
  let capture = { ...registro };
  let snapshot = registro.snapshot || snapshotRegistroDia(fecha, ingenioNombre, tecnico);
  let temps = {};
  let checklist = {};
  let campos = {};
  const aplicarDatos = (datos) => {
    if (!datos || typeof datos !== 'object') return;
    const c = datos.campos && typeof datos.campos === 'object' ? datos.campos : datos;
    Object.entries(c || {}).forEach(([k,v]) => {
      if (k !== 'temps' && k !== 'checklist' && v !== null && v !== undefined && v !== '') campos[k]=v;
    });
    if (datos.temps) temps = { ...temps, ...datos.temps };
    if (c && c.temps) temps = { ...temps, ...c.temps };
    if (datos.checklist) checklist = { ...checklist, ...datos.checklist };
    if (c && c.checklist) checklist = { ...checklist, ...c.checklist };
    // Datos anidados de Kara: kg escritos en el reporte (existencias y
    // consumo por aplicación). Nunca se confunden con la medida en cm.
    const kara = (datos.kara && typeof datos.kara === 'object') ? datos.kara : {};
    const medKg = kara.medidas_kg || datos.medidas_kg || c.medidas_kg || {};
    const mapaKg = { trasvase:'rd-med-trasvase-kg', coronas:'rd-med-coronas-kg',
      farval1:'rd-med-farval1-kg', farval2:'rd-med-farval2-kg',
      'farval-1':'rd-med-farval1-kg', 'farval-2':'rd-med-farval2-kg' };
    Object.entries(medKg || {}).forEach(([k,v]) => {
      if (mapaKg[k] && v !== null && v !== undefined && v !== '') campos[mapaKg[k]] = v;
    });
    const consKg = kara.consumo_dia_kg || datos.consumo_dia_kg || c.consumo_dia_kg || {};
    const aVis = (kg, sistema) => {
      const v = kgAUnidadVisible(kg, lubricanteDeAplicacion(ingenioNombre, sistema));
      return v === null ? kg : Math.round(v * 10) / 10;
    };
    if (consKg.chumaceras !== null && consKg.chumaceras !== undefined && consKg.chumaceras !== '')
      campos['reg-consumo-dia'] = aVis(consKg.chumaceras, 'chumaceras');
    if (consKg.coronas !== null && consKg.coronas !== undefined && consKg.coronas !== '')
      campos['rd-consumo-coronas'] = aVis(consKg.coronas, 'coronas');
    if (kara.modo_medida || datos.modo_medida) campos['rd-modo-medida'] = kara.modo_medida || datos.modo_medida;
  };
  // Cola local: captura y temperaturas aún sin subir.
  try {
    const caps = await localRows('captures');
    const capLocal = caps.map((i) => i.payload).find((c) =>
      (registro.client_uuid && c.client_uuid === registro.client_uuid) ||
      (c.capture_date === fecha && normTexto(c.technician_name) === normTexto(tecnico)));
    if (capLocal) capture = { ...capLocal, ...capture, notes:capture.notes || capLocal.notes };
    (await localRows('temperature_readings')).map((i) => i.payload)
      .filter((t) => t.capture_date === fecha &&
        (!registro.ingenio_id || !t.ingenio_id || t.ingenio_id === registro.ingenio_id))
      .forEach((t) => { temps[`${t.molino}|${t.position}|${t.side}`]=t.temperature_c; });
  } catch (e) { /* sigue con snapshot/remoto */ }
  if (snapshot) aplicarDatos(snapshot);
  // Supabase: captura completa, temperaturas y revisión de Kara como respaldo.
  if (!testMode && currentUser && navigator.onLine) {
    try {
      let q = sb.from('captures').select('*').eq('capture_date', fecha);
      if (registro.client_uuid) q = q.eq('client_uuid', registro.client_uuid);
      else if (registro.ingenio_id) q = q.eq('ingenio_id', registro.ingenio_id);
      const { data } = await q.limit(1);
      if (data && data[0]) capture = { ...capture, ...data[0] };
    } catch (e) { /* local basta */ }
    try {
      let q = sb.from('temperature_readings').select('*').eq('capture_date', fecha);
      if (capture.ingenio_id || registro.ingenio_id) q = q.eq('ingenio_id', capture.ingenio_id || registro.ingenio_id);
      const { data } = await q.limit(500);
      (data || []).forEach((t) => { temps[`${t.molino}|${t.position}|${t.side}`]=t.temperature_c; });
    } catch (e) { /* local basta */ }
    try {
      const { data } = await sb.from('report_reviews').select('datos,ingenio,fecha,tecnico')
        .eq('fecha', fecha).order('created_at', { ascending:false }).limit(20);
      const rev = (data || []).find((r) => r.datos &&
        normTexto(r.ingenio).includes(normTexto(ing.name)) &&
        (!ing.tandem || normTexto(r.ingenio).includes('tandem ' + ing.tandem.toLowerCase())));
      if (rev) aplicarDatos(rev.datos);
    } catch (e) { /* sin revisión remota */ }
  }
  const notas = for021ParseNotes(capture.notes, ingenioNombre);
  campos = { ...notas.campos, ...campos };
  temps = { ...notas.tempsNT, ...temps };
  if (notas.checklistConocido) {
    for (let m=1;m<=ing.molinos;m++) POSITIONS.forEach((p) => FOR021_CHECK.forEach((it) => {
      const k=`${m}|${p.db}|${it.key}`; if (!checklist[k]) checklist[k]='NO';
    }));
  }
  checklist = { ...notas.checklist, ...checklist };
  return { registro, capture, snapshot, campos, temps, checklist, notas,
    ingenio:ing, ingenioNombre, molinos:ing.molinos, fecha, tecnico };
}
function for021Val(d, ids, fallback) {
  for (const id of ids) {
    const v = d.campos[id];
    if (v !== null && v !== undefined && v !== '' && v !== '—') return v;
  }
  return fallback ?? '';
}
function for021Tiempo(v) {
  if (v === null || v === undefined || v === '') return '';
  return typeof tiempoParaMostrar === 'function' ? tiempoParaMostrar(v) : v;
}
function for021Header(d, pagina) {
  return `<div class="for021-head">
    <img class="for021-logo" src="icons/laapsa-logo.png" alt="LAAPSA">
    <div class="for021-title">Rutina de Inspección en Molienda</div>
    <div class="for021-code">FOR-021.${d.molinos}</div>
  </div><div class="for021-page-num">${pagina}</div>`;
}
function for021Footer() {
  return `<div class="for021-footer">
    <div>Cuarta No. 333, Col. La Aurora. C.P. 25298 Saltillo, Coah. Tel(844)4320898<br>
    Fax (844)432-0078 Cel. (33)3105-1716, (284)1009682&nbsp;&nbsp; <span class="for021-link">Kevin.garcia@laapsa.com.mx</span><br>
    <span class="for021-link">laapsa@laapsa.com.ar</span></div>
    <img class="for021-klantenn" src="icons/klantenn-logo.png" alt="kläntenn">
  </div>`;
}
function for021Observaciones(texto) {
  const lineas = String(texto || '').split(/\n/).filter(Boolean);
  let filas = '';
  for (let i=0;i<6;i++) filas += `<tr><td>${i===0 ? 'Observaciones: ' : ''}${esc(lineas[i] || (i===0 ? lineas.join(' ') : ''))}</td></tr>`;
  // Si todo cabe en una línea lógica, no repetirlo en las demás.
  if (lineas.length <= 1) filas = `<tr><td>Observaciones: ${esc(lineas[0] || '')}</td></tr>` + '<tr><td></td></tr>'.repeat(5);
  return `<table class="for021-obs"><tbody>${filas}</tbody></table>`;
}
function for021Render(d) {
  const c = d.capture || {};
  const bomba = for021Val(d, ['reg-bomba'], c.farval_pump || '');
  const esBomba2 = /(?:bomba\s*2|farval\s*2)/i.test(String(bomba));
  const ciclosCh = for021Val(d, ['reg-ciclos'], c.work_cycles || '');
  const trabajoCh = for021Tiempo(for021Val(d, ['reg-trabajo'], c.work_minutes));
  const paroCh = for021Tiempo(for021Val(d, ['reg-descanso'], c.rest_minutes));
  const modoCor = for021Val(d, ['rd-coronas-modo'], '');
  const ciclosCor = modoCor === 'tiempo' ? 'Por tiempo' : for021Val(d, ['rd-coronas-ciclos'], '');
  const trabajoCor = for021Tiempo(for021Val(d, ['rd-coronas-trabajo'], ''));
  const paroCor = for021Tiempo(for021Val(d, ['rd-coronas-descanso'], ''));
  const unidad = for021Val(d, ['rd-unidad'], 'cm');
  const medida = (id) => {
    const v = for021Val(d, [id], '');
    return v === '' ? '' : `${v} ${unidad === 'pulgadas' ? 'PULG.' : 'CM.'}`;
  };
  const num = (v) => {
    if (v === null || v === undefined || v === '' || v === '—') return null;
    const n = Number(String(v).replace(',', '.').replace(/[^0-9.\-]/g, ''));
    return Number.isFinite(n) ? n : null;
  };
  const lubsF021 = lubricantesDeIngenio(d.ingenioNombre || '');
  const fmtKg = (n, sistema) => n === null ? ''
    : `${Math.round(kgAUnidadVisible(n, lubsF021[sistema]) * 10) / 10} ${esLubricanteBR(lubsF021[sistema]) ? 'LITROS' : 'KG.'}`;
  // Kg de existencia: primero el kg escrito en el reporte (Kara); si no
  // viene, se calcula desde la medida. Tambo 2.345 kg/cm y Farval
  // 1.496 kg/cm con 46K (densidad 0.9), escalados por densidad si el
  // lubricante viene en los datos. Farval medido por vacío:
  // existencia = (77 - vacío) x factor. Pulgadas se convierten a cm.
  const DENS = { '46k':0.9, 'ntx':0.889, 'viscopren':0.889, 'br25000':0.892, '25000':0.892 };
  const densidadDe = (ids) => {
    const lub = String(for021Val(d, ids, '')).toLowerCase().replace(/\s+/g, '');
    for (const k of Object.keys(DENS)) if (lub.includes(k)) return DENS[k];
    return 0.9;
  };
  const modoMedida = String(for021Val(d, ['rd-modo-medida','modo-medida','modo_medida'], '')).toLowerCase();
  const kgExistencia = (medId, kgIds, tipo, lubIds, sistema) => {
    const escrito = num(for021Val(d, kgIds, ''));
    if (escrito !== null) return fmtKg(escrito, sistema);
    const med = num(for021Val(d, [medId], ''));
    if (med === null) return '';
    const cm = unidad === 'pulgadas' ? med * 2.54 : med;
    const factor = (typeof cgFactorKgCm === 'function')
      ? cgFactorKgCm(tipo, lubsF021[sistema] || '46K', d.ingenioNombre || '')
      : (tipo === 'farval' ? 1.496 : 2.345) * (densidadDe(lubIds) / 0.9);
    const nivelCm = (tipo === 'farval' && /vac/.test(modoMedida)) ? Math.max(0, 77 - cm) : cm;
    return fmtKg(nivelCm * factor, sistema);
  };
  const consumoChCampo = for021Val(d, ['reg-consumo-dia','rd-consumo-chumaceras'], '');
  const consumoCh = consumoChCampo !== '' ? consumoChCampo
    : (c.consumption_day_kg === null || c.consumption_day_kg === undefined ? ''
      : Math.round(kgAUnidadVisible(c.consumption_day_kg, lubsF021.chumaceras) * 10) / 10);
  // Coronas: solo su consumo explícito. rd-consumo-calc es el TOTAL
  // calculado (chumaceras + coronas), nunca el consumo de coronas ni
  // la medida en cm; si no hay explícito y el total supera a
  // chumaceras, coronas = total - chumaceras.
  let consumoCor = for021Val(d, ['rd-consumo-coronas','reg-consumo-coronas'], '');
  if (consumoCor === '') {
    const presentesF = [lubsF021.chumaceras, lubsF021.coronas, lubsF021.transmisiones].filter(Boolean);
    const todoBRF = presentesF.length > 0 && presentesF.every((l) => esLubricanteBR(l));
    const totalVisible = num(for021Val(d, ['rd-consumo-calc'], ''));
    const totalKg = totalVisible === null ? null
      : (todoBRF ? unidadVisibleAKg(totalVisible, 'BR25000') : totalVisible);
    const chKg = unidadVisibleAKg(num(consumoCh), lubsF021.chumaceras);
    if (totalKg !== null && chKg !== null && totalKg > chKg)
      consumoCor = Math.round(kgAUnidadVisible(totalKg - chKg, lubsF021.coronas) * 10) / 10;
  }
  const fmtConsumoF021 = (v, sistema) => v === '' || v === null || v === undefined ? ''
    : `${v} ${esLubricanteBR(lubsF021[sistema]) ? 'LITROS' : 'KG.'}`;
  const obs1 = for021Val(d, ['reg-notas','observaciones'], d.notas.observaciones || '');
  const obs2 = for021Val(d, ['reg-notas-p2','observaciones-p2','rd-observaciones-p2'], obs1);
  const dato = (v) => `<span class="for021-dato">${esc(v ?? '')}</span>`;
  const bloqueCh = (n) => {
    const activo = esBomba2 ? n===2 : n===1;
    return `<div><strong>CICLOS CHUMACERAS ${n}:</strong> ${dato(activo?ciclosCh:'')}<br>
      TIEMPO DE PARO: ${dato(activo?paroCh:'')}<br>
      TIEMPO DE TRABAJO: ${dato(activo?trabajoCh:'')}<br>
      EN OPERACIÓN: SI ${activo?'☑':'☐'}&nbsp; NO ☐</div>`;
  };
  let filasTemp = '';
  for (let m=1;m<=d.molinos;m++) {
    POSITIONS.forEach((p,idx) => {
      const libre = d.temps[`${m}|${p.db}|Libre`];
      const cople = d.temps[`${m}|${p.db}|Cople`];
      filasTemp += `<tr>${idx===0?`<td class="for021-molino" rowspan="5">${m}</td>`:''}
        <td class="for021-pos">${p.label}:</td><td></td><td></td>
        <td class="for021-temp">${esc(libre ?? '')}</td><td class="for021-temp">${esc(cople ?? '')}</td>
        <td></td><td></td><td></td><td></td></tr>`;
    });
  }
  const pagina1 = `<section class="for021-page">
    ${for021Header(d,1)}
    <div class="for021-meta">
      <div>INGENIO: ${dato(d.ingenioNombre)}</div><div>DEPARTAMENTO: ${dato(for021Val(d,['reg-departamento','departamento'],'Molinos'))}</div>
      <div>FECHA: ${dato(for021Fecha(d.fecha))}</div><div>ELABORO: ${dato(d.tecnico)}</div>
    </div>
    <div class="for021-main">
      <table class="for021-table for021-temp-table"><thead>
        <tr><th class="for021-vertical">M<br>O<br>L<br>No.</th><th>Chumacera:</th><th colspan="2">Agua<br>auxiliar</th>
        <th colspan="2">Fecha: ${esc(for021Fecha(d.fecha))}<br>Hora: ${esc(for021Val(d,['reg-hora','hora'],''))}<br>T. Ambiente: ${esc(for021Val(d,['reg-temp-ambiente','temp-ambiente'],''))}</th>
        <th colspan="2">Fecha:<br>Hora:<br>T. Ambiente:</th><th colspan="2">Fecha:<br>Hora:<br>T. Ambiente:</th></tr>
        <tr><th></th><th></th><th>LL</th><th>LC</th><th>Lado<br>Libre</th><th>Lado<br>Motriz</th><th>Lado<br>Libre</th><th>Lado<br>Motriz</th><th>Lado<br>Libre</th><th>Lado<br>Motriz</th></tr>
      </thead><tbody>${filasTemp}</tbody></table>
      <aside class="for021-side">
        ${bloqueCh(1)}${bloqueCh(2)}
        <div><strong>CICLOS CORONAS:</strong> ${dato(ciclosCor)}<br>
          TIEMPO DE PARO: ${dato(paroCor)}<br>TIEMPO DE TRABAJO: ${dato(trabajoCor)}</div>
        <div>Día de zafra: ${dato(for021Val(d,['reg-dia-zafra','dia-zafra'],''))} TCH: ${dato(for021Val(d,['reg-tch','tch'],''))}<br>
          Caña molida: ${dato(for021Val(d,['reg-cana-molida','cana-molida'],''))}</div>
        <div><strong>INVENTARIO:</strong><br>
          ALMACEN: ${dato(for021Val(d,['rd-inv-46k'],''))} TAMBOS 46K<br>
          ALMACEN: ${dato(for021Val(d,['rd-inv-ntx'],''))} TAMBOS NTX<br>
          ALMACEN: ${dato(for021Val(d,['rd-inv-25000'],''))} TAMBOS 25000 (200 LITROS C/U)</div>
        <div>TRASVASE: ${dato(kgExistencia('rd-med-trasvase',['rd-med-trasvase-kg','trasvase-kg'],'tambo',['rd-lubricante-trasvase','rd-lubricante-chumaceras','lubricante'],'chumaceras'))} ${dato(medida('rd-med-trasvase'))}<br>
          CORONAS: ${dato(kgExistencia('rd-med-coronas',['rd-med-coronas-kg','coronas-kg'],'tambo',['rd-lubricante-coronas','lubricante-coronas'],'coronas'))} ${dato(medida('rd-med-coronas'))}<br>
          FARVAL 1: ${dato(kgExistencia('rd-med-farval1',['rd-med-farval1-kg','farval1-kg'],'farval',['rd-lubricante-chumaceras','lubricante'],'chumaceras'))} ${dato(medida('rd-med-farval1'))}<br>
          FARVAL 2: ${dato(kgExistencia('rd-med-farval2',['rd-med-farval2-kg','farval2-kg'],'farval',['rd-lubricante-chumaceras','lubricante'],'chumaceras'))} ${dato(medida('rd-med-farval2'))}</div>
        <div><strong>CONSUMO DEL DIA:</strong><br>Chumaceras: ${dato(fmtConsumoF021(consumoCh, 'chumaceras'))}<br>Coronas: ${dato(fmtConsumoF021(consumoCor, 'coronas'))}</div>
        <div class="for021-extra">Bomba en servicio: ${dato(bomba)}<br>Presión: ${dato(for021Val(d,['reg-presion'],c.pressure ?? ''))}</div>
      </aside>
    </div>
    ${for021Observaciones(obs1)}
    ${for021Footer()}
  </section>`;
  let filasCheck = '';
  for (let m=1;m<=d.molinos;m++) {
    POSITIONS.forEach((p,idx) => {
      const celdas = FOR021_CHECK.map((it) => {
        const v = d.checklist[`${m}|${p.db}|${it.key}`] || '';
        const gris = p.db === 'Donelly' && (it.key === 'enfriamiento' || it.key === 'corona');
        return `<td class="${gris?'for021-gris':''}">${v==='SI'?'✓':(v==='NV'?'NV':'')}</td><td class="${gris?'for021-gris':''}">${v==='NO'?'✓':''}</td>`;
      }).join('');
      filasCheck += `<tr>${idx===0?`<td class="for021-molino" rowspan="5">${m}</td>`:''}<td class="for021-pos">${p.label}:</td>${celdas}</tr>`;
    });
  }
  const pagina2 = `<section class="for021-page">
    ${for021Header(d,2)}
    <div class="for021-recibio">RECIBIÓ <span class="for021-linea"></span> <span class="for021-linea corta"></span></div>
    <p class="for021-instruccion">Marca con una <strong>✔</strong> la casilla si trabaja correctamente, si hay alguna anomalía colocar “LL” o “LC” y explique en observaciones.</p>
    <table class="for021-table for021-check-table"><thead>
      <tr><th class="for021-vertical" rowspan="2">M<br>O<br>L<br>No.</th><th rowspan="2">Equipo:</th>
      ${FOR021_CHECK.map((it) => `<th colspan="2">${it.label}</th>`).join('')}</tr>
      <tr>${FOR021_CHECK.map(() => '<th>SI</th><th>NO</th>').join('')}</tr>
    </thead><tbody>${filasCheck}</tbody></table>
    ${for021Observaciones(obs2)}
    ${for021Footer()}
  </section>`;
  return pagina1 + pagina2;
}
async function abrirDetalleRegistro(registro, descargar) {
  showView('detalle-registro');
  const wrap = $('detalle-for021');
  const msg = $('detalle-msg');
  if (wrap) wrap.textContent = 'Cargando formato FOR-021…';
  if (msg) msg.textContent = '';
  try {
    const d = await for021DatosRegistro(registro);
    detalleRegistroActual = d;
    if (wrap) wrap.innerHTML = for021Render(d);
    document.title = for021NombreArchivo(d).replace(/\.pdf$/i,'');
    if (msg) msg.textContent = `${d.ingenioNombre} · ${for021Fecha(d.fecha)} · FOR-021.${d.molinos} (${d.molinos} molinos)`;
    window.scrollTo({ top:0, behavior:'smooth' });
    if (descargar) setTimeout(descargarDetalleRegistro, 350);
  } catch (e) {
    if (wrap) wrap.innerHTML = `<p class="notice error">No se pudo abrir el formato: ${esc(e.message || e)}</p>`;
  }
}
function descargarDetalleRegistro() {
  if (!detalleRegistroActual) return;
  const anterior = document.title;
  document.title = for021NombreArchivo(detalleRegistroActual).replace(/\.pdf$/i,'');
  const msg = $('detalle-msg');
  if (msg) msg.textContent = `Elige “Guardar como PDF”. Nombre sugerido: ${for021NombreArchivo(detalleRegistroActual)}`;
  window.print();
  setTimeout(() => { document.title = anterior; }, 1000);
}
const detalleVolver = $('detalle-volver');
if (detalleVolver) detalleVolver.addEventListener('click', () => showView('historial'));
const detalleImprimir = $('detalle-imprimir');
if (detalleImprimir) detalleImprimir.addEventListener('click', descargarDetalleRegistro);
const detalleDescargar = $('detalle-descargar');
if (detalleDescargar) detalleDescargar.addEventListener('click', descargarDetalleRegistro);
const detalleCompartir = $('detalle-compartir');
if (detalleCompartir) detalleCompartir.addEventListener('click', async () => {
  if (!detalleRegistroActual) return;
  const d = detalleRegistroActual;
  const texto = `Rutina FOR-021.${d.molinos} · ${d.ingenioNombre} · ${for021Fecha(d.fecha)} · ${d.tecnico}`;
  try {
    if (navigator.share) await navigator.share({ title:texto, text:texto, url:location.href });
    else if (navigator.clipboard) {
      await navigator.clipboard.writeText(texto);
      $('detalle-msg').textContent = 'Datos del registro copiados. Para enviar el PDF usa Descargar registro.';
    } else descargarDetalleRegistro();
  } catch (e) { /* canceló compartir */ }
});

/* ---------- Realtime (refresh signal only; sync is the outbox) ---------- */
let realtimeOn = false;
function subscribeRealtime() {
  if (testMode) return; // test mode: no Supabase calls at all
  if (realtimeOn) return; realtimeOn = true;
  ['captures', 'temperature_readings', 'anomalies', 'tank_logs', 'checkins', 'stock_movements'].forEach((table) => {
    sb.channel('laapsa-' + table).on('postgres_changes', { event: '*', schema: 'public', table }, () => {
      loadHoy(); loadHistorial(); loadChecador();
    }).subscribe();
  });
}

/* ---------- Anomalías / Registro de hallazgos (FOR-024) ----------
   Sin fecha de compromiso (Kevin, 19/12/2026). El listado es el
   registro completo de hallazgos: No. | Fecha de inicio | Hallazgo |
   Evidencia fotográfica del hallazgo | A quién se reportó |
   Fecha de cierre | Evidencia del cierre. */
let anomalyPhotoBlob = null;
function anBinderFoto(inputIds, previewId, setBlob) {
  const elegir = async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const blob = await compressImage(file);
    setBlob(blob);
    const prev = $(previewId);
    if (prev) { prev.src = URL.createObjectURL(blob); prev.classList.remove('hidden'); }
    e.target.value = '';
  };
  inputIds.forEach((id) => { const el = $(id); if (el) el.addEventListener('change', elegir); });
}
anBinderFoto(['an-foto', 'an-foto-galeria'], 'an-foto-preview', (b) => { anomalyPhotoBlob = b; });
async function compressImage(file) {
  // Downscale to max 1280 px, JPEG ~0.8 — keeps the 1 GB Storage budget usable.
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 1280 / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bmp.width * scale); canvas.height = Math.round(bmp.height * scale);
    canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
    return await new Promise((res) => canvas.toBlob((b) => res(b || file), 'image/jpeg', 0.8));
  } catch (e) { return file; }
}

/* Foto extra (evidencia del cierre): sube directo al
   bucket anomaly-photos y se enlaza en closure_photo_path.
   Si no hay sesión/internet, o la fila aún no
   existe en el servidor, el blob queda en localStorage (base64) como
   pendiente y se reintenta al cargar anomalías o volver internet,
   sin perder el registro principal. */
const AN_FOTOS_PENDIENTES_KEY = 'laapsa_anomalia_fotos_pendientes_v1';
function anFotosPendientes() {
  try { const r = JSON.parse(localStorage.getItem(AN_FOTOS_PENDIENTES_KEY) || '[]'); return Array.isArray(r) ? r : []; }
  catch (e) { return []; }
}
function anGuardarFotosPendientes(rows) {
  try { localStorage.setItem(AN_FOTOS_PENDIENTES_KEY, JSON.stringify(rows)); return true; }
  catch (e) { return false; }
}
function blobToDataURL(blob) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob);
  });
}
async function dataURLToBlob(dataUrl) {
  const res = await fetch(dataUrl);
  return res.blob();
}
async function anSubirYEnlazarFotoExtra(key, matchField, tipo, blob) {
  const col = 'closure_photo_path';
  const path = `anomalies/${key}-${tipo}.jpg`;
  const { error: upErr } = await sb.storage.from(BUCKET).upload(path, blob, { contentType: 'image/jpeg', upsert: true });
  if (upErr) throw upErr;
  const { data, error } = await sb.from('anomalies').update({ [col]: path }).eq(matchField, key).select('id');
  if (error) throw error;
  if (!data || !data.length) throw new Error('La fila aún no está en el servidor');
  return path;
}
async function anFotoExtra(key, matchField, tipo, blob) {
  if (!blob) return true;
  if (!testMode && currentUser && navigator.onLine) {
    try { await anSubirYEnlazarFotoExtra(key, matchField, tipo, blob); return true; }
    catch (e) { console.warn('Foto extra de anomalía pendiente:', e.message || e); }
  }
  try {
    const pendientes = anFotosPendientes().filter((p) => !(p.key === key && p.tipo === tipo));
    pendientes.push({ key, matchField, tipo, base64: await blobToDataURL(blob), createdAt: new Date().toISOString() });
    return anGuardarFotosPendientes(pendientes);
  } catch (e) { return false; }
}
async function anReintentarFotosExtra() {
  if (testMode || !currentUser || !navigator.onLine) return;
  const pendientes = anFotosPendientes().filter((p) => p.tipo === 'cierre');
  if (!pendientes.length) { anGuardarFotosPendientes([]); return; }
  const quedan = [];
  for (const p of pendientes) {
    try {
      const blob = await dataURLToBlob(p.base64);
      await anSubirYEnlazarFotoExtra(p.key, p.matchField, p.tipo, blob);
    } catch (e) { quedan.push(p); }
  }
  anGuardarFotosPendientes(quedan);
}
window.addEventListener('online', () => { anReintentarFotosExtra().catch(() => {}); });

function anIngenioNombre(a) {
  if (a.ingenio_local_nombre) return a.ingenio_local_nombre;
  const row = (ingeniosFromDb || []).find((r) => r.id === a.ingenio_id);
  if (row) return row.tandem ? `${row.name} · Tándem ${row.tandem}` : row.name;
  return '—';
}
function anFotoHtml(etiqueta, path, localUrl) {
  if (localUrl) return `<div class="muted small">${esc(etiqueta)}:<br><a href="${localUrl}" target="_blank" rel="noopener"><img class="photo-preview" style="max-height:160px" alt="${esc(etiqueta)}" src="${localUrl}"></a></div>`;
  if (path) return `<div class="muted small">${esc(etiqueta)}:<br><span data-an-foto-path="${esc(path)}">Cargando foto…</span></div>`;
  return `<div class="muted small">${esc(etiqueta)}: sin foto</div>`;
}
async function anPintarFotosServidor(list) {
  const spans = list.querySelectorAll('[data-an-foto-path]');
  for (const span of spans) {
    try {
      const { data, error } = await sb.storage.from(BUCKET).createSignedUrl(span.dataset.anFotoPath, 3600);
      if (error || !data) throw error || new Error('sin enlace');
      span.innerHTML = `<a href="${data.signedUrl}" target="_blank" rel="noopener"><img class="photo-preview" style="max-height:160px" alt="Evidencia fotográfica" src="${data.signedUrl}"></a>`;
    } catch (e) { span.textContent = 'Foto no disponible'; }
  }
}
let anCacheRows = null;
function anFechaCreacion(a) {
  const c = String(a.created_at || a.createdAt || '');
  return c ? c.slice(0, 10) : (a.anomaly_date || '—');
}
function anDiasAbierto(a) {
  const ini = new Date((a.anomaly_date || anFechaCreacion(a)) + 'T00:00:00');
  const fin = a.status === 'cerrada' && a.closure_date
    ? new Date(a.closure_date + 'T00:00:00') : new Date();
  if (isNaN(ini) || isNaN(fin)) return null;
  return Math.max(0, Math.round((fin - ini) / 86400000));
}
function anRenderHallazgos(list, rows) {
  anCacheRows = rows;
  // Numeración del registro: cronológica por fecha de inicio (como el FOR-024).
  const ordenadas = [...rows].sort((a, b) =>
    String(a.anomaly_date || '').localeCompare(String(b.anomaly_date || '')) ||
    String(a.created_at || a.createdAt || '').localeCompare(String(b.created_at || b.createdAt || '')));
  ordenadas.forEach((a, i) => { a._no = i + 1; });
  const filtroIng = ($('an-filtro-ingenio') || {}).value || '';
  const q = (($('an-buscar') || {}).value || '').trim().toLowerCase();
  const filtroEstado = ($('an-filtro-estado') || {}).value || '';
  const visibles = ordenadas.filter((a) => {
    if (filtroIng && ingenioIdByKey(filtroIng) !== a.ingenio_id &&
        normTexto(anIngenioNombre(a)) !== normTexto(filtroIng)) return false;
    if (filtroEstado === 'abierta' && a.status === 'cerrada') return false;
    if (filtroEstado === 'cerrada' && a.status !== 'cerrada') return false;
    if (q && !`${a.title} ${a.description || ''} ${a.responsible || ''} ${anIngenioNombre(a)} ${a.anomaly_date}`.toLowerCase().includes(q)) return false;
    return true;
  });
  list.innerHTML = visibles.length ? `<p class="muted">Total: <strong>${visibles.length}</strong> hallazgo(s) · ${visibles.filter((a) => a.status !== 'cerrada').length} abierta(s)</p>` +
    visibles.map((a) => `
    <div class="list-item">
      <strong>No. ${a._no} · ${esc(a.title)}</strong>
      <span class="badge ${a.status === 'cerrada' ? 'ok' : 'bad'}">${a.status === 'cerrada' ? 'Cerrada' : 'Abierta'}</span>
      ${a._pendiente ? '<span class="badge warn">pendiente de subir</span>' : ''}
      <div class="muted small">Ingenio: ${esc(anIngenioNombre(a))} · Fecha de inicio: ${esc(a.anomaly_date || '—')}</div>
      ${a.description ? `<div>${esc(a.description)}</div>` : ''}
      ${anFotoHtml('Evidencia fotográfica del hallazgo', a.photo_path, a._fotoHallazgoLocal)}
      <div class="muted small">A quién se reportó: ${esc(a.responsible || '—')}</div>
      <div class="muted small">Fecha de creación: ${esc(anFechaCreacion(a))} · Días abierto: ${anDiasAbierto(a) === null ? '—' : anDiasAbierto(a)}${a.status === 'cerrada' ? '' : ' (y contando)'}</div>
      <div class="muted small">Fecha de cierre: ${a.status === 'cerrada' ? esc(a.closure_date || '—') : 'Abierta'}${a.closure_notes ? ' · ' + esc(a.closure_notes) : ''}</div>
      ${anFotoHtml('Evidencia fotográfica del cierre', a.closure_photo_path, a._fotoCierreLocal)}
      ${a.status !== 'cerrada' ? `
      <div style="margin-top:8px">
        <label class="muted small">Foto evidencia del cierre (opcional)
          <input type="file" accept="image/*" capture="environment" data-an-cierre-foto="${esc(a._closeKey)}"></label>
        <input type="text" placeholder="Notas de cierre (opcionales)" data-an-cierre-notas="${esc(a._closeKey)}" style="margin:6px 0">
        <button class="btn btn-ghost" type="button" data-an-cerrar="${esc(a._closeKey)}">Cerrar hallazgo</button>
      </div>` : ''}
    </div>`).join('') : 'Sin hallazgos registrados.';
  list.querySelectorAll('[data-an-cerrar]').forEach((b) => b.addEventListener('click', () =>
    anCerrarHallazgo(b.dataset.anCerrar, ordenadas).catch((e) => showErr('No se pudo cerrar: ' + (e.message || e)))));
  if (!testMode) anPintarFotosServidor(list).catch(() => {});
}
async function anCerrarHallazgo(closeKey, rows) {
  const a = rows.find((r) => r._closeKey === closeKey);
  if (!a) return;
  const fotoInput = document.querySelector(`[data-an-cierre-foto="${CSS.escape(closeKey)}"]`);
  const notasInput = document.querySelector(`[data-an-cierre-notas="${CSS.escape(closeKey)}"]`);
  const notas = notasInput ? notasInput.value.trim() || null : null;
  const file = fotoInput && fotoInput.files && fotoInput.files[0];
  const blob = file ? await compressImage(file) : null;
  if (testMode || a._localId) {
    const patch = { status: 'cerrada', closure_date: todayMX(), closure_notes: notas };
    if (blob && testMode) patch.closure_photo_local = await blobToDataURL(blob);
    await outboxUpdate(a._localId, patch);
    // Pendiente local (no prueba): la foto del cierre se enlaza por
    // client_uuid cuando la fila llegue al servidor; nunca va en el payload.
    if (blob && !testMode) await anFotoExtra(a.client_uuid, 'client_uuid', 'cierre', blob);
    loadAnomalias();
    return;
  }
  // Closing needs a closure_date (schema CHECK). Never delete.
  const { error } = await sb.from('anomalies')
    .update({ status: 'cerrada', closure_date: todayMX(), closure_notes: notas }).eq('id', a.id);
  if (error) { showErr('No se pudo cerrar: ' + error.message); return; }
  if (blob) await anFotoExtra(a.id, 'id', 'cierre', blob);
  loadAnomalias();
}
$('anomalia-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const sel = $('an-ingenio').value;
  const ing = INGENIOS.find((i) => ingenioKey(i) === sel);
  const row = {
    client_uuid: uuid(), anomaly_date: $('an-fecha').value || todayMX(),
    ingenio_id: ing ? ingenioIdByKey(ingenioKey(ing)) : null, zafra: ZAFRA,
    title: $('an-titulo').value.trim(), description: $('an-desc').value.trim() || null,
    photo_path: null, reported_by: currentUser ? currentUser.id : null,
    reported_by_name: currentProfile ? currentProfile.full_name : null,
    responsible: $('an-resp').value.trim() || null, status: 'abierta',
  };
  if (testMode) row.ingenio_local_nombre = sel; // solo local, nunca se sincroniza
  const item = await saveQueued('anomalies', row, anomalyPhotoBlob);
  anomalyPhotoBlob = null;
  $('an-foto-preview').classList.add('hidden');
  e.target.reset(); $('an-fecha').value = todayMX();
  await loadAnomalias(); await updateSyncBar();
});
async function loadAnomalias() {
  const list = $('anomalias-list'); if (!list) return;
  list.textContent = 'Cargando…';
  const fotoPendienteLocal = (key, tipo) => {
    const p = anFotosPendientes().find((x) => x.key === key && x.tipo === tipo);
    return p ? p.base64 : null;
  };
  if (testMode) {
    const items = await localRows('anomalies');
    const rows = items.map((it) => ({
      ...it.payload, _localId: it.id, _closeKey: it.id, createdAt: it.createdAt,
      _fotoHallazgoLocal: it.photoBlob ? URL.createObjectURL(it.photoBlob) : null,
      _fotoCierreLocal: it.payload.closure_photo_local || null,
    }));
    anRenderHallazgos(list, filtrarPorIngenio(rows, (a) => anIngenioNombre(a), (a) => a.ingenio_id));
    return;
  }
  try {
    await anReintentarFotosExtra().catch(() => {});
    const cols = 'id,client_uuid,title,description,status,anomaly_date,ingenio_id,responsible,photo_path,closure_date,closure_notes,closure_photo_path,created_at';
    let { data, error } = await sb.from('anomalies').select(cols).order('anomaly_date', { ascending: true }).limit(500);
    if (error) {
      // Columnas nuevas aún no aplicadas en BD: listar sin ellas.
      ({ data, error } = await sb.from('anomalies')
        .select('id,client_uuid,title,description,status,anomaly_date,ingenio_id,responsible,photo_path,closure_date,closure_notes,created_at')
        .order('anomaly_date', { ascending: true }).limit(500));
      if (error) throw error;
    }
    const rows = (data || []).map((a) => ({
      ...a, _closeKey: a.id,
      _fotoCierreLocal: a.closure_photo_path ? null : fotoPendienteLocal(a.id, 'cierre'),
    }));
    // Pendientes locales que aún no llegan al servidor: también son registro.
    const enServidor = new Set(rows.map((a) => a.client_uuid));
    for (const it of await localRows('anomalies')) {
      if (it.testOnly || enServidor.has(it.payload.client_uuid)) continue;
      rows.push({
        ...it.payload, _localId: it.id, _closeKey: it.id, _pendiente: true, createdAt: it.createdAt,
        _fotoHallazgoLocal: it.photoBlob ? URL.createObjectURL(it.photoBlob) : null,
        _fotoCierreLocal: it.payload.closure_photo_local || null,
      });
    }
    anRenderHallazgos(list, filtrarPorIngenio(rows, (a) => anIngenioNombre(a), (a) => a.ingenio_id));
  } catch (e) { list.textContent = 'No se pudo cargar: ' + (e.message || e); }
}
document.addEventListener('input', (e) => {
  if (e.target && (e.target.id === 'an-buscar' || e.target.id === 'an-filtro-ingenio' || e.target.id === 'an-filtro-estado')) {
    const list = $('anomalias-list');
    if (list && anCacheRows) anRenderHallazgos(list, anCacheRows); else loadAnomalias();
  }
});

/* ---------- Consumos y stock ---------- */
/* kg for a tank_log row. In Supabase consumption_kg is a generated
 * column; local (test-mode) rows only carry the inputs, so compute it. */
function tankKgFromRow(t) {
  if (t.consumption_kg != null) return Number(t.consumption_kg);
  return Math.PI * Number(t.radius_cm) * Number(t.radius_cm)
    * (Number(t.vacuum_start_cm) - Number(t.vacuum_end_cm)) / 1000 * Number(t.density_used);
}
/* Promedio semanal de stock fusionando fuentes, igual que Hoy:
 * 1) Consumo del día (tank_logs en Supabase + historial/canónico
 * local de este teléfono); 2) Registro del día en captures manda en
 * los sistemas que trae. Último valor por fecha y sistema, sin
 * sumar duplicados. Con menos de 7 días reportados se promedian
 * los días que haya (1 día -> promedio = ese día); antes solo se
 * leía captures y un consumo guardado hoy en Consumo del día
 * (Tres Valles 44/46.9, Kevin 20/12/2026) salía «sin datos».
 * capturas: [{fecha, hora, kg:{chumaceras,coronas,transmisiones}}]
 * consumos: [{fecha, hora, sistema, kgDia}] */
function promedioSemanalStock(capturas, consumos) {
  const porFechaSistema = new Map(); // fecha|sistema -> kg/día
  const poner = (fecha, sistema, kgDia) => {
    if (!fecha || !sistema || kgDia === null || kgDia === undefined || isNaN(Number(kgDia))) return;
    porFechaSistema.set(`${fecha}|${sistema}`, Number(kgDia));
  };
  [...(consumos || [])]
    .sort((a, b) => String(a.fecha || '').localeCompare(String(b.fecha || '')) ||
      String(a.hora || '').localeCompare(String(b.hora || '')))
    .forEach((c) => { if (c) poner(c.fecha, c.sistema, c.kgDia); });
  [...(capturas || [])]
    .sort((a, b) => String(a.fecha || '').localeCompare(String(b.fecha || '')) ||
      String(a.hora || '').localeCompare(String(b.hora || '')))
    .forEach((c) => {
      if (!c || !c.kg) return;
      ['chumaceras', 'coronas', 'transmisiones'].forEach((k) => poner(c.fecha, k, c.kg[k]));
    });
  const promedio = {};
  for (const ap of ['chumaceras', 'coronas', 'transmisiones']) {
    const vals = [...porFechaSistema.entries()]
      .filter(([k]) => k.endsWith('|' + ap)).map(([, v]) => v);
    promedio[ap] = vals.length
      ? { kgDia: vals.reduce((a, v) => a + v, 0) / vals.length, dias: vals.length }
      : null;
  }
  return promedio;
}
/* Tabla de stock (Kevin 20/12/2026): Lubricante | Aplicación |
 * Promedio semanal | Días cubiertos, por el ingenio elegido en
 * tk-ingenio (guard de permisos en permisos.js). Promedio: consumo
 * diario de los últimos 7 días fusionando captures con Consumo
 * del día (tank_logs/canónico, ver promedioSemanalStock), último
 * registro por día y sistema. Stock:
 * existencia en sistemas del último Registro del día (existencias
 * kg en notes) + tambos de almacén (inventario del último registro
 * o stock_items; en modo prueba, movimientos locales). Si ambas
 * aplicaciones usan el mismo lubricante, el almacén se reparte en
 * proporción al promedio de cada aplicación. */
const KG_POR_TAMBO = { '46K': 180, Viscopren: 190, BR25000: 178.4 };
const NOMBRE_LUBRICANTE = { '46K': '46K', Viscopren: 'Viscopren NTX', BR25000: 'BR25000' };
function claveLubricante(s) {
  const n = normTexto(s || '');
  if (n.includes('46k')) return '46K';
  if (n.includes('ntx') || n.includes('viscopren')) return 'Viscopren';
  if (n.includes('25000')) return 'BR25000';
  return null;
}
async function loadTablaStock() {
  const el = $('tk-tabla-stock');
  if (!el) return;
  const sel = $('tk-ingenio').value;
  const ingEl = $('tk-stock-ingenio');
  if (ingEl) ingEl.textContent = sel || 'elige ingenio';
  if (!sel) { el.innerHTML = '<p class="muted">Elige el ingenio para ver su stock.</p>'; return; }
  if (typeof puedeVerIngenioKey === 'function' && !puedeVerIngenioKey(sel)) {
    el.innerHTML = '<p class="muted">Sin autorización para ver datos de este ingenio.</p>'; return;
  }
  const num = (v) => (v === null || v === undefined || v === '' || isNaN(Number(v))) ? null : Number(v);
  const deNota = (s) => (!s || s === '—') ? null : num(String(s).replace(',', '.'));
  try {
    const hoy = todayMX();
    const desde = new Date(hoy + 'T12:00:00'); desde.setDate(desde.getDate() - 6);
    const desdeTxt = desde.toISOString().slice(0, 10);
    const ingId = ingenioIdByKey(sel);
    let caps = [];
    let tambosAlmacen = {}; // clave lubricante -> tambos
    /* Consumo del día (tank_logs + local) para el promedio: sin esto
     * un consumo guardado sin Registro del día salía «sin datos». */
    const consumos = [];
    const tankUuids = new Set();
    const circuitoSistema = { chumaceras: 'chumaceras', coronas: 'coronas', transmisiones: 'transmisiones' };
    const agregarTankLog = (t) => {
      const sistema = circuitoSistema[normTexto(t.circuit)];
      if (!sistema || !t.log_date || t.log_date < desdeTxt || t.log_date > hoy) return;
      let kgDia = num(t.consumption_24h_kg);
      if (kgDia === null && num(t.consumption_kg) !== null) {
        const horas = num(t.hours_measured) || 24;
        kgDia = Math.round((Number(t.consumption_kg) / (horas / 24)) * 10) / 10;
      }
      if (kgDia === null) return;
      if (t.client_uuid) tankUuids.add(t.client_uuid);
      consumos.push({ fecha: t.log_date, hora: t.created_at || null, sistema, kgDia });
    };
    if (!testMode) {
      let q = sb.from('captures')
        .select('client_uuid,ingenio_id,capture_date,consumption_day_kg,notes,created_at')
        .gte('capture_date', desdeTxt).lte('capture_date', hoy)
        .order('created_at', { ascending: true }).limit(500);
      if (ingId) q = q.eq('ingenio_id', ingId);
      const { data, error } = await q;
      if (error) throw error;
      caps = (data || []).map((c) => ({ ...c, ingenio: ingenioNombrePorId(c.ingenio_id), hora: c.created_at }));
      // Último registro del ingenio (para inventario/existencias, aunque sea anterior a la ventana).
      let qUlt = sb.from('captures').select('client_uuid,ingenio_id,capture_date,notes,created_at')
        .order('capture_date', { ascending: false }).order('created_at', { ascending: false }).limit(50);
      if (ingId) qUlt = qUlt.eq('ingenio_id', ingId);
      const { data: ult } = await qUlt;
      (ult || []).forEach((c) => caps.push({ ...c, ingenio: ingenioNombrePorId(c.ingenio_id), hora: c.created_at, _soloStock: true }));
      const { data: stockCrudo } = await sb.from('stock_items').select('lubricant,drums_on_hand,ingenio_id');
      filtrarPorIngenio(stockCrudo, null, (x) => x.ingenio_id)
        .filter((s) => !ingId || s.ingenio_id === ingId)
        .forEach((s) => { const k = claveLubricante(s.lubricant); if (k) tambosAlmacen[k] = Number(s.drums_on_hand) || 0; });
      /* tank_logs de los últimos 7 días de este ingenio (fuente
       * compartida: se ve aunque se haya guardado en otro teléfono).
       * Si esta consulta falla, el promedio sigue con captures/local. */
      try {
        let qTanks = sb.from('tank_logs')
          .select('client_uuid,ingenio_id,log_date,circuit,consumption_24h_kg,consumption_kg,hours_measured,created_at')
          .gte('log_date', desdeTxt).lte('log_date', hoy)
          .order('created_at', { ascending: true }).limit(1000);
        if (ingId) qTanks = qTanks.eq('ingenio_id', ingId);
        const { data: tanks, error: errTanks } = await qTanks;
        if (errTanks) throw errTanks;
        (tanks || [])
          .filter((t) => ingId ? t.ingenio_id === ingId
            : normTexto(ingenioNombrePorId(t.ingenio_id)) === normTexto(sel))
          .forEach(agregarTankLog);
      } catch (e) { /* sigue con captures y lo local de este teléfono */ }
    } else {
      (await localRows('tank_logs')).map((i) => i.payload)
        .filter((t) => !ingId || !t.ingenio_id || t.ingenio_id === ingId)
        .forEach(agregarTankLog);
      const movs = (await localRows('stock_movements')).map((i) => i.payload)
        .filter((m) => !ingId || !m.ingenio_id || m.ingenio_id === ingId);
      movs.forEach((m) => { const k = claveLubricante(m.lubricant); if (k) tambosAlmacen[k] = (tambosAlmacen[k] || 0) + (Number(m.signed_drums) || 0); });
    }
    registrosLocales()
      .filter((r) => normTexto(r.ingenio || '') === normTexto(sel))
      .forEach((r) => caps.push({ ...r, hora: r.guardadoAt || null }));
    /* Este teléfono: historial y dato canónico de Consumo del día
     * (offline/modo prueba y el guardado recién hecho). El canónico
     * va al final de consumos: su cifra final gana sobre la
     * calculada del historial; captures manda sobre ambos. */
    try {
      const hist = JSON.parse(localStorage.getItem('laapsa_consumo_guiado_v1') || '[]');
      (Array.isArray(hist) ? hist : []).forEach((r) => {
        if (!r || normTexto(r.ingenio || '') !== normTexto(sel)) return;
        if (!r.fecha || r.fecha < desdeTxt || r.fecha > hoy || !r.sistema || tankUuids.has(r.id)) return;
        const kgDia = num(r.kgDia);
        if (kgDia !== null) consumos.push({ fecha: r.fecha, hora: r.createdAt || null, sistema: r.sistema, kgDia });
      });
    } catch (e) { /* sin historial local */ }
    try {
      const canon = JSON.parse(localStorage.getItem('laapsa_consumo_canonico_v1') || '{}');
      Object.values(canon || {}).forEach((reg) => {
        if (!reg || normTexto(reg.ingenio || '') !== normTexto(sel) || !reg.sistemas) return;
        if (!reg.fecha || reg.fecha < desdeTxt || reg.fecha > hoy) return;
        Object.entries(reg.sistemas).forEach(([sistema, sd]) => {
          const kgDia = num(sd && sd.final);
          if (kgDia !== null) consumos.push({ fecha: reg.fecha, hora: reg.actualizado || null, sistema, kgDia });
        });
      });
    } catch (e) { /* sin canónico local */ }
    const porUuid = new Map();
    caps.filter((c) => normTexto(c.ingenio || '') === normTexto(sel))
      .forEach((c) => porUuid.set(c.client_uuid || `${c.capture_date}|${c.hora}`, c));
    const registros = [...porUuid.values()]
      .sort((a, b) => String(a.capture_date).localeCompare(String(b.capture_date)) ||
        String(a.hora || '').localeCompare(String(b.hora || '')));
    /* Promedio últimos 7 días fusionando captures + Consumo del
     * día; con menos de 7 días se promedian los reportados. Ojo:
     * no filtrar _soloStock aquí, porque la consulta del último
     * registro pisa en porUuid a captures de la ventana y los
     * marcaba _soloStock, dejando el promedio en «sin datos». */
    const parseConsumo = (c) => {
      const m = /consumo chumaceras\s*([0-9]+(?:[.,][0-9]+)?|—)\s*kg,\s*coronas\s*([0-9]+(?:[.,][0-9]+)?|—)\s*kg(?:,\s*transmisiones\s*([0-9]+(?:[.,][0-9]+)?|—)\s*kg)?/i.exec(c.notes || '');
      const mt = /transmisi[oó]n(?:es)?(?:\s+abiertas)?\s*([0-9]+(?:[.,][0-9]+)?|—)\s*kg/i.exec(c.notes || '');
      return {
        chumaceras: num(c.consumption_day_kg) ?? (m ? deNota(m[1]) : null),
        coronas: m ? deNota(m[2]) : null,
        transmisiones: (m ? deNota(m[3]) : null) ?? (mt ? deNota(mt[1]) : null),
      };
    };
    const capturasPromedio = registros
      .filter((c) => c.capture_date >= desdeTxt && c.capture_date <= hoy)
      .map((c) => ({ fecha: c.capture_date, hora: c.hora, kg: parseConsumo(c) }));
    const promedio = promedioSemanalStock(capturasPromedio, consumos);
    // Stock: inventario y existencias del registro más reciente que los traiga.
    let invTambos = null, existencias = null, fechaStock = null;
    for (const c of [...registros].reverse()) {
      const txt = c.notes || '';
      if (!invTambos) {
        const inv = /inventario tambos 46K\s*([^,;]+),\s*NTX\s*([^,;]+),\s*25000\s*([^;]+)/i.exec(txt);
        if (inv) {
          invTambos = { '46K': deNota(inv[1]), Viscopren: deNota(inv[2]), BR25000: deNota(inv[3]) };
          fechaStock = fechaStock || c.capture_date;
        }
      }
      if (!existencias) {
        const ex = /existencias kg trasvase\s*([^,;]+),\s*coronas\s*([^,;]+),\s*Farval 1\s*([^,;]+),\s*Farval 2\s*([^;]+)/i.exec(txt);
        if (ex) {
          const tra = deNota(ex[1]), cor = deNota(ex[2]), f1 = deNota(ex[3]), f2 = deNota(ex[4]);
          existencias = {
            chumaceras: (tra === null && f1 === null && f2 === null) ? null : (tra || 0) + (f1 || 0) + (f2 || 0),
            coronas: cor,
          };
          fechaStock = fechaStock || c.capture_date;
        }
      }
      if (invTambos && existencias) break;
    }
    if (invTambos) Object.entries(invTambos).forEach(([k, v]) => { if (v !== null) tambosAlmacen[k] = v; });
    /* Renglones según el mapa del ingenio: solo las aplicaciones que
     * LAAPSA lubrica ahí (El Naranjo solo coronas, San Nicolás solo
     * chumaceras) y en Ameca también transmisiones abiertas. El
     * lubricante de cada aplicación sale del mapa del ingenio. */
    const lubsMapa = lubricantesDeIngenio(sel);
    const aplicaciones = [
      { clave: 'chumaceras', nombre: 'Chumaceras', lubricante: lubsMapa.chumaceras },
      { clave: 'coronas', nombre: 'Coronas', lubricante: lubsMapa.coronas },
      { clave: 'transmisiones', nombre: 'Transmisiones abiertas', lubricante: lubsMapa.transmisiones },
    ].filter((ap) => lubsMapa[ap.clave]);
    /* Almacén compartido: si dos aplicaciones usan el mismo lubricante
     * (ej. Ameca chumaceras y transmisiones con 46K), los tambos se
     * reparten en proporción al promedio de cada una. */
    const porLubricante = {};
    aplicaciones.forEach((ap) => { (porLubricante[ap.lubricante] = porLubricante[ap.lubricante] || []).push(ap); });
    const fmt1 = (v) => Math.round(v * 10) / 10;
    const filas = aplicaciones.map((ap) => {
      const prom = promedio[ap.clave];
      const tambos = tambosAlmacen[ap.lubricante];
      const kgAlmacenTotal = (tambos === undefined || tambos === null) ? null : tambos * KG_POR_TAMBO[ap.lubricante];
      const compartido = porLubricante[ap.lubricante].length > 1;
      let kgAlmacen = kgAlmacenTotal;
      if (compartido && kgAlmacenTotal !== null) {
        const sumaProm = porLubricante[ap.lubricante]
          .reduce((a, otra) => a + (promedio[otra.clave]?.kgDia || 0), 0);
        kgAlmacen = sumaProm > 0 && prom
          ? kgAlmacenTotal * (prom.kgDia / sumaProm)
          : kgAlmacenTotal / porLubricante[ap.lubricante].length;
      }
      const kgSistemas = existencias ? existencias[ap.clave] : null;
      const kgStock = (kgAlmacen === null && kgSistemas === null) ? null : (kgAlmacen || 0) + (kgSistemas || 0);
      const dias = (kgStock !== null && prom && prom.kgDia > 0) ? kgStock / prom.kgDia : null;
      const color = dias === null ? 'gris' : dias < 7 ? 'rojo' : dias <= 14 ? 'amarillo' : 'verde';
      const detalleStock = kgStock === null ? 'stock sin registrar'
        : `Stock: ${fmtKgVisible(kgStock, ap.lubricante)}` +
          (kgSistemas !== null ? ` · sistemas ${fmtKgVisible(kgSistemas, ap.lubricante)}` : '') +
          (kgAlmacenTotal !== null ? ` · almacén ${tambos} tambo(s) ≈ ${fmtKgVisible(kgAlmacenTotal, ap.lubricante)}${compartido ? ' (compartido)' : ''}` : '') +
          (fechaStock ? ` · al ${fechaStock}` : '');
      return `<tr>
        <td><strong>${esc(NOMBRE_LUBRICANTE[ap.lubricante] || ap.lubricante)}</strong></td>
        <td>${ap.nombre}<div class="muted small">${esc(detalleStock)}</div></td>
        <td>${prom ? `<strong>${fmtKgDiaVisible(prom.kgDia, ap.lubricante)}</strong><div class="muted small">(${prom.dias} día${prom.dias === 1 ? '' : 's'})</div>` : '<span class="muted">sin datos</span>'}</td>
        <td>${dias === null ? '—' : `<span class="estado-circulo ${color}"></span> <strong class="dias-cubiertos ${color}">${fmt1(dias)} días</strong>`}</td>
      </tr>`;
    }).join('');
    el.innerHTML = `<table class="tabla-consumos tabla-stock"><thead><tr><th>Lubricante</th><th>Aplicación</th><th>Promedio<br>semanal</th><th>Días<br>cubiertos</th></tr></thead><tbody>${filas}</tbody></table>`;
  } catch (e) {
    el.innerHTML = `<p class="muted small">No se pudo cargar la tabla de stock (${esc(e.message || e)}).</p>`;
  }
}
if ($('tk-ingenio')) $('tk-ingenio').addEventListener('change', loadTablaStock);
async function loadConsumos() {
  loadTablaStock();
  if (testMode) {
    // Local only: tank logs from the outbox.
    const tanks = (await localRows('tank_logs')).map((i) => i.payload).sort((a, b) => String(b.log_date).localeCompare(String(a.log_date))).slice(0, 20);
    $('tk-historial').innerHTML = tanks.length
      ? tanks.map((t) => `<div class="list-item">${esc(t.log_date)} · ${esc(ingenioNombrePorId(t.ingenio_id) || 'Ingenio sin identificar')} · ${esc(t.circuit)} · ${esc(t.lubricant)} · ${fmtKgVisible(tankKgFromRow(t), t.lubricant, 2)} (24 h: ${t.consumption_24h_kg === null || t.consumption_24h_kg === undefined ? '—' : fmtKgVisible(t.consumption_24h_kg, t.lubricant, 2)})</div>`).join('')
      : 'Sin registros de consumo aún.';
    return;
  }
  try {
    const { data: dataCruda } = await sb.from('tank_logs').select('log_date,circuit,lubricant,consumption_kg,consumption_24h_kg,ingenio_id').order('log_date', { ascending: false }).limit(100);
    const data = filtrarPorIngenio(dataCruda, null, (t) => t.ingenio_id).slice(0, 20);
    $('tk-historial').innerHTML = data && data.length
      ? data.map((t) => `<div class="list-item">${esc(t.log_date)} · ${esc(ingenioNombrePorId(t.ingenio_id) || 'Ingenio sin identificar')} · ${esc(t.circuit)} · ${esc(t.lubricant)} · ${t.consumption_kg === null || t.consumption_kg === undefined ? '—' : fmtKgVisible(t.consumption_kg, t.lubricant, 2)} (24 h: ${t.consumption_24h_kg === null || t.consumption_24h_kg === undefined ? '—' : fmtKgVisible(t.consumption_24h_kg, t.lubricant, 2)})</div>`).join('')
      : 'Sin registros de consumo aún.';
  } catch (e) { $('tk-historial').textContent = 'No se pudo cargar: ' + (e.message || e); }
}

/* ---------- Reporte ---------- */
$('rep-build').addEventListener('click', loadReporte);
async function loadReporte() {
  const out = $('rep-out'); out.textContent = 'Generando…';
  if (testMode) {
    // Local only: sums computed from the outbox.
    const ing = $('rep-ingenio').value;
    const zafra = $('rep-zafra').value || ZAFRA;
    const caps = (await localRows('captures')).map((i) => i.payload).filter((c) => c.zafra === zafra);
    const tanks = (await localRows('tank_logs')).map((i) => i.payload).filter((t) => t.zafra === zafra);
    const anoms = (await localRows('anomalies')).map((i) => i.payload).filter((a) => a.zafra === zafra);
    const sum = (rows, key) => rows.reduce((a, r) => a + (Number(r[key]) || 0), 0);
    const sumTankKg = (rows) => rows.reduce((a, r) => a + tankKgFromRow(r), 0);
    out.innerHTML = `<table>
      <tr><th>Ingenio</th><td>${esc(ing || 'Todos')}</td></tr>
      <tr><th>Zafra</th><td>${esc(zafra)}</td></tr>
      <tr><th>Registros (capturas)</th><td>${caps.length}</td></tr>
      <tr><th>Consumo chumaceras (${unidadDeLubricante(lubricanteDeAplicacion(ing, 'chumaceras'))})</th><td>${fmtKgVisible(sumTankKg(tanks.filter((t) => t.circuit === 'Chumaceras')), lubricanteDeAplicacion(ing, 'chumaceras'), 2)}</td></tr>
      <tr><th>Consumo coronas (${unidadDeLubricante(lubricanteDeAplicacion(ing, 'coronas'))})</th><td>${fmtKgVisible(sumTankKg(tanks.filter((t) => t.circuit === 'Coronas')), lubricanteDeAplicacion(ing, 'coronas'), 2)}</td></tr>
      <tr><th>Anomalías abiertas</th><td>${anoms.filter((a) => a.status === 'abierta').length} de ${anoms.length}</td></tr>
    </table><p class="muted small">Modo prueba — reporte generado solo con los datos de este teléfono.</p>`;
    return;
  }
  try {
    const ing = $('rep-ingenio').value;
    const zafra = $('rep-zafra').value || ZAFRA;
    const ingId = ingenioIdByKey(ing);
    let qCaps = sb.from('captures').select('id,capture_date,technician_name,consumption_day_kg,ingenio_id').eq('zafra', zafra).limit(1000);
    let qTanks = sb.from('tank_logs').select('circuit,consumption_kg,ingenio_id').eq('zafra', zafra).limit(1000);
    let qAnoms = sb.from('anomalies').select('id,status,ingenio_id').eq('zafra', zafra).limit(1000);
    if (ingId) { qCaps = qCaps.eq('ingenio_id', ingId); qTanks = qTanks.eq('ingenio_id', ingId); qAnoms = qAnoms.eq('ingenio_id', ingId); }
    const { data: capsCrudas } = await qCaps;
    const { data: tanksCrudos } = await qTanks;
    const { data: anomsCrudas } = await qAnoms;
    const caps = filtrarPorIngenio(capsCrudas, null, (c) => c.ingenio_id);
    const tanks = filtrarPorIngenio(tanksCrudos, null, (t) => t.ingenio_id);
    const anoms = filtrarPorIngenio(anomsCrudas, null, (a) => a.ingenio_id);
    const sum = (rows, key) => (rows || []).reduce((a, r) => a + (Number(r[key]) || 0), 0);
    out.innerHTML = `<table>
      <tr><th>Ingenio</th><td>${esc(ing || 'Todos')}</td></tr>
      <tr><th>Zafra</th><td>${esc(zafra)}</td></tr>
      <tr><th>Registros (capturas)</th><td>${caps ? caps.length : 0}</td></tr>
      <tr><th>Consumo chumaceras (${unidadDeLubricante(lubricanteDeAplicacion(ing, 'chumaceras'))})</th><td>${fmtKgVisible(sum((tanks || []).filter((t) => t.circuit === 'Chumaceras'), 'consumption_kg'), lubricanteDeAplicacion(ing, 'chumaceras'), 2)}</td></tr>
      <tr><th>Consumo coronas (${unidadDeLubricante(lubricanteDeAplicacion(ing, 'coronas'))})</th><td>${fmtKgVisible(sum((tanks || []).filter((t) => t.circuit === 'Coronas'), 'consumption_kg'), lubricanteDeAplicacion(ing, 'coronas'), 2)}</td></tr>
      <tr><th>Anomalías abiertas</th><td>${(anoms || []).filter((a) => a.status === 'abierta').length} de ${anoms ? anoms.length : 0}</td></tr>
    </table><p class="muted small">Reporte generado desde Supabase. Para el reporte final por ingenio, filtra por ingenio y usa Imprimir.</p>`;
  } catch (e) { out.textContent = 'No se pudo generar: ' + (e.message || e); }
}

/* ---------- Checador ---------- */
function getGPS() {
  // Entrada/salida conservan el MEJOR punto: se escucha unos segundos
  // y se queda la lectura de menor precisión (±m), no la primera.
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('Este teléfono no tiene GPS disponible.'));
    let mejor = null, listo = false;
    const terminar = (fn, v) => { if (!listo) { listo = true; navigator.geolocation.clearWatch(id); fn(v); } };
    const id = navigator.geolocation.watchPosition(
      (p) => {
        const g = { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy };
        if (!mejor || g.accuracy < mejor.accuracy) mejor = g;
        if (mejor.accuracy <= 15) terminar(resolve, mejor);
      },
      (e) => { if (mejor) terminar(resolve, mejor); else terminar(reject, new Error('No se pudo obtener el GPS: ' + e.message + '. Activa la ubicación y da permiso a la app.')); },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
    setTimeout(() => { if (mejor) terminar(resolve, mejor); }, 6000);
    setTimeout(() => terminar(reject, new Error('No se pudo obtener el GPS. Activa la ubicación y da permiso a la app.')), 15000);
  });
}
async function reversePlace(lat, lng) {
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}`, { headers: { Accept: 'application/json' } });
    const j = await r.json();
    return j.display_name || `${lat.toFixed(6)}, ${lng.toFixed(6)}`;
  } catch (e) { return `${lat.toFixed(6)}, ${lng.toFixed(6)}`; }
}
/* Ingenio de un chequeo: el guardado en ingenio_id o, en
 * pendientes/viejos sin id, el nombre anotado en la nota
 * ("Técnico · Ingenio: X · lugar"). */
function chkIngenioDeCheckin(r) {
  if (!r) return '';
  const porId = (typeof ingenioNombrePorId === 'function') ? ingenioNombrePorId(r.ingenio_id) : '';
  if (porId) return porId;
  const partes = String(r.note || '').split(' · ');
  // Formato: "Técnico · Ingenio: X · lugar" (X puede traer «·»,
  // p. ej. Tala · Tándem A, por eso va con prefijo).
  if (partes.length > 1 && /^Ingenio:\s*/.test(partes[1])) {
    const resto = partes.slice(1).join(' · ').replace(/^Ingenio:\s*/, '');
    const ing = INGENIOS.map(ingenioKey)
      .sort((a, b) => b.length - a.length)
      .find((k) => normTexto(resto).startsWith(normTexto(k)));
    if (ing) return ing;
  }
  return '';
}
function chkLugarCheckin(r) {
  const partes = String((r && r.note) || '').split(' · ');
  if (partes.length > 1 && /^Ingenio:\s*/.test(partes[1])) {
    const resto = partes.slice(1).join(' · ').replace(/^Ingenio:\s*/, '');
    const ing = chkIngenioDeCheckin(r);
    if (ing && normTexto(resto).startsWith(normTexto(ing))) {
      return resto.slice(ing.length).replace(/^\s*·\s*/, '');
    }
    return resto;
  }
  return partes.slice(1).join(' · ');
}
async function doCheckin(type) {
  const tech = $('chk-tecnico').value;
  if (!tech) { showErr('Elige el técnico que checa.'); return; }
  const ingenio = $('chk-ingenio') ? $('chk-ingenio').value : '';
  if (!ingenio) { showErr('Elige el ingenio que visitas.'); return; }
  /* Aviso Checador (v83): técnico con varios ingenios asignados o
   * ingenio distinto al asignado debe confirmar, para que la
   * entrada no quede en el primero por descuido. */
  try {
    const idc = (typeof identidadGuardada === 'function') ? identidadGuardada() : null;
    const asig = idc && typeof ASIGNACIONES !== 'undefined' ? ASIGNACIONES[idc.correo] : null;
    if (asig && asig.ingenios && asig.ingenios.length) {
      const esAsignado = asig.ingenios.some((n) => normTexto(n) === normTexto(ingenio));
      if ((!esAsignado || asig.ingenios.length > 1) &&
          !confirm(`Vas a checar ${type} en ${ingenio}. Tus ingenios asignados: ${asig.ingenios.join(', ')}. ¿Es correcto el ingenio que visitas hoy?`)) return;
    }
  } catch (e) { /* sin identidad: sigue */ }
  const st = $('chk-status'); st.classList.remove('hidden'); st.textContent = 'Obteniendo GPS…';
  let gps;
  try { gps = await getGPS(); } catch (e) { st.textContent = e.message; return; }
  const place = await reversePlace(gps.lat, gps.lng);
  if (!ingeniosFromDb && !testMode && navigator.onLine) await loadReferenceData();
  const now = new Date();
  const row = {
    user_id: currentUser ? currentUser.id : null,
    type, ingenio_id: ingenioIdByKey(ingenio),
    latitude: gps.lat, longitude: gps.lng, accuracy_m: gps.accuracy,
    recorded_at: now.toISOString(), device_info: navigator.userAgent.slice(0, 200),
    note: `${tech} · Ingenio: ${ingenio} · ${place}`,
  };
  try {
    localStorage.setItem('laapsa_chk_ingenio_v1',
      JSON.stringify({ ingenio, fecha: todayMX() }));
  } catch (e) { /* */ }
  // RLS requires user_id = auth.uid(). The dropdown names the person
  // checking in; the row is owned by the logged-in account. In the
  // 10-user rollout each technician logs in with their own account,
  // so user_id matches the person in the dropdown.
  await saveQueued('checkins', row);
  const rutaMsg = type === 'entrada' ? startRoute(tech) : await stopRoute();
  st.textContent = `${type === 'entrada' ? 'Entrada' : 'Salida'} registrada: ${tech} · ${ingenio} · ${now.toLocaleString('es-MX', { timeZone: 'America/Mexico_City' })} · ${place} (±${Math.round(gps.accuracy)} m)` + rutaMsg;
  $('chk-last').textContent = st.textContent;
  await loadChecador();
}
$('chk-entrada').addEventListener('click', () => doCheckin('entrada'));
$('chk-salida').addEventListener('click', () => doCheckin('salida'));


/* ---------- Recorrido GPS (entrada -> salida) ----------
 * Con la APK (puente nativo window.LAAPSAGPS) el recorrido sigue en
 * segundo plano aunque se apague la pantalla: el servicio nativo
 * guarda los puntos en el teléfono y la web los drena y sube a
 * route_points al checar salida, al abrir la app o al volver a
 * primer plano. Sin APK (navegador/PWA) se usa watchPosition como
 * respaldo: solo registra mientras la app está abierta.
 * Los puntos pendientes viven en localStorage (cola propia, no el
 * outbox) para que una tabla route_points aún no creada no bloquee
 * la subida del resto de registros. */
const ROUTE_PENDING_KEY = 'laapsa_route_pending_v1';
const ROUTE_ACTIVE_KEY = 'laapsa_route_active_v1';
let routeWatchId = null;
let routeLastPoint = null;

function routePending() {
  try { const r = JSON.parse(localStorage.getItem(ROUTE_PENDING_KEY) || '[]'); return Array.isArray(r) ? r : []; }
  catch (e) { return []; }
}
function routeSavePending(rows) {
  try { localStorage.setItem(ROUTE_PENDING_KEY, JSON.stringify(rows.slice(-20000))); return true; }
  catch (e) { return false; }
}
function routeActive() {
  try { return JSON.parse(localStorage.getItem(ROUTE_ACTIVE_KEY) || 'null'); } catch (e) { return null; }
}
function haversineM(a, b) {
  const R = 6371000, rad = (d) => d * Math.PI / 180;
  const dLat = rad(b.latitude - a.latitude), dLng = rad(b.longitude - a.longitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
/* Filtro anti-saltos GPS (v45): un punto impreciso o un salto
 * imposible no debe inventar kilómetros (Kevin quieto: 8 puntos,
 * 5.23 km en 1 min). Reglas:
 * - precisión > 50 m: fuera del recorrido.
 * - salto > 120 km/h entre puntos: fuera.
 * - > 500 m en < 30 s: fuera, salvo precisión buena (≤20 m) en
 *   ambos puntos (vehículo real).
 * Se aplica al guardar y al mostrar (limpia también lo ya subido). */
const ROUTE_MAX_ACCURACY_M = 50;
const ROUTE_GOOD_ACCURACY_M = 20;
function routePointOk(prev, p) {
  const acc = (p.accuracy_m == null ? null : Number(p.accuracy_m));
  if (acc != null && acc > ROUTE_MAX_ACCURACY_M) return false;
  if (!prev || prev.session_id !== p.session_id) return true;
  const dt = (Date.parse(p.recorded_at) - Date.parse(prev.recorded_at)) / 1000;
  const dist = haversineM(prev, p);
  if (dt > 0 && dist / dt * 3.6 > 120) return false;
  const prevAcc = (prev.accuracy_m == null ? null : Number(prev.accuracy_m));
  const buena = acc != null && prevAcc != null && acc <= ROUTE_GOOD_ACCURACY_M && prevAcc <= ROUTE_GOOD_ACCURACY_M;
  if (dist > 500 && dt < 30 && !buena) return false;
  return true;
}
/* Limpia una sesión para mostrar: filtra y suaviza (promedio
 * ponderado con vecinos cercanos) para que el temblor del GPS
 * quieto no sume km. Entrada/salida quedan con su punto real. */
function limpiarRecorrido(pts) {
  const ordenados = [...pts].sort((a, b) => Date.parse(a.recorded_at) - Date.parse(b.recorded_at));
  const buenos = [];
  for (const p of ordenados) {
    if (routePointOk(buenos[buenos.length - 1] || null, p)) buenos.push(p);
  }
  if (!buenos.length && ordenados.length) {
    // Todos imprecisos: se conserva solo el mejor punto.
    return [[...ordenados].sort((a, b) => (a.accuracy_m ?? 1e9) - (b.accuracy_m ?? 1e9))[0]];
  }
  return buenos.map((p, i) => {
    if (i === 0 || i === buenos.length - 1) return p;
    const a = buenos[i - 1], b = buenos[i + 1];
    if (haversineM(a, p) > 100 || haversineM(p, b) > 100) return p;
    return { ...p,
      latitude: Number(a.latitude) * 0.25 + Number(p.latitude) * 0.5 + Number(b.latitude) * 0.25,
      longitude: Number(a.longitude) * 0.25 + Number(p.longitude) * 0.5 + Number(b.longitude) * 0.25 };
  });
}
function routeAddPoint(p) {
  const rows = routePending();
  const prev = [...rows].reverse().find((r) => r.session_id === p.session_id)
    || (routeLastPoint && routeLastPoint.session_id === p.session_id ? routeLastPoint : null);
  if (!routePointOk(prev, p)) return;
  rows.push(p);
  routeSavePending(rows);
  routeLastPoint = p;
}
/* Drena la cola nativa (si hay APK) a la cola local. Devuelve cuántos entraron. */
function routeDrainNative() {
  if (!window.LAAPSAGPS || typeof window.LAAPSAGPS.drainPoints !== 'function') return 0;
  let pts = [];
  try { pts = JSON.parse(window.LAAPSAGPS.drainPoints() || '[]'); } catch (e) { return 0; }
  if (!Array.isArray(pts) || !pts.length) return 0;
  const rows = routePending();
  let entraron = 0;
  for (const p of pts) {
    const nuevo = {
      user_id: currentUser ? currentUser.id : null,
      tecnico: p.tecnico || '',
      session_id: p.session_id || '',
      latitude: p.lat, longitude: p.lng,
      accuracy_m: (p.accuracy == null ? null : p.accuracy),
      speed_mps: (p.speed == null ? null : p.speed),
      recorded_at: new Date(p.timestamp).toISOString(),
    };
    const prev = [...rows].reverse().find((r) => r.session_id === nuevo.session_id) || null;
    if (!routePointOk(prev, nuevo)) continue;
    rows.push(nuevo); entraron++;
  }
  routeSavePending(rows);
  return entraron;
}
/* Sube los puntos pendientes a route_points en lotes. Si falla
 * (sin internet, sin sesión o tabla aún no creada) quedan en el
 * teléfono y se reintenta al abrir/volver a la app. */
let routeSyncing = false;
async function syncRoutePoints() {
  routeDrainNative();
  if (routeSyncing || testMode || !currentUser || !navigator.onLine) return 0;
  // RLS insert exige user_id = auth.uid(): solo suben los propios
  // (o sin dueño, que se asignan al usuario actual); los de otro
  // usuario en este teléfono quedan pendientes, no bloquean el lote.
  const propios = routePending().filter((r) => !r.user_id || r.user_id === currentUser.id);
  if (!propios.length) return 0;
  routeSyncing = true;
  let subidos = 0;
  const clave = (r) => `${r.session_id}|${r.recorded_at}|${r.latitude}|${r.longitude}`;
  try {
    const rows = propios.map((r) => ({
      user_id: currentUser.id,
      tecnico: nombreVisible(r.tecnico || ''),
      session_id: r.session_id || '',
      latitude: r.latitude, longitude: r.longitude,
      accuracy_m: (r.accuracy_m == null ? null : r.accuracy_m),
      speed_mps: (r.speed_mps == null ? null : r.speed_mps),
      recorded_at: r.recorded_at,
    }));
    for (let i = 0; i < rows.length; i += 500) {
      const lote = rows.slice(i, i + 500);
      const { error } = await sb.from('route_points').insert(lote);
      if (error) throw error;
      subidos += lote.length;
      const subidas = new Set(lote.map(clave));
      routeSavePending(routePending().filter((r) => !subidas.has(clave(r))));
    }
  } catch (e) {
    console.warn('Recorrido: no se pudo subir (queda en el teléfono):', e.message || e);
  } finally { routeSyncing = false; }
  return subidos;
}
function routeStartWatch(sessionId, tech) {
  if (!navigator.geolocation || routeWatchId !== null) return false;
  routeWatchId = navigator.geolocation.watchPosition((pos) => {
    const p = {
      user_id: currentUser ? currentUser.id : null,
      tecnico: tech, session_id: sessionId,
      latitude: pos.coords.latitude, longitude: pos.coords.longitude,
      accuracy_m: pos.coords.accuracy,
      speed_mps: (pos.coords.speed == null ? null : pos.coords.speed),
      recorded_at: new Date(pos.timestamp).toISOString(),
    };
    // Un punto cada ~30 s o 15 m, lo que ocurra primero.
    if (routeLastPoint && routeLastPoint.session_id === sessionId) {
      const dt = (Date.parse(p.recorded_at) - Date.parse(routeLastPoint.recorded_at)) / 1000;
      if (dt < 30 && haversineM(routeLastPoint, p) < 15) return;
    }
    routeAddPoint(p);
  }, (e) => console.warn('Recorrido GPS:', e.message), { enableHighAccuracy: true, maximumAge: 10000, timeout: 30000 });
  return true;
}
function routeStopWatch() {
  if (routeWatchId !== null && navigator.geolocation) navigator.geolocation.clearWatch(routeWatchId);
  routeWatchId = null;
}
/* Al checar entrada: arranca el recorrido. Devuelve texto para el aviso. */
function startRoute(tech) {
  const sessionId = `${todayMX()}-${Date.now()}`;
  try { localStorage.setItem(ROUTE_ACTIVE_KEY, JSON.stringify({ sessionId, tech, startedAt: new Date().toISOString() })); } catch (e) { /* */ }
  routeLastPoint = null;
  if (window.LAAPSAGPS && typeof window.LAAPSAGPS.start === 'function') {
    let ok = false;
    try { ok = !!window.LAAPSAGPS.start(sessionId, tech); } catch (e) { ok = false; }
    if (ok) return ' Recorrido GPS iniciado (sigue aunque se apague la pantalla).';
    routeStartWatch(sessionId, tech);
    return ' ⚠️ La app no tiene permiso de ubicación para el recorrido en segundo plano; se registra solo con la app abierta. Revisa los permisos de ubicación («Permitir todo el tiempo»).';
  }
  routeStartWatch(sessionId, tech);
  return ' Recorrido GPS iniciado (en navegador/PWA solo con la app abierta; con la APK sigue con pantalla apagada).';
}
/* Al checar salida: detiene, drena y sube. Devuelve texto para el aviso. */
async function stopRoute() {
  const activa = routeActive();
  if (window.LAAPSAGPS && typeof window.LAAPSAGPS.stop === 'function') {
    try { window.LAAPSAGPS.stop(); } catch (e) { /* */ }
  }
  routeStopWatch();
  try { localStorage.removeItem(ROUTE_ACTIVE_KEY); } catch (e) { /* */ }
  const drenados = routeDrainNative();
  const subidos = await syncRoutePoints();
  const pendientes = routePending().length;
  if (!activa && !drenados && !subidos && !pendientes) return '';
  return ` Recorrido detenido: ${subidos} punto(s) subido(s)${pendientes ? `, ${pendientes} pendiente(s) en el teléfono (se suben solos al volver la conexión)` : ''}.`;
}
/* Si la app se reabre a media jornada, retoma el respaldo watchPosition
 * (con APK el servicio nativo nunca se detuvo) y drena/subir pendientes. */
function resumeRoute() {
  const activa = routeActive();
  if (activa && !(window.LAAPSAGPS && window.LAAPSAGPS.isTracking && window.LAAPSAGPS.isTracking())) {
    if (!window.LAAPSAGPS) routeStartWatch(activa.sessionId, activa.tech);
  }
  syncRoutePoints();
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) resumeRoute(); });
window.addEventListener('online', () => syncRoutePoints());
setTimeout(resumeRoute, 3000);


/* Registros del checador (v30): cada usuario ve SOLO los suyos
   (entradas, salidas y recorrido); nivel 3 ve los de todos. Nunca
   los de otro usuario. RLS lo impone en BD (propio o admin).
   Reportes físicos sigue solo nivel 3. */
function esAdminChecador() {
  if (typeof esNivel3 === 'function') return esNivel3();
  if (currentProfile && currentProfile.role === 'admin') return true;
  const pre = (typeof usuarioPrecargadoDe === 'function' && currentUser) ? usuarioPrecargadoDe(currentUser) : null;
  return !!(pre && pre.rol === 'admin');
}
function aplicarVisibilidadChecador() {
  const admin = esAdminChecador();
  for (const id of ['chk-card-recorrido', 'chk-card-hoy', 'chk-card-historial']) {
    const el = $(id); if (el) el.classList.remove('hidden');
  }
  const rf = $('nav-reportes-fisicos');
  if (rf) rf.classList.toggle('hidden', !admin || testMode);
  const nh = $('nav-hoy');
  if (nh) nh.classList.toggle('hidden', !admin || testMode);
  const nc = $('nav-compendio');
  if (nc) nc.classList.toggle('hidden', !admin || testMode);
  return admin;
}
function esPropioChecador(r) {
  if (esAdminChecador() || testMode) return true;
  return !!(currentUser && r.user_id === currentUser.id);
}

/* Nombre guardado con error viejo: Montañez -> Montané al mostrar. */
function nombreVisible(n) {
  return String(n || '').replace(/Montañez/g, 'Montané').replace(/Montanez/g, 'Montané');
}

async function loadRouteToday() {
  aplicarVisibilidadChecador();
  const el = $('chk-recorrido');
  if (!el) return;
  routeDrainNative();
  if (!testMode && currentUser) await syncRoutePoints();
  const today = todayMX();
  const isToday = (r) => new Date(r.recorded_at).toLocaleDateString('en-CA', { timeZone: 'America/Mexico_City' }) === today;
  let rows = [];
  let tablaFalta = false;
  let errorConsulta = null;
  if (!testMode && currentUser) {
    try {
      const [y, m, d] = today.split('-').map(Number);
      const desde = new Date(Date.UTC(y, m - 1, d, 6, 0, 0)).toISOString(); // 00:00 America/Mexico_City (UTC-6)
      const { data, error } = await sb.from('route_points')
        .select('user_id,tecnico,session_id,latitude,longitude,accuracy_m,speed_mps,recorded_at')
        .gte('recorded_at', desde).order('recorded_at', { ascending: true }).limit(10000);
      if (error) throw error;
      rows = data || [];
    } catch (e) {
      // Solo es «tabla inexistente» con su código real; un 42501
      // (sin GRANT a authenticated) u otro error NO es eso.
      const cod = String((e && e.code) || '');
      const msg = String((e && e.message) || e || '');
      tablaFalta = cod === '42P01' || cod === 'PGRST205'
        || /relation .* does not exist|could not find the table/i.test(msg);
      if (!tablaFalta) errorConsulta = e;
      console.warn('Recorrido: route_points no disponible:', cod, msg);
    }
  }
  // Sumar pendientes locales de hoy (aún sin subir) sin duplicar.
  const vistos = new Set(rows.map((r) => `${r.session_id}|${r.recorded_at}|${r.latitude}|${r.longitude}`));
  for (const p of routePending().filter(isToday)) {
    const k = `${p.session_id}|${p.recorded_at}|${p.latitude}|${p.longitude}`;
    if (!vistos.has(k)) { rows.push({ ...p, _pending: true }); vistos.add(k); }
  }
  rows = rows.filter(esPropioChecador);
  rows.sort((a, b) => Date.parse(a.recorded_at) - Date.parse(b.recorded_at));
  if (!rows.length) {
    el.innerHTML = tablaFalta
      ? 'El recorrido se está guardando en el teléfono; falta activar la tabla de recorridos en Supabase para verlo aquí.'
      : 'Sin recorrido hoy todavía. Al checar entrada empieza a registrarse.'
        + (errorConsulta ? '<p class="muted small">No se pudo consultar el recorrido en el servidor; si hay puntos en este teléfono se muestran aquí.</p>' : '');
    return;
  }
  const porSesion = new Map();
  for (const r of rows) {
    const tech = nombreVisible(r.tecnico) || 'Sin nombre';
    const clave = `${tech}|${r.session_id || 'sin-sesion'}`;
    if (!porSesion.has(clave)) porSesion.set(clave, { tech, pts: [] });
    porSesion.get(clave).pts.push(r);
  }
  const hora = (iso) => new Date(iso).toLocaleTimeString('es-MX', { timeZone: 'America/Mexico_City', hour: '2-digit', minute: '2-digit' });
  el.innerHTML = [...porSesion.values()].map(({ tech, pts: ptsCrudos }) => {
    const pts = limpiarRecorrido(ptsCrudos);
    let distM = 0;
    for (let i = 1; i < pts.length; i++) {
      const seg = haversineM(pts[i - 1], pts[i]);
      if (seg >= 10) distM += seg; // temblor GPS quieto no suma
    }
    const lats = pts.map((p) => Number(p.latitude)), lngs = pts.map((p) => Number(p.longitude));
    const minLat = Math.min(...lats), maxLat = Math.max(...lats);
    const minLng = Math.min(...lngs), maxLng = Math.max(...lngs);
    const kx = Math.cos((minLat + maxLat) / 2 * Math.PI / 180) || 1;
    const W = 300, H = 160, PAD = 10;
    const sx = (maxLng - minLng) * kx || 1e-9, sy = (maxLat - minLat) || 1e-9;
    const escala = Math.min((W - 2 * PAD) / sx, (H - 2 * PAD) / sy);
    const xy = pts.map((p) => [
      (PAD + ((Number(p.longitude) - minLng) * kx) * escala).toFixed(1),
      (H - PAD - (Number(p.latitude) - minLat) * escala).toFixed(1),
    ]);
    const primero = pts[0], ultimo = pts[pts.length - 1];
    const osm = `https://www.openstreetmap.org/?mlat=${ultimo.latitude}&mlon=${ultimo.longitude}#map=16/${ultimo.latitude}/${ultimo.longitude}`;
    const datosMapa = esc(JSON.stringify(pts.map((p) => [Number(p.latitude), Number(p.longitude), p.recorded_at])));
    return `<div class="list-item"><strong>${esc(tech)}</strong> · ${pts.length} punto(s) · ${(distM / 1000).toFixed(2)} km · ${hora(primero.recorded_at)} → ${hora(ultimo.recorded_at)}${pts.some((p) => p._pending) ? ' · <span class="badge warn">con puntos pendientes de subir</span>' : ''}
      <div class="route-map" data-puntos="${datosMapa}" role="img" aria-label="Mapa del recorrido de ${esc(tech)}">
        <div class="route-map-tiles" aria-hidden="true"></div>
        <svg class="route-map-overlay" viewBox="0 0 640 400" preserveAspectRatio="none" aria-hidden="true"></svg>
        <svg class="route-map-fallback" viewBox="0 0 ${W} ${H}" role="img" aria-label="Trazo del recorrido de ${esc(tech)}">
          ${pts.length > 1 ? `<polyline points="${xy.map((c) => c.join(',')).join(' ')}" fill="none" stroke="#003E7E" stroke-width="2.5" stroke-linejoin="round"/>` : ''}
          <circle cx="${xy[0][0]}" cy="${xy[0][1]}" r="4" fill="#1a7f37"/>
          <circle cx="${xy[xy.length - 1][0]}" cy="${xy[xy.length - 1][1]}" r="4" fill="#c0392b"/>
        </svg>
        <div class="route-map-atribucion">© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a></div>
      </div>
      <div class="route-map-leyenda"><span><i class="route-dot entrada"></i>Entrada ${hora(primero.recorded_at)}</span><span><i class="route-dot salida"></i>Salida / último punto ${hora(ultimo.recorded_at)}</span></div>
      <div class="muted small">Último punto ${hora(ultimo.recorded_at)} · <a href="${osm}" target="_blank" rel="noopener">Ver en OpenStreetMap</a></div></div>`;
  }).join('') + (tablaFalta
    ? '<p class="muted small">Mostrando solo puntos guardados en este teléfono; falta activar la tabla de recorridos en Supabase.</p>'
    : (errorConsulta ? '<p class="muted small">Mostrando solo puntos guardados en este teléfono; no se pudo consultar el servidor.</p>' : ''));
  pintarMapasRecorrido(el);
}

/* Mapa gratuito OpenStreetMap sin clave: tiles propios + línea y
   marcadores. Si no hay internet o los tiles fallan, queda el SVG. */
function pintarMapasRecorrido(raiz) {
  const W = 640, H = 400, PAD = 52;
  const hora = (iso) => new Date(iso).toLocaleTimeString('es-MX', { timeZone: 'America/Mexico_City', hour: '2-digit', minute: '2-digit' });
  raiz.querySelectorAll('.route-map').forEach((mapa) => {
    let pts = [];
    try { pts = JSON.parse(mapa.dataset.puntos || '[]'); } catch (e) { pts = []; }
    pts = pts.filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]));
    if (!pts.length || !navigator.onLine) { mapa.classList.add('sin-tiles'); return; }
    const proyectar = (lat, lng, z) => {
      const mundo = 256 * Math.pow(2, z);
      const sen = Math.sin(Math.max(-85.0511, Math.min(85.0511, lat)) * Math.PI / 180);
      return [(lng + 180) / 360 * mundo, (0.5 - Math.log((1 + sen) / (1 - sen)) / (4 * Math.PI)) * mundo];
    };
    let zoom = 17, escala = 1, pix = [];
    for (let z = 18; z >= 3; z--) {
      const pp = pts.map((p) => proyectar(p[0], p[1], z));
      const xs = pp.map((p) => p[0]), ys = pp.map((p) => p[1]);
      const bw = Math.max(...xs) - Math.min(...xs), bh = Math.max(...ys) - Math.min(...ys);
      const escZ = Math.min((W - PAD * 2) / Math.max(bw, 1), (H - PAD * 2) / Math.max(bh, 1));
      zoom = z; pix = pp; escala = Math.min(escZ, 2);
      if (escZ >= 0.72 || z === 3) break;
    }
    const xs = pix.map((p) => p[0]), ys = pix.map((p) => p[1]);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
    const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    const vista = pix.map(([x, y]) => [W / 2 + (x - cx) * escala, H / 2 + (y - cy) * escala]);
    const tlX = cx - W / (2 * escala), tlY = cy - H / (2 * escala);
    const maxTile = Math.pow(2, zoom) - 1;
    const tiles = mapa.querySelector('.route-map-tiles');
    let cargados = 0, fallos = 0, total = 0;
    for (let tx = Math.floor(tlX / 256); tx <= Math.floor((tlX + W / escala) / 256); tx++) {
      for (let ty = Math.floor(tlY / 256); ty <= Math.floor((tlY + H / escala) / 256); ty++) {
        if (ty < 0 || ty > maxTile) continue;
        const envuelto = ((tx % (maxTile + 1)) + maxTile + 1) % (maxTile + 1);
        const img = document.createElement('img');
        img.alt = ''; img.loading = 'lazy'; img.decoding = 'async';
        img.src = `https://tile.openstreetmap.org/${zoom}/${envuelto}/${ty}.png`;
        img.style.left = `${(tx * 256 - tlX) * escala / W * 100}%`;
        img.style.top = `${(ty * 256 - tlY) * escala / H * 100}%`;
        img.style.width = `${256 * escala / W * 100}%`;
        img.style.height = `${256 * escala / H * 100}%`;
        total++;
        img.onload = () => { cargados++; mapa.classList.add('con-tiles'); };
        img.onerror = () => {
          fallos++; img.remove();
          if (!cargados && fallos >= total) mapa.classList.add('sin-tiles');
        };
        tiles.appendChild(img);
      }
    }
    if (!total) { mapa.classList.add('sin-tiles'); return; }
    const linea = vista.length > 1
      ? `<polyline points="${vista.map((c) => c.map((n) => n.toFixed(1)).join(',')).join(' ')}" fill="none" stroke="#0b4f9c" stroke-width="7" stroke-linejoin="round" stroke-linecap="round" opacity="0.92"/><polyline points="${vista.map((c) => c.map((n) => n.toFixed(1)).join(',')).join(' ')}" fill="none" stroke="#f5b301" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>`
      : '';
    const marcador = (c, color, letra, titulo) => `<g><title>${titulo}</title><circle cx="${c[0].toFixed(1)}" cy="${c[1].toFixed(1)}" r="17" fill="${color}" stroke="#fff" stroke-width="4"/><text x="${c[0].toFixed(1)}" y="${(c[1] + 6).toFixed(1)}" text-anchor="middle" font-size="18" font-weight="700" fill="#fff">${letra}</text></g>`;
    mapa.querySelector('.route-map-overlay').innerHTML = linea
      + marcador(vista[0], '#1a7f37', 'E', `Entrada ${hora(pts[0][2])}`)
      + (vista.length > 1 ? marcador(vista[vista.length - 1], '#c0392b', 'S', `Salida / último punto ${hora(pts[pts.length - 1][2])}`) : '');
  });
}

async function fetchAllCheckins() {
  // Paginate (range) so Historial is the whole zafra, not a 200-row cap.
  const all = [];
  const PAGE = 1000;
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await sb.from('checkins').select('id,user_id,type,ingenio_id,latitude,longitude,accuracy_m,recorded_at,note').order('recorded_at', { ascending: false }).range(from, from + PAGE - 1);
    if (error) throw error;
    if (!data || !data.length) break;
    all.push(...data);
    if (data.length < PAGE) break;
  }
  return all;
}

/* ---------- Registro de reportes físicos (solo administradores) ----------
   Las fotos que el técnico sube en Preregistro quedan en el bucket
   report-photos y su registro en report_reviews; aquí se consultan. */
let rfCache = [];
async function loadReportesFisicos() {
  const el = $('rf-lista'); if (!el) return;
  if (!aplicarVisibilidadChecador() || testMode) { el.textContent = 'Solo administradores (nivel 3).'; return; }
  el.textContent = 'Cargando reportes físicos…';
  try {
    const { data, error } = await sb.from('report_reviews')
      .select('id,ingenio,fecha,tecnico,estado,foto_path,foto_path_p1,foto_path_p2,created_at')
      .order('fecha', { ascending: false }).order('created_at', { ascending: false }).limit(300);
    if (error) throw error;
    rfCache = data || [];
    await rfPintar();
  } catch (e) {
    el.textContent = 'No se pudo cargar el registro: ' + (e.message || e);
  }
}
async function rfPintar() {
  const el = $('rf-lista'); if (!el) return;
  const q = (($('rf-buscar') || {}).value || '').trim().toLowerCase();
  const pendiente = (r) => !(r.estado === 'revisada' || r.estado === 'guardada');
  const rows = rfCache.filter((r) => !q || `${r.ingenio} ${r.tecnico} ${r.fecha}`.toLowerCase().includes(q))
    .sort((a, b) => (pendiente(b) - pendiente(a)) || String(b.fecha).localeCompare(String(a.fecha)));
  if (!rows.length) { el.textContent = 'Aún no hay reportes físicos guardados.'; return; }
  el.innerHTML = `<p class="muted">Total: <strong>${rows.length}</strong> reporte(s) físico(s)</p>` + rows.map((r, i) => `
    <div class="list-item" style="${pendiente(r) ? 'background:#fff3cd;border:1px solid #d9a441;border-radius:8px;padding:8px' : ''}">
      <strong>${esc(r.fecha)}</strong> · ${esc(r.ingenio)} · ${esc(r.tecnico || '')}
      <span class="badge ${r.estado === 'revisada' || r.estado === 'guardada' ? 'ok' : 'warn'}">${esc(r.estado)}</span>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px">
        <span data-rf-foto="${i}-p1" class="muted small">Página 1…</span>
        <span data-rf-foto="${i}-p2" class="muted small">Página 2…</span>
      </div>
    </div>`).join('');
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    for (const [suf, path] of [['p1', r.foto_path_p1 || r.foto_path], ['p2', r.foto_path_p2]]) {
      const span = el.querySelector(`[data-rf-foto="${i}-${suf}"]`);
      if (!span) continue;
      if (!path) { span.textContent = suf === 'p1' ? 'Sin página 1' : 'Sin página 2'; continue; }
      try {
        const { data, error } = await sb.storage.from('report-photos').createSignedUrl(path, 3600);
        if (error || !data) throw error || new Error('sin enlace');
        span.innerHTML = `<a href="${data.signedUrl}" target="_blank" rel="noopener"><img class="photo-preview" style="max-height:110px;max-width:46%;object-fit:cover;cursor:zoom-in" title="Tocar para abrir grande" alt="Reporte físico ${suf === 'p1' ? 'página 1' : 'página 2'}" src="${data.signedUrl}"></a><div>${suf === 'p1' ? 'Página 1' : 'Página 2'}</div>`;
      } catch (e) { span.textContent = (suf === 'p1' ? 'Página 1' : 'Página 2') + ' no disponible'; }
    }
  }
}
document.addEventListener('input', (e) => { if (e.target && e.target.id === 'rf-buscar') rfPintar(); });

/* ---------- Historial del Checador con filtros ----------
   Nivel 3: técnico todos o uno de los 10 usuarios; periodo día
   (hoy), semana domingo–sábado actual o toda la zafra; abre en
   hoy/todos. Nivel 2: solo SUS chequeos (esPropioChecador/RLS),
   sin filtro de técnico visible, abre en hoy y su periodo es
   solo día o toda la zafra (sin semana). Se filtra sobre la
   lista ya cargada completa (fetchAllCheckins pagina toda la
   zafra), sin recargar al cambiar el filtro. */
let chkHistorialCache = [];
let chkPerfilesPorId = {}; // user_id -> correo (respaldo si la nota no trae nombre conocido)
const CHK_ALIAS_TECNICO = {
  'alberto dominguez': ['alberto dominguez', 'alberto dominguez cruz'],
  'eric castillo': ['eric castillo', 'eric arturo castillo'],
  'octavio arcique': ['octavio arcique', 'jose octavio arcique'],
  'enrique espinoza': ['enrique espinoza', 'enrique alejandro espinoza'],
  'daniel del angel': ['daniel del angel'],
  'jaime vazquez': ['jaime vazquez', 'jaime alberto vazquez'],
};
function chkUsuarios() {
  return (typeof USUARIOS_PRE !== 'undefined' && Array.isArray(USUARIOS_PRE)) ? USUARIOS_PRE : [];
}
function chkUsuarioActual() {
  const usuarios = chkUsuarios();
  const pre = currentUser ? usuarioPrecargadoDe(currentUser) : null;
  if (pre) {
    const u = usuarios.find((x) => x.correo.toLowerCase() === String(pre.correo || '').toLowerCase());
    if (u) return u;
    if (pre.nombre) return pre;
  }
  const correo = String((currentProfile && currentProfile.email) || (currentUser && currentUser.email) || '').toLowerCase();
  const porCorreo = usuarios.find((x) => x.correo.toLowerCase() === correo);
  if (porCorreo) return porCorreo;
  const id = (typeof identidadGuardada === 'function') ? identidadGuardada() : null;
  if (id) {
    const u = usuarios.find((x) => x.correo.toLowerCase() === String(id.correo || '').toLowerCase()
      || normTexto(x.nombre) === normTexto(id.nombre));
    if (u) return u;
    if (id.nombre) return { nombre: id.nombre, correo: id.correo || correo };
  }
  if (currentProfile && currentProfile.full_name) return { nombre: currentProfile.full_name, correo };
  return null;
}
function chkFechaMX(r) {
  const d = new Date(r && r.recorded_at);
  if (isNaN(d)) return '';
  return d.toLocaleDateString('en-CA', { timeZone: 'America/Mexico_City' });
}
function chkSemanaActualMX() {
  const [y, m, d] = todayMX().split('-').map(Number);
  const base = new Date(Date.UTC(y, m - 1, d));
  const domingo = new Date(base); domingo.setUTCDate(base.getUTCDate() - base.getUTCDay());
  const sabado = new Date(domingo); sabado.setUTCDate(domingo.getUTCDate() + 6);
  const iso = (x) => x.toISOString().slice(0, 10);
  return { desde: iso(domingo), hasta: iso(sabado) };
}
function chkNombreChequeo(r) {
  return nombreVisible(String((r && r.note) || '').split(' · ')[0]).trim();
}
function chkAliasDe(usuario) {
  const clave = normTexto(usuario && usuario.nombre);
  return CHK_ALIAS_TECNICO[clave] || [clave];
}
function chkEsDeUsuario(r, usuario) {
  if (!usuario) return true;
  const nombre = normTexto(chkNombreChequeo(r));
  if (nombre && chkAliasDe(usuario).includes(nombre)) return true;
  // Respaldo por cuenta dueña solo si la nota no identifica a
  // ningún usuario conocido (así el filtro sigue al nombre que
  // se ve en la lista).
  const conocido = chkUsuarios().some((u) => chkAliasDe(u).includes(nombre));
  if (!conocido && r.user_id && usuario.correo) {
    return String(chkPerfilesPorId[r.user_id] || '').toLowerCase() === String(usuario.correo).toLowerCase();
  }
  return false;
}
function chkConfigurarFiltrosHistorial() {
  const selTec = $('chk-hist-tecnico');
  const selPer = $('chk-hist-periodo');
  if (!selTec || !selPer) return;
  const admin = esAdminChecador();
  const previoTec = selTec.value;
  const previoPer = selPer.value || 'dia'; // por defecto abre en hoy
  selTec.innerHTML = '';
  const agregar = (value, label) => {
    const o = document.createElement('option'); o.value = value; o.textContent = label; selTec.appendChild(o);
  };
  const wrapTec = $('chk-hist-tecnico-wrap');
  if (admin) {
    if (wrapTec) wrapTec.classList.remove('hidden');
    agregar('', 'Todos los técnicos');
    for (const u of chkUsuarios()) agregar(u.correo, u.nombre);
    if (testMode) agregar('__prueba__', 'Prueba');
    selTec.disabled = false;
    selTec.title = '';
    selTec.value = [...selTec.options].some((o) => o.value === previoTec) ? previoTec : '';
  } else {
    // Nivel 2: sin filtro de técnico visible; solo ve lo suyo.
    if (wrapTec) wrapTec.classList.add('hidden');
    const yo = chkUsuarioActual();
    agregar((yo && yo.correo) || '__propio__', (yo && yo.nombre) || 'Mis chequeos');
    selTec.value = selTec.options[0].value;
    selTec.disabled = true;
    selTec.title = 'Solo puedes ver tus propios chequeos';
  }
  // Periodo: nivel 3 día/semana/zafra; nivel 2 solo día/zafra.
  // Abre en hoy; si venía «semana» y es nivel 2, cae a hoy.
  const periodos = admin
    ? [['dia', 'Día (hoy)'], ['semana', 'Semana (domingo a sábado)'], ['zafra', 'Toda la zafra']]
    : [['dia', 'Día (hoy)'], ['zafra', 'Toda la zafra']];
  selPer.innerHTML = '';
  for (const [value, label] of periodos) {
    const o = document.createElement('option'); o.value = value; o.textContent = label; selPer.appendChild(o);
  }
  selPer.value = periodos.some(([v]) => v === previoPer) ? previoPer : 'dia';
}
function chkRenderCheckins(list, mensajeVacio, conFecha) {
  if (!list.length) return mensajeVacio;
  return list.map((r) => {
    const tech = chkNombreChequeo(r) || r.user_id;
    const fecha = conFecha
      ? new Date(r.recorded_at).toLocaleDateString('es-MX', { timeZone: 'America/Mexico_City', day: '2-digit', month: '2-digit', year: 'numeric' }) + ' · '
      : '';
    const ingenio = chkIngenioDeCheckin(r);
    return `<div class="list-item"><strong>${esc(tech)}</strong>${ingenio ? ` · <strong>${esc(ingenio)}</strong>` : ''} · ${r.type === 'entrada' ? 'Entrada' : 'Salida'} · ${fecha}${new Date(r.recorded_at).toLocaleTimeString('es-MX', { timeZone: 'America/Mexico_City' })}<div class="muted small">${esc(chkLugarCheckin(r) || `${r.latitude}, ${r.longitude}`)} · ±${r.accuracy_m ? Math.round(r.accuracy_m) : '—'} m${r._pending ? ' · <span class="badge warn">pendiente de subir</span>' : ''}</div></div>`;
  }).join('');
}
function chkPintarHistorial() {
  const el = $('chk-historial');
  if (!el) return;
  chkConfigurarFiltrosHistorial();
  const admin = esAdminChecador();
  const selTec = $('chk-hist-tecnico');
  const periodo = ($('chk-hist-periodo') || {}).value || 'dia';
  const titulo = $('chk-historial-titulo');
  if (titulo) titulo.textContent = 'Historial — ' + (periodo === 'dia' ? 'hoy' : (periodo === 'semana' ? 'esta semana' : 'toda la zafra'));
  const hoy = todayMX();
  const semana = chkSemanaActualMX();
  let usuario = null;
  if (admin && selTec && selTec.value && selTec.value !== '__prueba__') {
    usuario = chkUsuarios().find((u) => u.correo === selTec.value) || null;
  }
  const filtroIngenio = ($('chk-hist-ingenio') || {}).value || '';
  const filtrados = chkHistorialCache.filter((r) => {
    if (filtroIngenio && normTexto(chkIngenioDeCheckin(r)) !== normTexto(filtroIngenio)) return false;
    // Nivel 2: la caché ya trae solo lo suyo; el filtro fijo no
    // debe esconderle chequeos propios por el nombre anotado.
    if (admin && selTec && selTec.value === '__prueba__' && normTexto(chkNombreChequeo(r)) !== 'prueba') return false;
    if (admin && usuario && !chkEsDeUsuario(r, usuario)) return false;
    const fecha = chkFechaMX(r);
    if (periodo === 'dia') return fecha === hoy;
    if (periodo === 'semana') return fecha >= semana.desde && fecha <= semana.hasta;
    return true;
  });
  const LIMITE = 200;
  el.innerHTML = `<p class="muted">Total de chequeos: <strong>${filtrados.length}</strong></p>`
    + chkRenderCheckins(filtrados.slice(0, LIMITE), 'Sin chequeos para este filtro.', true)
    + (filtrados.length > LIMITE ? `<p class="muted small">Mostrando los ${LIMITE} más recientes de ${filtrados.length}.</p>` : '');
}
for (const id of ['chk-hist-tecnico', 'chk-hist-periodo', 'chk-hist-ingenio']) {
  const el = $(id);
  if (el) el.addEventListener('change', chkPintarHistorial);
}

async function loadChecador() {
  aplicarVisibilidadChecador();
  try {
    // In test mode there is no Supabase read at all — the outbox is the whole history.
    const rows = testMode ? [] : await fetchAllCheckins();
    // Merge pending (not yet synced) check-ins so the daily list is honest offline.
    const pending = (await outboxAll()).filter((i) => i.table === 'checkins').map((i) => ({ ...i.payload, _pending: true }));
    const all = [...pending, ...rows].filter(esPropioChecador);
    chkHistorialCache = all;
    if (!testMode && esAdminChecador()) {
      try {
        const { data: perfiles } = await sb.from('profiles').select('id,email');
        chkPerfilesPorId = {};
        for (const p of perfiles || []) chkPerfilesPorId[p.id] = p.email;
      } catch (e) { /* el filtro por nombre anotado sigue funcionando */ }
    }
    const today = todayMX();
    $('chk-hoy').innerHTML = chkRenderCheckins(
      all.filter((r) => chkFechaMX(r) === today),
      esAdminChecador() ? 'Nadie ha checado hoy aún.' : 'Aún no checas hoy.', false);
    chkPintarHistorial();
    await loadRouteToday();
  } catch (e) {
    loadRouteToday();
    $('chk-hoy').textContent = 'No se pudo cargar: ' + (e.message || e);
    $('chk-historial').textContent = 'Historial no disponible hasta aplicar el esquema en Supabase.';
  }
}

$('flush-btn').addEventListener('click', subirAhora);

/* ---------- PWA install prompt ---------- */
let deferredPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault(); deferredPrompt = e;
  $('install-btn').classList.remove('hidden');
});
$('install-btn').addEventListener('click', async () => {
  if (!deferredPrompt) { $('install-hint').classList.remove('hidden'); return; }
  deferredPrompt.prompt();
  await deferredPrompt.userChoice;
  deferredPrompt = null; $('install-btn').classList.add('hidden');
});
if (!('serviceWorker' in navigator)) $('install-hint').classList.remove('hidden');

/* ---------- Boot ---------- */
(async () => {
  await updateSyncBar();
  let restoredTest = false;
  try { restoredTest = localStorage.getItem(TEST_MODE_KEY) === '1'; } catch (e) { /* private mode */ }
  if (restoredTest) { await enterTestMode(); return; }
  const { data } = await sb.auth.getSession();
  if (data && data.session) {
    // Sesión persistente: entra directo sin pedir contraseña ni
    // biométrico; solo Salir cierra la sesión.
    currentUser = data.session.user; await loadProfile(); showApp();
  }
  else showLogin();
})();
