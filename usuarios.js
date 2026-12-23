/* LAAPSA — usuarios precargados + contraseña en primer ingreso.
 * Cada usuario entra con su nombre (selector). Por debajo se usa un
 * correo interno estable en Supabase Auth; el técnico nunca lo escribe.
 * Primera vez: crea su contraseña (signUp). Después: signInWithPassword.
 * Auth guarda solo el hash; la app guarda copia en user_passwords
 * al crear/iniciar sesión para que nivel 3 la vea en Usuarios.
 * Biométricos: desbloqueo local de la sesión guardada en ESTE teléfono
 * (WebAuthn platform authenticator). No es seguridad de servidor.
 */
'use strict';

const USUARIOS_PRE = [
  { nombre: 'Federico Ferial', correo: 'federico.ferial@usuarios.laapsa.local', rol: 'admin', nivel: 3 },
  { nombre: 'Kevin Israel García Montané', correo: 'kevin.garcia@usuarios.laapsa.local', rol: 'admin', nivel: 3 },
  { nombre: 'Ramiro Martínez', correo: 'ramiro.martinez@usuarios.laapsa.local', rol: 'technician', nivel: 2 },
  { nombre: 'Raymundo Figueroa', correo: 'raymundo.figueroa@usuarios.laapsa.local', rol: 'technician', nivel: 2 },
  { nombre: 'Alberto Domínguez', correo: 'alberto.dominguez@usuarios.laapsa.local', rol: 'technician', nivel: 2 },
  { nombre: 'Eric Castillo', correo: 'eric.castillo@usuarios.laapsa.local', rol: 'technician', nivel: 2 },
  { nombre: 'Octavio Arcique', correo: 'octavio.arcique@usuarios.laapsa.local', rol: 'technician', nivel: 2 },
  { nombre: 'Enrique Espinoza', correo: 'enrique.espinoza@usuarios.laapsa.local', rol: 'technician', nivel: 2 },
  { nombre: 'Daniel del Angel', correo: 'daniel.delangel@usuarios.laapsa.local', rol: 'technician', nivel: 2 },
  { nombre: 'Jaime Vázquez', correo: 'jaime.vazquez@usuarios.laapsa.local', rol: 'technician', nivel: 2 },
];
const CLAIM_KEY = 'laapsa_usuarios_reclamados_v1';
const IDENT_KEY = 'laapsa_identidad_v1';
const BIO_KEY = 'laapsa_biometrico_v1';
let modoAuth = 'crear'; // 'crear' | 'entrar'

function reclamados() {
  try { return JSON.parse(localStorage.getItem(CLAIM_KEY) || '[]'); } catch (e) { return []; }
}
function marcarReclamado(correo) {
  try {
    const r = reclamados();
    if (!r.includes(correo)) r.push(correo);
    localStorage.setItem(CLAIM_KEY, JSON.stringify(r));
  } catch (e) { /* modo privado */ }
}
function usuarioElegido() {
  const sel = $('login-usuario');
  return USUARIOS_PRE.find((u) => u.correo === (sel && sel.value)) || USUARIOS_PRE[0];
}
function identidadGuardada() {
  try { return JSON.parse(localStorage.getItem(IDENT_KEY) || 'null'); } catch (e) { return null; }
}
function guardarIdentidad(u) {
  try { localStorage.setItem(IDENT_KEY, JSON.stringify({ nombre: u.nombre, correo: u.correo, rol: u.rol, nivel: u.nivel })); } catch (e) { /* */ }
}
function authMsg(txt, esError) {
  const el = $('login-error');
  el.textContent = txt;
  el.className = 'notice ' + (esError ? 'error' : 'info');
}
function pintarModoAuth() {
  const u = usuarioElegido();
  const crear = modoAuth === 'crear';
  $('login-titulo').textContent = crear ? 'Crea tu contraseña' : 'Ingresa tu contraseña';
  $('login-ayuda').textContent = crear
    ? `Hola, ${u.nombre}. Es tu primera vez: crea una contraseña de al menos 8 caracteres. Guárdala bien, la vas a usar cada vez que entres.`
    : `Hola, ${u.nombre}. Ingresa la contraseña que creaste la primera vez.`;
  $('login-confirm-wrap').classList.toggle('hidden', !crear);
  $('login-submit').textContent = crear ? 'Crear contraseña y entrar' : 'Entrar';
  $('login-toggle').textContent = crear
    ? 'Ya tengo contraseña (ya entré antes)'
    : 'Es mi primera vez, quiero crear mi contraseña';
  $('login-password').setAttribute('autocomplete', crear ? 'new-password' : 'current-password');
}
function alCambiarUsuario() {
  const u = usuarioElegido();
  modoAuth = reclamados().includes(u.correo) ? 'entrar' : 'crear';
  $('login-error').classList.add('hidden');
  pintarModoAuth();
}

async function trasIngresar(u, user, password) {
  marcarReclamado(u.correo);
  guardarIdentidad(u);
  currentUser = user;
  // Perfil en BD para TODOS: sin fila en profiles, las FK de
  // captures/temperature_readings/etc. bloquean cualquier subida.
  // (El upsert viejo no mandaba email NOT NULL y fallaba en silencio.)
  await asegurarPerfilPropio(true);
  // Copia de la contraseña para que nivel 3 la vea en Usuarios
  // (Auth solo guarda el hash; ver permisos.js / user_passwords).
  if (password && typeof guardarCopiaPassword === 'function') {
    await guardarCopiaPassword(user, u.nombre, u.correo, password);
  }
  await loadProfile();
  if (!currentProfile) currentProfile = { full_name: u.nombre, role: u.rol };
  showApp();
  ofrecerBiometrico(u);
}

async function enviarAuth(e) {
  e.preventDefault();
  const u = usuarioElegido();
  const pass = $('login-password').value;
  $('login-error').classList.add('hidden');
  if (modoAuth === 'crear') {
    if (pass.length < 8) { authMsg('La contraseña debe tener al menos 8 caracteres.', true); return; }
    if (pass !== $('login-confirm').value) { authMsg('Las contraseñas no coinciden. Escríbelas de nuevo.', true); return; }
    const { data, error } = await sb.auth.signUp({
      email: u.correo,
      password: pass,
      options: { data: { full_name: u.nombre, role: u.rol } },
    });
    if (error) {
      if (/already|registered|exists/i.test(error.message || '')) {
        modoAuth = 'entrar'; pintarModoAuth();
        authMsg('Este usuario ya tiene contraseña. Ingresa la que creaste la primera vez.', false);
        return;
      }
      authMsg('No se pudo crear la contraseña: ' + error.message, true);
      return;
    }
    // Supabase, con confirmación por correo activa, no devuelve sesión
    // (y si el correo ya existía, devuelve identities vacío).
    if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      modoAuth = 'entrar'; pintarModoAuth();
      authMsg('Este usuario ya tiene contraseña. Ingresa la que creaste la primera vez.', false);
      return;
    }
    if (!data.session) {
      marcarReclamado(u.correo);
      authMsg('Tu contraseña quedó creada, pero Supabase está pidiendo confirmación por correo y este correo es interno. Avísale a Kevin o a Kara para desactivar esa confirmación en el panel; después entra con tu contraseña.', false);
      modoAuth = 'entrar'; pintarModoAuth();
      return;
    }
    await trasIngresar(u, data.user, pass);
    return;
  }
  const { data, error } = await sb.auth.signInWithPassword({ email: u.correo, password: pass });
  if (error) {
    if (/confirm/i.test(error.message || '')) {
      authMsg('Supabase está pidiendo confirmación por correo. Avísale a Kevin o a Kara para desactivarla en el panel; tu contraseña ya quedó creada.', true);
      return;
    }
    authMsg('No se pudo entrar. Revisa tu contraseña. Si es tu primera vez, toca abajo «Es mi primera vez».', true);
    return;
  }
  await trasIngresar(u, data.user, pass);
}

/* ---------- Administradores ---------- */
function esAdminActual() {
  if (testMode) return false;
  if (typeof esNivel3 === 'function') return esNivel3();
  const id = identidadGuardada();
  if (id && id.rol === 'admin') return true;
  return !!(currentProfile && (currentProfile.role === 'admin' || currentProfile.role === 'coordinator'));
}
function pintarAdmin() {
  // Solo nivel 3: usuarios con contraseña visible/cambiable y
  // solicitudes de autorización (permisos.js).
  if (typeof pintarUsuariosNivel3 === 'function') { pintarUsuariosNivel3(); return; }
  const nav = $('nav-admin');
  if (nav) nav.classList.toggle('hidden', !esAdminActual());
}

/* ---------- Biométricos (desbloqueo local) ---------- */
function bioConfig() {
  try { return JSON.parse(localStorage.getItem(BIO_KEY) || 'null'); } catch (e) { return null; }
}
async function biometricoDisponible() {
  try {
    return !!(window.PublicKeyCredential &&
      await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable());
  } catch (e) { return false; }
}
function b64(buf) {
  return btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function deB64(s) {
  const p = s.replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(p + '='.repeat((4 - p.length % 4) % 4)), (c) => c.charCodeAt(0));
}
async function ofrecerBiometrico(u) {
  const caja = $('bio-oferta');
  if (!caja || bioConfig() || !(await biometricoDisponible())) return;
  caja.classList.remove('hidden');
  $('bio-activar').onclick = async () => {
    try {
      const cred = await navigator.credentials.create({
        publicKey: {
          challenge: crypto.getRandomValues(new Uint8Array(32)),
          rp: { name: 'LAAPSA Servicio Técnico' },
          user: { id: new TextEncoder().encode(u.correo), name: u.correo, displayName: u.nombre },
          pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
          authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required' },
          timeout: 60000,
        },
      });
      localStorage.setItem(BIO_KEY, JSON.stringify({ credId: b64(cred.rawId), correo: u.correo }));
      caja.innerHTML = '<strong>Huella/rostro activado</strong> en este teléfono para desbloquear la app.';
    } catch (e) {
      caja.innerHTML = 'No se pudo activar la huella/rostro en este teléfono. Sigues entrando con tu contraseña.';
    }
  };
  $('bio-ahora-no').onclick = () => caja.classList.add('hidden');
}
async function desbloquearBiometrico() {
  const cfg = bioConfig();
  if (!cfg) return false;
  try {
    await navigator.credentials.get({
      publicKey: {
        challenge: crypto.getRandomValues(new Uint8Array(32)),
        allowCredentials: [{ type: 'public-key', id: deB64(cfg.credId) }],
        userVerification: 'required',
        timeout: 60000,
      },
    });
    try { sessionStorage.setItem('laapsa_bio_ok', '1'); } catch (e) { /* */ }
    const { data } = await sb.auth.getSession();
    if (data && data.session) {
      currentUser = data.session.user;
      await asegurarPerfilPropio();
      await loadProfile();
      const id = identidadGuardada();
      if (!currentProfile && id) currentProfile = { full_name: id.nombre, role: id.rol };
      showApp();
      return true;
    }
    authMsg('Tu sesión ya venció. Ingresa tu contraseña.', false);
    return false;
  } catch (e) {
    authMsg('No se pudo desbloquear con huella/rostro. Ingresa tu contraseña.', true);
    return false;
  }
}

/* ---------- Arranque de la pantalla de ingreso ---------- */
(function initUsuarios() {
  const sel = $('login-usuario');
  if (!sel) return;
  sel.innerHTML = USUARIOS_PRE.map((u) =>
    `<option value="${esc(u.correo)}">${esc(u.nombre)}${u.rol === 'admin' ? ' (administrador)' : ''}</option>`).join('');
  const id = identidadGuardada();
  if (id) sel.value = id.correo;
  sel.addEventListener('change', alCambiarUsuario);
  $('login-toggle').addEventListener('click', () => {
    modoAuth = modoAuth === 'crear' ? 'entrar' : 'crear';
    $('login-error').classList.add('hidden');
    pintarModoAuth();
  });
  $('login-form').addEventListener('submit', enviarAuth);
  alCambiarUsuario();
  // Botón biométrico si ya se activó en este teléfono.
  const bioBtn = $('bio-entrar');
  if (bioBtn && bioConfig()) {
    bioBtn.classList.remove('hidden');
    bioBtn.addEventListener('click', desbloquearBiometrico);
  }
  pintarAdmin();
})();

/* ---------- Ingenio asignado y unidad por técnico ---------- */
const ASIGNACIONES = {
  'ramiro.martinez@usuarios.laapsa.local': { ingenios: ['Ameca', 'Tala · Tándem A'], unidad: null }, // puede cambiar a Tándem B en el selector
  'raymundo.figueroa@usuarios.laapsa.local': { ingenios: ['Tala · Tándem B'], unidad: null }, // Tala B: 5 molinos
  'alberto.dominguez@usuarios.laapsa.local': { ingenios: ['Adolfo López Mateos'], unidad: 'cm' },
  'eric.castillo@usuarios.laapsa.local': { ingenios: ['Tres Valles'], unidad: 'pulgadas' },
  'octavio.arcique@usuarios.laapsa.local': { ingenios: ['San Rafael de Pucte'], unidad: null },
  'enrique.espinoza@usuarios.laapsa.local': { ingenios: ['El Naranjo', 'El Mante'], unidad: null },
  'daniel.delangel@usuarios.laapsa.local': { ingenios: ['Pánuco'], unidad: null },
  'jaime.vazquez@usuarios.laapsa.local': { ingenios: ['Plan de San Luis'], unidad: null },
  // Kevin Israel García Montané y Federico Ferial: administradores, sin ingenio fijo.
};
function aplicarAsignacion() {
  if (testMode) return;
  const id = identidadGuardada();
  if (!id) return;
  const asig = ASIGNACIONES[id.correo];
  // Nombre del técnico visible y prellenado donde se captura.
  const preTec = $('pre-tecnico');
  if (preTec && !preTec.value) preTec.value = id.nombre;
  const regTec = $('reg-tecnico');
  if (regTec && !regTec.value) regTec.value = id.nombre;
  const chk = $('chk-tecnico');
  if (chk) {
    const opt = [...chk.options].find((o) =>
      o.value.toLowerCase().includes(id.nombre.split(' ')[0].toLowerCase()) &&
      o.value.toLowerCase().includes(id.nombre.split(' ')[1].toLowerCase().replace('á', 'a').slice(0, 4)));
    if (opt) chk.value = opt.value;
  }
  // Checador: ingenio asignado precargado (Kevin 22/12/2026), salvo
  // que hoy ya se haya elegido otro para la visita de hoy.
  const chkIng = $('chk-ingenio');
  if (chkIng && asig && !chkIng.value) {
    const opt = [...chkIng.options].find((o) => asig.ingenios.some((n) => o.value === n));
    if (opt) chkIng.value = opt.value;
  }
  if (!asig) return;
  // Ingenio asignado prellenado en los módulos (puede cambiarlo).
  ['reg-ingenio', 'pre-ingenio', 'cg-ingenio', 'fr-ingenio', 'tk-ingenio', 'an-ingenio', 'hist-ingenio', 'rep-ingenio'].forEach((selId) => {
    const sel = $(selId);
    if (!sel) return;
    const opt = [...sel.options].find((o) => asig.ingenios.some((n) => o.value.startsWith(n) || o.textContent.startsWith(n)));
    if (opt) { sel.value = opt.value; sel.dispatchEvent(new Event('change')); }
  });
  // Unidad de medición conocida (Eric pulgadas, Alberto cm): solo si
  // aún no definió su forma de medir en este teléfono.
  if (asig.unidad) {
    try {
      if (!localStorage.getItem('laapsa_medicion_pref_v1')) {
        localStorage.setItem('laapsa_medicion_pref_v1', JSON.stringify({
          modo: 'nivel', unidad: asig.unidad,
          descripcion: 'Unidad precargada por Kevin; confirmar en Consumo guiado.',
          fecha: new Date().toISOString(),
        }));
      }
    } catch (e) { /* */ }
  }
}
