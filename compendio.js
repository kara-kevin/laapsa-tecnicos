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
 *  Tala (anterior): chum 44.55*7, coronas 23.17*7, sin llenado.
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
  'tala': {
    chumaceras: { semanas: [], kgDia: 44.55 },
    coronas: { semanas: [], kgDia: 23.17 },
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
function compParametroKgDia(ingenio, sistema, semanaNum) {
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
/* Semana del ingenio (1-based) en una fecha, desde su primera
 * captura en la app: semana 1 = semana domingo-sábado de esa
 * captura. null si no hay primera captura o la fecha es anterior. */
function compSemanaDeIngenio(primera, fecha) {
  if (!primera || !fecha) return null;
  const n = Math.round((new Date(compDomingo(fecha) + 'T12:00:00Z')
    - new Date(compDomingo(primera) + 'T12:00:00Z')) / 604800000) + 1;
  return n >= 1 ? n : null;
}
/* Columnas del Compendio del Excel (Tala A+B juntos, como en el
 * archivo) + Pedernales, que no trae columna en el Excel. */
const COMPENDIO_INGENIOS = [
  'Plan de San Luis', 'Tres Valles', 'Adolfo López Mateos', 'Tala',
  'San Rafael de Pucte', 'Ameca', 'El Mante', 'Pánuco', 'El Naranjo',
  'Santa Rosalía la Chontalpa', 'San Nicolás', 'Pedernales',
];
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
  const m = /consumo(?:\s+escrito)?\s+chumaceras\s*([0-9]+(?:[.,][0-9]+)?|—)\s*kg,\s*coronas\s*([0-9]+(?:[.,][0-9]+)?|—)\s*kg/i.exec(c.notes || '');
  const deNota = (s) => (!s || s === '—') ? null : num(s.replace(',', '.'));
  return {
    chumaceras: num(c.consumption_day_kg) ?? (m ? deNota(m[1]) : null),
    coronas: m ? deNota(m[2]) : null,
  };
}
function compParseInventario(notes) {
  const inv = /inventario tambos 46K\s*([^,;]+),\s*NTX\s*([^,;]+),\s*25000\s*([^;]+)/i.exec(notes || '');
  if (!inv) return null;
  const n = (s) => { const v = parseFloat(String(s).replace(',', '.')); return isNaN(v) ? null : v; };
  const r = { '46K': n(inv[1]), NTX: n(inv[2]), BR25000: n(inv[3]) };
  return (r['46K'] === null && r.NTX === null && r.BR25000 === null) ? null : r;
}

/* Balance de masas (Kevin 20/12/2026): consumo = existencia total
 * del corte anterior - existencia total de este corte + entradas.
 * Existencia total = tambos de almacén en kg + lo que queda sin
 * consumir en trasvase, coronas, transmisión y tanques Farval. */
const COMP_KG_TAMBO = { '46K': 180, NTX: 190, BR25000: 180 };
function compSistemasKg(notes) {
  const t = notes || '';
  const num = (re) => { const m = re.exec(t); return m ? parseFloat(m[1].replace(',', '.')) : null; };
  let total = null;
  const suma = (v) => { if (v !== null && !isNaN(v)) total = (total || 0) + v; };
  const ex = /existencias kg trasvase\s*([0-9]+(?:[.,][0-9]+)?|—),\s*coronas\s*([0-9]+(?:[.,][0-9]+)?|—),\s*Farval 1\s*([0-9]+(?:[.,][0-9]+)?|—),\s*Farval 2\s*([0-9]+(?:[.,][0-9]+)?|—)/i.exec(t);
  if (ex) { [1,2,3,4].forEach((i) => { if (ex[i] !== '—') suma(parseFloat(ex[i].replace(',', '.'))); }); return total; }
  suma(num(/trasvase\s*([0-9]+(?:[.,][0-9]+)?)\s*kg/i));
  suma(num(/(?:^|[,;]\s*)coronas\s*([0-9]+(?:[.,][0-9]+)?)\s*kg/i));
  suma(num(/Farval 1(?: y 2)?\s*([0-9]+(?:[.,][0-9]+)?)\s*kg/i));
  suma(num(/Farval 2\s*([0-9]+(?:[.,][0-9]+)?)\s*kg/i));
  suma(num(/transmisi[oó]n\s*([0-9]+(?:[.,][0-9]+)?)\s*kg/i));
  return total;
}
function compExistenciaTotal(c) {
  const inv = compParseInventario(c.notes);
  if (!inv) return null;
  let total = 0, hay = false;
  Object.entries(inv).forEach(([k, v]) => { if (v !== null) { total += v * COMP_KG_TAMBO[k]; hay = true; } });
  const sis = compSistemasKg(c.notes);
  if (sis !== null) { total += sis; hay = true; }
  return hay ? total : null;
}
function compEntradasKg(c) {
  const m = /entradas tambos 46K\s*([0-9]+(?:[.,][0-9]+)?),\s*NTX\s*([0-9]+(?:[.,][0-9]+)?),\s*25000\s*([0-9]+(?:[.,][0-9]+)?)/i.exec(c.notes || '');
  if (!m) return null;
  return parseFloat(m[1]) * 180 + parseFloat(m[2]) * 190 + parseFloat(m[3]) * 180;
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
  const domingo = compDomingo((fechaEl && fechaEl.value) || todayMX());
  const sabado = compSumDias(domingo, 6);
  const nota = $('compendio-semana-nota');
  if (nota) nota.textContent = `Semana del domingo ${domingo} al sábado ${sabado}. Programa por semana según las hojas «anterior» del semáforo (primeras semanas con asentamiento); semana del ingenio desde su primera captura en la app. A la fecha: suma de incrementos de programa hasta esa semana.`;
  el.innerHTML = '<p class="muted">Cargando…</p>';
  try {
    let rows = [];
    if (!testMode) {
      const { data, error } = await sb.from('captures')
        .select('client_uuid,ingenio_id,capture_date,consumption_day_kg,notes,created_at')
        .lte('capture_date', sabado).order('created_at', { ascending: true }).limit(5000);
      if (error) throw error;
      rows = (data || []).map((c) => ({ ...c, ingenio: ingenioNombrePorId(c.ingenio_id), hora: c.created_at }));
    }
    const locales = registrosLocales().filter((r) => r.capture_date && r.capture_date <= sabado)
      .map((r) => ({ ...r, hora: r.guardadoAt || null }));
    const porUuid = new Map();
    [...rows, ...locales].forEach((r) => porUuid.set(r.client_uuid || `${r.ingenio}|${r.capture_date}|${r.hora}`, r));
    /* Último registro por ingenio y día (Tala A+B se suman como un
     * solo ingenio, igual que la columna Tala del Excel). */
    const porIngDia = new Map();
    [...porUuid.values()].sort((a, b) => String(a.hora || '').localeCompare(String(b.hora || '')))
      .forEach((r) => {
        if (!r.ingenio || !r.capture_date) return;
        const base = normTexto(String(r.ingenio).split('·')[0]);
        porIngDia.set(`${base}|${normTexto(r.ingenio)}|${r.capture_date}`, { ...r, _base: base });
      });
    const dias = [...porIngDia.values()];
    /* Chumaceras/coronas cambiadas: conteo en hallazgos cuyo título
     * lo diga; si no hay registro, se muestra «—», no un cero. */
    let cambiadas = {};
    try {
      let anoms = [];
      if (!testMode) {
        const { data } = await sb.from('anomalies')
          .select('title,anomaly_date,ingenio_id,created_at').limit(1000);
        anoms = (data || []).map((a) => ({ ...a, ingenio: ingenioNombrePorId(a.ingenio_id) }));
      }
      for (const it of await localRows('anomalies')) {
        if (!testMode && it.testOnly) continue;
        anoms.push({ ...it.payload, ingenio: anIngenioNombre(it.payload) });
      }
      anoms.forEach((a) => {
        const f = (a.anomaly_date || String(a.created_at || '').slice(0, 10));
        if (!f || f > sabado || !a.ingenio) return;
        const base = normTexto(String(a.ingenio).split('·')[0]);
        const t = normTexto(a.title || '');
        cambiadas[base] = cambiadas[base] || { chumaceras: 0, coronas: 0, hay: false };
        if (/chumacera/.test(t) && /cambiad|reemplaz|sustitu/.test(t)) { cambiadas[base].chumaceras++; cambiadas[base].hay = true; }
        if (/corona/.test(t) && /cambiad|reemplaz|sustitu/.test(t)) { cambiadas[base].coronas++; cambiadas[base].hay = true; }
      });
    } catch (e) { cambiadas = {}; }
    const fmt = (v) => v === null || v === undefined ? '—' : `${Math.round(v * 10) / 10} kg`;
    const tarjetas = COMPENDIO_INGENIOS.map((nombre) => {
      const base = normTexto(nombre);
      const prog = PROGRAMA_SEMANAL[base];
      const mios = dias.filter((r) => r._base === base);
      const semana = mios.filter((r) => r.capture_date >= domingo && r.capture_date <= sabado);
      const suma = (lista, campo) => {
        let s = null;
        lista.forEach((r) => { const v = compParseKg(r)[campo]; if (v !== null) s = (s || 0) + v; });
        return s;
      };
      const realSemCh = suma(semana, 'chumaceras'), realSemCor = suma(semana, 'coronas');
      const realFechaCh = suma(mios, 'chumaceras'), realFechaCor = suma(mios, 'coronas');
      const primera = mios.length ? mios.map((r) => r.capture_date).sort()[0] : null;
      const diasFecha = primera ? compDiasEntre(primera, sabado) : null;
      /* Semana del ingenio desde su primera captura en la app. */
      const semanaNum = compSemanaDeIngenio(primera, domingo);
      const progSemCh = compProgramaSemana(prog, 'chumaceras', semanaNum);
      const progSemCor = compProgramaSemana(prog, 'coronas', semanaNum);
      const progFechaCh = compProgramaFecha(prog, 'chumaceras', semanaNum);
      const progFechaCor = compProgramaFecha(prog, 'coronas', semanaNum);
      const dif = (realFechaCh === null && realFechaCor === null) ? null
        : ((realFechaCh || 0) + (realFechaCor || 0)) - ((progFechaCh || 0) + (progFechaCor || 0));
      const progTotal = (progFechaCh || 0) + (progFechaCor || 0);
      let semaforo = 'gris', difTxt = 'sin programa o sin reporte';
      if (dif !== null && progTotal > 0) {
        const pct = dif / progTotal * 100;
        semaforo = dif <= 0 ? 'verde' : (pct <= 10 ? 'amarillo' : 'rojo');
        difTxt = `${dif > 0 ? '+' : ''}${Math.round(dif * 10) / 10} kg (${pct > 0 ? '+' : ''}${Math.round(pct * 10) / 10}%)`;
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
      if (corteActual && corteAnterior) {
        const ent = entradasEntre(corteAnterior.capture_date, corteActual.capture_date);
        balanceSemana = compExistenciaTotal(corteAnterior) - compExistenciaTotal(corteActual) + (ent || 0);
        balanceNota = `cortes ${corteAnterior.capture_date} → ${corteActual.capture_date}${ent === null ? ', sin entradas registradas (se asume 0)' : `, entradas ${Math.round(ent)} kg`}`;
      }
      if (corteActual && cortes.length && cortes[0].capture_date < corteActual.capture_date) {
        const ent = entradasEntre(cortes[0].capture_date, corteActual.capture_date);
        balanceFecha = compExistenciaTotal(cortes[0]) - compExistenciaTotal(corteActual) + (ent || 0);
      }
      const invs = mios.filter((r) => compParseInventario(r.notes))
        .sort((a, b) => String(a.capture_date).localeCompare(String(b.capture_date)));
      const inv = invs.length ? compParseInventario(invs[invs.length - 1].notes) : null;
      const invFecha = invs.length ? invs[invs.length - 1].capture_date : null;
      const camb = cambiadas[base];
      const fila = (label, p, r) => `<tr><td>${label}</td><td>${prog ? fmt(p) : '<span class="muted">sin programa</span>'}</td><td><strong>${r === null ? '<span class="muted">sin reporte</span>' : fmt(r)}</strong></td></tr>`;
      return `<div class="card">
        <h3 style="margin-top:0"><span class="estado-circulo ${semaforo}"></span> ${esc(nombre)}</h3>
        <p class="muted small">Semana ${domingo} al ${sabado}${primera ? ` · primera captura en la app: ${primera} (${diasFecha} días a la fecha)` : ' · sin capturas en la app'}${prog ? (semanaNum && semanaNum >= 1 ? ` · semana ${semanaNum} del ingenio · programa de la semana: chumaceras ${prog.chumaceras ? fmt(progSemCh) : 'no lubrica LAAPSA'}, coronas ${fmt(progSemCor)}` : ' · semana de programa sin determinar (sin capturas)') : ' · sin programa en el Excel'}</p>
        <table class="tabla-consumos tabla-compendio"><thead><tr><th></th><th>Programa</th><th>Real</th></tr></thead><tbody>
        ${fila('Consumo chumaceras semana', progSemCh, realSemCh)}
        ${fila('Consumo chumaceras a la fecha', progFechaCh, realFechaCh)}
        ${fila('Consumo coronas semana', progSemCor, realSemCor)}
        ${fila('Consumo coronas a la fecha', progFechaCor, realFechaCor)}
        <tr><td>Diferencia global de consumo</td><td colspan="2"><span class="estado-circulo ${semaforo}"></span> <strong>${esc(difTxt)}</strong></td></tr>
        <tr><td>Chumaceras cambiadas a la fecha</td><td colspan="2"><strong>${camb && camb.hay ? camb.chumaceras : '—'}</strong></td></tr>
        <tr><td>Coronas cambiadas a la fecha</td><td colspan="2"><strong>${camb && camb.hay ? camb.coronas : '—'}</strong></td></tr>
        <tr><td>Existencia 46K</td><td colspan="2"><strong>${inv && inv['46K'] !== null ? inv['46K'] + ' tambos' : '—'}</strong></td></tr>
        <tr><td>Existencia NTX</td><td colspan="2"><strong>${inv && inv.NTX !== null ? inv.NTX + ' tambos' : '—'}</strong></td></tr>
        <tr><td>Balance semana (masas)</td><td colspan="2"><strong>${balanceSemana === null ? '<span class="muted">faltan cortes</span>' : fmt(balanceSemana)}</strong>${balanceNota ? ` <span class="muted small">(${balanceNota})</span>` : ''}</td></tr>
        <tr><td>Balance a la fecha (masas)</td><td colspan="2"><strong>${balanceFecha === null ? '<span class="muted">faltan cortes</span>' : fmt(balanceFecha)}</strong></td></tr>
        <tr><td>Existencia BR25000</td><td colspan="2"><strong>${inv && inv.BR25000 !== null ? inv.BR25000 + ' tambos' : '—'}</strong>${invFecha ? ` <span class="muted small">(inventario del ${invFecha})</span>` : ''}</td></tr>
        </tbody></table></div>`;
    }).join('');
    el.innerHTML = tarjetas;
  } catch (e) {
    el.innerHTML = `<p class="muted small">No se pudo cargar el compendio (${esc(e.message || e)}).</p>`;
  }
}
document.addEventListener('DOMContentLoaded', () => {
  const f = $('compendio-semana');
  if (f) f.addEventListener('change', loadCompendio);
  const prev = $('compendio-prev'), next = $('compendio-next');
  const mover = (n) => {
    const el = $('compendio-semana'); if (!el) return;
    el.value = compSumDias(compDomingo(el.value || todayMX()), n);
    loadCompendio();
  };
  if (prev) prev.addEventListener('click', () => mover(-7));
  if (next) next.addEventListener('click', () => mover(7));
});
