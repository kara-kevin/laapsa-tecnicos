/* LAAPSA — Compendio semanal (solo nivel 3, Kevin 20/12/2026).
 * Organizado como la hoja «Compendio» de Semaforo_semanal.xlsx:
 * Programa vs Real por ingenio. Sin tabla de cumplimiento de reportes
 * (corrección de Kevin 20/12/2026).
 * Programa POR SEMANA de las hojas «anterior» del Excel (zafra
 * pasada; Kevin 20/12/2026: los altos consumos de las primeras
 * semanas son el asentamiento y así se dejan), y de la hoja actual
 * donde no hay «anterior». Cada valor es el INCREMENTO de programa
 * de esa semana (kg), tal cual la fórmula de la hoja, incluido el
 * llenado cuando la fórmula lo suma en la semana 1:
 *  Plan de San Luis (hoja actual): chum sem1 77.14*7+6=545.98,
 *    sem2 68.4*7+6=484.8, sem3+ 36*7 (30+6 donellys);
 *    coronas sem1 18.5*7+180 llenado=309.5, sem2+ 18.5*7.
 *  Tres Valles (anterior): chum sem1 205.7*7=1439.9,
 *    sem2 128.5*7=899.5, sem3+ 54.83*7 (45.33+9.5 donellys);
 *    coronas sem1 21.8*7+180 llenado=332.6, sem2+ 21.8*7.
 *    (El llenado chumaceras 540 de la columna B no entra en la
 *    fórmula de semana 1, así que no se suma.)
 *  López Mateos (anterior): chum sem1 (28.88+5)*7=237.16,
 *    sem2+ 237.2 (redondeo de la hoja); coronas 18*7.
 *  Tala: chumaceras parámetro por tándem (Kevin 22/12/2026):
 *    A 35 kg/día, B 23.3 kg/día, juntos 58.3*7; coronas
 *    A 17.6, B 11.7 kg/día, juntos 29.3*7. Programa 160 días.
 *  Pucte (anterior): chum sem1 52.5*7+180 llenado=547.5, sem2+
 *    52.5*7; coronas sem1 16.6*7+180 llenado=296.2, sem2+ 16.6*7.
 *  Ameca (hoja actual): chum sem1 27*7+225 llenado=414, sem2+
 *    27*7; coronas sem1 14*7+170 llenado=268, sem2+ 14*7.
 *  El Mante (hoja actual): chum sem1 34*8=272 (semana de 8 días,
 *    sin llenado), sem2+ 34*7; coronas sem1 16*8+190 llenado=318,
 *    sem2+ 16*7.
 *  Pánuco (hoja actual): chum sem1 30*13+190 llenado=580
 *    (13 días), sem2+ 30*7; coronas sem1 18*13+190=424, sem2+ 18*7.
 *  El Naranjo (hoja actual): solo coronas, sem1 18*7+180
 *    llenado=306, sem2+ 18*7; chumaceras no lubrica LAAPSA.
 *  Santa Rosalía, San Nicolás y Pedernales: sin programa en el
 *    Excel («sin programa» hasta que Kevin dé el dato).
 * Pasadas las semanas especiales (y las columnas del Excel) se usa
 * el último KG/día x 7. Número de semana del ingenio: desde su
 * primera captura en la app (semana 1 = semana domingo-sábado de
 * esa captura). Programa a la fecha = suma de incrementos de la
 * semana 1 a la semana elegida. */
'use strict';
const PROGRAMA_SEMANAL = {
  'plan de san luis': {
    chumaceras: { semanas: [545.98, 484.8], kgDia: 36 },
    coronas: { semanas: [309.5], kgDia: 18.5 },
  },
  'tres valles': {
    chumaceras: { semanas: [1439.9, 899.5], kgDia: 54.83 },
    coronas: { semanas: [332.6], kgDia: 21.8 },
  },
  'adolfo lopez mateos': {
    chumaceras: { semanas: [237.16], kgDia: 237.2 / 7 },
    coronas: { semanas: [], kgDia: 18 },
  },
  'tala tandem a': {
    chumaceras: { semanas: [], kgDia: 35 },
    coronas: { semanas: [], kgDia: 17.6 },
  },
  'tala tandem b': {
    chumaceras: { semanas: [], kgDia: 23.3 },
    coronas: { semanas: [], kgDia: 11.7 },
  },
  'san rafael de pucte': {
    chumaceras: { semanas: [547.5], kgDia: 52.5 },
    coronas: { semanas: [296.2], kgDia: 16.6 },
  },
  'ameca': {
    chumaceras: { semanas: [414], kgDia: 27 },
    coronas: { semanas: [268], kgDia: 14 },
  },
  'el mante': {
    chumaceras: { semanas: [272], kgDia: 34 },
    coronas: { semanas: [318], kgDia: 16 },
  },
  'panuco': {
    chumaceras: { semanas: [580], kgDia: 30 },
    coronas: { semanas: [424], kgDia: 18 },
  },
  'el naranjo': {
    chumaceras: null,
    coronas: { semanas: [306], kgDia: 18 },
  },
  'santa rosalia la chontalpa': null,
  'san nicolas': null,
  'pedernales': null,
};
/* Incremento de programa (kg) de la semana n (1-based) de un
 * sistema; null si ese sistema no tiene programa. */
function compProgramaSemana(prog, campo, semanaNum) {
  const p = prog && prog[campo];
  if (!p || !semanaNum || semanaNum < 1) return null;
  return semanaNum <= p.semanas.length ? p.semanas[semanaNum - 1] : p.kgDia * 7;
}
/* Programa a la fecha: suma de incrementos semana 1..n. */
function compProgramaFecha(prog, campo, semanaNum) {
  const p = prog && prog[campo];
  if (!p || !semanaNum || semanaNum < 1) return null;
  let s = 0;
  const especiales = Math.min(semanaNum, p.semanas.length);
  for (let i = 0; i < especiales; i++) s += p.semanas[i];
  if (semanaNum > p.semanas.length) s += (semanaNum - p.semanas.length) * p.kgDia * 7;
  return s;
}
/* Parámetro kg/día de una aplicación de un ingenio (Kevin
 * 20/12/2026, alerta en Consumo del día): incremento de programa
 * de la semana del ingenio ÷ 7, con el asentamiento de las
 * primeras semanas; si la semana no se puede determinar, el
 * KG/día estable. null = sin parámetro registrado (Santa Rosalía,
 * San Nicolás, Pedernales, transmisiones de Ameca, o aplicación
 * que LAAPSA no lubrica en ese ingenio). Misma tabla
 * PROGRAMA_SEMANAL del Compendio, sin duplicar valores. */
/* Parámetro por tándem cuando el programa se reparte entre
 * tándems (Tala chumaceras, Kevin 22/12/2026: A 35, B 23.3
 * kg/día; el Compendio suma ambos = 58.3). Clave normalizada
 * con el tándem, sin el separador «·». */
const PROGRAMA_TANDEM_KG_DIA = {
  'tala tandem a': { chumaceras: 35, coronas: 17.6 },
  'tala tandem b': { chumaceras: 23.3, coronas: 11.7 },
};
function compParametroKgDia(ingenio, sistema, semanaNum) {
  const completo = normTexto(String(ingenio || '').replace(/·/g, ' '));
  const porTandem = PROGRAMA_TANDEM_KG_DIA[completo];
  if (porTandem && porTandem[sistema] != null) return porTandem[sistema];
  const base = normTexto(String(ingenio || '').split('·')[0]);
  const prog = PROGRAMA_SEMANAL[base];
  const p = prog && prog[sistema];
  if (!p) return null;
  if (semanaNum && semanaNum >= 1) {
    const inc = compProgramaSemana(prog, sistema, semanaNum);
    if (inc !== null) return inc / 7;
  }
  return p.kgDia;
}
/* Inicio de zafra conocido (Kevin): la semana de programa se
 * cuenta desde ahí, no desde la primera captura en la app. */
const INICIO_ZAFRA = {
  'panuco': '2026-11-16', 'plan de san luis': '2026-12-05',
  'tres valles': '2026-11-20', 'tala tandem a': '2026-12-04',
  'tala tandem b': '2026-12-04', 'el naranjo': '2026-11-27',
  'adolfo lopez mateos': '2026-11-28', 'el mante': '2026-11-20',
};
/* Semana del ingenio (1-based): semana 1 = semana domingo-sábado
 * del inicio de zafra conocido o, si no se conoce, de la primera
 * captura. null si no hay base o la fecha es anterior. */
function compSemanaDeIngenio(primera, fecha) {
  if (!primera || !fecha) return null;
  const n = Math.round((new Date(compDomingo(fecha) + 'T12:00:00Z')
    - new Date(compDomingo(primera) + 'T12:00:00Z')) / 604800000) + 1;
  return n >= 1 ? n : null;
}
/* Columnas del Compendio del Excel (Tala A+B juntos, como en el
 * archivo) + Pedernales, que no trae columna en el Excel. */
const COMPENDIO_INGENIOS = [
  'Plan de San Luis', 'Tres Valles', 'Adolfo López Mateos', 'Tala · Tándem A', 'Tala · Tándem B',
  'San Rafael de Pucte', 'Ameca', 'El Mante', 'Pánuco', 'El Naranjo',
  'Santa Rosalía la Chontalpa', 'San Nicolás', 'Pedernales',
];
/* Clave de columna: nombre completo normalizado (Tala A y B
 * separados, Kevin 23/12/2026). */
function compClave(nombre) { return normTexto(String(nombre || '').replace(/·/g, ' ')); }
function compDomingo(iso) {
  const d = new Date(iso + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() - d.getUTCDay());
  return d.toISOString().slice(0, 10);
}
function compSumDias(iso, n) {
  const d = new Date(iso + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
function compDiasEntre(a, b) {
  return Math.round((new Date(b + 'T12:00:00Z') - new Date(a + 'T12:00:00Z')) / 86400000) + 1;
}
function compParseKg(c) {
  const num = (v) => (v === null || v === undefined || v === '' || isNaN(Number(v))) ? null : Number(v);
  const m = /consumo(?:\s+escrito)?\s+chumaceras\s*([0-9]+(?:[.,][0-9]+)?|—)\s*kg,\s*coronas\s*([0-9]+(?:[.,][0-9]+)?|—)\s*kg(?:,\s*transmisiones\s*([0-9]+(?:[.,][0-9]+)?|—)\s*kg)?/i.exec(c.notes || '');
  /* Sin «/» después: «transmisión 76 kg/30 cm» es existencia en el
   * tambo, no consumo (Ameca 15/12, el consumo era 12 kg). */
  const mt = /transmisi[oó]n(?:es)?(?:\s+abiertas)?\s*([0-9]+(?:[.,][0-9]+)?|—)\s*kg(?!\s*\/)/i.exec(c.notes || '');
  const deNota = (s) => (!s || s === '—') ? null : num(s.replace(',', '.'));
  const mTot = /consumo total coronas a la fecha\s*([0-9]+(?:[.,][0-9]+)?)\s*L/i.exec(c.notes || '');
  const mTotKg = /consumo total (chumaceras|coronas)(?:\s+a la fecha)?\s*[:=]?\s*([0-9]+(?:[.,][0-9]+)?)\s*kg/i.exec(c.notes || '');
  const notaSinParsear = !m && !mTot && !mTotKg && /consumo/i.test(c.notes || '')
    && c.consumption_day_kg == null;
  /* Consumo TOTAL de varios días (ej. El Naranjo 470 L en 22 días,
   * Kevin 23/12/2026): guardar el periodo para promediar por día
   * en TODOS los ingenios, no tratar el total como un día. */
  const mDias = /(\d+(?:[.,]\d+)?)\s*d[ií]as\s+de\s+zafra/i.exec(c.notes || '')
    || /periodo\s*(\d+(?:[.,]\d+)?)\s*d[ií]as/i.exec(c.notes || '');
  const mHoras = /periodo\s*(\d+(?:[.,]\d+)?)\s*h\b/i.exec(c.notes || '');
  const diasPeriodo = mDias ? parseFloat(mDias[1].replace(',', '.'))
    : (mHoras ? parseFloat(mHoras[1].replace(',', '.')) / 24 : 1);
  return {
    diasPeriodo: diasPeriodo > 0 ? diasPeriodo : 1,
    chumaceras: mTot ? null : (num(c.consumption_day_kg) ?? (m ? deNota(m[1])
      : (mTotKg && /chumaceras/i.test(mTotKg[1]) ? deNota(mTotKg[2]) : null))),
    coronas: m ? deNota(m[2]) : (mTot ? deNota(mTot[1]) * 0.892
      : (mTotKg && /coronas/i.test(mTotKg[1]) ? deNota(mTotKg[2]) : null)),
    notaSinParsear,
    transmisiones: (m ? deNota(m[3]) : null) ?? (mt ? deNota(mt[1]) : null),
  };
}
function compParseInventario(notes) {
  /* Formato puede omitir lubricantes (ej. Tala: «inventario tambos
   * 46K 17, NTX 10» sin 25000). Solo el segmento tras «inventario»
   * (no toda la nota) y el ÚLTIMO segmento que traiga tambos: la
   * nota puede traer «inventario 25000 en blanco» del prellenado y
   * después el inventario real del registro (Tala B 21/12). */
  const t = notes || '';
  if (!/inventario/i.test(t)) return null;
  let resultado = null;
  t.split(/inventario/i).slice(1).forEach((parte) => {
    const seg = parte.slice(0, 90);
    const ns = (re) => { const m = re.exec(seg); if (!m) return null;
      const v = parseFloat(String(m[1]).replace(',', '.')); return isNaN(v) ? null : v; };
    const r = { '46K': ns(/46K\s*([0-9]+(?:[.,][0-9]+)?)/i) ?? ns(/([0-9]+(?:[.,][0-9]+)?)\s*tambos?\s*46K/i),
      NTX: ns(/NTX\s*([0-9]+(?:[.,][0-9]+)?)/i) ?? ns(/([0-9]+(?:[.,][0-9]+)?)\s*(?:tambos?\s*)?NTX/i),
      BR25000: ns(/(?:BR\s*)?25000\s*([0-9]+(?:[.,][0-9]+)?)/i) ?? ns(/([0-9]+(?:[.,][0-9]+)?)\s*(?:tambos?\s*)?(?:BR\s*)?25000/i) };
    if (/tambos|almac/i.test(seg) && (r['46K'] !== null || r.NTX !== null || r.BR25000 !== null)) resultado = r;
  });
  return resultado;
}

/* Balance de masas (Kevin 20/12/2026): consumo = existencia total
 * del corte anterior - existencia total de este corte + entradas.
 * Existencia total = tambos de almacén en kg + lo que queda sin
 * consumir en trasvase, coronas, transmisión y tanques Farval. */
/* Kg por tambo lleno: BR25000 trae 200 litros (Kevin 21/12/2026)
 * × densidad 0.892 = 178.4 kg, no 180. */
const COMP_KG_TAMBO = { '46K': 180, NTX: 190, Viscopren: 190, BR25000: 178.4 };
/* Lo que queda sin consumir en sistemas, por aplicación:
 * chumaceras = trasvase + Farval 1 + Farval 2; coronas = su tambo;
 * transmisiones = su tambo (Ameca). null = sin dato de esa
 * aplicación en el registro. */
function compSistemasKgPorAplicacion(notes, ingenio) {
  const t = notes || '';
  const num = (re) => { const m = re.exec(t); return m ? parseFloat(m[1].replace(',', '.')) : null; };
  const val = (x) => (!x || x === '—') ? null : parseFloat(String(x).replace(',', '.'));
  const porAp = { chumaceras: null, coronas: null, transmisiones: null };
  const suma = (ap, v) => {
    if (v !== null && v !== undefined && !isNaN(v)) porAp[ap] = (porAp[ap] || 0) + v;
  };
  /* Existencias escritas en kg (foto/Kara). Si un sistema no trae kg
   * escrito —registro manual del técnico—, se calcula desde su medida
   * del mismo registro: tambos por NIVEL y Farval por VACÍO (Kevin),
   * factor según lubricante del ingenio. Sin esto el balance contaba
   * solo el almacén y un tambo recién puesto en trasvase/coronas
   * parecía ya consumido. */
  const lubs = (typeof lubricantesDeIngenio === 'function')
    ? lubricantesDeIngenio(ingenio || '') : { chumaceras: '46K', coronas: '46K', transmisiones: '46K' };
  const factor = (tipo, lub) => (typeof cgFactorKgCm === 'function')
    ? cgFactorKgCm(tipo, lub || '46K', ingenio)
    : (tipo === 'farval' ? 1.496 : 2.345);
  const ex = /existencias kg trasvase\s*([0-9]+(?:[.,][0-9]+)?|—),\s*coronas\s*([0-9]+(?:[.,][0-9]+)?|—),\s*Farval 1\s*([0-9]+(?:[.,][0-9]+)?|—),\s*Farval 2\s*([0-9]+(?:[.,][0-9]+)?|—)/i.exec(t);
  const med = /medidas\s*\((cm|pulgadas)\)\s*trasvase\s*([0-9]+(?:[.,][0-9]+)?|—),\s*coronas\s*([0-9]+(?:[.,][0-9]+)?|—),\s*Farval 1\s*([0-9]+(?:[.,][0-9]+)?|—),\s*Farval 2\s*([0-9]+(?:[.,][0-9]+)?|—)/i.exec(t);
  const traKg = num(/transmisi[oó]n existencia kg\s*([0-9]+(?:[.,][0-9]+)?)/i);
  const traMed = /transmisi[oó]n medida\s*([0-9]+(?:[.,][0-9]+)?|—)\s*(cm|pulgadas)?/i.exec(t)
    || /medidas cm[^;]*transmisi[oó]n\s*([0-9]+(?:[.,][0-9]+)?)\s*(?:,|;|\/)/i.exec(t);
  if (ex || med || traKg !== null || (traMed && traMed[1] !== '—')) {
    const aCm = (v) => (med && /pulg/i.test(med[1])) ? v * 2.54 : v;
    const partes = [
      ['chumaceras', () => { const v = med ? val(med[2]) : null; return v === null ? null : aCm(v) * factor('tambor', lubs.chumaceras); }],
      ['coronas', () => { const v = med ? val(med[3]) : null; return v === null ? null : aCm(v) * factor('tambor', lubs.coronas); }],
      ['chumaceras', () => { const v = med ? val(med[4]) : null; return v === null ? null : Math.max(0, 77 - aCm(v)) * factor('farval', lubs.chumaceras); }],
      ['chumaceras', () => { const v = med ? val(med[5]) : null; return v === null ? null : Math.max(0, 77 - aCm(v)) * factor('farval', lubs.chumaceras); }],
    ];
    partes.forEach(([ap, desdeMedida], i) => {
      const escrito = ex ? val(ex[i + 1]) : null;
      suma(ap, escrito !== null ? escrito : desdeMedida());
    });
    if (traKg !== null) suma('transmisiones', traKg);
    else if (traMed && traMed[1] !== '—') {
      const v = val(traMed[1]);
      const cm = (traMed[2] && /pulg/i.test(traMed[2])) ? v * 2.54 : v;
      suma('transmisiones', cm * factor('tambor', lubs.transmisiones || '46K'));
    }
    return porAp;
  }
  /* Ajuste de cierre acumulado: sus kg son consumo acumulado, no
   * existencia en sistemas (Ameca 20/12). */
  if (/ajuste de cierre/i.test(t)) return porAp;
  /* Segmento de medidas/existencias escritas: «Medidas: trasvase
   * 124 kg/49 cm, coronas 168 kg/66 cm, Farval 1 68 kg/43 cm» o
   * «Medidas nivel: trasvase 53 cm/138.6 kg, coronas 32 cm/83.7 kg».
   * Sin esto el parser tomaba el consumo escrito como existencia
   * de coronas. */
  const segM = /(?:medidas(?:\s+nivel|\s+escritas)?|existencias escritas)\s*:?\s*([^;\n]*)/i.exec(t); /* ; separa, el punto decimal no */
  if (segM) {
    const seg = segM[1];
    const kgDe = (nombre) => {
      let m = new RegExp(nombre + '\\s*:?\\s*([0-9]+(?:[.,][0-9]+)?)\\s*kg', 'i').exec(seg);
      if (m) return parseFloat(m[1].replace(',', '.'));
      m = new RegExp(nombre + '\\s*:?\\s*[0-9]+(?:[.,][0-9]+)?\\s*cm\\s*/\\s*([0-9]+(?:[.,][0-9]+)?)\\s*kg', 'i').exec(seg);
      return m ? parseFloat(m[1].replace(',', '.')) : null;
    };
    suma('chumaceras', kgDe('trasvase'));
    suma('coronas', kgDe('coronas'));
    suma('chumaceras', kgDe('Farval 1'));
    suma('chumaceras', kgDe('Farval 2'));
    suma('transmisiones', kgDe('transmisi[oó]n'));
    if (Object.values(porAp).some((v) => v !== null)) return porAp;
  }
  suma('chumaceras', num(/trasvase\s*([0-9]+(?:[.,][0-9]+)?)\s*kg\s*\//i));
  suma('coronas', num(/(?:^|[,;]\s*)coronas\s*([0-9]+(?:[.,][0-9]+)?)\s*kg\s*\//i));
  const corL = num(/tambo coronas sistema\s*([0-9]+(?:[.,][0-9]+)?)\s*L/i);
  if (corL !== null && porAp.coronas === null) suma('coronas', corL * 0.892);
  suma('chumaceras', num(/Farval 1(?: y 2)?\s*([0-9]+(?:[.,][0-9]+)?)\s*kg\s*\//i));
  suma('chumaceras', num(/Farval 2\s*([0-9]+(?:[.,][0-9]+)?)\s*kg\s*\//i));
  suma('transmisiones', num(/transmisi[oó]n\s*([0-9]+(?:[.,][0-9]+)?)\s*kg\s*\//i));
  return porAp;
}
function compSistemasKg(notes, ingenio) {
  const porAp = compSistemasKgPorAplicacion(notes, ingenio);
  const vals = Object.values(porAp).filter((v) => v !== null);
  return vals.length ? vals.reduce((a, v) => a + v, 0) : null;
}
/* Promedio kg/día de los últimos 7 días de registro (Kevin
 * 21/12/2026, para «para cuántos días alcanza» en el Compendio):
 * fusiona Consumo del día (tank_logs) con Registro del día
 * (captures manda en los sistemas que trae), último valor por
 * fecha y sistema sumando tándems (Tala A+B juntos, como el
 * Compendio). Con menos de 7 días reportados se promedian los que
 * haya y se dice cuántos fueron. capturas: [{fecha, kg:{...}}];
 * consumos: [{fecha, sistema, kgDia}]. */
function compPromedioUltimos7(capturas, consumos) {
  const porFechaSistema = new Map();
  const acumular = (mapa, fecha, sistema, kg) => {
    if (!fecha || !sistema || kg === null || kg === undefined || isNaN(Number(kg))) return;
    const clave = `${fecha}|${sistema}`;
    mapa.set(clave, (mapa.get(clave) || 0) + Number(kg));
  };
  (consumos || []).forEach((c) => { if (c) porFechaSistema.set(`${c.fecha}|${c.sistema}`, { kgDia: c.kgDia, dias: Number(c.dias) > 0 ? Number(c.dias) : 1 }); });
  const deCapturas = new Map();
  (capturas || []).forEach((c) => {
    if (!c || !c.kg) return;
    const dias = Number(c.dias) > 0 ? Number(c.dias) : 1;
    ['chumaceras', 'coronas', 'transmisiones'].forEach((k) => {
      if (c.kg[k] === null || c.kg[k] === undefined) return;
      const diasCampo = Number(c.diasPorCampo && c.diasPorCampo[k]) > 0
        ? Number(c.diasPorCampo[k]) : dias;
      deCapturas.set(`${c.fecha}|${k}`, { kgDia: Number(c.kg[k]) / diasCampo, dias: diasCampo });
    });
  });
  /* tank_logs manda: trae periodo real (horas) y kg/día; la captura
   * del mismo día trae el total del periodo sin días (Tala 21/12:
   * 59.3 kg en 48 h se promediaba como 59.3 kg/día). */
  deCapturas.forEach((v, clave) => { if (!porFechaSistema.has(clave)) porFechaSistema.set(clave, v); });
  const promedio = {};
  for (const ap of ['chumaceras', 'coronas', 'transmisiones']) {
    const vals = [...porFechaSistema.entries()]
      .filter(([k]) => k.endsWith('|' + ap))
      .map(([, v]) => (typeof v === 'number' ? { kgDia: v, dias: 1 } : v));
    const diasTot = vals.reduce((a, v) => a + (v.dias || 1), 0);
    promedio[ap] = vals.length
      ? { kgDia: vals.reduce((a, v) => a + v.kgDia * (v.dias || 1), 0) / diasTot, dias: Math.round(diasTot) }
      : null;
  }
  return promedio;
}
function compExistenciaTotal(c) {
  const inv = compParseInventario(c.notes);
  if (!inv) return null;
  let total = 0, hay = false;
  Object.entries(inv).forEach(([k, v]) => { if (v !== null) { total += v * COMP_KG_TAMBO[k]; hay = true; } });
  const sis = compSistemasKg(c.notes, c.ingenio);
  if (sis !== null) { total += sis; hay = true; }
  return hay ? total : null;
}
function compEntradasKg(c) {
  const m = /entradas tambos 46K\s*([0-9]+(?:[.,][0-9]+)?),\s*NTX\s*([0-9]+(?:[.,][0-9]+)?),\s*25000\s*([0-9]+(?:[.,][0-9]+)?)/i.exec(c.notes || '');
  if (!m) return null;
  return parseFloat(m[1]) * 180 + parseFloat(m[2]) * 190 + parseFloat(m[3]) * 178.4;
}
/* Paginación Supabase (v83): sin límite silencioso de 5000. */
async function compTraerTodo(consulta) {
  const filas = []; const paso = 1000;
  for (let desde = 0; ; desde += paso) {
    const { data, error } = await consulta().range(desde, desde + paso - 1);
    if (error) throw error;
    filas.push(...(data || []));
    if (!data || data.length < paso) break;
  }
  return filas;
}
async function loadCompendio() {
  const el = $('compendio-out');
  if (!el) return;
  if (typeof esAdminChecador === 'function' && !esAdminChecador()) {
    el.innerHTML = '<p class="muted">Solo nivel 3 (administradores).</p>'; return;
  }
  const fechaEl = $('compendio-semana');
  /* Abre en la última semana completa (domingo-sábado anterior):
   * la semana en curso aún no tiene consumo y marcaba «sin
   * reporte» (Kevin 20/12/2026). */
  if (fechaEl && !fechaEl.value) fechaEl.value = compSumDias(todayMX(), -7);
  let domingo = compDomingo((fechaEl && fechaEl.value) || todayMX());
  let sabado = compSumDias(domingo, 6);
  const nota = $('compendio-semana-nota');
  if (nota) nota.textContent = `Semana del domingo ${domingo} al sábado ${sabado}. Programa por semana según las hojas «anterior» del semáforo (primeras semanas con asentamiento); semana del ingenio desde su inicio de zafra conocido. A la fecha: suma de incrementos de programa hasta esa semana.`;
  el.innerHTML = '<p class="muted">Cargando…</p>';
  try {
    let rows = [];
    if (!testMode) {
      const data = await compTraerTodo(() => sb.from('captures')
        .select('client_uuid,ingenio_id,capture_date,consumption_day_kg,notes,created_at')
        .lte('capture_date', todayMX()).order('created_at', { ascending: true }));
      rows = (data || []).map((c) => ({ ...c, ingenio: ingenioNombrePorId(c.ingenio_id), hora: c.created_at }));
    }
    const locales = registrosLocales().filter((r) => r.capture_date && r.capture_date <= todayMX())
      .map((r) => ({ ...r, hora: r.guardadoAt || null }));
    const porUuid = new Map();
    [...rows, ...locales].forEach((r) => porUuid.set(r.client_uuid || `${r.ingenio}|${r.capture_date}|${r.hora}`, r));
    /* Si hay capturas en la semana en curso y Kevin no eligió
     * semana, abrir en esa semana para que se vean (El Naranjo
     * 22/12/2026 no aparecía en la última completa). */
    if (fechaEl && !fechaEl.dataset.tocada) {
      const ultima = [...porUuid.values()].map((r) => r.capture_date).filter(Boolean).sort().pop();
      if (ultima && ultima > sabado) {
        domingo = compDomingo(ultima); sabado = compSumDias(domingo, 6);
        fechaEl.value = domingo;
        if (nota) nota.textContent = `Semana del domingo ${domingo} al sábado ${sabado} (con los registros más recientes). Programa por semana según el semáforo; semana del ingenio desde su inicio de zafra conocido.`;
      }
    }
    /* Último registro por ingenio y día; Tala A y B separados. */
    const porIngDia = new Map();
    [...porUuid.values()].sort((a, b) => String(a.hora || '').localeCompare(String(b.hora || '')))
      .forEach((r) => {
        if (!r.ingenio || !r.capture_date) return;
        const base = compClave(r.ingenio);
        porIngDia.set(`${base}|${r.capture_date}`, { ...r, _base: base });
      });
    const dias = [...porIngDia.values()];
    /* Consumo del día (tank_logs) de la semana elegida, para el
     * promedio de los últimos 7 días de registro de «para cuántos
     * días alcanza» (Kevin 21/12/2026). Si falla, el promedio
     * sigue con captures y lo local de este teléfono. */
    const consumosPorBase = {};
    try {
      const circuitoSistema = { chumaceras: 'chumaceras', coronas: 'coronas', transmisiones: 'transmisiones' };
      const vistos = new Set();
      const agregarTank = (t, ingenioNombre) => {
        const sistema = circuitoSistema[normTexto(t.circuit || '')];
        const fecha = String(t.log_date || '').slice(0, 10);
        if (!sistema || !fecha || fecha > sabado || !ingenioNombre) return;
        if (t.client_uuid) { if (vistos.has(t.client_uuid)) return; vistos.add(t.client_uuid); }
        const horas = Number(t.hours_measured) || 24;
        let kgDia = (t.consumption_24h_kg === null || t.consumption_24h_kg === undefined)
          ? null : Number(t.consumption_24h_kg);
        /* Periodo multi-día en TODOS los ingenios: el promedio es
         * total ÷ días del periodo (hours_measured), aunque
         * consumption_24h traiga el total. */
        if (t.consumption_kg !== null && t.consumption_kg !== undefined
            && (horas > 24 || kgDia === null || isNaN(kgDia))) {
          kgDia = Number(t.consumption_kg) / (horas / 24);
        }
        if (kgDia === null || isNaN(kgDia)) return;
        if (kgDia <= 0) { /* periodo sí sirve para promediar la captura */
          const base0 = compClave(ingenioNombre);
          (consumosPorBase[base0] = consumosPorBase[base0] || [])
            .push({ fecha, sistema, kgDia: null, dias: Math.max(1, horas / 24), kgTotal: 0, invalido: true });
          return;
        }
        if (/ajuste cierre|tecnico:\s*prueba/i.test(t.notes || '')) return;
        const base = compClave(ingenioNombre);
        (consumosPorBase[base] = consumosPorBase[base] || [])
          .push({ fecha, sistema, kgDia, dias: Math.max(1, horas / 24), kgTotal: Number(t.consumption_kg) || kgDia * Math.max(1, horas / 24), escritoDia: /kg\/día escrito/i.test(t.notes || '') });
      };
      if (!testMode) {
        const tanks = await compTraerTodo(() => sb.from('tank_logs')
          .select('client_uuid,ingenio_id,log_date,circuit,consumption_24h_kg,consumption_kg,hours_measured,notes,created_at')
          .lte('log_date', sabado)
          .order('created_at', { ascending: true }));
        (tanks || []).forEach((t) => agregarTank(t, ingenioNombrePorId(t.ingenio_id)));
      }
      for (const it of await localRows('tank_logs')) {
        if (!testMode && it.testOnly) continue;
        agregarTank(it.payload, it.payload.ingenio || ingenioNombrePorId(it.payload.ingenio_id));
      }
    } catch (e) { /* promedio solo con captures */ }
    /* Kevin 23/12/2026: si el técnico vuelve cada 3 o más días, el
     * consumo total entre visitas se divide entre los días que tardó
     * en volver a haber dato. Aplica a tank_logs sin periodo explícito
     * mayor a un día y que no vengan ya como kg/día escrito. */
    Object.values(consumosPorBase).forEach((lista) => {
      const previos = {};
      lista.filter((c) => !c.invalido).sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)))
        .forEach((c) => {
          const prev = previos[c.sistema];
          if (prev && (c.dias || 1) <= 1 && !c.escritoDia) {
            const hueco = compDiasEntre(prev, c.fecha) - 1;
            if (hueco > 1) { c.dias = hueco; c.kgDia = c.kgTotal / hueco; }
          }
          previos[c.sistema] = c.fecha;
        });
    });
    /* Chumaceras/coronas cambiadas: conteo en hallazgos cuyo título
     * lo diga; si no hay registro, se muestra «—», no un cero. */
    let cambiadas = {};
    try {
      let anoms = [];
      if (!testMode) {
        const data = await compTraerTodo(() => sb.from('anomalies')
          .select('title,anomaly_date,ingenio_id,created_at'));
        anoms = (data || []).map((a) => ({ ...a, ingenio: ingenioNombrePorId(a.ingenio_id) }));
      }
      for (const it of await localRows('anomalies')) {
        if (!testMode && it.testOnly) continue;
        anoms.push({ ...it.payload, ingenio: anIngenioNombre(it.payload) });
      }
      anoms.forEach((a) => {
        const f = (a.anomaly_date || String(a.created_at || '').slice(0, 10));
        if (!f || f > sabado || !a.ingenio) return;
        const base = compClave(a.ingenio);
        const t = normTexto(a.title || '');
        cambiadas[base] = cambiadas[base] || { chumaceras: 0, coronas: 0, hay: false };
        if (/chumacera/.test(t) && /cambiad|reemplaz|sustitu/.test(t)) { cambiadas[base].chumaceras++; cambiadas[base].hay = true; }
        if (/corona/.test(t) && /cambiad|reemplaz|sustitu/.test(t)) { cambiadas[base].coronas++; cambiadas[base].hay = true; }
      });
    } catch (e) { cambiadas = {}; }
    const fmt = (v) => v === null || v === undefined ? '—' : `${Math.round(v * 10) / 10} kg`;
    /* Almacén compartido Tala A+B (Kevin 23/12/2026): NO repartir
     * 60/40. Existencia total del almacén ÷ consumo diario SUMADO
     * de ambos tándems por aplicación (ej. 30+30=60 kg/día;
     * 1 tambo 46K 180 kg ÷ 60 = 3 días). Otros ingenios no
     * comparten almacén entre tarjetas. */
    /* Periodo que cubre un dato de consumo de captura: si trae
     * periodo explícito, ese total se divide entre sus días; si es
     * consumo escrito kg/día y el técnico tardó 3+ días en volver,
     * esa tasa cubre los días desde el dato anterior del mismo
     * sistema. Así la semana no suma solo los días de visita. */
    const compPeriodoCaptura = (b, r, campo) => {
      const parsed = compParseKg(r); const v = parsed[campo];
      if (v === null || v === undefined) return null;
      if ((parsed.diasPeriodo || 1) > 1) {
        return { dias: parsed.diasPeriodo, kgDia: v / parsed.diasPeriodo };
      }
      const prev = dias.filter((x) => x._base === b && x.capture_date < r.capture_date
          && !/ajuste de cierre/i.test(x.notes || '') && compParseKg(x)[campo] !== null)
        .map((x) => x.capture_date).sort().pop();
      const hueco = prev ? compDiasEntre(prev, r.capture_date) - 1 : 1;
      return { dias: Math.max(1, hueco), kgDia: v };
    };
    const compPromedioBase = (b) => {
      const sem = dias.filter((r) => r._base === b && r.capture_date >= domingo && r.capture_date <= sabado);
      return compPromedioUltimos7(
        sem.filter((r) => !/ajuste de cierre/i.test(r.notes || '')).map((r) => {
          const kg = {}; const diasPorCampo = {};
          ['chumaceras', 'coronas', 'transmisiones'].forEach((campo) => {
            const per = compPeriodoCaptura(b, r, campo);
            if (per) { diasPorCampo[campo] = per.dias; kg[campo] = per.kgDia * per.dias; }
          });
          return { fecha: r.capture_date, kg, diasPorCampo };
        }),
        (consumosPorBase[b] || []).filter((c) => !c.invalido && c.fecha >= domingo && c.fecha <= sabado));
    };
    const compSisBase = (b) => [...dias.filter((r) => r._base === b && r.capture_date <= sabado)]
      .sort((a, c) => String(a.capture_date).localeCompare(String(c.capture_date)) ||
        String(a.hora || '').localeCompare(String(c.hora || '')))
      .map((r) => compSistemasKgPorAplicacion(r.notes, r.ingenio))
      .filter((x) => Object.values(x).some((v) => v !== null)).pop() || null;
    const compInvBase = (b) => {
      const invs = dias.filter((r) => r._base === b && r.capture_date <= sabado && compParseInventario(r.notes))
        .sort((a, c) => String(a.capture_date).localeCompare(String(c.capture_date)));
      return invs.length ? { inv: compParseInventario(invs[invs.length - 1].notes), fecha: invs[invs.length - 1].capture_date } : null;
    };
    const talaProm = { a: compPromedioBase('tala tandem a'), b: compPromedioBase('tala tandem b') };
    const talaSis = { a: compSisBase('tala tandem a'), b: compSisBase('tala tandem b') };
    const talaInv = [compInvBase('tala tandem a'), compInvBase('tala tandem b')].filter(Boolean)
      .sort((a, b) => String(a.fecha).localeCompare(String(b.fecha))).pop() || null;
    const tarjetas = COMPENDIO_INGENIOS.map((nombre) => {
      const base = compClave(nombre);
      const prog = PROGRAMA_SEMANAL[base];
      const mios = dias.filter((r) => r._base === base && r.capture_date <= sabado);
      const semana = mios.filter((r) => r.capture_date >= domingo && r.capture_date <= sabado);
      /* Corte real de la semana: último día con dato (captura o
       * tank) dentro de la semana, no hoy. Programa y real se
       * comparan sobre el MISMO periodo; antes el programa iba a
       * miércoles y el real solo a martes (-25% artificial). */
      const fechasSemana = [...semana.map((r) => r.capture_date),
        ...(consumosPorBase[base] || []).filter((c) => !c.invalido && c.fecha >= domingo && c.fecha <= sabado).map((c) => c.fecha)]
        .filter((f) => f <= todayMX()).sort();
      const corteSemana = fechasSemana.length ? fechasSemana[fechasSemana.length - 1]
        : (sabado <= todayMX() ? sabado : todayMX());
      const diasSemana = Math.max(1, Math.min(7, compDiasEntre(domingo, corteSemana)));
      const suma = (lista, campo, prorratearSemana) => {
        let s = null;
        lista.forEach((r) => {
          const parsed = compParseKg(r); const v = parsed[campo];
          if (v === null) return;
          const dias = parsed.diasPeriodo > 0 ? parsed.diasPeriodo : 1;
          s = (s || 0) + (prorratearSemana ? v * Math.min(diasSemana, dias) / dias : v);
        });
        return s;
      };
      const esAjuste = (r) => /ajuste de cierre/i.test(r.notes || '');
      const realSemanaCaptura = (campo) => {
        let s = null;
        dias.filter((r) => r._base === base && !esAjuste(r)).forEach((r) => {
          const per = compPeriodoCaptura(base, r, campo);
          if (!per) return;
          const ini = compSumDias(r.capture_date, -(Math.ceil(per.dias) - 1));
          const desde = ini > domingo ? ini : domingo;
          const hasta = r.capture_date < sabado ? r.capture_date : sabado;
          if (desde > hasta) return;
          const solape = Math.min(per.dias, compDiasEntre(desde, hasta));
          if (solape > 0) s = (s || 0) + per.kgDia * solape;
        });
        return s;
      };
      let realSemCh = realSemanaCaptura('chumaceras');
      let realSemCor = realSemanaCaptura('coronas');
      let realFechaCh = suma(mios, 'chumaceras'), realFechaCor = suma(mios, 'coronas');
      /* Tank-only (sin captura ese día/sistema): suma a semana y a
       * la fecha; si hay captura, la captura ya trae ese consumo. */
      const fechasCap = new Set();
      mios.filter((r) => !esAjuste(r)).forEach((r) => { const kg = compParseKg(r);
        ['chumaceras', 'coronas'].forEach((k) => { if (kg[k] !== null) fechasCap.add(`${r.capture_date}|${k}`); }); });
      (consumosPorBase[base] || []).forEach((c) => {
        if (c.invalido) return;
        if (fechasCap.has(`${c.fecha}|${c.sistema}`)) return;
        const dias = c.dias || 1;
        const ini = compSumDias(c.fecha, -(Math.ceil(dias) - 1));
        const solape = Math.max(0, compDiasEntre(ini > domingo ? ini : domingo,
          c.fecha < sabado ? c.fecha : sabado) - ((ini > domingo ? ini : domingo) > (c.fecha < sabado ? c.fecha : sabado) ? 1 : 0));
        const kgSem = c.kgDia * Math.min(dias, solape);
        /* Cierre acumulado ya incluye tank hasta su fecha: no duplicar a la fecha. */
        const fechaAjuste = mios.filter(esAjuste).map((r) => r.capture_date).sort().pop();
        const sumaFecha = !(fechaAjuste && c.fecha <= fechaAjuste);
        if (c.sistema === 'chumaceras') { if (sumaFecha) realFechaCh = (realFechaCh || 0) + c.kgTotal; if (kgSem) realSemCh = (realSemCh || 0) + kgSem; }
        if (c.sistema === 'coronas') { if (sumaFecha) realFechaCor = (realFechaCor || 0) + c.kgTotal; if (kgSem) realSemCor = (realSemCor || 0) + kgSem; }
      });
      const primera = mios.length ? mios.map((r) => compSumDias(r.capture_date, -(Math.ceil(compParseKg(r).diasPeriodo || 1) - 1))).sort()[0] : null;
      const diasFecha = primera ? compDiasEntre(primera, sabado) : null;
      /* Semana del ingenio desde inicio de zafra conocido. */
      const inicioZafra = INICIO_ZAFRA[base] || primera;
      const semanaNum = compSemanaDeIngenio(inicioZafra, domingo);
      /* Semana en curso: programa prorrateado a los días
       * transcurridos (domingo a hoy), no la semana completa. */
      const hoy = todayMX();
      const frac = diasSemana / 7;
      const progSemCh0 = compProgramaSemana(prog, 'chumaceras', semanaNum);
      const progSemCor0 = compProgramaSemana(prog, 'coronas', semanaNum);
      const progSemCh = progSemCh0 === null ? null : progSemCh0 * frac;
      const progSemCor = progSemCor0 === null ? null : progSemCor0 * frac;
      const progFechaCh = (compProgramaFecha(prog, 'chumaceras', semanaNum) === null || progSemCh0 === null)
        ? compProgramaFecha(prog, 'chumaceras', semanaNum)
        : compProgramaFecha(prog, 'chumaceras', semanaNum) - progSemCh0 * (1 - frac);
      const progFechaCor = (compProgramaFecha(prog, 'coronas', semanaNum) === null || progSemCor0 === null)
        ? compProgramaFecha(prog, 'coronas', semanaNum)
        : compProgramaFecha(prog, 'coronas', semanaNum) - progSemCor0 * (1 - frac);
      const dif = (realFechaCh === null && realFechaCor === null) ? null
        : ((realFechaCh || 0) + (realFechaCor || 0)) - ((progFechaCh || 0) + (progFechaCor || 0));
      const progTotal = (progFechaCh || 0) + (progFechaCor || 0);
      /* BR25000 siempre en litros (Kevin 21/12/2026): si todo lo que
       * LAAPSA lubrica en el ingenio es BR, la diferencia global y
       * las entradas del balance también van en litros. */
      const lubsDif = (typeof lubricantesDeIngenio === 'function')
        ? lubricantesDeIngenio(nombre) : {};
      const appsDif = Object.values(lubsDif).filter(Boolean);
      const todoBRDif = appsDif.length > 0 && appsDif.every((l) => l === 'BR25000');
      const difVisible = todoBRDif ? dif / 0.892 : dif;
      let semaforo = 'gris', difTxt = 'sin programa o sin reporte';
      if (dif !== null && progTotal > 0) {
        const pct = dif / progTotal * 100;
        semaforo = dif <= 0 ? 'verde' : (pct <= 10 ? 'amarillo' : 'rojo');
        difTxt = `${dif > 0 ? '+' : ''}${Math.round(difVisible * 10) / 10} ${todoBRDif ? 'litros' : 'kg'} (${pct > 0 ? '+' : ''}${Math.round(pct * 10) / 10}%)`;
      }
      /* Balance de masas entre cortes. */
      const cortes = mios.filter((r) => compExistenciaTotal(r) !== null)
        .sort((a, b) => String(a.capture_date).localeCompare(String(b.capture_date)));
      const corteActual = cortes.filter((r) => r.capture_date <= sabado).pop() || null;
      const corteAnterior = cortes.filter((r) => r.capture_date < domingo).pop() || null;
      const entradasEntre = (desde, hasta) => {
        let s = 0, hay = false;
        mios.filter((r) => r.capture_date > desde && r.capture_date <= hasta).forEach((r) => {
          const e = compEntradasKg(r); if (e !== null) { s += e; hay = true; }
        });
        return hay ? s : null;
      };
      let balanceSemana = null, balanceFecha = null, balanceNota = '';
      /* Balance solo si es lógico: corte actual dentro de la semana,
       * distinto del anterior, sistemas completos en ambos cortes y
       * sin aumento de almacén sin entradas registradas (si entraron
       * tambos y no se registraron, el balance da negativo falso).
       * Tala: almacén compartido A+B, balance por tándem no aplica. */
      const corteCompleto = (r) => {
        if (!r) return false;
        const sis = compSistemasKgPorAplicacion(r.notes, r.ingenio);
        const lubsC = (typeof lubricantesDeIngenio === 'function') ? lubricantesDeIngenio(nombre) : {};
        return Object.entries(lubsC).filter(([, l]) => l).every(([ap]) => sis[ap] !== null);
      };
      const invKg = (r) => { const i2 = compParseInventario(r.notes); if (!i2) return null;
        return Object.entries(i2).reduce((a, [k, v]) => a + (v === null ? 0 : v * COMP_KG_TAMBO[k]), 0); };
      const balanceValido = (ant, act) => {
        if (!ant || !act || ant.capture_date >= act.capture_date) return null;
        if (!corteCompleto(ant) || !corteCompleto(act)) return null;
        if (base === 'tala tandem a' || base === 'tala tandem b') return null;
        const ent = entradasEntre(ant.capture_date, act.capture_date);
        if (ent === null && invKg(act) > invKg(ant)) return null;
        const b = compExistenciaTotal(ant) - compExistenciaTotal(act) + (ent || 0);
        return b < 0 ? null : { b, ent };
      };
      const balSem = (corteActual && corteActual.capture_date >= domingo)
        ? balanceValido(corteAnterior, corteActual) : null;
      if (balSem) {
        balanceSemana = balSem.b;
        balanceNota = `cortes ${corteAnterior.capture_date} → ${corteActual.capture_date}${balSem.ent === null ? ', sin entradas registradas (se asume 0)' : `, entradas ${Math.round(todoBRDif ? balSem.ent / 0.892 : balSem.ent)} ${todoBRDif ? 'litros' : 'kg'}`}`;
      } else if (corteActual && corteAnterior) {
        balanceNota = 'faltan cortes completos o entradas registradas';
      }
      const balFecha = cortes.length ? balanceValido(cortes[0], corteActual) : null;
      if (balFecha) balanceFecha = balFecha.b;
      const invs = mios.filter((r) => compParseInventario(r.notes))
        .sort((a, b) => String(a.capture_date).localeCompare(String(b.capture_date)));
      const inv = invs.length ? compParseInventario(invs[invs.length - 1].notes) : null;
      const invFecha = invs.length ? invs[invs.length - 1].capture_date : null;
      const camb = cambiadas[base];
      /* Para cuántos días alcanza el lubricante, por lubricante y
       * aplicación (Kevin 21/12/2026): stock total (almacén en kg
       * + lo que queda en sistemas) ÷ promedio kg/día de los
       * últimos 7 días de registro (la semana elegida). Si dos
       * aplicaciones comparten lubricante, el almacén se reparte
       * en proporción a su promedio. Solo aplicaciones que LAAPSA
       * lubrica en el ingenio. */
      const lubsIng = (typeof lubricantesDeIngenio === 'function')
        ? lubricantesDeIngenio(nombre) : { chumaceras: '46K', coronas: '46K' };
      const NOMBRE_LUB = { '46K': '46K', Viscopren: 'Viscopren NTX', BR25000: 'BR25000' };
      const aplicaciones = [
        { clave: 'chumaceras', nombre: 'Chumaceras', lubricante: lubsIng.chumaceras },
        { clave: 'coronas', nombre: 'Coronas', lubricante: lubsIng.coronas },
        { clave: 'transmisiones', nombre: 'Transmisiones abiertas', lubricante: lubsIng.transmisiones },
      ].filter((ap) => ap.lubricante);
      const promedio7 = compPromedioUltimos7(
        semana.filter((r) => !/ajuste de cierre/i.test(r.notes || '')).map((r) => { const kg = compParseKg(r);
          const diasTank = Math.max(0, ...(consumosPorBase[base] || [])
            .filter((c) => c.fecha === r.capture_date).map((c) => c.dias || 1));
          return { fecha: r.capture_date, kg, dias: Math.max(kg.diasPeriodo || 1, diasTank) }; }),
        (consumosPorBase[base] || []).filter((c) => !c.invalido && c.fecha >= domingo && c.fecha <= sabado));
      const sisUltimo = [...mios]
        .sort((a, b) => String(a.capture_date).localeCompare(String(b.capture_date)) ||
          String(a.hora || '').localeCompare(String(b.hora || '')))
        .map((r) => compSistemasKgPorAplicacion(r.notes, r.ingenio))
        .filter((s) => Object.values(s).some((v) => v !== null)).pop() || null;
      const porLubricante = {};
      aplicaciones.forEach((ap) => {
        (porLubricante[ap.lubricante] = porLubricante[ap.lubricante] || []).push(ap);
      });
      const fmt1 = (v) => Math.round(v * 10) / 10;
      /* El BR25000 siempre se cuenta en litros, no en kilos
       * (Kevin 21/12/2026): por dentro todo sigue en kg y solo
       * se convierte al mostrar (÷ densidad 0.892). */
      const enUnidad = (kg, lubricante) => lubricante === 'BR25000' ? kg / 0.892 : kg;
      const unidadDe = (lubricante) => lubricante === 'BR25000' ? 'litros' : 'kg';
      const fmtAp = (v, lubricante) => v === null || v === undefined
        ? '—' : `${fmt1(enUnidad(v, lubricante))} ${unidadDe(lubricante)}`;
      let minAlcanza = null;
      /* Existencia/consumo/alcanza por lubricante (Kevin 23/12/2026):
       * lubricante distinto por aplicación = línea por aplicación;
       * mismo lubricante en ambas = gasto diario total y días que da.
       * Tala: almacén COMPARTIDO A+B, sin reparto: existencia total
       * ÷ consumo diario sumado de ambos tándems por aplicación. */
      const esTala = base === 'tala tandem a' || base === 'tala tandem b';
      const datosAp = aplicaciones.map((ap) => {
        const claveInv = ap.lubricante === 'Viscopren' ? 'NTX' : ap.lubricante;
        let prom = promedio7[ap.clave];
        let tambos = inv ? inv[claveInv] : null;
        let kgSistemas = sisUltimo ? sisUltimo[ap.clave] : null;
        let promA = null, promB = null;
        if (esTala) {
          promA = talaProm.a[ap.clave]; promB = talaProm.b[ap.clave];
          const kgDia = (promA?.kgDia || 0) + (promB?.kgDia || 0);
          prom = (promA || promB) ? { kgDia, dias: Math.max(promA?.dias || 0, promB?.dias || 0) } : null;
          tambos = talaInv ? talaInv.inv[claveInv] : tambos;
          const sisA = talaSis.a ? talaSis.a[ap.clave] : null;
          const sisB = talaSis.b ? talaSis.b[ap.clave] : null;
          kgSistemas = (sisA === null && sisB === null) ? null : (sisA || 0) + (sisB || 0);
        }
        const kgAlmacenTotal = (tambos === null || tambos === undefined)
          ? null : tambos * COMP_KG_TAMBO[ap.lubricante];
        const kgAlmacen = kgAlmacenTotal;
        return { ap, prom, promA, promB, tambos, kgAlmacenTotal, kgAlmacen, kgSistemas };
      });
      const lineasAlcanza = [];
      const filasAlcanza = Object.entries(porLubricante).map(([lub, apps]) => {
        const ds = datosAp.filter((d) => d.ap.lubricante === lub);
        const tambos = ds[0] ? ds[0].tambos : null;
        const kgAlmacen = ds[0] ? ds[0].kgAlmacen : null;
        const kgSistemas = ds.reduce((a, d) => a + (d.kgSistemas || 0), 0);
        const haySistemas = ds.some((d) => d.kgSistemas !== null);
        const kgStock = (kgAlmacen === null && !haySistemas) ? null : (kgAlmacen || 0) + kgSistemas;
        const promTotal = ds.reduce((a, d) => a + (d.prom?.kgDia || 0), 0);
        const dias = (kgStock !== null && promTotal > 0) ? kgStock / promTotal : null;
        if (dias !== null) minAlcanza = minAlcanza === null ? dias : Math.min(minAlcanza, dias);
        const color = dias === null ? 'gris' : dias < 7 ? 'rojo' : dias <= 14 ? 'amarillo' : 'verde';
        const nombreLub = NOMBRE_LUB[lub] || lub;
        const existencia = tambos === null || tambos === undefined
          ? `Existencia ${nombreLub}: sin registrar`
          : `Existencia ${nombreLub}: ${tambos} tambos / ${fmtAp(ds[0].kgAlmacenTotal, lub)} en almacén` +
            (esTala ? ' (almacén compartido Tala A+B)' : apps.length > 1 ? ` (almacén compartido ${apps.map((a) => a.nombre.toLowerCase()).join(' + ')})` : '') +
            (haySistemas ? ` + ${fmtAp(kgSistemas, lub)} en sistemas` : '');
        const consumo = esTala && apps.length === 1
          ? `${apps[0].nombre} A+B consumen ${fmt1(enUnidad(promTotal, lub))} ${unidadDe(lub)}/día (A ${ds[0].promA ? fmt1(enUnidad(ds[0].promA.kgDia, lub)) : '—'} + B ${ds[0].promB ? fmt1(enUnidad(ds[0].promB.kgDia, lub)) : '—'})`
          : apps.length > 1
          ? `${apps.map((a) => a.nombre).join(' + ')} consumen ${fmt1(enUnidad(promTotal, lub))} ${unidadDe(lub)}/día en total (${ds.map((d) => `${d.ap.nombre} ${d.prom ? fmt1(enUnidad(d.prom.kgDia, lub)) : '—'}`).join(' + ')})`
          : `${apps[0].nombre} consume ${ds[0].prom ? fmt1(enUnidad(ds[0].prom.kgDia, lub)) : '—'} ${unidadDe(lub)}/día`;
        const cuenta = (kgStock !== null && promTotal > 0)
          ? `cuenta: ${fmtAp(kgStock, lub)} ÷ ${fmt1(enUnidad(promTotal, lub))} ${unidadDe(lub)}/día = ${fmt1(dias)} días` : 'cuenta: —';
        const lineaTxt = `${existencia} · ${consumo} · ${cuenta}`;
        lineasAlcanza.push(`<div><span class="estado-circulo ${color}"></span> ${esc(lineaTxt)}</div>`);
        return `<tr><td>Alcanza ${esc(nombreLub)}${apps.length > 1 ? '' : ' · ' + apps[0].nombre}</td><td colspan="2">${esc(lineaTxt)}</td></tr>`;
      }).join('');
      const fila = (label, p, r, lubricante) => `<tr><td>${label}</td><td>${prog ? fmtAp(p, lubricante) : '<span class="muted">sin programa</span>'}</td><td><strong>${r === null ? '<span class="muted">sin reporte</span>' : fmtAp(r, lubricante)}</strong></td></tr>`;
      /* Balance en litros solo si todo lo que lubrica LAAPSA en el
       * ingenio es BR25000; si mezcla lubricantes va en kg. */
      const todoBR = aplicaciones.length > 0 && aplicaciones.every((ap) => ap.lubricante === 'BR25000');
      const fmtBalance = (v) => todoBR ? fmtAp(v, 'BR25000') : fmt(v);
      const pctDif = (dif !== null && progTotal > 0) ? dif / progTotal * 100 : null;
      const linea = (etiqueta, real, progV, lub) => {
        const d = (real === null || progV === null || progV === undefined) ? null : real - progV;
        const pc = (d === null || !progV) ? null : d / progV * 100;
        return `<div>${etiqueta}: <strong>${real === null ? 'sin reporte' : fmtAp(real, lub)}</strong> / programa ${prog ? fmtAp(progV, lub) : 'sin programa'} · diferencia ${d === null ? '—' : (d > 0 ? '+' : '') + fmtAp(d, lub)}${pc === null ? '' : ` (${pc > 0 ? '+' : ''}${fmt1(pc)}%)`}</div>`;
      };
      const hayDatos = mios.length > 0 || (consumosPorBase[base] || []).some((c) => !c.invalido);
      const estado = !hayDatos ? 'sin-datos' : semaforo;
      const excepciones = [];
      if (minAlcanza !== null && minAlcanza < 7) excepciones.push(`stock alcanza ${fmt1(minAlcanza)} días`);
      if (semaforo === 'rojo') excepciones.push(`consumo sobre programa ${difTxt}`);
      if (mios.length && !semana.length) excepciones.push('sin reporte esta semana');
      if (!hayDatos) excepciones.push('sin datos en la app');
      const html = `<div class="card">
        <details>
        <summary style="cursor:pointer"><span class="estado-circulo ${semaforo}"></span> <strong>${esc(nombre)}</strong> · semana ${semanaNum && semanaNum >= 1 ? semanaNum : '—'}
          ${linea('Chumaceras semana', realSemCh, progSemCh, lubsIng.chumaceras)}
          ${linea('Coronas semana', realSemCor, progSemCor, lubsIng.coronas)}
          <div>Diferencia a la fecha: <strong>${esc(difTxt)}</strong>${(() => { const ini = INICIO_ZAFRA[base]; if (!ini || !mios.length) return ''; const diasZ = compDiasEntre(ini, hoy < sabado ? hoy : sabado); const diasReg = new Set([...mios.map((r) => r.capture_date), ...(consumosPorBase[base] || []).filter((c) => !c.invalido).map((c) => c.fecha)]).size; return diasReg < diasZ * 0.7 ? ` <span class="muted small">⚠ datos incompletos (${diasReg}/${diasZ} días con registro)</span>` : ''; })()}</div>${lineasAlcanza.join('')}
        </summary>
        <p class="muted small">Semana ${domingo} al ${sabado}${primera ? ` · primera captura: ${primera}` : ' · sin capturas'}${prog ? '' : ' · sin programa en el Excel'}</p>
        <table class="tabla-consumos tabla-compendio"><thead><tr><th></th><th>Programa</th><th>Real</th></tr></thead><tbody>
        ${fila('Consumo chumaceras semana', progSemCh, realSemCh, lubsIng.chumaceras)}
        ${fila('Consumo chumaceras a la fecha', progFechaCh, realFechaCh, lubsIng.chumaceras)}
        ${fila('Consumo coronas semana', progSemCor, realSemCor, lubsIng.coronas)}
        ${fila('Consumo coronas a la fecha', progFechaCor, realFechaCor, lubsIng.coronas)}
        ${base === 'ameca' ? `<tr><td>Diferencia chumaceras (46K)</td><td colspan="2"><strong>${realFechaCh === null || progFechaCh === null ? 'sin programa o sin reporte' : `${fmt1(realFechaCh - progFechaCh)} kg`}</strong></td></tr>
        <tr><td>Diferencia coronas (BR25000)</td><td colspan="2"><strong>${realFechaCor === null || progFechaCor === null ? 'sin programa o sin reporte' : `${fmt1((realFechaCor - progFechaCor) / 0.892)} litros`}</strong></td></tr>`
        : `<tr><td>Diferencia global de consumo</td><td colspan="2"><span class="estado-circulo ${semaforo}"></span> <strong>${esc(difTxt)}</strong></td></tr>`}
        ${mios.some((r) => compParseKg(r).notaSinParsear) ? '<tr><td colspan="3"><span class="muted small">⚠ Hay nota(s) de consumo que no se pudieron leer; revisar captura.</span></td></tr>' : ''}
        <tr><td>Chumaceras cambiadas a la fecha</td><td colspan="2"><strong>${camb && camb.hay ? camb.chumaceras : '—'}</strong></td></tr>
        <tr><td>Coronas cambiadas a la fecha</td><td colspan="2"><strong>${camb && camb.hay ? camb.coronas : '—'}</strong></td></tr>
        <tr><td>Existencia 46K</td><td colspan="2"><strong>${inv && inv['46K'] !== null ? inv['46K'] + ' tambos' : '—'}</strong></td></tr>
        <tr><td>Existencia NTX</td><td colspan="2"><strong>${inv && inv.NTX !== null ? inv.NTX + ' tambos' : '—'}</strong></td></tr>
        <tr><td>Balance semana (masas)</td><td colspan="2"><strong>${balanceSemana === null ? '<span class="muted">faltan cortes</span>' : fmtBalance(balanceSemana)}</strong>${balanceNota ? ` <span class="muted small">(${balanceNota})</span>` : ''}</td></tr>
        <tr><td>Balance a la fecha (masas)</td><td colspan="2"><strong>${balanceFecha === null ? '<span class="muted">faltan cortes</span>' : fmtBalance(balanceFecha)}</strong></td></tr>
        <tr><td>Existencia BR25000</td><td colspan="2"><strong>${inv && inv.BR25000 !== null ? inv.BR25000 + ' tambos (' + fmt1(inv.BR25000 * 200) + ' litros)' : '—'}</strong>${invFecha ? ` <span class="muted small">(inventario del ${invFecha})</span>` : ''}</td></tr>
        ${filasAlcanza}
        </tbody></table>
        </details></div>`;
      return { nombre, estado, semaforo, excepciones, html };
    });
    const lunesEl = document.getElementById('compendio-lunes');
    if (lunesEl) lunesEl.innerHTML = new Date(todayMX() + 'T12:00:00').getDay() === 1
      ? '<div class="notice warn"><strong>Semáforo lunes:</strong> falta el conteo de inicio de turno por ingenio antes de mover tambores (tambos almacén por lubricante, entradas de la semana y medidas en sistema). Sin ese conteo el balance de masas queda con cortes anteriores.</div>' : '';
    const orden = { rojo: 0, amarillo: 1, verde: 2, gris: 3, 'sin-datos': 4 };
    const soloRojos = document.getElementById('compendio-solo-rojos');
    const ordenadas = [...tarjetas].sort((a, b) => (orden[a.estado] ?? 3) - (orden[b.estado] ?? 3));
    const exc = ordenadas.filter((t) => t.excepciones.length);
    const excHtml = exc.length ? `<div class="card"><h3 style="margin-top:0">⚠ Excepciones</h3>${exc.map((t) => `<div class="list-item"><span class="estado-circulo ${t.semaforo}"></span> <strong>${esc(t.nombre)}</strong>: ${esc(t.excepciones.join(' · '))}</div>`).join('')}</div>` : '';
    const visibles = (soloRojos && soloRojos.checked) ? ordenadas.filter((t) => t.estado === 'rojo') : ordenadas;
    el.innerHTML = excHtml + (visibles.length ? visibles.map((t) => t.html).join('') : '<p class="muted">Sin ingenios en rojo esta semana.</p>');
  } catch (e) {
    el.innerHTML = `<p class="muted small">No se pudo cargar el compendio (${esc(e.message || e)}).</p>`;
  }
}
document.addEventListener('DOMContentLoaded', () => {
  const f = $('compendio-semana');
  if (f) f.addEventListener('change', () => { f.dataset.tocada = '1'; loadCompendio(); });
  const prev = $('compendio-prev'), next = $('compendio-next');
  const mover = (n) => {
    const el = $('compendio-semana'); if (!el) return;
    el.dataset.tocada = '1'; el.value = compSumDias(compDomingo(el.value || todayMX()), n);
    loadCompendio();
  };
  const sr = $('compendio-solo-rojos'); if (sr) sr.addEventListener('change', loadCompendio);
  if (prev) prev.addEventListener('click', () => mover(-7));
  if (next) next.addEventListener('click', () => mover(7));
});
