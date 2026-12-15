/* LAAPSA — módulos 2026-12-15: Consumo guiado + Fotos de reportes.
 * Se carga después de app.js y reutiliza sus globales (sb, INGENIOS,
 * esc, $, uuid, todayMX, ingenioKey, ingenioIdByKey, compressImage,
 * testMode, currentUser, densities). Nunca bloquea por red: todo se
 * guarda primero en el teléfono (localStorage / IndexedDB). */
'use strict';

/* ================= Consumo guiado ================= */
const CG_PREF_KEY = 'laapsa_medicion_pref_v1';
const CG_HIST_KEY = 'laapsa_consumo_guiado_v1';
const CG_SISTEMAS = {
  'chumaceras-trasvase': { label: 'Chumaceras · Tambor de trasvase', tipo: 'tambor', circuit: 'Chumaceras', tankKind: 'Tambo', alturaCm: 76.2, capacidadKg: 180 },
  'farval-1': { label: 'Chumaceras · Farval 1', tipo: 'farval', circuit: 'Chumaceras', tankKind: 'Farval', alturaCm: 77, capacidadKg: null },
  'farval-2': { label: 'Chumaceras · Farval 2', tipo: 'farval', circuit: 'Chumaceras', tankKind: 'Farval', alturaCm: 77, capacidadKg: null },
  'coronas': { label: 'Coronas · Tambor', tipo: 'tambor', circuit: 'Coronas', tankKind: 'Tambo', alturaCm: 76.2, capacidadKg: 180 },
};
/* Factores con 46K (densidad 0.9); se escalan por densidad del lubricante. */
const CG_FACTOR_46K = { farval: 1.496, tambor: 2.345 };
const CG_DENSIDADES = { '46K': 0.9, Viscopren: 0.889, BR25000: 0.892 };

function cgFactorKgCm(tipo, lubricante) {
  const den = (typeof densities !== 'undefined' && densities[lubricante]) || CG_DENSIDADES[lubricante] || 0.9;
  return CG_FACTOR_46K[tipo] * (den / 0.9);
}
function cgACm(valor, unidad) { return unidad === 'pulgadas' ? valor * 2.54 : valor; }
/* Existencia en kg a partir de la medida cruda. */
function cgExistenciaKg(sistema, lubricante, medida, unidad, modo) {
  const cm = cgACm(medida, unidad);
  const nivelCm = modo === 'vacio' ? Math.max(0, sistema.alturaCm - cm) : cm;
  return nivelCm * cgFactorKgCm(sistema.tipo, lubricante);
}
function cgCapacidadKg(sistema, lubricante) {
  if (sistema.capacidadKg) return sistema.capacidadKg * ((CG_DENSIDADES[lubricante] || 0.9) / 0.9);
  return sistema.alturaCm * cgFactorKgCm(sistema.tipo, lubricante);
}
function cgPref() {
  try { return JSON.parse(localStorage.getItem(CG_PREF_KEY) || 'null'); } catch (e) { return null; }
}
function cgHistorial() {
  try { return JSON.parse(localStorage.getItem(CG_HIST_KEY) || '[]'); } catch (e) { return []; }
}
function cgGuardarHistorial(rows) {
  try { localStorage.setItem(CG_HIST_KEY, JSON.stringify(rows.slice(0, 500))); } catch (e) { /* lleno: no bloquear */ }
}
function cgUltima(ingenio, sistemaId) {
  return cgHistorial().find((r) => r.ingenio === ingenio && r.sistema === sistemaId) || null;
}
async function cgGuardarPref(pref) {
  try { localStorage.setItem(CG_PREF_KEY, JSON.stringify(pref)); } catch (e) { /* no bloquear */ }
  cgPintarPref();
  /* Intentar guardar en el perfil de Supabase sin bloquear si falla
   * (la columna measurement_prefs puede no existir todavía). */
  try {
    if (typeof testMode !== 'undefined' && !testMode && currentUser && navigator.onLine) {
      await sb.from('profiles').update({ measurement_prefs: pref }).eq('id', currentUser.id);
      await sb.auth.updateUser({ data: { measurement_prefs: pref } });
    }
  } catch (e) { /* queda en el teléfono */ }
}
function cgPintarPref() {
  const el = $('cg-pref-resumen'); if (!el) return;
  const p = cgPref();
  el.textContent = p
    ? `Mides el ${p.modo === 'vacio' ? 'vacío' : 'nivel'} en ${p.unidad}. Si cambiaste tu forma de medir, toca "Cambiar mi forma de medir".`
    : 'Primera vez: al iniciar te voy a preguntar cómo mides.';
}

/* ---------- Diálogo paso a paso ---------- */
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
        if (valor === null) return; /* validación falló: seguir en el diálogo */
        fondo.remove();
        resolve(valor);
      });
      zona.appendChild(btn);
    });
    const input = fondo.querySelector('input,textarea,select');
    if (input) setTimeout(() => input.focus(), 50);
  });
}
function cgNumero(fondo, id, mensaje) {
  const v = parseFloat(fondo.querySelector('#' + id).value);
  if (isNaN(v) || v < 0) { alert(mensaje); return null; }
  return v;
}

async function cgPreguntarPreferencia() {
  const modo = await cgDialogo({
    titulo: '¿Cómo mides el lubricante?',
    cuerpo: `<p>Te sugerimos el método estándar: <strong>medir el nivel del lubricante todos los días</strong>,
      o en su defecto el <strong>vacío del tanque</strong> (lo que va bajando el nivel día a día).
      Así la cuenta sale sola y sin confusiones.</p>
      <p>¿Tú cómo mides?</p>`,
    botones: [
      { texto: 'Mido el nivel (lo que hay)', valor: 'nivel' },
      { texto: 'Mido el vacío (lo que falta)', valor: 'vacio', clase: 'btn-ghost' },
    ],
  });
  const unidad = await cgDialogo({
    titulo: '¿En qué unidad mides?',
    cuerpo: '<p>Elige la unidad que usas con tu cinta o tubing. La app convierte sola.</p>',
    botones: [
      { texto: 'Centímetros (cm)', valor: 'cm' },
      { texto: 'Pulgadas', valor: 'pulgadas', clase: 'btn-ghost' },
    ],
  });
  const descripcion = await cgDialogo({
    titulo: 'Cuéntanos cómo mides',
    cuerpo: `<p>Describe con tus palabras cómo sacas la medida (ejemplo: "meto el tubing al tambor de trasvase y mido las pulgadas mojadas").</p>
      <textarea id="cg-desc" placeholder="Escribe aquí cómo mides…"></textarea>`,
    botones: [{ texto: 'Guardar', leer: (f) => f.querySelector('#cg-desc').value.trim() }],
  });
  const pref = { modo, unidad, descripcion, fecha: new Date().toISOString() };
  await cgGuardarPref(pref);
  return pref;
}

async function cgCaptura() {
  const ingenio = $('cg-ingenio').value;
  if (!ingenio) { showErr('Elige el ingenio.'); return; }
  const sistemaId = $('cg-sistema').value;
  const sistema = CG_SISTEMAS[sistemaId];
  const lubricante = $('cg-lubricante').value;
  let pref = cgPref();
  if (!pref) pref = await cgPreguntarPreferencia();
  const unidadTxt = pref.unidad === 'pulgadas' ? 'pulgadas' : 'cm';
  const modoTxt = pref.modo === 'vacio' ? 'vacío (lo que falta para llenar)' : 'nivel (lo que hay)';
  const ultima = cgUltima(ingenio, sistemaId);

  const medidaHoy = await cgDialogo({
    titulo: sistema.label,
    cuerpo: `<p>Ingenio: <strong>${esc(ingenio)}</strong></p>
      <p>Mide el <strong>${modoTxt}</strong> y escribe el número en <strong>${unidadTxt}</strong>, tal como lo ves. No hagas cuentas.</p>
      <label>Medida de hoy (${unidadTxt})</label>
      <input id="cg-medida" type="number" step="0.1" min="0" inputmode="decimal">
      ${ultima ? `<p class="muted small">Última lectura: ${esc(ultima.fecha)} · ${ultima.medida} ${esc(ultima.unidad)} (${esc(ultima.modo)}).</p>` : '<p class="muted small">Es la primera lectura de este sistema en este teléfono.</p>'}`,
    botones: [
      { texto: 'Siguiente', leer: (f) => cgNumero(f, 'cg-medida', 'Escribe la medida de hoy en números.') },
      { texto: 'Cancelar', valor: 'cancelar', clase: 'btn-ghost' },
    ],
  });
  if (medidaHoy === 'cancelar') return;

  /* Validación de rango */
  const medidaCm = cgACm(medidaHoy, pref.unidad);
  if (medidaCm > sistema.alturaCm + 5) {
    const seguir = await cgDialogo({
      titulo: 'Revisa la medida',
      cuerpo: `<p>${medidaHoy} ${unidadTxt} es más que la altura del ${sistema.tipo === 'tambor' ? 'tambor' : 'tanque'} (${sistema.alturaCm} cm).
        ¿Seguro que mediste el ${modoTxt} en ${unidadTxt}?</p>`,
      botones: [
        { texto: 'Sí, así es', valor: true },
        { texto: 'No, voy a corregir', valor: false, clase: 'btn-ghost' },
      ],
    });
    if (!seguir) return cgCaptura();
  }

  let medidaAnterior = ultima ? ultima.medida : null;
  let unidadAnterior = ultima ? ultima.unidad : pref.unidad;
  let modoAnterior = ultima ? ultima.modo : pref.modo;
  if (!ultima) {
    const anterior = await cgDialogo({
      titulo: '¿Y la lectura anterior?',
      cuerpo: `<p>Para sacar el gasto necesito la medida anterior del mismo ${sistema.tipo === 'tambor' ? 'tambor' : 'tanque'}.
        Si la tienes, escríbela en ${unidadTxt} (${modoTxt}). Si no la tienes, guarda esta como primera lectura y mañana ya sale la cuenta.</p>
        <label>Medida anterior (${unidadTxt})</label>
        <input id="cg-anterior" type="number" step="0.1" min="0" inputmode="decimal">`,
      botones: [
        { texto: 'La tengo, seguir', leer: (f) => cgNumero(f, 'cg-anterior', 'Escribe la medida anterior o toca "No la tengo".') },
        { texto: 'No la tengo', valor: 'sin-anterior', clase: 'btn-ghost' },
      ],
    });
    if (anterior === 'sin-anterior') {
      const existencia = cgExistenciaKg(sistema, lubricante, medidaHoy, pref.unidad, pref.modo);
      cgGuardarLectura({ ingenio, sistemaId, sistema, lubricante, pref, medidaHoy, existenciaHoy: existencia, gastoKg: null, dias: null, nota: 'Primera lectura (base)' });
      await cgDialogo({
        titulo: 'Lectura guardada',
        cuerpo: `<p>Hoy hay <strong>${existencia.toFixed(1)} kg</strong> en ${esc(sistema.label)}.</p>
          <p>En la próxima medición la app ya te dice cuánto se gastó.</p>`,
        botones: [{ texto: 'Entendido', valor: true }],
      });
      return;
    }
    medidaAnterior = anterior;
  }

  const mismo = await cgDialogo({
    titulo: '¿Es el mismo tambor/tanque?',
    cuerpo: `<p>¿Es el <strong>mismo ${sistema.tipo === 'tambor' ? 'tambor' : 'tanque'}</strong> de la última lectura,
      o ya cambiaron a uno nuevo?</p>`,
    botones: [
      { texto: 'Es el mismo', valor: true },
      { texto: 'Cambiaron a uno nuevo', valor: false, clase: 'btn-yellow' },
    ],
  });

  const dias = await cgDialogo({
    titulo: '¿Cuántos días pasaron?',
    cuerpo: `<p>¿Cuántos días pasaron desde la última lectura hasta hoy?
      Si mediste ayer, es 1. Si fue el viernes y hoy es lunes, son 3.</p>
      <label>Días</label><input id="cg-dias" type="number" step="1" min="1" value="1" inputmode="numeric">`,
    botones: [{ texto: 'Siguiente', leer: (f) => {
      const v = cgNumero(f, 'cg-dias', 'Escribe los días en números (mínimo 1).');
      return v === null || v < 1 ? null : Math.round(v);
    } }],
  });

  const existenciaAnterior = cgExistenciaKg(sistema, lubricante, medidaAnterior, unidadAnterior, modoAnterior);
  const existenciaHoy = cgExistenciaKg(sistema, lubricante, medidaHoy, pref.unidad, pref.modo);
  let gastoKg;
  let nota = '';

  if (mismo) {
    const reposicion = await cgDialogo({
      titulo: '¿Hubo reposición?',
      cuerpo: `<p>Desde la última lectura, ¿le echaron lubricante a este ${sistema.tipo === 'tambor' ? 'tambor' : 'tanque'} (reposición / relleno)?</p>`,
      botones: [
        { texto: 'No, nada', valor: 0 },
        { texto: 'Sí, le echaron', valor: 'si', clase: 'btn-yellow' },
      ],
    });
    let entradaKg = 0;
    if (reposicion === 'si') {
      const cmRep = await cgDialogo({
        titulo: '¿Cuánto le echaron?',
        cuerpo: `<p>¿Cuántos ${unidadTxt} subió el nivel con la reposición? Si no sabes, escribe los kilos que le echaron en la segunda casilla.</p>
          <label>Subió (${unidadTxt})</label><input id="cg-rep-cm" type="number" step="0.1" min="0" inputmode="decimal">
          <label>O en kilos (kg)</label><input id="cg-rep-kg" type="number" step="0.1" min="0" inputmode="decimal">`,
        botones: [{ texto: 'Siguiente', leer: (f) => {
          const cm = parseFloat(f.querySelector('#cg-rep-cm').value);
          const kg = parseFloat(f.querySelector('#cg-rep-kg').value);
          if (!isNaN(kg) && kg > 0) return kg;
          if (!isNaN(cm) && cm > 0) return cgACm(cm, pref.unidad) * cgFactorKgCm(sistema.tipo, lubricante);
          alert('Escribe cuánto subió o cuántos kilos le echaron.');
          return null;
        } }],
      });
      entradaKg = cmRep;
      nota = `Reposición de ${entradaKg.toFixed(1)} kg.`;
    }
    gastoKg = existenciaAnterior + entradaKg - existenciaHoy;
  } else {
    const quedo = await cgDialogo({
      titulo: 'El tambor anterior',
      cuerpo: `<p>Cuando quitaron el ${sistema.tipo === 'tambor' ? 'tambor' : 'tanque'} anterior, ¿quedó vacío o todavía tenía?</p>`,
      botones: [
        { texto: 'Quedó vacío', valor: 0 },
        { texto: 'Todavía tenía', valor: 'tenia', clase: 'btn-yellow' },
      ],
    });
    let sobranteKg = 0;
    if (quedo === 'tenia') {
      const medidaSobrante = await cgDialogo({
        titulo: '¿Cuánto le quedó?',
        cuerpo: `<p>¿Cuánto marcaba el anterior cuando lo quitaron? Escríbelo en ${unidadTxt} (${modoTxt}).</p>
          <label>Medida del anterior al quitarlo (${unidadTxt})</label>
          <input id="cg-sobrante" type="number" step="0.1" min="0" inputmode="decimal">`,
        botones: [{ texto: 'Siguiente', leer: (f) => cgNumero(f, 'cg-sobrante', 'Escribe la medida que le quedó.') }],
      });
      sobranteKg = cgExistenciaKg(sistema, lubricante, medidaSobrante, pref.unidad, pref.modo);
    }
    const lleno = await cgDialogo({
      titulo: 'El tambor nuevo',
      cuerpo: '<p>¿El nuevo entró lleno?</p>',
      botones: [
        { texto: 'Sí, lleno', valor: true },
        { texto: 'No, entró a medias', valor: false, clase: 'btn-ghost' },
      ],
    });
    let inicialKg = cgCapacidadKg(sistema, lubricante);
    if (!lleno) {
      const medidaInicial = await cgDialogo({
        titulo: '¿Cómo entró el nuevo?',
        cuerpo: `<p>¿Cuánto marcaba el nuevo cuando lo pusieron? En ${unidadTxt} (${modoTxt}).</p>
          <label>Medida al ponerlo (${unidadTxt})</label>
          <input id="cg-inicial" type="number" step="0.1" min="0" inputmode="decimal">`,
        botones: [{ texto: 'Siguiente', leer: (f) => cgNumero(f, 'cg-inicial', 'Escribe la medida inicial del nuevo.') }],
      });
      inicialKg = cgExistenciaKg(sistema, lubricante, medidaInicial, pref.unidad, pref.modo);
    }
    gastoKg = (existenciaAnterior - sobranteKg) + (inicialKg - existenciaHoy);
    nota = `Cambio de tambor. Sobrante anterior ${sobranteKg.toFixed(1)} kg, nuevo entró con ${inicialKg.toFixed(1)} kg.`;
  }

  /* Validaciones amables */
  const capacidad = cgCapacidadKg(sistema, lubricante);
  if (gastoKg < 0) {
    const seguir = await cgDialogo({
      titulo: 'Algo no cuadra',
      cuerpo: `<p>La cuenta da <strong>${gastoKg.toFixed(1)} kg</strong>, o sea que hoy hay más que antes.
        Eso pasa si hubo reposición o cambio de tambor y no se declaró, o si una medida se escribió al revés (nivel vs vacío).</p>
        <p>¿Quieres corregir o guardar así?</p>`,
      botones: [
        { texto: 'Corregir', valor: false },
        { texto: 'Guardar así', valor: true, clase: 'btn-ghost' },
      ],
    });
    if (!seguir) return cgCaptura();
  }
  if (gastoKg > capacidad) {
    const seguir = await cgDialogo({
      titulo: 'Gasto muy grande',
      cuerpo: `<p>La cuenta da <strong>${gastoKg.toFixed(1)} kg</strong> en ${dias} día(s), más de lo que cabe en el
        ${sistema.tipo === 'tambor' ? 'tambor' : 'tanque'} (${capacidad.toFixed(0)} kg).
        Revisa si la medida es nivel o vacío y si hubo cambio de tambor.</p>
        <p>¿Quieres corregir o guardar así?</p>`,
      botones: [
        { texto: 'Corregir', valor: false },
        { texto: 'Guardar así', valor: true, clase: 'btn-ghost' },
      ],
    });
    if (!seguir) return cgCaptura();
  }

  const porDia = gastoKg / dias;
  cgGuardarLectura({ ingenio, sistemaId, sistema, lubricante, pref, medidaHoy, existenciaHoy, gastoKg, dias, nota });
  await cgDialogo({
    titulo: 'Listo ✅',
    cuerpo: `<p style="font-size:18px">Se gastaron <strong>${gastoKg.toFixed(1)} kg</strong> en <strong>${dias} día(s)</strong>
      (<strong>${porDia.toFixed(1)} kg/día</strong>) en ${esc(sistema.label)}.</p>
      <p class="muted">Había ${existenciaAnterior.toFixed(1)} kg y hoy quedan ${existenciaHoy.toFixed(1)} kg.${nota ? ' ' + esc(nota) : ''}</p>`,
    botones: [{ texto: 'Entendido', valor: true }],
  });
}

function cgGuardarLectura({ ingenio, sistemaId, sistema, lubricante, pref, medidaHoy, existenciaHoy, gastoKg, dias, nota }) {
  const row = {
    id: uuid(), fecha: todayMX(), ingenio, sistema: sistemaId, sistemaLabel: sistema.label,
    lubricante, medida: medidaHoy, unidad: pref.unidad, modo: pref.modo,
    existenciaKg: Math.round(existenciaHoy * 10) / 10,
    gastoKg: gastoKg === null ? null : Math.round(gastoKg * 10) / 10,
    dias, kgDia: gastoKg === null || !dias ? null : Math.round((gastoKg / dias) * 10) / 10,
    nota: nota || '', sincronizado: false, createdAt: new Date().toISOString(),
  };
  const hist = cgHistorial();
  hist.unshift(row);
  cgGuardarHistorial(hist);
  cgPintarHistorial();
  cgSincronizar(row, sistema).catch(() => {});
  return row;
}
/* Sincroniza a tank_logs (tabla existente) si hay sesión e ingenio en BD.
 * delta_cm codifica el gasto: vacuum_start - vacuum_end = gasto/factor. */
async function cgSincronizar(row, sistema) {
  if (typeof testMode !== 'undefined' && testMode) return;
  if (!currentUser || !navigator.onLine || row.gastoKg === null) return;
  const ingenioId = ingenioIdByKey(row.ingenio);
  if (!ingenioId) return;
  const factor = cgFactorKgCm(sistema.tipo, row.lubricante);
  const deltaCm = row.gastoKg / factor;
  const payload = {
    client_uuid: row.id, log_date: row.fecha, ingenio_id: ingenioId, zafra: ZAFRA,
    technician_id: currentUser.id, tank_kind: sistema.tankKind, circuit: sistema.circuit,
    lubricant: row.lubricante,
    density_used: (typeof densities !== 'undefined' && densities[row.lubricante]) || CG_DENSIDADES[row.lubricante] || 0.9,
    radius_cm: sistema.tipo === 'farval' ? 23 : 28.8,
    vacuum_start_cm: Math.round(deltaCm * 100) / 100, vacuum_end_cm: 0,
    hours_measured: row.dias ? row.dias * 24 : 24,
    consumption_24h_kg: row.kgDia,
  };
  try {
    if (typeof asegurarPerfilPropio === 'function') await asegurarPerfilPropio();
    let { error } = await sb.from('tank_logs').insert(payload);
    if (error && typeof esErrorFkPerfil === 'function' && esErrorFkPerfil(error) && await asegurarPerfilPropio(true)) {
      ({ error } = await sb.from('tank_logs').insert(payload));
    }
    if (!error || error.code === '23505') {
      const hist = cgHistorial();
      const found = hist.find((r) => r.id === row.id);
      if (found) { found.sincronizado = true; cgGuardarHistorial(hist); cgPintarHistorial(); }
    }
  } catch (e) { /* queda local, se reintenta en la próxima captura */ }
}
function cgPintarHistorial() {
  const el = $('cg-historial'); if (!el) return;
  const hist = cgHistorial().slice(0, 20);
  el.innerHTML = hist.length ? hist.map((r) => `<div class="list-item">
    <strong>${esc(r.fecha)}</strong> · ${esc(r.ingenio)} · ${esc(r.sistemaLabel)}
    <div class="muted small">Medida ${r.medida} ${esc(r.unidad)} (${esc(r.modo)}) · Quedan ${r.existenciaKg} kg
    ${r.gastoKg === null ? '· Primera lectura' : `· <strong>Gasto ${r.gastoKg} kg en ${r.dias} día(s) (${r.kgDia} kg/día)</strong>`}
    ${r.sincronizado ? '· <span class="badge ok">subido</span>' : '· <span class="badge warn">en el teléfono</span>'}</div>
    ${r.nota ? `<div class="muted small">${esc(r.nota)}</div>` : ''}</div>`).join('')
    : 'Aún no hay lecturas guiadas.';
}

/* ================= Fotos de reportes ================= */
const FR_BUCKET = 'report-photos';
let frBlob = null;
function frMsg(texto, clase) {
  const el = $('fr-msg');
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
  fillSelect($('fr-ingenio'), ingItems, 'Elige el ingenio');
  $('fr-fecha').value = todayMX();
  cgPintarPref();
  cgPintarHistorial();
  frPintarLista();

  $('cg-iniciar').addEventListener('click', () => cgCaptura().catch((e) => showErr('Consumo guiado: ' + (e.message || e))));
  $('cg-cambiar-pref').addEventListener('click', async () => { await cgPreguntarPreferencia(); cgPintarPref(); });

  const elegirFoto = async (input) => {
    const file = input.files && input.files[0];
    if (!file) return;
    frBlob = await compressImage(file);
    input.value = '';
    const prev = $('fr-preview');
    prev.src = URL.createObjectURL(frBlob);
    prev.classList.remove('hidden');
  };
  $('fr-foto-camara').addEventListener('change', (e) => elegirFoto(e.target));
  $('fr-foto-galeria').addEventListener('change', (e) => elegirFoto(e.target));
  $('fr-guardar').addEventListener('click', async () => {
    if (!$('fr-ingenio').value) { frMsg('Elige el ingenio.', 'error'); return; }
    if (!frBlob) { frMsg('Primero toma la foto o elige una de la galería.', 'error'); return; }
    const tipoSel = $('fr-tipo');
    const item = {
      id: uuid(), ingenio: $('fr-ingenio').value, fecha: $('fr-fecha').value || todayMX(),
      tipo: tipoSel.value, tipoLabel: tipoSel.options[tipoSel.selectedIndex].textContent,
      blob: frBlob, estado: 'pendiente', error: null, storagePath: null,
      createdAt: new Date().toISOString(),
    };
    await frGuardarLocal(item);
    frBlob = null;
    $('fr-preview').classList.add('hidden');
    $('fr-foto-camara').value = ''; $('fr-foto-galeria').value = '';
    frMsg('Foto guardada en el teléfono. Se sube sola cuando haya internet y sesión.');
    await frPintarLista();
    frSubirPendientes(true).catch(() => {});
  });
  $('fr-subir').addEventListener('click', () => frSubirPendientes(false).catch((e) => frMsg('Error: ' + (e.message || e), 'error')));
  window.addEventListener('online', () => frSubirPendientes(true).catch(() => {}));
})();
