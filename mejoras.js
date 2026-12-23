/* v84: Mi día, salida incompleta, no fui hoy, semáforo lunes,
 * alerta stock Hoy, temperaturas semáforo, banner sin señal. */
(function(){
const $id=(id)=>document.getElementById(id);
const hoy=()=>typeof todayMX==='function'?todayMX():new Date().toISOString().slice(0,10);
async function estadoHoy(){
 const t=hoy(); const e={entrada:false,salida:false,consumo:false,registro:false,foto:false,hallazgo:false,noFui:false};
 try{const items=await outboxAll();items.forEach(i=>{const p=i.payload||{};const f=p.capture_date||p.log_date||p.anomaly_date||(p.recorded_at||'').slice(0,10);
  if(f!==t)return; if(i.table==='checkins'&&p.type==='entrada')e.entrada=true;
  if(i.table==='checkins'&&p.type==='salida')e.salida=true;
  if(i.table==='checkins'&&/NO FUI HOY/.test(p.note||''))e.noFui=true;
  if(i.table==='tank_logs')e.consumo=true; if(i.table==='captures')e.registro=true;
  if(i.table==='anomalies')e.hallazgo=true; if(i.table==='report_reviews'||i.photoBlob)e.foto=true;});}catch(_){}
 try{(registrosLocales()||[]).forEach(r=>{if(r.capture_date===t)e.registro=true;});}catch(_){}
 try{const s=JSON.parse(localStorage.getItem('laapsa_registro_dia_v1')||'[]');if(s.some(x=>x.fecha===t))e.registro=true;}catch(_){}
 if(!testMode&&navigator.onLine&&typeof sb!=='undefined'){
  try{const desde=t+'T00:00:00-06:00';
   const [c,cap,tank,an]=await Promise.all([
    sb.from('checkins').select('type,note,recorded_at').gte('recorded_at',desde).limit(200),
    sb.from('captures').select('id').eq('capture_date',t).limit(5),
    sb.from('tank_logs').select('id').eq('log_date',t).limit(5),
    sb.from('anomalies').select('id').eq('anomaly_date',t).limit(5)]);
   (c.data||[]).forEach(r=>{if(typeof fechaMXde==='function'&&fechaMXde(r.recorded_at)!==t)return;
     if(r.type==='entrada')e.entrada=true; if(r.type==='salida')e.salida=true;
     if(/NO FUI HOY/.test(r.note||''))e.noFui=true;});
   if(cap.data&&cap.data.length)e.registro=true;
   if(tank.data&&tank.data.length)e.consumo=true;
   if(an.data&&an.data.length)e.hallazgo=true;
  }catch(_){}}
 return e;
}
window.laapsaEstadoHoy=estadoHoy;
async function pintarMiDia(){
 const el=$id('mi-dia-lista'); if(!el)return; el.textContent='Cargando…';
 const e=await estadoHoy();
 const pasos=[
  ['Entrada en Checador',e.entrada||e.noFui,'checador'],
  ['Consumo del día',e.consumo,'consumo-guiado'],
  ['Foto FOR-021 / Registro del día',e.registro||e.foto,'registro-dia'],
  ['Hallazgos si hubo (Anomalías)',e.hallazgo,'anomalias'],
  ['Salida en Checador',e.salida||e.noFui,'checador']];
 el.innerHTML=(e.noFui?'<p class="notice info">Hoy quedó marcado: no fui / no se pudo entrar.</p>':'')+
  pasos.map((p,i)=>`<div class="list-item" style="display:flex;align-items:center;gap:10px"><span style="flex:1 1 auto;min-width:0">${p[1]?'✅':'⬜'} <strong>${i+1}. ${p[0]}</strong></span>
   <button class="btn ${p[1]?'btn-ghost':'btn-yellow'}" type="button" data-mi-dia="${p[2]}" style="flex:0 0 auto;padding:6px 12px">${p[1]?'Ver':'Hacer'}</button></div>`).join('')+
  '<p class="muted small">Sigue el orden. Antes de salir, todo debe estar en ✅ (hallazgos solo si hubo).</p>';
 el.querySelectorAll('[data-mi-dia]').forEach(b=>b.onclick=()=>showView(b.dataset.miDia));
 pintarLunes($id('mi-dia-lunes'));
}
async function pintarLunes(el){
 if(!el)return;
 if(new Date(hoy()+'T12:00:00').getDay()!==1){el.innerHTML='';return;}
 let hechos=new Set();
 try{const items=await outboxAll();items.forEach(i=>{if(i.table==='captures'&&(i.payload||{}).capture_date===hoy()&&/inventario tambos/i.test(i.payload.notes||''))hechos.add(i.payload.ingenio_id);});}catch(_){}
 el.innerHTML=`<div class="notice warn"><strong>Semáforo lunes:</strong> conteo de inicio de turno <strong>antes de mover tambores</strong>: tambos en almacén por lubricante (llenos/parciales), tambos que entraron en la semana y medidas en sistema (trasvase, coronas, Farval). Captúralo en Registro del día / Consumo del día de tu ingenio.</div>`;
}
window.laapsaPintarMiDia=pintarMiDia;
/* 2 salida incompleta */
let salidaConfirmada=false;
document.addEventListener('click',async(ev)=>{
 if(ev.target&&ev.target.id==='chk-salida'&&!salidaConfirmada){
  ev.preventDefault();ev.stopImmediatePropagation();
  const e=await estadoHoy();const faltan=[];
  if(!e.consumo)faltan.push('Consumo del día');
  if(!e.registro&&!e.foto)faltan.push('Registro del día / foto FOR-021');
  if(!faltan.length||confirm(`Te falta: ${faltan.join(', ')}. ¿Salir así?`)){
   salidaConfirmada=true;$id('chk-salida').click();setTimeout(()=>salidaConfirmada=false,3000);}
 }
},true);
/* 5 no fui hoy */
async function noFui(){
 const tech=$id('chk-tecnico').value, ing=$id('chk-ingenio').value;
 if(!tech||!ing){showErr('Elige técnico e ingenio.');return;}
 const motivos=['Descanso','No dejaron entrar','Paro del ingenio','Fui a otro ingenio','Otro'];
 const n=prompt('Motivo (escribe el número):\n'+motivos.map((m,i)=>`${i+1}. ${m}`).join('\n'),'2');
 if(n===null)return; const motivo=motivos[Number(n)-1]||n;
 if(!confirm(`Marcar hoy NO FUI / NO SE PUDO ENTRAR en ${ing} · ${motivo}?`))return;
 let lat=0,lng=0,acc=null;
 try{const g=await getGPS();lat=g.lat;lng=g.lng;acc=g.accuracy;}catch(_){}
 await saveQueued('checkins',{user_id:currentUser?currentUser.id:null,type:'salida',
  ingenio_id:ingenioIdByKey(ing),latitude:lat,longitude:lng,accuracy_m:acc,
  recorded_at:new Date().toISOString(),device_info:navigator.userAgent.slice(0,200),
  note:`${tech} · Ingenio: ${ing} · NO FUI HOY · ${motivo}`});
 const st=$id('chk-status');st.classList.remove('hidden');
 st.textContent=`Marcado hoy: no fui / no se pudo entrar · ${ing} · ${motivo}`;
 pintarMiDia();
}
/* 7 alerta stock Hoy */
async function alertaStock(){
 const el=$id('hoy-stock');if(!el||testMode||!navigator.onLine)return;
 el.textContent='Revisando stock…';
 try{
  const desde=new Date(Date.now()-21*86400000).toISOString().slice(0,10);
  const {data}=await sb.from('captures').select('capture_date,ingenio_id,notes').gte('capture_date',desde).order('capture_date',{ascending:true}).limit(1000);
  const porIng={};
  (data||[]).forEach(r=>{const n=typeof ingenioNombrePorId==='function'?ingenioNombrePorId(r.ingenio_id):'';if(!n)return;
   (porIng[n]=porIng[n]||[]).push(r);});
  const alertas=[];
  Object.entries(porIng).forEach(([nombre,rows])=>{
   const inv=[...rows].reverse().map(r=>typeof compParseInventario==='function'?compParseInventario(r.notes):null).find(Boolean);
   if(!inv)return;
   const lubs=typeof lubricantesDeIngenio==='function'?lubricantesDeIngenio(nombre):{};
   ['chumaceras','coronas'].forEach(ap=>{
    const lub=lubs[ap];if(!lub)return;
    const tambos=inv[lub==='Viscopren'?'NTX':lub];if(tambos===null||tambos===undefined)return;
    const kgTambo={ '46K':180,Viscopren:190,BR25000:178.4}[lub]||180;
    let suma=0,dias=0;
    rows.forEach(r=>{const kg=typeof compParseKg==='function'?compParseKg(r):{};const v=kg[ap];
     if(v){suma+=v;dias+=kg.diasPeriodo||1;}});
    if(!dias||!suma)return;const prom=suma/dias;const stock=tambos*kgTambo;
    const alcanza=stock/prom;
    if(alcanza<14){const pedir=Math.max(1,Math.ceil((14-alcanza)*prom/kgTambo));
     alertas.push({nombre,ap,lub,alcanza,pedir});}
   });});
  el.innerHTML=alertas.length?alertas.sort((a,b)=>a.alcanza-b.alcanza).map(a=>
   `<div class="list-item"><span class="estado-circulo ${a.alcanza<7?'rojo':'amarillo'}"></span>
    <strong>${esc(a.nombre)}</strong> · ${a.ap} ${esc(a.lub)}: alcanza <strong>${Math.round(a.alcanza*10)/10} días</strong> · pedir aprox. <strong>${a.pedir} tambo(s)</strong></div>`).join('')
   :'<p class="muted small">Sin alertas: ningún ingenio con datos baja de 14 días.</p>';
 }catch(e){el.textContent='No se pudo revisar stock.';}
}
/* 9 temperaturas */
let ayerCache={};
async function tempsAyer(){
 const ing=typeof currentIngenio==='function'?currentIngenio():null;if(!ing||testMode||!navigator.onLine)return {};
 const key=ingenioKey(ing);if(ayerCache[key])return ayerCache[key];
 try{const id=ingenioIdByKey(key);const ayer=new Date(Date.now()-86400000).toISOString().slice(0,10);
  const {data}=await sb.from('temperature_readings').select('molino,position,side,temperature_c')
   .eq('ingenio_id',id).eq('capture_date',ayer).limit(500);
  const m={};(data||[]).forEach(r=>m[`${r.molino}|${r.position}|${r.side}`]=Number(r.temperature_c));
  ayerCache[key]=m;return m;}catch(_){return{};}
}
document.addEventListener('input',async(ev)=>{
 const inp=ev.target;if(!inp.matches||!inp.matches('#reg-temps input[type="number"]'))return;
 const v=Number(inp.value);
 inp.style.background=v>70?'#f8d7da':v>60?'#fff3cd':'';
 inp.style.borderColor=v>70?'#c00000':v>60?'#d9a441':'';
 let aviso=$id('reg-temp-aviso');
 if(!aviso){aviso=document.createElement('p');aviso.id='reg-temp-aviso';aviso.className='notice warn';
  const wrap=$id('reg-temps');if(wrap)wrap.parentNode.insertBefore(aviso,wrap);}
 const ayer=await tempsAyer();const prev=ayer[`${inp.dataset.molino}|${inp.dataset.pos}|${inp.dataset.side}`];
 if(v>70)aviso.textContent=`🔴 M${inp.dataset.molino} ${inp.dataset.pos} ${inp.dataset.side}: ${v} °C. Revisa enfriamiento y lubricación, y toma foto del hallazgo.`;
 else if(v>60)aviso.textContent=`🟡 M${inp.dataset.molino} ${inp.dataset.pos} ${inp.dataset.side}: ${v} °C, arriba de 60. Vigila enfriamiento/lubricación.`;
 else if(prev!==undefined&&v-prev>=15)aviso.textContent=`⚠ M${inp.dataset.molino} ${inp.dataset.pos} ${inp.dataset.side} subió de ${prev} °C ayer a ${v} °C hoy. Revisa enfriamiento/lubricación.`;
 else aviso.textContent='';
 if(prev!==undefined&&v-prev>=15&&v>60)aviso.textContent+=` Ayer estaba en ${prev} °C.`;
});
/* 10 banner sin señal */
function banner(){
 const st=$id('sync-status'),badge=$id('sync-pending');if(!st)return;
 const n=parseInt((badge&&badge.textContent)||'0')||0;
 if(!navigator.onLine)st.textContent=`Sin internet · Todo queda guardado en este teléfono y se sube solo al volver la señal · ${n} pendiente(s)`;
 else if(n===0){try{localStorage.setItem('laapsa_ultima_subida',new Date().toISOString());}catch(_){}
  st.textContent='Con internet · Todo subido · Última subida: ahora';}
 else{let u='';try{u=localStorage.getItem('laapsa_ultima_subida')||'';}catch(_){}
  st.textContent=`Con internet · ${n} pendiente(s) por subir${u?' · Última subida: '+new Date(u).toLocaleString('es-MX',{timeZone:'America/Mexico_City'}):''}`;}
}
setInterval(banner,4000);window.addEventListener('online',banner);window.addEventListener('offline',banner);
document.addEventListener('DOMContentLoaded',()=>{
 const b=$id('chk-no-fui');if(b)b.onclick=noFui;
 banner();pintarMiDia();
 const navMi=document.querySelector('[data-view="mi-dia"]');
 if(navMi)navMi.addEventListener('click',pintarMiDia);
 const navHoy=$id('nav-hoy');if(navHoy)navHoy.addEventListener('click',()=>setTimeout(alertaStock,300));
});
})();
