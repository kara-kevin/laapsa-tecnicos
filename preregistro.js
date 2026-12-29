/* LAAPSA — Preregistro (foto del reporte a mano) + Registro del día.
 * Flujo aprobado por Kevin (15/12/2026): "Kara revisa las fotos".
 * Al subir la foto se crea un registro en Supabase report_reviews
 * (estado 'pendiente_kara'); Kara lee la foto, prellena datos jsonb y
 * marca estado 'revisada'. La app consulta sola report_reviews al
 * enviar el Preregistro y al abrir Registro del día, y sigue cada
 * 30 segundos mientras esté pendiente y la vista abierta; al llegar
 * la revisión prellena sola (verde "revisado por Kara, confirma") y
 * lo que falte sigue en rojo: no se guarda incompleto. Sin OCR.
 * La foto vive en la cola offline de Fotos de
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
/* Foto elegida/tomada en Preregistro. Los inputs se abren de forma
 * nativa: etiqueta-botón asociada con for= y el input file tocable
 * encima (sin display:none, sin input.click() programático y sin
 * preventDefault que pueda cancelar el gesto en móvil/PWA/espejo).
 * Aquí solo se escucha change para guardar el blob y la vista previa. */
const prePreviewUrls = { p1: null, p2: null };
async function preElegirFoto(pagina, input) {
  const file = input && input.files && input.files[0];
  if (!file) return; // canceló cámara/galería: se conserva lo que hubiera
  const numero = pagina === 'p1' ? '1' : '2';
  try {
    const blob = (typeof compressImage === 'function')
      ? await compressImage(file) : file;
    if (!blob) throw new Error('no se pudo leer la imagen');
    if (pagina === 'p1') preBlobP1 = blob; else preBlobP2 = blob;
    const prev = $('pre-preview-' + pagina);
    if (prev) {
      if (prePreviewUrls[pagina]) URL.revokeObjectURL(prePreviewUrls[pagina]);
      prePreviewUrls[pagina] = URL.createObjectURL(blob);
      prev.src = prePreviewUrls[pagina];
      prev.classList.remove('hidden');
    }
    const estado = $('pre-estado-' + pagina);
    if (estado) {
      estado.textContent = `Foto de la página ${numero} lista ✅ Toca Tomar foto o Elegir de galería para cambiarla.`;
    }
    if (preBlobP1 && preBlobP2) {
      preMsg('Las dos páginas están listas ✅ Ya puedes enviarlas a Kara.');
    } else {
      preMsg(`Foto de la página ${numero} lista. Falta la página ${numero === '1' ? '2' : '1'}.`);
    }
  } catch (e) {
    preMsg(`No se pudo cargar la foto de la página ${numero}. Inténtalo de nuevo con Tomar foto o Elegir de galería.`, 'error');
  } finally {
    // Limpiar para poder volver a elegir la misma foto si hace falta;
    // el blob ya quedó guardado en preBlobP1/preBlobP2.
    if (input) input.value = '';
  }
}
function preConectarInputsFoto() {
  [
    ['p1', 'pre-foto-p1-camara'],
    ['p1', 'pre-foto-p1-galeria'],
    ['p2', 'pre-foto-p2-camara'],
    ['p2', 'pre-foto-p2-galeria'],
  ].forEach(([pagina, id]) => {
    const input = $(id);
    if (input) input.addEventListener('change', () => preElegirFoto(pagina, input));
  });
}
function rdUltimo() {
  try { return JSON.parse(localStorage.getItem(RD_ULTIMO_KEY) || 'null'); } catch (e) { return null; }
}
function rdMarcar(el, origen) {
  if (!el) return;
  el.classList.remove('de-ultima', 'de-kara');
  const wrap = el.closest('.temp-cell') || el.parentElement;
  if (wrap) wrap.classList.remove('de-ultima-wrap', 'de-kara-wrap');
  if (!origen) { delete el.dataset.origen; return; }
  el.dataset.origen = origen;
  el.classList.add(origen === 'kara' ? 'de-kara' : 'de-ultima');
  if (wrap) wrap.classList.add(origen === 'kara' ? 'de-kara-wrap' : 'de-ultima-wrap');
  el.title = origen === 'kara' ? 'Revisado por Kara, confirma' : 'De tu última lectura, verifica';
}
function rdPoner(id, valor, origen) {
  const el = $(id);
  if (!el || valor === null || valor === undefined || valor === '') return false;
  el.value = valor;
  rdMarcar(el, origen);
  return true;
}

/* ---------- BR25000 en litros (Kevin 21/12/2026) ----------
 * El BR25000 siempre se cuenta en litros, no en kilos. Interno/BD
 * sigue en kg (consumo_dia_kg y medidas_kg de Kara vienen en kg);
 * los campos de consumo de Registro del día llevan la unidad
 * visible de su aplicación: litros si es BR25000, kg si no. La
 * conversión es solo de entrada/salida (helpers de app.js). */
function rdEsBR(lubricante) {
  return typeof esLubricanteBR === 'function'
    ? esLubricanteBR(lubricante) : /25000/.test(String(lubricante || ''));
}
function rdLubricanteAplicacion(ingenio, sistema) {
  if (typeof lubricanteDeAplicacion === 'function') {
    return lubricanteDeAplicacion(ingenio, sistema) || '46K';
  }
  const lubs = typeof lubricantesDeIngenio === 'function' ? lubricantesDeIngenio(ingenio || '') : {};
  return lubs[sistema] || '46K';
}
/* kg interno -> valor del campo (unidad visible, 1 decimal). */
function rdKgACampo(kg, lubricante) {
  const n = parseFloat(String(kg).replace(',', '.'));
  if (kg === null || kg === undefined || kg === '' || isNaN(n)) return kg;
  const v = typeof kgAUnidadVisible === 'function'
    ? kgAUnidadVisible(n, lubricante)
    : (rdEsBR(lubricante) ? n / 0.892 : n);
  return Math.round(v * 10) / 10;
}
/* Total para rd-consumo-calc desde kg interno: en litros solo si
 * TODAS las aplicaciones del ingenio son BR25000; si mezcla
 * (ej. Ameca), el total va en kg. */
function rdTotalVisible(totalKg, ingenio) {
  const lubs = typeof lubricantesDeIngenio === 'function'
    ? lubricantesDeIngenio(ingenio || '') : {};
  const apps = Object.values(lubs).filter(Boolean);
  const todoBR = apps.length > 0 && apps.every((lub) => rdEsBR(lub));
  return rdKgACampo(totalKg, todoBR ? 'BR25000' : '46K');
}
/* Ingenio al que pertenecen unos datos de Kara/snapshot: el de los
 * campos, el de la revisión, o el elegido en el formulario. */
function rdIngenioDeDatos(campos, datos) {
  let ingenio = (campos && campos['reg-ingenio']) ||
    (datos && (datos.ingenio || (datos.campos && datos.campos['reg-ingenio']))) || '';
  const tandem = (campos && campos['reg-tandem']) || (datos && datos.tandem) || null;
  if (tandem && (!ingenio || String(ingenio).startsWith('Tala'))) {
    ingenio = `Tala · Tándem ${tandem}`;
  }
  if (!ingenio && typeof $ === 'function') {
    const el = $('reg-ingenio');
    if (el && el.value) ingenio = el.value;
  }
  return ingenio || '';
}

/* ---------- Coronas: por ciclos o por tiempo ---------- */
/* Hay sistemas sin válvulas dosificadoras: la bomba trabaja por
 * tiempo y el gasto se regula con válvulas de aguja (Kevin,
 * 15/12/2026). En ese modo no se piden ciclos, solo trabajo y
 * descanso/paro; en modo ciclos se piden ciclos y tiempos. */
function rdModoCoronas() {
  const el = $('rd-coronas-modo');
  return el ? el.value : '';
}
function rdActualizarModoCoronas() {
  const modo = rdModoCoronas();
  const porCiclos = modo === 'ciclos';
  const wrap = $('rd-coronas-ciclos-wrap');
  const ciclos = $('rd-coronas-ciclos');
  const nota = $('rd-coronas-modo-nota');
  if (wrap) wrap.classList.toggle('hidden', !porCiclos);
  if (ciclos) {
    ciclos.required = porCiclos;
    ciclos.disabled = !porCiclos;
    if (!porCiclos) ciclos.classList.remove('campo-falta');
  }
  if (nota) {
    nota.textContent = modo === 'tiempo'
      ? 'Sin válvulas dosificadoras: solo se piden trabajo y descanso/paro; el bombeo se regula con las válvulas de aguja.'
      : porCiclos
        ? 'Con válvulas dosificadoras: indica los ciclos de trabajo y los tiempos de trabajo y descanso/paro.'
        : 'Elige el modo: por ciclos se piden los ciclos y los tiempos; por tiempo solo trabajo y descanso/paro.';
  }
  return modo;
}
/* Campos de tiempo del Registro del día (chumaceras y coronas):
 * aceptan minutos decimales ("2.5") y minutos:segundos ("2:30").
 * "1:20" en un reporte es tiempo de bombeo (1 min 20 s), no ciclos.
 * El parser vive en app.js (parseTiempoMinutos) porque también se usa
 * al guardar; aquí solo se delega. */
const RD_TIEMPO_IDS = ['reg-trabajo', 'reg-descanso', 'rd-coronas-trabajo', 'rd-coronas-descanso'];
function rdParseTiempoMinutos(valor) {
  return (typeof parseTiempoMinutos === 'function') ? parseTiempoMinutos(valor) : null;
}
function rdNormalizarModoCoronas(valor) {
  const txt = (typeof rrNorm === 'function') ? rrNorm(valor) : String(valor || '').toLowerCase();
  if (!txt) return '';
  if (txt.includes('tiempo') || txt.includes('aguja') || txt.includes('sin dosificadora')) return 'tiempo';
  if (txt.includes('ciclo') || txt.includes('dosificadora')) return 'ciclos';
  return '';
}
function rdNormalizarCiclosCoronas(valor) {
  const txt = String(valor ?? '').trim().toLowerCase().replace(',', '.');
  if (['1/2 ciclo', '1/2', '0.5', 'medio ciclo'].includes(txt)) return '1/2 ciclo';
  if (['1 ciclo', '1'].includes(txt)) return '1 ciclo';
  if (['1 1/2 ciclos', '1 1/2', '1.5'].includes(txt)) return '1 1/2 ciclos';
  if (['2 ciclos', '2'].includes(txt)) return '2 ciclos';
  return '';
}
/* Prepara datos de Kara (o snapshot viejo) para el formulario v17:
 * - ignora cualquier "consumo del día anterior" viejo, sin romper;
 * - los tiempos se muestran consistentes: "1:20" se queda "1:20"
 *   (al guardar se convierte a 1.3333 min) y un decimal se queda decimal;
 * - si coronas trae un tiempo tipo "1:20", el modo es por tiempo y
 *   ese valor pasa a trabajo si trabajo viene vacío;
 * - si trae ciclos válidos (1/2, 1, 1 1/2, 2), el modo es por ciclos;
 * - respeta un modo explícito de Kara cuando viene en los datos. */
function rdPrepararDatosRegistro(camposOriginal, datos) {
  const campos = { ...(camposOriginal || {}) };
  // Kg escritos por Kara (existencias y consumo por aplicación): se
  // pasan a campos planos para que el snapshot y el detalle FOR-021
  // los conserven; nunca se confunden con la medida en cm/pulgadas.
  const kara = (datos && datos.kara && typeof datos.kara === 'object') ? datos.kara : {};
  const medKg = kara.medidas_kg || (datos && datos.medidas_kg) || campos.medidas_kg || {};
  const mapaKg = { trasvase:'rd-med-trasvase-kg', coronas:'rd-med-coronas-kg',
    farval1:'rd-med-farval1-kg', farval2:'rd-med-farval2-kg',
    'farval-1':'rd-med-farval1-kg', 'farval-2':'rd-med-farval2-kg' };
  Object.entries(medKg || {}).forEach(([k,v]) => {
    if (mapaKg[k] && v !== null && v !== undefined && v !== '') campos[mapaKg[k]] = v;
  });
  /* consumo_dia_kg viene en kg interno; el campo lleva la unidad
   * visible de su aplicación (litros si BR25000). Los campos que ya
   * vengan directos en campos (reg-consumo-dia, etc.) ya son unidad
   * visible y no se convierten aquí. medidas_kg (existencias, campos
   * ocultos rd-med-*-kg) sigue en kg interno. */
  const consKg = kara.consumo_dia_kg || (datos && datos.consumo_dia_kg) || campos.consumo_dia_kg || {};
  const ingenioCons = rdIngenioDeDatos(campos, datos);
  if (consKg.chumaceras !== null && consKg.chumaceras !== undefined && consKg.chumaceras !== '')
    campos['reg-consumo-dia'] = rdKgACampo(consKg.chumaceras, rdLubricanteAplicacion(ingenioCons, 'chumaceras'));
  if (consKg.coronas !== null && consKg.coronas !== undefined && consKg.coronas !== '')
    campos['rd-consumo-coronas'] = rdKgACampo(consKg.coronas, rdLubricanteAplicacion(ingenioCons, 'coronas'));
  if (consKg.transmisiones !== null && consKg.transmisiones !== undefined && consKg.transmisiones !== '')
    campos['rd-consumo-transmisiones'] = rdKgACampo(consKg.transmisiones, rdLubricanteAplicacion(ingenioCons, 'transmisiones'));
  /* Parámetros de lubricación de la hoja 1 arriba a la derecha
   * (Kevin 20/12/2026): son ciclos y tiempos de trabajo/paro, NO
   * tambos. Kara puede mandarlos como campos rd-parametro-* o en
   * un objeto parametros/parámetros; si no vienen como texto, se
   * arman desde los ciclos/tiempos ya prellenados de esa misma
   * esquina del formato. Opcionales: en blanco no bloquean. */
  const params = kara.parametros || kara['parámetros'] ||
    (datos && (datos.parametros || datos['parámetros'])) ||
    campos.parametros || campos['parámetros'] || {};
  const aliasParam = {
    'rd-parametro-chumaceras': ['rd-parametro-chumaceras','parametro-chumaceras','parámetro-chumaceras','parametro_chumaceras','chumaceras'],
    'rd-parametro-coronas': ['rd-parametro-coronas','parametro-coronas','parámetro-coronas','parametro_coronas','coronas'],
  };
  Object.entries(aliasParam).forEach(([destino, aliases]) => {
    if (campos[destino] !== null && campos[destino] !== undefined && campos[destino] !== '') return;
    for (const a of aliases) {
      const v = campos[a] ?? (params && typeof params === 'object' ? params[a] : undefined) ??
        (datos ? datos[a] : undefined) ?? kara[a];
      if (v !== null && v !== undefined && String(v).trim() !== '') { campos[destino] = String(v).trim(); break; }
    }
  });
  const tiempoTxt = (v) => {
    if (v === null || v === undefined || String(v).trim() === '') return '';
    const mostrado = (typeof tiempoParaMostrar === 'function') ? tiempoParaMostrar(v) : v;
    return String(mostrado).includes(':') ? `${mostrado} min` : `${mostrado} min`;
  };
  if (!campos['rd-parametro-chumaceras']) {
    const partes = [
      campos['reg-ciclos'] ? `${campos['reg-ciclos']}` : '',
      campos['reg-trabajo'] ? `trabajo ${tiempoTxt(campos['reg-trabajo'])}` : '',
      campos['reg-descanso'] ? `paro/descanso ${tiempoTxt(campos['reg-descanso'])}` : '',
    ].filter(Boolean);
    if (partes.length) campos['rd-parametro-chumaceras'] = partes.join(', ');
  }
  if (!campos['rd-parametro-coronas']) {
    /* Si «ciclos» trae un tiempo tipo 1:20, es bombeo por tiempo,
     * no ciclos: no duplicarlo en el parámetro. */
    const ciclosCor = String(campos['rd-coronas-ciclos'] ?? '').trim();
    const ciclosEsTiempo = ciclosCor.includes(':') || /(min|seg|tiempo|aguja)/i.test(ciclosCor);
    const trabajoCor = campos['rd-coronas-trabajo'] || (ciclosEsTiempo ? ciclosCor : '');
    const partes = [
      ciclosCor && !ciclosEsTiempo ? ciclosCor : '',
      trabajoCor ? `trabajo/bombeo ${tiempoTxt(trabajoCor)}` : '',
      campos['rd-coronas-descanso'] ? `paro/descanso ${tiempoTxt(campos['rd-coronas-descanso'])}` : '',
    ].filter(Boolean);
    if (partes.length) campos['rd-parametro-coronas'] = partes.join(', ');
  }
  delete campos.parametros; delete campos['parámetros'];
  delete campos.medidas_kg; delete campos.consumo_dia_kg; delete campos.kara;
  Object.keys(campos).forEach((cid) => {
    if (/consumo.*anterior|consumo-ant|previous.*consumption|consumption_previous/i.test(cid)) {
      delete campos[cid];
    }
  });
  const explicito = rdNormalizarModoCoronas(
    campos['rd-coronas-modo'] || campos['coronas-modo'] ||
    (datos && (datos.coronas_modo || datos.modo_coronas || datos['rd-coronas-modo'])));
  delete campos['coronas-modo'];

  const tiempoEnTiempos = ['rd-coronas-trabajo', 'rd-coronas-descanso']
    .some((cid) => typeof campos[cid] === 'string' &&
      (campos[cid].includes(':') || /(min|seg|\bs\b)/i.test(campos[cid])));
  RD_TIEMPO_IDS.forEach((cid) => {
    if (campos[cid] !== undefined && campos[cid] !== null && campos[cid] !== '' &&
        rdParseTiempoMinutos(campos[cid]) !== null &&
        typeof tiempoParaMostrar === 'function') {
      campos[cid] = tiempoParaMostrar(campos[cid]);
    }
  });

  const crudoCiclos = campos['rd-coronas-ciclos'];
  const tiempoEnCiclos = rdParseTiempoMinutos(crudoCiclos);
  const esTiempoEnCiclos = typeof crudoCiclos === 'string' &&
    (crudoCiclos.includes(':') || /(min|seg|tiempo|aguja)/i.test(crudoCiclos));
  const ciclosValidos = rdNormalizarCiclosCoronas(crudoCiclos);
  let modo = explicito || (tiempoEnTiempos ? 'tiempo' : '');

  if (esTiempoEnCiclos && tiempoEnCiclos !== null) {
    modo = 'tiempo';
    if (campos['rd-coronas-trabajo'] === undefined || campos['rd-coronas-trabajo'] === null ||
        campos['rd-coronas-trabajo'] === '') {
      campos['rd-coronas-trabajo'] = (typeof tiempoParaMostrar === 'function')
        ? tiempoParaMostrar(crudoCiclos) : tiempoEnCiclos;
    }
    delete campos['rd-coronas-ciclos'];
  } else if (ciclosValidos && explicito !== 'tiempo') {
    modo = 'ciclos';
    campos['rd-coronas-ciclos'] = ciclosValidos;
  } else if (modo === 'tiempo') {
    delete campos['rd-coronas-ciclos'];
  } else if (crudoCiclos !== undefined && crudoCiclos !== null && crudoCiclos !== '') {
    // Valor no reconocido: no se mete a la fuerza en el selector; el
    // modo queda en rojo para que el técnico lo elija/corrija.
    delete campos['rd-coronas-ciclos'];
  }
  if (modo) campos['rd-coronas-modo'] = modo;
  else delete campos['rd-coronas-modo'];
  return campos;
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
  // currentIngenio() lee el selector Ingenio: Tala · Tándem B = 5 molinos.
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
            <option value="NV"${v === 'NV' ? ' selected' : ''}>No viene / no revisado</option>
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
  const nv = [...document.querySelectorAll('#rd-checklist-p2 select')]
    .filter((sel) => sel.value === 'NV')
    .map((sel) => `M${sel.dataset.molino} ${sel.dataset.pos}: ${(RD_CHECK_ITEMS.find((i) => i.key === sel.dataset.item) || {}).label || sel.dataset.item}`);
  return (si.length ? `Checklist página 2 con SI: ${si.join('; ')}.` : 'Checklist página 2: sin SI.') +
    (nv.length ? ` No viene/no revisado: ${nv.join('; ')}.` : '');
}

/* ---------- Validación en rojo en tiempo real ---------- */
function rdCampos() {
  const form = $('registrar-form');
  if (!form) return [];
  // Los ciclos de coronas solo cuentan en modo ciclos: en modo tiempo
  // el selector queda deshabilitado y fuera de la validación/rojos.
  return [...form.querySelectorAll('[required]')].filter((el) => !el.disabled);
}
function rdTempNoTomada(inp) {
  const chk = inp.closest('.temp-cell')?.querySelector('.temp-no-tomada');
  return !!(chk && chk.checked);
}
function rdTempsNoTomadasResumen() {
  const lista = [...document.querySelectorAll('#reg-temps input[type="number"]')]
    .filter((inp) => rdTempNoTomada(inp))
    .map((inp) => `M${inp.dataset.molino} ${inp.dataset.pos} ${inp.dataset.side}`);
  return lista.length ? `Temperaturas no tomadas (marcadas por el técnico): ${lista.join('; ')}.` : '';
}
function rdValido(el) {
  if (el.dataset && el.dataset.molino && rdTempNoTomada(el)) return true;
  const v = String(el.value ?? '').trim();
  if (!v) return false;
  if (RD_TIEMPO_IDS.includes(el.id)) {
    // Validación propia: decimal "2.5" o minutos:segundos "2:30".
    return rdParseTiempoMinutos(v) !== null;
  }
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
    if (RD_TIEMPO_IDS.includes(el.id) && typeof el.setCustomValidity === 'function') {
      el.setCustomValidity(ok || !String(el.value ?? '').trim()
        ? '' : 'Escribe el tiempo en minutos: Ej. 2.5 o 2:30');
    }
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
  }
  if ($('pre-fecha').value) $('reg-fecha').value = $('pre-fecha').value;
  const tecnico = $('pre-tecnico').value.trim() || (id && id.nombre) || '';
  if (tecnico) $('reg-tecnico').value = tecnico;
  // Último registro guardado del mismo ingenio (valores de referencia).
  const ult = rdUltimo();
  if (ult && ult.ingenio === $('reg-ingenio').value && ult.campos) {
    // Snapshot viejo: se ignora consumo del día anterior y se deduce
    // el modo de coronas si aún no existía el selector.
    Object.entries(rdPrepararDatosRegistro(ult.campos)).forEach(([cid, valor]) => {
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
      document.querySelectorAll('#reg-temps input[type="number"]').forEach((inp) => {
        const k = `${inp.dataset.molino}|${inp.dataset.pos}|${inp.dataset.side}`;
        if (!inp.value && ult.temps[k] === 'NT') {
          const chk = inp.closest('.temp-cell')?.querySelector('.temp-no-tomada');
          if (chk) { chk.checked = true; inp.disabled = true; }
        } else if (!inp.value && ult.temps[k] !== undefined) { inp.value = ult.temps[k]; rdMarcar(inp, 'ultima'); }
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
        /* consumo viene en kg interno (kgDia del historial guiado):
         * el total va en litros solo si todas las aplicaciones del
         * ingenio son BR25000 (si mezcla, kg), y reg-consumo-dia en
         * la unidad visible de chumaceras. */
        const ingenioRD = $('reg-ingenio').value;
        rdPoner('rd-consumo-calc', rdTotalVisible(consumo, ingenioRD), 'ultima');
        if (!$('reg-consumo-dia').value) {
          rdPoner('reg-consumo-dia',
            rdKgACampo(consumo, rdLubricanteAplicacion(ingenioRD, 'chumaceras')), 'ultima');
        }
      }
    }
  } catch (e) { /* sin historial guiado: se llena a mano */ }
  rdActualizarModoCoronas();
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
  if (typeof asegurarPerfilPropio === 'function') await asegurarPerfilPropio();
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
/* Alerta de revisión con observación (Kevin 20/12/2026): si Kara
 * encontró un problema en las fotos (p. ej. página 2 de otro ingenio,
 * fecha distinta, foto ilegible) lo deja en datos.kara y la app lo
 * explica en un cuadro de diálogo, una sola vez por revisión. Lo que
 * no corresponde NO se prellena: no se cruza información. Las claves
 * estructuradas de datos.kara (kg y parámetros) no son notas. */
const RR_ALERTA_KEY = 'laapsa_kara_alertas_vistas_v1';
const RR_KARA_NO_NOTA = new Set(['medidas_kg', 'consumo_dia_kg', 'parametros', 'parámetros']);
const RR_KARA_ETIQUETAS = {
  alerta: 'Alerta', nota: 'Nota', notas: 'Notas', observacion: 'Observación',
  observaciones: 'Observaciones', error: 'Error', problema: 'Problema',
  foto_p1: 'Foto página 1', foto_p2: 'Foto página 2',
  foto1: 'Foto página 1', foto2: 'Foto página 2',
  fecha_foto_p1: 'Fecha en foto página 1', fecha_foto_p2: 'Fecha en foto página 2',
  fecha: 'Fecha', ingenio: 'Ingenio', tecnico: 'Técnico',
  foto_ilegible: 'Foto ilegible', ilegible: 'Ilegible',
  checklist: 'Checklist página 2', falta: 'Falta', faltante: 'Faltante',
  consumo_coronas_dudoso: 'Consumo de coronas dudoso',
  consumo_chumaceras_dudoso: 'Consumo de chumaceras dudoso',
};
function rrEtiquetaNota(clave) {
  if (RR_KARA_ETIQUETAS[clave]) return RR_KARA_ETIQUETAS[clave];
  const txt = String(clave).replace(/[_-]+/g, ' ')
    .replace(/\bp1\b/gi, 'página 1').replace(/\bp2\b/gi, 'página 2').trim();
  return txt ? txt.charAt(0).toUpperCase() + txt.slice(1) : 'Observación';
}
function rrValorNota(valor) {
  if (valor === null || valor === undefined) return '';
  if (typeof valor === 'boolean') return valor ? 'sí' : '';
  if (Array.isArray(valor)) return valor.map(rrValorNota).filter(Boolean).join(', ');
  if (typeof valor === 'object') {
    return Object.entries(valor)
      .map(([k, v]) => { const t = rrValorNota(v); return t ? `${rrEtiquetaNota(k)}: ${t}` : ''; })
      .filter(Boolean).join('; ');
  }
  return String(valor).trim();
}
function rrNotasKara(datos) {
  const kara = datos && datos.kara;
  if (typeof kara === 'string') {
    return kara.trim() ? [{ etiqueta: 'Alerta', texto: kara.trim() }] : [];
  }
  if (!kara || typeof kara !== 'object' || Array.isArray(kara)) return [];
  return Object.entries(kara)
    .filter(([clave]) => !RR_KARA_NO_NOTA.has(clave))
    .map(([clave, valor]) => ({ etiqueta: rrEtiquetaNota(clave), texto: rrValorNota(valor) }))
    .filter((n) => n.texto);
}
function rrAlertaYaVista(id) {
  try {
    const vistos = JSON.parse(localStorage.getItem(RR_ALERTA_KEY) || '[]');
    return Array.isArray(vistos) && vistos.includes(id);
  } catch (e) { return false; }
}
function rrMarcarAlertaVista(id) {
  try {
    const vistos = JSON.parse(localStorage.getItem(RR_ALERTA_KEY) || '[]');
    const lista = Array.isArray(vistos) ? vistos : [];
    if (!lista.includes(id)) lista.push(id);
    localStorage.setItem(RR_ALERTA_KEY, JSON.stringify(lista.slice(-50)));
  } catch (e) { /* sin almacenamiento: no repetir en esta sesión basta */ }
}
const rrAlertasEnSesion = new Set();
function rrMostrarAlertaKara(revision) {
  if (!revision || !revision.id) return;
  const notas = rrNotasKara(revision.datos);
  if (!notas.length) return;
  if (rrAlertasEnSesion.has(revision.id) || rrAlertaYaVista(revision.id)) return;
  rrAlertasEnSesion.add(revision.id);
  rrMarcarAlertaVista(revision.id);
  const previo = document.activeElement;
  const fondo = document.createElement('div');
  fondo.className = 'cg-fondo rr-alerta-fondo';
  const items = notas.map((n) =>
    `<li><strong>${esc(n.etiqueta)}:</strong> ${esc(n.texto)}</li>`).join('');
  fondo.innerHTML = `<div class="cg-dialogo rr-alerta" role="alertdialog" aria-modal="true"
      aria-labelledby="rr-alerta-titulo" aria-describedby="rr-alerta-texto">
    <h3 id="rr-alerta-titulo">⚠️ Revisión de Kara con observación</h3>
    <div class="cg-cuerpo" id="rr-alerta-texto">
      <p>Kara revisó las fotos, pero <strong>no se pudo completar todo el
      preregistro</strong>. Lo que no corresponde a este ingenio o fecha
      <strong>no se prellenó</strong>, para no cruzar información.</p>
      <ul class="rr-alerta-lista">${items}</ul>
      <p>Completa o corrige a mano lo que falte, o sube la foto correcta
      en Preregistro.</p>
    </div>
    <div class="cg-botones"><button type="button" class="btn btn-primary">Entendido</button></div>
  </div>`;
  document.body.appendChild(fondo);
  const btn = fondo.querySelector('button');
  const cerrar = () => {
    fondo.remove();
    document.removeEventListener('keydown', alTecla, true);
    if (previo && previo.focus) previo.focus();
  };
  const alTecla = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); cerrar(); }
    if (e.key === 'Tab') { e.preventDefault(); btn.focus(); }
  };
  btn.addEventListener('click', cerrar);
  document.addEventListener('keydown', alTecla, true);
  btn.focus();
}
/* Aplica datos jsonb de Kara: claves = ids del formulario, más
 * temps {"molino|posicion|lado": valor} y checklist ck-* booleanos.
 * Acepta plano o anidado {campos:{...}, temps:{...}}. */
function rdAplicarKara(datos) {
  if (!datos || typeof datos !== 'object') return 0;
  const camposCrudos = (datos.campos && typeof datos.campos === 'object') ? datos.campos : datos;
  const campos = rdPrepararDatosRegistro(camposCrudos, datos);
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
  Object.entries(campos).forEach(([cid, valor]) => {
    if (cid === 'temps' || cid === 'checklist' || cid === 'reg-ingenio' ||
        valor === null || valor === undefined || valor === '') return;
    const el = $(cid);
    if (!el) return;
    if (el.type === 'checkbox') { el.checked = !!valor; rdMarcar(el, 'kara'); puestos++; return; }
    if (rdPoner(cid, valor, 'kara')) puestos++;
  });
  if (temps && typeof temps === 'object') {
    document.querySelectorAll('#reg-temps input[type="number"]').forEach((inp) => {
      const k = `${inp.dataset.molino}|${inp.dataset.pos}|${inp.dataset.side}`;
      if (temps[k] === 'NT') {
        const chk = inp.closest('.temp-cell')?.querySelector('.temp-no-tomada');
        if (chk) { chk.checked = true; inp.value = ''; inp.disabled = true; rdMarcar(inp, 'kara'); puestos++; }
      } else if (temps[k] !== undefined && temps[k] !== null && temps[k] !== '') {
        inp.value = temps[k]; inp.disabled = false;
        const chk = inp.closest('.temp-cell')?.querySelector('.temp-no-tomada');
        if (chk) chk.checked = false;
        rdMarcar(inp, 'kara'); puestos++;
      }
    });
  }
  const checklist = (datos.checklist && typeof datos.checklist === 'object') ? datos.checklist : (campos.checklist || {});
  if (checklist && typeof checklist === 'object') {
    document.querySelectorAll('#rd-checklist-p2 select').forEach((sel) => {
      const k = `${sel.dataset.molino}|${sel.dataset.pos}|${sel.dataset.item}`;
      const v = checklist[k];
      if (v !== undefined && v !== null && v !== '') {
        sel.value = String(v).toUpperCase() === 'NV' ? 'NV'
          : (v === true || String(v).toUpperCase() === 'SI' || String(v).toUpperCase() === 'SÍ') ? 'SI' : 'NO';
        rdMarcar(sel, 'kara'); puestos++;
      }
    });
  }
  rdActualizarModoCoronas();
  rdValidar();
  return puestos;
}
/* Consulta automática de la revisión de Kara: sin botones. Se llama
 * al enviar el Preregistro y al abrir Registro del día, y se repite
 * cada 30 segundos mientras siga pendiente y la vista esté abierta.
 * Al llegar estado='revisada' prellena sola y avisa. */
let rrPollTimer = null;
let rrConsultaEnCurso = false;
let rrRevisionAplicadaId = null;
let rrClaveConsulta = null;
/* Normaliza nombre de ingenio para comparar sin depender de acentos,
 * mayúsculas ni separadores: "Tala · Tándem B" -> "tala tandem b". */
function rrNorm(txt) {
  return String(txt || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}
/* Ingenio efectivo de una fila de revisión: el de la fila, o el que
 * traen los datos de Kara (reg-ingenio / tandem) si la fila solo dice
 * p. ej. "Tala". Así Tala A y Tala B nunca se mezclan. */
function rrIngenioFila(r) {
  const datos = (r && r.datos && typeof r.datos === 'object') ? r.datos : {};
  const campos = (datos.campos && typeof datos.campos === 'object') ? datos.campos : datos;
  if (campos['reg-ingenio']) return campos['reg-ingenio'];
  const tandem = campos['reg-tandem'] || datos.tandem || null;
  if (tandem && rrNorm(r.ingenio).startsWith('tala')) return `Tala · Tándem ${tandem}`;
  return r.ingenio || '';
}
function rrFechaFila(r) {
  const datos = (r && r.datos && typeof r.datos === 'object') ? r.datos : {};
  const campos = (datos.campos && typeof datos.campos === 'object') ? datos.campos : datos;
  return r.fecha || campos['reg-fecha'] || '';
}
function rrFechaBonita(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
  return m ? `${m[3]}/${m[2]}/${m[1]}` : String(iso || '');
}
function rdVistaRegistroAbierta() {
  const v = $('view-registro-dia');
  return !!(v && v.classList.contains('active'));
}
function rrDetenerConsulta() {
  if (rrPollTimer) { clearInterval(rrPollTimer); rrPollTimer = null; }
}
async function rdConsultarRevisionKara() {
  if (rrConsultaEnCurso) return 'en-curso';
  const ingenio = $('reg-ingenio').value;
  const fecha = $('reg-fecha').value || todayMX();
  const tecnico = $('reg-tecnico').value.trim();
  // La clave es ingenio+fecha en pantalla: cambiar de día debe
  // buscar la hoja de ese día, no dar por aplicada la anterior.
  const clave = ingenio + '|' + fecha;
  if (clave !== rrClaveConsulta) { rrClaveConsulta = clave; rrRevisionAplicadaId = null; }
  if (!ingenio) {
    rdEstadoKara('Esperando revisión de Kara ⏳');
    rrMsg('Elige el ingenio y la app buscará sola la revisión de Kara.', 'warn');
    return 'pendiente';
  }
  rdEstadoKara('Esperando revisión de Kara ⏳');
  if (typeof testMode !== 'undefined' && testMode) {
    rrMsg('Modo prueba: la revisión de Kara no se consulta. Llena el registro a mano o entra con tu usuario.', 'warn');
    return 'pendiente';
  }
  if (!rrHaySesion()) {
    rrMsg('Inicia sesión con tu usuario y la app buscará sola la revisión de Kara. Mientras, puedes llenar a mano.', 'warn');
    return 'pendiente';
  }
  if (!navigator.onLine) {
    rrMsg('Sin internet: la app seguirá buscando sola la revisión de Kara al volver la conexión. Puedes llenar a mano.', 'warn');
    return 'pendiente';
  }
  rrConsultaEnCurso = true;
  try {
    await rrSincronizarCola().catch(() => {});
    /* NO exigir fecha ni técnico exactos: Kevin puede subir hoy el
     * reporte de ayer de otro técnico (Tala B 14/12 de Raymundo) y el
     * Registro del día abre con fecha de hoy y su nombre. Se trae lo
     * reciente del ingenio y se elige en el cliente. Para Tala se
     * trae "Tala%" y se separa A/B con rrIngenioFila. */
    let q = sb.from('report_reviews').select('*')
      .order('created_at', { ascending: false }).limit(20);
    q = rrNorm(ingenio).startsWith('tala')
      ? q.ilike('ingenio', 'Tala%')
      : q.eq('ingenio', ingenio);
    const { data, error } = await q;
    if (error) {
      rrMsg(/report_reviews|relation|schema cache/i.test(error.message || '')
        ? 'Todavía no está activa la revisión de Kara en el servidor. Puedes llenar el registro a mano; la app seguirá intentando sola.'
        : 'No se pudo consultar la revisión todavía; la app seguirá intentando sola. Puedes llenar a mano.', 'warn');
      return 'pendiente';
    }
    const filas = (data || []).filter((r) => rrNorm(rrIngenioFila(r)) === rrNorm(ingenio));
    const revisadas = filas.filter((r) => r.estado === 'revisada' && r.datos);
    /* SOLO la hoja del día en pantalla (Kevin/Daniel 29/12/2026):
     * antes, si la foto nueva aún estaba pendiente, caía a la
     * revisada más reciente de los últimos 14 días y precargaba la
     * lectura anterior en silencio. Nunca cruzar fecha ni ingenio:
     * misma fecha y técnico, o misma fecha; si la de hoy sigue
     * pendiente se avisa abajo y no se carga ninguna anterior. */
    const revisada =
      revisadas.find((r) => rrFechaFila(r) === fecha && tecnico && rrNorm(r.tecnico) === rrNorm(tecnico)) ||
      revisadas.find((r) => rrFechaFila(r) === fecha) || null;
    if (revisada) {
      const fechaRev = rrFechaFila(revisada);
      const tecnicoRev = revisada.tecnico || '';
      const otraFecha = fechaRev && fechaRev !== fecha;
      const otroTecnico = tecnicoRev && tecnico && rrNorm(tecnicoRev) !== rrNorm(tecnico);
      rdEstadoKara('Revisión de Kara lista ✅', 'info');
      if (rrRevisionAplicadaId !== revisada.id) {
        rrRevisionAplicadaId = revisada.id;
        // Ajustar primero la fecha a la del reporte revisado.
        if (otraFecha) $('reg-fecha').value = fechaRev;
        const puestos = rdAplicarKara(revisada.datos);
        /* Cotejo: si ya se calculó en Consumo del día, comparar contra
         * el consumo escrito del reporte y dejar una sola cifra. */
        if (typeof window.cgCotejarConReporteRD === 'function') {
          await window.cgCotejarConReporteRD().catch(() => {});
        }
        if (otraFecha && $('reg-fecha').value !== fechaRev) $('reg-fecha').value = fechaRev;
        const faltan = rdValidar();
        const origen = (otraFecha || otroTecnico)
          ? ` Es la revisión del reporte de ${ingenio} del ${rrFechaBonita(fechaRev)}${tecnicoRev ? ` (${tecnicoRev})` : ''}; ajusté la fecha del registro a la del reporte.`
          : '';
        rrMsg(`Kara ya revisó las fotos: se prellenaron ${puestos} dato(s) en verde, confírmalos.${origen}` +
          (faltan ? ` Faltan ${faltan} en rojo: llénalos para poder guardar.` : ' No falta nada: ya puedes guardar.'), 'info');
        rrMostrarAlertaKara(revisada);
      } else if (otraFecha || otroTecnico) {
        rrMsg(`Revisión de Kara ya aplicada: reporte de ${ingenio} del ${rrFechaBonita(fechaRev)}${tecnicoRev ? ` (${tecnicoRev})` : ''}. Tus correcciones no se pisan.`, 'info');
      }
      rrDetenerConsulta();
      return 'revisada';
    }
    const pendHoy = filas.find((r) => r.estado === 'pendiente_kara' && rrFechaFila(r) === fecha);
    if (pendHoy) {
      rrMsg(`Tu foto de ${ingenio} del ${rrFechaBonita(fecha)} ya llegó y Kara la está revisando. No cargué la lectura anterior; esta pantalla se prellena sola en cuanto termine. También puedes llenar a mano desde ya.`, 'warn');
    } else if (revisadas.length) {
      const r0 = revisadas[0];
      rrMsg(`Kara aún no revisa una foto de ${ingenio} del ${rrFechaBonita(fecha)}. La revisión más reciente es del ${rrFechaBonita(rrFechaFila(r0))}${r0.tecnico ? ` (${r0.tecnico})` : ''} y no la apliqué para no cargar la lectura anterior. Sube la foto de este día en Preregistro o llena a mano.`, 'warn');
    } else if (filas.some((r) => r.estado === 'pendiente_kara')) {
      const pend = filas.find((r) => r.estado === 'pendiente_kara');
      rrMsg(`Kara está revisando las fotos de ${ingenio} del ${rrFechaBonita(rrFechaFila(pend))}${pend.tecnico ? ` (${pend.tecnico})` : ''}. Esta pantalla se actualiza sola en cuanto termine; también puedes llenar a mano desde ya.`, 'warn');
    } else {
      rrMsg('Kara aún no tiene una foto de este ingenio. Súbela en Preregistro, o llena el registro a mano. La app seguirá buscando sola mientras esta pantalla esté abierta.', 'warn');
    }
    return 'pendiente';
  } catch (e) {
    rrMsg('No se pudo consultar la revisión todavía; la app seguirá intentando sola. Puedes llenar a mano.', 'warn');
    return 'pendiente';
  } finally {
    rrConsultaEnCurso = false;
  }
}
function rrIniciarConsultaAutomatica() {
  // Consulta inmediata + cada 30 s mientras esté pendiente y la
  // vista Registro del día siga abierta.
  rdConsultarRevisionKara().then((estado) => {
    if (estado === 'revisada') rrDetenerConsulta();
  }).catch(() => {});
  if (rrPollTimer) return;
  rrPollTimer = setInterval(() => {
    if (!rdVistaRegistroAbierta()) { rrDetenerConsulta(); return; }
    rdConsultarRevisionKara().then((estado) => {
      if (estado === 'revisada') rrDetenerConsulta();
    }).catch(() => {});
  }, 30000);
}

/* ---------- Guardar foto (cola de Fotos de reportes) y pasar ---------- */
async function preGuardarYPasar() {
  if (!$('pre-ingenio').value) { preMsg('Elige el ingenio.', 'error'); return; }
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
  rdEstadoKara('Esperando revisión de Kara ⏳');
  showView('registro-dia');
  rrIniciarConsultaAutomatica();
  rrMsg(aviso + ' Esta pantalla se actualiza sola en cuanto Kara termine. También puedes llenar a mano desde ya.', enServidor ? 'info' : 'warn');
  rdValidar();
}

/* ---------- Snapshot local al guardar (última lectura + historial) ---------- */
function rdSnapshot() {
  const campos = {};
  $('registrar-form').querySelectorAll('input,select,textarea').forEach((el) => {
    if (!el.id || el.type === 'checkbox') return;
    // En modo tiempo no se arrastra un valor viejo de ciclos.
    if (el.id === 'rd-coronas-ciclos' && rdModoCoronas() !== 'ciclos') return;
    campos[el.id] = el.value;
  });
  const temps = {};
  document.querySelectorAll('#reg-temps input[type="number"]').forEach((inp) => {
    const k = `${inp.dataset.molino}|${inp.dataset.pos}|${inp.dataset.side}`;
    if (rdTempNoTomada(inp)) temps[k] = 'NT';
    else if (inp.value !== '') temps[k] = inp.value;
  });
  return {
    ingenio: $('reg-ingenio').value, fecha: $('reg-fecha').value,
    tecnico: $('reg-tecnico').value, fotoId: rdFotoItem ? rdFotoItem.id : null,
    campos, temps, checklist: rdChecklistValores(), guardadoAt: new Date().toISOString(),
  };
}

/* ---------- Arranque ---------- */
(function initPreregistro() {
  preConectarInputsFoto();
  const ingItems = INGENIOS.map((i) => ({ value: ingenioKey(i), label: i.tandem ? `${ingenioKey(i)} (${i.molinos} molinos)` : ingenioKey(i) }));
  fillSelect($('pre-ingenio'), ingItems, 'Elige el ingenio');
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
    rdEstadoKara('Esperando revisión de Kara ⏳');
    showView('registro-dia');
    rrIniciarConsultaAutomatica();
  });
  window.addEventListener('online', () => {
    rrSincronizarCola().catch(() => {});
    if (rdVistaRegistroAbierta()) rrIniciarConsultaAutomatica();
  });
  rrSincronizarCola().catch(() => {});

  // Validación en tiempo real + quitar marca de origen al corregir a mano.
  const form = $('registrar-form');
  form.addEventListener('input', (e) => {
    if (e.target.dataset && e.target.dataset.origen) rdMarcar(e.target, null);
    rdValidar();
  });
  // Al salir de un campo de tiempo válido se muestra consistente
  // ("02:30" -> "2:30", "2,50" -> "2.5"); mientras escribe no se toca.
  form.addEventListener('focusout', (e) => {
    if (RD_TIEMPO_IDS.includes(e.target.id) &&
        rdParseTiempoMinutos(e.target.value) !== null &&
        typeof tiempoParaMostrar === 'function') {
      e.target.value = tiempoParaMostrar(e.target.value);
      rdValidar();
    }
  });
  form.addEventListener('change', (e) => {
    if (e.target.id === 'rd-coronas-modo') rdActualizarModoCoronas();
    if (e.target.classList && e.target.classList.contains('temp-no-tomada')) {
      const inp = e.target.closest('.temp-cell')?.querySelector('input[type="number"]');
      if (inp) { inp.disabled = e.target.checked; if (e.target.checked) inp.value = ''; }
    }
    rdValidar();
  });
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
    b.addEventListener('click', () => setTimeout(() => {
      rdActualizarModoCoronas();
      rdValidar();
      if (b.dataset.view === 'registro-dia') rrIniciarConsultaAutomatica();
      else rrDetenerConsulta();
    }, 50)));
  // Si cambia ingenio/fecha/técnico con la vista abierta, consultar de nuevo sola.
  ['reg-ingenio', 'reg-fecha', 'reg-tecnico'].forEach((cid) => {
    const el = $(cid);
    if (el) el.addEventListener('change', () => {
      if (rdVistaRegistroAbierta()) rrIniciarConsultaAutomatica();
    });
  });
  new MutationObserver(() => {
    const t = $('sync-msg').textContent || '';
    if (/guardado/i.test(t) && !/no se pudo/i.test(t)) {
      const msg = $('rd-msg');
      msg.className = 'notice ' + (/pendiente/i.test(t) ? 'warn' : 'info');
      msg.textContent = 'Registro del día ' + t.replace(/^Registro\s+/i, '') + ' Ya aparece en Historial.';
      document.querySelectorAll('#registrar-form .campo-falta').forEach((el) => el.classList.remove('campo-falta'));
      const btn = $('rd-guardar'); if (btn) btn.disabled = true;
    }
  })
    .observe($('sync-msg'), { childList: true, characterData: true, subtree: true });

  rdActualizarModoCoronas();
  rdValidar();
})();
