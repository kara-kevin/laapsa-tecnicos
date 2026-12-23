/* LAAPSA — niveles y permisos por ingenio (v30, Kevin 19/12/2026).
 * Nivel 3 = administradores (Kevin, Federico): ven todo.
 * Nivel 2 = técnicos: solo datos de su(s) ingenio(s) asignado(s) más
 *   los que un administrador les autorice (ingenio_grants). Si eligen
 *   otro ingenio sale la notificación para pedir autorización
 *   (access_requests) y el administrador aprueba/rechaza en Usuarios.
 * Nivel 1 = futuro usuario por ingenio (solo su ingenio, menos
 *   permisos): queda el campo profiles.nivel y la constante, sin UI.
 * Checador: cada quien ve SOLO lo suyo; nivel 3 ve lo de todos.
 * La seguridad real la impone RLS (supabase-niveles-permisos.sql);
 * aquí se filtra la vista y se guía al usuario. Si las tablas nuevas
 * aún no están aplicadas, la app sigue funcionando con lo asignado.
 */
'use strict';

const NIVELES = { INGENIO: 1, TECNICO: 2, ADMIN: 3 };
const SELECTORES_INGENIO = ['pre-ingenio', 'reg-ingenio', 'an-ingenio',
  'an-filtro-ingenio', 'cg-ingenio', 'tk-ingenio', 'hist-ingenio', 'rep-ingenio'];
const GRANTS_CACHE_KEY = 'laapsa_ingenio_grants_v1';
let grantsIngenioKeys = (() => {
  try { const r = JSON.parse(localStorage.getItem(GRANTS_CACHE_KEY) || '[]'); return Array.isArray(r) ? r : []; }
  catch (e) { return []; }
})(); // claves de ingenio autorizadas además del asignado
let solicitudesPendientesAdmin = 0;

function nivelActual() {
  if (testMode) return NIVELES.ADMIN; // modo prueba: solo datos locales
  if (currentProfile && currentProfile.nivel) return Number(currentProfile.nivel);
  const pre = currentUser ? usuarioPrecargadoDe(currentUser) : null;
  if (pre && pre.nivel) return Number(pre.nivel);
  if (currentProfile && (currentProfile.role === 'admin' || currentProfile.role === 'coordinator')) return NIVELES.ADMIN;
  if (pre && pre.rol === 'admin') return NIVELES.ADMIN;
  const id = (typeof identidadGuardada === 'function') ? identidadGuardada() : null;
  if (id && id.nivel) return Number(id.nivel);
  if (id && id.rol === 'admin') return NIVELES.ADMIN;
  return NIVELES.TECNICO;
}
function esNivel3() { return nivelActual() >= NIVELES.ADMIN; }
function correoActual() {
  const id = (typeof identidadGuardada === 'function') ? identidadGuardada() : null;
  return String((currentUser && currentUser.email) || (id && id.correo) || '').toLowerCase();
}
function ingeniosAsignadosKeys() {
  const asig = (typeof ASIGNACIONES !== 'undefined') ? ASIGNACIONES[correoActual()] : null;
  return asig ? [...asig.ingenios] : [];
}
function ingeniosVisiblesKeys() {
  if (esNivel3()) return INGENIOS.map(ingenioKey);
  return [...new Set([...ingeniosAsignadosKeys(), ...grantsIngenioKeys])];
}
function puedeVerIngenioKey(key) {
  if (!key) return true; // "Todos"/sin elegir: los loaders filtran a lo visible
  if (esNivel3()) return true;
  const buscado = normTexto(key);
  return ingeniosVisiblesKeys().some((k) => normTexto(k) === buscado);
}
function puedeVerIngenioId(id) {
  if (esNivel3()) return true;
  if (!id) return false;
  const nombre = ingenioNombrePorId(id);
  return nombre ? puedeVerIngenioKey(nombre) : false;
}
/* Filtra filas por ingenio: getKey(fila)->clave texto, getId(fila)->uuid. */
function filtrarPorIngenio(rows, getKey, getId) {
  if (esNivel3()) return rows || [];
  return (rows || []).filter((r) => {
    const k = getKey ? getKey(r) : '';
    if (k) return puedeVerIngenioKey(k);
    const id = getId ? getId(r) : null;
    return id ? puedeVerIngenioId(id) : false;
  });
}

/* ---------- Carga de permisos (grants + badge de solicitudes) ---------- */
async function cargarPermisos() {
  if (testMode || !currentUser) return;
  try {
    const { data, error } = await sb.from('ingenio_grants')
      .select('ingenio_id,ingenio_nombre').eq('user_id', currentUser.id).eq('activo', true);
    if (error) throw error;
    grantsIngenioKeys = (data || []).map((g) => g.ingenio_nombre || ingenioNombrePorId(g.ingenio_id)).filter(Boolean);
    try { localStorage.setItem(GRANTS_CACHE_KEY, JSON.stringify(grantsIngenioKeys)); } catch (e) { /* */ }
  } catch (e) { /* tabla aún no aplicada: queda la caché/asignado */ }
  if (esNivel3()) {
    try {
      const { count, error } = await sb.from('access_requests')
        .select('id', { count: 'exact', head: true }).eq('estado', 'pendiente');
      if (!error) solicitudesPendientesAdmin = count || 0;
    } catch (e) { /* sin tabla todavía */ }
  }
  pintarBadgeSolicitudes();
  aplicarPermisosUI();
}
function pintarBadgeSolicitudes() {
  const badge = $('nav-admin-badge');
  if (!badge) return;
  badge.textContent = solicitudesPendientesAdmin ? ` (${solicitudesPendientesAdmin})` : '';
  badge.classList.toggle('hidden', !solicitudesPendientesAdmin);
}

/* Selectores: si el valor actual no es visible, dejar el primer
 * ingenio visible (o vacío en filtros "Todos"). Checador: nivel 2
 * solo puede checar con su propio nombre. */
function aplicarPermisosUI() {
  const visibles = ingeniosVisiblesKeys();
  SELECTORES_INGENIO.forEach((selId) => {
    const sel = $(selId);
    if (!sel) return;
    if (sel.value && !puedeVerIngenioKey(sel.value)) {
      const opt = [...sel.options].find((o) => o.value && puedeVerIngenioKey(o.value));
      sel.value = opt ? opt.value : '';
    }
    sel.dataset.permisoPrev = sel.value;
  });
  const chk = $('chk-tecnico');
  if (chk && !testMode) {
    if (esNivel3()) { chk.disabled = false; }
    else {
      const id = (typeof identidadGuardada === 'function') ? identidadGuardada() : null;
      const nombre = (id && id.nombre) || (currentProfile && currentProfile.full_name) || '';
      const tokens = normTexto(nombre).split(' ').filter(Boolean);
      const opt = [...chk.options].find((o) => {
        const t = normTexto(o.value).split(' ');
        return tokens.length >= 2 && t.includes(tokens[0]) && t.some((x) => x.startsWith(tokens[1].slice(0, 4)));
      });
      if (opt) chk.value = opt.value;
      chk.disabled = true; // solo checa él mismo; nunca a nombre de otro
    }
  }
  if (typeof aplicarVisibilidadChecador === 'function') aplicarVisibilidadChecador();
}

/* ---------- Notificación: pedir autorización ---------- */
let ingenioPedido = '';
function mostrarModalAutorizacion(ingenio) {
  ingenioPedido = ingenio;
  const modal = $('permiso-modal');
  if (!modal) { showErr(`No tienes autorización para ver datos de ${ingenio}.`); return; }
  $('permiso-modal-texto').textContent =
    `No tienes autorización para ver datos de ${ingenio}. ¿Pedir autorización a un administrador?`;
  $('permiso-modal-msg').textContent = '';
  modal.classList.remove('hidden');
}
function cerrarModalAutorizacion() {
  const modal = $('permiso-modal');
  if (modal) modal.classList.add('hidden');
}
async function pedirAutorizacion() {
  const ingenio = ingenioPedido;
  const msg = $('permiso-modal-msg');
  if (!ingenio || testMode || !currentUser) { cerrarModalAutorizacion(); return; }
  try {
    const { data: previas } = await sb.from('access_requests').select('id')
      .eq('user_id', currentUser.id).eq('ingenio_nombre', ingenio).eq('estado', 'pendiente').limit(1);
    if (previas && previas.length) {
      msg.textContent = 'Ya pediste autorización para este ingenio; está pendiente de que un administrador la apruebe.';
      return;
    }
    const id = (typeof identidadGuardada === 'function') ? identidadGuardada() : null;
    const { error } = await sb.from('access_requests').insert({
      user_id: currentUser.id,
      tecnico: (id && id.nombre) || (currentProfile && currentProfile.full_name) || correoActual(),
      correo: correoActual(),
      ingenio_id: ingenioIdByKey(ingenio),
      ingenio_nombre: ingenio,
      estado: 'pendiente',
    });
    if (error) throw error;
    msg.textContent = 'Solicitud enviada. Cuando un administrador la apruebe podrás ver los datos de ' + ingenio + '.';
    setTimeout(cerrarModalAutorizacion, 1800);
  } catch (e) {
    msg.textContent = /access_requests|relation|schema cache/i.test(e.message || '')
      ? 'Todavía no está activado el sistema de autorizaciones en el servidor. Avísale a Kevin.'
      : 'No se pudo enviar la solicitud: ' + (e.message || e);
  }
}
/* Guard de selectores de ingenio (fase de captura: antes que los
 * demás listeners de change, para que ninguna vista cargue datos
 * de un ingenio no autorizado). */
document.addEventListener('change', (e) => {
  const sel = e.target;
  if (!sel || !SELECTORES_INGENIO.includes(sel.id)) return;
  if (sel.value && !puedeVerIngenioKey(sel.value)) {
    const pedido = sel.value;
    sel.value = sel.dataset.permisoPrev || '';
    e.stopPropagation();
    mostrarModalAutorizacion(pedido);
    return;
  }
  sel.dataset.permisoPrev = sel.value;
}, true);

/* ---------- Copia de contraseña para nivel 3 ----------
 * Supabase Auth guarda solo el hash: la contraseña actual NO se puede
 * leer. La app guarda una copia en user_passwords (RLS: solo nivel 3
 * la lee) cada vez que el usuario crea su contraseña o inicia sesión
 * correctamente, y cuando un administrador la cambia. */
const COPIA_PASS_KEY = 'laapsa_copia_password_v1';
async function guardarCopiaPassword(user, tecnico, correo, password) {
  if (!user || !user.id || !password || testMode) return false;
  try {
    const { error } = await sb.from('user_passwords').upsert({
      user_id: user.id, tecnico: tecnico || '', correo: correo || user.email || '',
      password, updated_at: new Date().toISOString(),
    }, { onConflict: 'user_id' });
    if (error) throw error;
    try { localStorage.setItem(COPIA_PASS_KEY, user.id); } catch (e) { /* */ }
    return true;
  } catch (e) { return false; /* no bloquear el ingreso */ }
}
/* Kevin 22/12/2026: en Usuarios no salían las contraseñas nivel 2.
 * Causa: los técnicos entraron antes de que existiera la copia y su
 * sesión persistente nunca vuelve a pedir contraseña, así que nunca
 * se guardó. Una sola vez por teléfono se les pide confirmarla (se
 * verifica contra Auth) y queda registrada para nivel 3. «Ahora no»
 * lo pospone un día; no bloquea el trabajo de campo. */
function pedirConfirmacionPasswordSiFalta() {
  if (testMode || !currentUser || !navigator.onLine) return;
  try {
    if (localStorage.getItem(COPIA_PASS_KEY) === currentUser.id) return;
    const pospuesto = Number(localStorage.getItem(COPIA_PASS_KEY + '_pospuesto') || 0);
    if (Date.now() - pospuesto < 86400000) return;
  } catch (e) { /* */ }
  if (document.getElementById('confirmar-pass-modal')) return;
  const modal = document.createElement('div');
  modal.id = 'confirmar-pass-modal';
  modal.setAttribute('style', 'position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:70;display:flex;align-items:center;justify-content:center;padding:18px');
  modal.innerHTML = `<div class="card" style="max-width:420px;width:100%">
    <h3>Confirma tu contraseña</h3>
    <p>Escribe una vez tu contraseña actual de la app. Queda registrada para que el administrador pueda ayudarte si un día la olvidas.</p>
    <input id="confirmar-pass-input" type="password" autocomplete="current-password" placeholder="Tu contraseña">
    <p id="confirmar-pass-msg" class="muted small"></p>
    <button class="btn btn-primary" type="button" id="confirmar-pass-ok">Confirmar</button>
    <button class="btn btn-ghost" type="button" id="confirmar-pass-luego">Ahora no</button>
  </div>`;
  document.body.appendChild(modal);
  const cerrar = () => modal.remove();
  modal.querySelector('#confirmar-pass-luego').addEventListener('click', () => {
    try { localStorage.setItem(COPIA_PASS_KEY + '_pospuesto', String(Date.now())); } catch (e) { /* */ }
    cerrar();
  });
  modal.querySelector('#confirmar-pass-ok').addEventListener('click', async () => {
    const pass = modal.querySelector('#confirmar-pass-input').value;
    const msg = modal.querySelector('#confirmar-pass-msg');
    if (!pass) { msg.textContent = 'Escribe tu contraseña.'; return; }
    msg.textContent = 'Verificando…';
    const correo = correoActual();
    const { data, error } = await sb.auth.signInWithPassword({ email: correo, password: pass });
    if (error || !data || !data.user) {
      msg.textContent = 'Esa no es tu contraseña actual. Revísala e inténtalo de nuevo.';
      return;
    }
    const id = (typeof identidadGuardada === 'function') ? identidadGuardada() : null;
    const ok = await guardarCopiaPassword(data.user, (id && id.nombre) || '', correo, pass);
    if (!ok) { msg.textContent = 'No se pudo registrar. Revisa tu conexión e inténtalo de nuevo.'; return; }
    cerrar();
  });
}

/* ---------- Pestaña Usuarios (solo nivel 3) ---------- */
async function pintarUsuariosNivel3() {
  const nav = $('nav-admin');
  const admin = esNivel3() && !testMode;
  if (nav) nav.classList.toggle('hidden', !admin);
  pintarBadgeSolicitudes();
  const lista = $('admin-usuarios');
  if (!lista || !admin) return;
  lista.innerHTML = 'Cargando usuarios…';
  let perfiles = [], copias = [], solicitudes = [], grants = [];
  try {
    const [p, c, s, g] = await Promise.all([
      sb.from('profiles').select('id,full_name,email,role,nivel'),
      sb.from('user_passwords').select('user_id,tecnico,correo,password,updated_at'),
      sb.from('access_requests').select('*').eq('estado', 'pendiente').order('created_at', { ascending: true }),
      sb.from('ingenio_grants').select('*').eq('activo', true).order('created_at', { ascending: true }),
    ]);
    perfiles = p.data || []; copias = c.data || [];
    solicitudes = s.data || []; grants = g.data || [];
    solicitudesPendientesAdmin = solicitudes.length;
    pintarBadgeSolicitudes();
  } catch (e) { /* tablas nuevas aún no aplicadas: se lista lo precargado */ }
  const perfilPorCorreo = new Map(perfiles.map((p) => [String(p.email || '').toLowerCase(), p]));
  const copiaPorCorreo = new Map(copias.map((c) => [String(c.correo || '').toLowerCase(), c]));
  const copiaPorId = new Map(copias.map((c) => [c.user_id, c]));

  const htmlSolicitudes = `<h3>Solicitudes de autorización${solicitudes.length ? ` (${solicitudes.length} pendiente(s))` : ''}</h3>` +
    (solicitudes.length ? solicitudes.map((s) => `
      <div class="list-item">
        <strong>${esc(s.tecnico || s.correo || '')}</strong> pide ver datos de <strong>${esc(s.ingenio_nombre)}</strong>
        <div class="muted small">Pedida el ${esc(String(s.created_at || '').slice(0, 10))}</div>
        <button class="btn btn-primary" type="button" data-aprobar="${esc(s.id)}">Aprobar</button>
        <button class="btn btn-ghost" type="button" data-rechazar="${esc(s.id)}">Rechazar</button>
      </div>`).join('') : '<p class="muted small">Sin solicitudes pendientes.</p>');
  const htmlGrants = `<h3>Autorizaciones activas</h3>` +
    (grants.length ? grants.map((g) => `
      <div class="list-item">
        <strong>${esc(g.tecnico || g.correo || '')}</strong> puede ver <strong>${esc(g.ingenio_nombre || ingenioNombrePorId(g.ingenio_id))}</strong>
        <button class="btn btn-ghost" type="button" data-revocar="${esc(g.id)}">Revocar</button>
      </div>`).join('') : '<p class="muted small">Ningún técnico tiene ingenios extra autorizados.</p>');
  const htmlUsuarios = `<h3>Usuarios nivel 2 (técnicos) y nivel 3 (administradores)</h3>` +
    USUARIOS_PRE.map((u) => {
      const perfil = perfilPorCorreo.get(u.correo.toLowerCase());
      const copia = (perfil && copiaPorId.get(perfil.id)) || copiaPorCorreo.get(u.correo.toLowerCase());
      const nivel = (perfil && perfil.nivel) || u.nivel || (u.rol === 'admin' ? 3 : 2);
      return `<div class="list-item">
        <strong>${esc(u.nombre)}</strong> <span class="badge ${nivel >= 3 ? 'ok' : ''}">Nivel ${nivel}${nivel >= 3 ? ' · Administrador' : ' · Técnico'}</span>
        <div class="muted small">${esc(u.correo)}</div>
        <div>Contraseña: ${copia && copia.password
          ? `<strong data-pass-oculta="${esc(copia.password)}">••••••••</strong> <button class="btn btn-ghost" type="button" data-ver-pass>Mostrar</button>`
          : '<span class="muted">sin registro todavía: se guarda cuando confirme su contraseña al abrir la app, inicie sesión o le cambies la contraseña</span>'}</div>
        <button class="btn btn-ghost" type="button" data-cambiar-pass="${esc(u.correo)}" data-nombre="${esc(u.nombre)}">Cambiar contraseña</button>
      </div>`;
    }).join('');
  lista.innerHTML = htmlSolicitudes + htmlGrants + htmlUsuarios;

  lista.querySelectorAll('[data-aprobar]').forEach((b) => b.addEventListener('click', () =>
    resolverSolicitud(b.dataset.aprobar, true).catch((e) => showErr(e.message || e))));
  lista.querySelectorAll('[data-rechazar]').forEach((b) => b.addEventListener('click', () =>
    resolverSolicitud(b.dataset.rechazar, false).catch((e) => showErr(e.message || e))));
  lista.querySelectorAll('[data-revocar]').forEach((b) => b.addEventListener('click', () =>
    revocarGrant(b.dataset.revocar).catch((e) => showErr(e.message || e))));
  lista.querySelectorAll('[data-ver-pass]').forEach((b) => b.addEventListener('click', () => {
    const el = b.parentElement.querySelector('[data-pass-oculta]');
    if (!el) return;
    const oculta = el.textContent.includes('•');
    el.textContent = oculta ? el.dataset.passOculta : '••••••••';
    b.textContent = oculta ? 'Ocultar' : 'Mostrar';
  }));
  lista.querySelectorAll('[data-cambiar-pass]').forEach((b) => b.addEventListener('click', () =>
    cambiarPasswordUsuario(b.dataset.cambiarPass, b.dataset.nombre).catch((e) => showErr(e.message || e))));
}
async function resolverSolicitud(id, aprobar) {
  const { data: sol, error } = await sb.from('access_requests').select('*').eq('id', id).maybeSingle();
  if (error || !sol) throw new Error('No se encontró la solicitud.');
  if (aprobar) {
    const { error: e1 } = await sb.from('ingenio_grants').upsert({
      user_id: sol.user_id, tecnico: sol.tecnico, correo: sol.correo,
      ingenio_id: sol.ingenio_id || ingenioIdByKey(sol.ingenio_nombre),
      ingenio_nombre: sol.ingenio_nombre, activo: true,
      otorgado_por: currentUser ? currentUser.id : null,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'user_id,ingenio_nombre' });
    if (e1) throw e1;
  }
  const { error: e2 } = await sb.from('access_requests').update({
    estado: aprobar ? 'aprobada' : 'rechazada',
    decidido_por: currentUser ? currentUser.id : null,
    decidido_at: new Date().toISOString(),
  }).eq('id', id);
  if (e2) throw e2;
  await cargarPermisos();
  await pintarUsuariosNivel3();
}
async function revocarGrant(id) {
  const { error } = await sb.from('ingenio_grants')
    .update({ activo: false, updated_at: new Date().toISOString() }).eq('id', id);
  if (error) throw error;
  await pintarUsuariosNivel3();
}
async function cambiarPasswordUsuario(correo, nombre) {
  const nueva = prompt(`Nueva contraseña para ${nombre} (mínimo 8 caracteres):`);
  if (nueva === null) return;
  if (nueva.length < 8) { showErr('La contraseña debe tener al menos 8 caracteres.'); return; }
  const { data, error } = await sb.functions.invoke('admin-set-password', {
    body: { correo, password: nueva },
  });
  if (error || !data || !data.ok) {
    throw new Error('No se pudo cambiar la contraseña. ' +
      ((data && data.error) || (error && error.message) || '') +
      ' (¿ya está desplegada la función admin-set-password?)');
  }
  if (data.user_id) {
    await guardarCopiaPassword({ id: data.user_id, email: correo }, nombre, correo, nueva);
  }
  alert(`Contraseña de ${nombre} cambiada. Dile la nueva: ${nueva}`);
  await pintarUsuariosNivel3();
}

document.addEventListener('DOMContentLoaded', () => {
  const pedir = $('permiso-modal-pedir');
  if (pedir) pedir.addEventListener('click', pedirAutorizacion);
  const cancelar = $('permiso-modal-cancelar');
  if (cancelar) cancelar.addEventListener('click', cerrarModalAutorizacion);
});
