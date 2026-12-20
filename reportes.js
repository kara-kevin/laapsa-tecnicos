/* LAAPSA — Reporte semanal: descarga FOR-023 / FOR-025 / FOR-024.
 * Kevin (20/12/2026): tres botones, un reporte por botón, tal cual
 * sus formatos de Drive: no se cambia formato de gráficos, orden de
 * datos, formato de texto ni membrete; solo cambian los datos.
 *
 * Cómo: las plantillas originales viven en formatos/ y aquí se edita
 * SOLO el XML de valores dentro del zip (xlsx/docx), conservando
 * estilos, merges, formato condicional >60/>70, imágenes/membrete y
 * las gráficas nativas del FOR-025 (se cambian los valores cacheados
 * de la serie «Zafra actual» y su hoja embebida; parámetro y zafra
 * anterior quedan como en la plantilla de Kevin).
 * Sin librerías: lector zip con DecompressionStream y escritor zip
 * sin compresión (válido para Excel/Word/LibreOffice), para que
 * funcione offline tras la primera carga (precache en sw.js).
 */
'use strict';

/* Parámetro de gráfica conocido por ingenio (tambos/semana). Solo
 * estos dos están confirmados en los formatos de Kevin; en los demás
 * la serie Parámetro se deja en cero y se avisa, no se inventa. */
const REP_PARAMETRO = {
  'tres valles': { chumaceras: 2.13, coronas: 0.85 },
  'adolfo lopez mateos': { chumaceras: 1.3, coronas: 0.66 },
  'lopez mateos': { chumaceras: 1.3, coronas: 0.66 },
};
const REP_KG_TAMBO = { '46K': 180, Viscopren: 190, BR25000: 180 };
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
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;')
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
      const estilo = plantilla && plantilla.celdas.get(col)
        ? plantilla.celdas.get(col).s : null;
      const valor = vals && vals.has(col) ? vals.get(col) : null;
      celdasXml += repCeldaXml(col, r, estilo, valor);
    }
    filasXml += `<row${attrs}>${celdasXml}</row>`;
  }
  let salida = xml.replace(/<sheetData>[\s\S]*?<\/sheetData>/,
    `<sheetData>${filasXml}</sheetData>`);
  salida = salida.replace(/<dimension ref="[^"]*"\s*\/>/,
    `<dimension ref="A1:${repColLetra(27)}${filaMax}"/>`);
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
  const m = new RegExp(`(?:consumo )?${sistema}\\s*([^,;]+?)\\s*kg`, 'i').exec(notas || '');
  return m ? repNum(m[1]) : null;
}
function repInventarioDeNota(notas) {
  const m = /inventario tambos 46K\s*([^,;]+),\s*NTX\s*([^,;]+),\s*25000\s*([^;]+)/i.exec(notas || '');
  if (!m) return null;
  return { '46K': repNum(m[1]), Viscopren: repNum(m[2]), BR25000: repNum(m[3]) };
}
function repObservacionDeNota(notas) {
  const primera = String(notas || '').split('\n')[0].trim();
  return /^Registro del día:/i.test(primera) ? '' : primera;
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
 * libre/cople. La plantilla trae además L/M «inducida de intermedio»
 * que la app no captura: quedan vacías, como en días sin ese dato. */
const REP_COL_TEMP = {
  'Bagacera|Libre': 'D', 'Bagacera|Cople': 'E',
  'Superior|Libre': 'F', 'Superior|Cople': 'G',
  'Canera|Libre': 'H', 'Canera|Cople': 'I',
  '4a Maza|Libre': 'J', '4a Maza|Cople': 'K',
};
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
  // Encabezado fila 1: se conserva tal cual (texto de la plantilla).
  const fila1 = filas.get(1);
  if (fila1) fila1.celdas.forEach((celda, col) => {
    if (celda.t === 's') {
      const idx = Number((/<v>(\d+)<\/v>/.exec(celda.inner) || [])[1]);
      if (ss[idx] !== undefined) poner(1, col, ss[idx]);
    }
  });
  const dias = repDiasSemana(datos.semana);
  const porDia = repUltimaPorDia(datos.captures);
  dias.forEach((dia, i) => {
    const base = 2 + i * 8; // bloque de 8 filas por día, como la plantilla
    const cap = porDia.get(dia);
    const tempsDia = datos.temperatures.filter((t) => t.capture_date === dia);
    poner(base, 'A', repFechaSerial(dia));
    if (!cap && !tempsDia.length) {
      poner(base, 'B', 'Sin reporte');
      poner(base, 'AA', 'Sin reporte de temperatura ni consumo este día.');
    } else if (cap) {
      const notas = cap.notes || '';
      const ch = repNum(cap.consumption_day_kg) ?? repConsumoDeNota(notas, 'chumaceras');
      const co = repConsumoDeNota(notas, 'coronas');
      if (ch !== null) { poner(base, 'R', ch); poner(base, 'V', ch); }
      if (co !== null) { poner(base, 'S', co); poner(base, 'Y', co); }
      const bomba = [cap.farval_pump, cap.work_cycles ? `${cap.work_cycles} ciclo(s)` : '',
        cap.rest_minutes != null ? `${cap.rest_minutes} min de reposo` : '']
        .filter(Boolean).join(', ');
      if (bomba) poner(base, 'U', bomba);
      const obs = repObservacionDeNota(notas);
      if (obs) poner(base, 'AA', obs);
    }
    for (let molino = 1; molino <= 7; molino++) {
      const r = base + molino - 1;
      if (molino <= datos.molinos) poner(r, 'C', `Molino ${molino}`);
      // Una temperatura por día: la última registrada de cada posición.
      const ultimas = {};
      tempsDia.filter((t) => Number(t.molino) === molino)
        .sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || '')))
        .forEach((t) => { ultimas[`${t.position}|${t.side}`] = repNum(t.temperature_c); });
      Object.entries(ultimas).forEach(([clave, v]) => {
        const col = REP_COL_TEMP[clave];
        if (col && v !== null) poner(r, col, v);
      });
      poner(r, 'N', { formula: `AVERAGE(D${r}:M${r})` });
    }
  });
  const filaMax = 2 + 7 * 8 - 1; // 57: una semana de bloques
  let nueva1 = repReconstruirHoja(xml1, filas, valores, filaMax);
  nueva1 = repRecortarMergesYCF(nueva1, filaMax);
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
  const lub = datos.lubricantes;
  const inv = datos.inventario;
  const totCh = datos.totales.chumaceras; const totCo = datos.totales.coronas;
  const diasConReporte = dias.filter((d) => porDia.has(d)).length || 7;
  poner2(4, 'B', repFechaSerial(datos.semana.sabado));
  if (inv && lub.chumaceras && inv[lub.chumaceras] != null) poner2(4, 'E', inv[lub.chumaceras]);
  poner2(4, 'H', repFechaSerial(datos.semana.sabado));
  if (inv && lub.coronas && inv[lub.coronas] != null) poner2(4, 'K', inv[lub.coronas]);
  poner2(4, 'N', datos.numeroSemana || 1);
  poner2(4, 'O', diasConReporte);
  if (totCh !== null) { poner2(4, 'S', Math.round(totCh * 10) / 10); poner2(4, 'Q', { formula: 'S4/O4' }); }
  if (totCo !== null) { poner2(4, 'T', Math.round(totCo * 10) / 10); poner2(4, 'R', { formula: 'T4/O4' }); }
  archivos.set('xl/worksheets/sheet2.xml',
    enc.encode(repRecortarMergesYCF(repReconstruirHoja(xml2, filas2, valores2, 17), 17)));
  archivos.delete('xl/calcChain.xml');
  return repZipEscribir(archivos);
}

/* ---------- FOR-024 ---------- */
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
  const hallazgos = [...datos.anomalies].sort((a, b) =>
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
        celdas: origen.celdas,
      });
    }
  }
  hallazgos.forEach((a, i) => {
    const base = 2 + i * 3;
    poner(base, 'A', i + 1);
    if (a.anomaly_date) poner(base, 'B', repFechaSerial(String(a.anomaly_date).slice(0, 10)));
    poner(base, 'C', [a.title, a.description].filter(Boolean).join('. '));
    if (a.responsible) poner(base, 'E', a.responsible);
    if (a.status === 'cerrada' && a.closure_date) {
      poner(base, 'G', repFechaSerial(String(a.closure_date).slice(0, 10)));
      if (a.closure_notes) poner(base, 'H', a.closure_notes);
    }
    /* Columnas D/F/H de evidencia fotográfica: las fotos viven en
     * Supabase (bucket privado) y no se incrustan; quedan vacías. */
  });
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
  archivos.delete('xl/calcChain.xml');
  return repZipEscribir(archivos);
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
  const lub = datos.lubricantes;
  const nombreLub = (l) => ({ '46K': '46K CS COMPOUND', Viscopren: 'VISCOPREN NTX', BR25000: 'BR 25000' }[l] || l || '');
  const totCh = datos.totales.chumaceras; const totCo = datos.totales.coronas;
  const diasConReporte = datos.diasConReporte || 0;
  const prom = (t) => (t === null || !diasConReporte ? '—'
    : `${Math.round((t / diasConReporte) * 10) / 10} kg/día`);
  const reemplazos = [
    [/^INGENIO:/, `INGENIO: ${datos.ingenio}`],
    [/^Zafra:/, `Zafra:      ${datos.zafraCorta}`],
    [/de \d{4}\s*$/, `${datos.ingenio}, ${fechaTxt}`],
    [/^APLICACIÓN DE LUBRICANTE/, `APLICACIÓN DE LUBRICANTE ${nombreLub(lub.chumaceras)} EN CHUMACERAS Y ${nombreLub(lub.coronas)} EN CORONAS DE TANDEM DE MOLINOS.`],
    [/^Ingenio .*zafra/i, `Ingenio ${datos.ingenio} zafra ${datos.zafra}. Semana del ${datos.semana.domingo} al ${datos.semana.sabado} (semana ${datos.numeroSemana || '—'}), ${diasConReporte} día(s) con reporte en la app.`],
    [/^Semana \d+ acumulada/, `Semana ${datos.numeroSemana || '—'} (${diasConReporte} días con reporte): chumaceras ${totCh === null ? 'sin datos' : `${Math.round(totCh * 10) / 10} kg, ${prom(totCh)}`}; coronas ${totCo === null ? 'sin datos' : `${Math.round(totCo * 10) / 10} kg, ${prom(totCo)}`}.`],
    [/^Semana \d+ acumulada/, ''], // semanas acumuladas viejas de la plantilla: fuera
    [/^- Entradas a almacen/, datos.inventario
      ? `- Existencia en almacén al último reporte: ${Object.entries(datos.inventario).filter(([, v]) => v != null).map(([k, v]) => `${k} ${v} tambos`).join(', ')}.`
      : '- Existencia en almacén: sin inventario registrado en la app esta semana.'],
    [/^- Retiros de almacen/, `- Consumo de la semana: chumaceras ${totCh === null ? 'sin datos' : `${Math.round(totCh * 10) / 10} kg`}, coronas ${totCo === null ? 'sin datos' : `${Math.round(totCo * 10) / 10} kg`} (dato cotejado de la app).`],
    [/^- Actualmente se usa/, `- Actualmente se usa ${nombreLub(lub.chumaceras)} en chumaceras y ${nombreLub(lub.coronas)} en coronas.`],
    [/^Existencia de lubricante en sistemas/, `Existencia de lubricante en sistemas al ${datos.semana.sabado}:`],
    [/^Consumo en pruebas/, ''],
    [/^Consumo pruebas/, ''],
    [/^- Archivo de temperaturas/, '- Archivo de temperaturas con comentarios diarios se anexa en tabla de excel (FOR-023 de la semana).'],
    [/^- El \d+\/\d+ se registró/, datos.tempMaxima
      ? `- Temperatura máxima de la semana: ${datos.tempMaxima} °C.`
      : '- Sin temperaturas registradas en la app esta semana.'],
  ];
  /* Las líneas «Semana N acumulada» de la plantilla son varias: solo
   * la primera se sustituye por la semana actual; las demás se vacían
   * para no repetir ni dejar datos viejos. */
  let semanaVista = 0;
  doc = doc.replace(/<w:p\b[^>]*>[\s\S]*?<\/w:p>/g, (parrafo) => {
    const completo = [...parrafo.matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)]
      .map((m) => m[1]).join('');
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
    ? datos.observaciones
    : ['Sin observaciones registradas en la app esta semana.'];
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
  /* Firmas: técnico del ingenio + Kevin, como en la plantilla. */
  if (datos.tecnico) {
    doc = repReemplazarTextoDocx(doc, [[/^Erick A\. Castillo/, datos.tecnico]]);
  }
  archivos.set('word/document.xml', enc.encode(doc));

  /* Gráficas nativas: solo cambian los valores. Serie 0 = zafra
   * actual (tambos por semana desde la app); serie 1 = parámetro del
   * ingenio si está confirmado; serie 2 = zafra anterior de la
   * plantilla (solo válida para Tres Valles: en otro ingenio se pone
   * en cero para no mandar datos de otro ingenio). */
  const parametro = REP_PARAMETRO[datos.ingenioNorm];
  const esTresValles = datos.ingenioNorm === 'tres valles';
  const graficas = [
    { chart: 'word/charts/chart1.xml', emb: 'word/embeddings/Microsoft_Excel_Worksheet1.xlsx',
      actual: datos.tambosPorSemana.chumaceras, param: parametro && parametro.chumaceras },
    { chart: 'word/charts/chart2.xml', emb: 'word/embeddings/Microsoft_Excel_Worksheet2.xlsx',
      actual: datos.tambosPorSemana.coronas, param: parametro && parametro.coronas },
  ];
  for (const g of graficas) {
    if (!archivos.has(g.chart)) continue;
    let chartXml = dec.decode(archivos.get(g.chart));
    chartXml = repSerieChart(chartXml, 0, g.actual);
    if (g.param) {
      const vals = g.actual.map((_, i) => (i === 0 ? 0 : g.param));
      // Conserva los dos primeros valores de arranque de la plantilla.
      const orig = [...chartXml.matchAll(/<c:ser>[\s\S]*?<\/c:ser>/g)][1];
      const origVals = orig ? [...orig[0].matchAll(/<c:val>[\s\S]*?<\/c:val>/g)]
        .flatMap((v) => [...v[0].matchAll(/<c:v>([^<]*)<\/c:v>/g)].map((x) => x[1])) : [];
      if (origVals[0] !== undefined) vals[0] = origVals[0];
      if (origVals[1] !== undefined) vals[1] = origVals[1];
      chartXml = repSerieChart(chartXml, 1, vals);
    } else if (!esTresValles) {
      chartXml = repSerieChart(chartXml, 1, g.actual.map(() => 0));
    }
    if (!esTresValles) chartXml = repSerieChart(chartXml, 2, g.actual.map(() => 0));
    archivos.set(g.chart, enc.encode(chartXml));
    /* Hoja embebida de la gráfica: mismos valores en columna B. */
    if (archivos.has(g.emb)) {
      const emb = await repZipLeer(archivos.get(g.emb).buffer);
      const hojaNombre = [...emb.keys()].find((k) => /xl\/worksheets\/sheet1\.xml$/.test(k));
      if (hojaNombre) {
        let hoja = dec.decode(emb.get(hojaNombre));
        g.actual.forEach((v, i) => {
          const fila = i + 2;
          const re = new RegExp(`(<c r="B${fila}"[^>]*>)(?:<v>[^<]*</v>)?`);
          if (re.test(hoja)) hoja = hoja.replace(re, `$1<v>${v}</v>`);
        });
        emb.set(hojaNombre, enc.encode(hoja));
        emb.delete('xl/calcChain.xml');
        archivos.set(g.emb, repZipEscribir(emb));
      }
    }
  }
  return repZipEscribir(archivos);
}

/* ---------- armado de datos desde la app ---------- */
async function repDatosIngenio(ingenioKeySel, semana) {
  const ing = INGENIOS.find((i) => ingenioKey(i) === ingenioKeySel);
  const ingId = ingenioIdByKey(ingenioKeySel);
  let captures = []; let temperatures = []; let anomalies = [];
  const localesCaps = registrosLocales().filter((c) =>
    normTexto(c.ingenio || '') === normTexto(ingenioKeySel));
  if (testMode) {
    captures = localesCaps;
    temperatures = (await localRows('temperature_readings')).map((i) => i.payload);
    anomalies = (await localRows('anomalies')).map((i) => i.payload)
      .filter((a) => !a.ingenio_id || a.ingenio_id === ingId);
  } else {
    const q = (tabla, cols) => sb.from(tabla).select(cols)
      .eq('ingenio_id', ingId).limit(2000);
    const [rc, rt, ra] = await Promise.all([
      q('captures', 'client_uuid,capture_date,technician_name,consumption_day_kg,notes,farval_pump,work_cycles,rest_minutes,created_at,ingenio_id'),
      q('temperature_readings', 'capture_date,molino,position,side,temperature_c,created_at,ingenio_id'),
      q('anomalies', 'id,client_uuid,title,description,status,anomaly_date,responsible,closure_date,closure_notes,created_at,ingenio_id'),
    ]);
    captures = rc.data || []; temperatures = rt.data || []; anomalies = ra.data || [];
    // Pendientes locales del mismo ingenio que aún no suben.
    const uuids = new Set(captures.map((c) => c.client_uuid));
    captures = captures.concat(localesCaps.filter((c) => !uuids.has(c.client_uuid)));
    const uuidsA = new Set(anomalies.map((a) => a.client_uuid));
    anomalies = anomalies.concat((await localRows('anomalies')).map((i) => i.payload)
      .filter((a) => a.ingenio_id === ingId && !uuidsA.has(a.client_uuid)));
  }
  captures = filtrarPorIngenio(captures, (c) => c.ingenio, (c) => c.ingenio_id || ingId);
  const dias = repDiasSemana(semana);
  const porDia = repUltimaPorDia(captures);
  const capsSemana = dias.map((d) => porDia.get(d)).filter(Boolean);
  const suma = (fn) => {
    const vals = capsSemana.map(fn).filter((v) => v !== null);
    return vals.length ? vals.reduce((a, b) => a + b, 0) : null;
  };
  const totales = {
    chumaceras: suma((c) => repNum(c.consumption_day_kg) ?? repConsumoDeNota(c.notes, 'chumaceras')),
    coronas: suma((c) => repConsumoDeNota(c.notes, 'coronas')),
  };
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
  const abiertas = anomalies.filter((a) => a.status !== 'cerrada');
  if (abiertas.length) {
    observaciones.push(`Hallazgos abiertos: ${abiertas.length} (detalle en FOR-024).`);
  }
  /* Tambos por semana para la gráfica: semanas domingo–sábado desde
   * la primera captura del ingenio; índice 0 = Pruebas (sin dato). */
  const lubricantes = lubricantesDeIngenio(ingenioKeySel);
  const tambosPorSemana = { chumaceras: [0], coronas: [0] };
  let numeroSemana = null;
  if (captures.length) {
    const primera = captures.map((c) => c.capture_date).sort()[0];
    const inicio = repSemanaDe(primera).domingo;
    const indiceDe = (fecha) => Math.floor(
      (new Date(repSemanaDe(fecha).domingo + 'T12:00:00') -
       new Date(inicio + 'T12:00:00')) / (7 * 86400000)) + 1;
    numeroSemana = indiceDe(semana.domingo);
    const kgSemana = { chumaceras: {}, coronas: {} };
    porDia.forEach((cap, dia) => {
      const idx = indiceDe(dia);
      const ch = repNum(cap.consumption_day_kg) ?? repConsumoDeNota(cap.notes, 'chumaceras');
      const co = repConsumoDeNota(cap.notes, 'coronas');
      if (ch !== null) kgSemana.chumaceras[idx] = (kgSemana.chumaceras[idx] || 0) + ch;
      if (co !== null) kgSemana.coronas[idx] = (kgSemana.coronas[idx] || 0) + co;
    });
    for (let i = 1; i <= 26; i++) {
      const aTambos = (kg, lub) => Math.round(((kg || 0) / (REP_KG_TAMBO[lub] || 180)) * 100) / 100;
      tambosPorSemana.chumaceras.push(aTambos(kgSemana.chumaceras[i], lubricantes.chumaceras));
      tambosPorSemana.coronas.push(aTambos(kgSemana.coronas[i], lubricantes.coronas));
    }
  } else {
    tambosPorSemana.chumaceras.push(...Array(26).fill(0));
    tambosPorSemana.coronas.push(...Array(26).fill(0));
  }
  return {
    ingenio: ingenioKeySel,
    ingenioNorm: normTexto(ing ? ing.name : ingenioKeySel),
    molinos: ing ? ing.molinos : 7,
    tecnico: ing ? ing.tecnico : '',
    semana, numeroSemana,
    zafra: ZAFRA, zafraCorta: 'Z' + ZAFRA.replace(/^20(\d\d)-20(\d\d)$/, '$1-$2'),
    captures: capsSemana, temperatures: tempsSemana, anomalies,
    totales, inventario: ultimoInv, lubricantes, tambosPorSemana,
    diasConReporte: capsSemana.length, tempMaxima, observaciones,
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
    const datos = await repDatosIngenio(ingenioSel, semana);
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
    const avisoParam = tipo === '025' && !REP_PARAMETRO[datos.ingenioNorm]
      ? ' Ojo: parámetro y zafra anterior de la gráfica no están confirmados para este ingenio y van en cero.'
      : '';
    estado.textContent = `Descargado ${nombres[tipo]} · semana ${semana.domingo} al ${semana.sabado} · ${datos.diasConReporte} día(s) con reporte.${avisoParam}`;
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
    repSemanaDe, repSabadoAnterior, repZipLeer, repZipEscribir };
}
