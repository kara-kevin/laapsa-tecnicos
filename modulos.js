/* LAAPSA — módulos: Consumo del día + Fotos de reportes.
 * Se carga después de app.js y reutiliza sus globales (sb, INGENIOS,
 * esc, $, uuid, todayMX, ingenioKey, ingenioIdByKey, testMode,
 * currentUser, densities). Nunca bloquea por red: todo se guarda
 * primero en el teléfono (localStorage / IndexedDB). */
'use strict';

/* ================= Consumo del día =================
 * Formulario con todas las medidas juntas: tambo de trasvase, tambo
 * de coronas, Farval 1, Farval 2 y, solo en Ameca, tambo de
 * transmisiones abiertas. Cada medida recuerda POR USUARIO cómo la
 * mide (vacío o nivel, cm o pulgadas): la primera vez que toca el
 * campo se le pregunta con botones grandes. */
const CG_PREF_KEY_V1 = 'laapsa_medicion_pref_v1'; /* global, versión anterior */
const CG_PREF_KEY_V2 = 'laapsa_medicion_pref_v2'; /* por usuario y por medida */
const CG_HIST_KEY = 'laapsa_consumo_guiado_v1';
const CG_LECTURAS_KEY = 'laapsa_ultimas_medidas_v1';
const CG_MEDIDAS = [
  { id: 'trasvase', label: 'Tambo de trasvase', tipo: 'tambor', sistema: 'chumaceras', alturaCm: 71, vacioLlenoCm: 16, legacy: 'chumaceras-trasvase' },
  { id: 'coronas', label: 'Tambo de coronas', tipo: 'tambor', sistema: 'coronas', alturaCm: 71, vacioLlenoCm: 16, legacy: 'coronas' },
  { id: 'farval1', label: 'Tanque Farval 1', tipo: 'farval', sistema: 'chumaceras', alturaCm: 77, legacy: 'farval-1' },
  { id: 'farval2', label: 'Tanque Farval 2', tipo: 'farval', sistema: 'chumaceras', alturaCm: 77, legacy: 'farval-2' },
  { id: 'transmisiones', label: 'Tambo de transmisiones abiertas', tipo: 'tambor', sistema: 'transmisiones', alturaCm: 71, vacioLlenoCm: 16, legacy: 'transmisiones', soloAmeca: true },
];
const CG_SISTEMAS = {
  chumaceras: { label: 'Chumaceras', circuit: 'Chumaceras', tankKind: 'Farval', tipo: 'farval' },
  coronas: { label: 'Coronas', circuit: 'Coronas', tankKind: 'Tambo', tipo: 'tambor' },
  transmisiones: { label: 'Transmisiones abiertas', circuit: 'Transmisiones', tankKind: 'Tambo', tipo: 'tambor' },
};
/* Factores con 46K (densidad 0.9); se escalan por densidad del lubricante. */
const CG_FACTOR_46K = { farval: 1.496, tambor: 2.345 };
const CG_DENSIDADES = { '46K': 0.9, Viscopren: 0.889, BR25000: 0.892 };

function cgEsPanuco(ingenio) { return /p[aá]nuco/i.test(String(ingenio || '')); }
function cgFactorKgCm(tipo, lubricante, ingenio) {
  /* Kevin 20/12/2026: el tambor de Viscopren (NTX) da 2.54 kg por
   * centímetro, no el factor escalado por densidad. Pánuco
   * (Kevin 23/12/2026): tambo de 88 cm con 12 cm de vacío lleno,
   * 76 cm de grasa y 190 kg, o sea 2.50 kg/cm exactos. */
  if (tipo === 'tambor' && lubricante === 'Viscopren') return cgEsPanuco(ingenio) ? 2.50 : 2.54;
  const den = (typeof densities !== 'undefined' && densities[lubricante]) || CG_DENSIDADES[lubricante] || 0.9;
  /* Pánuco (Kevin 23/12/2026): tanque Farval 1.50972 kg/cm con NTX
   * (densidad 0.889); con otro lubricante se escala por densidad. */
  if (tipo === 'farval' && cgEsPanuco(ingenio)) return 1.50972 * (den / 0.889);
  return CG_FACTOR_46K[tipo] * (den / 0.9);
}
/* Medidas del tambor según lubricante (Kevin 20/12/2026): 87 cm de
 * alto total; lleno marca 16 cm de vacío en 46K/BR25000 y ~11 cm en
 * Viscopren. Líquido lleno = 87 - vacío lleno. */
function cgTamborMedidas(lubricante, ingenio) {
  if (lubricante === 'Viscopren' && cgEsPanuco(ingenio)) {
    return { alturaCm: 76, vacioLlenoCm: 12 };
  }
  return lubricante === 'Viscopren'
    ? { alturaCm: 76, vacioLlenoCm: 11 }
    : { alturaCm: 71, vacioLlenoCm: 16 };
}
function cgACm(valor, unidad) { return unidad === 'pulgadas' ? valor * 2.54 : valor; }
/* Consumo kg de una medida: baja el nivel = gasto. Vacío sube cuando
 * baja el nivel, por eso el signo se invierte según el modo. */
function cgConsumoMedidaKg(medida, lubricante, ayer, hoy, ingenio) {
  const nivelAyer = ayer.modo === 'vacio' ? -cgACm(ayer.valor, ayer.unidad) : cgACm(ayer.valor, ayer.unidad);
  const nivelHoy = hoy.modo === 'vacio' ? -cgACm(hoy.valor, hoy.unidad) : cgACm(hoy.valor, hoy.unidad);
  return (nivelAyer - nivelHoy) * cgFactorKgCm(medida.tipo, lubricante, ingenio);
}
/* Cambio de tambor (Kevin 20/12/2026): si se puso tambor nuevo, hoy
 * puede dar más nivel que la vez anterior. Consumo = lo que se gastó
 * del tambor anterior (anterior -> lo que quedaba al cambiarlo, vacío
 * total si no se anotó) + lo gastado del nuevo (lleno -> hoy). */
function cgConsumoCambioTamborKg(medida, lubricante, anterior, hoy, restante, pref, ingenio) {
  const tm = cgTamborMedidas(lubricante, ingenio);
  const altura = tm.alturaCm;
  const vacioLleno = tm.vacioLlenoCm;
  const restanteLectura = (restante === null || restante === undefined || isNaN(restante))
    ? { valor: pref.modo === 'vacio' ? altura + vacioLleno : 0, unidad: 'cm', modo: pref.modo }
    : { valor: restante, unidad: pref.unidad, modo: pref.modo };
  const lleno = { valor: pref.modo === 'vacio' ? vacioLleno : altura, unidad: 'cm', modo: pref.modo };
  return cgConsumoMedidaKg(medida, lubricante, anterior, restanteLectura, ingenio) +
    cgConsumoMedidaKg(medida, lubricante, lleno, hoy, ingenio);
}
function cgEsAmeca(ingenio) { return /ameca/i.test(ingenio || ''); }
/* Lubricante por sistema según el mapa fijo de Kevin (20/12/2026,
 * LUBRICANTE_POR_INGENIO en app.js). null = LAAPSA no lubrica esa
 * aplicación en ese ingenio: no se pide su medida. */
function cgLubricantesMapa() {
  const ingenio = ($('cg-ingenio') || {}).value || '';
  return typeof lubricantesDeIngenio === 'function'
    ? lubricantesDeIngenio(ingenio) : { chumaceras: '46K', coronas: '46K' };
}
function cgLubricanteSistema(sistema) {
  const sel = $('cg-lub-' + sistema);
  return (sel && sel.value) || cgLubricantesMapa()[sistema] || '46K';
}
/* Al elegir ingenio, cada selector se pone como dice el mapa; el
 * técnico puede cambiarlo si un día usan otro (no se resetea al
 * entrar a la pestaña, solo al cambiar de ingenio). */
function cgAplicarLubricantes() {
  const lubs = cgLubricantesMapa();
  Object.keys(CG_SISTEMAS).forEach((sistema) => {
    const wrap = $('cg-lub-' + sistema + '-wrap');
    if (wrap) wrap.classList.toggle('hidden', !lubs[sistema]);
    const sel = $('cg-lub-' + sistema);
    if (sel && lubs[sistema]) sel.value = lubs[sistema];
  });
}
function cgMedidasVisibles() {
  const lubs = cgLubricantesMapa();
  return CG_MEDIDAS.filter((m) => lubs[m.sistema]);
}

/* ---------- BR25000 en litros (Kevin 21/12/2026) ----------
 * El BR25000 siempre se cuenta en litros, no en kilos, en toda la
 * app. Interno/BD/historial/canónico/tank_logs/notes siguen en kg;
 * la conversión es solo de entrada/salida (helpers de app.js:
 * mostrar kg ÷ 0.892 = litros, capturar litros × 0.892 = kg). */
function cgEsBR(lubricante) {
  return typeof esLubricanteBR === 'function'
    ? esLubricanteBR(lubricante) : /25000/.test(String(lubricante || ''));
}
function cgKgAVisible(kg, lubricante) {
  if (kg === null || kg === undefined || isNaN(Number(kg))) return null;
  return typeof kgAUnidadVisible === 'function'
    ? kgAUnidadVisible(kg, lubricante)
    : (cgEsBR(lubricante) ? Number(kg) / 0.892 : Number(kg));
}
function cgVisibleAKg(valor, lubricante) {
  if (valor === null || valor === undefined || valor === '' || isNaN(Number(valor))) return null;
  return typeof unidadVisibleAKg === 'function'
    ? unidadVisibleAKg(valor, lubricante)
    : (cgEsBR(lubricante) ? Number(valor) * 0.892 : Number(valor));
}
/* Valor para un campo de Registro del día: unidad visible, 1 decimal. */
function cgVisibleCampo(kg, lubricante) {
  const v = cgKgAVisible(kg, lubricante);
  return v === null ? null : Math.round(v * 10) / 10;
}
/* Valor leído de un campo visible, de vuelta a kg interno (1 decimal,
 * misma precisión que el canónico calculado). */
function cgKgDesdeVisible(valor, lubricante) {
  const kg = cgVisibleAKg(valor, lubricante);
  return kg === null ? null : Math.round(kg * 10) / 10;
}
function cgFmtKg(kg, lubricante, decimales) {
  const dec = decimales === undefined ? 1 : decimales;
  if (typeof fmtKgVisible === 'function') return fmtKgVisible(kg, lubricante, dec);
  const v = cgKgAVisible(kg, lubricante);
  return v === null ? '—' : `${v.toFixed(dec)} ${cgEsBR(lubricante) ? 'litros' : 'kg'}`;
}
function cgFmtKgDia(kgDia, lubricante, decimales) {
  const dec = decimales === undefined ? 1 : decimales;
  if (typeof fmtKgDiaVisible === 'function') return fmtKgDiaVisible(kgDia, lubricante, dec);
  const v = cgKgAVisible(kgDia, lubricante);
  return v === null ? '—' : `${v.toFixed(dec)} ${cgEsBR(lubricante) ? 'litros' : 'kg'}/día`;
}
/* Lubricante de una aplicación de un ingenio: si es el ingenio elegido
 * en Consumo del día manda el selector (el técnico pudo cambiarlo);
 * si no, el mapa fijo de Kevin. */
function cgLubricantePara(ingenio, sistema) {
  const cgIng = ($('cg-ingenio') || {}).value || '';
  if (cgIng && typeof normTexto === 'function' && normTexto(cgIng) === normTexto(ingenio || '')) {
    return cgLubricanteSistema(sistema);
  }
  if (typeof lubricanteDeAplicacion === 'function') {
    return lubricanteDeAplicacion(ingenio, sistema) || '46K';
  }
  const lubs = typeof lubricantesDeIngenio === 'function' ? lubricantesDeIngenio(ingenio || '') : {};
  return lubs[sistema] || '46K';
}
/* Total para rd-consumo-calc: en litros solo si TODAS las aplicaciones
 * del ingenio son BR25000; si mezcla (ej. Ameca), el total va en kg. */
function cgTotalVisible(totalKg, ingenio) {
  const lubs = typeof lubricantesDeIngenio === 'function'
    ? lubricantesDeIngenio(ingenio || '') : {};
  const apps = Object.values(lubs).filter(Boolean);
  const todoBR = apps.length > 0 && apps.every((lub) => cgEsBR(lub));
  const v = todoBR ? cgKgAVisible(totalKg, 'BR25000') : Number(totalKg);
  return Math.round(v * 10) / 10;
}
/* La nota guardada del historial sigue en kg (es interna y viaja en
 * tank_logs.notes); al mostrarla en pantalla, una aplicación BR se
 * lee en litros convirtiendo cada cifra «X kg» / «X kg/día». */
function cgNotaVisible(nota, lubricante) {
  if (!nota || !cgEsBR(lubricante)) return nota || '';
  return String(nota).replace(/(-?\d+(?:\.\d+)?) kg(\/día)?/g, (m, num, dia) => {
    const v = cgKgAVisible(parseFloat(num), lubricante);
    return `${v.toFixed(1)} litros${dia || ''}`;
  });
}

/* ---------- Preferencias por usuario y por medida ---------- */
function cgUsuarioKey() {
  if (typeof testMode !== 'undefined' && testMode) return 'prueba';
  if (typeof currentUser !== 'undefined' && currentUser) return currentUser.id || currentUser.email || 'usuario';
  try {
    const id = typeof identidadGuardada === 'function' ? identidadGuardada() : null;
    if (id && (id.correo || id.nombre)) return id.correo || id.nombre;
  } catch (e) { /* sin identidad guardada */ }
  return 'sin-sesion';
}
function cgPrefsTodas() {
  try { return JSON.parse(localStorage.getItem(CG_PREF_KEY_V2) || '{}') || {}; } catch (e) { return {}; }
}
function cgPrefsUsuario() {
  const todas = cgPrefsTodas();
  let mias = todas[cgUsuarioKey()];
  if (!mias) {
    /* Migración: la preferencia global anterior vale para todas las
     * medidas hasta que el usuario la cambie con el botón. */
    try {
      const vieja = JSON.parse(localStorage.getItem(CG_PREF_KEY_V1) || 'null');
      if (vieja && vieja.modo && vieja.unidad) {
        mias = {};
        CG_MEDIDAS.forEach((m) => { mias[m.id] = { modo: vieja.modo, unidad: vieja.unidad }; });
      }
    } catch (e) { /* sin preferencia anterior */ }
  }
  return mias || {};
}
function cgPrefMedida(id) { return cgPrefsUsuario()[id] || null; }
async function cgGuardarPrefMedida(id, pref) {
  const todas = cgPrefsTodas();
  const key = cgUsuarioKey();
  todas[key] = Object.assign({}, todas[key] || cgPrefsUsuario(), { [id]: pref });
  try { localStorage.setItem(CG_PREF_KEY_V2, JSON.stringify(todas)); } catch (e) { /* no bloquear */ }
  cgPintarPrefs();
  /* Copia en el perfil de Supabase sin bloquear si falla (la columna
   * measurement_prefs puede no existir todavía). */
  try {
    if (typeof testMode !== 'undefined' && !testMode && currentUser && navigator.onLine) {
      const payload = { medidas: todas[key], fecha: new Date().toISOString() };
      await sb.from('profiles').update({ measurement_prefs: payload }).eq('id', currentUser.id);
      await sb.auth.updateUser({ data: { measurement_prefs: payload } });
    }
  } catch (e) { /* queda en el teléfono */ }
}
async function cgCargarPrefsPerfil() {
  try {
    if (typeof testMode !== 'undefined' && testMode) return;
    if (!currentUser || !navigator.onLine) return;
    if (Object.keys(cgPrefsUsuario()).length) return;
    const { data } = await sb.from('profiles').select('measurement_prefs').eq('id', currentUser.id).maybeSingle();
    const mp = data && data.measurement_prefs;
    const medidas = mp && (mp.medidas || (mp.modo && mp.unidad
      ? Object.fromEntries(CG_MEDIDAS.map((m) => [m.id, { modo: mp.modo, unidad: mp.unidad }])) : null));
    if (medidas && Object.keys(medidas).length) {
      const todas = cgPrefsTodas();
      todas[cgUsuarioKey()] = medidas;
      localStorage.setItem(CG_PREF_KEY_V2, JSON.stringify(todas));
      cgPintarPrefs();
    }
  } catch (e) { /* sin red o sin columna: sigue local */ }
}
function cgTextoPref(pref) {
  return pref ? `${pref.modo === 'vacio' ? 'vacío' : 'nivel'} · ${pref.unidad === 'pulgadas' ? 'pulgadas' : 'cm'}` : 'toca el campo y te pregunto cómo mides';
}
function cgPintarPrefs() {
  CG_MEDIDAS.forEach((m) => {
    const el = $('cg-pref-' + m.id);
    if (el) el.textContent = cgTextoPref(cgPrefMedida(m.id));
  });
  const resumen = $('cg-pref-resumen');
  if (resumen) {
    const faltan = cgMedidasVisibles().filter((m) => !cgPrefMedida(m.id));
    resumen.textContent = faltan.length
      ? 'Primera vez: al tocar cada medida te pregunto si es vacío o nivel y si es en cm o pulgadas. Queda guardado para ti.'
      : 'Tu forma de medir ya está guardada por medida. Si cambiaste, toca «Cambiar forma de medir».';
  }
}

/* ---------- Diálogo de opciones (botones grandes) ---------- */
function cgDialogo({ titulo, cuerpo, botones }) {
  return new Promise((resolve) => {
    const fondo = document.createElement('div');
    fondo.className = 'cg-fondo';
    fondo.innerHTML = `<div class="cg-dialogo" role="dialog" aria-modal="true">
      <h3>${esc(titulo)}</h3><div class="cg-cuerpo">${cuerpo}</div>
      <div class="cg-botones"></div></div>`;
    document.body.appendChild(fondo);
    const zona = fondo.querySelector('.cg-botones');
    botones.forEach((b) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn ' + (b.clase || 'btn-primary');
      btn.textContent = b.texto;
      btn.addEventListener('click', () => {
        const valor = b.valor !== undefined ? b.valor : (b.leer ? b.leer(fondo) : true);
        if (valor === undefined) return;
        fondo.remove();
        resolve(valor);
      });
      zona.appendChild(btn);
    });
  });
}
let cgPreguntando = false;
async function cgPreguntarMedida(medida) {
  const modo = await cgDialogo({
    titulo: medida.label,
    cuerpo: '<p>¿Tu medida es el <strong>vacío del tanque</strong> (lo que falta para llenar) o el <strong>nivel de aceite</strong> (lo que hay)?</p>',
    botones: [
      { texto: 'Vacío del tanque', valor: 'vacio' },
      { texto: 'Nivel de aceite', valor: 'nivel', clase: 'btn-ghost' },
      { texto: 'Cancelar', valor: null, clase: 'btn-ghost' },
    ],
  });
  if (!modo) return null;
  const unidad = await cgDialogo({
    titulo: medida.label,
    cuerpo: '<p>¿Mides en <strong>centímetros</strong> o en <strong>pulgadas</strong>? La app convierte sola.</p>',
    botones: [
      { texto: 'Centímetros', valor: 'cm' },
      { texto: 'Pulgadas', valor: 'pulgadas', clase: 'btn-ghost' },
      { texto: 'Cancelar', valor: null, clase: 'btn-ghost' },
    ],
  });
  if (!unidad) return null;
  const pref = { modo, unidad };
  await cgGuardarPrefMedida(medida.id, pref);
  return pref;
}
async function cgAsegurarPref(medida, input) {
  if (cgPrefMedida(medida.id) || cgPreguntando) return;
  cgPreguntando = true;
  if (input) input.blur();
  try {
    const pref = await cgPreguntarMedida(medida);
    if (pref && input) setTimeout(() => input.focus(), 60);
  } finally { cgPreguntando = false; }
}
async function cgCambiarFormaDeMedir() {
  if (cgPreguntando) return;
  cgPreguntando = true;
  try {
    for (const medida of cgMedidasVisibles()) {
      const pref = await cgPreguntarMedida(medida);
      if (!pref) break; /* canceló: se quedan las que ya cambió */
    }
  } finally { cgPreguntando = false; cgPintarPrefs(); }
}

/* ---------- Últimas medidas guardadas (para el cálculo sin switch) ---------- */
function cgLecturas() {
  try { return JSON.parse(localStorage.getItem(CG_LECTURAS_KEY) || '{}') || {}; } catch (e) { return {}; }
}
function cgGuardarLectura(ingenio, medidaId, lectura) {
  const todas = cgLecturas();
  todas[ingenio + '|' + medidaId] = lectura;
  try { localStorage.setItem(CG_LECTURAS_KEY, JSON.stringify(todas)); } catch (e) { /* no bloquear */ }
}
function cgHistorial() {
  try { return JSON.parse(localStorage.getItem(CG_HIST_KEY) || '[]'); } catch (e) { return []; }
}
function cgGuardarHistorial(rows) {
  try { localStorage.setItem(CG_HIST_KEY, JSON.stringify(rows.slice(0, 500))); } catch (e) { /* lleno: no bloquear */ }
}
function cgUltimaMedida(ingenio, medida) {
  const guardada = cgLecturas()[ingenio + '|' + medida.id];
  if (guardada && guardada.fecha < todayMX()) return guardada;
  /* Respaldo: lecturas del flujo guiado anterior. */
  const vieja = cgHistorial().find((r) => r.ingenio === ingenio &&
    (r.sistema === medida.legacy || r.sistema === medida.id) && r.fecha < todayMX());
  if (vieja) return { fecha: vieja.fecha, valor: vieja.medida, unidad: vieja.unidad, modo: vieja.modo };
  return guardada && guardada.fecha < todayMX() ? guardada : null;
}
function cgDiasEntre(desde, hasta) {
  const a = new Date(desde + 'T12:00:00');
  const b = new Date(hasta + 'T12:00:00');
  return Math.round((b - a) / 86400000);
}
function cgFechaMenosDias(dias) {
  const d = new Date(todayMX() + 'T12:00:00');
  d.setDate(d.getDate() - dias);
  return d.toISOString().slice(0, 10);
}
/* Periodo real de medición (Kevin 20/12/2026): con la hora de la
 * medida anterior y la de hoy se sabe si fueron 24 h, menos o más;
 * si hubo paro de molienda con los sistemas apagados, esas horas se
 * descuentan. El consumo medido se conserva y además se extrapola a
 * 24 h de operación: kg24 = kg medidos / horas efectivas × 24.
 * Kevin 20/12: se GUARDA el consumo de las medidas; el extrapolado
 * es solo referencia, no el dato guardado. */
function cgHoraValida(hora) {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(String(hora || ''));
}
function cgPeriodoMedicion({ fechaAnterior, horaAnterior, fechaHoy, horaHoy, dias, horasParo }) {
  const paro = Number(horasParo || 0);
  if (isNaN(paro) || paro < 0) return { error: 'Las horas de paro no son un número válido.' };
  const hayHoraAnterior = cgHoraValida(horaAnterior);
  const hayHoraHoy = cgHoraValida(horaHoy);
  if (hayHoraAnterior !== hayHoraHoy) {
    return { error: 'Pon la hora de las dos medidas (la anterior y la de hoy) o deja las dos vacías.' };
  }
  let horasTranscurridas;
  if (hayHoraAnterior && hayHoraHoy) {
    const inicio = new Date(`${fechaAnterior}T${horaAnterior}:00`);
    const fin = new Date(`${fechaHoy}T${horaHoy}:00`);
    horasTranscurridas = (fin - inicio) / 3600000;
    if (!(horasTranscurridas > 0)) {
      return { error: 'La hora de hoy debe ser después de la medida anterior. Revisa fecha y horas.' };
    }
  } else {
    horasTranscurridas = dias * 24;
  }
  const horasEfectivas = horasTranscurridas - paro;
  if (!(horasEfectivas > 0)) {
    return { error: `El paro (${paro} h) no puede ser igual o mayor que el periodo entre medidas (${horasTranscurridas.toFixed(1)} h).` };
  }
  return {
    horasTranscurridas: Math.round(horasTranscurridas * 10) / 10,
    horasParo: Math.round(paro * 10) / 10,
    horasEfectivas: Math.round(horasEfectivas * 10) / 10,
    horaAnterior: hayHoraAnterior ? horaAnterior : null,
    horaHoy: hayHoraHoy ? horaHoy : null,
  };
}
function cgKg24(kgMedidos, periodo) {
  return Math.round((kgMedidos / periodo.horasEfectivas) * 24 * 10) / 10;
}
function cgTextoPeriodo(periodo) {
  return `${periodo.horasTranscurridas.toFixed(1)} h entre medidas` +
    (periodo.horasParo > 0 ? ` − ${periodo.horasParo.toFixed(1)} h de paro = ${periodo.horasEfectivas.toFixed(1)} h efectivas` : '');
}

/* ---------- Formulario ---------- */
function cgPintarCampos() {
  const lubs = cgLubricantesMapa();
  CG_MEDIDAS.forEach((m) => {
    const fila = $('cg-fila-' + m.id);
    if (fila) fila.classList.toggle('hidden', !lubs[m.sistema]);
  });
  const conAyer = $('cg-con-ayer') && $('cg-con-ayer').checked;
  document.querySelectorAll('.cg-ayer').forEach((el) => el.classList.toggle('hidden', !conAyer));
  const fechaWrap = $('cg-fecha-anterior-wrap');
  if (fechaWrap) { fechaWrap.classList.toggle('hidden', !conAyer); const det=fechaWrap.closest('details'); if(det&&conAyer)det.open=true; }
  /* La fecha anterior NO se prellena (Kevin 20/12): el técnico la toca
   * y la pone a mano, declarando si la medida es de ayer, antier...
   * Solo se limita el selector a días antes de hoy. */
  if ($('cg-fecha-anterior')) $('cg-fecha-anterior').max = cgFechaMenosDias(1);
  if ($('cg-fecha-hoy')) {
    $('cg-fecha-hoy').max = todayMX();
    if (!$('cg-fecha-hoy').value) $('cg-fecha-hoy').value = todayMX();
  }
  CG_MEDIDAS.filter((m) => m.tipo === 'tambor').forEach((m) => {
    const chk = $('cg-cambio-' + m.id);
    const wrap = $('cg-restante-wrap-' + m.id);
    if (wrap) wrap.classList.toggle('hidden', !(chk && chk.checked));
  });
  cgPintarPrefs();
}
function cgValorInput(id) {
  const el = $(id);
  if (!el || el.value === '') return null;
  const v = parseFloat(String(el.value).replace(',', '.'));
  return isNaN(v) || v < 0 ? NaN : v;
}

/* Faltan medidas del día anterior: avisar cuáles y llevar directo a
 * colocarlas con la opción «Necesito capturar también ayer». */
async function cgAvisarFaltanAyer(faltanAyer, conAyer) {
  const colocar = await cgDialogo({
    titulo: 'Faltan los datos del día anterior',
    cuerpo: `<p>Para calcular el consumo necesito la medida anterior de:</p>
      <ul>${faltanAyer.map((f) => `<li><strong>${esc(f.label)}</strong></li>`).join('')}</ul>
      <p>${conAyer
        ? 'La opción <strong>«Necesito capturar también ayer»</strong> ya está encendida: solo escribe las medidas que faltan en los campos de medida anterior y su fecha.'
        : 'No hay medida anterior guardada. Colócala con la opción <strong>«Necesito capturar también ayer»</strong> de arriba (la del lunes, cuando el domingo no se va al ingenio).'}</p>
      <p>Sin esos datos no se calcula nada, no se inventa.</p>`,
    botones: [
      { texto: 'Colocar medidas anteriores', valor: true },
      { texto: 'Cancelar', valor: false, clase: 'btn-ghost' },
    ],
  });
  if (!colocar) return;
  const sw = $('cg-con-ayer');
  if (sw) sw.checked = true;
  cgPintarCampos();
  const primero = faltanAyer[0];
  const destino = (primero && primero.id ? $('cg-ayer-' + primero.id) : null) || $('cg-fecha-anterior');
  if (destino) {
    destino.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setTimeout(() => destino.focus(), 250);
  }
}

/* ================= Cotejo de consumos =================
 * Una sola cifra por ingenio+fecha+sistema: el cálculo de Consumo del
 * día se coteja contra el consumo escrito en el reporte a mano (foto
 * de Preregistro revisada por Kara, prellenado en Registro del día, o
 * ya guardado en captures). Tolerancia: diferencia mayor a 5 kg o
 * 15% (la que sea mayor) = discrepancia; nunca se sobrescribe en
 * silencio. El dato canónico queda en localStorage y es el que se
 * escribe en Registro del día (de ahí sale captures/Hoy). */
const CG_CANON_KEY = 'laapsa_consumo_canonico_v1';
const CG_CAMPO_RD = { chumaceras: 'reg-consumo-dia', coronas: 'rd-consumo-coronas', transmisiones: 'rd-consumo-transmisiones' };
function cgCanonTodos() {
  try { return JSON.parse(localStorage.getItem(CG_CANON_KEY) || '{}') || {}; } catch (e) { return {}; }
}
function cgCanonClave(ingenio, fecha) { return normTexto(ingenio) + '|' + fecha; }
function cgCanonLeer(ingenio, fecha) { return cgCanonTodos()[cgCanonClave(ingenio, fecha)] || null; }
function cgCanonGuardar(ingenio, fecha, registro) {
  const todos = cgCanonTodos();
  todos[cgCanonClave(ingenio, fecha)] = { ingenio, fecha, ...registro, actualizado: new Date().toISOString() };
  try { localStorage.setItem(CG_CANON_KEY, JSON.stringify(todos)); } catch (e) { /* no bloquear */ }
  cgPintarCotejoRD();
  return todos[cgCanonClave(ingenio, fecha)];
}
function cgNum(v) {
  if (v === null || v === undefined || v === '' || v === '—') return null;
  const n = parseFloat(String(v).replace(',', '.'));
  return isNaN(n) ? null : Math.round(n * 10) / 10;
}
function cgEsDiscrepancia(calculado, reporte) {
  const dif = Math.abs(calculado - reporte);
  return dif > Math.max(5, 0.15 * Math.max(Math.abs(calculado), Math.abs(reporte)));
}
/* Consumo escrito del reporte a mano para ingenio/fecha, por sistema.
 * Fuentes, en orden: campos de Registro del día (origen Kara o manual,
 * nunca el calculado), registro ya guardado en el teléfono (captures
 * notes) y revisión de Kara en report_reviews. Los campos (Registro
 * del día y report_reviews) traen la unidad visible —litros si la
 * aplicación es BR25000— y se convierten a kg; notes/captures es
 * interno y ya viene en kg, sin convertir. */
async function cgConsumoReporte(ingenio, fecha) {
  const salida = {};
  const rdIng = ($('reg-ingenio') || {}).value || '';
  const rdFecha = ($('reg-fecha') || {}).value || '';
  if (normTexto(rdIng) === normTexto(ingenio) && rdFecha === fecha) {
    Object.entries(CG_CAMPO_RD).forEach(([sistema, id]) => {
      const el = $(id);
      if (!el || (el.dataset && el.dataset.origen === 'calculado')) return;
      /* El campo trae la unidad visible (litros si la aplicación es
       * BR25000, kg si no): se convierte a kg interno para cotejar. */
      const v = cgNum(el.value);
      if (v !== null) salida[sistema] = cgKgDesdeVisible(v, cgLubricantePara(ingenio, sistema));
    });
    if (Object.keys(salida).length) return salida;
  }
  try {
    const local = (typeof registrosLocales === 'function' ? registrosLocales() : [])
      .find((r) => normTexto(r.ingenio) === normTexto(ingenio) && r.capture_date === fecha && r.notes &&
        !/cotejo consumo/i.test(r.notes));
    if (local) {
      const m = /consumo chumaceras\s*([0-9]+(?:[.,][0-9]+)?)\s*kg,\s*coronas\s*([0-9]+(?:[.,][0-9]+)?)\s*kg(?:,\s*transmisiones\s*([0-9]+(?:[.,][0-9]+)?)\s*kg)?/i.exec(local.notes);
      if (m) {
        salida.chumaceras = cgNum(m[1]); salida.coronas = cgNum(m[2]);
        if (m[3]) salida.transmisiones = cgNum(m[3]);
        return salida;
      }
      if (local.consumption_day_kg != null) { salida.chumaceras = cgNum(local.consumption_day_kg); return salida; }
    }
  } catch (e) { /* sigue a la revisión */ }
  try {
    if (typeof testMode !== 'undefined' && !testMode && currentUser && navigator.onLine) {
      let q = sb.from('report_reviews').select('*').eq('estado', 'revisada')
        .order('created_at', { ascending: false }).limit(20);
      q = normTexto(ingenio).startsWith('tala') ? q.ilike('ingenio', 'Tala%') : q.eq('ingenio', ingenio);
      const { data } = await q;
      for (const r of (data || [])) {
        const datos = (r.datos && typeof r.datos === 'object') ? r.datos : {};
        const camposCrudos = (datos.campos && typeof datos.campos === 'object') ? datos.campos : datos;
        const campos = typeof rdPrepararDatosRegistro === 'function'
          ? rdPrepararDatosRegistro(camposCrudos, datos) : camposCrudos;
        const fechaRev = r.fecha || campos['reg-fecha'] || '';
        const ingRev = campos['reg-ingenio'] || r.ingenio || '';
        if (fechaRev !== fecha || normTexto(ingRev) !== normTexto(ingenio)) continue;
        Object.entries(CG_CAMPO_RD).forEach(([sistema, id]) => {
          /* campos de la revisión = unidad visible (litros si BR). */
          const v = cgNum(campos[id]);
          if (v !== null) salida[sistema] = cgKgDesdeVisible(v, cgLubricantePara(ingenio, sistema));
        });
        if (Object.keys(salida).length) return salida;
      }
    }
  } catch (e) { /* sin red/tabla: cotejo solo con lo local */ }
  return salida;
}
/* Compara calculado vs reporte; si hay discrepancia pregunta qué cifra
 * queda. Devuelve el registro canónico ya guardado. */
async function cgCotejarYGuardar(ingenio, fecha, calculados) {
  const reporte = await cgConsumoReporte(ingenio, fecha);
  /* Si el reporte ya se cotejó antes, conservarlo aunque Registro del
   * día ya traiga la cifra final (origen calculado). */
  const previo = cgCanonLeer(ingenio, fecha);
  if (previo && previo.sistemas) {
    Object.entries(previo.sistemas).forEach(([sistema, v]) => {
      if (reporte[sistema] === undefined && v.reporte !== null && v.reporte !== undefined) reporte[sistema] = v.reporte;
    });
  }
  const sistemas = {};
  const discrepancias = [];
  Object.entries(calculados).forEach(([sistema, calculado]) => {
    const rep = reporte[sistema] !== undefined ? reporte[sistema] : null;
    const disc = rep !== null && cgEsDiscrepancia(calculado, rep);
    if (disc) discrepancias.push({ sistema, calculado, reporte: rep });
    sistemas[sistema] = { calculado, reporte: rep, final: calculado, fuente: 'calculado',
      estado: rep === null ? 'sin-reporte' : (disc ? 'discrepancia' : 'cotejado') };
  });
  if (discrepancias.length) {
    const usarCalculado = await cgDialogo({
      titulo: 'Discrepancia de consumo',
      cuerpo: discrepancias.map((d) => {
        const lub = cgLubricantePara(ingenio, d.sistema);
        return `<p><strong>Discrepancia en ${esc(CG_SISTEMAS[d.sistema].label.toLowerCase())}:</strong> calculado <strong>${cgFmtKg(d.calculado, lub)}</strong>, reporte a mano <strong>${cgFmtKg(d.reporte, lub)}</strong>. Revisa las medidas o el reporte.</p>`;
      }).join('') +
        '<p>¿Qué cifra queda guardada en Registro del día y en Consumo del día? Debe ser la misma en las dos pestañas.</p>',
      botones: [
        { texto: 'Usar el calculado', valor: true },
        { texto: 'Dejar el del reporte', valor: false, clase: 'btn-yellow' },
      ],
    });
    discrepancias.forEach((d) => {
      const s = sistemas[d.sistema];
      s.final = usarCalculado ? d.calculado : d.reporte;
      s.fuente = usarCalculado ? 'calculado' : 'reporte';
      s.estado = usarCalculado ? 'discrepancia-calculado' : 'discrepancia-reporte';
      const lubDisc = cgLubricantePara(ingenio, d.sistema);
      s.discrepancia = `calculado ${cgFmtKg(d.calculado, lubDisc)} vs reporte a mano ${cgFmtKg(d.reporte, lubDisc)}; quedó ${cgFmtKg(s.final, lubDisc)} (${s.fuente})`;
    });
  }
  const estado = discrepancias.length
    ? (Object.values(sistemas).some((s) => s.estado === 'discrepancia-reporte') ? 'discrepancia-reporte' : 'discrepancia-calculado')
    : (Object.values(sistemas).some((s) => s.estado === 'cotejado') ? 'cotejado' : 'sin-reporte');
  return cgCanonGuardar(ingenio, fecha, { sistemas, estado });
}
/* Escribe el dato canónico final en Registro del día (misma cifra que
 * Consumo del día), solo si ese registro es del mismo ingenio/fecha. */
function cgAplicarCanonicoRD(registro) {
  if (!registro) return false;
  const rdIng = ($('reg-ingenio') || {}).value || '';
  const rdFecha = ($('reg-fecha') || {}).value || '';
  if (rdIng && normTexto(rdIng) !== normTexto(registro.ingenio)) return false;
  if (rdFecha && rdFecha !== registro.fecha) return false;
  Object.entries(registro.sistemas || {}).forEach(([sistema, s]) => {
    const el = $(CG_CAMPO_RD[sistema]);
    if (!el) return;
    /* El canónico final sigue en kg; el campo lleva la unidad visible
     * de su aplicación (litros si BR25000, kg si no). */
    el.value = cgVisibleCampo(s.final, cgLubricantePara(registro.ingenio, sistema));
    el.dataset.origen = 'calculado';
    el.classList.remove('de-kara', 'de-ultima');
  });
  const total = Object.values(registro.sistemas || {}).reduce((a, s) => a + (s.final || 0), 0);
  const calc = $('rd-consumo-calc');
  /* Total en litros solo si todas las aplicaciones del ingenio son
   * BR25000; si mezcla, en kg. */
  if (calc) { calc.value = cgTotalVisible(total, registro.ingenio); calc.dataset.origen = 'calculado'; }
  cgPintarCotejoRD();
  return true;
}
/* Marca visible en Registro del día con el estado del cotejo. */
function cgPintarCotejoRD() {
  const el = $('rd-cotejo-consumo');
  if (!el) return;
  const ingenio = ($('reg-ingenio') || {}).value || '';
  const fecha = ($('reg-fecha') || {}).value || todayMX();
  const reg = ingenio ? cgCanonLeer(ingenio, fecha) : null;
  if (!reg) { el.className = 'notice info hidden'; el.textContent = ''; return; }
  const detalle = Object.entries(reg.sistemas || {}).map(([sistema, s]) => {
    const lub = cgLubricantePara(reg.ingenio || ingenio, sistema);
    return `${CG_SISTEMAS[sistema].label}: ${cgFmtKg(s.final, lub)}` +
      (s.reporte !== null && s.reporte !== undefined
        ? ` (calculado ${cgFmtKg(s.calculado, lub)}, reporte a mano ${cgFmtKg(s.reporte, lub)})`
        : ` (calculado ${cgFmtKg(s.calculado, lub)}, sin reporte a mano)`);
  }).join(' · ');
  el.className = 'notice ' + (String(reg.estado).startsWith('discrepancia') ? 'warn' : 'info');
  el.textContent = (reg.estado === 'cotejado' ? 'Consumo cotejado: coincide con el reporte a mano. '
    : reg.estado === 'sin-reporte' ? 'Consumo calculado guardado; aún sin reporte a mano para cotejar. '
    : 'Discrepancia anotada: quedó la cifra elegida, la misma en Registro del día y Consumo del día. ') + detalle;
}
/* Cuando Kara prellena Registro del día DESPUÉS de calcular: cotejar
 * contra el canónico y aplicar la cifra final elegida. */
async function cgCotejarConReporteRD() {
  const ingenio = ($('reg-ingenio') || {}).value || '';
  const fecha = ($('reg-fecha') || {}).value || todayMX();
  const reg = ingenio ? cgCanonLeer(ingenio, fecha) : null;
  if (!reg || !reg.sistemas) { cgPintarCotejoRD(); return; }
  const calculados = {};
  Object.entries(reg.sistemas).forEach(([sistema, s]) => { calculados[sistema] = s.calculado; });
  const nuevo = await cgCotejarYGuardar(ingenio, fecha, calculados);
  cgAplicarCanonicoRD(nuevo);
}
window.cgCotejarConReporteRD = cgCotejarConReporteRD;
window.cgPintarCotejoRD = cgPintarCotejoRD;

/* ---------- Parámetro por aplicación (Kevin 20/12/2026) ----------
 * Al calcular el consumo del día se le recuerda al técnico el
 * parámetro de cada aplicación: rojo si el consumo kg/día está por
 * arriba, verde si está igual o por debajo. El parámetro sale de
 * la tabla del Compendio (compendio.js: compParametroKgDia, misma
 * PROGRAMA_SEMANAL, con asentamiento de primeras semanas). */
/* Primera captura del ingenio en la app (para su número de semana):
 * registros locales, historial de Consumo del día y captures en
 * Supabase; Tala A+B cuentan como un solo ingenio, como el
 * Compendio. null si no se puede determinar (sin red ni locales):
 * entonces el parámetro usa el KG/día estable. */
async function cgPrimeraCaptura(ingenio) {
  const base = normTexto(String(ingenio || '').split('·')[0]);
  const fechas = [];
  try {
    registrosLocales().forEach((r) => {
      if (r.capture_date && normTexto(String(r.ingenio || '').split('·')[0]) === base) fechas.push(r.capture_date);
    });
  } catch (e) { /* sin registros locales */ }
  cgHistorial().forEach((r) => {
    if (r.fecha && normTexto(String(r.ingenio || '').split('·')[0]) === base) fechas.push(r.fecha);
  });
  try {
    if (typeof testMode === 'undefined' || !testMode) {
      const ids = (typeof ingeniosFromDb !== 'undefined' && ingeniosFromDb ? ingeniosFromDb : [])
        .filter((x) => normTexto(String(x.name || '').split('·')[0]) === base)
        .map((x) => x.id);
      if (ids.length && navigator.onLine) {
        const { data } = await sb.from('captures').select('capture_date')
          .in('ingenio_id', ids).order('capture_date', { ascending: true }).limit(1);
        if (data && data[0] && data[0].capture_date) fechas.push(data[0].capture_date);
      }
    }
  } catch (e) { /* sin red: queda lo local */ }
  return fechas.length ? fechas.sort()[0] : null;
}
/* Bloque de alerta de una aplicación. kgDia = consumo calculado. */
function cgParametroHtml(ingenio, sistemaId, kgDia, semanaNum, esReferencia) {
  const label = CG_SISTEMAS[sistemaId].label + (esReferencia ? ' (extrapolado, solo referencia)' : '');
  const param = typeof compParametroKgDia === 'function'
    ? compParametroKgDia(ingenio, sistemaId, semanaNum) : null;
  /* Parámetro y consumo vienen en kg/día; si la aplicación es BR25000
   * se muestran en litros/día (valor, parámetro y diferencia). */
  const lub = cgLubricantePara(ingenio, sistemaId);
  if (param === null || param === undefined) {
    return `<div class="cg-parametro sin-parametro">${esc(label)}: ${cgFmtKgDia(kgDia, lub)}<br>Parámetro: sin parámetro registrado</div>`;
  }
  const dif = Math.round((kgDia - param) * 10) / 10;
  /* Muy poco consumo (Kevin 20/12): 25% o más abajo del parámetro
   * (kg/día ≤ 75% del parámetro) también alerta, en ámbar: puede
   * no estarse lubricando o estar mal las medidas. Entre 75% y
   * 100% verde; arriba del parámetro rojo. */
  const poco = param > 0 && kgDia <= param * 0.75;
  const arriba = dif > 0;
  const clase = arriba ? 'arriba' : (poco ? 'poco' : 'dentro');
  const texto = arriba
    ? `Por arriba del parámetro (+${cgFmtKgDia(dif, lub)})`
    : (poco
      ? `Muy poco consumo: 25% o más abajo del parámetro. Revisa si se está lubricando / si las medidas están bien.`
      : (dif === 0 ? 'Dentro del parámetro (igual)' : `Dentro del parámetro (−${cgFmtKgDia(Math.abs(dif), lub)})`));
  return `<div class="cg-parametro ${clase}">${esc(label)}: ${cgFmtKgDia(kgDia, lub)}<br>Parámetro: ${cgFmtKgDia(param, lub, 2)}<br>${esc(texto)}</div>`;
}

async function cgCalcularYGuardar() {
  const ingenio = $('cg-ingenio').value;
  if (!ingenio) { showErr('Elige el ingenio.'); return; }
  const conAyer = $('cg-con-ayer').checked;
  const hoy = ($('cg-fecha-hoy') && $('cg-fecha-hoy').value) || todayMX();
  if (hoy > todayMX()) { showErr('La fecha de la medida de hoy no puede ser futura.'); return; }
  const fechaAnteriorManual = conAyer ? ($('cg-fecha-anterior').value || '') : '';
  const visibles = cgMedidasVisibles();
  if (conAyer && (!fechaAnteriorManual || fechaAnteriorManual >= hoy)) {
    /* Sin fecha manual no se calcula ni se guarda (Kevin 20/12). */
    showErr(!fechaAnteriorManual
      ? 'Falta la fecha de la medida anterior: tócala y pon el día de esa medida (ayer, antier...)'
      : 'La fecha de la medida anterior debe ser antes de hoy: tócala y pon el día de esa medida (ayer, antier...)');
    const campoFecha = $('cg-fecha-anterior');
    if (campoFecha) {
      campoFecha.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setTimeout(() => campoFecha.focus(), 250);
    }
    return;
  }
  const detalle = [];
  const faltantes = [];
  const faltanAyer = [];
  const avisos = [];
  for (const medida of visibles) {
    const valorHoy = cgValorInput('cg-hoy-' + medida.id);
    if (valorHoy === null) { avisos.push(`${medida.label}: sin medida de hoy, no se cuenta.`); continue; }
    if (isNaN(valorHoy)) { faltantes.push(`${medida.label}: la medida de hoy no es un número válido.`); continue; }
    let pref = cgPrefMedida(medida.id);
    if (!pref) {
      pref = await cgPreguntarMedida(medida);
      if (!pref) { showErr(`Falta decir cómo mides en ${medida.label}.`); return; }
    }
    let anterior = null;
    if (conAyer) {
      const valorAyer = cgValorInput('cg-ayer-' + medida.id);
      if (valorAyer === null || isNaN(valorAyer)) {
        faltanAyer.push({ id: medida.id, label: medida.label });
        continue;
      }
      anterior = { fecha: fechaAnteriorManual, valor: valorAyer, unidad: pref.unidad, modo: pref.modo };
    } else {
      anterior = cgUltimaMedida(ingenio, medida);
      if (!anterior) {
        faltanAyer.push({ id: medida.id, label: medida.label });
        continue;
      }
    }
    const dias = cgDiasEntre(anterior.fecha, hoy);
    if (dias < 1) { faltantes.push(`${medida.label}: la medida anterior no es de un día antes.`); continue; }
    const tmAviso = medida.tipo === 'tambor' ? cgTamborMedidas(cgLubricanteSistema(medida.sistema), ingenio) : null;
    const limiteCm = (tmAviso ? tmAviso.alturaCm : medida.alturaCm) +
      (pref.modo === 'vacio' ? (tmAviso ? tmAviso.vacioLlenoCm : (medida.vacioLlenoCm || 0)) : 0) + 5;
    if (cgACm(valorHoy, pref.unidad) > limiteCm ||
        cgACm(anterior.valor, anterior.unidad) > limiteCm) {
      avisos.push(`${medida.label}: una medida pasa la altura del tanque (${medida.alturaCm} cm), revisa vacío/nivel y unidad.`);
    }
    /* Factor con la densidad del lubricante de ESE sistema según el
     * mapa (ej. coronas de Ameca con BR25000, chumaceras con 46K). */
    const lubricante = cgLubricanteSistema(medida.sistema);
    const cambioTambor = medida.tipo === 'tambor' && $('cg-cambio-' + medida.id) && $('cg-cambio-' + medida.id).checked;
    const restante = cambioTambor ? cgValorInput('cg-restante-' + medida.id) : null;
    if (cambioTambor && restante !== null && isNaN(restante)) {
      faltantes.push(`${medida.label}: lo que quedaba en el tambor anterior no es un número válido.`); continue;
    }
    const kg = cambioTambor
      ? cgConsumoCambioTamborKg(medida, lubricante, anterior,
          { valor: valorHoy, unidad: pref.unidad, modo: pref.modo }, restante, pref, ingenio)
      : cgConsumoMedidaKg(medida, lubricante, anterior,
          { valor: valorHoy, unidad: pref.unidad, modo: pref.modo }, ingenio);
    detalle.push({ medida, valorHoy, pref, anterior, dias, kg, lubricante, cambioTambor, restante });
  }
  if (faltanAyer.length) { await cgAvisarFaltanAyer(faltanAyer, conAyer); return; }
  if (faltantes.length) {
    $('cg-resultado').innerHTML = `<div class="notice warn"><strong>Falta información, no se inventa:</strong><br>${faltantes.map(esc).join('<br>')}</div>`;
    return;
  }
  if (!detalle.length) { showErr('Escribe al menos una medida de hoy.'); return; }

  /* Balance por sistema: chumaceras = trasvase + Farval 1 + Farval 2.
   * Si un Farval da más que antes es porque lo rellenaron: su kg sale
   * negativo y se resta del trasvase (Kevin 20/12/2026). */
  const porSistema = {};
  detalle.forEach((d) => {
    const s = porSistema[d.medida.sistema] || (porSistema[d.medida.sistema] = { kg: 0, dias: d.dias, partes: [], partesKg: [] });
    s.kg += d.kg;
    s.dias = Math.max(s.dias, d.dias);
    s.partes.push(`${d.medida.label}: ${d.anterior.valor} → ${d.valorHoy} ${d.pref.unidad === 'pulgadas' ? 'pulgadas' : 'cm'} (${d.pref.modo === 'vacio' ? 'vacío' : 'nivel'}, desde ${d.anterior.fecha})${d.cambioTambor ? ` · se cambió el tambor${d.restante !== null && d.restante !== undefined ? `, quedaban ${d.restante}` : ', se acabó el anterior'}` : ''}${d.medida.tipo === 'farval' && d.kg < 0 ? ' · se rellenó: ese lubricante de más se resta del trasvase' : ''} = ${cgFmtKg(d.kg, d.lubricante)}`);
    /* Misma parte en kg para la nota interna guardada (historial /
     * tank_logs.notes siguen en kg; en pantalla va la visible). */
    s.partesKg.push(s.partes[s.partes.length - 1].replace(/ = [^=]+$/, ` = ${d.kg.toFixed(1)} kg`));
    if (!s.fechaAnterior || d.anterior.fecha < s.fechaAnterior) s.fechaAnterior = d.anterior.fecha;
    if (!s.horaAnteriorGuardada && d.anterior.hora) s.horaAnteriorGuardada = d.anterior.hora;
  });
  /* Horas de las medidas + paro: periodo real y extrapolado a 24 h
   * por sistema. Sin horas se asume el periodo en días × 24, como
   * antes; con paro se descuenta igual. */
  const horaAnteriorInput = ($('cg-hora-anterior') || {}).value || '';
  const horaHoyInput = ($('cg-hora-hoy') || {}).value || '';
  const horasParoInput = ($('cg-horas-paro') || {}).value || '';
  for (const s of Object.values(porSistema)) {
    s.periodo = cgPeriodoMedicion({
      fechaAnterior: s.fechaAnterior,
      horaAnterior: horaAnteriorInput || s.horaAnteriorGuardada || '',
      fechaHoy: hoy,
      horaHoy: horaHoyInput,
      dias: s.dias,
      horasParo: horasParoInput === '' ? 0 : parseFloat(String(horasParoInput).replace(',', '.')),
    });
    if (s.periodo.error) {
      showErr(s.periodo.error);
      const destino = /paro/i.test(s.periodo.error) ? $('cg-horas-paro')
        : (!horaAnteriorInput ? $('cg-hora-anterior') : $('cg-hora-hoy'));
      if (destino) {
        destino.scrollIntoView({ behavior: 'smooth', block: 'center' });
        setTimeout(() => destino.focus(), 250);
      }
      return;
    }
    s.kg24 = cgKg24(s.kg, s.periodo);
    s.promedioDia = Math.round((s.kg / s.dias) * 10) / 10;
  }
  /* Ventana con los consumos calculados: «Corregir medidas» regresa al
   * formulario con los valores intactos y todavía no guarda nada;
   * «Aceptar y guardar» guarda como siempre. */
  const negativos = Object.entries(porSistema).filter(([, s]) => s.kg < 0);
  /* Kevin 27/12/2026: consumo negativo NO se guarda, en ningún
   * ingenio ni usuario. Aviso de error en las mediciones y regreso
   * al formulario sin guardar fila ni lectura. */
  if (negativos.length) {
    const detalleNeg = negativos.map(([k, s]) =>
      `<p><strong>${esc(CG_SISTEMAS[k].label)}</strong> da <strong>${cgFmtKg(s.kg, cgLubricanteSistema(k))}</strong>: hoy hay más lubricante que en la medida anterior.<br><span class="muted small">${s.partes.map(esc).join('<br>')}</span></p>`).join('');
    await cgDialogo({
      titulo: 'Error en las mediciones: consumo negativo',
      cuerpo: detalleNeg +
        '<p>Revisa si hubo <strong>relleno, trasvase o cambio de tambo</strong> entre las medidas (márcalo en el formulario), o si una medida va <strong>invertida</strong> (vacío vs nivel, cm vs pulgadas).</p><p><strong>No se guardó nada.</strong> Corrige las medidas y vuelve a calcular.</p>',
      botones: [{ texto: 'Corregir medidas', valor: false, clase: 'btn-yellow' }],
    });
    $('cg-resultado').innerHTML = '<div class="notice warn"><strong>Error en las mediciones: consumo negativo, no se guardó nada.</strong><br>' +
      negativos.map(([k, s]) => `${esc(CG_SISTEMAS[k].label)}: ${cgFmtKg(s.kg, cgLubricanteSistema(k))} · ${s.partes.map(esc).join(' · ')}`).join('<br>') +
      '<br>Revisa si hubo relleno/trasvase/cambio de tambo o una medida invertida (vacío vs nivel).</div>';
    const primeroNeg = detalle.length ? $('cg-hoy-' + detalle[0].medida.id) : $('cg-calcular');
    if (primeroNeg) {
      primeroNeg.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setTimeout(() => primeroNeg.focus(), 250);
    }
    return;
  }
  /* Semana del ingenio para el parámetro (asentamiento primeras
   * semanas); sin primera captura, parámetro estable. */
  const semanaIngenio = typeof compSemanaDeIngenio === 'function'
    ? compSemanaDeIngenio(await cgPrimeraCaptura(ingenio), hoy) : null;
  /* v84 validación medida imposible: negativo, mayor a un tambor
   * por día o >3x parámetro pregunta antes de guardar. */
  const imposibles = Object.entries(porSistema).filter(([k, s]) => {
    const param = typeof compParametroKgDia === 'function'
      ? compParametroKgDia(ingenio, k, semanaIngenio) : null;
    return s.kg < 0 || s.kg24 > 190 || (param && s.kg24 > param * 3);
  });
  if (imposibles.length) {
    const seguir = await cgDialogo({
      titulo: 'Medida que no cuadra',
      cuerpo: imposibles.map(([k, s]) => `<p><strong>${esc(CG_SISTEMAS[k].label)}</strong> da ${cgFmtKg(s.kg, cgLubricanteSistema(k))} (${cgFmtKgDia(s.kg24, cgLubricanteSistema(k))}).</p>`).join('') +
        '<p>Revisa: <strong>¿se cambió el tambor?</strong> ¿Se rellenó el Farval? ¿Mediste <strong>vacío o nivel</strong>? ¿Centímetros o pulgadas?</p><p>Si algo de eso pasó, toca «Corregir medidas», marca el cambio de tambor o ajusta la forma de medir.</p>',
      botones: [
        { texto: 'Corregir medidas', valor: false, clase: 'btn-yellow' },
        { texto: 'Así es, seguir', valor: true },
      ],
    });
    if (!seguir) {
      $('cg-resultado').innerHTML = '<div class="notice warn">Todavía no se guarda nada. Corrige las medidas o marca el cambio de tambor y vuelve a calcular.</div>';
      return;
    }
  }
  const aceptar = await cgDialogo({
    titulo: 'Consumos calculados',
    cuerpo: `<p><strong>${esc(ingenio)}</strong> · ${esc(hoy)} · ${Object.keys(porSistema).map((k) => `${esc(CG_SISTEMAS[k].label)}: ${esc(cgLubricanteSistema(k) === 'Viscopren' ? 'Viscopren NTX' : cgLubricanteSistema(k))}`).join(' · ')}</p>
      ${Object.entries(porSistema).map(([sistemaId, s]) => {
        const lub = cgLubricanteSistema(sistemaId);
        return `
        <p><strong>${esc(CG_SISTEMAS[sistemaId].label)}: ${cgFmtKg(s.kg, lub)} en total</strong>
        del ${esc(s.fechaAnterior)} al ${esc(hoy)} (${s.dias} día(s), ${esc(cgTextoPeriodo(s.periodo))})<br>
        <strong>Promedio por día: ${cgFmtKgDia(s.promedioDia, lub)}</strong><br>
        <strong>Queda guardado: ${cgFmtKg(s.kg, lub)} medidos</strong><br>Extrapolado a 24 h (solo referencia): ${cgFmtKgDia(s.kg24, lub)}<br>
        <span class="muted small">${s.partes.map(esc).join('<br>')}</span></p>
        ${cgParametroHtml(ingenio, sistemaId, s.kg24, semanaIngenio, true)}`;
      }).join('')}
      ${negativos.map(([k, s]) => `<p><strong>${esc(CG_SISTEMAS[k].label)}</strong> da <strong>${cgFmtKg(s.kg, cgLubricanteSistema(k))}</strong>: hoy hay más que antes. Pasa si hubo reposición/cambio de tambo o si una medida va al revés (vacío vs nivel).</p>`).join('')}
      ${avisos.map((a) => `<p>${esc(a)}</p>`).join('')}
      <p>Si algo salió mal, toca <strong>«Corregir medidas»</strong> y vuelve a calcular.</p>`,
    botones: [
      { texto: 'Corregir medidas', valor: false, clase: 'btn-yellow' },
      { texto: 'Aceptar y guardar', valor: true },
    ],
  });
  if (!aceptar) {
    $('cg-resultado').innerHTML = '<div class="notice warn">Todavía no se guarda nada. Corrige las medidas y vuelve a tocar «Calcular consumos del día».</div>';
    const primero = detalle.length ? $('cg-hoy-' + detalle[0].medida.id) : $('cg-calcular');
    if (primero) {
      primero.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setTimeout(() => primero.focus(), 250);
    }
    return;
  }

  /* Guardar: últimas medidas, historial local y tank_logs por sistema. */
  detalle.forEach((d) => cgGuardarLectura(ingenio, d.medida.id,
    { fecha: hoy, hora: horaHoyInput || null, valor: d.valorHoy, unidad: d.pref.unidad, modo: d.pref.modo }));
  const hist = cgHistorial();
  const filas = Object.entries(porSistema).map(([sistemaId, s]) => {
    const sistema = CG_SISTEMAS[sistemaId];
    const row = {
      id: uuid(), fecha: hoy, ingenio, sistema: sistemaId, sistemaLabel: sistema.label,
      lubricante: cgLubricanteSistema(sistemaId), medida: '—', unidad: 'cm', modo: 'balance',
      existenciaKg: null,
      gastoKg: Math.round(s.kg * 10) / 10, dias: s.dias,
      kgDia: Math.round(s.kg * 10) / 10,
      kg24Referencia: s.kg24,
      horasTranscurridas: s.periodo.horasTranscurridas,
      horasParo: s.periodo.horasParo,
      horasEfectivas: s.periodo.horasEfectivas,
      horaAnterior: s.periodo.horaAnterior, horaHoy: s.periodo.horaHoy,
      promedioDia: s.promedioDia, fechaAnterior: s.fechaAnterior,
      /* Nota interna en kg (historial/tank_logs); al mostrarla en el
       * historial, cgNotaVisible la pasa a litros si es BR25000. */
      nota: `${s.kg.toFixed(1)} kg en total del ${s.fechaAnterior} al ${hoy} (${s.dias} día(s)); promedio ${s.promedioDia.toFixed(1)} kg/día; ${cgTextoPeriodo(s.periodo)}; extrapolado a 24 h solo referencia: ${s.kg24.toFixed(1)} kg/día · ` + s.partesKg.join(' · '),
      sincronizado: false, createdAt: new Date().toISOString(),
      tecnico: cgNombreTecnico(),
    };
    hist.unshift(row);
    return { sistemaId, sistema, s, row };
  });
  cgGuardarHistorial(hist);
  cgPintarHistorial();

  /* Cotejo contra el reporte a mano y dato canónico único: la misma
   * cifra queda en Consumo del día y en Registro del día (de ahí sale
   * captures y lo que lee Hoy). Si hay discrepancia se pregunta. */
  const calculados = {};
  /* Se guarda el consumo de las medidas; el extrapolado es referencia. */
  filas.forEach((f) => { calculados[f.sistemaId] = Math.round(f.s.kg * 10) / 10; });
  const canonico = await cgCotejarYGuardar(ingenio, hoy, calculados);
  /* A tank_logs va la cifra FINAL del cotejo (no solo la calculada):
   * es la fuente compartida que lee Hoy en cualquier teléfono, sin
   * exigir guardar el Registro del día aparte (Kevin 20/12/2026). */
  await Promise.allSettled(filas.map((f) => {
    const fin = canonico.sistemas[f.sistemaId];
    return cgSincronizar(f.row, f.sistema, fin ? fin.final : f.row.kgDia);
  }));
  if (typeof loadConsumosHoy === 'function') loadConsumosHoy().catch(() => {});
  const puestoEnRD = cgAplicarCanonicoRD(canonico);
  const poner = (id, valor) => { const el = $(id); if (el && valor !== undefined) el.value = valor; };
  detalle.forEach((d) => {
    const mapa = { trasvase: 'rd-med-trasvase', coronas: 'rd-med-coronas', farval1: 'rd-med-farval1', farval2: 'rd-med-farval2' };
    if (mapa[d.medida.id]) poner(mapa[d.medida.id], d.valorHoy);
  });

  $('cg-resultado').innerHTML = `<div class="notice info"><strong>Consumo guardado · ${esc(ingenio)} · ${esc(hoy)}</strong><br>
    ${filas.map((f) => {
      const lub = cgLubricanteSistema(f.sistemaId);
      return `${esc(f.sistema.label)}: <strong>${cgFmtKg(f.s.kg, lub)} en total</strong> del ${esc(f.s.fechaAnterior)} al ${esc(hoy)} (${f.s.dias} día(s)) · <strong>promedio ${cgFmtKgDia(f.s.promedioDia, lub)}</strong> · <strong>guardado: ${cgFmtKg(f.s.kg, lub)}</strong> · extrapolado a 24 h (solo referencia): ${cgFmtKgDia(f.s.kg24, lub)}${cgParametroHtml(ingenio, f.sistemaId, f.s.kg24, semanaIngenio, true)}`;
    }).join('')}
    <br><span class="muted small">${canonico.estado === 'cotejado' ? 'Cotejado: coincide con el reporte a mano. '
      : canonico.estado === 'sin-reporte' ? 'Sin reporte a mano todavía para cotejar; al llegar se coteja solo. '
      : 'Discrepancia anotada: quedó la cifra elegida. '}${puestoEnRD
      ? 'La misma cifra quedó en Registro del día y ya se refleja en Hoy.'
      : 'Registro del día está en otro ingenio/fecha, no se pisó; la cifra canónica quedó guardada para este ingenio.'}</span></div>`;
}

function cgNombreTecnico() {
  try {
    const id = typeof identidadGuardada === 'function' ? identidadGuardada() : null;
    if (id && id.nombre) return id.nombre;
  } catch (e) { /* sin identidad guardada */ }
  if (typeof currentProfile !== 'undefined' && currentProfile && currentProfile.full_name) return currentProfile.full_name;
  if (typeof currentUser !== 'undefined' && currentUser) {
    const meta = currentUser.user_metadata || {};
    return meta.full_name || currentUser.email || '';
  }
  return '';
}
/* Sincroniza a tank_logs (tabla existente) si hay sesión e ingenio en BD.
 * delta_cm codifica el gasto: vacuum_start - vacuum_end = gasto/factor.
 * consumption_24h_kg lleva la cifra FINAL del cotejo (kg/día) y notes
 * el técnico/sistema, para que Hoy lo muestre en cualquier teléfono
 * sin Registro del día. Si la fila ya existía (re-guardado o cotejo
 * que cambió la cifra), se actualiza en vez de duplicar. */
async function cgSincronizar(row, sistema, finalKgDia) {
  if (typeof testMode !== 'undefined' && testMode) return false;
  if (!currentUser || !navigator.onLine || row.gastoKg === null || row.gastoKg < 0) return false;
  if (finalKgDia !== null && finalKgDia !== undefined && Number(finalKgDia) < 0) return false;
  const ingenioId = ingenioIdByKey(row.ingenio);
  if (!ingenioId) return false;
  const kgDiaFinal = (finalKgDia === null || finalKgDia === undefined || isNaN(Number(finalKgDia)))
    ? row.kgDia : Math.round(Number(finalKgDia) * 10) / 10;
  const factor = cgFactorKgCm(sistema.tipo, row.lubricante, row.ingenio);
  const deltaCm = row.gastoKg / factor;
  const tecnico = row.tecnico || cgNombreTecnico();
  const notes = `Consumo del día · tecnico: ${tecnico} · sistema: ${row.sistema} · final ${kgDiaFinal} kg/día` +
    (row.nota ? ` · ${row.nota}` : '');
  const payload = {
    client_uuid: row.id, log_date: row.fecha, ingenio_id: ingenioId, zafra: ZAFRA,
    technician_id: currentUser.id, tank_kind: sistema.tankKind, circuit: sistema.circuit,
    lubricant: row.lubricante,
    density_used: (typeof densities !== 'undefined' && densities[row.lubricante]) || CG_DENSIDADES[row.lubricante] || 0.9,
    radius_cm: Math.round(Math.sqrt(factor * 1000 / (Math.PI * ((typeof densities !== 'undefined' && densities[row.lubricante]) || CG_DENSIDADES[row.lubricante] || 0.9))) * 100) / 100,
    vacuum_start_cm: Math.round(deltaCm * 100) / 100, vacuum_end_cm: 0,
    hours_measured: row.horasEfectivas || (row.dias ? row.dias * 24 : 24),
    consumption_24h_kg: kgDiaFinal,
    notes,
  };
  try {
    if (typeof asegurarPerfilPropio === 'function') await asegurarPerfilPropio();
    let { error } = await sb.from('tank_logs').insert(payload);
    if (error && typeof esErrorFkPerfil === 'function' && esErrorFkPerfil(error) && await asegurarPerfilPropio(true)) {
      ({ error } = await sb.from('tank_logs').insert(payload));
    }
    if (error && error.code === '23505') {
      ({ error } = await sb.from('tank_logs')
        .update({ consumption_24h_kg: kgDiaFinal, hours_measured: payload.hours_measured, notes })
        .eq('client_uuid', row.id));
    }
    if (!error) {
      const hist = cgHistorial();
      const found = hist.find((r) => r.id === row.id);
      if (found) {
        found.sincronizado = true;
        found.finalSincronizado = kgDiaFinal;
        if (tecnico && !found.tecnico) found.tecnico = tecnico;
        cgGuardarHistorial(hist); cgPintarHistorial();
      }
      return true;
    }
  } catch (e) { /* queda local, se reintenta */ }
  return false;
}
/* Reintenta subir a tank_logs los consumos pendientes (o cuya cifra
 * final del cotejo aún no es la sincronizada). Se llama al volver
 * internet, al arrancar y antes de leer Hoy. */
let cgSyncPendientesEnCurso = false;
async function cgSincronizarPendientes() {
  if (cgSyncPendientesEnCurso) return;
  if (typeof testMode !== 'undefined' && testMode) return;
  if (typeof currentUser === 'undefined' || !currentUser || !navigator.onLine) return;
  cgSyncPendientesEnCurso = true;
  try {
    const pendientes = cgHistorial().filter((r) => {
      if (!r || r.gastoKg === null || r.gastoKg === undefined || !CG_SISTEMAS[r.sistema]) return false;
      const canon = cgCanonLeer(r.ingenio, r.fecha);
      const fin = canon && canon.sistemas && canon.sistemas[r.sistema]
        ? canon.sistemas[r.sistema].final : null;
      r._finalPendiente = fin;
      return !r.sincronizado || (fin !== null && r.finalSincronizado !== fin);
    }).slice(0, 100);
    for (const row of pendientes) {
      await cgSincronizar(row, CG_SISTEMAS[row.sistema],
        row._finalPendiente !== null && row._finalPendiente !== undefined ? row._finalPendiente : row.kgDia);
    }
  } finally {
    cgSyncPendientesEnCurso = false;
  }
}
window.cgSincronizarPendientes = cgSincronizarPendientes;
function cgPintarHistorial() {
  const el = $('cg-historial'); if (!el) return;
  const hist = (typeof filtrarPorIngenio === 'function'
    ? filtrarPorIngenio(cgHistorial(), (r) => r.ingenio, null)
    : cgHistorial()).slice(0, 20);
  el.innerHTML = hist.length ? hist.map((r) => {
    /* gastoKg/kg24Referencia siguen en kg guardados; en pantalla van
     * en la unidad de su aplicación (litros si BR25000). */
    const sistemaHist = CG_SISTEMAS[r.sistema] ? r.sistema
      : (/coronas/.test(r.sistema || '') ? 'coronas' : 'chumaceras');
    const lub = r.lubricante || cgLubricantePara(r.ingenio, sistemaHist);
    return `<div class="list-item">
    <strong>${esc(r.fecha)}</strong> · ${esc(r.ingenio)} · ${esc(r.sistemaLabel)}
    <div class="muted small">${r.gastoKg === null || r.gastoKg === undefined ? 'Primera lectura'
      : `<strong>${cgFmtKg(r.gastoKg, lub)} medidos${r.horasEfectivas ? ` en ${r.horasEfectivas} h efectivas${r.horasParo ? ` (paro ${r.horasParo} h)` : ''}` : ` en ${r.dias} día(s)`} · guardado: ${cgFmtKg(r.gastoKg, lub)}${r.kg24Referencia ? ` · extrapolado a 24 h (solo referencia): ${cgFmtKgDia(r.kg24Referencia, lub)}` : ''}</strong>`}
    ${r.sincronizado ? '· <span class="badge ok">subido</span>' : '· <span class="badge warn">en el teléfono</span>'}</div>
    ${r.nota ? `<div class="muted small">${esc(cgNotaVisible(r.nota, lub))}</div>` : ''}</div>`;
  }).join('')
    : 'Aún no hay lecturas de consumo.';
}

/* ================= Fotos de reportes ================= */
const FR_BUCKET = 'report-photos';
let frBlob = null;
function frMsg(texto, clase) {
  const el = $('fr-msg'); if (!el) return;
  el.textContent = texto;
  el.className = 'notice ' + (clase || 'info');
  el.classList.remove('hidden');
}
async function frTodas() {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const req = db.transaction('report_photos', 'readonly').objectStore('report_photos').getAll();
    req.onsuccess = () => resolve((req.result || []).sort((a, b) => String(b.fecha + b.createdAt).localeCompare(String(a.fecha + a.createdAt))));
    req.onerror = () => reject(req.error);
  });
}
async function frGuardarLocal(item) {
  await idb('report_photos', 'readwrite', (s) => s.put(item));
}
function frRuta(item) {
  const ing = item.ingenio.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').toLowerCase();
  return `${ing}/${item.fecha}/${item.tipo}/${item.id}.jpg`;
}
async function frSubirPendientes(silencioso) {
  const items = (await frTodas()).filter((i) => i.estado !== 'subida');
  if (!items.length) { if (!silencioso) frMsg('No hay fotos pendientes de subir.'); return; }
  if (typeof testMode !== 'undefined' && testMode) {
    if (!silencioso) frMsg('Modo prueba: las fotos quedan en este teléfono y no se suben.', 'warn');
    return;
  }
  if (!currentUser) { if (!silencioso) frMsg('Inicia sesión para subir las fotos. Quedan guardadas en el teléfono.', 'warn'); return; }
  if (!navigator.onLine) { if (!silencioso) frMsg('Sin internet: las fotos quedan en cola y se suben al volver la conexión.', 'warn'); return; }
  let subidas = 0;
  for (const item of items) {
    try {
      const path = frRuta(item);
      const { error } = await sb.storage.from(FR_BUCKET).upload(path, item.blob, { contentType: 'image/jpeg', upsert: true });
      if (error) throw error;
      item.estado = 'subida'; item.storagePath = path; item.error = null;
      await frGuardarLocal(item);
      subidas++;
    } catch (e) {
      item.estado = 'pendiente';
      item.error = /bucket/i.test(e.message || '')
        ? 'Falta crear el bucket "report-photos" en Supabase. La foto queda en cola.'
        : 'No se pudo subir todavía: ' + (e.message || e);
      await frGuardarLocal(item);
      break;
    }
  }
  if (!silencioso || subidas) {
    const pendientes = (await frTodas()).filter((i) => i.estado !== 'subida');
    frMsg(subidas ? `Se subieron ${subidas} foto(s).` + (pendientes.length ? ` Quedan ${pendientes.length} pendiente(s).` : '')
      : (pendientes[0] && pendientes[0].error) || 'No se pudo subir; queda en cola.', pendientes.length ? 'warn' : 'info');
  }
  frPintarLista();
}
async function frPintarLista() {
  const el = $('fr-lista'); if (!el) return;
  let items = [];
  try { items = await frTodas(); } catch (e) { el.textContent = 'No se pudo leer las fotos guardadas.'; return; }
  if (!items.length) { el.textContent = 'Aún no hay fotos de reportes.'; return; }
  el.innerHTML = items.map((i) => `<div class="list-item">
    <img class="photo-preview" data-fr-thumb="${i.id}" alt="Foto de reporte" style="max-height:180px">
    <div><strong>${esc(i.fecha)}</strong> · ${esc(i.ingenio)} · ${esc(i.tipoLabel || i.tipo)}
    ${i.estado === 'subida' ? '<span class="badge ok">subida</span>' : '<span class="badge warn">pendiente</span>'}</div>
    ${i.error ? `<div class="muted small">${esc(i.error)}</div>` : ''}
  </div>`).join('');
  items.forEach((i) => {
    const img = el.querySelector(`[data-fr-thumb="${i.id}"]`);
    if (img && i.blob) img.src = URL.createObjectURL(i.blob);
  });
}

/* ================= Arranque de los módulos ================= */
(function initModulos() {
  const ingItems = INGENIOS.map((i) => ({ value: ingenioKey(i), label: ingenioKey(i) }));
  fillSelect($('cg-ingenio'), ingItems, 'Elige el ingenio');
  cgPintarCampos();
  cgPintarHistorial();
  cgCargarPrefsPerfil().catch(() => {});
  cgAplicarLubricantes();
  $('cg-ingenio').addEventListener('change', () => { cgAplicarLubricantes(); cgPintarCampos(); });
  $('cg-con-ayer').addEventListener('change', () => {
    /* Al encender la opción, la fecha arranca vacía: se pone a mano. */
    if ($('cg-con-ayer').checked && $('cg-fecha-anterior')) $('cg-fecha-anterior').value = '';
    cgPintarCampos();
  });
  CG_MEDIDAS.filter((m) => m.tipo === 'tambor').forEach((m) => {
    const chk = $('cg-cambio-' + m.id);
    if (chk) chk.addEventListener('change', () => cgPintarCampos());
    const rest = $('cg-restante-' + m.id);
    if (rest) rest.addEventListener('focus', () => cgAsegurarPref(m, rest));
  });
  $('cg-cambiar-forma').addEventListener('click', () => cgCambiarFormaDeMedir().catch((e) => showErr('Forma de medir: ' + (e.message || e))));
  $('cg-calcular').addEventListener('click', () => cgCalcularYGuardar().catch((e) => showErr('Consumo del día: ' + (e.message || e))));
  /* Primera vez que toca cada medida: preguntar vacío/nivel y cm/pulgadas. */
  CG_MEDIDAS.forEach((medida) => {
    ['cg-hoy-' + medida.id, 'cg-ayer-' + medida.id].forEach((id) => {
      const input = $(id);
      if (input) input.addEventListener('focus', () => cgAsegurarPref(medida, input));
    });
  });
  /* Al entrar a la pestaña (ya con sesión) refrescar usuario/ingenio. */
  document.querySelectorAll('#nav button[data-view="consumo-guiado"]').forEach((b) =>
    b.addEventListener('click', () => { cgPintarCampos(); cgCargarPrefsPerfil().catch(() => {}); }));
  document.querySelectorAll('#nav button[data-view="registro-dia"]').forEach((b) =>
    b.addEventListener('click', () => cgPintarCotejoRD()));
  ['reg-ingenio', 'reg-fecha'].forEach((id) => {
    const el = $(id);
    if (el) el.addEventListener('change', () => cgPintarCotejoRD());
  });
  cgPintarCotejoRD();

  window.addEventListener('online', () => {
    frSubirPendientes(true).catch(() => {});
    cgSincronizarPendientes().catch(() => {});
  });
  cgSincronizarPendientes().catch(() => {});
})();
