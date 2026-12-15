/* LAAPSA — Preregistro (foto del reporte a mano) + Registro del día.
 * Flujo aprobado por Kevin (15/12/2026): "Kara revisa las fotos".
 * Al subir la foto se crea un registro en Supabase report_reviews
 * (estado 'pendiente_kara'); Kara lee la foto, prellena datos jsonb y
 * marca estado 'revisada'. El técnico toca "Buscar revisión de Kara"
 * en Registro del día, confirma/corrige (marcado "revisado por Kara,
 * confirma") y lo que falte sigue en rojo: no se guarda incompleto.
 * El OCR Tesseract queda solo como respaldo manual, no es el camino
 * principal ni bloquea. La foto vive en la cola offline de Fotos de
 * reportes (IndexedDB report_photos, bucket report-photos). */
'use strict';

const RD_ULTIMO_KEY = 'laapsa_registro_dia_ultimo_v1';
const RD_HIST_KEY = 'laapsa_registro_dia_v1';
const RR_COLA_KEY = 'laapsa_report_reviews_cola_v1';
let preBlobP1 = null;
let preBlobP2 = null;
let rdFotoItem = null;
let rdFotoItemP2 = null;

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
  el.classList.remove('de-foto', 'de-ultima', 'de-kara');
  const wrap = el.closest('.temp-cell') || el.parentElement;
  if (wrap) wrap.classList.remove('de-foto-wrap', 'de-ultima-wrap', 'de-kara-wrap');
  if (!origen) { delete el.dataset.origen; return; }
  el.dataset.origen = origen;
  el.classList.add(origen === 'foto' ? 'de-foto' : (origen === 'kara' ? 'de-kara' : 'de-ultima'));
  if (wrap) wrap.classList.add(origen === 'foto' ? 'de-foto-wrap' : (origen === 'kara' ? 'de-kara-wrap' : 'de-ultima-wrap'));
  el.title = origen === 'foto' ? 'De la foto, verifica'
    : (origen === 'kara' ? 'Revisado por Kara, confirma' : 'De tu última lectura, verifica');
}
function rdPoner(id, valor, origen) {
  const el = $(id);
  if (!el || valor === null || valor === undefined || valor === '') return false;
  el.value = valor;
  rdMarcar(el, origen);
  return true;
}


/* ---------- Checklist página 2 (SI/NO por molino/posición) ---------- */
const RD_CHECK_ITEMS = [
  { key: 'enfriamiento', label: 'Deficiencia de enfriamiento' },
  { key: 'dosificador', label: 'Dificultad pistón dosificador' },
  { key: 'jugo', label: 'Contaminación de jugo' },
  { key: 'fuga', label: 'Fuga lubricante en líneas' },
  { key: 'corona', label: 'Contaminación corona' },
  { key: 'mecanico', label: 'Problema mecánico' },
];
function rdMolinosActual() {
  // currentIngenio() respeta el selector de tándem: Tala B = 5 molinos.
  const ing = (typeof currentIngenio === 'function') ? currentIngenio()
    : INGENIOS.find((i) => ingenioKey(i) === $('reg-ingenio').value);
  return ing ? ing.molinos : 0;
}
function rdEstadoKara(txt, clase) {
  const el = $('rd-estado-kara'); if (!el) return;
  el.textContent = txt;
  el.className = 'notice ' + (clase || 'warn');
}
function rdMostrarFotos(itemP1, itemP2) {
  const wrap = $('rd-fotos-wrap'); if (!wrap) return;
  const poner = (id, item) => {
    const img = $(id); if (!img) return;
    if (item && item.blob) { img.src = URL.createObjectURL(item.blob); img.classList.remove('hidden'); }
  };
  poner('rd-foto-p1', itemP1);
  poner('rd-foto-p2', itemP2);
  if (itemP1 || itemP2) wrap.classList.remove('hidden');
}
/* Tándem de Tala en Preregistro: visible y obligatorio si el ingenio es
 * Tala; el selector de ingenio y el de tándem dicen lo mismo. */
function sincronizarTandemPre() {
  const sel = $('pre-ingenio'); const wrap = $('pre-tandem-wrap'); const tan = $('pre-tandem');
  if (!sel || !wrap || !tan) return null;
  const ing = INGENIOS.find((i) => ingenioKey(i) === sel.value);
  const esTala = !!(ing && ing.name === 'Tala');
  wrap.classList.toggle('hidden', !esTala);
  tan.required = esTala;
  if (esTala && ing.tandem) tan.value = ing.tandem;
  if (!esTala) tan.value = '';
  return ing;
}
function rdChecklistValores() {
  const valores = {};
  document.querySelectorAll('#rd-checklist-p2 select').forEach((sel) => {
    if (sel.value) valores[`${sel.dataset.molino}|${sel.dataset.pos}|${sel.dataset.item}`] = sel.value;
  });
  return valores;
}
function rdBuildChecklist(previos) {
  const wrap = $('rd-checklist-p2'); if (!wrap) return;
  const antes = previos || rdChecklistValores();
  const n = rdMolinosActual();
  wrap.innerHTML = '';
  if (!n) { wrap.innerHTML = '<p class="muted small">Elige el ingenio para ver el checklist de sus molinos.</p>'; return; }
  for (let m = 1; m <= n; m++) {
    const head = document.createElement('div');
    head.className = 'temp-tramo';
    head.textContent = `Molino ${m}`;
    wrap.appendChild(head);
    POSITIONS.forEach((pos) => {
      const div = document.createElement('div');
      div.className = 'temp-cell';
      const selects = RD_CHECK_ITEMS.map((item) => {
        const k = `${m}|${pos.db}|${item.key}`;
        const v = antes[k] || '';
        return `<label class="muted small">${item.label}
          <select data-molino="${m}" data-pos="${pos.db}" data-item="${item.key}" required
            aria-label="Molino ${m}, ${pos.label}, ${item.label}">
            <option value="">—</option>
            <option value="SI"${v === 'SI' ? ' selected' : ''}>SI</option>
            <option value="NO"${v === 'NO' ? ' selected' : ''}>NO</option>
          </select></label>`;
      }).join('');
      div.innerHTML = `<label>M${m} · ${pos.label}</label>` + selects;
      wrap.appendChild(div);
    });
  }
}
function rdChecklistAlgunSi(itemKey) {
  return [...document.querySelectorAll(`#rd-checklist-p2 select[data-item="${itemKey}"]`)]
    .some((sel) => sel.value === 'SI');
}
function rdChecklistResumen() {
  const si = [];
  document.querySelectorAll('#rd-checklist-p2 select').forEach((sel) => {
    if (sel.value === 'SI') {
      const item = RD_CHECK_ITEMS.find((i) => i.key === sel.dataset.item);
      si.push(`M${sel.dataset.molino} ${sel.dataset.pos}: ${item ? item.label : sel.dataset.item}`);
    }
  });
  return si.length ? `Checklist página 2 con SI: ${si.join('; ')}.` : 'Checklist página 2: todo NO.';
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
      msg.textContent = 'Registro completo ✅ Ya puedes guardar. Confirma los datos prellenados (verde = revisado por Kara) antes de guardar.';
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
    if ($('pre-tandem') && $('pre-tandem').value && $('reg-tandem').value !== $('pre-tandem').value) {
      $('reg-tandem').value = $('pre-tandem').value;
      $('reg-tandem').dispatchEvent(new Event('change'));
    }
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
    if (ult.checklist) {
      document.querySelectorAll('#rd-checklist-p2 select').forEach((sel) => {
        const k = `${sel.dataset.molino}|${sel.dataset.pos}|${sel.dataset.item}`;
        if (!sel.value && ult.checklist[k]) { sel.value = ult.checklist[k]; rdMarcar(sel, 'ultima'); }
      });
    }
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


/* ---------- Revisión de Kara (tabla report_reviews) ---------- */
function rrCola() {
  try { return JSON.parse(localStorage.getItem(RR_COLA_KEY) || '[]'); } catch (e) { return []; }
}
function rrGuardarCola(cola) {
  try { localStorage.setItem(RR_COLA_KEY, JSON.stringify(cola.slice(-100))); } catch (e) { /* lleno */ }
}
function rrHaySesion() {
  return !(typeof testMode !== 'undefined' && testMode) && typeof currentUser !== 'undefined' && !!currentUser;
}
/* Crea el registro de revisión para Kara. Si no hay sesión/red o la
 * tabla aún no existe, queda en cola local y se reintenta después. */
async function rrCrearRevision(itemP1, itemP2) {
  const ruta = (it) => it ? ((typeof frRuta === 'function') ? frRuta(it) : it.storagePath) : null;
  const registro = {
    id: itemP1.id, // uuid generado en cliente (mismo id foto p.1: idempotente)
    ingenio: itemP1.ingenio, fecha: itemP1.fecha, tecnico: itemP1.tecnico || '',
    tipo: itemP1.tipo,
    foto_path: ruta(itemP1), foto_path_p1: ruta(itemP1), foto_path_p2: ruta(itemP2),
    fotos: [ruta(itemP1), ruta(itemP2)].filter(Boolean),
    estado: 'pendiente_kara', datos: null, created_at: itemP1.createdAt || new Date().toISOString(),
  };
  const cola = rrCola().filter((r) => r.id !== registro.id);
  cola.push(registro);
  rrGuardarCola(cola);
  const ok = await rrSincronizarCola();
  return { registro, enServidor: ok };
}
async function rrSincronizarCola() {
  const cola = rrCola();
  if (!cola.length) return true;
  if (!rrHaySesion() || !navigator.onLine) return false;
  const restantes = [];
  for (const r of cola) {
    try {
      const { error } = await sb.from('report_reviews')
        .upsert(r, { onConflict: 'id', ignoreDuplicates: true });
      if (error) throw error;
    } catch (e) {
      r._error = /report_reviews|relation|schema cache/i.test(e.message || '')
        ? 'Falta crear la tabla report_reviews en Supabase (ver supabase-report-reviews.sql).'
        : 'No se pudo enviar todavía: ' + (e.message || e);
      restantes.push(r);
    }
  }
  rrGuardarCola(restantes);
  return restantes.length === 0;
}
function rrMsg(txt, clase) {
  const el = $('rd-kara-msg'); if (!el) return;
  el.textContent = txt;
  el.className = 'notice ' + (clase || 'info');
  el.classList.remove('hidden');
}
/* Aplica datos jsonb de Kara: claves = ids del formulario, más
 * temps {"molino|posicion|lado": valor} y checklist ck-* booleanos.
 * Acepta plano o anidado {campos:{...}, temps:{...}}. */
function rdAplicarKara(datos) {
  if (!datos || typeof datos !== 'object') return 0;
  const campos = (datos.campos && typeof datos.campos === 'object') ? datos.campos : datos;
  const temps = (datos.temps && typeof datos.temps === 'object') ? datos.temps : (campos.temps || {});
  let puestos = 0;
  // Ingenio y tándem primero: reconstruyen temperaturas y checklist con
  // el número correcto de molinos (Tala B = 5; un molino 6 en datos de
  // Kara simplemente no tiene casilla y no se aplica ni se valida).
  const tandemKara = campos['reg-tandem'] || datos.tandem || null;
  let ingenioKara = campos['reg-ingenio'] || null;
  if (tandemKara && (!ingenioKara || String(ingenioKara).startsWith('Tala'))) {
    ingenioKara = `Tala · Tándem ${tandemKara}`;
  }
  if (ingenioKara && $('reg-ingenio').value !== ingenioKara) {
    $('reg-ingenio').value = ingenioKara;
    $('reg-ingenio').dispatchEvent(new Event('change'));
  }
  if (tandemKara && $('reg-tandem').value !== tandemKara) {
    $('reg-tandem').value = tandemKara;
    $('reg-tandem').dispatchEvent(new Event('change'));
  }
  Object.entries(campos).forEach(([cid, valor]) => {
    if (cid === 'temps' || cid === 'checklist' || cid === 'reg-ingenio' || cid === 'reg-tandem' ||
        valor === null || valor === undefined || valor === '') return;
    const el = $(cid);
    if (!el) return;
    if (el.type === 'checkbox') { el.checked = !!valor; rdMarcar(el, 'kara'); puestos++; return; }
    if (rdPoner(cid, valor, 'kara')) puestos++;
  });
  if (temps && typeof temps === 'object') {
    document.querySelectorAll('#reg-temps input').forEach((inp) => {
      const k = `${inp.dataset.molino}|${inp.dataset.pos}|${inp.dataset.side}`;
      if (temps[k] !== undefined && temps[k] !== null && temps[k] !== '') {
        inp.value = temps[k]; rdMarcar(inp, 'kara'); puestos++;
      }
    });
  }
  const checklist = (datos.checklist && typeof datos.checklist === 'object') ? datos.checklist : (campos.checklist || {});
  if (checklist && typeof checklist === 'object') {
    document.querySelectorAll('#rd-checklist-p2 select').forEach((sel) => {
      const k = `${sel.dataset.molino}|${sel.dataset.pos}|${sel.dataset.item}`;
      const v = checklist[k];
      if (v !== undefined && v !== null && v !== '') {
        sel.value = (v === true || String(v).toUpperCase() === 'SI' || String(v).toUpperCase() === 'SÍ') ? 'SI' : 'NO';
        rdMarcar(sel, 'kara'); puestos++;
      }
    });
  }
  rdValidar();
  return puestos;
}
async function rdBuscarRevisionKara() {
  const ingenio = $('reg-ingenio').value;
  const fecha = $('reg-fecha').value || todayMX();
  const tecnico = $('reg-tecnico').value.trim();
  if (!ingenio) { rrMsg('Elige el ingenio para buscar la revisión de Kara.', 'error'); return; }
  if (typeof testMode !== 'undefined' && testMode) {
    rrMsg('Modo prueba: no se consulta a Kara. Llena el registro a mano o entra con tu usuario.', 'warn'); return;
  }
  if (!rrHaySesion()) { rrMsg('Inicia sesión con tu usuario para buscar la revisión de Kara. Mientras, puedes llenar a mano.', 'warn'); return; }
  if (!navigator.onLine) { rrMsg('Sin internet: no se puede buscar la revisión de Kara. Puedes llenar a mano y guardar; se sube al volver la conexión.', 'warn'); return; }
  rrMsg('Buscando la revisión de Kara…');
  await rrSincronizarCola().catch(() => {});
  let q = sb.from('report_reviews').select('*')
    .eq('ingenio', ingenio).eq('fecha', fecha)
    .order('created_at', { ascending: false }).limit(5);
  if (tecnico) q = q.eq('tecnico', tecnico);
  const { data, error } = await q;
  if (error) {
    rrMsg(/report_reviews|relation|schema cache/i.test(error.message || '')
      ? 'Todavía no está activa la revisión de Kara en el servidor (falta la tabla report_reviews). Puedes llenar el registro a mano.'
      : 'No se pudo buscar la revisión: ' + error.message + '. Puedes llenar a mano.', 'warn');
    return;
  }
  const filas = data || [];
  const revisada = filas.find((r) => r.estado === 'revisada' && r.datos);
  if (revisada) {
    rdEstadoKara('Revisión de Kara lista ✅ Confirma los datos en verde y llena lo que falte en rojo.', 'info');
    const puestos = rdAplicarKara(revisada.datos);
    const faltan = rdValidar();
    rrMsg(`Kara ya revisó tu foto: se prellenaron ${puestos} dato(s) en verde, confírmalos.` +
      (faltan ? ` Faltan ${faltan} en rojo: llénalos para poder guardar.` : ' No falta nada: ya puedes guardar.'), 'info');
    return;
  }
  if (filas.some((r) => r.estado === 'pendiente_kara')) {
    rdEstadoKara('Esperando revisión de Kara ⏳ Tus dos páginas ya están con ella. Toca «Buscar revisión de Kara» en un rato, o llena el registro a mano desde ya.');
    rrMsg('Tu foto ya está con Kara y aún la está revisando. Vuelve a tocar «Buscar revisión de Kara» en un rato, o llena el registro a mano.', 'warn');
    return;
  }
  rrMsg('Kara aún no tiene una foto tuya de este ingenio y fecha. Súbela en Preregistro, o llena el registro a mano.', 'warn');
}

/* ---------- OCR de respaldo (Tesseract.js bajo demanda, solo con red) ---------- */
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
  if ($('pre-ingenio').value.startsWith('Tala') && !$('pre-tandem').value) {
    preMsg('Elige el tándem de Tala: A tiene 6 molinos y B tiene 5 molinos.', 'error'); return;
  }
  sincronizarTandemPre();
  if (!$('pre-tecnico').value.trim()) { preMsg('Escribe tu nombre de técnico.', 'error'); return; }
  if (!preBlobP1) { preMsg('Primero toma la foto de la Página 1 del reporte.', 'error'); return; }
  if (!preBlobP2) { preMsg('Falta la foto de la Página 2 (checklist). Tómala para que Kara revise el formato completo.', 'error'); return; }
  const base = {
    ingenio: $('pre-ingenio').value, fecha: $('pre-fecha').value || todayMX(),
    tecnico: $('pre-tecnico').value.trim(),
    estado: 'pendiente', error: null, storagePath: null,
    createdAt: new Date().toISOString(),
  };
  const item = { ...base, id: uuid(), tipo: 'rutina-for021-p1', tipoLabel: 'Rutina FOR-021.5 página 1 (preregistro)', blob: preBlobP1 };
  const itemP2 = { ...base, id: uuid(), tipo: 'rutina-for021-p2', tipoLabel: 'Rutina FOR-021.5 página 2 checklist (preregistro)', blob: preBlobP2 };
  await frGuardarLocal(item);
  await frGuardarLocal(itemP2);
  rdFotoItem = item;
  rdFotoItemP2 = itemP2;
  rdMostrarFotos(item, itemP2);
  frPintarLista().catch(() => {});
  frSubirPendientes(true).catch(() => {});
  // Registro para que Kara revise la foto (cola local si no se puede enviar).
  const { enServidor } = await rrCrearRevision(item, itemP2);
  const aviso = enServidor
    ? 'Fotos enviadas. Kara las está revisando; te avisamos cuando el Registro del día esté prellenado.'
    : 'Fotos guardadas en tu teléfono. Kara las revisará en cuanto se puedan enviar (internet y sesión); te avisamos cuando el Registro del día esté prellenado.';
  preMsg(aviso);
  rdPrefillBase();
  rdEstadoKara('Esperando revisión de Kara ⏳ Ya tiene tus dos páginas. Abajo están todas las secciones del registro; toca «Buscar revisión de Kara» en un rato, o llena a mano desde ya.');
  showView('registro-dia');
  rrMsg(aviso + ' Cuando Kara termine, toca «Buscar revisión de Kara». También puedes llenar a mano desde ya.', enServidor ? 'info' : 'warn');
  rdValidar();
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
    campos, temps, checklist: rdChecklistValores(), guardadoAt: new Date().toISOString(),
  };
}

/* ---------- Arranque ---------- */
(function initPreregistro() {
  const ingItems = INGENIOS.map((i) => ({ value: ingenioKey(i), label: ingenioKey(i) }));
  fillSelect($('pre-ingenio'), ingItems, 'Elige el ingenio');
  $('pre-ingenio').addEventListener('change', sincronizarTandemPre);
  $('pre-tandem').addEventListener('change', () => {
    const t = $('pre-tandem').value;
    const ing = INGENIOS.find((i) => i.name === 'Tala' && i.tandem === t);
    if (ing) $('pre-ingenio').value = ingenioKey(ing);
    sincronizarTandemPre();
  });
  sincronizarTandemPre();
  $('pre-fecha').value = todayMX();
  const id = (typeof identidadGuardada === 'function') ? identidadGuardada() : null;
  if (id && id.nombre) $('pre-tecnico').value = id.nombre;

  const elegir = async (input, pagina) => {
    const file = input.files && input.files[0];
    if (!file) return;
    const blob = await compressImage(file);
    if (pagina === 1) preBlobP1 = blob; else preBlobP2 = blob;
    const prev = $(pagina === 1 ? 'pre-preview-p1' : 'pre-preview-p2');
    prev.src = URL.createObjectURL(blob);
    prev.classList.remove('hidden');
    preMsg(preBlobP1 && preBlobP2
      ? 'Las dos páginas están listas. Toca «Enviar fotos a Kara y pasar al Registro del día».'
      : `Página ${pagina} lista. Falta la página ${pagina === 1 ? 2 : 1}.`);
  };
  [1, 2].forEach((pagina) => {
    $(`pre-btn-p${pagina}-camara`).addEventListener('click', () => $(`pre-foto-p${pagina}-camara`).click());
    $(`pre-btn-p${pagina}-galeria`).addEventListener('click', () => $(`pre-foto-p${pagina}-galeria`).click());
    $(`pre-foto-p${pagina}-camara`).addEventListener('change', (e) => elegir(e.target, pagina));
    $(`pre-foto-p${pagina}-galeria`).addEventListener('change', (e) => elegir(e.target, pagina));
  });
  rdBuildChecklist();
  $('reg-ingenio').addEventListener('change', () => { rdBuildChecklist(); rdValidar(); });
  const btnTodoNo = $('rd-checklist-todo-no');
  if (btnTodoNo) btnTodoNo.addEventListener('click', () => {
    document.querySelectorAll('#rd-checklist-p2 select').forEach((sel) => { if (!sel.value) sel.value = 'NO'; });
    rdValidar();
  });
  $('pre-guardar').addEventListener('click', () =>
    preGuardarYPasar().catch((e) => preMsg('Error: ' + (e.message || e), 'error')));
  $('pre-sin-foto').addEventListener('click', () => {
    rdPrefillBase();
    rdEstadoKara('Captura manual: no enviaste foto. Llena todas las secciones; lo que falte queda en rojo.');
    showView('registro-dia');
  });
  const btnKara = $('rd-buscar-kara');
  if (btnKara) btnKara.addEventListener('click', () =>
    rdBuscarRevisionKara().catch((e) => rrMsg('Error buscando la revisión: ' + (e.message || e) + '. Puedes llenar a mano.', 'error')));
  const btnOcr = $('rd-ocr-respaldo');
  if (btnOcr) btnOcr.addEventListener('click', async () => {
    // Respaldo secundario: lector automático. El camino principal es Kara.
    if (!rdFotoItem || !rdFotoItem.blob) { rrMsg('Primero sube la foto en Preregistro. El lector automático es solo un respaldo; Kara lee mejor tu letra.', 'warn'); return; }
    rrMsg('Leyendo la foto con el lector automático (respaldo)… La letra a mano puede no leerse; verifica cada dato en amarillo.');
    try {
      const texto = await rdOcr(rdFotoItem.blob);
      const puestos = rdAplicarOcr(texto);
      rrMsg(puestos ? `El lector automático puso ${puestos} dato(s) en amarillo, verifícalos. Faltan ${rdValidar()} en rojo.`
        : 'El lector automático no pudo leer la letra. Espera la revisión de Kara o llena a mano.', 'warn');
    } catch (e) {
      rrMsg('No se pudo usar el lector automático (' + (e.message || e) + '). Espera la revisión de Kara o llena a mano.', 'warn');
    }
  });
  window.addEventListener('online', () => rrSincronizarCola().catch(() => {}));
  rrSincronizarCola().catch(() => {});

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
