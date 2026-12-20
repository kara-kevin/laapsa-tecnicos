/* LAAPSA — Ayuda Kara (v41, Kevin 20/12/2026): solución de problemas.
 * El técnico describe el problema (foto opcional); Kara responde desde
 * su vigilante y, si es grave o incierto, escala a Kevin con la frase
 * «Déjame decirle a Kevin, a ver qué se inventa.» (de noche, 22:00–06:59,
 * «Déjame contactar a Kevin, a ver si ya se despertó.»). Admins ven todo y
 * responden como Kevin. Tabla help_requests, bucket help-photos. */
'use strict';

let ayudaFotoBlob = null;
const AYUDA_ESTADOS = {
  pendiente: ['Pendiente', 'warn'],
  respondida: ['Respondida', 'ok'],
  escalada: ['Escalada a Kevin', 'bad'],
};

function ayudaFraseEscalada() {
  const hora = Number(new Intl.DateTimeFormat('es-MX', {
    timeZone: 'America/Mexico_City', hour: 'numeric', hourCycle: 'h23',
  }).format(new Date()));
  return (hora >= 22 || hora < 7)
    ? 'Déjame contactar a Kevin, a ver si ya se despertó.'
    : 'Déjame decirle a Kevin, a ver qué se inventa.';
}

function ayudaEsAdmin() {
  return typeof esNivel3 === 'function' && esNivel3();
}

async function loadAyuda() {
  const list = $('ayuda-list'); if (!list) return;
  // Ingenio preseleccionado: el asignado del técnico.
  const sel = $('ayuda-ingenio');
  if (sel && !sel.value && typeof ingeniosAsignadosKeys === 'function') {
    const propios = ingeniosAsignadosKeys();
    if (propios.length) sel.value = propios[0];
  }
  if (testMode) { list.textContent = 'Modo prueba: Ayuda Kara necesita sesión real.'; return; }
  list.textContent = 'Cargando…';
  try {
    const { data, error } = await sb.from('help_requests')
      .select('id,user_id,nombre,ingenio,mensaje,foto_path,estado,respuesta,respondida_por,created_at,answered_at')
      .order('created_at', { ascending: false }).limit(100);
    if (error) throw error;
    ayudaRender(list, data || []);
  } catch (e) {
    list.textContent = 'No se pudo cargar (¿ya se aplicó el SQL de Ayuda Kara?): ' + (e.message || e);
  }
}

function ayudaFecha(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return isNaN(d) ? '—' : d.toLocaleString('es-MX', { timeZone: 'America/Mexico_City', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

function ayudaRender(list, rows) {
  const admin = ayudaEsAdmin();
  list.innerHTML = rows.length ? rows.map((r) => {
    const [etiqueta, clase] = AYUDA_ESTADOS[r.estado] || [r.estado, 'warn'];
    return `
    <div class="list-item">
      <strong>${esc(r.nombre || 'Técnico')}</strong> · ${esc(r.ingenio || '—')}
      <span class="badge ${clase}">${etiqueta}</span>
      <div class="muted small">${ayudaFecha(r.created_at)}</div>
      <div>${esc(r.mensaje)}</div>
      ${r.foto_path ? `<div><img class="photo-preview" alt="Foto del problema" data-ayuda-foto="${esc(r.foto_path)}"></div>` : ''}
      ${r.respuesta ? `<div class="notice" style="margin-top:8px"><strong>${esc(r.respondida_por || 'Kara')}:</strong> ${esc(r.respuesta)}
        <div class="muted small">${ayudaFecha(r.answered_at)}</div></div>` : ''}
      ${admin ? `<div style="margin-top:8px">
        <textarea placeholder="Responder como Kevin…" data-ayuda-respuesta="${esc(r.id)}"></textarea>
        <button class="btn btn-primary" type="button" data-ayuda-responder="${esc(r.id)}">Responder como Kevin</button>
        <button class="btn btn-ghost" type="button" data-ayuda-escalar="${esc(r.id)}">Marcar escalada</button>
      </div>` : ''}
    </div>`;
  }).join('') : 'Sin preguntas todavía. Describe tu problema arriba y Kara te ayuda.';
  list.querySelectorAll('[data-ayuda-foto]').forEach(async (img) => {
    const { data } = await sb.storage.from('help-photos').createSignedUrl(img.dataset.ayudaFoto, 3600);
    if (data && data.signedUrl) img.src = data.signedUrl;
  });
  list.querySelectorAll('[data-ayuda-responder]').forEach((b) => b.addEventListener('click', async () => {
    const ta = list.querySelector(`[data-ayuda-respuesta="${CSS.escape(b.dataset.ayudaResponder)}"]`);
    const respuesta = ta ? ta.value.trim() : '';
    if (!respuesta) { showErr('Escribe la respuesta primero.'); return; }
    const { error } = await sb.from('help_requests')
      .update({ respuesta, estado: 'respondida', respondida_por: 'Kevin', answered_at: new Date().toISOString() })
      .eq('id', b.dataset.ayudaResponder);
    if (error) { showErr('No se pudo responder: ' + error.message); return; }
    loadAyuda();
  }));
  list.querySelectorAll('[data-ayuda-escalar]').forEach((b) => b.addEventListener('click', async () => {
    const { error } = await sb.from('help_requests')
      .update({ estado: 'escalada', respuesta: ayudaFraseEscalada(), respondida_por: 'Kara', answered_at: new Date().toISOString() })
      .eq('id', b.dataset.ayudaEscalar);
    if (error) { showErr('No se pudo escalar: ' + error.message); return; }
    loadAyuda();
  }));
}

document.addEventListener('DOMContentLoaded', () => {
  const foto = $('ayuda-foto');
  if (foto) foto.addEventListener('change', async () => {
    const file = foto.files && foto.files[0];
    ayudaFotoBlob = file ? await compressImage(file) : null;
    const prev = $('ayuda-foto-preview');
    if (prev && ayudaFotoBlob) { prev.src = URL.createObjectURL(ayudaFotoBlob); prev.classList.remove('hidden'); }
  });
  const form = $('ayuda-form');
  if (form) form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (testMode) { showErr('Modo prueba: inicia sesión real para usar Ayuda Kara.'); return; }
    const mensaje = $('ayuda-mensaje').value.trim();
    if (!mensaje) return;
    const btn = $('ayuda-enviar'); btn.disabled = true;
    try {
      let fotoPath = null;
      if (ayudaFotoBlob) {
        fotoPath = `${currentUser.id}/${Date.now()}.jpg`;
        const { error: upErr } = await sb.storage.from('help-photos')
          .upload(fotoPath, ayudaFotoBlob, { contentType: 'image/jpeg' });
        if (upErr) throw upErr;
      }
      const { error } = await sb.from('help_requests').insert({
        user_id: currentUser.id,
        nombre: currentProfile ? currentProfile.full_name : null,
        ingenio: $('ayuda-ingenio').value || null,
        mensaje, foto_path: fotoPath, estado: 'pendiente',
      });
      if (error) throw error;
      ayudaFotoBlob = null; form.reset();
      $('ayuda-foto-preview').classList.add('hidden');
      await loadAyuda();
    } catch (err) {
      showErr('No se pudo enviar: ' + (err.message || err));
    } finally { btn.disabled = false; }
  });
});
