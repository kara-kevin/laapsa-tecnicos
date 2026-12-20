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
const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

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
  'Alberto Domínguez Cruz', 'Kevin Israel García Montañez', 'Daniel del Ángel',
];
const TECNICOS_TODOS = [...new Set([...TECNICOS_CHECADOR, ...INGENIOS.map((i) => i.tecnico).filter(Boolean)])];
const POSITIONS = [
  { label: 'Bagacera', db: 'Bagacera' }, { label: 'Superior', db: 'Superior' },
  { label: 'Cañera', db: 'Canera' }, { label: '4ª Maza', db: '4a Maza' },
  { label: 'Donelly', db: 'Donelly' },
];
const DENSITIES = { Viscopren: 0.889, BR25000: 0.892, '46K': 0.9 };
const PUMPS_DEFAULT = ['Bomba 1', 'Bomba 2'];
const PUMPS_PANUCO = ['Bomba para molinos 1 y 2', 'Bomba para molinos 3, 4 y 5', 'Bomba auxiliar 1', 'Bomba auxiliar 2'];
// Temperaturas en TODOS los ingenios (Kevin, 15/12/2026): cada ingenio
// captura según su número de molinos (Tala A y B como opciones del selector Ingenio). No hay
// ingenios sin temperaturas.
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
  };
  if (!fila.email) return false;
  try {
    const { error } = await sb.from('profiles').upsert(fila, { onConflict: 'id' });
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
  const { data, error } = await sb.from(table).insert(row).select().single();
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
  showView('hoy');
  await loadHoy();
  await updateSyncBar();
  subscribeRealtime();
  if (typeof pintarAdmin === 'function') pintarAdmin();
  if (typeof aplicarAsignacion === 'function') aplicarAsignacion();
  if (!testMode && navigator.onLine) { await asegurarPerfilPropio(); flushOutbox(); }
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
  await sb.auth.signOut(); currentUser = null; currentProfile = null; perfilAseguradoUid = null; showLogin();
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
  if (name === 'reportes-fisicos') loadReportesFisicos();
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
  fillSelect($('tk-ingenio'), ingItems, 'Elige el ingenio');
  fillSelect($('rep-ingenio'), ingItems);
  fillSelect($('hist-ingenio'), [{ value: '', label: 'Todos' }, ...ingItems]);
  // In test mode the test user "Prueba" is selectable from the same technician list.
  const checadorNames = testMode ? ['Prueba', ...TECNICOS_CHECADOR] : TECNICOS_CHECADOR;
  fillSelect($('chk-tecnico'), checadorNames, 'Elige el técnico');
  if (testMode) $('chk-tecnico').value = 'Prueba';
  const datalistNames = testMode ? ['Prueba', ...TECNICOS_TODOS] : TECNICOS_TODOS;
  $('tecnicos-list').innerHTML = datalistNames.map((t) => `<option value="${esc(t)}">`).join('');
  $('reg-fecha').value = todayMX();
  const anFecha = $('an-fecha'); if (anFecha) anFecha.value = todayMX();
  $('hoy-fecha').textContent = todayMX();
  // Densities in the UI reflect density_settings when loaded.
  const setDen = (selId, inputId, lub) => {
    const v = densities[lub]; if (v) $(inputId).value = v;
  };
  setDen('tk-lub-ch', 'tk-den-ch', 'Viscopren');
  updatePumpOptions();
  buildTempGrid();
}
$('reg-ingenio').addEventListener('change', () => {
  const ing = INGENIOS.find((i) => ingenioKey(i) === $('reg-ingenio').value);
  if (ing) $('reg-tecnico').value = ing.tecnico || '';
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
  const n = ing.molinos;
  const ladoInicio = tempLadoInicio();
  const otroLado = ladoInicio === 'Libre' ? 'Cople' : 'Libre';
  const sel = $('reg-temp-lado-inicio');
  if (sel) sel.value = ladoInicio;
  note.textContent = `${ingenioKey(ing)}: ${n} molinos · temperaturas en todos los ingenios · empiezas por el lado ${ladoInicio.toLowerCase()} (molino 1 → ${n}) y regresas por el lado ${otroLado.toLowerCase()} (molino ${n} → 1).`;
  const recorrido = [
    { side: ladoInicio, molinos: Array.from({ length: n }, (_, i) => i + 1) },
    { side: otroLado, molinos: Array.from({ length: n }, (_, i) => n - i) },
  ];
  let paso = 0;
  const total = n * POSITIONS.length * 2;
  recorrido.forEach((tramo) => {
    const head = document.createElement('div');
    head.className = 'temp-tramo';
    head.textContent = `Lado ${tramo.side} · Molino ${tramo.molinos[0]} → Molino ${tramo.molinos[tramo.molinos.length - 1]}`;
    wrap.appendChild(head);
    tramo.molinos.forEach((m) => {
      POSITIONS.forEach((pos) => {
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
      consumption_day_kg: $('reg-consumo-dia').value ? Number($('reg-consumo-dia').value) : null,
      consumption_previous_day_kg: null,
      notes: [$('reg-notas').value.trim(),
        `Registro del día: ${coronasDetalle}; ` +
        `inventario tambos 46K ${$('rd-inv-46k').value || '—'}, NTX ${$('rd-inv-ntx').value || '—'}, 25000 ${$('rd-inv-25000').value || '—'}; ` +
        `medidas (${$('rd-unidad').value}) trasvase ${$('rd-med-trasvase').value || '—'}, coronas ${$('rd-med-coronas').value || '—'}, ` +
        `Farval 1 ${$('rd-med-farval1').value || '—'}, Farval 2 ${$('rd-med-farval2').value || '—'}; ` +
        `existencias kg trasvase ${($('rd-med-trasvase-kg')||{}).value || '—'}, coronas ${($('rd-med-coronas-kg')||{}).value || '—'}, ` +
        `Farval 1 ${($('rd-med-farval1-kg')||{}).value || '—'}, Farval 2 ${($('rd-med-farval2-kg')||{}).value || '—'}; ` +
        `consumo chumaceras ${$('reg-consumo-dia').value || '—'} kg, coronas ${($('rd-consumo-coronas')||{}).value || '—'} kg; ` +
        `consumo calculado ${$('rd-consumo-calc').value || '—'} kg/día.`,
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

/* ---------- Hoy / Historial ---------- */
async function loadHoy() {
  $('hoy-fecha').textContent = todayMX();
  if (testMode) {
    // Local only: counts come from the outbox, no Supabase calls.
    const today = todayMX();
    const caps = (await localRows('captures')).map((i) => i.payload).filter((c) => c.capture_date === today);
    const anoms = (await localRows('anomalies')).map((i) => i.payload).filter((a) => a.status === 'abierta');
    const temps = (await localRows('temperature_readings')).map((i) => i.payload).filter((t) => t.capture_date === today);
    const maxT = temps.length ? Math.max(...temps.map((t) => Number(t.temperature_c))) : null;
    $('hoy-resumen').innerHTML = `<p>Registros hoy: <strong>${caps.length}</strong> · Anomalías abiertas: <strong>${anoms.length}</strong> · Temp. máxima hoy: <strong>${maxT === null ? '—' : maxT + ' °C'}</strong></p><p class="muted small">Modo prueba — solo datos de este teléfono.</p>`;
    $('hoy-ingenios').textContent = caps.length ? [...new Set(caps.map((c) => c.technician_name || 'Prueba'))].join(', ') : 'Aún no hay registros hoy.';
    $('hoy-anomalias').innerHTML = anoms.length
      ? anoms.map((a) => `<div class="list-item"><strong>${esc(a.title)}</strong></div>`).join('')
      : 'Sin anomalías abiertas.';
    return;
  }
  try {
    const today = todayMX();
    const { data: caps } = await sb.from('captures').select('id,ingenio_id,technician_name').eq('capture_date', today).limit(100);
    const { data: anoms } = await sb.from('anomalies').select('id,title,ingenio_id').eq('status', 'abierta').limit(50);
    const { data: temps } = await sb.from('temperature_readings').select('temperature_c').eq('capture_date', today).limit(1000);
    const maxT = temps && temps.length ? Math.max(...temps.map((t) => Number(t.temperature_c))) : null;
    $('hoy-resumen').innerHTML = `<p>Registros hoy: <strong>${caps ? caps.length : 0}</strong> · Anomalías abiertas: <strong>${anoms ? anoms.length : 0}</strong> · Temp. máxima hoy: <strong>${maxT === null ? '—' : maxT + ' °C'}</strong></p>`;
    $('hoy-ingenios').textContent = caps && caps.length ? [...new Set(caps.map((c) => c.technician_name || c.ingenio_id))].join(', ') : 'Aún no hay registros hoy.';
    $('hoy-anomalias').innerHTML = anoms && anoms.length
      ? anoms.map((a) => `<div class="list-item"><strong>${esc(a.title)}</strong></div>`).join('')
      : 'Sin anomalías abiertas.';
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
      consumption_day_kg: (s.campos || {})['reg-consumo-dia'] ?? null,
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
  let rows = [...porUuid.values()];
  if (filtroFecha) rows = rows.filter((c) => c.capture_date === filtroFecha);
  if (filtroIngenio) rows = rows.filter((c) => c.ingenio === filtroIngenio ||
    (c.ingenio_id && ingenioIdByKey(filtroIngenio) === c.ingenio_id));
  rows.sort((a, b) => String(b.capture_date).localeCompare(String(a.capture_date)) ||
    String(b.guardadoAt || '').localeCompare(String(a.guardadoAt || '')));
  const estadoTxt = { sincronizado: '✅ Sincronizado', pendiente: '⏳ Pendiente de subir', local: '📱 En este teléfono' };
  historialRowsActuales = rows;
  list.innerHTML = (avisoRemoto ? `<p class="notice warn">${esc(avisoRemoto)}</p>` : '') + (rows.length
    ? rows.map((c, idx) => `<div class="list-item hist-item"><button class="hist-main" type="button" data-hist-idx="${idx}" aria-label="Abrir formato FOR-021 del ${esc(c.capture_date)} en ${esc(c.ingenio || '')}"><strong>${esc(c.capture_date)}</strong> · ${esc(c.ingenio || 'Ingenio —')} · ${esc(c.technician_name || '')} · Consumo día: ${c.consumption_day_kg ?? '—'} kg · ${estadoTxt[c.estado] || esc(c.estado || '')}<span class="hist-abrir">Abrir formato FOR-021 ›</span>${c.error ? `<br><span class="muted small">Error al subir: ${esc(c.error)}</span>` : ''}</button><button class="btn btn-yellow hist-descargar" type="button" data-hist-descargar="${idx}">Descargar registro</button></div>`).join('')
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
function for021ParseNotes(notes) {
  const txt = String(notes || '');
  const out = { observaciones:'', checklist:{}, tempsNT:{}, campos:{} };
  const lineas = txt.split(/\n/).map((x) => x.trim()).filter(Boolean);
  out.observaciones = lineas.filter((l) => !/^Registro del día:|^Checklist página 2|^Temperaturas no tomadas|^No viene\/no revisado:/i.test(l)).join('\n');
  const inv = /inventario tambos 46K\s*([^,;]+),\s*NTX\s*([^,;]+),\s*25000\s*([^;]+)/i.exec(txt);
  if (inv) { out.campos['rd-inv-46k']=inv[1].trim(); out.campos['rd-inv-ntx']=inv[2].trim(); out.campos['rd-inv-25000']=inv[3].trim(); }
  const med = /medidas \((cm|pulgadas)\) trasvase\s*([^,;]+),\s*coronas\s*([^,;]+),\s*Farval 1\s*([^,;]+),\s*Farval 2\s*([^;]+)/i.exec(txt);
  if (med) { out.campos['rd-unidad']=med[1]; out.campos['rd-med-trasvase']=med[2].trim(); out.campos['rd-med-coronas']=med[3].trim(); out.campos['rd-med-farval1']=med[4].trim(); out.campos['rd-med-farval2']=med[5].trim(); }
  const calc = /consumo calculado\s*([0-9]+(?:[.,][0-9]+)?)/i.exec(txt);
  if (calc) out.campos['rd-consumo-calc']=calc[1];
  const cons = /consumo chumaceras\s*([0-9]+(?:[.,][0-9]+)?)\s*kg,\s*coronas\s*([0-9]+(?:[.,][0-9]+)?)\s*kg/i.exec(txt);
  if (cons) { out.campos['reg-consumo-dia']=cons[1]; out.campos['rd-consumo-coronas']=cons[2]; }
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
    if (consKg.chumaceras !== null && consKg.chumaceras !== undefined && consKg.chumaceras !== '')
      campos['reg-consumo-dia'] = consKg.chumaceras;
    if (consKg.coronas !== null && consKg.coronas !== undefined && consKg.coronas !== '')
      campos['rd-consumo-coronas'] = consKg.coronas;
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
  const notas = for021ParseNotes(capture.notes);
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
  const fmtKg = (n) => n === null ? '' : `${Math.round(n * 10) / 10} KG.`;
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
  const kgExistencia = (medId, kgIds, tipo, lubIds) => {
    const escrito = num(for021Val(d, kgIds, ''));
    if (escrito !== null) return fmtKg(escrito);
    const med = num(for021Val(d, [medId], ''));
    if (med === null) return '';
    const cm = unidad === 'pulgadas' ? med * 2.54 : med;
    const factor = (tipo === 'farval' ? 1.496 : 2.345) * (densidadDe(lubIds) / 0.9);
    const nivelCm = (tipo === 'farval' && /vac/.test(modoMedida)) ? Math.max(0, 77 - cm) : cm;
    return fmtKg(nivelCm * factor);
  };
  const consumoCh = for021Val(d, ['reg-consumo-dia','rd-consumo-chumaceras'], c.consumption_day_kg ?? '');
  // Coronas: solo su consumo explícito. rd-consumo-calc es el TOTAL
  // calculado (chumaceras + coronas), nunca el consumo de coronas ni
  // la medida en cm; si no hay explícito y el total supera a
  // chumaceras, coronas = total - chumaceras.
  let consumoCor = for021Val(d, ['rd-consumo-coronas','reg-consumo-coronas'], '');
  if (consumoCor === '') {
    const total = num(for021Val(d, ['rd-consumo-calc'], ''));
    const ch = num(consumoCh);
    if (total !== null && ch !== null && total > ch) consumoCor = Math.round((total - ch) * 10) / 10;
  }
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
          ALMACEN: ${dato(for021Val(d,['rd-inv-25000'],''))} TAMBOS 25000</div>
        <div>TRASVASE: ${dato(kgExistencia('rd-med-trasvase',['rd-med-trasvase-kg','trasvase-kg'],'tambo',['rd-lubricante-trasvase','rd-lubricante-chumaceras','lubricante']))} ${dato(medida('rd-med-trasvase'))}<br>
          CORONAS: ${dato(kgExistencia('rd-med-coronas',['rd-med-coronas-kg','coronas-kg'],'tambo',['rd-lubricante-coronas','lubricante-coronas']))} ${dato(medida('rd-med-coronas'))}<br>
          FARVAL 1: ${dato(kgExistencia('rd-med-farval1',['rd-med-farval1-kg','farval1-kg'],'farval',['rd-lubricante-chumaceras','lubricante']))} ${dato(medida('rd-med-farval1'))}<br>
          FARVAL 2: ${dato(kgExistencia('rd-med-farval2',['rd-med-farval2-kg','farval2-kg'],'farval',['rd-lubricante-chumaceras','lubricante']))} ${dato(medida('rd-med-farval2'))}</div>
        <div><strong>CONSUMO DEL DIA:</strong><br>Chumaceras: ${dato(consumoCh)}<br>Coronas: ${dato(consumoCor)}</div>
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
   Evidencia fotográfica del hallazgo | A quién se reportó | Evidencia
   fotográfica del reporte | Fecha de cierre | Evidencia del cierre. */
let anomalyPhotoBlob = null;
let anomalyReportPhotoBlob = null;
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
anBinderFoto(['an-foto-reporte', 'an-foto-reporte-galeria'], 'an-foto-reporte-preview', (b) => { anomalyReportPhotoBlob = b; });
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

/* Fotos extra (evidencia del reporte / del cierre): suben directo al
   bucket anomaly-photos y se enlazan en report_photo_path /
   closure_photo_path. Si no hay sesión/internet, o la fila aún no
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
  // tipo: 'reporte' | 'cierre'
  const col = tipo === 'reporte' ? 'report_photo_path' : 'closure_photo_path';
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
  const pendientes = anFotosPendientes();
  if (!pendientes.length) return;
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
function anRenderHallazgos(list, rows) {
  anCacheRows = rows;
  // Numeración del registro: cronológica por fecha de inicio (como el FOR-024).
  const ordenadas = [...rows].sort((a, b) =>
    String(a.anomaly_date || '').localeCompare(String(b.anomaly_date || '')) ||
    String(a.created_at || a.createdAt || '').localeCompare(String(b.created_at || b.createdAt || '')));
  ordenadas.forEach((a, i) => { a._no = i + 1; });
  const filtroIng = ($('an-filtro-ingenio') || {}).value || '';
  const q = (($('an-buscar') || {}).value || '').trim().toLowerCase();
  const visibles = ordenadas.filter((a) => {
    if (filtroIng && ingenioIdByKey(filtroIng) !== a.ingenio_id &&
        normTexto(anIngenioNombre(a)) !== normTexto(filtroIng)) return false;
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
      ${anFotoHtml('Evidencia fotográfica del reporte', a.report_photo_path, a._fotoReporteLocal)}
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
  if (anomalyReportPhotoBlob) {
    if (testMode) {
      await outboxUpdate(item.id, { report_photo_local: await blobToDataURL(anomalyReportPhotoBlob) });
    } else {
      await anFotoExtra(row.client_uuid, 'client_uuid', 'reporte', anomalyReportPhotoBlob);
    }
  }
  anomalyPhotoBlob = null; anomalyReportPhotoBlob = null;
  $('an-foto-preview').classList.add('hidden'); $('an-foto-reporte-preview').classList.add('hidden');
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
      _fotoReporteLocal: it.payload.report_photo_local || null,
      _fotoCierreLocal: it.payload.closure_photo_local || null,
    }));
    anRenderHallazgos(list, rows);
    return;
  }
  try {
    await anReintentarFotosExtra().catch(() => {});
    const cols = 'id,client_uuid,title,description,status,anomaly_date,ingenio_id,responsible,photo_path,report_photo_path,closure_date,closure_notes,closure_photo_path,created_at';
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
      _fotoReporteLocal: a.report_photo_path ? null : fotoPendienteLocal(a.client_uuid, 'reporte'),
      _fotoCierreLocal: a.closure_photo_path ? null : fotoPendienteLocal(a.id, 'cierre'),
    }));
    // Pendientes locales que aún no llegan al servidor: también son registro.
    const enServidor = new Set(rows.map((a) => a.client_uuid));
    for (const it of await localRows('anomalies')) {
      if (it.testOnly || enServidor.has(it.payload.client_uuid)) continue;
      rows.push({
        ...it.payload, _localId: it.id, _closeKey: it.id, _pendiente: true, createdAt: it.createdAt,
        _fotoHallazgoLocal: it.photoBlob ? URL.createObjectURL(it.photoBlob) : null,
        _fotoReporteLocal: fotoPendienteLocal(it.payload.client_uuid, 'reporte'),
        _fotoCierreLocal: it.payload.closure_photo_local || null,
      });
    }
    anRenderHallazgos(list, rows);
  } catch (e) { list.textContent = 'No se pudo cargar: ' + (e.message || e); }
}
document.addEventListener('input', (e) => {
  if (e.target && (e.target.id === 'an-buscar' || e.target.id === 'an-filtro-ingenio')) {
    const list = $('anomalias-list');
    if (list && anCacheRows) anRenderHallazgos(list, anCacheRows); else loadAnomalias();
  }
});

/* ---------- Consumos y stock ---------- */
function calcKg(radiusCm, deltaCm, density) {
  return Math.PI * radiusCm * radiusCm * deltaCm / 1000 * density;
}
/* kg for a tank_log row. In Supabase consumption_kg is a generated
 * column; local (test-mode) rows only carry the inputs, so compute it. */
function tankKgFromRow(t) {
  if (t.consumption_kg != null) return Number(t.consumption_kg);
  return Math.PI * Number(t.radius_cm) * Number(t.radius_cm)
    * (Number(t.vacuum_start_cm) - Number(t.vacuum_end_cm)) / 1000 * Number(t.density_used);
}
function bindTankCalc(prefix, radius) {
  const update = () => {
    const ayer = parseFloat($(`tk-vac-ayer-${prefix}`).value);
    const hoy = parseFloat($(`tk-vac-hoy-${prefix}`).value);
    const den = parseFloat($(`tk-den-${prefix}`).value) || 0;
    const horas = parseFloat($(`tk-horas-${prefix}`).value) || 24;
    const out = $(`tk-result-${prefix}`);
    if (isNaN(ayer) || isNaN(hoy) || !den) { out.textContent = '—'; return; }
    const delta = hoy - ayer;
    const kg = calcKg(radius, delta, den);
    const kg24 = horas ? kg / horas * 24 : kg;
    out.textContent = `Δ ${delta.toFixed(2)} cm · ${kg.toFixed(2)} kg` + (horas !== 24 ? ` · ${kg24.toFixed(2)} kg / 24 h` : '');
  };
  ['tk-vac-ayer-', 'tk-vac-hoy-', 'tk-den-', 'tk-horas-'].forEach((p) => $(p + prefix).addEventListener('input', update));
  return update;
}
bindTankCalc('ch', 23);
bindTankCalc('co', 28.8);
$('tk-lub-ch').addEventListener('change', () => { $('tk-den-ch').value = densities[$('tk-lub-ch').value] ?? ''; });
$('tk-lub-co').addEventListener('change', () => { $('tk-den-co').value = densities[$('tk-lub-co').value] ?? ''; });

async function saveTank(prefix, circuit, tankKind, radius) {
  const sel = $('tk-ingenio').value;
  const ing = INGENIOS.find((i) => ingenioKey(i) === sel);
  const ayer = parseFloat($(`tk-vac-ayer-${prefix}`).value);
  const hoy = parseFloat($(`tk-vac-hoy-${prefix}`).value);
  const den = parseFloat($(`tk-den-${prefix}`).value);
  const horas = parseFloat($(`tk-horas-${prefix}`).value) || 24;
  if (isNaN(ayer) || isNaN(hoy) || !den) { showErr('Faltan el vacío de ayer, el de hoy o la densidad.'); return; }
  const delta = hoy - ayer;
  const kg = calcKg(radius, delta, den);
  // Schema: delta_cm is generated as vacuum_start - vacuum_end.
  // Store start = hoy, end = ayer so the stored delta is hoy - ayer.
  const row = {
    client_uuid: uuid(), log_date: todayMX(),
    ingenio_id: ing ? ingenioIdByKey(ingenioKey(ing)) : null, zafra: ZAFRA,
    technician_id: currentUser ? currentUser.id : null, tank_kind: tankKind, circuit,
    lubricant: $(`tk-lub-${prefix}`).value, density_used: den, radius_cm: radius,
    vacuum_start_cm: hoy, vacuum_end_cm: ayer,
    hours_measured: horas, consumption_24h_kg: kg / horas * 24,
  };
  await saveQueued('tank_logs', row);
  const lleg = Number($(`tk-llegaron-${prefix}`).value || 0);
  const sac = Number($(`tk-sacaron-${prefix}`).value || 0);
  for (const [type, drums, signed] of [['llegada', lleg, lleg], ['salida_almacen', sac, -sac]]) {
    if (!drums) continue;
    await saveQueued('stock_movements', {
      client_uuid: uuid(), movement_date: todayMX(),
      ingenio_id: row.ingenio_id, lubricant: row.lubricant, movement_type: type,
      drums, signed_drums: signed, recorded_by: row.technician_id,
      recorded_by_name: currentProfile ? currentProfile.full_name : null,
    });
  }
  $('sync-msg').textContent = `Consumo ${circuit}: ${kg.toFixed(2)} kg guardado.`;
  await loadConsumos();
}
$('tk-guardar-ch').addEventListener('click', () => saveTank('ch', 'Chumaceras', 'Farval', 23));
$('tk-guardar-co').addEventListener('click', () => saveTank('co', 'Coronas', 'Tambo', 28.8));
async function loadConsumos() {
  if (testMode) {
    // Local only: tank logs + stock movements from the outbox.
    const tanks = (await localRows('tank_logs')).map((i) => i.payload).sort((a, b) => String(b.log_date).localeCompare(String(a.log_date))).slice(0, 20);
    $('tk-historial').innerHTML = tanks.length
      ? tanks.map((t) => `<div class="list-item">${esc(t.log_date)} · ${esc(t.circuit)} · ${esc(t.lubricant)} · ${tankKgFromRow(t).toFixed(2)} kg (24 h: ${t.consumption_24h_kg ?? '—'} kg)</div>`).join('')
      : 'Sin registros de consumo aún.';
    const movs = (await localRows('stock_movements')).map((i) => i.payload);
    const byLub = {};
    movs.forEach((m) => { byLub[m.lubricant] = (byLub[m.lubricant] || 0) + (Number(m.signed_drums) || 0); });
    const txt = Object.keys(byLub).length ? Object.entries(byLub).map(([l, d]) => `${esc(l)}: ${d} tambos (local)`).join(' · ') : 'Stock sin registrar aún (modo prueba).';
    $('tk-stock-ch').textContent = txt; $('tk-stock-co').textContent = txt;
    return;
  }
  try {
    const { data } = await sb.from('tank_logs').select('log_date,circuit,lubricant,consumption_kg,consumption_24h_kg').order('log_date', { ascending: false }).limit(20);
    $('tk-historial').innerHTML = data && data.length
      ? data.map((t) => `<div class="list-item">${esc(t.log_date)} · ${esc(t.circuit)} · ${esc(t.lubricant)} · ${t.consumption_kg ?? '—'} kg (24 h: ${t.consumption_24h_kg ?? '—'} kg)</div>`).join('')
      : 'Sin registros de consumo aún.';
    const { data: stock } = await sb.from('stock_items').select('lubricant,drums_on_hand');
    const txt = stock && stock.length ? stock.map((s) => `${esc(s.lubricant)}: ${s.drums_on_hand} tambos`).join(' · ') : 'Stock sin registrar en Supabase aún.';
    $('tk-stock-ch').textContent = txt; $('tk-stock-co').textContent = txt;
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
      <tr><th>Consumo chumaceras (kg)</th><td>${sumTankKg(tanks.filter((t) => t.circuit === 'Chumaceras')).toFixed(2)}</td></tr>
      <tr><th>Consumo coronas (kg)</th><td>${sumTankKg(tanks.filter((t) => t.circuit === 'Coronas')).toFixed(2)}</td></tr>
      <tr><th>Anomalías abiertas</th><td>${anoms.filter((a) => a.status === 'abierta').length} de ${anoms.length}</td></tr>
    </table><p class="muted small">Modo prueba — reporte generado solo con los datos de este teléfono.</p>`;
    return;
  }
  try {
    const ing = $('rep-ingenio').value;
    const zafra = $('rep-zafra').value || ZAFRA;
    const { data: caps } = await sb.from('captures').select('id,capture_date,technician_name,consumption_day_kg').eq('zafra', zafra).limit(1000);
    const { data: tanks } = await sb.from('tank_logs').select('circuit,consumption_kg').eq('zafra', zafra).limit(1000);
    const { data: anoms } = await sb.from('anomalies').select('id,status').eq('zafra', zafra).limit(1000);
    const sum = (rows, key) => (rows || []).reduce((a, r) => a + (Number(r[key]) || 0), 0);
    out.innerHTML = `<table>
      <tr><th>Ingenio</th><td>${esc(ing || 'Todos')}</td></tr>
      <tr><th>Zafra</th><td>${esc(zafra)}</td></tr>
      <tr><th>Registros (capturas)</th><td>${caps ? caps.length : 0}</td></tr>
      <tr><th>Consumo chumaceras (kg)</th><td>${sum((tanks || []).filter((t) => t.circuit === 'Chumaceras'), 'consumption_kg').toFixed(2)}</td></tr>
      <tr><th>Consumo coronas (kg)</th><td>${sum((tanks || []).filter((t) => t.circuit === 'Coronas'), 'consumption_kg').toFixed(2)}</td></tr>
      <tr><th>Anomalías abiertas</th><td>${(anoms || []).filter((a) => a.status === 'abierta').length} de ${anoms ? anoms.length : 0}</td></tr>
    </table><p class="muted small">Reporte generado desde Supabase. Para el reporte final por ingenio, filtra por ingenio y usa Imprimir.</p>`;
  } catch (e) { out.textContent = 'No se pudo generar: ' + (e.message || e); }
}

/* ---------- Checador ---------- */
function getGPS() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('Este teléfono no tiene GPS disponible.'));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }),
      (e) => reject(new Error('No se pudo obtener el GPS: ' + e.message + '. Activa la ubicación y da permiso a la app.')),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  });
}
async function reversePlace(lat, lng) {
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}`, { headers: { Accept: 'application/json' } });
    const j = await r.json();
    return j.display_name || `${lat.toFixed(6)}, ${lng.toFixed(6)}`;
  } catch (e) { return `${lat.toFixed(6)}, ${lng.toFixed(6)}`; }
}
async function doCheckin(type) {
  const tech = $('chk-tecnico').value;
  if (!tech) { showErr('Elige el técnico que checa.'); return; }
  const st = $('chk-status'); st.classList.remove('hidden'); st.textContent = 'Obteniendo GPS…';
  let gps;
  try { gps = await getGPS(); } catch (e) { st.textContent = e.message; return; }
  const place = await reversePlace(gps.lat, gps.lng);
  const now = new Date();
  const row = {
    user_id: currentUser ? currentUser.id : null,
    type, latitude: gps.lat, longitude: gps.lng, accuracy_m: gps.accuracy,
    recorded_at: now.toISOString(), device_info: navigator.userAgent.slice(0, 200),
    note: `${tech} · ${place}`,
  };
  // RLS requires user_id = auth.uid(). The dropdown names the person
  // checking in; the row is owned by the logged-in account. In the
  // 10-user rollout each technician logs in with their own account,
  // so user_id matches the person in the dropdown.
  await saveQueued('checkins', row);
  const rutaMsg = type === 'entrada' ? startRoute(tech) : await stopRoute();
  st.textContent = `${type === 'entrada' ? 'Entrada' : 'Salida'} registrada: ${tech} · ${now.toLocaleString('es-MX', { timeZone: 'America/Mexico_City' })} · ${place} (±${Math.round(gps.accuracy)} m)` + rutaMsg;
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
function routeAddPoint(p) {
  const rows = routePending();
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
  for (const p of pts) {
    rows.push({
      user_id: currentUser ? currentUser.id : null,
      tecnico: p.tecnico || '',
      session_id: p.session_id || '',
      latitude: p.lat, longitude: p.lng,
      accuracy_m: (p.accuracy == null ? null : p.accuracy),
      speed_mps: (p.speed == null ? null : p.speed),
      recorded_at: new Date(p.timestamp).toISOString(),
    });
  }
  routeSavePending(rows);
  return pts.length;
}
/* Sube los puntos pendientes a route_points en lotes. Si falla
 * (sin internet, sin sesión o tabla aún no creada) quedan en el
 * teléfono y se reintenta al abrir/volver a la app. */
let routeSyncing = false;
async function syncRoutePoints() {
  routeDrainNative();
  if (routeSyncing || testMode || !currentUser || !navigator.onLine) return 0;
  let rows = routePending().filter((r) => r.user_id || currentUser);
  if (!rows.length) return 0;
  routeSyncing = true;
  let subidos = 0;
  try {
    rows = rows.map((r) => ({ ...r, user_id: r.user_id || currentUser.id }));
    for (let i = 0; i < rows.length; i += 500) {
      const lote = rows.slice(i, i + 500);
      const { error } = await sb.from('route_points').insert(lote);
      if (error) throw error;
      subidos += lote.length;
      routeSavePending(routePending().slice(lote.length));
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


/* Registros del checador: solo administradores (Kevin/Federico).
   La base de datos también lo impone por RLS; aquí se ocultan las
   tarjetas y ni siquiera se consultan los registros. */
function esAdminChecador() {
  if (currentProfile && currentProfile.role === 'admin') return true;
  const pre = (typeof usuarioPrecargadoDe === 'function' && currentUser) ? usuarioPrecargadoDe(currentUser) : null;
  return !!(pre && pre.rol === 'admin');
}
function aplicarVisibilidadChecador() {
  const admin = esAdminChecador();
  for (const id of ['chk-card-recorrido', 'chk-card-hoy', 'chk-card-historial', 'nav-reportes-fisicos']) {
    const el = $(id); if (el) el.classList.toggle('hidden', !admin);
  }
  return admin;
}

async function loadRouteToday() {
  if (!aplicarVisibilidadChecador()) return;
  const el = $('chk-recorrido');
  if (!el) return;
  routeDrainNative();
  const today = todayMX();
  const isToday = (r) => new Date(r.recorded_at).toLocaleDateString('en-CA', { timeZone: 'America/Mexico_City' }) === today;
  let rows = [];
  let tablaFalta = false;
  if (!testMode && currentUser) {
    try {
      const [y, m, d] = today.split('-').map(Number);
      const desde = new Date(Date.UTC(y, m - 1, d, 6, 0, 0)).toISOString(); // 00:00 America/Mexico_City (UTC-6)
      const { data, error } = await sb.from('route_points')
        .select('tecnico,session_id,latitude,longitude,accuracy_m,speed_mps,recorded_at')
        .gte('recorded_at', desde).order('recorded_at', { ascending: true }).limit(10000);
      if (error) throw error;
      rows = data || [];
    } catch (e) {
      tablaFalta = true;
      console.warn('Recorrido: route_points no disponible:', e.message || e);
    }
  }
  // Sumar pendientes locales de hoy (aún sin subir) sin duplicar.
  const vistos = new Set(rows.map((r) => `${r.session_id}|${r.recorded_at}|${r.latitude}|${r.longitude}`));
  for (const p of routePending().filter(isToday)) {
    const k = `${p.session_id}|${p.recorded_at}|${p.latitude}|${p.longitude}`;
    if (!vistos.has(k)) { rows.push({ ...p, _pending: true }); vistos.add(k); }
  }
  rows.sort((a, b) => Date.parse(a.recorded_at) - Date.parse(b.recorded_at));
  if (!rows.length) {
    el.innerHTML = tablaFalta
      ? 'El recorrido se está guardando en el teléfono; falta activar la tabla de recorridos en Supabase para verlo aquí.'
      : 'Sin recorrido registrado hoy. Al checar entrada empieza a registrarse.';
    return;
  }
  const porTecnico = new Map();
  for (const r of rows) {
    const t = r.tecnico || 'Sin nombre';
    if (!porTecnico.has(t)) porTecnico.set(t, []);
    porTecnico.get(t).push(r);
  }
  const hora = (iso) => new Date(iso).toLocaleTimeString('es-MX', { timeZone: 'America/Mexico_City', hour: '2-digit', minute: '2-digit' });
  el.innerHTML = [...porTecnico.entries()].map(([tech, pts]) => {
    let distM = 0;
    for (let i = 1; i < pts.length; i++) distM += haversineM(pts[i - 1], pts[i]);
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
    const ultimo = pts[pts.length - 1];
    const osm = `https://www.openstreetmap.org/?mlat=${ultimo.latitude}&mlon=${ultimo.longitude}#map=16/${ultimo.latitude}/${ultimo.longitude}`;
    return `<div class="list-item"><strong>${esc(tech)}</strong> · ${pts.length} punto(s) · ${(distM / 1000).toFixed(2)} km · ${hora(pts[0].recorded_at)} → ${hora(ultimo.recorded_at)}${pts.some((p) => p._pending) ? ' · <span class="badge warn">con puntos pendientes de subir</span>' : ''}
      <svg viewBox="0 0 ${W} ${H}" style="width:100%;max-width:${W}px;display:block;margin:6px 0;background:#eef3f8;border-radius:8px" role="img" aria-label="Trazo del recorrido de ${esc(tech)}">
        ${pts.length > 1 ? `<polyline points="${xy.map((c) => c.join(',')).join(' ')}" fill="none" stroke="#003E7E" stroke-width="2.5" stroke-linejoin="round"/>` : ''}
        <circle cx="${xy[0][0]}" cy="${xy[0][1]}" r="4" fill="#1a7f37"/>
        <circle cx="${xy[xy.length - 1][0]}" cy="${xy[xy.length - 1][1]}" r="4" fill="#c0392b"/>
      </svg>
      <div class="muted small">Último punto ${hora(ultimo.recorded_at)} · <a href="${osm}" target="_blank" rel="noopener">Ver en OpenStreetMap</a></div></div>`;
  }).join('') + (tablaFalta ? '<p class="muted small">Mostrando solo puntos guardados en este teléfono; falta activar la tabla de recorridos en Supabase.</p>' : '');
}

async function fetchAllCheckins() {
  // Paginate (range) so Historial is the whole zafra, not a 200-row cap.
  const all = [];
  const PAGE = 1000;
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await sb.from('checkins').select('id,user_id,type,latitude,longitude,accuracy_m,recorded_at,note').order('recorded_at', { ascending: false }).range(from, from + PAGE - 1);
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
  if (!aplicarVisibilidadChecador()) { el.textContent = 'Solo administradores.'; return; }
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
  const rows = rfCache.filter((r) => !q || `${r.ingenio} ${r.tecnico} ${r.fecha}`.toLowerCase().includes(q));
  if (!rows.length) { el.textContent = 'Aún no hay reportes físicos guardados.'; return; }
  el.innerHTML = `<p class="muted">Total: <strong>${rows.length}</strong> reporte(s) físico(s)</p>` + rows.map((r, i) => `
    <div class="list-item">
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
        span.innerHTML = `<a href="${data.signedUrl}" target="_blank" rel="noopener"><img class="photo-preview" style="max-height:180px" alt="Reporte físico ${suf === 'p1' ? 'página 1' : 'página 2'}" src="${data.signedUrl}"></a><div>${suf === 'p1' ? 'Página 1' : 'Página 2'}</div>`;
      } catch (e) { span.textContent = (suf === 'p1' ? 'Página 1' : 'Página 2') + ' no disponible'; }
    }
  }
}
document.addEventListener('input', (e) => { if (e.target && e.target.id === 'rf-buscar') rfPintar(); });

async function loadChecador() {
  if (!aplicarVisibilidadChecador()) return;
  try {
    // In test mode there is no Supabase read at all — the outbox is the whole history.
    const rows = testMode ? [] : await fetchAllCheckins();
    // Merge pending (not yet synced) check-ins so the daily list is honest offline.
    const pending = (await outboxAll()).filter((i) => i.table === 'checkins').map((i) => ({ ...i.payload, _pending: true }));
    const all = [...pending, ...rows];
    const today = todayMX();
    const isToday = (r) => new Date(r.recorded_at).toLocaleDateString('en-CA', { timeZone: 'America/Mexico_City' }) === today;
    const renderDay = (list) => list.length ? list.map((r) => {
      const tech = (r.note || '').split(' · ')[0] || r.user_id;
      return `<div class="list-item"><strong>${esc(tech)}</strong> · ${r.type === 'entrada' ? 'Entrada' : 'Salida'} · ${new Date(r.recorded_at).toLocaleTimeString('es-MX', { timeZone: 'America/Mexico_City' })}<div class="muted small">${esc((r.note || '').split(' · ').slice(1).join(' · ') || `${r.latitude}, ${r.longitude}`)} · ±${r.accuracy_m ? Math.round(r.accuracy_m) : '—'} m${r._pending ? ' · <span class="badge warn">pendiente de subir</span>' : ''}</div></div>`;
    }).join('') : 'Nadie ha checado hoy aún.';
    $('chk-hoy').innerHTML = renderDay(all.filter(isToday));
    $('chk-historial').innerHTML = `<p class="muted">Total de chequeos en la zafra: <strong>${all.length}</strong></p>` + renderDay(all.slice(0, 200));
    await loadRouteToday();
  } catch (e) {
    loadRouteToday();
    $('chk-hoy').textContent = 'No se pudo cargar: ' + (e.message || e);
    $('chk-historial').textContent = 'Historial no disponible hasta aplicar el esquema en Supabase.';
  }
}

/* ---------- Export CSV (Excel lo abre como tabla) ---------- */
function csvEscape(v) { const s = String(v ?? ''); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }
function downloadCSV(name, rows) {
  if (!rows.length) { showErr('No hay datos para exportar.'); return; }
  const head = Object.keys(rows[0]);
  const csv = [head.join(','), ...rows.map((r) => head.map((h) => csvEscape(r[h])).join(','))].join('\n');
  const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  URL.revokeObjectURL(a.href);
}
$('export-btn').addEventListener('click', async () => {
  if (testMode) {
    // Local only: export the captures saved on this phone.
    const caps = (await localRows('captures')).map((i) => i.payload);
    downloadCSV(`laapsa-registros-prueba-${todayMX()}.csv`, caps);
    return;
  }
  try {
    const { data: caps } = await sb.from('captures').select('*').limit(1000);
    downloadCSV(`laapsa-registros-${todayMX()}.csv`, caps || []);
  } catch (e) { showErr('Exportar falló: ' + (e.message || e) + '. Revisa la conexión y que el esquema esté aplicado.'); }
});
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
    // Sesión persistente: entra directo, salvo desbloqueo biométrico activo.
    let bio = null; try { bio = JSON.parse(localStorage.getItem('laapsa_biometrico_v1') || 'null'); } catch (e) {}
    let bioOk = false; try { bioOk = sessionStorage.getItem('laapsa_bio_ok') === '1'; } catch (e) {}
    if (bio && !bioOk) { showLogin(); }
    else { currentUser = data.session.user; await loadProfile(); showApp(); }
  }
  else showLogin();
})();
