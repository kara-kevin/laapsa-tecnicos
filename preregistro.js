/* LAAPSA — Preregistro (foto del reporte a mano) + Registro del día.
 * La foto se guarda en la misma cola offline de Fotos de reportes
 * (IndexedDB report_photos, bucket report-photos). OCR con Tesseract.js
 * vía CDN solo si hay red y bajo demanda: la letra a mano puede no
 * leerse, por eso todo prellenado se marca "de la foto, verifica" y
 * se puede corregir. Casillas faltantes/inválidas en rojo en tiempo
 * real; Guardar deshabilitado hasta completar. */
'use strict';

const RD_ULTIMO_KEY = 'laapsa_registro_dia_ultimo_v1';
const RD_HIST_KEY = 'laapsa_registro_dia_v1';
let preBlob = null;
let rdFotoItem = null;

function preMsg(txt, clase) {
  const el = $('pre-msg'); if (!el) return;
  el.textContent = txt;
  el.className = 'notice ' + (clase || 'info');
  el.classList.remove('hidden');
}
function rdUltimo() {
  try { return JSON.parse(localStorage.getItem(RD_ULTIMO_KEY) || 'null'); } catch (e) { return null; }
}
function rdMarcar(el, origen) {
  if (!el) return;
  el.classList.remove('de-foto', 'de-ultima');
  const wrap = el.closest('.temp-cell') || el.parentElement;
  if (wrap) wrap.classList.remove('de-foto-wrap', 'de-ultima-wrap');
  if (!origen) { delete el.dataset.origen; return; }
  el.dataset.origen = origen;
  el.classList.add(origen === 'foto' ? 'de-foto' : 'de-ultima');
  if (wrap) wrap.classList.add(origen === 'foto' ? 'de-foto-wrap' : 'de-ultima-wrap');
  el.title = origen === 'foto' ? 'De la foto, verifica' : 'De tu última lectura, verifica';
}
function rdPoner(id, valor, origen) {
  const el = $(id);
  if (!el || valor === null || valor === undefined || valor === '') return false;
  el.value = valor;
  rdMarcar(el, origen);
  return true;
}

/* ---------- Validación en rojo en tiempo real ---------- */
function rdCampos() {
  const form = $('registrar-form');
  if (!form) return [];
  return [...form.querySelectorAll('[required]')];
}
function rdValido(el) {
  const v = String(el.value ?? '').trim();
  if (!v) return false;
  if (el.type === 'number') {
    const n = Number(v);
    if (isNaN(n) || n < 0) return false;
    if (el.dataset && el.dataset.molino && n > 150) return false; // temperatura imposible
    if (el.id.startsWith('rd-inv-') && !Number.isInteger(n)) return false;
  }
  return true;
}
function rdValidar() {
  const campos = rdCampos();
  let faltan = 0;
  campos.forEach((el) => {
    const ok = rdValido(el);
    el.classList.toggle('campo-falta', !ok);
    const wrap = el.closest('.temp-cell');
    if (wrap) wrap.classList.toggle('campo-falta-wrap', !ok);
    if (!ok) faltan++;
  });
  const btn = $('rd-guardar');
  const msg = $('rd-msg');
  if (btn) btn.disabled = faltan > 0;
  if (msg) {
    if (faltan > 0) {
      msg.className = 'notice error';
      msg.textContent = `Faltan ${faltan} dato(s) en rojo. Llénalos todos para poder guardar el registro del día.`;
    } else {
      msg.className = 'notice info';
      msg.textContent = 'Registro completo ✅ Ya puedes guardar. Revisa los datos en amarillo (de la foto) antes de guardar.';
    }
  }
  return faltan;
}

/* ---------- Prellenado: identidad, última lectura, consumo guiado ---------- */
function rdPrefillBase() {
  const id = (typeof identidadGuardada === 'function') ? identidadGuardada() : null;
  if ($('pre-ingenio').value) {
    $('reg-ingenio').value = $('pre-ingenio').value;
    $('reg-ingenio').dispatchEvent(new Event('change'));
  }
  if ($('pre-fecha').value) $('reg-fecha').value = $('pre-fecha').value;
  const tecnico = $('pre-tecnico').value.trim() || (id && id.nombre) || '';
  if (tecnico) $('reg-tecnico').value = tecnico;
  // Último registro guardado del mismo ingenio (valores de referencia).
  const ult = rdUltimo();
  if (ult && ult.ingenio === $('reg-ingenio').value && ult.campos) {
    Object.entries(ult.campos).forEach(([cid, valor]) => {
      if (cid === 'reg-fecha') return;
      const el = $(cid);
      if (el && !el.value) rdPoner(cid, valor, 'ultima');
    });
    if (ult.temps) {
      document.querySelectorAll('#reg-temps input').forEach((inp) => {
        const k = `${inp.dataset.molino}|${inp.dataset.pos}|${inp.dataset.side}`;
        if (!inp.value && ult.temps[k] !== undefined) { inp.value = ult.temps[k]; rdMarcar(inp, 'ultima'); }
      });
    }
  }
  // Medidas y consumo desde Consumo guiado (última lectura por sistema).
  try {
    if (typeof cgHistorial === 'function') {
      const hist = cgHistorial().filter((r) => r.ingenio === $('reg-ingenio').value);
      const mapa = { 'chumaceras-trasvase': 'rd-med-trasvase', coronas: 'rd-med-coronas', 'farval-1': 'rd-med-farval1', 'farval-2': 'rd-med-farval2' };
      let consumo = 0; let hayConsumo = false;
      Object.entries(mapa).forEach(([sistema, campo]) => {
        const r = hist.find((x) => x.sistema === sistema);
        if (!r) return;
        if (!$(campo).value) rdPoner(campo, r.medida, 'ultima');
        if (r.unidad) $('rd-unidad').value = r.unidad;
        if (r.kgDia !== null && r.kgDia !== undefined) { consumo += Number(r.kgDia) || 0; hayConsumo = true; }
      });
      if (hayConsumo && !$('rd-consumo-calc').value) {
        rdPoner('rd-consumo-calc', Math.round(consumo * 10) / 10, 'ultima');
        if (!$('reg-consumo-dia').value) rdPoner('reg-consumo-dia', Math.round(consumo * 10) / 10, 'ultima');
      }
    }
  } catch (e) { /* sin historial guiado: se llena a mano */ }
  rdValidar();
}

/* ---------- OCR (Tesseract.js bajo demanda, solo con red) ---------- */
function rdCargarTesseract() {
  if (window.Tesseract) return Promise.resolve(window.Tesseract);
  return new Promise((resolve, reject) => {
    const sc = document.createElement('script');
    sc.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
    sc.onload = () => resolve(window.Tesseract);
    sc.onerror = () => reject(new Error('No se pudo cargar el lector de fotos (sin internet).'));
    document.head.appendChild(sc);
  });
}
async function rdOcr(blob) {
  if (!navigator.onLine) throw new Error('Sin internet: no se puede leer la foto automáticamente.');
  const T = await rdCargarTesseract();
  const { data } = await T.recognize(blob, 'spa');
  return (data && data.text) || '';
}
function rdNum(txt) {
  const n = parseFloat(String(txt).replace(',', '.'));
  return isNaN(n) ? null : n;
}
function rdBuscar(texto, patrones) {
  for (const re of patrones) {
    const m = texto.match(re);
    if (m) { const n = rdNum(m[1]); if (n !== null) return n; }
  }
  return null;
}
/* Extrae patrones evidentes; todo queda marcado "de la foto, verifica". */
function rdAplicarOcr(textoCrudo) {
  const t = ' ' + String(textoCrudo || '').toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, ' ') + ' ';
  let puestos = 0;
  const poner = (id, valor) => { if (valor !== null && rdPoner(id, valor, 'foto')) puestos++; };
  poner('rd-med-trasvase', rdBuscar(t, [/trasvase[^0-9]{0,25}(\d+[.,]?\d*)/]));
  poner('rd-med-coronas', rdBuscar(t, [/coronas?[^0-9]{0,25}(\d+[.,]?\d*)\s*(cm|kg|pulg)/, /coronas?\s+(\d+[.,]?\d*)/]));
  poner('rd-med-farval1', rdBuscar(t, [/farval\s*1[^0-9]{0,25}(\d+[.,]?\d*)/]));
  poner('rd-med-farval2', rdBuscar(t, [/farval\s*2[^0-9]{0,25}(\d+[.,]?\d*)/]));
  poner('rd-inv-46k', rdBuscar(t, [/(\d+)\s*tambos?\s*46\s*k/, /46\s*k[^0-9]{0,15}(\d+)\s*tambos?/]));
  poner('rd-inv-ntx', rdBuscar(t, [/(\d+)\s*tambos?\s*ntx/, /ntx[^0-9]{0,15}(\d+)\s*tambos?/]));
  poner('rd-inv-25000', rdBuscar(t, [/(\d+)\s*tambos?\s*25000/, /25000[^0-9]{0,15}(\d+)\s*tambos?/]));
  poner('reg-presion', rdBuscar(t, [/presion[^0-9]{0,20}(\d+[.,]?\d*)/]));
  poner('reg-consumo-dia', rdBuscar(t, [/consumo[^0-9]{0,30}(\d+[.,]?\d*)\s*kg/]));
  const fecha = t.match(/(\d{1,2})[\/\-](\d{1,2})[\/\-](20\d{2})/);
  if (fecha) {
    const f = `${fecha[3]}-${fecha[2].padStart(2, '0')}-${fecha[1].padStart(2, '0')}`;
    if (rdPoner('reg-fecha', f, 'foto')) puestos++;
  }
  // Temperaturas: secuencia de números plausibles (25–110) en orden de lectura.
  const candidatos = (t.match(/\d+[.,]?\d*/g) || [])
    .map(rdNum).filter((n) => n !== null && n >= 25 && n <= 110);
  // La foto sigue el orden del formato, no el recorrido de captura:
  // se asigna por molino 1→N, posición del formato y Libre antes que Cople.
  const ordenPos = POSITIONS.map((p) => p.db);
  const celdas = [...document.querySelectorAll('#reg-temps input')].sort((a, b) =>
    (Number(a.dataset.molino) - Number(b.dataset.molino)) ||
    (ordenPos.indexOf(a.dataset.pos) - ordenPos.indexOf(b.dataset.pos)) ||
    ((a.dataset.side === 'Libre' ? 0 : 1) - (b.dataset.side === 'Libre' ? 0 : 1)));
  if (candidatos.length >= 10 && celdas.length) {
    celdas.forEach((inp, i) => {
      if (i < candidatos.length) { inp.value = candidatos[i]; rdMarcar(inp, 'foto'); puestos++; }
    });
  }
  rdValidar();
  return puestos;
}

/* ---------- Guardar foto (cola de Fotos de reportes) y pasar ---------- */
async function preGuardarYPasar() {
  if (!$('pre-ingenio').value) { preMsg('Elige el ingenio.', 'error'); return; }
  if (!$('pre-tecnico').value.trim()) { preMsg('Escribe tu nombre de técnico.', 'error'); return; }
  if (!preBlob) { preMsg('Primero toma la foto del reporte o elige una de la galería.', 'error'); return; }
  const item = {
    id: uuid(), ingenio: $('pre-ingenio').value, fecha: $('pre-fecha').value || todayMX(),
    tipo: 'rutina-for021', tipoLabel: 'Rutina FOR-021 (preregistro)',
    tecnico: $('pre-tecnico').value.trim(),
    blob: preBlob, estado: 'pendiente', error: null, storagePath: null,
    createdAt: new Date().toISOString(),
  };
  await frGuardarLocal(item);
  rdFotoItem = item;
  const prev = $('rd-foto-preview');
  prev.src = URL.createObjectURL(item.blob);
  prev.classList.remove('hidden');
  frPintarLista().catch(() => {});
  frSubirPendientes(true).catch(() => {});
  rdPrefillBase();
  showView('registro-dia');
  // OCR sin bloquear: si falla, el técnico llena a mano.
  const msg = $('rd-msg');
  const faltanAntes = rdValidar();
  try {
    if (msg) { msg.className = 'notice info'; msg.textContent = 'Leyendo la foto para prellenar… La letra a mano puede no leerse; verifica cada dato en amarillo.'; }
    const texto = await rdOcr(item.blob);
    const puestos = rdAplicarOcr(texto);
    if (msg && rdValidar() > 0) {
      msg.textContent = puestos
        ? `Se leyeron ${puestos} dato(s) de la foto (en amarillo, verifícalos). Faltan ${rdValidar()} en rojo.`
        : `No se pudo leer la letra de la foto. Llena los datos en rojo a mano, viendo tu reporte.`;
    }
  } catch (e) {
    if (msg) {
      msg.className = 'notice warn';
      msg.textContent = 'La foto quedó guardada, pero no se pudo leer automáticamente (' + (e.message || e) + '). Llena los datos en rojo a mano.';
    }
    rdValidar();
  }
  void faltanAntes;
}

/* ---------- Snapshot local al guardar (última lectura + historial) ---------- */
function rdSnapshot() {
  const campos = {};
  $('registrar-form').querySelectorAll('input,select,textarea').forEach((el) => {
    if (el.id && el.type !== 'checkbox') campos[el.id] = el.value;
  });
  const temps = {};
  document.querySelectorAll('#reg-temps input').forEach((inp) => {
    if (inp.value !== '') temps[`${inp.dataset.molino}|${inp.dataset.pos}|${inp.dataset.side}`] = inp.value;
  });
  return {
    ingenio: $('reg-ingenio').value, fecha: $('reg-fecha').value,
    tecnico: $('reg-tecnico').value, fotoId: rdFotoItem ? rdFotoItem.id : null,
    campos, temps, guardadoAt: new Date().toISOString(),
  };
}

/* ---------- Arranque ---------- */
(function initPreregistro() {
  const ingItems = INGENIOS.map((i) => ({ value: ingenioKey(i), label: ingenioKey(i) }));
  fillSelect($('pre-ingenio'), ingItems, 'Elige el ingenio');
  $('pre-fecha').value = todayMX();
  const id = (typeof identidadGuardada === 'function') ? identidadGuardada() : null;
  if (id && id.nombre) $('pre-tecnico').value = id.nombre;

  const elegir = async (input) => {
    const file = input.files && input.files[0];
    if (!file) return;
    preBlob = await compressImage(file);
    const prev = $('pre-preview');
    prev.src = URL.createObjectURL(preBlob);
    prev.classList.remove('hidden');
    preMsg('Foto lista. Toca «Guardar foto y pasar al Registro del día».');
  };
  $('pre-btn-camara').addEventListener('click', () => $('pre-foto-camara').click());
  $('pre-btn-galeria').addEventListener('click', () => $('pre-foto-galeria').click());
  $('pre-foto-camara').addEventListener('change', (e) => elegir(e.target));
  $('pre-foto-galeria').addEventListener('change', (e) => elegir(e.target));
  $('pre-guardar').addEventListener('click', () =>
    preGuardarYPasar().catch((e) => preMsg('Error: ' + (e.message || e), 'error')));
  $('pre-sin-foto').addEventListener('click', () => { rdPrefillBase(); showView('registro-dia'); });

  // Validación en tiempo real + quitar marca de origen al corregir a mano.
  const form = $('registrar-form');
  form.addEventListener('input', (e) => {
    if (e.target.dataset && e.target.dataset.origen) rdMarcar(e.target, null);
    rdValidar();
  });
  form.addEventListener('change', rdValidar);
  // Si intenta guardar incompleto (botón deshabilitado): decir cuántos faltan.
  $('rd-guardar-wrap').addEventListener('click', () => {
    const faltan = rdValidar();
    if (faltan > 0) {
      const primera = form.querySelector('.campo-falta');
      if (primera) primera.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  });
  // Guardia final: nunca guardar incompleto.
  form.addEventListener('submit', (e) => {
    if (rdValidar() > 0) { e.preventDefault(); e.stopImmediatePropagation(); return; }
    try {
      const snap = rdSnapshot();
      localStorage.setItem(RD_ULTIMO_KEY, JSON.stringify(snap));
      const hist = JSON.parse(localStorage.getItem(RD_HIST_KEY) || '[]');
      hist.unshift(snap);
      localStorage.setItem(RD_HIST_KEY, JSON.stringify(hist.slice(0, 200)));
    } catch (err) { /* lleno: el guardado principal sigue */ }
  }, true);
  // Tras guardar (app.js resetea el formulario): revalidar y confirmar en simple.
  document.querySelectorAll('#nav button[data-view]').forEach((b) =>
    b.addEventListener('click', () => setTimeout(rdValidar, 50)));
  new MutationObserver(() => {
    const t = $('sync-msg').textContent || '';
    if (/guardado/i.test(t)) {
      const msg = $('rd-msg');
      msg.className = 'notice info';
      msg.textContent = 'Registro del día guardado ✅ ' + t;
      document.querySelectorAll('#registrar-form .campo-falta').forEach((el) => el.classList.remove('campo-falta'));
      const btn = $('rd-guardar'); if (btn) btn.disabled = true;
    }
  })
    .observe($('sync-msg'), { childList: true, characterData: true, subtree: true });

  rdValidar();
})();
