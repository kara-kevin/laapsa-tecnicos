/* LAAPSA — Reporte semanal: descarga FOR-023 / FOR-025 / FOR-024.
 * Kevin (20/12/2026): tres botones, un reporte por botón, tal cual
 * sus formatos de Drive: no se cambia formato de gráficos, orden de
 * datos, formato de texto ni membrete; solo cambian los datos.
 *
 * Cómo: las plantillas originales viven en formatos/ y aquí se edita
 * SOLO el XML de valores dentro del zip (xlsx/docx), conservando
 * estilos, merges, formato condicional >60/>70 e imágenes/membrete.
 * Las gráficas del FOR-025 se generan por ingenio en el mismo
 * formato oscuro de la captura original (Kevin, 20/12/2026):
 * zafra actual desde captures/tank_logs, parámetro reescrito con
 * el programa del Compendio y zafra anterior solo para Tres
 * Valles; se renderizan a PNG y se colocan como imagen en el
 * reporte, sin franja azul y con la firma en la misma hoja. El
 * resumen de parámetros (ciclos/tiempos) sale del reporte diario
 * de cada ingenio.
 * Sin librerías: lector zip con DecompressionStream y escritor zip
 * sin compresión (válido para Excel/Word/LibreOffice), para que
 * funcione offline tras la primera carga (precache en sw.js).
 */
'use strict';

/* Zafra anterior de la gráfica: valores semanales reales de la
 * zafra 25-26 desde los reportes finales en Drive, en
 * zafra-anterior.js (ZAFRA_ANTERIOR_25_26); la actual que se
 * llena es la 26-27 (Kevin, 20/12/2026). Ingenio sin reporte
 * final semanal en Drive: serie en blanco, no se inventa. El
 * parámetro de la gráfica se reescribe con el programa del
 * Compendio (PROGRAMA_SEMANAL en compendio.js, incrementos
 * semanales kg ÷ kg/tambo, con asentamiento de las primeras
 * semanas). Sin programa en el Compendio (Santa Rosalía, San
 * Nicolás, Pedernales, o aplicación que LAAPSA no lubrica) el
 * parámetro va en blanco y se avisa. Ojo: ese NO es el «Resumen
 * de parámetros» del FOR-025: ese trae ciclos y tiempos de
 * trabajo/paro escritos en la hoja 1 del reporte diario (arriba
 * a la derecha) y se toma del último Registro del día del
 * ingenio. Sin captura: «sin parámetro registrado». */
const REP_KG_TAMBO = { '46K': 180, Viscopren: 190, BR25000: 178.4 };

/* BR25000 siempre en litros, no en kilos (Kevin, 21/12/2026, en
 * toda la app y reportes): interno/BD sigue en kg y la conversión
 * es solo al generar/mostrar (litros = kg ÷ 0.892; tambo BR =
 * 200 litros = 178.4 kg). Se usan los helpers globales de app.js
 * (carga antes que este archivo) con guard typeof; el fallback
 * local equivalente es para probar reportes.js suelto en node. */
const REP_DENSIDAD_BR = 0.892;
const REP_LITROS_TAMBO_BR = 200;
const REP_LUBRICANTE_POR_INGENIO = {
  'ameca': { chumaceras: '46K', coronas: 'BR25000', transmisiones: '46K' },
  'santa rosalia la chontalpa': { chumaceras: 'BR25000', coronas: 'BR25000' },
  'santa rosalia': { chumaceras: 'BR25000', coronas: 'BR25000' },
  'el naranjo': { chumaceras: null, coronas: 'BR25000' },
  'san nicolas': { chumaceras: 'BR25000', coronas: null },
  'pedernales': { chumaceras: 'BR25000', coronas: 'BR25000' },
};
function repNorm(nombre) {
  return typeof normTexto === 'function'
    ? normTexto(nombre)
    : String(nombre ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}
function repEsBR(lub) {
  return typeof esLubricanteBR === 'function'
    ? esLubricanteBR(lub)
    : /25000/.test(String(lub || ''));
}
function repUnidad(lub) {
  return typeof unidadDeLubricante === 'function'
    ? unidadDeLubricante(lub)
    : (repEsBR(lub) ? 'litros' : 'kg');
}
/* kg internos -> valor visible (litros si BR, kg si no); null si no hay dato. */
function repKgAVisible(kg, lub) {
  if (kg === null || kg === undefined || isNaN(Number(kg))) return null;
  return typeof kgAUnidadVisible === 'function'
    ? kgAUnidadVisible(kg, lub)
    : (repEsBR(lub) ? Number(kg) / REP_DENSIDAD_BR : Number(kg));
}
function repVisibleRedondeado(kg, lub, decimales = 1) {
  const v = repKgAVisible(kg, lub);
  if (v === null) return null;
  const f = 10 ** decimales;
  return Math.round(v * f) / f;
}
/* «10.1 litros» / «9.0 kg» y «10.1 litros/día» / «9.0 kg/día». */
function repFmtVisible(kg, lub, decimales = 1) {
  if (typeof fmtKgVisible === 'function') return fmtKgVisible(kg, lub, decimales);
  const v = repKgAVisible(kg, lub);
  return v === null ? '—' : `${v.toFixed(decimales)} ${repUnidad(lub)}`;
}
function repFmtDiaVisible(kgDia, lub, decimales = 1) {
  if (typeof fmtKgDiaVisible === 'function') return fmtKgDiaVisible(kgDia, lub, decimales);
  const v = repKgAVisible(kgDia, lub);
  return v === null ? '—' : `${v.toFixed(decimales)} ${repUnidad(lub)}/día`;
}
/* Lubricante por aplicación: el que trae datos (repDatosIngenio);
 * si falta, el helper de app.js; si no, el mapa local de arriba. */
function repLubricantes(datos) {
  if (datos && datos.lubricantes) return datos.lubricantes;
  const nombre = (datos && (datos.ingenioNorm || datos.ingenio)) || '';
  if (typeof lubricanteDeAplicacion === 'function' && nombre) {
    return { chumaceras: lubricanteDeAplicacion(nombre, 'chumaceras'),
      coronas: lubricanteDeAplicacion(nombre, 'coronas') };
  }
  if (typeof lubricantesDeIngenio === 'function' && nombre) {
    return lubricantesDeIngenio(nombre);
  }
  const base = repNorm(nombre).replace(/\s+(?:tandem\s+)?[ab]$/, '');
  return REP_LUBRICANTE_POR_INGENIO[base] || { chumaceras: '46K', coronas: '46K' };
}
function repNombreLub(lub) {
  return ({ '46K': '46K CS COMPOUND', Viscopren: 'VISCOPREN NTX',
    BR25000: 'BR 25000' }[lub] || lub || '');
}
/* Texto copiado (observaciones/hallazgos): el consumo escrito de
 * una aplicación BR («coronas 9 kg») sale en litros; si ambas
 * aplicaciones son BR, cualquier «N kg» del texto es BR y también
 * se convierte. El resto del texto del técnico no se toca. */
function repTextoUnidadVisible(texto, lubricantes) {
  let salida = String(texto ?? '');
  if (!salida) return salida;
  const lubs = lubricantes || {};
  ['chumaceras', 'coronas'].forEach((sistema) => {
    if (!repEsBR(lubs[sistema])) return;
    salida = salida.replace(
      new RegExp(`\\b(${sistema}\\s*)([\\d]+(?:[.,]\\d+)?)\\s*kg\\b`, 'gi'),
      (todo, antes, num) => `${antes}${repFmtVisible(repNum(num), lubs[sistema])}`);
  });
  if (repEsBR(lubs.chumaceras) && repEsBR(lubs.coronas)) {
    salida = salida.replace(/([\d]+(?:[.,]\d+)?)\s*kg\b/gi,
      (todo, num) => repFmtVisible(repNum(num), 'BR25000'));
  }
  return salida;
}
/* Grupo por ingenio para el campo GRUPO del reporte semanal,
 * confirmado por Kevin el 20/12/2026. La plantilla FOR-025 es de
 * Tres Valles y trae «GRUPO: Piasa»: sin este mapa, todos los
 * ingenios salían como Piasa. Pedernales = Grupo Santos viene de
 * memoria, aún sin confirmar por Kevin en esta ronda.
 * Claves normalizadas sin acentos; Tala igual en ambos tándems. */
const REP_GRUPO_POR_INGENIO = {
  'plan de san luis': 'Grupo Piasa',
  'tres valles': 'Grupo Piasa',
  'adolfo lopez mateos': 'Grupo Piasa',
  'lopez mateos': 'Grupo Piasa',
  'san rafael de pucte': 'BSM',
  'santa rosalia la chontalpa': 'BSM',
  'santa rosalia': 'BSM',
  'ameca': 'BSM',
  'el naranjo': 'BSM',
  'san nicolas': 'ASR',
  'panuco': 'Grupo Pantaleón',
  'el mante': 'Grupo Pantaleón',
  'tala': 'Grupo Siembra',
  'pedernales': 'Grupo Santos',
};
/* Sin grupo conocido devuelve '' (campo en blanco), nunca Piasa
 * por defecto: un grupo equivocado es peor que uno vacío. */
function repGrupoDeIngenio(nombre) {
  const norm = typeof normTexto === 'function'
    ? normTexto(nombre)
    : String(nombre ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const base = norm.replace(/\s+(?:tandem\s+)?[ab]$/, '');
  return REP_GRUPO_POR_INGENIO[norm] || REP_GRUPO_POR_INGENIO[base] || '';
}
const REP_MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

/* ---------- zip mínimo ---------- */
const REP_CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();
function repCrc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = REP_CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
async function repInflate(bytes) {
  const ds = new DecompressionStream('deflate-raw');
  const stream = new Blob([bytes]).stream().pipeThrough(ds);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
/* Lee un zip -> Map nombre -> Uint8Array (solo métodos store/deflate). */
async function repZipLeer(buffer) {
  const b = new Uint8Array(buffer);
  const dv = new DataView(buffer);
  let eocd = -1;
  for (let i = b.length - 22; i >= 0 && i > b.length - 66000; i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('La plantilla no es un zip válido.');
  const total = dv.getUint16(eocd + 10, true);
  let off = dv.getUint32(eocd + 16, true);
  const archivos = new Map();
  const dec = new TextDecoder();
  for (let n = 0; n < total; n++) {
    if (dv.getUint32(off, true) !== 0x02014b50) break;
    const metodo = dv.getUint16(off + 10, true);
    const tamComp = dv.getUint32(off + 20, true);
    const tamNombre = dv.getUint16(off + 28, true);
    const tamExtra = dv.getUint16(off + 30, true);
    const tamComent = dv.getUint16(off + 32, true);
    const offLocal = dv.getUint32(off + 42, true);
    const nombre = dec.decode(b.subarray(off + 46, off + 46 + tamNombre));
    const tamNombreLocal = dv.getUint16(offLocal + 26, true);
    const tamExtraLocal = dv.getUint16(offLocal + 28, true);
    const inicio = offLocal + 30 + tamNombreLocal + tamExtraLocal;
    const datos = b.subarray(inicio, inicio + tamComp);
    archivos.set(nombre, metodo === 0 ? new Uint8Array(datos) : await repInflate(datos));
    off += 46 + tamNombre + tamExtra + tamComent;
  }
  return archivos;
}
/* Escribe un zip sin compresión desde Map nombre -> Uint8Array. */
function repZipEscribir(archivos) {
  const enc = new TextEncoder();
  const partes = [];
  const central = [];
  let offset = 0;
  for (const [nombre, datos] of archivos) {
    const nombreBytes = enc.encode(nombre);
    const crc = repCrc32(datos);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true); // UTF-8
    local.setUint16(8, 0, true); // store
    local.setUint32(14, crc, true);
    local.setUint32(18, datos.length, true);
    local.setUint32(22, datos.length, true);
    local.setUint16(26, nombreBytes.length, true);
    partes.push(new Uint8Array(local.buffer), nombreBytes, datos);
    const cen = new DataView(new ArrayBuffer(46));
    cen.setUint32(0, 0x02014b50, true);
    cen.setUint16(4, 20, true);
    cen.setUint16(6, 20, true);
    cen.setUint16(8, 0x0800, true);
    cen.setUint16(10, 0, true);
    cen.setUint32(16, crc, true);
    cen.setUint32(20, datos.length, true);
    cen.setUint32(24, datos.length, true);
    cen.setUint16(28, nombreBytes.length, true);
    cen.setUint32(42, offset, true);
    central.push(new Uint8Array(cen.buffer), nombreBytes);
    offset += 30 + nombreBytes.length + datos.length;
  }
  const tamCentral = central.reduce((a, p) => a + p.length, 0);
  const fin = new DataView(new ArrayBuffer(22));
  fin.setUint32(0, 0x06054b50, true);
  fin.setUint16(8, archivos.size, true);
  fin.setUint16(10, archivos.size, true);
  fin.setUint32(12, tamCentral, true);
  fin.setUint32(16, offset, true);
  const todo = [...partes, ...central, new Uint8Array(fin.buffer)];
  const salida = new Uint8Array(todo.reduce((a, p) => a + p.length, 0));
  let pos = 0;
  for (const p of todo) { salida.set(p, pos); pos += p.length; }
  return salida;
}

/* ---------- utilidades XML / celdas ---------- */
function repEscXml(s) {
  // Sin caracteres de control inválidos en XML 1.0 (Excel repara la hoja).
  return String(s ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function repFechaSerial(iso) { // yyyy-mm-dd -> serial Excel
  const [y, m, d] = iso.split('-').map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86400000);
}
function repColLetra(n) { // 1->A
  let s = '';
  while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); }
  return s;
}
function repColNumero(col) { // A->1, AA->27
  let n = 0;
  for (const ch of col) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n;
}
/* Parsea las filas de una hoja: Map fila -> {attrs, celdas: Map col->{s,t,inner,raw}} */
function repParseHoja(xml) {
  const filas = new Map();
  const reFila = /<row\b([^>]*)\/>|<row\b([^>]*)>([\s\S]*?)<\/row>/g;
  let m;
  while ((m = reFila.exec(xml))) {
    const attrs = m[1] || m[2] || '';
    const r = Number((/\br="(\d+)"/.exec(attrs) || [])[1]);
    if (!r) continue;
    const celdas = new Map();
    const inner = m[3] || '';
    const reCelda = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
    let c;
    while ((c = reCelda.exec(inner))) {
      const a = c[1];
      const ref = (/\br="([A-Z]+)(\d+)"/.exec(a) || []);
      if (!ref[1]) continue;
      celdas.set(ref[1], {
        s: (/\bs="(\d+)"/.exec(a) || [])[1] || null,
        t: (/\bt="(\w+)"/.exec(a) || [])[1] || null,
        inner: c[2] || '',
      });
    }
    filas.set(r, { attrs, celdas });
  }
  return filas;
}
function repCeldaXml(col, fila, estilo, valor) {
  const ref = `${col}${fila}`;
  const s = estilo ? ` s="${estilo}"` : '';
  if (valor === null || valor === undefined || valor === '') return `<c r="${ref}"${s}/>`;
  if (typeof valor === 'object' && valor.formula) {
    return `<c r="${ref}"${s}><f>${repEscXml(valor.formula)}</f></c>`;
  }
  if (typeof valor === 'number' && isFinite(valor)) {
    return `<c r="${ref}"${s}><v>${valor}</v></c>`;
  }
  return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${repEscXml(valor)}</t></is></c>`;
}
/* Reconstruye <sheetData> conservando attrs de fila y estilos de celda
 * de la plantilla; valores = Map fila -> Map col -> valor. Las celdas
 * sin valor nuevo quedan vacías con su estilo (formato intacto). */
function repReconstruirHoja(xml, filasPlantilla, valores, filaMax) {
  let filasXml = '';
  let colMax = 1;
  for (let r = 1; r <= filaMax; r++) {
    const plantilla = filasPlantilla.get(r);
    const vals = valores.get(r);
    if (!plantilla && !vals) continue;
    const attrs = plantilla ? plantilla.attrs : ` r="${r}"`;
    const cols = new Set([
      ...(plantilla ? plantilla.celdas.keys() : []),
      ...(vals ? vals.keys() : []),
    ]);
    const ordenadas = [...cols].sort((a, b) =>
      (a.length - b.length) || a.localeCompare(b));
    let celdasXml = '';
    for (const col of ordenadas) {
      colMax = Math.max(colMax, repColNumero(col));
      const estilo = plantilla && plantilla.celdas.get(col)
        ? plantilla.celdas.get(col).s : null;
      const valor = vals && vals.has(col) ? vals.get(col) : null;
      celdasXml += repCeldaXml(col, r, estilo, valor);
    }
    filasXml += `<row${attrs}>${celdasXml}</row>`;
  }
  let salida = xml.replace(/<sheetData>[\s\S]*?<\/sheetData>/,
    `<sheetData>${filasXml}</sheetData>`);
  // La dimensión debe cubrir todas las celdas emitidas (hasta AI en
  // el FOR-023); una dimensión menor hace que Excel repare la hoja.
  salida = salida.replace(/<dimension ref="[^"]*"\s*\/>/,
    `<dimension ref="A1:${repColLetra(colMax)}${filaMax}"/>`);
  return salida;
}
/* Deja solo merges/CF que caen dentro de filaMax. */
function repRecortarMergesYCF(xml, filaMax) {
  let salida = xml.replace(/<mergeCell ref="([A-Z]+)(\d+):([A-Z]+)(\d+)"\s*\/>/g,
    (todo, c1, r1, c2, r2) => (Number(r2) <= filaMax ? todo : ''));
  const nMerges = (salida.match(/<mergeCell /g) || []).length;
  salida = salida.replace(/<mergeCells count="\d+">/, `<mergeCells count="${nMerges}">`);
  salida = salida.replace(/<conditionalFormatting sqref="([A-Z]+)(\d+):([A-Z]+)(\d+)">[\s\S]*?<\/conditionalFormatting>/g,
    (todo, c1, r1, c2, r2) => (Number(r2) <= filaMax ? todo : ''));
  return salida;
}
/* Quita calcChain.xml Y sus referencias: borrar solo el archivo
 * deja [Content_Types].xml y workbook.xml.rels apuntando a una
 * parte inexistente y Excel pide reparar. De paso pide recalcular
 * al abrir, porque las fórmulas nuevas van sin valor en caché. */
function repQuitarCalcChain(archivos) {
  const dec = new TextDecoder(); const enc = new TextEncoder();
  archivos.delete('xl/calcChain.xml');
  if (archivos.has('[Content_Types].xml')) {
    archivos.set('[Content_Types].xml', enc.encode(
      dec.decode(archivos.get('[Content_Types].xml'))
        .replace(/<Override PartName="\/xl\/calcChain\.xml"[^>]*\/>/, '')));
  }
  if (archivos.has('xl/_rels/workbook.xml.rels')) {
    archivos.set('xl/_rels/workbook.xml.rels', enc.encode(
      dec.decode(archivos.get('xl/_rels/workbook.xml.rels'))
        .replace(/<Relationship\b[^>]*Target="calcChain\.xml"[^>]*\/>/, '')));
  }
  if (archivos.has('xl/workbook.xml')) {
    archivos.set('xl/workbook.xml', enc.encode(
      dec.decode(archivos.get('xl/workbook.xml'))
        .replace(/<calcPr\b([^>]*?)\/>/, (todo, attrs) =>
          /fullCalcOnLoad=/.test(attrs) ? todo
            : `<calcPr${attrs} fullCalcOnLoad="1"/>`)));
  }
}

/* ---------- datos ---------- */
function repSemanaDe(fechaIso) { // domingo..sábado que contiene la fecha
  const d = new Date(fechaIso + 'T12:00:00');
  const domingo = new Date(d); domingo.setDate(d.getDate() - d.getDay());
  const sabado = new Date(domingo); sabado.setDate(domingo.getDate() + 6);
  const iso = (x) => x.toISOString().slice(0, 10);
  return { domingo: iso(domingo), sabado: iso(sabado) };
}
function repSabadoAnterior(hoyIso) {
  const d = new Date(hoyIso + 'T12:00:00');
  const atras = (d.getDay() + 1) % 7; // días desde el sábado pasado (hoy sábado -> 0... lunes -> 2)
  const s = new Date(d); s.setDate(d.getDate() - (atras === 0 ? 7 : atras));
  return s.toISOString().slice(0, 10);
}
function repDiasSemana(semana) {
  const dias = [];
  const d = new Date(semana.domingo + 'T12:00:00');
  for (let i = 0; i < 7; i++) {
    dias.push(new Date(d.getTime() + i * 86400000).toISOString().slice(0, 10));
  }
  return dias;
}
function repNum(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(String(v).replace(',', '.'));
  return isFinite(n) ? n : null;
}
function repConsumoDeNota(notas, sistema) {
  /* Primero el consumo escrito/explícito: la regex suelta anterior
   * pescaba la primera mención del sistema en las observaciones
   * («bomba de lubricación de coronas...») y devolvía null, así
   * que Ameca 17/12 perdía sus 9 kg de coronas en el FOR-023. */
  const texto = notas || '';
  /* La nota puede traer el consumo ya en litros (aplicación BR,
   * Kevin 21/12/2026) o en kg (registros anteriores y demás
   * lubricantes): se devuelve siempre kg internos. */
  const unidad = '(kg|litros?|l)\\b';
  const patrones = [
    new RegExp(`consumo escrito[^.;]*?\\b${sistema}\\s*([\\d]+(?:[.,]\\d+)?)\\s*${unidad}`, 'i'),
    new RegExp(`consumo\\s+${sistema}\\s*([\\d]+(?:[.,]\\d+)?)\\s*${unidad}`, 'i'),
    new RegExp(`\\b${sistema}\\s*([\\d]+(?:[.,]\\d+)?)\\s*${unidad}`, 'i'),
  ];
  for (const re of patrones) {
    const m = re.exec(texto);
    if (m) {
      const v = repNum(m[1]);
      return /^l/i.test(m[2]) ? v * REP_DENSIDAD_BR : v;
    }
  }
  return null;
}
function repInventarioDeNota(notas) {
  const m = /inventario tambos 46K\s*([^,;]+),\s*NTX\s*([^,;]+),\s*25000\s*([^;]+)/i.exec(notas || '');
  if (!m) return null;
  return { '46K': repNum(m[1]), Viscopren: repNum(m[2]), BR25000: repNum(m[3]) };
}
/* Kevin (28/12/2026): lo que va en rojo en la captura (notas
 * internas de Kara) NO se anexa a observaciones/tareas del día.
 * En captures.notes la observación del técnico viene mezclada con
 * notas de revisión entre corchetes («[Kara: ...]», «[dudoso]»,
 * «[23 dudoso]», lecturas insertadas) y a veces con procedencia y
 * datos de carga. Al imprimir FOR-023/024/025 va ÚNICAMENTE el
 * texto del técnico: se quita todo segmento entre corchetes, las
 * notas «Kara:» sin corchetes y los segmentos de procedencia/carga
 * (cargado por Kara, consumo escrito, medidas, inventario,
 * parámetros, «sin observación escrita»). No se borra nada de la
 * base; el filtro es solo del generador, para todos los ingenios. */
function repQuitarCorchetes(texto) {
  let salida = ''; let nivel = 0;
  for (const ch of String(texto || '')) {
    if (ch === '[') { nivel++; continue; }
    if (ch === ']') { if (nivel > 0) nivel--; continue; }
    if (nivel === 0) salida += ch;
  }
  return salida;
}
const REP_SEGMENTO_INTERNO = new RegExp([
  'cargado por Kara', 'revisi[oó]n de Kara', 'prellenad[oa] por Kara',
  'consumo escrito', '^\\s*medidas\\s*:', '^\\s*inventario\\b[^.]*\\btambos\\b',
  'par[aá]metro (chumaceras|coronas)\\s*:',
  'sin observaci[oó]n(es)? escrita', 'sin observaci[oó]n en el (Excel|formato|reporte)',
  'd[ií]a de zafra\\s*/\\s*TCH[^.]*en blanco', 'se carg[oó] la [uú]ltima',
  'm[aá]xima sin Donelly', 'queda(n)? en rojo',
  '^\\s*FOR-021\\b[^.]*\\bcargado\\b', '^\\s*Registro del d[ií]a\\s*:',
].join('|'), 'i');
function repLimpiarTextoTecnico(texto) {
  let t = repQuitarCorchetes(texto);
  // Nota «Kara: ...» sin corchetes: interna hasta el fin del texto.
  t = t.replace(/(^|[\s.;])Kara\s*:[\s\S]*$/i, '$1');
  t = t.replace(/\((?:dudoso|ilegible|sin confirmar)\)/gi, '');
  // Etiquetas de página/procedencia: se queda el texto, no la etiqueta.
  t = t.replace(/\bP[aá]g(?:ina)?\.?\s*[12]\s*:\s*/gi, '');
  const segmentos = t.split(/\s*;\s*|\n+|(?<=[.!?])\s+(?=[A-ZÁÉÍÓÚÑ])/);
  t = segmentos
    .map((seg) => seg.trim())
    .filter((seg) => seg && !REP_SEGMENTO_INTERNO.test(seg))
    .join('. ');
  t = t.replace(/\s+/g, ' ')
    .replace(/\s+([.,;:!?])/g, '$1')
    .replace(/([.!?])\s*\1+/g, '$1')
    .replace(/^\s*[.,;:]\s*/, '')
    .trim();
  if (t && !/[.!?]$/.test(t)) t += '.';
  return t;
}
function repObservacionDeNota(notas) {
  /* Kevin (22/12/2026): en comentarios/observaciones del reporte
   * va SOLO la observación del técnico. Si la nota trae
   * «Observaciones:», se toma solo lo que sigue; en todo caso se
   * limpian notas internas de Kara/corchetes/procedencia con
   * repLimpiarTextoTecnico (Kevin 28/12/2026). */
  const texto = String(notas || '').trim();
  const m = /observaciones?\s*:\s*/i.exec(texto);
  const base = m ? texto.slice(m.index + m[0].length) : texto;
  return repLimpiarTextoTecnico(base);
}
/* Parámetro de lubricación (ciclos/tiempos) guardado en notes al
 * guardar Registro del día: «parámetro chumaceras: ...; parámetro
 * coronas: ...». «sin parámetro registrado» cuenta como vacío. */
function repParametroDeNota(notas, sistema) {
  const m = new RegExp(`par[aá]metro ${sistema}\\s*:\\s*([^;\\n]+)`, 'i').exec(notas || '');
  if (!m) return null;
  const v = m[1].trim().replace(/\.$/, '');
  return (!v || /^sin par[aá]metro registrado$/i.test(v) || v === '—') ? null : v;
}
function repTiempoParam(v) {
  const n = repNum(v);
  if (n === null) return '';
  const txt = Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100);
  return `${txt} min`;
}
/* Parámetro desde una captura: primero el texto explícito de notes;
 * si es captura vieja sin ese texto, chumaceras se arma de sus
 * ciclos/tiempos guardados y coronas del detalle en notes. */
function repParametroDeCaptura(cap, sistema) {
  if (!cap) return null;
  const explicito = repParametroDeNota(cap.notes, sistema);
  if (explicito) return explicito;
  if (sistema === 'chumaceras') {
    const partes = [
      cap.work_cycles ? String(cap.work_cycles) : '',
      cap.work_minutes != null ? `trabajo ${repTiempoParam(cap.work_minutes)}` : '',
      cap.rest_minutes != null ? `paro/descanso ${repTiempoParam(cap.rest_minutes)}` : '',
    ].filter(Boolean);
    return partes.length ? partes.join(', ') : null;
  }
  const notas = String(cap.notes || '');
  const ciclos = /coronas por ciclos[^;]*?ciclos\s+([^,;]+)/i.exec(notas);
  const tiempos = /coronas por (?:ciclos|tiempo)[^;]*?trabajo\s+([^,;]+),\s*descanso\/paro\s+([^;]+)/i.exec(notas);
  const partes = [
    ciclos && !/^—$/.test(ciclos[1].trim()) ? ciclos[1].trim() : '',
    tiempos ? `trabajo/bombeo ${tiempos[1].trim()}` : '',
    tiempos ? `paro/descanso ${tiempos[2].trim()}` : '',
  ].filter(Boolean);
  return partes.length ? partes.join(', ') : null;
}
/* Último parámetro capturado por sistema hasta el sábado de la
 * semana (la semana manda; si esa semana no trae, el último
 * Registro del día anterior del ingenio). Sin captura: null. */
function repParametrosResumen(captures, sabado) {
  const ordenadas = [...(captures || [])]
    .filter((c) => !sabado || String(c.capture_date || '') <= sabado)
    .sort((a, b) => String(a.capture_date || '').localeCompare(String(b.capture_date || '')) ||
      String(a.created_at || a.guardadoAt || '').localeCompare(String(b.created_at || b.guardadoAt || '')));
  const salida = { chumaceras: null, coronas: null };
  ordenadas.forEach((cap) => {
    ['chumaceras', 'coronas'].forEach((sistema) => {
      const v = repParametroDeCaptura(cap, sistema);
      if (v) salida[sistema] = v;
    });
  });
  return salida;
}
/* Última captura por día (la de created_at más reciente). */
function repUltimaPorDia(captures) {
  const porDia = new Map();
  [...captures].sort((a, b) =>
    String(a.created_at || a.guardadoAt || '').localeCompare(String(b.created_at || b.guardadoAt || '')))
    .forEach((c) => porDia.set(c.capture_date, c));
  return porDia;
}

/* ---------- FOR-023 ---------- */
/* Columnas de temperatura D..M: Bagacera/Superior/Cañera/Cuarta/Donelly
 * libre/cople. Donelly va en L/M, las columnas «inducida de
 * intermedio» de la plantilla, como en los FOR-023 manuales
 * (Kevin 21/12/2026: salían vacías aunque la base sí las trae). */
const REP_COL_TEMP = {
  'Bagacera|Libre': 'D', 'Bagacera|Cople': 'E',
  'Superior|Libre': 'F', 'Superior|Cople': 'G',
  'Canera|Libre': 'H', 'Canera|Cople': 'I',
  '4a Maza|Libre': 'J', '4a Maza|Cople': 'K',
  'Donelly|Libre': 'L', 'Donelly|Cople': 'M',
};
/* Merges y formato condicional (>60/>70) para todos los bloques
 * del FOR-023 acumulativo: se replican los del primer bloque
 * (filas 2-8) en cada día. */
function repExtenderMergesYCF023(xml, nDias, molinos) {
  const altoBloque = molinos + 1; // filas de molinos + separador
  const merges = [];
  for (let i = 0; i < nDias; i++) {
    const b = 2 + i * altoBloque;
    ['A','B','R','S','T','U','V','W','X','Y','Z']
      .forEach((c) => merges.push(`${c}${b}:${c}${b + molinos - 1}`));
    merges.push(`AA${b}:AI${b + molinos - 1}`);
  }
  let salida = xml.replace(/<mergeCells count="\d+">[\s\S]*?<\/mergeCells>/,
    `<mergeCells count="${merges.length}">` +
    merges.map((m) => `<mergeCell ref="${m}"/>`).join('') + '</mergeCells>');
  const cfPlantilla = (/<conditionalFormatting sqref="D2:Q8">[\s\S]*?<\/conditionalFormatting>/
    .exec(xml) || [])[0] || '';
  salida = salida.replace(/<conditionalFormatting[\s\S]*?<\/conditionalFormatting>/g, '');
  if (cfPlantilla) {
    let cfs = '';
    for (let i = 0; i < nDias; i++) {
      const b = 2 + i * altoBloque;
      // Prioridades únicas por regla en la hoja (repetirlas hace que
      // Excel repare sheet1.xml). Se conserva el orden de la
      // plantilla: >70 con número mayor que >60 en cada bloque.
      let regla = 0;
      cfs += cfPlantilla.replace('sqref="D2:Q8"', `sqref="D${b}:Q${b + molinos - 1}"`)
        .replace(/priority="\d+"/g, () => `priority="${i * 2 + (regla++ === 0 ? 2 : 1)}"`);
    }
    /* Orden del esquema de la hoja: mergeCells, phoneticPr,
     * conditionalFormatting, pageMargins... Insertar el CF antes
     * de phoneticPr (como quedaba) es lo que Excel marcó como
     * error de XML en sheet1.xml el 21/12/2026 (Federico). */
    if (/<phoneticPr\b[^>]*\/>/.test(salida)) {
      salida = salida.replace(/<phoneticPr\b[^>]*\/>/, (m) => `${m}${cfs}`);
    } else if (salida.includes('</mergeCells>')) {
      salida = salida.replace(/<\/mergeCells>/, `</mergeCells>${cfs}`);
    } else {
      salida = salida.replace(/<\/sheetData>/, `</sheetData>${cfs}`);
    }
  }
  return salida;
}

/* Delineado FOR-023 aprobado por Kevin 23/12/2026: mismo estilo,
 * contorno exterior y separadores por pareja en azul marino medio,
 * líneas internas delgadas. Se clonan los xf existentes cambiando
 * solo borderId, para no tocar fuentes/rellenos/alineación. */
function repDelineado023(archivos, filas023, dias, molinos) {
  const dec = new TextDecoder(); const enc = new TextEncoder();
  let styles = dec.decode(archivos.get('xl/styles.xml'));
  const bordersMatch = /<borders count="(\d+)">([\s\S]*?)<\/borders>/.exec(styles);
  const xfsMatch = /<cellXfs count="(\d+)">([\s\S]*?)<\/cellXfs>/.exec(styles);
  if (!bordersMatch || !xfsMatch) return;
  let nBorders = Number(bordersMatch[1]);
  const xfs = [...xfsMatch[2].matchAll(/<xf\b[^>]*\/>|<xf\b[^>]*>[\s\S]*?<\/xf>/g)].map((m) => m[0]);
  const bordeCache = new Map(); const nuevosBordes = [];
  const lado = (nombre, tipo) => tipo
    ? `<${nombre} style="${tipo}"><color rgb="FF${tipo === 'medium' ? '1F4E78' : 'B4C6D8'}"/></${nombre}>`
    : `<${nombre}/>`;
  const bordeId = (l, r, t, b) => {
    const clave = [l, r, t, b].join('|');
    if (!bordeCache.has(clave)) {
      bordeCache.set(clave, nBorders++);
      nuevosBordes.push(`<border>${lado('left', l)}${lado('right', r)}${lado('top', t)}${lado('bottom', b)}<diagonal/></border>`);
    }
    return bordeCache.get(clave);
  };
  const xfCache = new Map(); const nuevosXfs = [];
  const estiloConBorde = (sOriginal, bid) => {
    const base = Number(sOriginal) || 0;
    const clave = `${base}|${bid}`;
    if (!xfCache.has(clave)) {
      let xf = xfs[base] || xfs[0];
      xf = /borderId="\d+"/.test(xf)
        ? xf.replace(/borderId="\d+"/, `borderId="${bid}"`)
        : xf.replace(/<xf\b/, `<xf borderId="${bid}"`);
      xf = /applyBorder="[^"]*"/.test(xf)
        ? xf.replace(/applyBorder="[^"]*"/, 'applyBorder="1"')
        : xf.replace(/<xf\b/, '<xf applyBorder="1"');
      xfCache.set(clave, xfs.length + nuevosXfs.length);
      nuevosXfs.push(xf);
    }
    return String(xfCache.get(clave));
  };
  const izquierdaFuerte = new Set(['A','B','C','D','F','H','J','L','N','O','R','S','T','U','V','W','X','Y','Z','AA']);
  const derechaFuerte = new Set(['A','B','C','E','G','I','K','M','N','Q','R','S','T','U','V','W','X','Y','Z','AI']);
  const aplicarFila = (r, esPrimera, esUltima) => {
    const fila = filas023.get(r); if (!fila) return;
    fila.celdas.forEach((celda, col) => {
      const bid = bordeId(
        izquierdaFuerte.has(col) ? 'medium' : 'thin',
        derechaFuerte.has(col) ? 'medium' : 'thin',
        esPrimera ? 'medium' : 'thin',
        esUltima ? 'medium' : 'thin');
      celda.s = estiloConBorde(celda.s, bid);
    });
  };
  aplicarFila(1, true, true);
  const alto = molinos + 1;
  dias.forEach((dia, i) => {
    const base = 2 + i * alto;
    for (let k = 0; k < molinos; k++) aplicarFila(base + k, k === 0, k === molinos - 1);
  });
  styles = styles.replace(/<borders count="\d+">([\s\S]*?)<\/borders>/,
    `<borders count="${nBorders}">$1${nuevosBordes.join('')}</borders>`);
  styles = styles.replace(/<cellXfs count="\d+">([\s\S]*?)<\/cellXfs>/,
    `<cellXfs count="${xfs.length + nuevosXfs.length}">$1${nuevosXfs.join('')}</cellXfs>`);
  archivos.set('xl/styles.xml', enc.encode(styles));
}
async function repGenerar023(plantilla, datos) {
  const archivos = await repZipLeer(plantilla);
  const dec = new TextDecoder(); const enc = new TextEncoder();
  const ssXml = dec.decode(archivos.get('xl/sharedStrings.xml'));
  const ss = [...ssXml.matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) =>
    [...m[1].matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map((t) => t[1]).join(''));
  const xml1 = dec.decode(archivos.get('xl/worksheets/sheet1.xml'));
  const filas = repParseHoja(xml1);
  const valores = new Map();
  const poner = (r, col, v) => {
    if (!valores.has(r)) valores.set(r, new Map());
    valores.get(r).set(col, v);
  };
  const lubs023 = repLubricantes(datos);
  // Encabezado fila 1: se conserva tal cual (texto de la plantilla),
  // salvo la unidad de consumo de la aplicación BR: R/S no traen
  // unidad y V/W/Y/Z dicen «(kg)»; si esa aplicación es BR25000
  // el encabezado dice litros (Kevin, 21/12/2026). La otra
  // aplicación queda en kg, como la plantilla.
  const colSistema023 = { R: 'chumaceras', V: 'chumaceras', W: 'chumaceras',
    S: 'coronas', Y: 'coronas', Z: 'coronas' };
  const fila1 = filas.get(1);
  if (fila1) fila1.celdas.forEach((celda, col) => {
    if (celda.t === 's') {
      const idx = Number((/<v>(\d+)<\/v>/.exec(celda.inner) || [])[1]);
      if (ss[idx] !== undefined) {
        let texto = ss[idx];
        const sistema = colSistema023[col];
        if (sistema && repEsBR(lubs023[sistema])) {
          texto = /\(kg\)/i.test(texto)
            ? texto.replace(/\(kg\)/i, '(litros)')
            : `${texto} (litros)`;
        }
        poner(1, col, texto);
      }
    }
  });
  /* Acumulativo de zafra (Kevin 20 y 28/12/2026): un bloque por
   * día desde el inicio de zafra del ingenio (o el primer dato si
   * no se conoce) hasta el último dato registrado. NO se corta al
   * sábado de la semana elegida: con el corte anterior, descargar
   * el lunes dejaba fuera domingo y lunes y López Mateos salía
   * con solo 6 días (21-26/12). */
  const capsTodas = datos.capturesTodas || datos.captures;
  const tempsTodas = datos.temperaturesTodas || datos.temperatures;
  const fechasTodas = [...new Set([
    ...capsTodas.map((c) => c.capture_date),
    ...tempsTodas.map((t) => t.capture_date),
  ])].filter(Boolean).sort();
  const dias = [];
  if (fechasTodas.length) {
    const inicioZafra = datos.inicioZafra ||
      (typeof INICIO_ZAFRA !== 'undefined' ? INICIO_ZAFRA[datos.ingenioNorm] : null);
    const primera = inicioZafra && inicioZafra < fechasTodas[0]
      ? inicioZafra : fechasTodas[0];
    const d0 = new Date(primera + 'T12:00:00');
    const d1 = new Date(fechasTodas[fechasTodas.length - 1] + 'T12:00:00');
    for (let d = new Date(d0); d <= d1; d = new Date(d.getTime() + 86400000)) {
      dias.push(d.toISOString().slice(0, 10));
    }
  } else dias.push(...repDiasSemana(datos.semana));
  /* Cada día lleva exactamente las filas de molinos del ingenio
   * (5, 6 o 7) más una fila separadora (Kevin 23/12/2026). La
   * plantilla trae 7 molinos; se toman solo las filas que tocan. */
  const molinos023 = Math.max(1, Math.min(7, Number(datos.molinos) || 7));
  const altoBloque023 = molinos023 + 1;
  const filas023 = new Map();
  if (filas.get(1)) filas023.set(1, filas.get(1));
  for (let i = 0; i < dias.length; i++) {
    const baseBloque = 2 + i * altoBloque023;
    for (let k = 0; k < molinos023; k++) {
      const origen = filas.get(2 + k);
      if (!origen) continue;
      const celdas = new Map([...origen.celdas].map(([col, celda]) => [col, { ...celda }]));
      /* Promedio sin fondo rosa/rojo de plantilla: mismo estilo que
       * las temperaturas de la fila; el color lo pone el formato
       * condicional >60 amarillo y >70 rojo. */
      if (celdas.get('N') && celdas.get('D')) celdas.get('N').s = celdas.get('D').s;
      filas023.set(baseBloque + k, {
        attrs: origen.attrs.replace(/\br="\d+"/, ` r="${baseBloque + k}"`),
        celdas,
      });
    }
    const separador = filas.get(9);
    if (separador) filas023.set(baseBloque + molinos023, {
      attrs: separador.attrs.replace(/\br="\d+"/, ` r="${baseBloque + molinos023}"`),
      celdas: new Map([...separador.celdas].map(([col, celda]) => [col, { ...celda }])),
    });
  }
  repDelineado023(archivos, filas023, dias, molinos023);
  const porDia = repUltimaPorDia(capsTodas);
  dias.forEach((dia, i) => {
    const base = 2 + i * altoBloque023;
    const cap = porDia.get(dia);
    const tempsDia = tempsTodas.filter((t) => t.capture_date === dia);
    poner(base, 'A', repFechaSerial(dia));
    if (!cap && !tempsDia.length) {
      poner(base, 'B', 'Sin reporte');
      poner(base, 'AA', 'Sin reporte de temperatura ni consumo este día.');
    } else if (cap) {
      const notas = cap.notes || '';
      const ch = repNum(cap.consumption_day_kg) ?? repConsumoDeNota(notas, 'chumaceras');
      const co = repConsumoDeNota(notas, 'coronas');
      /* Interno en kg; en la hoja la aplicación BR va en litros
       * (9 kg -> 10.1 litros), la demás en kg como siempre. */
      if (ch !== null) {
        const v = repVisibleRedondeado(ch, lubs023.chumaceras);
        poner(base, 'R', v); poner(base, 'V', v);
      }
      if (co !== null) {
        const v = repVisibleRedondeado(co, lubs023.coronas);
        poner(base, 'S', v); poner(base, 'Y', v);
      }
      const bomba = [cap.farval_pump, cap.work_cycles ? `${cap.work_cycles} ciclo(s)` : '',
        cap.rest_minutes != null ? `${cap.rest_minutes} min de reposo` : '']
        .filter(Boolean).join(', ');
      if (bomba) poner(base, 'U', bomba);
      const obs = repObservacionDeNota(notas);
      if (obs) poner(base, 'AA', repTextoUnidadVisible(obs, lubs023));
    }
    for (let molino = 1; molino <= molinos023; molino++) {
      const r = base + molino - 1;
      poner(r, 'C', `Molino ${molino}`);
      // Una temperatura por día: la última registrada de cada posición.
      const ultimas = {};
      tempsDia.filter((t) => Number(t.molino) === molino)
        .sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || '')))
        .forEach((t) => { ultimas[`${t.position}|${t.side}`] = repNum(t.temperature_c); });
      Object.entries(ultimas).forEach(([clave, v]) => {
        const col = REP_COL_TEMP[clave];
        if (col && v !== null) poner(r, col, v);
      });
      /* Promedio escrito como número (no fórmula): solo chumaceras
       * D:K, sin Donelly L:M. Con fórmula que devuelve "" Excel lo
       * pinta rosa por formato condicional (texto > 70). */
      const tempsProm = Object.entries(ultimas)
        .filter(([clave, v]) => !clave.startsWith('Donelly|') && v !== null)
        .map(([, v]) => v);
      if (tempsProm.length) {
        poner(r, 'N', Math.round((tempsProm.reduce((a, v) => a + v, 0) / tempsProm.length) * 10) / 10);
      }
    }
  });
  const filaMax = 2 + dias.length * altoBloque023 - 1;
  let nueva1 = repReconstruirHoja(xml1, filas023, valores, filaMax);
  nueva1 = repExtenderMergesYCF023(nueva1, dias.length, molinos023);
  archivos.set('xl/worksheets/sheet1.xml', enc.encode(nueva1));

  /* Hoja «Consumos y rendimiento»: mismo formato; renglón de la semana
   * con consumo total/promedio desde el dato cotejado e inventario del
   * último reporte. Caña/rendimiento quedan vacíos: la app no captura
   * caña molida y no se inventa. */
  const xml2 = dec.decode(archivos.get('xl/worksheets/sheet2.xml'));
  const filas2 = repParseHoja(xml2);
  const valores2 = new Map();
  const poner2 = (r, col, v) => {
    if (!valores2.has(r)) valores2.set(r, new Map());
    valores2.get(r).set(col, v);
  };
  [2, 3].forEach((r) => {
    const f = filas2.get(r);
    if (f) f.celdas.forEach((celda, col) => {
      if (celda.t === 's') {
        const idx = Number((/<v>(\d+)<\/v>/.exec(celda.inner) || [])[1]);
        if (ss[idx] !== undefined) poner2(r, col, ss[idx]);
      }
    });
  });
  const lub = lubs023;
  const inv = datos.inventario;
  const totCh = datos.totales.chumaceras; const totCo = datos.totales.coronas;
  const diasConReporte = dias.filter((d) => porDia.has(d)).length || 7;
  /* Encabezados de la hoja 2: la plantilla trae «SUGARPRESS 46k»
   * fijo en B2/H2 y sin unidad en Q/R/S/T, «Gr/ton» en U/V. Se
   * pone el lubricante real de cada aplicación con su unidad:
   * BR en litros (promedio litros/día, rendimiento litros/ton),
   * el demás en kg (promedio kg/día, rendimiento Gr/ton). La
   * existencia E/K sigue en tambos, anotado el tambo BR de
   * 200 litros. */
  const nombreHoja2 = (l) => ({ '46K': 'SUGARPRESS 46K', Viscopren: 'VISCOPREN NTX',
    BR25000: 'BR 25000' }[l] || l || '');
  const tituloAp = (sistema) => (lub[sistema]
    ? `${nombreHoja2(lub[sistema])} ${sistema.toUpperCase()} (${repUnidad(lub[sistema])})`
    : `${sistema.toUpperCase()} (sin lubricante LAAPSA)`);
  poner2(2, 'B', tituloAp('chumaceras'));
  poner2(2, 'H', tituloAp('coronas'));
  const texto3 = (col) => (valores2.get(3) && valores2.get(3).get(col)) || '';
  const enc2 = (col, texto) => { if (texto3(col) && texto) poner2(3, col, texto); };
  enc2('E', repEsBR(lub.chumaceras)
    ? `${texto3('E')} (tambos de ${REP_LITROS_TAMBO_BR} litros)` : `${texto3('E')} (tambos)`);
  enc2('K', repEsBR(lub.coronas)
    ? `${texto3('K')} (tambos de ${REP_LITROS_TAMBO_BR} litros)` : `${texto3('K')} (tambos)`);
  enc2('Q', `${texto3('Q')} (${repUnidad(lub.chumaceras)}/día)`);
  enc2('R', `${texto3('R')} (${repUnidad(lub.coronas)}/día)`);
  enc2('S', `${texto3('S')} (${repUnidad(lub.chumaceras)})`);
  enc2('T', `${texto3('T')} (${repUnidad(lub.coronas)})`);
  if (repEsBR(lub.chumaceras)) enc2('U', 'Rendimiento litros/ton chumaceras');
  if (repEsBR(lub.coronas)) enc2('V', 'Rendimiento litros/ton coronas');
  poner2(4, 'B', repFechaSerial(datos.semana.sabado));
  if (inv && lub.chumaceras && inv[lub.chumaceras] != null) poner2(4, 'E', inv[lub.chumaceras]);
  poner2(4, 'H', repFechaSerial(datos.semana.sabado));
  if (inv && lub.coronas && inv[lub.coronas] != null) poner2(4, 'K', inv[lub.coronas]);
  poner2(4, 'N', datos.numeroSemana || 1);
  poner2(4, 'O', diasConReporte);
  /* Totales de la semana en la unidad visible; el promedio Q/R
   * es el total de la semana entre los días de la semana con
   * consumo (datos.diasConReporte), NO entre O4, que son los
   * días acumulados de zafra (Kevin 21/12/2026: el promedio
   * salía bajo). El rendimiento U/V solo calcula si hay caña
   * molida en P (la app no la captura): BR litros/ton =
   * total/P, demás Gr/ton = total/P×1000, como la fórmula
   * original de la plantilla. */
  const diasSemanaConsumo = datos.diasConReporte || 7;
  if (totCh !== null) {
    poner2(4, 'S', repVisibleRedondeado(totCh, lub.chumaceras));
    poner2(4, 'Q', { formula: `S4/${diasSemanaConsumo}` });
    poner2(4, 'U', { formula: repEsBR(lub.chumaceras)
      ? 'IF(P4="","",S4/P4)' : 'IF(P4="","",(S4/P4)*1000)' });
  }
  if (totCo !== null) {
    poner2(4, 'T', repVisibleRedondeado(totCo, lub.coronas));
    poner2(4, 'R', { formula: `T4/${diasSemanaConsumo}` });
    poner2(4, 'V', { formula: repEsBR(lub.coronas)
      ? 'IF(P4="","",T4/P4)' : 'IF(P4="","",(T4/P4)*1000)' });
  }
  archivos.set('xl/worksheets/sheet2.xml',
    enc.encode(repRecortarMergesYCF(repReconstruirHoja(xml2, filas2, valores2, 17), 17)));
  /* Hoja «Apertura valvulas» (calculadora de medición de la
   * plantilla): G11 dice «Consumo en kg de medicion» y las
   * fórmulas G12/G14 (chumaceras) y G16 (coronas) multiplican
   * por densidad 0.9. Para la aplicación BR la fórmula va sin
   * densidad (volumen = litros) y el encabezado lo anota. */
  if ((repEsBR(lub.chumaceras) || repEsBR(lub.coronas)) &&
      archivos.has('xl/worksheets/sheet3.xml')) {
    let xml3 = dec.decode(archivos.get('xl/worksheets/sheet3.xml'));
    const unidadAp = (sistema) => `${sistema} ${repUnidad(lub[sistema])}`;
    const encG11 = (repEsBR(lub.chumaceras) && repEsBR(lub.coronas))
      ? 'Consumo en litros de medicion'
      : `Consumo de medicion (${unidadAp('chumaceras')} / ${unidadAp('coronas')})`;
    xml3 = xml3.replace(/<c r="G11"([^>]*?) t="s"><v>\d+<\/v><\/c>/,
      (todo, attrs) => `<c r="G11"${attrs} t="inlineStr"><is><t xml:space="preserve">${repEscXml(encG11)}</t></is></c>`);
    const sinDensidad = (xml, celdas) => celdas.reduce((salida, ref) =>
      salida.replace(new RegExp(`(<c r="${ref}"[^>]*><f>[^<]*?)\\*0\\.9`),
        '$1'), xml);
    if (repEsBR(lub.chumaceras)) xml3 = sinDensidad(xml3, ['G12', 'G14']);
    if (repEsBR(lub.coronas)) xml3 = sinDensidad(xml3, ['G16']);
    archivos.set('xl/worksheets/sheet3.xml', enc.encode(xml3));
  }
  repQuitarCalcChain(archivos);
  return repZipEscribir(archivos);
}

/* ---------- FOR-024 ---------- */
/* La plantilla trae fotos de ejemplo con recuadro negro en la
 * evidencia fotográfica (grupos de dibujo en D/F/H): esos dibujos
 * se quitan y en su lugar se incrusta la fotografía real de cada
 * hallazgo en la columna D «Evidencia fotográfica del hallazgo»
 * (y la del cierre en H), Kevin 22/12/2026. Se conserva el cuadro
 * de texto «FOR-024» de A1. */
function repLimpiarEvidencia024(archivos, dec, enc) {
  const nombreDibujo = 'xl/drawings/drawing1.xml';
  if (!archivos.has(nombreDibujo)) return;
  const dibujo = dec.decode(archivos.get(nombreDibujo));
  const embedsQuitados = new Set();
  const limpio = dibujo.replace(/<xdr:twoCellAnchor>[\s\S]*?<\/xdr:twoCellAnchor>/g,
    (ancla) => {
      const col = Number((/<xdr:from>\s*<xdr:col>(\d+)<\/xdr:col>/.exec(ancla) || [])[1]);
      const esEvidencia = [3, 5, 7].includes(col) || /<xdr:(?:pic|grpSp)\b/.test(ancla);
      if (!esEvidencia) return ancla;
      [...ancla.matchAll(/r:embed="([^"]+)"/g)].forEach((m) => embedsQuitados.add(m[1]));
      return '';
    });
  archivos.set(nombreDibujo, enc.encode(limpio));
  const nombreRels = 'xl/drawings/_rels/drawing1.xml.rels';
  if (!embedsQuitados.size || !archivos.has(nombreRels)) return;
  let rels = dec.decode(archivos.get(nombreRels));
  rels = rels.replace(/<Relationship\b[^>]*\/>/g, (rel) => {
    const id = (/\bId="([^"]+)"/.exec(rel) || [])[1];
    if (!embedsQuitados.has(id)) return rel;
    const destino = (/\bTarget="([^"]+)"/.exec(rel) || [])[1] || '';
    const ruta = destino.replace(/^\.\.\//, 'xl/');
    if (ruta.startsWith('xl/media/')) archivos.delete(ruta);
    return '';
  });
  archivos.set(nombreRels, enc.encode(rels));
}
/* Dimensiones de una foto JPEG/PNG desde sus bytes (para encajarla
 * en la celda sin deformarla); null si no se reconoce. */
function repFotoDimensiones(bytes) {
  try {
    if (bytes.length > 24 && bytes[0] === 0x89 && bytes[1] === 0x50) {
      const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      return { w: dv.getUint32(16), h: dv.getUint32(20) };
    }
    if (bytes[0] === 0xff && bytes[1] === 0xd8) {
      let i = 2;
      while (i + 9 < bytes.length) {
        if (bytes[i] !== 0xff) { i++; continue; }
        const marcador = bytes[i + 1];
        const largo = (bytes[i + 2] << 8) + bytes[i + 3];
        if (marcador >= 0xc0 && marcador <= 0xcf && marcador !== 0xc4 && marcador !== 0xc8 && marcador !== 0xcc) {
          return { h: (bytes[i + 5] << 8) + bytes[i + 6], w: (bytes[i + 7] << 8) + bytes[i + 8] };
        }
        i += 2 + largo;
      }
    }
  } catch (e) { /* sin dimensiones: se llena la celda */ }
  return null;
}
/* Ancla de imagen dentro del bloque de 3 filas del hallazgo
 * (filas base..base+2, 1-based), columna col (0-based: D=3, H=7).
 * La columna D/H mide 30.66 (≈220 px) y el bloque ≈130 pt de
 * alto; la foto se encaja centrada conservando su proporción. */
function repAnclaFoto024(col, base, id, nombre, rId, bytes) {
  const EMU_POR_PX = 9525;
  const celdaW = 220 * EMU_POR_PX;
  const filasPt = [14.55, 14.55, 100.95];
  const celdaH = Math.round(filasPt.reduce((a, b) => a + b, 0) * 12700);
  const dim = repFotoDimensiones(bytes);
  let w = celdaW - 4 * EMU_POR_PX; let h = celdaH - 4 * EMU_POR_PX;
  if (dim && dim.w > 0 && dim.h > 0) {
    const escala = Math.min(w / dim.w, h / dim.h);
    w = Math.round(dim.w * escala); h = Math.round(dim.h * escala);
  }
  const x0 = Math.round((celdaW - w) / 2);
  const y0 = Math.round((celdaH - h) / 2);
  const filaDe = (y) => {
    let resto = y;
    for (let k = 0; k < 3; k++) {
      const alto = Math.round(filasPt[k] * 12700);
      if (resto < alto || k === 2) return { fila: base - 1 + k, off: Math.min(resto, alto) };
      resto -= alto;
    }
    return { fila: base + 1, off: 0 };
  };
  const desde = filaDe(y0); const hasta = filaDe(y0 + h);
  return `<xdr:twoCellAnchor editAs="oneCell">`
    + `<xdr:from><xdr:col>${col}</xdr:col><xdr:colOff>${x0}</xdr:colOff>`
    + `<xdr:row>${desde.fila}</xdr:row><xdr:rowOff>${desde.off}</xdr:rowOff></xdr:from>`
    + `<xdr:to><xdr:col>${col}</xdr:col><xdr:colOff>${x0 + w}</xdr:colOff>`
    + `<xdr:row>${hasta.fila}</xdr:row><xdr:rowOff>${hasta.off}</xdr:rowOff></xdr:to>`
    + `<xdr:pic><xdr:nvPicPr><xdr:cNvPr id="${id}" name="${nombre}"/><xdr:cNvPicPr/></xdr:nvPicPr>`
    + `<xdr:blipFill><a:blip xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:embed="${rId}"/>`
    + `<a:stretch><a:fillRect/></a:stretch></xdr:blipFill>`
    + `<xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${w}" cy="${h}"/></a:xfrm>`
    + `<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic>`
    + `<xdr:clientData/></xdr:twoCellAnchor>`;
}


/* Delineado FOR-024 aprobado por Kevin 23/12/2026: mismo formato,
 * contorno azul marino por columna/bloque, filas alternadas de la
 * plantilla, estatus rojo/verde en A y «Abierto» en G si no cierra. */
function repDelineado024(archivos, filas, bloques, hallazgos) {
  const dec = new TextDecoder(); const enc = new TextEncoder();
  let styles = dec.decode(archivos.get('xl/styles.xml'));
  const bordersMatch = /<borders count="(\d+)">([\s\S]*?)<\/borders>/.exec(styles);
  const fontsMatch = /<fonts count="(\d+)"[^>]*>([\s\S]*?)<\/fonts>/.exec(styles);
  const xfsMatch = /<cellXfs count="(\d+)">([\s\S]*?)<\/cellXfs>/.exec(styles);
  if (!bordersMatch || !fontsMatch || !xfsMatch) return;
  let nBorders = Number(bordersMatch[1]); let nFonts = Number(fontsMatch[1]);
  const xfs = [...xfsMatch[2].matchAll(/<xf\b[^>]*\/>|<xf\b[^>]*>[\s\S]*?<\/xf>/g)].map((m) => m[0]);
  const bordeCache = new Map(); const nuevosBordes = [];
  const lado = (nombre, tipo) => tipo
    ? `<${nombre} style="${tipo}"><color rgb="FF${tipo === 'medium' ? '1F4E78' : 'B4C6D8'}"/></${nombre}>`
    : `<${nombre}/>`;
  const bordeId = (l, r, t, b) => {
    const clave = [l, r, t, b].join('|');
    if (!bordeCache.has(clave)) {
      bordeCache.set(clave, nBorders++);
      nuevosBordes.push(`<border>${lado('left', l)}${lado('right', r)}${lado('top', t)}${lado('bottom', b)}<diagonal/></border>`);
    }
    return bordeCache.get(clave);
  };
  const fuenteCache = new Map(); const nuevasFuentes = [];
  const fuenteId = (color) => {
    if (!fuenteCache.has(color)) {
      fuenteCache.set(color, nFonts++);
      nuevasFuentes.push(`<font><b/><sz val="11"/><color rgb="FF${color}"/><name val="Calibri"/></font>`);
    }
    return fuenteCache.get(color);
  };
  const xfCache = new Map(); const nuevosXfs = [];
  const estilo = (sOriginal, bid, colorFuente) => {
    const base = Number(sOriginal) || 0;
    const clave = `${base}|${bid}|${colorFuente || ''}`;
    if (!xfCache.has(clave)) {
      let xf = xfs[base] || xfs[0];
      xf = /borderId="\d+"/.test(xf) ? xf.replace(/borderId="\d+"/, `borderId="${bid}"`)
        : xf.replace(/<xf\b/, `<xf borderId="${bid}"`);
      xf = /applyBorder="[^"]*"/.test(xf) ? xf.replace(/applyBorder="[^"]*"/, 'applyBorder="1"')
        : xf.replace(/<xf\b/, '<xf applyBorder="1"');
      if (colorFuente) {
        xf = /fontId="\d+"/.test(xf) ? xf.replace(/fontId="\d+"/, `fontId="${fuenteId(colorFuente)}"`)
          : xf.replace(/<xf\b/, `<xf fontId="${fuenteId(colorFuente)}"`);
        xf = /applyFont="[^"]*"/.test(xf) ? xf.replace(/applyFont="[^"]*"/, 'applyFont="1"')
          : xf.replace(/<xf\b/, '<xf applyFont="1"');
      }
      xfCache.set(clave, xfs.length + nuevosXfs.length);
      nuevosXfs.push(xf);
    }
    return String(xfCache.get(clave));
  };
  const aplicarFila = (r, esPrimera, esUltima, hallazgo) => {
    const fila = filas.get(r); if (!fila) return;
    ['A','B','C','D','E','F','G','H'].forEach((col) => {
      if (!fila.celdas.has(col)) fila.celdas.set(col, { s: null, t: null, inner: '' });
      const celda = fila.celdas.get(col);
      const bid = bordeId('medium', 'medium', esPrimera ? 'medium' : 'thin', esUltima ? 'medium' : 'thin');
      const color = col === 'G' && hallazgo ? (hallazgo.closure_date ? '388E3C' : 'C00000') : null;
      celda.s = estilo(celda.s, bid, color);
    });
  };
  aplicarFila(1, true, true, null);
  for (let i = 0; i < bloques; i++) {
    for (let k = 0; k < 3; k++) aplicarFila(2 + i * 3 + k, k === 0, k === 2, hallazgos[i]);
  }
  styles = styles.replace(/<borders count="\d+">([\s\S]*?)<\/borders>/,
    `<borders count="${nBorders}">$1${nuevosBordes.join('')}</borders>`);
  styles = styles.replace(/<fonts count="\d+"([^>]*)>([\s\S]*?)<\/fonts>/,
    `<fonts count="${nFonts}"$1>$2${nuevasFuentes.join('')}</fonts>`);
  styles = styles.replace(/<cellXfs count="\d+">([\s\S]*?)<\/cellXfs>/,
    `<cellXfs count="${xfs.length + nuevosXfs.length}">$1${nuevosXfs.join('')}</cellXfs>`);
  archivos.set('xl/styles.xml', enc.encode(styles));
}
async function repGenerar024(plantilla, datos) {
  const archivos = await repZipLeer(plantilla);
  const dec = new TextDecoder(); const enc = new TextEncoder();
  const ssXml = dec.decode(archivos.get('xl/sharedStrings.xml'));
  const ss = [...ssXml.matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) =>
    [...m[1].matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map((t) => t[1]).join(''));
  const xml = dec.decode(archivos.get('xl/worksheets/sheet1.xml'));
  const filas = repParseHoja(xml);
  const valores = new Map();
  const poner = (r, col, v) => {
    if (!valores.has(r)) valores.set(r, new Map());
    valores.get(r).set(col, v);
  };
  const fila1 = filas.get(1);
  if (fila1) fila1.celdas.forEach((celda, col) => {
    if (celda.t === 's') {
      const idx = Number((/<v>(\d+)<\/v>/.exec(celda.inner) || [])[1]);
      if (ss[idx] !== undefined) poner(1, col, ss[idx]);
    }
  });
  /* FOR-024 (Kevin 21/12/2026): solo contaminación, problemas
   * mecánicos o mal funcionamientos críticos; nunca lubricación
   * manual ni notas menores. En entradas mixtas se conserva el
   * problema mayor y se omite la mención manual al imprimir. */
  const esManual024 = (a) => /lubricaci[oó]n manual|se lubric[oó] manual|manual(?:mente)?\s+(?:chumacera|corona)/i
    .test(`${a.title || ''} ${a.description || ''}`);
  const esMayor024 = (a) => /contaminaci[oó]n|mec[aá]nic|cr[ií]tic|tapad|obstruid|roto|rota|quebrad|capad|degollad|rompi|fuga|desgaste|calentamiento|golpeteo|vibraci[oó]n|sin lubricaci[oó]n|no lubrica|enfriamiento|deficiencia|falla|da[ñn]o|fisura|deformaci[oó]n|holgura|backlash|brincoteo/i
    .test(`${a.title || ''} ${a.description || ''}`);
  const hallazgos = [...datos.anomalies]
    .filter((a) => esMayor024(a))
    .map((a) => esManual024(a) && esMayor024(a)
      ? { ...a, description: String(a.description || '').replace(/[^.]*lubricaci[oó]n manual[^.]*\.?/gi, '').trim() }
      : a)
    .sort((a, b) =>
    String(a.anomaly_date || '').localeCompare(String(b.anomaly_date || '')) ||
    String(a.created_at || '').localeCompare(String(b.created_at || '')));
  /* Bloque de 3 filas por hallazgo, como la plantilla. Si hay más
   * hallazgos que bloques, se clonan filas/estilos del primer bloque. */
  const bloquesPlantilla = Math.max(1, Math.floor((Math.max(...filas.keys()) - 1) / 3));
  const bloques = Math.max(bloquesPlantilla, hallazgos.length, 1);
  for (let i = bloquesPlantilla; i < bloques; i++) {
    for (let k = 0; k < 3; k++) {
      const origen = filas.get(2 + k);
      if (origen) filas.set(2 + i * 3 + k, {
        attrs: origen.attrs.replace(/\br="\d+"/, ` r="${2 + i * 3 + k}"`),
        // Copia por fila: el color de estatus de A cambia por bloque.
        celdas: new Map([...origen.celdas].map(([col, celda]) => [col, { ...celda }])),
      });
    }
  }
  /* El FOR-024 no trae consumos generados; si el texto de un
   * hallazgo menciona el consumo de una aplicación BR en kg,
   * sale en litros (Kevin, 21/12/2026). */
  const lubs024 = repLubricantes(datos);
  hallazgos.forEach((a, i) => {
    const base = 2 + i * 3;
    poner(base, 'A', i + 1);
    if (a.anomaly_date) poner(base, 'B', repFechaSerial(String(a.anomaly_date).slice(0, 10)));
    /* Solo texto del técnico: sin notas [Kara:]/[dudoso] ni
     * procedencia (Kevin 28/12/2026), igual que FOR-023/025. */
    const cierreLimpio = a.status === 'cerrada' && a.closure_notes
      ? repLimpiarTextoTecnico(a.closure_notes) : '';
    poner(base, 'C', repTextoUnidadVisible(
      [repLimpiarTextoTecnico(a.title), repLimpiarTextoTecnico(a.description),
        cierreLimpio ? `Cierre: ${cierreLimpio}` : null,
      ].filter(Boolean).join(' '), lubs024));
    if (a.responsible) poner(base, 'E', a.responsible);
    if (a.status === 'cerrada' && a.closure_date) {
      poner(base, 'G', repFechaSerial(String(a.closure_date).slice(0, 10)));
    } else {
      poner(base, 'G', 'Abierto');
    }
    /* D = evidencia fotográfica del hallazgo y H = del cierre:
     * las fotos se incrustan abajo como imágenes del dibujo. */
  });
  /* Primera columna = estatus del bloque completo (Kevin
   * 20/12/2026): rojo si sigue abierto (sin fecha de cierre),
   * verde si ya se cerró (con fecha de cierre) y blanco mientras
   * el bloque no tenga hallazgo escrito. Estilos de la plantilla:
   * blanco 7/8, rojo 9/10, verde 21/22 (primera fila / resto). */
  for (let i = 0; i < bloques; i++) {
    const a = hallazgos[i];
    const estilos = !a ? ['7', '8'] : (a.closure_date ? ['21', '22'] : ['9', '10']);
    for (let k = 0; k < 3; k++) {
      const fila = filas.get(2 + i * 3 + k);
      if (!fila) continue;
      if (!fila.celdas.has('A')) fila.celdas.set('A', { s: null, t: null, inner: '' });
      fila.celdas.get('A').s = estilos[k === 0 ? 0 : 1];
    }
  }
  repDelineado024(archivos, filas, bloques, hallazgos);
  const filaMax = 1 + bloques * 3;
  let nueva = repReconstruirHoja(xml, filas, valores, filaMax);
  // Merges: un bloque B..H por hallazgo (3 filas), como la plantilla.
  const merges = [];
  for (let i = 0; i < bloques; i++) {
    const b = 2 + i * 3;
    ['B', 'C', 'D', 'E', 'F', 'G', 'H'].forEach((col) =>
      merges.push(`<mergeCell ref="${col}${b}:${col}${b + 2}"/>`));
  }
  nueva = nueva.replace(/<mergeCells count="\d+">[\s\S]*?<\/mergeCells>/,
    `<mergeCells count="${merges.length}">${merges.join('')}</mergeCells>`);
  if (!/<mergeCells/.test(nueva)) {
    nueva = nueva.replace('</sheetData>',
      `</sheetData><mergeCells count="${merges.length}">${merges.join('')}</mergeCells>`);
  }
  archivos.set('xl/worksheets/sheet1.xml', enc.encode(nueva));
  repLimpiarEvidencia024(archivos, dec, enc);
  /* Fotografías reales: D (hallazgo) y H (cierre), una por bloque. */
  const fotos024 = [];
  hallazgos.forEach((a, i) => {
    if (a._fotoHallazgo && a._fotoHallazgo.bytes) {
      fotos024.push({ col: 3, base: 2 + i * 3, foto: a._fotoHallazgo, nombre: `Evidencia hallazgo ${i + 1}` });
    }
    if (a._fotoCierre && a._fotoCierre.bytes) {
      fotos024.push({ col: 7, base: 2 + i * 3, foto: a._fotoCierre, nombre: `Evidencia cierre ${i + 1}` });
    }
  });
  if (fotos024.length && archivos.has('xl/drawings/drawing1.xml')) {
    let dibujo = dec.decode(archivos.get('xl/drawings/drawing1.xml'));
    const nombreRels = 'xl/drawings/_rels/drawing1.xml.rels';
    let rels = archivos.has(nombreRels) ? dec.decode(archivos.get(nombreRels)) : '';
    const idsUsados = new Set([...rels.matchAll(/\bId="rId(\d+)"/g)].map((m) => Number(m[1])));
    let siguienteRId = 1;
    const anclas = fotos024.map((f, i) => {
      while (idsUsados.has(siguienteRId)) siguienteRId++;
      const rId = `rId${siguienteRId++}`;
      const ext = f.foto.ext === 'png' ? 'png' : 'jpeg';
      const media = `xl/media/evidencia${i + 1}.${ext}`;
      archivos.set(media, f.foto.bytes);
      rels = rels.replace('</Relationships>',
        `<Relationship Id="${rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/evidencia${i + 1}.${ext}"/></Relationships>`);
      return repAnclaFoto024(f.col, f.base, 100 + i, f.nombre, rId, f.foto.bytes);
    }).join('');
    dibujo = dibujo.replace('</xdr:wsDr>', `${anclas}</xdr:wsDr>`);
    archivos.set('xl/drawings/drawing1.xml', enc.encode(dibujo));
    if (rels) archivos.set(nombreRels, enc.encode(rels));
  }
  repQuitarCalcChain(archivos);
  return repZipEscribir(archivos);
}

/* ---------- gráfica FOR-025 por ingenio ---------- */
/* Series de la gráfica, 27 puntos (Pruebas + Sem 1..26), null =
 * en blanco (sin dato), como la tabla de la captura. En tambos,
 * salvo la aplicación BR25000, que va en litros/semana (Kevin,
 * 21/12/2026: el BR siempre en litros; tambo BR = 200 litros):
 * - Zafra actual: tambosPorSemana del ingenio (captures/tank_logs
 *   fusionados en repDatosIngenio); semanas sin dato o futuras
 *   quedan en blanco y la línea se detiene. BR: tambos × 200.
 * - Parámetro: programa del Compendio (incremento semanal kg de
 *   PROGRAMA_SEMANAL ÷ kg/tambo del lubricante), con el
 *   asentamiento de las primeras semanas. BR: kg/semana ÷ 0.892
 *   = litros/semana. Pruebas no trae programa en el Compendio:
 *   en blanco. Sin programa (Santa Rosalía, San Nicolás,
 *   Pedernales, aplicación no lubricada): todo en blanco, no se
 *   inventa.
 * - Zafra anterior 25-26: reportes finales de Drive
 *   (zafra-anterior.js); sin reporte final semanal, en blanco.
 *   BR: tambos × 200 (hoy ningún ingenio BR trae serie anterior). */
function repProgramaCompendio(ingenioNorm, sistema) {
  if (typeof PROGRAMA_SEMANAL === 'undefined' ||
      typeof compProgramaSemana !== 'function') return null;
  /* Parámetro por tándem (Tala A 35/17.6, B 23.3/11.7 kg/día,
   * Kevin): primero el nombre completo. Quitar «tándem b» dejaba
   * la clave «tala», que no existe en PROGRAMA_SEMANAL, y la
   * gráfica salía sin parámetro aunque sí estaba registrado. */
  const porTandem = typeof PROGRAMA_TANDEM_KG_DIA !== 'undefined'
    ? PROGRAMA_TANDEM_KG_DIA[String(ingenioNorm || '')] : null;
  if (porTandem && porTandem[sistema] != null) {
    return { [sistema]: { semanas: [], kgDia: porTandem[sistema] } };
  }
  const completo = PROGRAMA_SEMANAL[String(ingenioNorm || '')];
  if (completo && completo[sistema]) return completo;
  const base = String(ingenioNorm || '').replace(/\s+(?:tandem\s+)?[ab]$/, '');
  const prog = PROGRAMA_SEMANAL[base];
  if (!prog || !prog[sistema]) return null;
  return prog;
}
function repSeriesGrafica(datos, sistema) {
  const lub = repLubricantes(datos)[sistema] || null;
  const esBR = repEsBR(lub);
  const kgTambo = REP_KG_TAMBO[lub] || 180;
  /* Tambos internos -> litros/semana si BR; tambos si no. */
  const deTambos = (v) => (v === null || v === undefined ? null
    : (esBR ? Math.round(v * REP_LITROS_TAMBO_BR * 10) / 10 : v));
  const actualCruda = (datos.tambosPorSemana && datos.tambosPorSemana[sistema]) || [];
  const actual = Array.from({ length: 27 }, (_, i) => deTambos(actualCruda[i]));
  const prog = lub ? repProgramaCompendio(datos.ingenioNorm, sistema) : null;
  const parametro = Array.from({ length: 27 }, (_, i) => {
    if (!prog || i === 0) return null; // Pruebas: sin programa
    const kg = compProgramaSemana(prog, sistema, i);
    if (kg === null) return null;
    return esBR
      ? Math.round(repKgAVisible(kg, lub) * 10) / 10 // litros/semana
      : Math.round((kg / kgTambo) * 100) / 100; // tambos/semana
  });
  const baseAnterior = String(datos.ingenioNorm || '')
    .replace(/\s+(?:tandem\s+)?[ab]$/, '');
  const datosAnterior = typeof ZAFRA_ANTERIOR_25_26 !== 'undefined'
    ? ZAFRA_ANTERIOR_25_26[baseAnterior] : null;
  const anteriorCruda = (datosAnterior && datosAnterior[sistema]) || [];
  const anterior = Array.from({ length: 27 }, (_, i) => deTambos(anteriorCruda[i]));
  return { sistema, lub, esBR, kgTambo, actual, parametro, anterior,
    sinPrograma: !prog };
}
function repFmtTambos(v) {
  if (v === null || v === undefined) return '';
  return String(Math.round(v * 100) / 100);
}
/* SVG de la gráfica en el formato oscuro de la captura original
 * (2667×805: la zona oscura de la captura 16:9, sin la franja
 * azul): título, nota de tambores a la izquierda, líneas zafra
 * actual (azul) / parámetro (ámbar) / zafra anterior (cian),
 * categorías Pruebas + Sem 1..26 y tabla de datos integrada. */
function repGraficaSvg(datos, serie) {
  const W = 2667, H = 805;
  /* Aplicación BR: la gráfica va en litros/semana y el título lo
   * dice; la demás en tambos, como la captura original. */
  const titulo = (serie.sistema === 'chumaceras' ? 'Chumaceras' : 'Coronas') +
    (serie.esBR ? ' (litros/semana)' : '');
  const nombreNota = { '46K': '46-k CS', Viscopren: 'Viscopren NTX',
    BR25000: 'BR 25000' }[serie.lub] || serie.lub || '';
  const nota = !serie.lub
    ? ['LAAPSA no lubrica', 'esta aplicación', 'en este ingenio.']
    : serie.esBR
      ? ['El consumo esta', 'representado en', 'litros de', `${nombreNota}.`]
      : ['El consumo esta', 'representado en',
         `tambores de ${serie.kgTambo} kg`, `de ${nombreNota}.`];
  const fmtValor = serie.esBR
    ? (v) => (v === null || v === undefined ? '' : v.toFixed(1))
    : repFmtTambos;
  const colX0 = 470, colW = (W - colX0) / 27;
  const x = (i) => colX0 + colW * (i + 0.5);
  const plotTop = 105, plotBottom = 425;
  const valores = [...serie.actual, ...serie.parametro, ...serie.anterior]
    .filter((v) => v !== null && v !== undefined);
  const maxVal = valores.length ? Math.max(...valores) : 1;
  const pasos = [0.5, 1, 2, 2.5, 5, 10, 20, 50, 100, 200, 250, 500, 1000];
  const paso = pasos.find((p) => Math.ceil(maxVal / p) <= 9) || 50;
  let yMax = Math.ceil(maxVal / paso) * paso;
  if (yMax <= maxVal) yMax += paso;
  const y = (v) => plotBottom - (v / yMax) * (plotBottom - plotTop);
  const escT = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const linea = (vals, color) => {
    let d = '', enTrazo = false, puntos = '';
    vals.forEach((v, i) => {
      if (v === null || v === undefined) { enTrazo = false; return; }
      d += `${enTrazo ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)} `;
      enTrazo = true;
      /* Sin marcadores, como la captura; punto solo si es un dato
       * aislado (vecinos en blanco) para que no desaparezca. */
      if ((vals[i - 1] === null || vals[i - 1] === undefined) &&
          (vals[i + 1] === null || vals[i + 1] === undefined)) {
        puntos += `<circle cx="${x(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="5" fill="${color}"/>`;
      }
    });
    return (d ? `<path d="${d}" fill="none" stroke="${color}" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"/>` : '') + puntos;
  };
  let grid = '';
  for (let v = 0; v <= yMax + 1e-9; v += paso) {
    const yy = y(v);
    grid += `<line x1="${colX0}" y1="${yy.toFixed(1)}" x2="${W - 15}" y2="${yy.toFixed(1)}" stroke="#8a8a8a" stroke-opacity="0.45" stroke-width="1.5"/>` +
      `<text x="${colX0 - 18}" y="${(yy + 12).toFixed(1)}" text-anchor="end" font-size="36" fill="#f2f2f2">${repFmtTambos(Math.round(v * 100) / 100)}</text>`;
  }
  let cats = '';
  for (let i = 0; i < 27; i++) {
    const lineas = i === 0 ? ['Prue', 'bas'] : ['Sem', String(i)];
    cats += `<text x="${x(i).toFixed(1)}" y="462" text-anchor="middle" font-size="33" fill="#f2f2f2">${lineas[0]}</text>` +
      `<text x="${x(i).toFixed(1)}" y="500" text-anchor="middle" font-size="33" fill="#f2f2f2">${lineas[1]}</text>`;
  }
  const filas = [
    { nombre: 'Zafra actual 2026-2027', color: '#1f77d4', vals: serie.actual },
    { nombre: 'Parametro', color: '#ffc000', vals: serie.parametro },
    { nombre: 'Zafra anterior', color: '#00d5e8', vals: serie.anterior },
  ];
  const tablaTop = 520, filaH = (H - tablaTop) / 3;
  let tabla = `<rect x="8" y="${tablaTop}" width="${W - 16}" height="${H - tablaTop - 4}" fill="none" stroke="#9a9a9a" stroke-width="2"/>`;
  filas.forEach((fila, r) => {
    const yTop = tablaTop + r * filaH, yMid = yTop + filaH / 2;
    if (r > 0) tabla += `<line x1="8" y1="${yTop}" x2="${W - 8}" y2="${yTop}" stroke="#9a9a9a" stroke-width="2"/>`;
    tabla += `<line x1="45" y1="${yMid}" x2="125" y2="${yMid}" stroke="${fila.color}" stroke-width="6"/>` +
      `<text x="145" y="${yMid + 10}" font-size="27" fill="#f2f2f2">${escT(fila.nombre)}</text>`;
    for (let i = 0; i < 27; i++) {
      const cx = colX0 + colW * i;
      tabla += `<line x1="${cx.toFixed(1)}" y1="${tablaTop}" x2="${cx.toFixed(1)}" y2="${H - 4}" stroke="#7a7a7a" stroke-width="1.5"/>`;
      const v = fila.vals[i];
      if (v !== null && v !== undefined) {
        tabla += `<text x="${x(i).toFixed(1)}" y="${yMid + 12}" text-anchor="middle" font-size="34" fill="#f2f2f2">${fmtValor(v)}</text>`;
      }
    }
  });
  /* Notas de aplicación manual: son de Tres Valles (molino 6/1);
   * no se ponen en otro ingenio. */
  const notasDerecha = (datos.ingenioNorm === 'tres valles' && serie.sistema === 'chumaceras')
    ? `<text x="${W - 40}" y="150" text-anchor="end" font-size="34" fill="#e8e8e8">Por aplicación manual a la</text>` +
      `<text x="${W - 40}" y="195" text-anchor="end" font-size="34" fill="#e8e8e8">chumacera bagacera Molino 6</text>` +
      `<text x="${W - 40}" y="275" text-anchor="end" font-size="34" fill="#e8e8e8">Por aplicación manual en 4ta maza</text>` +
      `<text x="${W - 40}" y="320" text-anchor="end" font-size="34" fill="#e8e8e8">lado corona del Molino 1</text>`
    : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="Arial, Helvetica, sans-serif">` +
    `<defs><linearGradient id="fondo" x1="0" y1="0" x2="0" y2="1">` +
    `<stop offset="0" stop-color="#3d3d3d"/><stop offset="1" stop-color="#1b1b1b"/>` +
    `</linearGradient></defs>` +
    `<rect width="${W}" height="${H}" fill="url(#fondo)"/>` +
    `<text x="${(colX0 + W) / 2}" y="62" text-anchor="middle" font-size="56" fill="#f2f2f2">${titulo}</text>` +
    nota.map((l, i) => `<text x="28" y="${140 + i * 56}" font-size="39" fill="#ffffff">${escT(l)}</text>`).join('') +
    notasDerecha + grid +
    linea(serie.parametro, '#ffc000') +
    linea(serie.anterior, '#00d5e8') +
    linea(serie.actual, '#1f77d4') +
    `<line x1="${colX0}" y1="${plotBottom}" x2="${W - 15}" y2="${plotBottom}" stroke="#d9d9d9" stroke-width="2"/>` +
    cats + tabla + `</svg>`;
}
/* Renderiza el SVG a PNG (la «captura» que se coloca en el
 * reporte) en el navegador. En pruebas se puede inyectar el PNG
 * ya renderizado vía datos.graficasPng[sistema]. */
async function repGraficaPng(datos, serie) {
  if (datos.graficasPng && datos.graficasPng[serie.sistema]) {
    return datos.graficasPng[serie.sistema];
  }
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    throw new Error('No se pudo renderizar la gráfica FOR-025 (sin canvas).');
  }
  const svg = repGraficaSvg(datos, serie);
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
  try {
    const img = await new Promise((resolve, reject) => {
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = () => reject(new Error('No se pudo renderizar la gráfica FOR-025.'));
      im.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = 2667; canvas.height = 805;
    canvas.getContext('2d').drawImage(img, 0, 0, 2667, 805);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('No se pudo renderizar la gráfica FOR-025.');
    return new Uint8Array(await blob.arrayBuffer());
  } finally {
    URL.revokeObjectURL(url);
  }
}

/* ---------- FOR-025 ---------- */
function repReemplazarTextoDocx(xml, reemplazos) {
  /* Reemplaza el texto completo de párrafos cuyo texto coincide con
   * una clave (regex), conservando el primer run y su formato. */
  return xml.replace(/<w:p\b[^>]*>[\s\S]*?<\/w:p>/g, (parrafo) => {
    const textos = [...parrafo.matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)].map((m) => m[1]);
    const completo = textos.join('');
    for (const [patron, nuevo] of reemplazos) {
      if (patron.test(completo)) {
        let primero = true;
        return parrafo.replace(/<w:t([^>]*)>[^<]*<\/w:t>/g, (todo, attrs) => {
          if (primero) { primero = false; return `<w:t${attrs}>${repEscXml(nuevo)}</w:t>`; }
          return `<w:t${attrs}></w:t>`;
        });
      }
    }
    return parrafo;
  });
}
function repSerieChart(xml, indiceSerie, valores) {
  /* Sustituye los <c:v> cacheados de la serie indicada (0=actual). */
  let i = -1;
  return xml.replace(/<c:ser>[\s\S]*?<\/c:ser>/g, (ser) => {
    i++;
    if (i !== indiceSerie) return ser;
    return ser.replace(/<c:val>[\s\S]*?<\/c:val>/, (val) => {
      let j = -1;
      return val.replace(/<c:v>[^<]*<\/c:v>/g, () => {
        j++;
        return `<c:v>${valores[j] !== undefined ? valores[j] : 0}</c:v>`;
      });
    });
  });
}
async function repGenerar025(plantilla, datos) {
  const archivos = await repZipLeer(plantilla);
  const dec = new TextDecoder(); const enc = new TextEncoder();
  let doc = dec.decode(archivos.get('word/document.xml'));
  const [y, m, d] = datos.semana.sabado.split('-').map(Number);
  const fechaTxt = `${d} de ${REP_MESES[m - 1]} de ${y}`;
  const lub = repLubricantes(datos);
  const nombreLub = repNombreLub;
  const totCh = datos.totales.chumaceras; const totCo = datos.totales.coronas;
  const diasConReporte = datos.diasConReporte || 0;
  /* Totales/promedios internos en kg; la aplicación BR se escribe
   * en litros y litros/día, la demás en kg y kg/día. */
  const prom = (t, sistema) => (t === null || !diasConReporte ? '—'
    : repFmtDiaVisible(t / diasConReporte, lub[sistema]));
  const totalTxt = (t, sistema) => (t === null ? 'sin datos'
    : `${repFmtVisible(t, lub[sistema])}, ${prom(t, sistema)}`);
  /* Parámetro de consumo del programa (Compendio) de la
   * aplicación BR, en litros/día. Sin programa registrado
   * (Santa Rosalía, San Nicolás, Pedernales) no se inventa. */
  const paramBR = ['chumaceras', 'coronas']
    .filter((sistema) => repEsBR(lub[sistema]) &&
      typeof compParametroKgDia === 'function')
    .map((sistema) => {
      const kgDia = compParametroKgDia(
        datos.ingenioNorm || datos.ingenio, sistema, datos.numeroSemana);
      return kgDia === null || kgDia === undefined ? null
        : `parámetro de programa ${sistema} ${repFmtDiaVisible(kgDia, lub[sistema])}`;
    }).filter(Boolean);
  const textoParamBR = paramBR.length ? ` (${paramBR.join('; ')})` : '';
  /* Existencia en sistemas (kg internos) del último Registro del
   * día de la semana, si compendio.js trae el parser; se escribe
   * en la unidad de cada aplicación. Sin dato: se dice así, no
   * quedan las líneas «46k: ... -- kg» de la plantilla. */
  let existSistemas = datos.existenciasSistemasKg || null;
  if (!existSistemas && typeof compSistemasKgPorAplicacion === 'function' &&
      datos.captures && datos.captures.length) {
    const ultima = [...datos.captures].sort((a, b) =>
      String(a.capture_date || '').localeCompare(String(b.capture_date || '')) ||
      String(a.created_at || '').localeCompare(String(b.created_at || ''))).pop();
    if (ultima) {
      existSistemas = compSistemasKgPorAplicacion(
        ultima.notes, datos.ingenioNorm || datos.ingenio);
    }
  }
  const existTxt = (sistema) => {
    const kg = existSistemas ? existSistemas[sistema] : null;
    return kg === null || kg === undefined ? 'sin dato registrado'
      : repFmtVisible(kg, lub[sistema]);
  };
  const lineaExistSistemas =
    `- Chumaceras: ${existTxt('chumaceras')}; coronas: ${existTxt('coronas')} (último reporte de la semana).`;
  const aplicacionTxt = ['chumaceras', 'coronas']
    .filter((sistema) => lub[sistema])
    .map((sistema) => `${nombreLub(lub[sistema])} EN ${sistema.toUpperCase()}`)
    .join(' Y ');
  const usoTxt = ['chumaceras', 'coronas']
    .filter((sistema) => lub[sistema])
    .map((sistema) => `${nombreLub(lub[sistema])} en ${sistema}`)
    .join(' y ');
  const grupo = datos.grupo || repGrupoDeIngenio(datos.ingenioNorm || datos.ingenio);
  /* Resumen de parámetros: ciclos/tiempos del reporte diario del
   * ingenio (hoja 1 arriba a la derecha). Sin captura va «sin
   * parámetro registrado», jamás el texto de Tres Valles. */
  const paramResumen = datos.parametrosResumen || { chumaceras: null, coronas: null };
  const lineaParam = (sistema, etiqueta) => paramResumen[sistema]
    ? `${etiqueta}: Tiempo de lubricación: ${paramResumen[sistema]}.`
    : `${etiqueta}: sin parámetro registrado (aún no arranca o no viene en el reporte diario).`;
  const reemplazos = [
    [/^GRUPO:/i, `GRUPO:  ${grupo}`],
    [/^INGENIO:/, `INGENIO: ${datos.ingenio}`],
    [/^Zafra:/, `Zafra:      ${datos.zafraCorta}`],
    [/de \d{4}\s*$/, `${datos.ingenio}, ${fechaTxt}`],
    [/^APLICACIÓN DE LUBRICANTE/, `APLICACIÓN DE LUBRICANTE ${aplicacionTxt} DE TANDEM DE MOLINOS.`],
    [/^Ingenio .*zafra/i, `Ingenio ${datos.ingenio} zafra ${datos.zafra}. Semana del ${datos.semana.domingo} al ${datos.semana.sabado} (semana ${datos.numeroSemana || '—'}), ${diasConReporte} día(s) con reporte.`],
    [/^Semana \d+ acumulada/, `Semana ${datos.numeroSemana || '—'} (${diasConReporte} días con reporte): chumaceras ${totalTxt(totCh, 'chumaceras')}; coronas ${totalTxt(totCo, 'coronas')}${textoParamBR}.`],
    [/^Semana \d+ acumulada/, ''], // semanas acumuladas viejas de la plantilla: fuera
    [/^- Entradas a almacen/, datos.inventario
      ? `- Existencia en almacén al último reporte: ${Object.entries(datos.inventario).filter(([, v]) => v != null).map(([k, v]) => repEsBR(k)
          ? `${nombreLub(k)} ${v} tambos (${Math.round(v * REP_LITROS_TAMBO_BR * 10) / 10} litros)`
          : `${nombreLub(k)} ${v} tambos`).join(', ')}.`
      : '- Existencia en almacén: sin inventario registrado esta semana.'],
    [/^- Retiros de almacen/, `- Consumo de la semana: chumaceras ${totCh === null ? 'sin datos' : repFmtVisible(totCh, lub.chumaceras)}, coronas ${totCo === null ? 'sin datos' : repFmtVisible(totCo, lub.coronas)}.`],
    [/^- Actualmente se usa/, `- Actualmente se usa ${usoTxt}.`],
    [/^Existencia de lubricante en sistemas/, `Existencia de lubricante en sistemas al ${datos.semana.sabado}:`],
    [/^46k: en tambo de coronas:/i, lineaExistSistemas],
    [/^Chumaceras: Tiempo de lubricación:/, lineaParam('chumaceras', 'Chumaceras')],
    [/^Coronas: Tiempo de lubricación:/, lineaParam('coronas', 'Coronas')],
    /* Kevin (22/12/2026): sin nota explicativa bajo las gráficas
     * en el reporte general. El párrafo de la plantilla se vacía. */
    [/^Se consideran los parámetros/, ''],
    [/^Consumo en pruebas/, ''],
    [/^Consumo pruebas/, ''],
    [/^- Archivo de temperaturas/, '- Archivo de temperaturas con comentarios diarios se anexa en tabla de excel (FOR-023 de la semana).'],
    [/^- El \d+\/\d+ se registró/, datos.tempMaxima
      ? `- Temperatura máxima de la semana: ${datos.tempMaxima} °C.`
      : '- Sin temperaturas registradas esta semana.'],
  ];
  /* Las líneas «Semana N acumulada» de la plantilla son varias: solo
   * la primera se sustituye por la semana actual; las demás se vacían
   * para no repetir ni dejar datos viejos. */
  let semanaVista = 0;
  let existVista = 0;
  doc = doc.replace(/<w:p\b[^>]*>[\s\S]*?<\/w:p>/g, (parrafo) => {
    const completo = [...parrafo.matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)]
      .map((m) => m[1]).join('');
    /* Las 4 líneas «46k: ... -- kg» de existencia en sistemas de
     * la plantilla: la primera se sustituye por la existencia
     * real en la unidad de cada aplicación; las demás se vacían. */
    if (/^46k: en /i.test(completo)) {
      existVista++;
      if (existVista === 1) return parrafo;
      return parrafo.replace(/<w:t([^>]*)>[^<]*<\/w:t>/g, '<w:t$1></w:t>');
    }
    if (!/^Semana \d+ acumulada/.test(completo)) return parrafo;
    semanaVista++;
    if (semanaVista === 1) return parrafo;
    return parrafo.replace(/<w:t([^>]*)>[^<]*<\/w:t>/g, '<w:t$1></w:t>');
  });
  doc = repReemplazarTextoDocx(doc, reemplazos);
  /* Observaciones: se sustituye el bloque entre OBSERVACIONES: y
   * GRAFICAS DE CONSUMOS por las de la semana (una por día + hallazgos
   * abiertos), reutilizando el formato del primer párrafo de obs. */
  const obsNuevas = datos.observaciones.length
    ? datos.observaciones.map((obs) => repTextoUnidadVisible(obs, lub))
    : ['Sin observaciones registradas esta semana.'];
  doc = doc.replace(/(OBSERVACIONES:[\s\S]*?<\/w:p>)([\s\S]*?)(<w:p\b[^>]*>(?:(?!<w:p\b)[\s\S])*?GRAFICAS DE CONSUMOS)/,
    (todo, cabecera, bloque, graficas) => {
      const plantillaP = (/<w:p\b[^>]*>[\s\S]*?<\/w:p>/.exec(bloque) || ['<w:p><w:r><w:t></w:t></w:r></w:p>'])[0];
      const parrafos = obsNuevas.map((obs) => {
        let primero = true;
        return plantillaP.replace(/<w:t([^>]*)>[^<]*<\/w:t>/g, (t, attrs) => {
          if (primero) { primero = false; return `<w:t${attrs}>${repEscXml(obs)}</w:t>`; }
          return `<w:t${attrs}></w:t>`;
        });
      }).join('');
      return cabecera + parrafos + graficas;
    });
  /* Gráficas sin franja azul (Kevin, 20/12/2026): se genera la
   * gráfica de cada aplicación con los valores del ingenio en el
   * formato oscuro de la captura (repGraficaSvg -> PNG) y se
   * coloca como imagen en el reporte, tal cual la captura pero
   * sin el encabezado azul. Con eso, encabezado + ambas gráficas
   * + firma caben en una hoja: salto de página antes de
   * «GRAFICAS DE CONSUMOS» para que no se partan entre hojas ni
   * la firma quede sola en otra. */
  doc = doc.replace(/<w:p>(<w:pPr>)(<w:spacing[^>]*\/>)((?:(?!<\/w:p>)[\s\S])*?GRAFICAS DE CONSUMOS(?:(?!<\/w:p>)[\s\S])*?<\/w:p>)/,
    '<w:p>$1<w:pageBreakBefore/>$2$3');
  const seriesGrafica = {
    chumaceras: repSeriesGrafica(datos, 'chumaceras'),
    coronas: repSeriesGrafica(datos, 'coronas'),
  };
  /* Alto según el aspecto de la gráfica generada (2667×805). */
  doc = doc.replace(/<w:drawing>[\s\S]*?<\/w:drawing>/g, (dibujo) => {
    if (!/name="tv-(Chumaceras|Coronas)\.png"/.test(dibujo)) return dibujo;
    return dibujo.replace(/cy="(\d+)"/g, (todo, cy, offset, completo) => {
      const cx = Number((/cx="(\d+)"/.exec(completo.slice(0, offset)) || [])[1]) || 6675120;
      return `cy="${Math.round(cx * 805 / 2667)}"`;
    });
  });
  /* Firmas: técnico del ingenio + Kevin, como en la plantilla. */
  if (datos.tecnico) {
    doc = repReemplazarTextoDocx(doc, [[/^Erick A\. Castillo/, datos.tecnico]]);
  }
  archivos.set('word/document.xml', enc.encode(doc));

  /* Imagen de cada gráfica: se sustituye el PNG de la plantilla
   * (captura de Tres Valles) por la gráfica generada del ingenio.
   * Las gráficas nativas chart1/chart2 y su hoja embebida, que el
   * documento no muestra, se actualizan con las mismas series
   * para que no queden valores de otro ingenio en el archivo. */
  const relsDoc = dec.decode(archivos.get('word/_rels/document.xml.rels'));
  const destinoDe = (rid) => {
    const m = new RegExp(`Id="${rid}"[^>]*Target="([^"]+)"`).exec(relsDoc);
    return m ? 'word/' + m[1].replace(/^\//, '') : null;
  };
  const graficas = [
    { sistema: 'chumaceras', nombre: 'tv-Chumaceras.png',
      chart: 'word/charts/chart1.xml', emb: 'word/embeddings/Microsoft_Excel_Worksheet1.xlsx' },
    { sistema: 'coronas', nombre: 'tv-Coronas.png',
      chart: 'word/charts/chart2.xml', emb: 'word/embeddings/Microsoft_Excel_Worksheet2.xlsx' },
  ];
  for (const g of graficas) {
    const serie = seriesGrafica[g.sistema];
    /* Sin cruzar al dibujo anterior: cada <w:drawing> por separado,
     * si no el r:embed de Coronas salía el de Chumaceras. */
    const dibujo = new RegExp(
      `<w:drawing>(?:(?!<\\/w:drawing>)[\\s\\S])*?name="${g.nombre}"(?:(?!<\\/w:drawing>)[\\s\\S])*?<\\/w:drawing>`).exec(doc);
    const rid = dibujo && (/r:embed="([^"]+)"/.exec(dibujo[0]) || [])[1];
    const destino = rid && destinoDe(rid);
    if (destino && archivos.has(destino)) {
      archivos.set(destino, await repGraficaPng(datos, serie));
    }
    const aCache = (vals) => vals.map((v) => (v === null ? 0 : v));
    if (archivos.has(g.chart)) {
      let chartXml = dec.decode(archivos.get(g.chart));
      /* La gráfica nativa embebida lleva las mismas series que la
       * imagen: si BR, valores en litros/semana y título que lo dice. */
      if (serie.esBR) {
        const tituloChart = g.sistema === 'chumaceras' ? 'Chumaceras' : 'Coronas';
        chartXml = chartXml.replace(`<a:t>${tituloChart}</a:t>`,
          `<a:t>${tituloChart} (litros/semana)</a:t>`);
      }
      chartXml = repSerieChart(chartXml, 0, aCache(serie.actual));
      chartXml = repSerieChart(chartXml, 1, aCache(serie.parametro));
      chartXml = repSerieChart(chartXml, 2, aCache(serie.anterior));
      archivos.set(g.chart, enc.encode(chartXml));
    }
    if (archivos.has(g.emb)) {
      const emb = await repZipLeer(archivos.get(g.emb).buffer);
      const hojaNombre = [...emb.keys()].find((k) => /xl\/worksheets\/sheet1\.xml$/.test(k));
      if (hojaNombre) {
        let hoja = dec.decode(emb.get(hojaNombre));
        const columnas = { B: serie.actual, C: serie.parametro, D: serie.anterior };
        Object.entries(columnas).forEach(([col, vals]) => {
          vals.forEach((v, i) => {
            const fila = i + 2;
            const reCelda = new RegExp(`<c r="${col}${fila}"[^>]*>(?:<v>[^<]*<\\/v>)?<\\/c>|<c r="${col}${fila}"[^>]*\\/>`);
            if (v === null) {
              hoja = hoja.replace(reCelda, `<c r="${col}${fila}" t="n"/>`);
            } else if (reCelda.test(hoja)) {
              hoja = hoja.replace(reCelda, `<c r="${col}${fila}" t="n"><v>${v}</v></c>`);
            } else {
              const reFila = new RegExp(`(<row r="${fila}">[\\s\\S]*?)(<\\/row>)`);
              hoja = hoja.replace(reFila, `$1<c r="${col}${fila}" t="n"><v>${v}</v></c>$2`);
            }
          });
        });
        emb.set(hojaNombre, enc.encode(hoja));
        repQuitarCalcChain(emb);
        archivos.set(g.emb, repZipEscribir(emb));
      }
    }
  }
  return repZipEscribir(archivos);
}

/* ---------- armado de datos desde la app ---------- */
async function repDatosIngenio(ingenioKeySel, semana, conFotos024) {
  const ing = INGENIOS.find((i) => ingenioKey(i) === ingenioKeySel);
  const ingId = ingenioIdByKey(ingenioKeySel);
  let captures = []; let temperatures = []; let anomalies = [];
  /* Consumo del día (tank_logs + historial/canónico local): la
   * gráfica y los totales fusionan captures con tank_logs igual
   * que Hoy/stock, para que un consumo guardado sin Registro del
   * día también cuente. consumos: [{fecha, hora, sistema, kgDia}] */
  const consumos = [];
  const tankUuids = new Set();
  const circuitoSistema = { chumaceras: 'chumaceras', coronas: 'coronas',
    transmisiones: 'transmisiones' };
  const agregarTankLog = (t) => {
    const sistema = circuitoSistema[normTexto(t.circuit)];
    if (!sistema || !t.log_date) return;
    let kgDia = repNum(t.consumption_24h_kg);
    if (kgDia === null && repNum(t.consumption_kg) !== null) {
      const horas = repNum(t.hours_measured) || 24;
      kgDia = Math.round((Number(t.consumption_kg) / (horas / 24)) * 10) / 10;
    }
    if (kgDia === null) return;
    if (t.client_uuid) tankUuids.add(t.client_uuid);
    consumos.push({ fecha: String(t.log_date).slice(0, 10),
      hora: t.created_at || null, sistema, kgDia });
  };
  const localesCaps = registrosLocales().filter((c) =>
    normTexto(c.ingenio || '') === normTexto(ingenioKeySel));
  if (testMode) {
    captures = localesCaps;
    temperatures = (await localRows('temperature_readings')).map((i) => i.payload);
    anomalies = (await localRows('anomalies')).map((i) => ({ ...i.payload, _photoBlob: i.photoBlob || null }))
      .filter((a) => !a.ingenio_id || a.ingenio_id === ingId);
    (await localRows('tank_logs')).map((i) => i.payload)
      .filter((t) => !ingId || !t.ingenio_id || t.ingenio_id === ingId)
      .forEach(agregarTankLog);
  } else {
    /* Paginación (v83): sin truncar en 5000 filas. */
    const q = async (tabla, cols) => {
      const filas = []; const paso = 1000;
      for (let desde = 0; ; desde += paso) {
        const { data, error } = await sb.from(tabla).select(cols)
          .eq('ingenio_id', ingId).order('created_at', { ascending: true })
          .range(desde, desde + paso - 1);
        if (error) throw error;
        filas.push(...(data || []));
        if (!data || data.length < paso) break;
      }
      return filas;
    };
    const [rc, rt, ra, rk] = await Promise.all([
      q('captures', 'client_uuid,capture_date,technician_name,consumption_day_kg,notes,farval_pump,work_cycles,rest_minutes,created_at,ingenio_id'),
      q('temperature_readings', 'capture_date,molino,position,side,temperature_c,created_at,ingenio_id'),
      q('anomalies', 'id,client_uuid,title,description,status,anomaly_date,responsible,closure_date,closure_notes,created_at,ingenio_id,photo_path,closure_photo_path'),
      q('tank_logs', 'client_uuid,log_date,circuit,consumption_24h_kg,consumption_kg,hours_measured,created_at,ingenio_id'),
    ]);
    captures = rc || []; temperatures = rt || []; anomalies = ra || [];
    (rk || []).forEach(agregarTankLog);
    // Pendientes locales del mismo ingenio que aún no suben.
    const uuids = new Set(captures.map((c) => c.client_uuid));
    captures = captures.concat(localesCaps.filter((c) => !uuids.has(c.client_uuid)));
    const uuidsA = new Set(anomalies.map((a) => a.client_uuid));
    anomalies = anomalies.concat((await localRows('anomalies'))
      .map((i) => ({ ...i.payload, _photoBlob: i.photoBlob || null }))
      .filter((a) => a.ingenio_id === ingId && !uuidsA.has(a.client_uuid)));
    (await localRows('tank_logs')).map((i) => i.payload)
      .filter((t) => t.ingenio_id === ingId && !tankUuids.has(t.client_uuid))
      .forEach(agregarTankLog);
  }
  /* Este teléfono: historial y dato canónico de Consumo del día
   * (offline y guardado recién hecho); el canónico va al final y
   * su cifra final gana sobre la calculada del historial. */
  try {
    const hist = JSON.parse(localStorage.getItem('laapsa_consumo_guiado_v1') || '[]');
    (Array.isArray(hist) ? hist : []).forEach((r) => {
      if (!r || normTexto(r.ingenio || '') !== normTexto(ingenioKeySel)) return;
      if (!r.fecha || !r.sistema || tankUuids.has(r.id)) return;
      const kgDia = repNum(r.kgDia);
      if (kgDia !== null) consumos.push({ fecha: r.fecha, hora: r.createdAt || null,
        sistema: r.sistema, kgDia });
    });
  } catch (e) { /* sin historial local */ }
  try {
    const canon = JSON.parse(localStorage.getItem('laapsa_consumo_canonico_v1') || '{}');
    Object.values(canon || {}).forEach((reg) => {
      if (!reg || normTexto(reg.ingenio || '') !== normTexto(ingenioKeySel) || !reg.sistemas) return;
      Object.entries(reg.sistemas).forEach(([sistema, sd]) => {
        const kgDia = repNum(sd && sd.final);
        if (kgDia !== null && reg.fecha) consumos.push({ fecha: reg.fecha,
          hora: reg.actualizado || null, sistema, kgDia });
      });
    });
  } catch (e) { /* sin canónico local */ }
  captures = filtrarPorIngenio(captures, (c) => c.ingenio, (c) => c.ingenio_id || ingId);
  const dias = repDiasSemana(semana);
  const porDia = repUltimaPorDia(captures);
  const capsSemana = dias.map((d) => porDia.get(d)).filter(Boolean);
  /* kg/día fusionado por fecha y sistema: tank_logs/local primero,
   * captures manda en los sistemas que trae (último valor por día,
   * sin sumar duplicados). */
  const kgDiaFusionado = new Map(); // fecha|sistema -> kg/día
  [...consumos]
    .sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)) ||
      String(a.hora || '').localeCompare(String(b.hora || '')))
    .forEach((c) => kgDiaFusionado.set(`${c.fecha}|${c.sistema}`, c.kgDia));
  porDia.forEach((cap, dia) => {
    const ch = repNum(cap.consumption_day_kg) ?? repConsumoDeNota(cap.notes, 'chumaceras');
    const co = repConsumoDeNota(cap.notes, 'coronas');
    if (ch !== null) kgDiaFusionado.set(`${dia}|chumaceras`, ch);
    if (co !== null) kgDiaFusionado.set(`${dia}|coronas`, co);
  });
  const sumaSemana = (sistema) => {
    const vals = dias.map((d) => kgDiaFusionado.get(`${d}|${sistema}`))
      .filter((v) => v !== undefined);
    return vals.length ? vals.reduce((a, b) => a + b, 0) : null;
  };
  const totales = { chumaceras: sumaSemana('chumaceras'),
    coronas: sumaSemana('coronas') };
  const diasConReporte = new Set([
    ...capsSemana.map((c) => c.capture_date),
    ...dias.filter((d) => kgDiaFusionado.has(`${d}|chumaceras`) ||
      kgDiaFusionado.has(`${d}|coronas`)),
  ]).size;
  const ultimoInv = [...capsSemana].reverse()
    .map((c) => repInventarioDeNota(c.notes)).find(Boolean) || null;
  const tempsSemana = temperatures.filter((t) => dias.includes(t.capture_date));
  const tempMaxima = tempsSemana.length
    ? Math.max(...tempsSemana.map((t) => repNum(t.temperature_c) || 0)) : null;
  const observaciones = dias.flatMap((d) => {
    const cap = porDia.get(d);
    const obs = cap ? repObservacionDeNota(cap.notes) : '';
    return obs ? [`${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(2, 4)} ${obs}`] : [];
  });
  /* Kevin (22/12/2026): el reporte debe parecer hecho por el
   * técnico, sin rastros de la app; en observaciones va solo la
   * observación del técnico, sin resumen generado de hallazgos. */
  /* Tambos por semana para la gráfica: semanas domingo–sábado
   * desde el primer dato del ingenio (captura o tank_log) hasta
   * la semana elegida; índice 0 = Pruebas (0, como la plantilla).
   * Semana sin dato o posterior a la elegida: null (en blanco en
   * la tabla, la línea se detiene), nunca un cero inventado. */
  const lubricantes = lubricantesDeIngenio(ingenioKeySel);
  const tambosPorSemana = { chumaceras: [0], coronas: [0] };
  let numeroSemana = null;
  const fechasDato = [...new Set([
    ...captures.map((c) => c.capture_date),
    ...[...kgDiaFusionado.keys()].map((k) => k.split('|')[0]),
  ])].filter((f) => f && f <= semana.sabado).sort();
  if (fechasDato.length) {
    const inicio = repSemanaDe(fechasDato[0]).domingo;
    const indiceDe = (fecha) => Math.floor(
      (new Date(repSemanaDe(fecha).domingo + 'T12:00:00') -
       new Date(inicio + 'T12:00:00')) / (7 * 86400000)) + 1;
    numeroSemana = indiceDe(semana.domingo);
    const kgSemana = { chumaceras: {}, coronas: {} };
    kgDiaFusionado.forEach((kg, clave) => {
      const [dia, sistema] = clave.split('|');
      if (dia > semana.sabado || !kgSemana[sistema]) return;
      const idx = indiceDe(dia);
      if (idx >= 1) kgSemana[sistema][idx] = (kgSemana[sistema][idx] || 0) + kg;
    });
    for (let i = 1; i <= 26; i++) {
      const aTambos = (kg, lub) => (kg === undefined || i > numeroSemana ? null
        : Math.round((kg / (REP_KG_TAMBO[lub] || 180)) * 100) / 100);
      tambosPorSemana.chumaceras.push(aTambos(kgSemana.chumaceras[i], lubricantes.chumaceras));
      tambosPorSemana.coronas.push(aTambos(kgSemana.coronas[i], lubricantes.coronas));
    }
  } else {
    tambosPorSemana.chumaceras.push(...Array(26).fill(null));
    tambosPorSemana.coronas.push(...Array(26).fill(null));
  }
  /* FOR-024 (Kevin 22/12/2026): la fotografía va incrustada en la
   * columna «Evidencia fotográfica del hallazgo» (D) y la del
   * cierre en H. Se descargan del bucket privado; si una falla
   * (sin red), esa celda queda vacía y se avisa al descargar. */
  let fotos024Faltantes = 0;
  if (conFotos024) {
    const bajar = async (a, path, campo) => {
      try {
        if (campo === '_fotoHallazgo' && a._photoBlob) {
          a[campo] = { bytes: new Uint8Array(await a._photoBlob.arrayBuffer()),
            ext: /png/.test(a._photoBlob.type || '') ? 'png' : 'jpeg' };
          return;
        }
        if (campo === '_fotoCierre' && a.closure_photo_local) {
          const blob = await (await fetch(a.closure_photo_local)).blob();
          a[campo] = { bytes: new Uint8Array(await blob.arrayBuffer()),
            ext: /png/.test(blob.type || '') ? 'png' : 'jpeg' };
          return;
        }
        if (!path || testMode || typeof sb === 'undefined') return;
        const bucket = (typeof BUCKET !== 'undefined' && BUCKET) || 'anomaly-photos';
        const { data, error } = await sb.storage.from(bucket).download(path);
        if (error || !data) throw error || new Error('sin foto');
        a[campo] = { bytes: new Uint8Array(await data.arrayBuffer()),
          ext: /\.png$/i.test(path) || /png/.test(data.type || '') ? 'png' : 'jpeg' };
      } catch (e) { fotos024Faltantes++; }
    };
    await Promise.all(anomalies.flatMap((a) => [
      bajar(a, a.photo_path, '_fotoHallazgo'),
      bajar(a, a.closure_photo_path, '_fotoCierre'),
    ]));
  }
  return {
    ingenio: ingenioKeySel,
    grupo: repGrupoDeIngenio(ingenioKeySel),
    /* ingenioNorm con tándem: ing.name es solo «Tala» y el tándem
     * va aparte (ing.tandem); usar ing.name dejaba «tala», clave
     * que no existe en PROGRAMA_SEMANAL/PROGRAMA_TANDEM_KG_DIA, y
     * el parámetro de la gráfica FOR-025 salía en blanco en Tala
     * A y B aun con la corrección v107. La clave del selector
     * (ingenioKeySel) sí trae «Tala · Tándem B». */
    ingenioNorm: normTexto(ingenioKeySel),
    molinos: ing ? ing.molinos : 7,
    tecnico: ing ? ing.tecnico : '',
    semana, numeroSemana,
    zafra: ZAFRA, zafraCorta: 'Z' + ZAFRA.replace(/^20(\d\d)-20(\d\d)$/, '$1-$2'),
    captures: capsSemana, temperatures: tempsSemana, anomalies,
    /* FOR-023 acumulativo de zafra (Kevin 20/12/2026): todos los
     * días desde el primer dato hasta el sábado elegido. */
    capturesTodas: captures.filter((c) => c.capture_date),
    temperaturesTodas: temperatures.filter((t) => t.capture_date),
    inicioZafra: (typeof INICIO_ZAFRA !== 'undefined'
      ? INICIO_ZAFRA[normTexto(ingenioKeySel)] : null) || null,
    totales, inventario: ultimoInv, lubricantes, tambosPorSemana,
    parametrosResumen: repParametrosResumen(captures, semana.sabado), fotos024Faltantes,
    diasConReporte, tempMaxima, observaciones,
  };
}

async function repDescargar(tipo) {
  const estado = $('rep-estado');
  const ingenioSel = $('rep-ingenio').value;
  if (!ingenioSel) { estado.textContent = 'Elige un ingenio primero.'; return; }
  if (typeof puedeVerIngenioKey === 'function' && !puedeVerIngenioKey(ingenioSel)) {
    estado.textContent = 'No tienes autorización para ese ingenio.';
    return;
  }
  const fechaSel = $('rep-semana').value || repSabadoAnterior(todayMX());
  const semana = repSemanaDe(fechaSel);
  estado.textContent = 'Generando reporte…';
  try {
    const datos = await repDatosIngenio(ingenioSel, semana, tipo === '024');
    const plantillaUrl = {
      '023': 'formatos/FOR-023_plantilla.xlsx',
      '024': 'formatos/FOR-024_plantilla.xlsx',
      '025': 'formatos/FOR-025_plantilla.docx',
    }[tipo];
    const resp = await fetch(plantillaUrl);
    if (!resp.ok) throw new Error('No se pudo cargar la plantilla ' + plantillaUrl);
    const plantilla = await resp.arrayBuffer();
    const generador = { '023': repGenerar023, '024': repGenerar024, '025': repGenerar025 }[tipo];
    const bytes = await generador(plantilla, datos);
    const nombres = {
      '023': `FOR-023_Reporte_de_temperaturas_y_rendimiento_${ingenioSel.replace(/[^\wáéíóúñ ]/gi, '').replace(/ +/g, '_')}_${semana.sabado}.xlsx`,
      '024': `FOR-024_Reporte_de_anomalias_${ingenioSel.replace(/[^\wáéíóúñ ]/gi, '').replace(/ +/g, '_')}_${semana.sabado}.xlsx`,
      '025': `FOR-025_Reporte_general_de_zafra_${ingenioSel.replace(/[^\wáéíóúñ ]/gi, '').replace(/ +/g, '_')}_${semana.sabado}.docx`,
    };
    const mime = tipo === '025'
      ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    const url = URL.createObjectURL(new Blob([bytes], { type: mime }));
    const a = document.createElement('a');
    a.href = url; a.download = nombres[tipo];
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    const sinParamResumen = tipo === '025' && datos.parametrosResumen &&
      !datos.parametrosResumen.chumaceras && !datos.parametrosResumen.coronas;
    const avisoParam = tipo === '025'
      ? ((sinParamResumen
          ? ' Ojo: sin parámetro registrado en el reporte diario; el resumen de parámetros va así, sin datos de otro ingenio.'
          : '') +
        (['chumaceras', 'coronas'].some((sistema) =>
            datos.lubricantes[sistema] &&
            !repProgramaCompendio(datos.ingenioNorm, sistema))
          ? ' Parámetro de la gráfica sin programa en el compendio para este ingenio: va en blanco.'
          : ''))
      : '';
    const avisoFotos = tipo === '024' && datos.fotos024Faltantes
      ? ` Ojo: ${datos.fotos024Faltantes} foto(s) de evidencia no se pudieron descargar (revisa tu conexión) y su celda quedó vacía.` : '';
    estado.textContent = `Descargado ${nombres[tipo]} · semana ${semana.domingo} al ${semana.sabado} · ${datos.diasConReporte} día(s) con reporte.${avisoParam}${avisoFotos}`;
  } catch (e) {
    estado.textContent = 'No se pudo generar: ' + (e.message || e);
  }
}

function repInit() {
  const semanaInput = $('rep-semana');
  if (semanaInput && !semanaInput.value) semanaInput.value = repSabadoAnterior(todayMX());
  const nota = $('rep-semana-nota');
  const actualizarNota = () => {
    if (!nota || !semanaInput.value) return;
    const s = repSemanaDe(semanaInput.value);
    nota.textContent = `Semana domingo ${s.domingo} a sábado ${s.sabado}. El lunes se descarga la semana que cerró el sábado.`;
  };
  if (semanaInput) semanaInput.addEventListener('change', actualizarNota);
  actualizarNota();
  [['rep-btn-023', '023'], ['rep-btn-025', '025'], ['rep-btn-024', '024']]
    .forEach(([id, tipo]) => {
      const btn = $(id);
      if (btn) btn.addEventListener('click', () => repDescargar(tipo));
    });
}
if (typeof document !== 'undefined' && document.getElementById('rep-btn-023')) repInit();

/* Para pruebas en node (no afecta la app). */
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { repGenerar023, repGenerar024, repGenerar025,
    repSemanaDe, repSabadoAnterior, repZipLeer, repZipEscribir,
    REP_GRUPO_POR_INGENIO, repGrupoDeIngenio, repParametrosResumen, repParametroDeNota,
    repSeriesGrafica, repGraficaSvg, repProgramaCompendio,
    repEsBR, repKgAVisible, repFmtVisible, repFmtDiaVisible,
    repTextoUnidadVisible, repConsumoDeNota, repLubricantes };
}
