'use strict';
/* =========================================================
   Parque Acuático · Caja — app principal
   Tres lugares, venta tipo carrito, pulseras con stock por color,
   alertas de término, cuadre de caja y reportes.
   ========================================================= */

const API_URL = ((window.APP_CONFIG || {}).API_URL || '').trim();
// Servidor rápido (Cloudflare). Si no responde, la app habla directo con la planilla como antes.
const SERVIDOR_URL_DEF = 'https://caja-parque.guinasaa1.workers.dev/';
const SERVIDOR_URL = ((window.APP_CONFIG || {}).SERVIDOR_URL || SERVIDOR_URL_DEF || '').trim();
// Modo de prueba: se abre con ?demo=1 en la dirección. Trae días inventados y no toca la planilla real.
const PRUEBA = /[?&]demo=1(&|$)/.test(location.search);
const DEMO = !API_URL || PRUEBA;
const REDUCE = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
const API_VERSION_MIN = 7;   // versión del Apps Script que entiende ventas tipo carrito y lugares

const SEDES_DEF = ['Licán Ray', 'Pucón', 'Villarrica'];
const USUARIOS_PRUEBA = [
  { nombre: 'Usuario 1', rol: 'admin', sede: '' },
  { nombre: 'Usuario 2', rol: 'cajero', sede: 'Licán Ray' },
  { nombre: 'Usuario 3', rol: 'cajero', sede: 'Pucón' },
  { nombre: 'Usuario 4', rol: 'control', sede: 'Licán Ray' },
  { nombre: 'Usuario 5', rol: 'adminlugar', sede: 'Pucón' }
];
const COLORES_MEDIA_DEF = ['Verde', 'Azul', 'Roja', 'Amarilla', 'Naranja', 'Morada', 'Rosada', 'Blanca'];
// Igual que la pestaña Entradas de la planilla (precios por defecto).
const ENTRADAS_DEF = [
  { id: 'media', nombre: '½ hora', precio: 7000, minutos: 30, color: '', rot: true, gratis: false },
  { id: 'hora', nombre: '1 hora', precio: 12000, minutos: 60, color: 'Dorada', rot: false, gratis: false },
  { id: 'full', nombre: 'Full day', precio: 30000, minutos: 0, color: 'Plateada', rot: false, gratis: false },
  { id: 'freepass', nombre: 'Free pass', precio: 0, minutos: 30, color: '', rot: true, gratis: true },
  { id: 'cortesia', nombre: 'Cortesía', precio: 0, minutos: 30, color: '', rot: true, gratis: true },
  { id: 'arrastre', nombre: 'Arrastre', precio: 0, minutos: 0, color: 'Verde flúor', rot: false, gratis: false },
  { id: 'banano', nombre: 'Banano', precio: 0, minutos: 0, color: 'Amarilla flúor', rot: false, gratis: false },
  { id: 'sacachucha', nombre: 'Sacachucha', precio: 0, minutos: 0, color: 'Rosada flúor', rot: false, gratis: false },
  { id: 'extreme', nombre: 'Extreme', precio: 0, minutos: 0, color: 'Naranja flúor', rot: false, gratis: false }
];
// En la prueba los juegos tienen precios de ejemplo para poder probarlos.
const PRECIOS_PRUEBA = { arrastre: 6000, banano: 5000, sacachucha: 6000, extreme: 7000 };
const PRODUCTOS_DEF = [
  { id: 'calcetas', nombre: 'Calcetas', precio: 2000, aviso_bajo: 5 },
  { id: 'bolsa_telefono', nombre: 'Bolsa de teléfono', precio: 2000, aviso_bajo: 5 }
];
const JUEGOS = ['arrastre', 'banano', 'sacachucha', 'extreme'];   // solo en Licán Ray

const COLOR_HEX = {
  rojo: '#e53935', roja: '#e53935', azul: '#1e88e5', verde: '#43a047', amarillo: '#fdd835', amarilla: '#fdd835',
  naranjo: '#fb8c00', naranja: '#fb8c00', morado: '#8e24aa', morada: '#8e24aa', rosado: '#f06292', rosada: '#f06292', rosa: '#f06292',
  blanco: '#fafafa', blanca: '#fafafa', negro: '#212121', negra: '#212121', celeste: '#4fc3f7', cafe: '#795548', gris: '#9e9e9e',
  fucsia: '#d81b60', turquesa: '#26a69a', dorado: '#d4a017', dorada: '#d4a017', plateado: '#b0bec5', plateada: '#b0bec5',
  lila: '#b39ddb', verdeagua: '#64ffda', verdelimon: '#c0ca33', limon: '#c0ca33',
  verdefluor: '#39ff14', amarillofluor: '#e8ff00', amarillafluor: '#e8ff00', rosadofluor: '#ff2fb3', rosadafluor: '#ff2fb3',
  naranjofluor: '#ff7a00', naranjafluor: '#ff7a00', azulfluor: '#00e5ff', fucsiafluor: '#ff00c8'
};

/* ---------- utilidades ---------- */
const $ = s => document.querySelector(s);
// En modo de prueba todo se guarda con otro prefijo, así nunca se mezcla con los datos reales del teléfono.
const PREF = PRUEBA ? 'pademo_' : 'pa_';
const clave = k => PRUEBA ? k.replace(/^pa_/, PREF) : k;
const LS = {
  get(k, d) { try { const v = localStorage.getItem(clave(k)); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(clave(k), JSON.stringify(v)); } catch (e) { /* sin espacio */ } },
  del(k) { try { localStorage.removeItem(clave(k)); } catch (e) { } }
};
const pad = n => String(n).padStart(2, '0');
const fmt = n => (n < 0 ? '−' : '') + '$' + Math.round(Math.abs(+n || 0)).toLocaleString('es-CL');
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function fechaDe(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
function hoy() { return fechaDe(new Date()); }
function fechaMas(n, base) { const d = base ? new Date(base + 'T12:00:00') : new Date(); d.setDate(d.getDate() + n); return fechaDe(d); }
function ahoraHM() { const d = new Date(); return pad(d.getHours()) + ':' + pad(d.getMinutes()); }
function segAhora() { const d = new Date(); return d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds(); }
function nowLocal() { const d = new Date(); return hoy() + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds()); }
function minutosDe(hm) { const p = String(hm || '0:0').split(':').map(Number); return (p[0] || 0) * 60 + (p[1] || 0); }
function hmDe(m) { m = ((m % 1440) + 1440) % 1440; return pad(Math.floor(m / 60)) + ':' + pad(m % 60); }
function sumarMin(hm, m) { return hmDe(minutosDe(hm) + m); }
/* Hora de entrada: siempre a los 5 minutos siguientes (10:51 → 10:55; 10:55 → 10:55) */
function redondear5(hm) { return hmDe(Math.ceil(minutosDe(hm) / 5) * 5); }
function entradaPropuesta() { return redondear5(ahoraHM()); }
function horaDe(ts) { return ts ? String(ts).slice(11, 16) : ''; }
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
function sinTildes(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim(); }
function mismaSede(a, b) { return sinTildes(a) === sinTildes(b); }
function slug(s) { return sinTildes(s).replace(/[^a-z0-9]+/g, '-'); }
function colorHex(n) { return COLOR_HEX[sinTildes(n).replace(/\s+/g, '')] || '#90a4ae'; }
function fechaLarga(f) {
  const d = new Date(f + 'T12:00:00');
  const s = d.toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long' });
  return s.charAt(0).toUpperCase() + s.slice(1);
}
function fechaCorta(f) { const d = new Date(f + 'T12:00:00'); return d.getDate() + '/' + (d.getMonth() + 1); }
function toast(msg, tipo) {
  const t = $('#toast'); t.textContent = msg; t.className = 'show ' + (tipo || '');
  clearTimeout(toast._t); toast._t = setTimeout(() => { t.className = ''; }, 3200);
}
function soltarFoco() { const a = document.activeElement; if (a && a.blur && a !== document.body) a.blur(); }
const enteroDe = v => { const n = parseInt(String(v == null ? '' : v).replace(/\D/g, ''), 10); return isNaN(n) ? null : n; };
const plural = (n, uno, varios) => n + ' ' + (+n === 1 ? uno : varios);

/* ---------- actualización suave del DOM ---------- */
function claveNodo(n) { return n.nodeType === 1 ? (n.getAttribute('data-key') || n.id || null) : null; }
function mismoNodo(a, b) { return a.nodeType === b.nodeType && a.nodeName === b.nodeName && claveNodo(a) === claveNodo(b); }
function morph(destino, html) {
  const t = document.createElement('template');
  t.innerHTML = html;
  morphHijos(destino, t.content);
}
function morphHijos(padre, nuevo) {
  const nuevos = Array.from(nuevo.childNodes);
  let i = 0;
  for (const nk of nuevos) {
    let cur = padre.childNodes[i] || null;
    const k = claveNodo(nk);
    if (k && (!cur || claveNodo(cur) !== k)) {
      const m = Array.from(padre.childNodes).slice(i).find(c => claveNodo(c) === k);
      if (m) { padre.insertBefore(m, cur); cur = m; }
    }
    if (cur && mismoNodo(cur, nk)) morphNodo(cur, nk);
    else { padre.insertBefore(nk, cur); if (nk.nodeType === 1) animarEntrada(nk); }
    i++;
  }
  while (padre.childNodes.length > i) padre.removeChild(padre.lastChild);
}
function morphNodo(a, b) {
  if (a.nodeType !== 1) { if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue; return; }
  for (const at of Array.from(a.attributes)) if (!b.hasAttribute(at.name)) a.removeAttribute(at.name);
  for (const at of Array.from(b.attributes)) if (a.getAttribute(at.name) !== at.value) a.setAttribute(at.name, at.value);
  if (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA') {
    const v = b.getAttribute('value') || '';
    if (a !== document.activeElement && a.value !== v) a.value = v;
    return;
  }
  if (a.tagName === 'SELECT' && a === document.activeElement) return;
  morphHijos(a, b);
}
function animarEntrada(el) {
  if (REDUCE) return;
  el.classList.add('entra');
  el.addEventListener('animationend', () => el.classList.remove('entra'), { once: true });
}
function cnt(v, t) { v = Math.round(+v || 0); return `<span data-count="${v}" data-t="${t || '$'}">${t === 'n' ? v : fmt(v)}</span>`; }
function animarConteos(root) {
  root.querySelectorAll('[data-count]').forEach(el => {
    const to = +el.dataset.count, from = el._v;
    el._v = to;
    if (from == null || from === to || REDUCE) return;
    const t0 = performance.now(), dur = 380, n = el.dataset.t === 'n';
    const paso = now => {
      if (el._v !== to) return;
      const p = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - p, 3);
      const v = Math.round(from + (to - from) * e);
      el.textContent = n ? String(v) : fmt(v);
      if (p < 1) requestAnimationFrame(paso);
    };
    requestAnimationFrame(paso);
  });
}

/* ---------- configuración ---------- */
function normalizarEntrada(e) {
  const color = String(e.color || '').trim();
  const sin = !!e.sinPulsera || ['sin pulsera', 'ninguna'].indexOf(sinTildes(color)) >= 0;
  const rot = sin ? false : e.rot != null ? !!e.rot : (!color || sinTildes(color) === 'rotativo');
  return {
    id: String(e.id), nombre: String(e.nombre || e.id), precio: +e.precio || 0, minutos: +e.minutos || 0,
    color: rot || sin ? '' : color, rot, sinPulsera: sin, gratis: !!e.gratis, nota: e.nota || ''
  };
}
function configBase(sede) {
  return {
    sede, sedes: SEDES_DEF.slice(),
    colores_media: COLORES_MEDIA_DEF.slice(), medios_pago: ['Efectivo', 'Débito'],
    socios_cantidad: 0,
    entradas: ENTRADAS_DEF.slice(),
    productos: PRODUCTOS_DEF.slice()
  };
}
function enSedes(lista, sede) {
  const l = sinTildes(lista);
  if (!l || l === 'todas' || l === 'todos') return true;
  return String(lista).split(',').some(x => mismaSede(x, sede));
}
/* En la prueba, los ajustes (usuarios, lugares, precios…) se guardan en el teléfono. */
function adminDemo() {
  const d = LS.get('pa_admin', null);
  if (d) return d;
  return {
    usuarios: USUARIOS_PRUEBA.map(u => ({ nombre: u.nombre, rol: u.rol, sede: u.sede, activo: true, tienePin: true })),
    sedes: SEDES_DEF.map((n, i) => ({ nombre: n, activo: true, orden: i + 1 })),
    entradas: ENTRADAS_DEF.map((e, i) => ({ id: e.id, nombre: e.nombre, precio: PRECIOS_PRUEBA[e.id] && PRUEBA ? PRECIOS_PRUEBA[e.id] : e.precio,
      minutos: e.minutos, color: e.color, gratis: e.gratis, sedes: JUEGOS.indexOf(e.id) >= 0 ? 'Licán Ray' : 'todas', activo: true, orden: i + 1, nota: PRECIOS_PRUEBA[e.id] && PRUEBA ? 'precio de ejemplo' : '' })),
    productos: PRODUCTOS_DEF.map((p, i) => ({ id: p.id, nombre: p.nombre, precio: p.precio, aviso_bajo: p.aviso_bajo, sedes: 'todas', activo: true, orden: i + 1 })),
    colores_media: COLORES_MEDIA_DEF.slice(), medios_pago: ['Efectivo', 'Débito']
  };
}
function sedesDemo() { return adminDemo().sedes.filter(x => x.activo).map(x => x.nombre); }
function usuariosDemo() { return adminDemo().usuarios.filter(u => u.activo); }
function configPrueba(sede) {
  const a = adminDemo();
  return {
    sede, sedes: sedesDemo(),
    colores_media: a.colores_media.slice(), medios_pago: a.medios_pago.slice(),
    socios_cantidad: 0,
    entradas: a.entradas.filter(e => e.activo && enSedes(e.sedes, sede)).map(e => ({ id: e.id, nombre: e.nombre, precio: e.precio, minutos: e.minutos, color: e.color, rot: !e.color, gratis: e.gratis, nota: e.nota })),
    productos: a.productos.filter(p => p.activo && enSedes(p.sedes, sede)).map(p => ({ id: p.id, nombre: p.nombre, precio: p.precio, aviso_bajo: p.aviso_bajo }))
  };
}
function normalizarConfig(c, sede) {
  const base = configBase(sede || (c && c.sede) || SEDES_DEF[0]);
  const out = Object.assign({}, base, c || {});
  if (!Array.isArray(out.sedes) || !out.sedes.length) out.sedes = base.sedes;
  if (!Array.isArray(out.colores_media) || !out.colores_media.length) out.colores_media = base.colores_media;
  if (!Array.isArray(out.medios_pago) || !out.medios_pago.length) out.medios_pago = base.medios_pago;
  if (!Array.isArray(out.entradas)) out.entradas = base.entradas;
  if (!Array.isArray(out.productos)) out.productos = base.productos;
  out.entradas = out.entradas.map(normalizarEntrada);
  out.productos = out.productos.map(p => ({ id: String(p.id), nombre: String(p.nombre || p.id), precio: +p.precio || 0, aviso_bajo: +p.aviso_bajo || 0 }));
  out.socios_cantidad = +out.socios_cantidad || 0;
  // Los colores que rotan solo cuentan donde se vende algo con color rotativo (un lugar solo de juegos no los usa)
  const pul = !out.entradas.length || out.entradas.some(e => e.rot) ? out.colores_media.slice() : [];
  out.entradas.forEach(e => { if (e.color && pul.indexOf(e.color) < 0) pul.push(e.color); });
  out.pulseras = pul;
  return out;
}

/* ---------- estado ---------- */
const S = {
  user: LS.get('pa_user', null),
  sedes: LS.get('pa_sedes', SEDES_DEF),
  sede: null,
  config: null,
  usuarios: LS.get('pa_usuarios', []),
  fecha: hoy(),
  registros: [], gastos: [], inventario: [], stockPrevio: {}, cierre: null,
  tab: 'vender',
  editId: null,
  venta: null,
  gform: { concepto: '', monto: '', pagadoDesde: 'Efectivo' },
  iform: { producto: '', tipo: 'inicial', cantidad: '', nota: '' },
  cform: { efectivo: '', debito: '' },
  rep: null,
  filtroPersona: '',
  sedeMenu: false,
  servidorViejo: false,
  apiServ: LS.get('pa_api', 0),
  cierres: [],
  syncState: DEMO ? 'demo' : 'idle', syncError: '', syncing: false,
  alertas: [], sonidoTimer: null, sonidoHasta: 0,
  wl: null, wlPidiendo: false
};
function esAdmin() { return !!S.user && String(S.user.rol || '').toLowerCase() === 'admin'; }
// Control: solo mira En el agua de su lugar (no vende, no ve montos)
function esControl() { return !!S.user && String(S.user.rol || '').toLowerCase() === 'control'; }
// Administrador de lugar: solo Inventario y Reportes de su lugar
function esAdminLugar() { return !!S.user && String(S.user.rol || '').toLowerCase() === 'adminlugar'; }
function rolDe(r) { r = String(r || '').toLowerCase(); return r === 'admin' || r === 'control' || r === 'adminlugar' ? r : 'cajero'; }
const pinLargo = rol => rol === 'admin' || rol === 'adminlugar';
function sedeInicial() {
  if (S.user && S.user.sede && !esAdmin()) return S.user.sede;
  const guardada = LS.get('pa_sede', null);
  return (guardada && S.sedes.some(s => mismaSede(s, guardada))) ? guardada : S.sedes[0];
}
function cargarConfig() { S.config = normalizarConfig(DEMO ? configPrueba(S.sede) : LS.get('pa_config_' + slug(S.sede), null), S.sede); }
const productoPorId = id => S.config.productos.find(p => p.id === id);
const entradaPorId = id => S.config.entradas.find(e => e.id === id);
function idsInventario() { return S.config.productos.map(p => p.id).concat(S.config.pulseras.map(c => 'pulsera:' + c)); }
function nombreItem(id) {
  if (String(id).indexOf('pulsera:') === 0) return 'Pulsera ' + id.slice(8);
  const p = productoPorId(id); return p ? p.nombre : id;
}

/* ---------- datos del día (por lugar) ---------- */
function dayKey(f, sede) { return 'pa_day_' + slug(sede || S.sede) + '_' + f; }
function diasGuardados(sede) {
  const pref = clave('pa_day_' + slug(sede) + '_'), out = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.indexOf(pref) === 0) out.push(k.slice(pref.length));
    }
  } catch (e) { }
  return out.sort();
}
function previoLocal() {
  const movs = [], regs = [];
  diasGuardados(S.sede).filter(f => f < S.fecha).forEach(f => {
    const d = LS.get(dayKey(f), {}) || {};
    (d.inventario || []).forEach(m => movs.push(Object.assign({}, m, { fecha: f })));
    (d.registros || []).forEach(r => regs.push(Object.assign({}, r, { fecha: f })));
  });
  return Calc.stockAntes(S.fecha, idsInventario(), movs, regs);
}
function loadDay() {
  const d = LS.get(dayKey(S.fecha), {}) || {};
  S.registros = d.registros || []; S.gastos = d.gastos || []; S.inventario = d.inventario || [];
  S.cierres = d.cierres || (d.cierre ? [d.cierre] : []);
  S.stockPrevio = (!DEMO && d.stockPrevio) ? d.stockPrevio : previoLocal();
  S.cform = { efectivo: '', debito: '' };
}
function saveDay() {
  LS.set(dayKey(S.fecha), { registros: S.registros, gastos: S.gastos, inventario: S.inventario, cierres: S.cierres, stockPrevio: DEMO ? null : S.stockPrevio });
}
function stockHoy() { return Calc.stockDia(idsInventario(), S.stockPrevio, S.inventario, S.registros); }
const getQueue = () => LS.get('pa_queue', []);
const setQueue = q => LS.set('pa_queue', q);
function enqueue(kind, data) {
  const q = getQueue();
  q.push({ opId: uid(), kind, fecha: data.fecha, data, usuario: S.user.nombre, ts: nowLocal() });
  setQueue(q);
}
function upsertArr(arr, obj, key) {
  key = key || 'id';
  const out = arr.slice(); const i = out.findIndex(x => x[key] === obj[key]);
  if (i >= 0) out[i] = obj; else out.push(obj);
  return out;
}
function guardarLocal(kind, obj) {
  obj.sede = S.sede;
  if (kind === 'registro') S.registros = upsertArr(S.registros, obj);
  else if (kind === 'gasto') S.gastos = upsertArr(S.gastos, obj);
  else if (kind === 'inventario') S.inventario = upsertArr(S.inventario, obj);
  else if (kind === 'cierre') S.cierres = conCierre(S.cierres, obj);
  saveDay();
  if (!DEMO) { enqueue(kind, obj); sync(); }
}

/* ---------- servidor (Google Apps Script) ---------- */
/** Identificador de este teléfono (para que un bloqueo por PIN equivocado no afecte a los demás teléfonos). */
function idDispositivo() {
  let d = LS.get('pa_disp', null);
  if (!d) { d = uid() + uid(); LS.set('pa_disp', d); }
  return d;
}
async function llamar(url, body, espera) {
  const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), espera);
  try {
    const res = await fetch(url, { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'text/plain;charset=utf-8' }, signal: ctrl.signal });
    if (!res.ok && res.status >= 500) throw Object.assign(new Error('El servidor no respondió'), { red: true });
    return await res.json();
  } catch (e) {
    if (e.name === 'AbortError') throw Object.assign(new Error('El servidor no respondió'), { red: true });
    if (e.red) throw e;
    throw Object.assign(new Error(e.message || 'Sin conexión'), { red: true });
  } finally { clearTimeout(t); }
}
async function api(action, payload, espera) {
  const body = Object.assign({ action, usuario: S.user && S.user.nombre, pin: S.user && S.user.pin, disp: idDispositivo() }, payload || {});
  let j = null;
  if (SERVIDOR_URL) {
    try { j = await llamar(SERVIDOR_URL, body, action === 'sync' ? 12000 : Math.min(espera || 30000, 45000)); }
    catch (e) { j = null; }   // el servidor rápido no respondió: se intenta directo con la planilla
    // Si el servidor no pudo hablar con Google (y no es un error de la app, como un PIN), se intenta directo
    if (j && !j.ok && /Google|APPS_SCRIPT_URL|inesperado/i.test(String(j.error || ''))) j = null;
  }
  if (!j) j = await llamar(API_URL, body, espera || 25000);
  if (!j.ok) throw new Error(j.error || 'Error del servidor');
  return j;
}
function aplicarConfig(c) {
  if (!c) return;
  // Un Apps Script anterior no manda "entradas": la app no debe vender hasta que lo actualicen.
  S.servidorViejo = !Array.isArray(c.entradas);
  if (Array.isArray(c.sedes) && c.sedes.length) { S.sedes = c.sedes; LS.set('pa_sedes', c.sedes); }
  if (S.servidorViejo) return;
  LS.set('pa_config_' + slug(c.sede || S.sede), c);
  if (!c.sede || mismaSede(c.sede, S.sede)) S.config = normalizarConfig(c, S.sede);
}

async function sync() {
  if (DEMO || !S.user || S.syncing) return;
  if (!navigator.onLine) { S.syncState = 'offline'; renderHeader(); return; }
  S.syncing = true; S.syncState = 'sync'; renderHeader();
  const fecha = S.fecha, sede = S.sede;
  try {
    const q = getQueue();
    if (q.length && !S.servidorViejo) {
      const res = await api('sync', { ops: q }, 90000);
      const hechos = new Set(res.applied || []);
      setQueue(getQueue().filter(o => !hechos.has(o.opId)));
      if (res.rechazados && res.rechazados.length) {
        const m = res.rechazados[0].motivo || 'rechazado';
        toast(res.rechazados.length === 1 ? 'Un cambio no se guardó: ' + m : res.rechazados.length + ' cambios no se guardaron: ' + m, 'err');
      }
    }
    // Lo pendiente ya quedó guardado; ahora solo se actualiza lo que se ve
    if (!getQueue().length) { S.syncState = 'leyendo'; renderHeader(); }
    const d = await api('getDay', { fecha, sede });
    if (d.rechazadosServidor && d.rechazadosServidor.length) {
      const m = d.rechazadosServidor[0].motivo || 'rechazado';
      toast(d.rechazadosServidor.length === 1 ? 'Un cambio no se guardó: ' + m : d.rechazadosServidor.length + ' cambios no se guardaron: ' + m, 'err');
    }
    aplicarConfig(d.config);
    if (fecha === S.fecha && mismaSede(sede, S.sede)) {
      let regs = d.registros || [], gas = d.gastos || [], inv = d.inventario || [], cierres = d.cierres || (d.cierre ? [d.cierre] : []);
      S.apiServ = +d.apiVersion || 0; LS.set('pa_api', S.apiServ);
      S.hayControl = !!d.hayControl; LS.set('pa_ctrl_' + slug(sede), S.hayControl);
      getQueue().filter(o => o.fecha === fecha && mismaSede(o.data.sede, sede)).forEach(o => {
        if (o.kind === 'registro' && o.data.marcaIngreso) { const x = regs.find(r => r.id === o.data.id); if (x) { const m = Object.assign({}, o.data); delete m.marcaIngreso; regs = upsertArr(regs, Object.assign({}, x, m)); } }
        else if (o.kind === 'registro') regs = upsertArr(regs, o.data);
        else if (o.kind === 'gasto') gas = upsertArr(gas, o.data);
        else if (o.kind === 'inventario') inv = upsertArr(inv, o.data);
        else if (o.kind === 'cierre') cierres = conCierre(cierres, Object.assign({}, cierres.find(c => personaDe(c) === personaDe(o.data)) || {}, o.data));
      });
      avisarDescuentos(S.registros, regs);
      S.registros = regs; S.gastos = gas; S.inventario = inv; S.cierres = cierres;
      if (d.descuentosPendientes) { const antes = (S.descPend || []).map(x => x.id); S.descPend = d.descuentosPendientes; if (S.descPend.some(x => antes.indexOf(x.id) < 0)) avisoDescuentoNuevo(); }
      if (d.stockPrevio) S.stockPrevio = d.stockPrevio;
      saveDay();
    }
    S.syncState = getQueue().length ? 'pending' : 'ok'; S.syncError = '';
  } catch (e) {
    S.syncState = navigator.onLine ? 'error' : 'offline'; S.syncError = e.message;
    if (/PIN incorrecto|Demasiados intentos/i.test(e.message)) {
      // No se reintenta con un PIN que ya no sirve (bloquearía al usuario). Lo pendiente queda guardado en el teléfono.
      S.syncing = false;
      S.loginMsg = /Demasiados/i.test(e.message) ? e.message : 'Tu PIN cambió o ya no tienes acceso. Vuelve a entrar.' + (getQueue().length ? ' Lo que registraste sigue guardado en este teléfono.' : '');
      S.user = null; LS.del('pa_user'); cerrarAlerta(); render();
      return;
    }
  }
  S.syncing = false;
  renderHeader(); renderTab();
  revisarAlertas();
}

/* ---------- turnos: cada entrada con tiempo de una venta ---------- */
function turnosDe(regs) {
  // Las líneas de una venta con el mismo color y tiempo (ej. ½ hora + free pass) son un solo turno.
  const out = [];
  (regs || []).forEach(v => {
    if (v.estado === 'anulado') return;
    const grupos = {};
    Calc.lineasDe(v).forEach(l => {
      if (!(+l.minutos > 0)) return;
      const k = String(l.color) + '|' + l.minutos;
      if (!grupos[k]) {
        grupos[k] = { id: v.id + '#' + slug(l.color) + '-' + l.minutos, v, l: { nombre: l.nombre }, cant: 0, color: l.color, rot: !!l.rot, minutos: +l.minutos,
          entrada: entradaEf(v), salida: sumarMin(entradaEf(v), +l.minutos), nombre: v.nombre, nombres: [] };
        out.push(grupos[k]);
      }
      const g = grupos[k];
      g.cant += +l.cant;
      g.nombres.push(l.nombre);
      g.l.nombre = g.nombres.join(' + ');
    });
  });
  return out;
}
function registrosDeHoy() {
  return S.fecha === hoy() ? S.registros : ((LS.get(dayKey(hoy()), {}) || {}).registros || []);
}
const segEnt = t => minutosDe(t.entrada) * 60;
const segSal = t => segEnt(t) + t.minutos * 60;
function turnosActivos(excluirVenta) {
  if (S.fecha !== hoy()) return [];
  const now = segAhora();
  return turnosDe(S.registros).filter(t => t.v.id !== excluirVenta && now >= segEnt(t) - 300 && now < segSal(t));
}
function estadoTurno(t) {
  if (t.v.fecha && t.v.fecha !== hoy()) return { cls: 'fin', txt: '', corto: '', pct: null };
  if (esperaIngreso(t.v)) { const q = Math.max(0, Math.floor((segAhora() - minutosDe(t.v.entrada) * 60) / 60)); return { cls: 'prox espera', txt: 'Esperando que entren' + (q > 0 ? ' · vendida hace ' + q + ' min' : ''), corto: String(t.minutos), pct: 0 }; }
  const now = segAhora(), ent = segEnt(t), sal = segSal(t);
  if (now < ent) return { cls: 'prox', txt: 'Entran a las ' + t.entrada, corto: t.entrada, pct: 0 };
  if (now < sal) {
    const q = Math.ceil((sal - now) / 60);
    const pct = Math.round((now - ent) / (sal - ent) * 1000) / 10;
    return { cls: q <= 5 ? 'pronto' : 'activo', txt: (q <= 5 ? '¡Salen a las ' : 'Salen a las ') + t.salida, corto: String(q), pct };
  }
  return { cls: 'fin', txt: 'Salieron a las ' + t.salida, corto: '', pct: null };
}

/* Color de ½ hora (y de Free pass / Cortesía): los que entran en el mismo turno comparten color;
   cada turno nuevo toma el siguiente color de la lista, saltándose los que siguen en el agua. */
function rotativosQueCruzan(entrada, regs, excluirVenta) {
  const ent = minutosDe(entrada);
  return turnosDe(regs).filter(t => t.rot && t.color && t.v.id !== excluirVenta)
    .filter(t => { const e = minutosDe(t.entrada); return e < ent + 30 && ent < e + t.minutos; });
}
function colorMedia(entrada, regs, excluirVenta) {
  const lista = S.config.colores_media;
  const cruzan = rotativosQueCruzan(entrada, regs, excluirVenta);
  const mismo = cruzan.find(t => t.entrada === entrada);
  if (mismo) return mismo.color;
  const usados = new Set(cruzan.map(t => t.color));
  const ent = minutosDe(entrada);
  const antes = turnosDe(regs).filter(t => t.rot && t.color && t.v.id !== excluirVenta && minutosDe(t.entrada) < ent)
    .sort((a, b) => minutosDe(b.entrada) - minutosDe(a.entrada))[0];
  const desde = antes ? lista.indexOf(antes.color) + 1 : 0;
  for (let i = 0; i < lista.length; i++) {
    const c = lista[(desde + i) % lista.length];
    if (!usados.has(c)) return c;
  }
  return lista[desde % lista.length];
}
function asignarColores(regs) {
  regs.slice().sort((a, b) => minutosDe(a.entrada) - minutosDe(b.entrada)).forEach(v => {
    const ls = Calc.lineasDe(v);
    if (!ls.some(l => l.rot && !l.color)) return;
    const c = colorMedia(v.entrada, regs.filter(x => x !== v), v.id);
    ls.forEach(l => { if (l.rot && !l.color) l.color = c; });
    v.lineas = ls;
    v.pulsera = Array.from(new Set(ls.map(l => l.color).filter(Boolean))).join(', ');
  });
  return regs;
}

/* ---------- alertas de término ---------- */
let AC = null;
function audioCtx() {
  try {
    if (!AC) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return null; AC = new C(); }
    if (AC.state === 'suspended') AC.resume();
  } catch (e) { return null; }
  return AC;
}
function sonar() {
  const ac = audioCtx();
  if (ac) {
    const t = ac.currentTime + 0.05;
    [0, 0.22, 0.44, 0.95, 1.17, 1.39].forEach((d, i) => {
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = 'square'; o.frequency.value = i % 3 === 2 ? 1320 : 880;
      g.gain.setValueAtTime(0.0001, t + d);
      g.gain.exponentialRampToValueAtTime(0.3, t + d + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.17);
      o.connect(g); g.connect(ac.destination);
      o.start(t + d); o.stop(t + d + 0.2);
    });
  }
  if (navigator.vibrate) { try { navigator.vibrate([400, 150, 400, 150, 700]); } catch (e) { } }
}
/* ---------- Descuentos: un trabajador lo pide, un administrador lo aprueba ---------- */
function descuentosOk() { return DEMO || (+S.apiServ || 0) >= 11; }
function notifSimple(titulo, cuerpo) {
  try {
    if (!('Notification' in window) || Notification.permission !== 'granted' || !navigator.serviceWorker) return;
    navigator.serviceWorker.ready.then(reg => reg.showNotification(titulo, { body: cuerpo, tag: 'desc-' + titulo, renotify: true })).catch(() => { });
  } catch (e) { }
}
// Al trabajador: su descuento fue aprobado o rechazado
function avisarDescuentos(antes, ahora) {
  if (!S.user) return;
  const prev = {}; (antes || []).forEach(r => { if (r.descuentoEstado === 'pendiente') prev[r.id] = r; });
  (ahora || []).forEach(r => {
    if (!prev[r.id] || r.creadoPor !== S.user.nombre) return;
    if (r.descuentoEstado === 'aprobado') { const m = 'Descuento aprobado en ' + r.nombre + ': cobra ' + fmt(r.total); toast(m, 'ok'); notifSimple('Descuento aprobado', m); sonar && sonar(); }
    else if (r.descuentoEstado === 'rechazado') { const m = 'Descuento rechazado en ' + r.nombre + ': cobra ' + fmt(r.total); toast(m, 'err'); notifSimple('Descuento rechazado', m); sonar && sonar(); }
  });
  S.sinc_rapido = (ahora || []).some(r => r.descuentoEstado === 'pendiente' && r.creadoPor === S.user.nombre);
}
// Al administrador: llegó un pedido nuevo
function avisoDescuentoNuevo() {
  if (!esAdmin()) return;
  const n = (S.descPend || []).length;
  toast(n === 1 ? 'Te pidieron un descuento' : 'Tienes ' + n + ' descuentos por aprobar', 'ok');
  notifSimple('Descuento por aprobar', n === 1 ? (S.descPend[0].creadoPor + ' pide ' + fmt(S.descPend[0].descuento) + ' en ' + S.descPend[0].nombre) : n + ' pedidos esperando');
  try { if (navigator.vibrate) navigator.vibrate([120, 80, 120]); } catch (e) { }
}
function pendientesDesc() {
  if (!esAdmin()) return [];
  if (DEMO) return S.registros.filter(r => r.descuentoEstado === 'pendiente' && r.estado !== 'anulado');
  return S.descPend || [];
}
function bannerDescuentos() {
  const p = pendientesDesc(); if (!p.length) return '';
  return `<button type="button" class="banner-desc" data-act="ver-desc" data-key="b-desc"><span class="cerrado-ic">%</span><span><b>${p.length === 1 ? '1 descuento por aprobar' : p.length + ' descuentos por aprobar'}</b><small>${esc(p[0].creadoPor)} pide ${fmt(p[0].descuento)} en ${esc(p[0].nombre)}${p[0].sede && p[0].sede !== S.sede ? ' (' + esc(p[0].sede) + ')' : ''}. Toca para revisar.</small></span></button>`;
}
async function revisarDescuento() {
  const r = pendientesDesc()[0]; if (!r || S.confirmando) return;
  const bruto = Calc.brutoVenta(r);
  const v = await hojaConfirmar({
    titulo: 'Descuento pedido por ' + esc(r.creadoPor),
    cuerpo: `<p class="cf-nota"><b>${esc(r.nombre)}</b>${r.sede ? ' · ' + esc(r.sede) : ''} · ${esc(horaDe(r.creadoEn))}</p>` +
      detalleVenta(Object.assign({}, r, { total: bruto })) +
      `<p class="cf-nota">Pide <b>${fmt(r.descuento)}</b> de descuento: quedaría en <b>${fmt(bruto - r.descuento)}</b>.${r.descuentoMotivo ? '<br>Motivo: ' + esc(r.descuentoMotivo) : ''}</p>`,
    si: 'Aprobar', no: 'Rechazar'
  });
  if (v == null) return;   // cerró sin decidir
  const rec = Object.assign({}, r, { descuentoEstado: v ? 'aprobado' : 'rechazado', descuentoPor: S.user.nombre });
  rec.total = Calc.totalVenta(rec);
  if (DEMO) S.registros = upsertArr(S.registros, rec);
  else {
    S.descPend = (S.descPend || []).filter(x => x.id !== r.id);
    if (rec.sede === S.sede && rec.fecha === S.fecha) S.registros = upsertArr(S.registros, rec);
    enqueue('registro', Object.assign({}, rec)); saveDay(); sync();
  }
  toast(v ? 'Descuento aprobado: ' + r.creadoPor + ' cobra ' + fmt(rec.total) : 'Descuento rechazado', v ? 'ok' : 'err');
  renderTab();
  if (pendientesDesc().length) setTimeout(revisarDescuento, 400);
}
function pedirPermisoNotif() {
  try { if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission(); } catch (e) { }
}
function notificar(t) {
  try {
    if (!('Notification' in window) || Notification.permission !== 'granted' || !navigator.serviceWorker) return;
    navigator.serviceWorker.ready.then(reg => reg.showNotification('⏰ Llama a los de pulsera ' + String(t.color), {
      body: t.nombre + ' · ' + plural(t.cant, 'pulsera', 'pulseras') + ' de ' + t.l.nombre + ' · salida ' + t.salida,
      tag: 'fin-' + t.id, renotify: true, requireInteraction: true,
      icon: 'icon-192.png', badge: 'icon-192.png', vibrate: [400, 150, 400, 150, 700]
    })).catch(() => { });
  } catch (e) { }
}
function revisarAlertas() {
  if (!S.user || !S.sede) return;
  const k = 'pa_avisos_' + slug(S.sede) + '_' + hoy(), vistos = LS.get(k, {}), now = segAhora();
  let cambio = false; const nuevos = [];
  turnosDe(registrosDeHoy()).forEach(t => {
    if (esperaIngreso(t.v)) return;
    const id = t.id + '@' + t.salida, sal = segSal(t);
    if (vistos[id] || now < sal) return;
    vistos[id] = 1; cambio = true;
    if (now - sal <= 600) nuevos.push(t);   // terminó hace menos de 10 min: avisar
  });
  if (cambio) LS.set(k, vistos);
  if (!nuevos.length) return;
  nuevos.forEach(t => { S.alertas = S.alertas.filter(a => a.id !== t.id).concat([t]); });
  renderAlerta();
  sonar();
  S.sonidoHasta = Date.now() + 3 * 60 * 1000;
  if (!S.sonidoTimer) S.sonidoTimer = setInterval(() => {
    if (!S.alertas.length || Date.now() > S.sonidoHasta) { clearInterval(S.sonidoTimer); S.sonidoTimer = null; return; }
    sonar();
  }, 9000);
  if (document.hidden) nuevos.forEach(notificar);
  renderTab();
}
function cerrarAlerta() {
  S.alertas = [];
  if (S.sonidoTimer) { clearInterval(S.sonidoTimer); S.sonidoTimer = null; }
  if (navigator.vibrate) { try { navigator.vibrate(0); } catch (e) { } }
  renderAlerta();
}
function renderAlerta() {
  const el = $('#alerta'); if (!el) return;
  if (!S.alertas.length) {
    el.classList.remove('show');
    clearTimeout(renderAlerta._t);
    renderAlerta._t = setTimeout(() => { if (!S.alertas.length) el.hidden = true; }, 320);
    return;
  }
  const html = `<div class="al-hoja" role="alertdialog" aria-labelledby="al-t">
      <div class="al-icono"><svg viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M5 3 2 6M19 3l3 3"/></svg></div>
      <h2 id="al-t">${S.alertas.length > 1 ? 'Se acabó el tiempo de ' + S.alertas.length + ' grupos' : 'Se acabó el tiempo'}</h2>
      ${S.alertas.map(t => `<div class="al-grupo" data-key="al-${t.id}"><i style="background:${colorHex(t.color)}"></i><div><b>Llama a los de pulsera ${esc(String(t.color))}</b><span>${esc(t.nombre)}: ${plural(t.cant, 'pulsera', 'pulseras')} de ${esc(t.l.nombre)}. Salían a las ${esc(t.salida)}.</span></div></div>`).join('')}
      <button class="btn coral big" data-act="alerta-ok">Listo, ya salieron</button>
    </div>`;
  if (el.hidden || !el.firstElementChild) { el.innerHTML = html; el.hidden = false; void el.offsetWidth; el.classList.add('show'); }
  else morph(el, html);
}

/* Pantalla encendida mientras haya grupos en el agua, para que la alerta suene a tiempo */
async function pantallaEncendida() {
  if (!('wakeLock' in navigator) || S.wlPidiendo) return;
  const now = segAhora();
  const hace = !!S.user && !document.hidden &&
    turnosDe(registrosDeHoy()).some(t => now >= segEnt(t) - 600 && now < segSal(t) + 60);
  try {
    if (hace && !S.wl) {
      S.wlPidiendo = true;
      S.wl = await navigator.wakeLock.request('screen');
      S.wl.addEventListener('release', () => { S.wl = null; });
    } else if (!hace && S.wl) { await S.wl.release(); S.wl = null; }
  } catch (e) { /* el navegador no lo permitió */ }
  S.wlPidiendo = false;
}

/* ---------- venta (carrito) ---------- */
function nuevaVenta() {
  return {
    nombre: '', ents: {}, prods: {}, medio: S.config.medios_pago[0], entrada: entradaPropuesta(), entradaAuto: true,
    obs: '', colorRot: '', colorManual: false, devolucion: '', orig: null, abrir: '', colores: {}, desc: '', descMot: ''
  };
}
// Pago con efectivo y débito a la vez: necesita que el servidor guarde la columna pagoEfectivo (apiVersion 9)
function mixtoOk() { const m = S.config.medios_pago; return m.indexOf('Efectivo') >= 0 && m.indexOf('Débito') >= 0 && (DEMO || (+S.apiServ || 0) >= 9); }
function ventaDesde(v) {
  const ents = {}, prods = {};
  Calc.lineasDe(v).forEach(l => { ents[l.id] = (ents[l.id] || 0) + (+l.cant); });
  Calc.productosDe(v).forEach(p => { prods[p.id] = (prods[p.id] || 0) + (+p.cant); });
  const rot = Calc.lineasDe(v).find(l => l.rot && l.color);
  const medio = S.config.medios_pago.indexOf(v.medio) >= 0 || (v.medio === 'Mixto' && mixtoOk()) ? v.medio : S.config.medios_pago[0];
  return {
    desc: +v.descuento ? String(v.descuento) : '', descMot: v.descuentoMotivo || '', nombre: v.nombre || '', ents, prods, medio, pagoEf: v.medio === 'Mixto' ? String(+v.pagoEfectivo || '') : '', entrada: v.entrada, entradaAuto: false, obs: v.obs || '',
    colorRot: rot ? rot.color : '', colorManual: !!rot, devolucion: +v.devolucion ? String(v.devolucion) : '',
    orig: { lineas: Calc.lineasDe(v), productos: Calc.productosDe(v), medio: v.medio }, abrir: '', colores: {}
  };
}
function entradaAutoActiva() { return S.venta.entradaAuto && !S.editId && S.fecha === hoy(); }
function horaVenta() { return entradaAutoActiva() ? entradaPropuesta() : S.venta.entrada; }
function colorRotActual() {
  const f = S.venta;
  return f.colorManual && f.colorRot ? f.colorRot : colorMedia(horaVenta(), S.registros, S.editId);
}
/** Entradas del carrito como líneas de venta (con precio, tiempo y color). */
function lineasDelCarrito() {
  const f = S.venta, out = [];
  const color = colorRotActual();
  const ids = Object.keys(f.ents).filter(id => +f.ents[id] > 0);
  ids.forEach(id => {
    const e = entradaPorId(id);
    const o = f.orig && f.orig.lineas.find(l => l.id === id);
    const base = o || (e ? { id, nombre: e.nombre, precio: e.precio, minutos: e.minutos, color: e.color, rot: e.rot, gratis: e.gratis } : null);
    if (!base) return;
    out.push({ id, nombre: base.nombre, cant: +f.ents[id], precio: +base.precio || 0, minutos: +base.minutos || 0,
      color: base.rot ? color : (f.colores && f.colores[id]) || base.color, rot: !!base.rot, gratis: !!base.gratis });
  });
  // en el orden de la planilla
  const orden = id => { const i = S.config.entradas.findIndex(e => e.id === id); return i < 0 ? 99 : i; };
  return out.sort((a, b) => orden(a.id) - orden(b.id));
}
function productosDelCarrito() {
  const f = S.venta;
  return Object.keys(f.prods).filter(id => +f.prods[id] > 0).map(id => {
    const o = f.orig && f.orig.productos.find(p => p.id === id);
    const p = o || productoPorId(id) || { id, nombre: id, precio: 0 };
    return { id, nombre: p.nombre, cant: +f.prods[id], precio: +p.precio || 0 };
  });
}
function totalCarrito() { return Calc.totalVenta({ lineas: lineasDelCarrito(), productos: productosDelCarrito() }); }

/* Cajas: cada persona tiene su propia caja y la cierra ella (persona = su nombre), aunque estén en el mismo lugar.
   Un cierre sin persona es el de todo el lugar (así eran los días antes de este cambio). */
const personaDe = c => String((c && c.persona) || '').trim();
const cerradaC = c => !!c && c.estado !== 'reabierta' && !!c.cerradoEn;
function conCierre(lista, obj) { const p = personaDe(obj); obj.persona = p; return (lista || []).filter(c => personaDe(c) !== p).concat([obj]); }
function cierreLugar() { return S.cierres.find(c => !personaDe(c)) || null; }
function cajaDe(p) { return S.cierres.find(c => personaDe(c) === p) || null; }
// Cajas por persona: en la práctica siempre; en la real cuando el Apps Script ya está actualizado
function porPersona() { return (DEMO || (+S.apiServ || 0) >= 8) && !cerradaC(cierreLugar()); }
function resumenDe(p) { return Calc.resumen(S.registros.filter(r => String(r.creadoPor || '').trim() === p), S.gastos.filter(g => String(g.creadoPor || '').trim() === p), S.config); }
function miCierre() { return porPersona() ? cajaDe(S.user.nombre) : cierreLugar(); }
function diaCerrado() { return cerradaC(cierreLugar()) || (porPersona() && cerradaC(cajaDe(S.user.nombre))); }
function personasDelDia() {
  const ps = [];
  S.registros.concat(S.gastos).forEach(x => { const p = String(x.creadoPor || '').trim(); if (p && ps.indexOf(p) < 0) ps.push(p); });
  S.cierres.forEach(c => { const p = personaDe(c); if (p && ps.indexOf(p) < 0) ps.push(p); });
  return ps;
}
function bloqueado(dueno, soloLugar) {
  if (S.servidorViejo) { toast('Falta actualizar el Apps Script de la planilla. Avisa al administrador.', 'err'); return true; }
  if (cerradaC(cierreLugar())) { toast('La caja de este día está cerrada. No se pueden hacer cambios.', 'err'); return true; }
  if (soloLugar || !porPersona()) return false;
  const p = String(dueno || S.user.nombre).trim();
  if (!cerradaC(cajaDe(p))) return false;
  toast(p === S.user.nombre ? 'Tu caja de este día está cerrada. No se pueden hacer cambios.' : 'La caja de ' + p + ' está cerrada. Un administrador puede reabrirla en la pestaña Caja.', 'err');
  return true;
}

/* Hoja de confirmación (reemplaza los avisos del navegador en lo importante). Devuelve true si confirman. */
function hojaConfirmar(o) {
  return new Promise(res => {
    const el = $('#confirma');
    if (!el) return res(confirm(o.titulo));
    el.innerHTML = `<div class="al-hoja cf-hoja" role="dialog" aria-modal="true" aria-labelledby="cf-t">
      <h2 id="cf-t">${o.titulo}</h2>${o.cuerpo || ''}
      <div class="cf-btns">${o.no === false ? '' : `<button type="button" class="btn" data-cf="no">${o.no || 'Volver'}</button>`}<button type="button" class="btn ${o.peligro ? 'peligro' : 'coral'}" data-cf="si">${o.si}</button></div>
    </div>`;
    el.hidden = false; S.confirmando = true;
    requestAnimationFrame(() => el.classList.add('show'));
    const tecla = e => { if (e.key === 'Escape') fin(null); };
    const fin = v => {
      document.removeEventListener('keydown', tecla); el.onclick = null; S.confirmando = false;
      el.classList.remove('show'); setTimeout(() => { if (!el.classList.contains('show')) { el.hidden = true; el.innerHTML = ''; } }, REDUCE ? 0 : 300);
      res(v);
    };
    document.addEventListener('keydown', tecla);
    el.onclick = e => { const b = e.target.closest('[data-cf]'); if (b) fin(b.dataset.cf === 'si'); else if (e.target === el) fin(null); };
    setTimeout(() => { const b = el.querySelector('[data-cf=si]'); if (b) b.focus(); }, 60);
  });
}
function cfFila(izq, der, color) {
  return `<li>${color ? `<i style="background:${colorHex(color)}"></i>` : ''}<span>${izq}</span>${der != null ? `<b>${der}</b>` : ''}</li>`;
}
function detalleVenta(rec, extra) {
  const ls = Calc.lineasDe(rec).map(l => cfFila(l.cant + ' × ' + esc(l.nombre) + (l.color ? ` <small>pulsera ${esc(l.color)}</small>` : ''), l.gratis ? 'Gratis' : fmt(l.cant * l.precio), l.color));
  const ps = Calc.productosDe(rec).map(p => cfFila(p.cant + ' × ' + esc(p.nombre), fmt(p.cant * p.precio)));
  return `<div class="cf-total"><b>${fmt(rec.total)}</b><small>${esc(Calc.textoPago(rec, fmt))}${rec.devolucion ? ' · devolución ' + fmt(rec.devolucion) : ''}</small></div>
    <ul class="cf-lista">${ls.concat(ps).join('')}${+rec.descuento ? cfFila('Descuento' + (rec.descuentoEstado === 'aprobado' ? '' : ' <small>(' + esc(textoEstadoDesc(rec)) + ')</small>') + (rec.descuentoMotivo ? ` <small>${esc(rec.descuentoMotivo)}</small>` : ''), '−' + fmt(rec.descuento)) : ''}</ul>${extra || ''}`;
}
const textoEstadoDesc = r => ({ pendiente: 'pendiente de aprobación', aprobado: 'aprobado' + (r.descuentoPor ? ' por ' + r.descuentoPor : ''), rechazado: 'rechazado' + (r.descuentoPor ? ' por ' + r.descuentoPor : '') })[r.descuentoEstado] || '';

async function guardarVenta() {
  const previo = S.editId ? S.registros.find(x => x.id === S.editId) : null;
  const dueno = previo ? previo.creadoPor : '';
  if (S.confirmando || bloqueado(dueno)) return;
  const f = S.venta;
  const lineas = lineasDelCarrito();
  if (lineas.some(l => !l.rot && !l.color && +l.minutos > 0) && !(f.nombre || '').trim() && !(previo && previo.nombre && !/^Venta \d+$/.test(previo.nombre))) { S.venta.abrir = 'nota'; renderTab(); const i = $('#f-nombre'); if (i) i.focus(); return toast('Escribe el nombre del grupo: aquí no hay pulsera para reconocerlos', 'err'); }
  const productos = productosDelCarrito();
  if (!lineas.length && !productos.length) return toast('Agrega al menos una entrada, juego o producto', 'err');
  if (!f.medio) return toast('Elige el medio de pago', 'err');
  soltarFoco(); pedirPermisoNotif(); audioCtx();
  const prev = S.editId ? S.registros.find(r => r.id === S.editId) : null;
  const conTiempo = lineas.some(l => l.minutos > 0);
  const entrada = prev ? (conTiempo ? f.entrada : prev.entrada) : (conTiempo ? horaVenta() : (S.fecha === hoy() ? ahoraHM() : f.entrada));
  const numero = prev ? null : S.registros.length + 1;
  const dev = Math.max(0, enteroDe(f.devolucion) || 0);
  const salidas = lineas.filter(l => l.minutos > 0).map(l => sumarMin(entrada, l.minutos)).sort();
  const calc = productos.find(p => p.id === 'calcetas');
  const rec = Object.assign({}, prev || {}, {
    id: prev ? prev.id : uid(),
    fecha: S.fecha, sede: S.sede,
    nombre: (f.nombre || '').trim() || (prev ? prev.nombre : 'Venta ' + numero),
    entrada, salida: salidas.length ? salidas[salidas.length - 1] : '',
    lineas, productos,
    personas: lineas.reduce((s, l) => s + l.cant, 0),
    pulsera: Array.from(new Set(lineas.map(l => l.color).filter(Boolean))).join(', '),
    minutos: 0, precioPersona: 0,
    calcetas: calc ? calc.cant : 0, precioCalceta: calc ? calc.precio : 0,
    medio: f.medio, cuenta: '',
    obs: (f.obs || '').trim(),
    devolucion: dev, devolucionDesde: dev ? 'Efectivo' : '',
    estado: prev ? prev.estado : 'ok'
  });
  const dsc = descuentosOk() ? Math.max(0, enteroDe(f.desc) || 0) : (prev ? +prev.descuento || 0 : 0);
  if (dsc) {
    if (dsc >= Calc.brutoVenta(rec)) return toast('El descuento no puede ser igual o mayor que el total', 'err');
    if (!esAdmin() && !(f.descMot || '').trim()) { S.venta.abrir = 'desc'; renderTab(); return toast('Escribe el motivo del descuento para quien lo aprueba', 'err'); }
    const mismo = prev && +prev.descuento === dsc;
    rec.descuento = dsc; rec.descuentoMotivo = (f.descMot || '').trim();
    if (esAdmin()) { rec.descuentoEstado = 'aprobado'; rec.descuentoPor = mismo && prev.descuentoPor ? prev.descuentoPor : S.user.nombre; }
    else if (mismo && (prev.descuentoEstado === 'aprobado' || prev.descuentoEstado === 'rechazado')) { rec.descuentoEstado = prev.descuentoEstado; rec.descuentoPor = prev.descuentoPor; }
    else { rec.descuentoEstado = 'pendiente'; rec.descuentoPor = ''; }
  } else { rec.descuento = ''; rec.descuentoMotivo = ''; rec.descuentoEstado = ''; rec.descuentoPor = ''; }
  rec.total = Calc.totalVenta(rec);
  if (f.medio === 'Mixto') {
    const ef = enteroDe(f.pagoEf) || 0;
    if (ef <= 0) return toast('Escribe cuánto pagan en efectivo', 'err');
    if (ef >= rec.total) return toast('El efectivo debe ser menor que el total (' + fmt(rec.total) + '). Si pagan todo en efectivo, elige Efectivo', 'err');
    rec.pagoEfectivo = ef;
  } else rec.pagoEfectivo = '';
  if (!prev) rec.ingreso = conTiempo && S.fecha === hoy() && modoControl() ? 'pendiente' : '';
  else if (!conTiempo && rec.ingreso === 'pendiente') rec.ingreso = '';
  if (prev) { rec.editadoPor = S.user.nombre; rec.editadoEn = nowLocal(); }
  else { rec.creadoPor = S.user.nombre; rec.creadoEn = nowLocal(); }
  const pul = resumenPulseras(lineas);
  const ok = await hojaConfirmar({
    titulo: prev ? '¿Guardar los cambios de ' + esc(rec.nombre) + '?' : '¿Anotar esta venta?',
    cuerpo: detalleVenta(rec, (pul ? `<p class="cf-nota">Entregar: <b>${esc(pul)}</b></p>` : '') +
      (rec.descuentoEstado === 'pendiente' ? `<p class="cf-nota aviso-desc">Pides un descuento de <b>${fmt(rec.descuento)}</b>: queda <b>pendiente</b> hasta que un administrador lo apruebe. Espera el aviso antes de cobrar: si lo aprueban cobras <b>${fmt(Calc.brutoVenta(rec) - rec.descuento)}</b>; si no, <b>${fmt(Calc.brutoVenta(rec))}</b>.</p>` : '')),
    si: rec.descuentoEstado === 'pendiente' && !(prev && prev.descuentoEstado === 'pendiente') ? 'Sí, pedir descuento' : prev ? 'Sí, guardar' : 'Sí, anotar', no: 'Revisar'
  });
  if (!ok || bloqueado(dueno)) return;
  guardarLocal('registro', rec);
  const entrega = lineas.length ? ' · entrega ' + resumenPulseras(lineas) : '';
  toast(rec.descuentoEstado === 'pendiente' && !(prev && prev.descuentoEstado === 'pendiente') ? 'Descuento pedido: espera el aviso de aprobación antes de cobrar' : prev ? 'Cambios guardados' : rec.nombre + entrega + ' · ' + fmt(rec.total), 'ok');
  if (rec.descuentoEstado === 'pendiente') S.sinc_rapido = true;
  avisarStockBajo(rec);
  if (prev) irA('grupos', () => { S.editId = null; S.venta = nuevaVenta(); });
  else { S.venta = nuevaVenta(); renderTab(); window.scrollTo({ top: 0, behavior: REDUCE ? 'auto' : 'smooth' }); }
  pantallaEncendida();
}
function resumenPulseras(lineas) {
  const m = {};
  lineas.forEach(l => { if (l.color) m[l.color] = (m[l.color] || 0) + l.cant; });
  return Object.keys(m).map(c => m[c] + ' ' + c).join(', ');
}
function avisarStockBajo(v) {
  const st = stockHoy();
  const bajos = Calc.consumosDe(v).map(c => ({ c, s: st[c.id] })).filter(x => {
    if (!x.s || x.s.queda == null) return false;
    const p = productoPorId(x.c.id);
    return x.s.queda <= (p ? p.aviso_bajo : 10);
  });
  if (bajos.length) setTimeout(() => toast('Quedan pocas: ' + bajos.map(x => nombreItem(x.c.id) + ' ' + x.s.queda).join(', '), 'warn'), 3300);
}

/* "Entraron ahora": el tiempo del grupo parte cuando entra al agua, no cuando se vendió */
// Si el lugar tiene un usuario de control, el tiempo de las ventas nuevas espera a que el control marque "Entraron ahora".
function modoControl() {
  if (DEMO) return USUARIOS_PRUEBA.some(u => u.rol === 'control' && mismaSede(u.sede, S.sede));
  if ((+S.apiServ || 0) < 10) return false;
  return S.hayControl != null ? S.hayControl : !!LS.get('pa_ctrl_' + slug(S.sede), false);
}
// En lugares con control, una venta nueva con tiempo espera (sin reloj ni aviso) hasta que el control marque
// "Entraron ahora", a la hora que sea. El tiempo parte desde esa marca, no desde la venta.
const sinMarca = v => !!v && (!v.ingreso || v.ingreso === 'pendiente');
// Ventas pendientes de antes del cambio (1 de enero, 17:50): siguen la regla anterior, el tiempo partió solo a los 15 min.
const reglaVieja = v => v.ingreso === 'pendiente' && (String(v.fecha) < '2027-01-01' || (String(v.fecha) === '2027-01-01' && minutosDe(v.entrada) < 17 * 60 + 50));
function esperaIngreso(v) {
  if (!v || v.ingreso !== 'pendiente' || reglaVieja(v) || v.estado === 'anulado' || (v.fecha && v.fecha !== hoy()) || !v.entrada) return false;
  return Calc.lineasDe(v).some(l => +l.minutos > 0);
}
const entradaEf = v => reglaVieja(v) ? sumarMin(v.entrada, 15) : v.entrada;
function marcaIngresoOk() { return esControl() || esAdmin(); }
/* Qué cambió cada persona en las ventas del día (lo saca del Historial de la planilla) */
async function verEdiciones(persona) {
  if (S.confirmando) return;
  let eds;
  if (DEMO) {
    eds = S.registros.filter(r => r.editadoPor === persona).map(r => ({ cuando: r.editadoEn, accion: r.estado === 'anulado' ? 'anular' : 'editar', venta: r.nombre, ahora: '', antes: '', cambios: ['En la práctica no se guarda el detalle; con la planilla aquí sale qué cambió.'] }));
  } else {
    toast('Buscando las ediciones…');
    try { eds = (await api('ediciones', { fecha: S.fecha, sede: S.sede, persona })).ediciones || []; }
    catch (e) { return toast(/desconocida/i.test(e.message) ? 'Falta actualizar el Apps Script para ver las ediciones' : 'No se pudo cargar: ' + e.message, 'err'); }
  }
  const acc = { editar: 'Editó', anular: 'Anuló', restaurar: 'Restauró' };
  const cuerpo = eds.length ? `<div class="ed-lista">${eds.slice().reverse().map(e => `<div class="ed">
      <b>${esc(acc[e.accion] || e.accion)} ${esc(e.venta)}</b> <small>a las ${esc(horaDe(e.cuando))}</small>
      ${e.antes ? `<p><span>Antes</span>${esc(e.antes)}</p><p><span>Quedó</span>${esc(e.ahora)}</p>` : ''}
      ${e.cambios.length ? `<ul>${e.cambios.map(c => `<li>${esc(c)}</li>`).join('')}</ul>` : ''}
      ${!e.antes && !e.cambios.length && e.ahora ? `<p><span>Quedó</span>${esc(e.ahora)}</p>` : ''}
    </div>`).join('')}</div>` : '<p class="cf-nota">No se encontró el detalle de las ediciones de este día.</p>';
  await hojaConfirmar({ titulo: 'Ediciones de ' + esc(persona), cuerpo, si: 'Listo', no: false });
}
async function marcarIngreso(id) { return marcarIngresos([id]); }
/* Marca la entrada de todas las ventas que esperan con pulsera de ese color */
function esperandoPorColor() {
  const out = {};
  S.registros.filter(esperaIngreso).forEach(r => Calc.lineasDe(r).filter(l => l.color && +l.minutos > 0).forEach(l => {
    const o = out[l.color] || (out[l.color] = { ids: [], cant: 0 });
    if (o.ids.indexOf(r.id) < 0) o.ids.push(r.id);
    o.cant += +l.cant || 0;
  }));
  return out;
}
async function marcarIngresos(ids, color) {
  if (S.confirmando || !marcaIngresoOk() || S.fecha !== hoy()) return;
  const regs = ids.map(id => S.registros.find(x => x.id === id)).filter(esperaIngreso);
  if (!regs.length) return;
  const ent = ahoraHM();
  const salDe = r => Calc.lineasDe(r).filter(l => +l.minutos > 0).map(l => sumarMin(ent, +l.minutos)).sort().pop();
  const pulseras = regs.reduce((s, r) => s + Calc.lineasDe(r).filter(l => l.color && (!color || l.color === color)).reduce((a, l) => a + (+l.cant || 0), 0), 0);
  const uno = regs.length === 1 ? regs[0] : null;
  const ok = await hojaConfirmar({
    titulo: color ? '¿Entraron las pulseras ' + esc(color) + '?' : '¿Entraron al agua ahora?',
    cuerpo: `<p class="cf-nota">${uno ? '<b>' + esc(uno.nombre) + '</b> · ' : plural(regs.length, 'venta', 'ventas') + ' · '}${plural(pulseras, 'pulsera', 'pulseras')}${color ? ' ' + esc(color) : ''}.<br>El tiempo parte ahora (${ent}) y salen a las <b>${salDe(regs[0])}</b>.</p>`,
    si: 'Sí, entraron', no: 'No'
  });
  if (!ok) return;
  regs.forEach(r => {
    const rec = Object.assign({}, r, { entrada: ent, salida: salDe(r), ingreso: S.user.nombre + ' ' + ent, sede: S.sede });
    S.registros = upsertArr(S.registros, rec);
    if (!DEMO) enqueue('registro', { id: rec.id, fecha: rec.fecha, sede: rec.sede, entrada: rec.entrada, salida: rec.salida, ingreso: rec.ingreso, marcaIngreso: true });
  });
  saveDay(); if (!DEMO) sync();
  toast('Listo: el tiempo parte ahora' + (color ? ' para las pulseras ' + color : ''), 'ok');
  renderTab();
}
async function cambiarEstado(id, estado, rotas) {
  const r = S.registros.find(x => x.id === id); if (!r) return;
  if (S.confirmando || bloqueado(r.creadoPor)) return;
  const conPulseras = Calc.lineasDe(r).some(l => l.color);
  // Con pulseras se pregunta qué pasó con ellas (ver panel en Vender); sin pulseras basta confirmar.
  if (estado === 'anulado' && conPulseras && rotas == null) { S.venta.abrir = 'anular'; renderTab(); setTimeout(() => { const el = document.querySelector('[data-key=anular-panel]'); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'center', behavior: REDUCE ? 'auto' : 'smooth' }); }, 30); return; }
  const anula = estado === 'anulado';
  const ok = await hojaConfirmar({
    titulo: (anula ? '¿Anular ' : '¿Restaurar ') + esc(r.nombre) + '?',
    cuerpo: detalleVenta(r, `<p class="cf-nota">${anula ? 'No se cobra y queda registrado quién la anuló.' + (conPulseras ? (rotas ? ' Las pulseras se descuentan como <b>rotas</b>.' : ' Las pulseras <b>vuelven al stock</b>.') : '') : 'Vuelve a contar en la caja.'}</p>`),
    si: anula ? 'Sí, anular' : 'Sí, restaurar', no: 'No', peligro: anula
  });
  if (!ok || bloqueado(r.creadoPor)) return;
  const lineas = Calc.lineasDe(r).map(l => { const x = Object.assign({}, l); delete x.rota; if (estado === 'anulado' && rotas && x.color) x.rota = true; return x; });
  guardarLocal('registro', Object.assign({}, r, { estado, lineas, editadoPor: S.user.nombre, editadoEn: nowLocal() }));
  toast(estado !== 'anulado' ? 'Venta restaurada' : rotas ? 'Venta anulada: sin cobro, pulseras descontadas como rotas' : 'Venta anulada: las pulseras vuelven al stock', 'ok');
  irA('grupos', () => { S.editId = null; S.venta = nuevaVenta(); });
}

/* ---------- inventario ---------- */
const TIPOS_MOV = [
  ['inicial', 'Stock al abrir', '¿Cuántas hay al abrir?'],
  ['ingreso', 'Llegó mercadería', '¿Cuántas llegaron?'],
  ['conteo', 'Contar ahora', '¿Cuántas hay ahora?']
];
function guardarMovimiento() {
  if (bloqueado('', true)) return;
  const f = S.iform;
  const id = f.producto || idsInventario()[0];
  const cant = enteroDe(f.cantidad);
  if (cant == null) return toast('Escribe la cantidad', 'err');
  if (f.tipo === 'ingreso' && cant <= 0) return toast('La cantidad que llegó debe ser mayor que 0', 'err');
  soltarFoco();
  const st = stockHoy()[id] || { queda: null, vendidas: 0, entradas: 0, ajustes: 0 };
  const nom = nombreItem(id);
  let tipo = f.tipo, cantidad = cant, nota = (f.nota || '').trim(), msg;
  if (f.tipo === 'conteo') {
    if (st.queda == null) {
      tipo = 'inicial';
      cantidad = cant + st.vendidas - st.entradas - st.ajustes;
      nota = ('Contadas ' + cant + ' a las ' + ahoraHM() + '. ' + nota).trim();
      msg = nom + ': quedan ' + cant;
    } else {
      tipo = 'ajuste';
      cantidad = cant - st.queda;
      nota = ('Conteo: ' + cant + ' (la app decía ' + st.queda + '). ' + nota).trim();
      msg = cantidad === 0 ? nom + ': el conteo cuadra' : nom + ': diferencia ' + (cantidad > 0 ? '+' : '') + cantidad + ' corregida';
    }
  } else msg = f.tipo === 'inicial' ? nom + ': se abre con ' + cant : nom + ': +' + cant + ' llegaron';
  guardarLocal('inventario', {
    id: uid(), fecha: S.fecha, producto: id, tipo, cantidad, nota,
    estado: 'ok', creadoPor: S.user.nombre, creadoEn: nowLocal()
  });
  S.iform = { producto: id, tipo: f.tipo, cantidad: '', nota: '' };
  toast(msg, cantidad !== 0 && f.tipo === 'conteo' ? 'warn' : 'ok');
  renderTab();
}
async function anularMovimiento(id) {
  if (S.confirmando || bloqueado('', true)) return;
  const m = S.inventario.find(x => x.id === id); if (!m) return;
  if (!await hojaConfirmar({ titulo: '¿Anular este movimiento de inventario?', cuerpo: `<ul class="cf-lista">${cfFila(esc(nombreItem(m.producto)), (m.tipo === 'ajuste' && m.cantidad > 0 ? '+' : '') + m.cantidad)}</ul>`, si: 'Sí, anular', no: 'No', peligro: true }) || bloqueado('', true)) return;
  guardarLocal('inventario', Object.assign({}, m, { estado: 'anulado', editadoPor: S.user.nombre, editadoEn: nowLocal() }));
  renderTab();
}

/* ---------- gastos, cuadre y cierre ---------- */
function agregarGasto() {
  if (bloqueado()) return;
  const g = S.gform;
  const monto = enteroDe(g.monto) || 0;
  if (!g.concepto.trim()) return toast('Escribe en qué se gastó', 'err');
  if (monto <= 0) return toast('Escribe el monto del gasto', 'err');
  soltarFoco();
  guardarLocal('gasto', {
    id: uid(), fecha: S.fecha, concepto: g.concepto.trim(), monto, pagadoDesde: g.pagadoDesde,
    estado: 'ok', creadoPor: S.user.nombre, creadoEn: nowLocal()
  });
  S.gform = { concepto: '', monto: '', pagadoDesde: 'Efectivo' };
  toast('Gasto anotado'); renderTab();
}
async function anularGasto(id) {
  const g = S.gastos.find(x => x.id === id); if (!g) return;
  if (S.confirmando || bloqueado(g.creadoPor)) return;
  if (!await hojaConfirmar({ titulo: '¿Anular este gasto?', cuerpo: `<ul class="cf-lista">${cfFila(esc(g.concepto), fmt(g.monto))}</ul>`, si: 'Sí, anular', no: 'No', peligro: true }) || bloqueado(g.creadoPor)) return;
  guardarLocal('gasto', Object.assign({}, g, { estado: 'anulado', editadoPor: S.user.nombre, editadoEn: nowLocal() }));
  renderTab();
}
function ordenColores(cols) {
  const o = c => { const i = S.config.pulseras.indexOf(c); return i < 0 ? 99 : i; };
  return cols.slice().sort((a, b) => o(a) - o(b));
}
function textoPorColor(R) { return Object.keys(R.porColor).map(c => c + ' ' + R.porColor[c].cant + (R.porColor[c].rotas ? ' (+' + R.porColor[c].rotas + ' rotas)' : '')).join(' · '); }
async function cerrarCaja() {
  if (S.confirmando || bloqueado()) return;
  const pp = porPersona(), prevC = miCierre();
  const R = pp ? resumenDe(S.user.nombre) : Calc.resumen(S.registros, S.gastos, S.config);
  if (!R.ventas && !R.listaGastos.length) return toast(pp ? 'No tienes ventas registradas este día' : 'No hay ventas registradas este día', 'err');
  const contado = enteroDe(S.cform.efectivo), maquina = enteroDe(S.cform.debito);
  const activos = turnosActivos().length;
  const ok = await hojaConfirmar({
    titulo: pp ? '¿Cerrar tu caja?' : '¿Cerrar la caja de ' + esc(S.sede) + '?',
    cuerpo: `<ul class="cf-lista">
      ${cfFila('Efectivo que debe haber', fmt(R.efectivoEsperado))}
      ${cfFila('Efectivo contado', contado == null ? 'No ingresado' : fmt(contado) + ' <small>' + (contado - R.efectivoEsperado === 0 ? 'cuadra' : (contado > R.efectivoEsperado ? 'sobran ' : 'faltan ') + fmt(Math.abs(contado - R.efectivoEsperado))) + '</small>')}
      ${cfFila('Débito según la app', fmt(R.debito))}
      ${maquina != null ? cfFila('Total de la máquina', fmt(maquina)) : ''}
    </ul>
    <p class="cf-nota">${contado == null ? 'No escribiste el efectivo contado: el cierre queda sin cuadre. ' : ''}${activos && !pp ? 'Ojo: todavía hay ' + activos + ' grupo(s) en el agua. ' : ''}${pp ? 'Después de cerrar ya no puedes vender ni cambiar tus ventas de hoy. Las demás personas siguen con su propia caja.' : 'Después de cerrar no se pueden agregar ni cambiar ventas de este día.'}</p>`,
    si: pp ? 'Sí, cerrar mi caja' : 'Sí, cerrar', no: 'Volver'
  });
  if (!ok || bloqueado()) return;
  const st = stockHoy();
  guardarLocal('cierre', Object.assign({}, prevC || {}, {
    fecha: S.fecha, persona: pp ? S.user.nombre : '', estado: 'cerrada', cerradoPor: S.user.nombre, cerradoEn: nowLocal(),
    totalBruto: R.bruto, devoluciones: R.devol, gastos: R.totalGastos, neto: R.neto,
    efectivoCaja: R.efectivoEsperado, debitoPendiente: 0,
    efectivo: R.efectivo, debito: R.debito, transferencias: R.transferencia ? fmt(R.transferencia) : '',
    ventaEntradas: R.ventaEntradas, ventaProductos: R.ventaProductos, personas: R.pulseras,
    productosVendidos: Object.keys(R.porProducto).map(k => R.porProducto[k].nombre + ' ×' + R.porProducto[k].cant).join(', '),
    pulserasEntregadas: textoPorColor(R),
    stockFinal: idsInventario().filter(id => st[id] && st[id].queda != null).map(id => nombreItem(id) + ': ' + st[id].queda).join(' · '),
    reparto: '',
    efectivoContado: contado == null ? '' : contado, debitoMaquina: maquina == null ? '' : maquina,
    difEfectivo: contado == null ? '' : contado - R.efectivoEsperado, difDebito: maquina == null ? '' : maquina - R.debito,
    detalle: JSON.stringify({ porMedio: R.porMedio, porEntrada: R.porEntrada, porColor: R.porColor, porProducto: R.porProducto })
  }));
  toast(DEMO ? (pp ? 'Tu caja quedó cerrada' : 'Caja cerrada') : (pp ? 'Tu caja quedó cerrada. ' : 'Caja cerrada. ') + 'El archivo del día se está guardando en Drive.', 'ok');
  S.editId = null; S.venta = nuevaVenta();
  renderTab();
}
async function reabrirCaja(v) {
  if (!esAdmin()) return toast('Solo un administrador puede reabrir la caja', 'err');
  if (S.confirmando) return;
  const p = String(v || '').trim();
  const c = p ? cajaDe(p) : cierreLugar(); if (!cerradaC(c)) return;
  const ok = await hojaConfirmar({
    titulo: p ? '¿Reabrir la caja de ' + esc(p) + '?' : '¿Reabrir la caja de ' + esc(S.sede) + '?',
    cuerpo: '<p class="cf-nota">Queda registrado que la reabriste. ' + (p ? 'Después ' + esc(p) + ' tiene que volver a cerrarla.' : 'Después hay que volver a cerrarla.') + '</p>',
    si: 'Sí, reabrir', no: 'No'
  });
  if (!ok) return;
  guardarLocal('cierre', Object.assign({}, c, { persona: p, estado: 'reabierta', reabiertoPor: S.user.nombre, reabiertoEn: nowLocal() }));
  if (!p || p === S.user.nombre) S.cform = { efectivo: c.efectivoContado === '' || c.efectivoContado == null ? '' : String(c.efectivoContado), debito: c.debitoMaquina === '' || c.debitoMaquina == null ? '' : String(c.debitoMaquina) };
  toast('Caja reabierta', 'ok'); renderTab();
}
function textoResumen() {
  // Con cajas por persona, un trabajador comparte solo su caja; un administrador, todo el lugar
  const suya = porPersona() && !esAdmin();
  const R = suya ? resumenDe(S.user.nombre) : Calc.resumen(S.registros, S.gastos, S.config);
  const C = suya ? cajaDe(S.user.nombre) : cierreLugar();
  const st = stockHoy();
  const L = [];
  L.push('🌊 ' + S.sede + (suya ? ' · caja de ' + S.user.nombre : '') + ' — ' + fechaLarga(S.fecha));
  L.push('Ventas: ' + R.ventas + ' · Pulseras: ' + R.pulseras + (R.gratis ? ' (' + R.gratis + ' gratis)' : '') + (R.rotas ? ' · Rotas por cancelación: ' + R.rotas : ''));
  Object.keys(R.porEntrada).forEach(k => { const e = R.porEntrada[k]; L.push(e.nombre + ': ' + e.cant + (e.gratis ? '' : ' (' + fmt(e.monto) + ')')); });
  Object.keys(R.porProducto).forEach(k => L.push(R.porProducto[k].nombre + ': ' + R.porProducto[k].cant + ' (' + fmt(R.porProducto[k].monto) + ')'));
  L.push('');
  L.push('Efectivo: ' + fmt(R.efectivo));
  L.push('Débito: ' + fmt(R.debito));
  if (R.transferencia) L.push('Transferencia: ' + fmt(R.transferencia));
  if (R.devol) L.push('Devoluciones: −' + fmt(R.devol));
  L.push('TOTAL: ' + fmt(R.recaudado));
  if (R.totalGastos) L.push('Gastos: −' + fmt(R.totalGastos) + ' (' + R.listaGastos.map(g => g.concepto).join(', ') + ')');
  L.push('Neto: ' + fmt(R.neto));
  L.push('Efectivo que debe haber en caja: ' + fmt(R.efectivoEsperado));
  if (cerradaC(C) && C.efectivoContado !== '' && C.efectivoContado != null)
    L.push('Efectivo contado: ' + fmt(C.efectivoContado) + ' (diferencia ' + fmt(C.difEfectivo) + ')');
  // El detalle por persona solo va en el resumen de un administrador: un trabajador comparte los totales de su lugar.
  const ps = esAdmin() ? Object.keys(R.porPersona).filter(n => R.porPersona[n].ventas > 0) : [];
  if (ps.length) { L.push(''); ps.forEach(n => L.push(n + ': ' + R.porPersona[n].ventas + ' ventas, ' + fmt(R.porPersona[n].monto) + ' (efectivo ' + fmt(R.porPersona[n].efectivo) + ', débito ' + fmt(R.porPersona[n].debito) + ')')); }
  const pul = Object.keys(R.porColor).map(c => c + ' ' + R.porColor[c].cant + (st['pulsera:' + c] && st['pulsera:' + c].queda != null ? ' (quedan ' + st['pulsera:' + c].queda + ')' : ''));
  if (pul.length) { L.push(''); L.push('Pulseras: ' + pul.join(' · ')); }
  return L.join('\n');
}
async function compartir() {
  const txt = textoResumen();
  try {
    if (navigator.share) { await navigator.share({ text: txt }); return; }
    await navigator.clipboard.writeText(txt); toast('Resumen copiado, pégalo en WhatsApp', 'ok');
  } catch (e) { /* cancelado */ }
}

/* ---------- reportes (administradores) ---------- */
function rangoRapido(k) {
  const h = hoy();
  if (k === 'hoy') return [h, h];
  if (k === 'ayer') { const a = fechaMas(-1); return [a, a]; }
  if (k === '7') return [fechaMas(-6), h];
  if (k === 'mes') return [h.slice(0, 8) + '01', h];
  return [fechaMas(-29), h];
}
function nuevoReporte() { const r = rangoRapido('7'); return { sede: esAdminLugar() ? S.user.sede : '*', desde: r[0], hasta: r[1], rapido: '7', datos: null, cargando: false, error: '' }; }
function reporteLocal(desde, hasta, sedePed) {
  const lista = sedePed === '*' ? S.sedes : S.sedes.filter(s => mismaSede(s, sedePed));
  const porSede = [], todosR = [], todosG = [], cierres = [];
  lista.forEach(s => {
    const regs = [], gas = [], cie = [];
    diasGuardados(s).filter(f => f >= desde && f <= hasta).forEach(f => {
      const d = LS.get(dayKey(f, s), {}) || {};
      (d.registros || []).forEach(r => regs.push(r));
      (d.gastos || []).forEach(g => gas.push(g));
      (d.cierres || (d.cierre ? [d.cierre] : [])).forEach(c => cie.push(Object.assign({ fecha: f, sede: s }, c)));
    });
    const r = Calc.resumen(regs, gas, {});
    delete r.listaGastos;
    r.sede = s;
    r.dias = new Set(regs.map(x => x.fecha)).size;
    r.cerrados = cie.filter(c => c.estado !== 'reabierta' && c.cerradoEn).length;
    r.difEfectivo = cie.filter(c => c.difEfectivo !== '' && c.difEfectivo != null).reduce((a, c) => a + (+c.difEfectivo || 0), 0);
    porSede.push(r);
    regs.forEach(x => todosR.push(x)); gas.forEach(x => todosG.push(x));
    cie.forEach(c => cierres.push(c));
  });
  const total = Calc.resumen(todosR, todosG, {});
  delete total.listaGastos;
  total.difEfectivo = porSede.reduce((a, r) => a + r.difEfectivo, 0);
  cierres.sort((a, b) => (a.fecha + a.sede) < (b.fecha + b.sede) ? 1 : -1);
  return { desde, hasta, sede: sedePed, porSede, total, cierres };
}
async function verReporte() {
  const r = S.rep;
  if (r.desde > r.hasta) return toast('La fecha "desde" es posterior a "hasta"', 'err');
  if (esAdminLugar()) r.sede = S.user.sede;
  r.cargando = true; r.error = ''; renderTab();
  try {
    r.datos = DEMO ? reporteLocal(r.desde, r.hasta, r.sede) : await api('reporte', { desde: r.desde, hasta: r.hasta, sede: r.sede }, 60000);
  } catch (e) { r.error = e.message; }
  r.cargando = false; renderTab();
}

/* ---------- días inventados para el modo de prueba ---------- */
function borrarPrueba() {
  try {
    const ks = [];
    for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.indexOf('pademo_') === 0) ks.push(k); }
    ks.forEach(k => localStorage.removeItem(k));
  } catch (e) { }
}
function sembrarPrueba(soloEscena) {
  let semilla = 11;
  const azar = () => { semilla = (semilla * 16807) % 2147483647; return (semilla - 1) / 2147483646; };
  const elegir = a => a[Math.floor(azar() * a.length)];
  const ahora = minutosDe(ahoraHM());
  SEDES_DEF.forEach((sede, si) => {
    const cfg = normalizarConfig(configPrueba(sede), sede);
    S.config = cfg;   // los colores de ½ hora se calculan con la configuración del lugar
    const E = id => cfg.entradas.find(e => e.id === id);
    const P = id => cfg.productos.find(p => p.id === id);
    const usuarios = USUARIOS_PRUEBA.filter(u => (u.rol === 'admin' || u.rol === 'cajero') && (!u.sede || mismaSede(u.sede, sede))).map(u => u.nombre);
    const escala = si === 0 ? 1 : 0.6;
    let n = 0, num = 0;
    const venta = (fecha, minuto, o) => {
      o = o || {};
      const lineas = [];
      const add = (id, cant) => { const e = E(id); if (e && cant > 0) lineas.push({ id, nombre: e.nombre, cant, precio: e.precio, minutos: e.minutos, color: e.color, rot: e.rot, gratis: e.gratis }); };
      if (o.lineas) o.lineas.forEach(x => add(x[0], x[1]));
      else {
        const r = azar();
        if (r < .62) add('media', 2 + Math.floor(azar() * 4));
        else if (r < .8) add('hora', 1 + Math.floor(azar() * 4));
        else if (r < .87) add('full', 1 + Math.floor(azar() * 2));
        if (azar() < .3) add(elegir(['sacachucha', 'banano', 'extreme', 'arrastre']), 1 + Math.floor(azar() * 3));
        if (azar() < .08) add('freepass', 1);
        if (azar() < .04) add('cortesia', 1);
        if (!lineas.length) add('media', 2);
      }
      const productos = [];
      const cal = o.calcetas != null ? o.calcetas : (azar() < .5 ? 1 + Math.floor(azar() * 3) : 0);
      if (cal) productos.push({ id: 'calcetas', nombre: P('calcetas').nombre, cant: cal, precio: P('calcetas').precio });
      if (o.bolsa || (o.bolsa == null && azar() < .25)) productos.push({ id: 'bolsa_telefono', nombre: P('bolsa_telefono').nombre, cant: 1, precio: P('bolsa_telefono').precio });
      const entrada = hmDe(minuto);
      const timed = lineas.filter(l => l.minutos > 0).map(l => sumarMin(entrada, l.minutos)).sort();
      const quien = o.quien || elegir(usuarios);
      const rec = {
        id: uid() + (++n), fecha, sede, nombre: o.nombre || 'Venta ' + (++num), entrada, salida: timed.length ? timed[timed.length - 1] : '',
        lineas, productos, personas: lineas.reduce((s, l) => s + l.cant, 0), pulsera: '', minutos: 0, precioPersona: 0,
        calcetas: cal, precioCalceta: cal ? P('calcetas').precio : 0,
        medio: o.medio || (azar() < .6 ? 'Efectivo' : 'Débito'), cuenta: '', obs: o.obs || '',
        devolucion: o.devolucion || 0, devolucionDesde: o.devolucion ? 'Efectivo' : '', estado: o.estado || 'ok',
        creadoPor: quien, creadoEn: fecha + ' ' + hmDe(minuto - 3) + ':00', demoVivo: !!o.vivo
      };
      if (o.estado === 'anulado') { rec.editadoPor = elegir(usuarios); rec.editadoEn = fecha + ' ' + hmDe(minuto + 2) + ':00'; }
      rec.total = Calc.totalVenta(rec);
      return rec;
    };
    const mov = (fecha, minuto, id, tipo, cantidad, nota) => ({ id: uid() + 'm' + (++n), fecha, sede, producto: id, tipo, cantidad, nota: nota || '', estado: 'ok', creadoPor: usuarios[0], creadoEn: fecha + ' ' + hmDe(minuto) + ':00' });
    const gasto = (fecha, minuto, concepto, monto, desde) => ({ id: uid() + 'g' + (++n), fecha, sede, concepto, monto, pagadoDesde: desde || 'Efectivo', estado: 'ok', creadoPor: elegir(usuarios), creadoEn: fecha + ' ' + hmDe(minuto) + ':00' });
    const cerrar = (fecha, regs, gas, minuto, dif) => {
      const R = Calc.resumen(regs, gas, cfg);
      return { fecha, sede, estado: 'cerrada', cerradoPor: usuarios[usuarios.length - 1], cerradoEn: fecha + ' ' + hmDe(minuto) + ':00',
        neto: R.neto, totalBruto: R.bruto, efectivoCaja: R.efectivoEsperado,
        efectivoContado: R.efectivoEsperado + (dif || 0), difEfectivo: dif || 0, debitoMaquina: R.debito, difDebito: 0 };
    };
    const guardarDia = (fecha, d) => LS.set(dayKey(fecha, sede), Object.assign({ registros: [], gastos: [], inventario: [], cierre: null, stockPrevio: null }, d));
    const conDemo = r => { asignarColores(r); return r; };

    if (soloEscena) {
      const d = LS.get(dayKey(hoy(), sede), null);
      if (!d || (d.cierre && d.cierre.estado !== 'reabierta')) return;
      num = (d.registros || []).length;
      const viejos = (d.registros || []).filter(r => !r.demoVivo);
      d.registros = conDemo(viejos.concat(escenaHoy()));
      LS.set(dayKey(hoy(), sede), d);
      return;
    }
    function escenaHoy() {
      const f0 = hoy();
      return [
        venta(f0, Math.ceil((ahora - 28) / 5) * 5, { vivo: true, nombre: 'Grupo familiar', lineas: [['media', 3]], calcetas: 2, medio: 'Efectivo' }),
        venta(f0, Math.floor((ahora - 12) / 5) * 5, { vivo: true, nombre: 'Cumpleaños', lineas: [['hora', 6], ['sacachucha', 2]], calcetas: 0, bolsa: true, medio: 'Débito' }),
        venta(f0, Math.ceil((ahora + 1) / 5) * 5, { vivo: true, nombre: 'Grupo por entrar', lineas: [['media', 2], ['freepass', 1]], calcetas: 2, bolsa: false, medio: 'Efectivo' })
      ];
    }

    // Anteayer y ayer: días completos y cerrados (ayer con una diferencia de caja)
    const pulserasIniciales = cfg.pulseras.map(c => mov(fechaMas(-2), 10 * 60 + 40, 'pulsera:' + c, 'inicial', /flúor|fluor/i.test(c) ? 60 : (c === 'Dorada' || c === 'Plateada' ? 80 : 120), 'Conteo al abrir'));
    [-2, -1].forEach(dd => {
      const f = fechaMas(dd);
      num = 0;
      const regs = [];
      for (let m = 11 * 60; m <= 19 * 60; m += Math.round((22 + Math.floor(azar() * 25)) / escala)) regs.push(venta(f, Math.ceil(m / 5) * 5));
      regs.push(venta(f, 15 * 60 + 12, { nombre: 'Compra de calcetas', lineas: [], calcetas: 2, bolsa: false, medio: 'Efectivo' }));
      if (dd === -1) {
        regs.push(venta(f, 16 * 60, { nombre: 'Venta con devolución', lineas: [['hora', 3]], calcetas: 1, medio: 'Efectivo', devolucion: 10000, obs: 'Pagó 1 hora y al final se quedó ½ hora' }));
        regs.push(venta(f, 17 * 60 + 20, { nombre: 'Venta duplicada', lineas: [['media', 4]], estado: 'anulado', obs: 'Se registró dos veces' }));
      }
      conDemo(regs);
      const gas = dd === -2 ? [gasto(f, 14 * 60, 'Almuerzo (3)', 15000), gasto(f, 10 * 60 + 40, 'Bencina generador', 12000, 'Aparte')]
        : [gasto(f, 13 * 60 + 30, 'Almuerzo (2)', 10000), gasto(f, 12 * 60, 'Hielo', 3000)];
      const inv = dd === -2
        ? [mov(f, 10 * 60 + 45, 'calcetas', 'inicial', 60, 'Conteo al abrir'), mov(f, 10 * 60 + 46, 'bolsa_telefono', 'inicial', 30, 'Conteo al abrir')].concat(pulserasIniciales)
        : [mov(f, 12 * 60 + 30, 'calcetas', 'ingreso', 20, 'Llegó pedido'), mov(f, 19 * 60 + 30, 'calcetas', 'ajuste', -1, 'Conteo: faltó 1')];
      guardarDia(f, { registros: regs, gastos: gas, inventario: inv, cierre: cerrar(f, regs, gas, 19 * 60 + 50, dd === -1 ? -2000 : 0) });
    });

    // Hoy: algunas terminadas, dos grupos en el agua (uno a punto de salir, para ver la alerta) y uno por entrar
    const f0 = hoy();
    num = 0;
    const r0 = [];
    for (let m = Math.max(10 * 60 + 30, ahora - 200); m <= ahora - 45; m += Math.round((30 + Math.floor(azar() * 15)) / escala)) r0.push(venta(f0, Math.floor(m / 5) * 5));
    escenaHoy().forEach(v => r0.push(v));
    conDemo(r0);
    guardarDia(f0, { registros: r0, gastos: [gasto(f0, Math.max(ahora - 60, 10 * 60), 'Almuerzo (2)', 10000)], inventario: [] });
    // Los grupos que ya terminaron antes de abrir la prueba no hacen sonar la alerta
    const vistos = {};
    turnosDe(r0).forEach(t => { if (minutosDe(t.entrada) + t.minutos <= ahora) vistos[t.id + '@' + t.salida] = 1; });
    LS.set('pa_avisos_' + slug(sede) + '_' + f0, vistos);
  });
  if (!soloEscena) LS.set('pa_semilla', { v: 6, fecha: hoy() });
}

/* ---------- login ---------- */
// La versión real ya no muestra la lista de usuarios: cada persona escribe su usuario y su PIN.
async function cargarUsuarios() { LS.del('pa_usuarios'); }
async function login() {
  const nombre = ($('#lu').value || '').trim().replace(/\s+/g, ' '), pin = $('#lp') ? $('#lp').value.trim() : '';
  const err = $('#lerr');
  if (!nombre) { err.textContent = DEMO ? 'Elige tu nombre' : 'Escribe tu usuario'; return; }
  pedirPermisoNotif(); audioCtx();
  if (DEMO) {
    const u = usuariosDemo().find(x => x.nombre === nombre) || usuariosDemo()[0];
    S.user = { nombre: u.nombre, rol: u.rol, sede: u.sede, pin: '' };
    S.sedes = sedesDemo();
  } else {
    if (!pin) { err.textContent = 'Escribe tu PIN'; return; }
    err.textContent = 'Entrando…';
    try {
      S.user = { nombre, pin };
      const r = await api('login', { sede: LS.get('pa_sede', null) });
      S.user = { nombre: r.usuario.nombre, pin, rol: r.usuario.rol, sede: r.usuario.sede || '' };
      LS.set('pa_ultimo_usuario', r.usuario.nombre);
      if (Array.isArray(r.sedes) && r.sedes.length) { S.sedes = r.sedes; LS.set('pa_sedes', r.sedes); }
      S.sede = (r.config && r.config.sede) || sedeInicial();
      aplicarConfig(r.config);
    } catch (e) { S.user = null; err.textContent = e.message; return; }
  }
  LS.set('pa_user', S.user); S.loginMsg = '';
  if (!S.sede || DEMO) S.sede = sedeInicial();
  LS.set('pa_sede', S.sede);
  S.fecha = hoy();
  cargarConfig(); loadDay();
  S.venta = nuevaVenta(); S.tab = esControl() ? 'grupos' : esAdminLugar() ? 'inventario' : 'vender'; S.rep = nuevoReporte(); S.adm = nuevoAdm();
  const app = $('#app'); app.innerHTML = '';
  render(); sync(); revisarAlertas();
}
function logout() {
  const n = getQueue().length;
  if (n && !confirm('Hay ' + n + ' cambio(s) sin enviar a la planilla. Si sales ahora no se van a perder, pero se enviarán a nombre de quien entre después. ¿Salir igual?')) return;
  if (!n && !confirm('¿Cerrar sesión de ' + S.user.nombre + '?')) return;
  S.user = null; LS.del('pa_user'); cerrarAlerta(); render();
  if (!DEMO) cargarUsuarios();
}
function cambiarSede(s) {
  if (!esAdmin() || mismaSede(s, S.sede)) { S.sedeMenu = false; renderHeader(); return; }
  S.sede = s; LS.set('pa_sede', s); S.sedeMenu = false; S.editId = null;
  cargarConfig(); loadDay(); S.venta = nuevaVenta();
  S.alertas = []; renderAlerta();
  render(); sync(); revisarAlertas();
  const m = $('#main'); if (m && !REDUCE) { m.classList.remove('in-der', 'in-izq'); void m.offsetWidth; m.classList.add('in-der'); }
  toast('Ahora estás en ' + s);
}

/* =========================================================
   Vistas
   ========================================================= */
const ICON = {
  lock: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="11" width="16" height="10" rx="2.5"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>',
  efectivo: '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="6" width="19" height="12" rx="2"/><circle cx="12" cy="12" r="2.6"/><path d="M6 9.5v5M18 9.5v5"/></svg>',
  debito: '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M2.5 10h19M6.5 15h4"/></svg>',
  transferencia: '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h14l-3.5-3.5M20 16H6l3.5 3.5"/></svg>',
  archivo: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/></svg>',
  compartir: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/></svg>',
  pin: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>'
};
const COLOR_MEDIO = { 'Efectivo': '#ffc93c', 'Débito': '#0aa2c0', 'Transferencia': '#6d5dfc' };

function tabsVisibles() {
  if (esControl()) return [['grupos', 'En el agua', '<path d="M2 15c2 0 2-2 4.5-2S9 15 11.5 15 14 13 16.5 13 19 15 22 15"/><path d="M2 19c2 0 2-2 4.5-2S9 19 11.5 19 14 17 16.5 17 19 19 22 19"/><circle cx="12" cy="7" r="3"/>']];
  const t = [
    ['vender', 'Vender', '<circle cx="9" cy="20" r="1.4"/><circle cx="18" cy="20" r="1.4"/><path d="M3 4h2.2l2.4 11h11.2l2-8H6.3"/>'],
    ['grupos', 'En el agua', '<path d="M2 15c2 0 2-2 4.5-2S9 15 11.5 15 14 13 16.5 13 19 15 22 15"/><path d="M2 19c2 0 2-2 4.5-2S9 19 11.5 19 14 17 16.5 17 19 19 22 19"/><circle cx="12" cy="7" r="3"/>'],
    ['inventario', 'Inventario', '<path d="M3 7l9-4 9 4-9 4-9-4z"/><path d="M3 7v10l9 4 9-4V7M12 11v10"/>'],
    ['caja', 'Caja', '<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18M7 15h3"/>']
  ];
  const rep = ['reportes', 'Reportes', '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'];
  if (esAdminLugar()) return [t[2], rep];
  if (esAdmin()) t.push(rep);
  return t;
}
function aparecer(el) {
  if (REDUCE) return;
  el.classList.remove('fade'); void el.offsetWidth; el.classList.add('fade');
}
function render() {
  const app = $('#app');
  if (!S.user) { app.innerHTML = vistaLogin(); aparecer(app); return; }
  if (!$('#main')) {
    app.innerHTML = '<header id="hdr"></header><main id="main"></main><nav id="nav"></nav>';
    aparecer(app);
  }
  construirNav();
  renderHeader(); actualizarNav(); renderTab();
}
function vistaId() { return S.tab + '|' + S.sede + '|' + S.fecha + '|' + (S.tab === 'vender' ? (S.editId || 'nuevo') : '') + '|' + (diaCerrado() ? 'c' : 'a'); }
function renderTab() {
  const main = $('#main'); if (!main || !S.user) return;
  if (!S.venta) S.venta = nuevaVenta();
  if (!S.rep) S.rep = nuevoReporte();
  if (!S.adm) S.adm = nuevoAdm();
  if (S.tab === 'reportes' && !esAdmin() && !esAdminLugar()) S.tab = 'vender';
  if (esAdminLugar() && ['inventario', 'reportes', 'ajustes'].indexOf(S.tab) < 0) S.tab = 'inventario';
  if (esControl() && S.tab !== 'grupos' && S.tab !== 'ajustes') S.tab = 'grupos';
  const vista = S.tab === 'vender' ? vistaVender() : S.tab === 'grupos' ? vistaGrupos() : S.tab === 'inventario' ? vistaInventario()
    : S.tab === 'caja' ? vistaCaja() : S.tab === 'ajustes' ? vistaAjustes() : vistaReportes();
  const html = bannerDescuentos() + bannerPendiente() + (S.tab === 'reportes' || S.tab === 'ajustes' ? '' : bannerServidor() + bannerCerrado()) + vista;
  const id = vistaId();
  if (main.dataset.vista !== id) { main.innerHTML = html; main.dataset.vista = id; }
  else morph(main, html);
  animarConteos(main);
}
function irA(tab, preparar) {
  const ts = tabsVisibles().map(x => x[0]);
  const dir = ts.indexOf(tab) >= ts.indexOf(S.tab) ? 'der' : 'izq';
  if (preparar) preparar();
  S.tab = tab;
  actualizarNav(); renderTab();
  window.scrollTo({ top: 0, behavior: 'instant' });
  const m = $('#main');
  if (m && !REDUCE) { m.classList.remove('in-der', 'in-izq'); void m.offsetWidth; m.classList.add('in-' + dir); }
}

function iconoOla(s) { return `<img src="icon.svg" width="${s}" height="${s}" alt="" class="logo-img">`; }
const inicial = n => esc(String(n || '?').trim().charAt(0).toUpperCase());

function linkArchivo(cls) {
  const c = S.cierres.find(x => /^https?:/.test(x.archivo || '')), a = c && c.archivo;
  if (a) return `<a class="${cls || 'btn'}" href="${esc(a)}" target="_blank" rel="noopener">${ICON.archivo}<span>Abrir archivo del día</span></a>`;
  return '';
}
function bannerCerrado() {
  if (!diaCerrado()) return '';
  const lug = cerradaC(cierreLugar()), c = lug ? cierreLugar() : cajaDe(S.user.nombre);
  return `<div class="cerrado" data-key="cerrado">
    <span class="cerrado-ic">${ICON.lock}</span>
    <div><b>${lug ? 'Caja cerrada' : 'Tu caja está cerrada'}</b><small>${lug ? 'La cerró ' + esc(c.cerradoPor || '') + ' a las ' + esc(horaDe(c.cerradoEn)) + '. Este día ya no acepta cambios.' : 'La cerraste a las ' + esc(horaDe(c.cerradoEn)) + '. Ya no puedes vender ni cambiar tus ventas de este día.'}</small></div>
    ${linkArchivo('cerrado-link')}
  </div>`;
}
/* Registros que siguen solo en este teléfono: si pasan unos minutos sin subir, aviso fuerte para no cerrar la app */
function bannerPendiente() {
  if (DEMO) return '';
  const q = getQueue(); if (!q.length) return '';
  const t0 = q.map(o => Date.parse(String(o.ts || '').replace(' ', 'T'))).filter(n => !isNaN(n)).sort()[0];
  const min = t0 ? (Date.now() - t0) / 60000 : 0;
  if (min < 3 && S.syncState !== 'error') return '';
  const desde = t0 ? new Date(t0).toTimeString().slice(0, 5) : '';
  return `<div class="cerrado alerta-srv" data-key="pend-largo">
    <span class="cerrado-ic">!</span>
    <div><b>${plural(q.length, 'registro sin subir', 'registros sin subir')}${desde ? ' desde las ' + desde : ''}</b><small>Están guardados solo en este teléfono. No cierres la app ni el navegador: busca señal o WiFi y espera a que arriba diga "Guardado".</small></div>
  </div>`;
}
/* Navegación privada: el navegador borra lo guardado al cerrar la pestaña, así que se pueden perder ventas */
async function detectarPrivado() {
  try {
    if (navigator.storage && navigator.storage.getDirectory) await navigator.storage.getDirectory();
  } catch (e) { if (/unknown transient reason/i.test(String(e && e.message))) return true; }
  try { if (window.openDatabase && /Safari/.test(navigator.userAgent) && !/Chrome|CriOS|Android/.test(navigator.userAgent)) { window.openDatabase(null, null, null, null); } } catch (e) { return true; }
  if (/Firefox/.test(navigator.userAgent) && !('serviceWorker' in navigator)) return true;
  return false;
}
function avisoPrivado() {
  if (DEMO || document.getElementById('privado')) return;
  const d = document.createElement('div'); d.id = 'privado';
  d.innerHTML = `<div class="privado-card"><span class="cerrado-ic">!</span>
    <h2>Estás en navegación privada</h2>
    <p>En este modo el navegador borra lo guardado al cerrar la pestaña, y se pueden perder ventas que todavía no se subieron.</p>
    <p><b>Abre la app en una pestaña normal</b>, o mejor, agrégala a la pantalla de inicio:<br>iPhone: Safari → Compartir → "Agregar a inicio".<br>Android: Chrome → menú ⋮ → "Agregar a la pantalla principal".</p></div>`;
  document.body.appendChild(d);
}
function bannerServidor() {
  if (!S.servidorViejo) return '';
  return `<div class="cerrado alerta-srv" data-key="srv">
    <span class="cerrado-ic">!</span>
    <div><b>Falta actualizar la planilla</b><small>Esta versión de la app necesita el Apps Script nuevo (Codigo.gs). Hasta que se actualice no se pueden registrar ventas, para no perder datos.</small></div>
  </div>`;
}

function vistaLogin() {
  const lista = DEMO ? usuariosDemo().map(u => u.nombre) : S.usuarios;
  const ops = lista.map(n => '<option>' + esc(n) + '</option>').join('');
  return `<div class="login">
    <div class="login-ola">
      <div class="logo">${iconoOla(76)}</div>
      <h1>Parque Acuático</h1>
      <p>Caja del día</p>
    </div>
    <div class="login-form">
      ${PRUEBA ? `<p class="info"><b>Versión de prueba.</b> Trae tres lugares con días inventados: anteayer y ayer cerrados, y hoy con grupos en el agua. Nada de esto llega a la caja real.<br><br>
        <b>Usuario 1</b> es administrador: ve los tres lugares y los reportes. <b>Usuario 2</b> trabaja en Licán Ray y <b>Usuario 3</b> en Pucón: solo ven su lugar. <b>Usuario 4</b> es de control en Licán Ray: solo ve quién está en el agua. <b>Usuario 5</b> administra Pucón: solo ve su inventario y sus reportes.</p>`
        : DEMO ? '<p class="info">Modo de prueba: lo que registres queda solo en este teléfono.</p>' : ''}
      ${DEMO ? `<label class="lbl" for="lu">¿Quién eres?</label>
      <select id="lu" class="inp"><option value="">Elige tu nombre</option>${ops}</select>`
      : `<label class="lbl" for="lu">Usuario</label>
      <input id="lu" class="inp" autocomplete="username" autocapitalize="words" spellcheck="false" value="${esc(LS.get('pa_ultimo_usuario', '') || '')}" placeholder="Tu nombre de usuario">
      <label class="lbl" for="lp">PIN</label><input id="lp" class="inp" type="password" inputmode="numeric" autocomplete="current-password" maxlength="8">
      ${S.loginMsg ? `<p class="err">${esc(S.loginMsg)}</p>` : ''}`}
      <button class="btn coral big" data-act="login">Entrar</button>
      <p id="lerr" class="err"></p>
    </div>
  </div>`;
}

function tiraDias() {
  const CORTO = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
  const dias = [];
  for (let i = 6; i >= 0; i--) dias.push({ f: fechaMas(-i), i });
  const fuera = !dias.some(d => d.f === S.fecha);
  const cerradoEn = f => { const d = LS.get(dayKey(f), null); return !!(d && d.cierre && d.cierre.estado !== 'reabierta' && d.cierre.cerradoEn); };
  const fd = new Date(S.fecha + 'T12:00:00');
  return `<div class="dias" role="group" aria-label="Elegir día">
    ${dias.map(d => {
      const dt = new Date(d.f + 'T12:00:00');
      const etiqueta = d.i === 0 ? 'Hoy' : d.i === 1 ? 'Ayer' : CORTO[dt.getDay()];
      return `<button class="dia ${d.f === S.fecha ? 'on' : ''}" data-act="dia" data-v="${d.f}" aria-pressed="${d.f === S.fecha}">
        <small>${etiqueta}</small><b>${dt.getDate()}</b>${cerradoEn(d.f) ? '<i class="d-lock" title="Caja cerrada"><svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg></i>' : ''}</button>`;
    }).join('')}
    <button type="button" class="dia cal ${fuera ? 'on' : ''}" data-act="calendario" title="Elegir otra fecha">
      <input type="date" id="fecha" value="${S.fecha}" max="${hoy()}" tabindex="-1" aria-hidden="true">
      <small>${fuera ? CORTO[fd.getDay()] + ' ' + fd.getDate() : 'Otro'}</small>
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>
    </button>
  </div>`;
}
function cambiarDia(f) {
  if (!f || f === S.fecha) return;
  const dir = f > S.fecha ? 'der' : 'izq';
  S.fecha = f; S.editId = null; loadDay(); S.venta = nuevaVenta();
  render(); sync();
  const m = $('#main');
  if (m && !REDUCE) { m.classList.remove('in-der', 'in-izq'); void m.offsetWidth; m.classList.add('in-' + dir); }
}

function renderHeader() {
  const h = $('#hdr'); if (!h || !S.user) return;
  const n = getQueue().length;
  const st = {
    demo: ['demo', PRUEBA ? 'Prueba' : 'Sin planilla'], idle: ['pend', 'Conectando'], sync: ['sync', 'Guardando…'],
    ok: ['ok', 'Guardado'], leyendo: ['ok', 'Guardado · actualizando'], pending: ['pend', n + ' por guardar'],
    offline: ['off', 'Sin señal' + (n ? ', ' + n + ' por guardar' : '')],
    error: ['err', 'No se pudo guardar']
  }[S.syncState] || ['pend', ''];
  const admin = esAdmin();
  morph(h, `<div class="hdr-in">
      <div class="hdr-top">
        <div class="brand">${iconoOla(30)}<span>Parque Acuático</span></div>
        <button class="user ${S.tab === 'ajustes' ? 'on' : ''}" data-act="ajustes" title="${esAdmin() ? 'Ajustes y usuarios' : 'Mi PIN y cerrar sesión'}"><span class="avatar">${inicial(S.user.nombre)}</span><span>${esc(S.user.nombre)}</span><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3H9a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8V9a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z"/></svg></button>
      </div>
      <div class="sede-fila">
        ${admin ? `<button class="sede-pill ${S.sedeMenu ? 'abierto' : ''}" data-act="sede-menu" aria-expanded="${S.sedeMenu}">${ICON.pin}<span>${esc(S.sede)}</span><i>▾</i></button>`
          : `<span class="sede-pill fija">${ICON.pin}<span>${esc(S.sede)}</span></span>`}
        <button class="sync s-${st[0]}" data-act="sync" title="${esc(S.syncError || '')}">${esc(st[1])}</button>
      </div>
      ${admin && S.sedeMenu ? `<div class="sede-menu" data-key="sede-menu">${S.sedes.map(s => `<button class="chip ${mismaSede(s, S.sede) ? 'on' : ''}" data-act="sede" data-v="${esc(s)}">${esc(s)}</button>`).join('')}</div>` : ''}
      <div class="f-titulo"><span class="f-dia">${esc(fechaLarga(S.fecha))}</span></div>
      ${tiraDias()}
      ${S.fecha !== hoy() ? '<button class="volver-hoy" data-act="ir-hoy">Volver a hoy</button>' : ''}
    </div>
    <svg class="ola" viewBox="0 0 400 28" preserveAspectRatio="none" aria-hidden="true"><path d="M0 0H400V12C350 28 300 28 250 16S150 0 100 10 30 24 0 16Z"/></svg>`);
}

function construirNav() {
  const nav = $('#nav'); if (!nav) return;
  const t = tabsVisibles();
  const firma = t.map(x => x[0]).join(',');
  if (nav.dataset.firma === firma) return;
  nav.dataset.firma = firma;
  nav.style.setProperty('--n', t.length);
  nav.innerHTML = '<span class="ind"></span>' + t.map(x => `<button data-act="tab" data-v="${x[0]}"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${x[2]}</svg><span>${x[1]}</span></button>`).join('');
}
function actualizarNav() {
  const nav = $('#nav'); if (!nav) return;
  const ts = tabsVisibles().map(x => x[0]);
  nav.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === S.tab));
  const ind = nav.querySelector('.ind'); if (ind) { ind.style.opacity = ts.indexOf(S.tab) < 0 ? '0' : '1'; if (ts.indexOf(S.tab) >= 0) ind.style.transform = 'translateX(' + (ts.indexOf(S.tab) * 100) + '%)'; }
}

function chips(field, opciones, valor, extra) {
  return `<div class="chips">${opciones.map(o => {
    const v = Array.isArray(o) ? o[0] : o, l = Array.isArray(o) ? o[1] : o;
    return `<button type="button" class="chip ${String(valor) === String(v) ? 'on' : ''}" data-act="${extra || 'set'}" data-f="${field}" data-v="${esc(v)}">${l}</button>`;
  }).join('')}</div>`;
}
function stepper(act, field, valor, min) {
  return `<div class="stepper"><button type="button" data-act="${act}" data-f="${esc(field)}" data-v="-1" ${valor <= min ? 'disabled' : ''} aria-label="Quitar uno">−</button><b data-count="${valor}" data-t="n">${valor}</b><button type="button" data-act="${act}" data-f="${esc(field)}" data-v="1" aria-label="Agregar uno">+</button></div>`;
}
function pulseraVis(color) { return `<span class="pulsera-vis" style="--c:${colorHex(color)}" aria-hidden="true"></span>`; }
function seccion(titulo, cuerpo, key, extra) {
  return `<section class="paso ${extra || ''}" data-key="${key}"><h2 class="paso-h">${titulo}</h2>${cuerpo}</section>`;
}

/* ---------- Vender ---------- */
function grupoEntrada(e) {
  if (e.gratis) return 'gratis';
  if (e.rot || e.minutos > 0 || e.id === 'full' || /full|d[ií]a/i.test(e.nombre)) return 'parque';
  return 'juego';
}
function vistaVender() {
  if (diaCerrado()) {
    return `<section class="vacio-card" data-key="reg-cerrado">
      <div class="vacio-ic">${ICON.lock}</div>
      <h2>${cerradaC(cierreLugar()) ? 'Este día ya no acepta ventas' : 'Tu caja está cerrada'}</h2>
      <p>${cerradaC(cierreLugar()) ? 'La caja de ' + esc(S.sede) + ' ya se cerró.' : 'Ya cerraste tu caja de este día.'} ${S.fecha !== hoy() ? 'Para vender, vuelve al día de hoy.' : 'Si hay que corregir algo, un administrador puede reabrirla desde la pestaña Caja.'}</p>
      ${S.fecha !== hoy() ? '<button class="btn coral" data-act="ir-hoy">Ir a hoy</button>' : '<button class="btn" data-act="tab" data-v="caja">Ver la caja</button>'}
    </section>`;
  }
  const f = S.venta, c = S.config;
  const prev = S.editId ? S.registros.find(r => r.id === S.editId) : null;
  const lineas = lineasDelCarrito(), prods = productosDelCarrito();
  const total = totalCarrito();
  const colRot = colorRotActual();
  const st = stockHoy();
  const entrada = horaVenta();
  const otroDia = S.fecha !== hoy() && !prev;
  const dev = enteroDe(f.devolucion) || 0;
  const conTiempo = lineas.filter(l => l.minutos > 0);
  const hayRot = lineas.some(l => l.rot);
  const nPul = lineas.reduce((s, l) => s + l.cant, 0);

  // Una fila por cosa que se vende: tocar la fila suma uno; − y + a la derecha.
  const filaEnt = e => {
    const n = +f.ents[e.id] || 0;
    const sinPrecio = !e.gratis && !(e.precio > 0);
    const color = e.rot ? colRot : e.color;
    const s = st['pulsera:' + color];
    const det = [e.minutos > 0 ? (e.minutos % 60 ? e.minutos + ' min' : (e.minutos / 60) + (e.minutos === 60 ? ' hora' : ' horas')) : grupoEntrada(e) === 'parque' ? 'todo el día' : '',
      String(color)].filter(Boolean).join(' · ');
    return `<div class="item ${n ? 'on' : ''} ${sinPrecio ? 'off' : ''}" data-key="e-${esc(e.id)}">
      <button type="button" class="item-main" data-act="ent" data-v="${esc(e.id)}" ${sinPrecio ? 'disabled' : ''}>
        <span class="item-pul" style="--c:${colorHex(color)}"></span>
        <span class="item-txt"><b>${esc(e.nombre)}</b><small>${esc(det)}${s && s.queda != null && s.queda <= 10 ? ` · <em>quedan ${s.queda}</em>` : ''}</small></span>
        <span class="item-precio">${sinPrecio ? '<em>Sin precio</em>' : e.gratis ? 'Gratis' : fmt(e.precio)}</span>
      </button>
      ${sinPrecio ? '' : `<div class="item-n">${n ? `<button type="button" data-act="ent-" data-v="${esc(e.id)}" aria-label="Quitar uno">−</button><b data-count="${n}" data-t="n">${n}</b>` : ''}<button type="button" class="mas" data-act="ent" data-v="${esc(e.id)}" aria-label="Agregar uno">+</button></div>`}
    </div>`;
  };
  const filaProd = p => {
    const n = +f.prods[p.id] || 0;
    const s = st[p.id];
    const orig = f.orig ? (f.orig.productos.find(x => x.id === p.id) || { cant: 0 }).cant : 0;
    let q = '';
    if (s && s.queda != null) {
      const queda = s.queda - (n - orig);
      if (queda <= p.aviso_bajo) q = ` · <em>${queda < 0 ? 'faltan ' + (-queda) : 'quedan ' + queda}</em>`;
    }
    return `<div class="item ${n ? 'on' : ''}" data-key="p-${esc(p.id)}">
      <button type="button" class="item-main" data-act="pstep" data-f="${esc(p.id)}" data-v="1">
        <span class="item-pul prod"></span>
        <span class="item-txt"><b>${esc(p.nombre)}</b>${q ? `<small>${q.slice(3)}</small>` : ''}</span>
        <span class="item-precio">${fmt(p.precio)}</span>
      </button>
      <div class="item-n">${n ? `<button type="button" data-act="pstep" data-f="${esc(p.id)}" data-v="-1" aria-label="Quitar uno">−</button><b data-count="${n}" data-t="n">${n}</b>` : ''}<button type="button" class="mas" data-act="pstep" data-f="${esc(p.id)}" data-v="1" aria-label="Agregar uno">+</button></div>
    </div>`;
  };
  const grupo = (titulo, lista, key) => lista.length ? `<div class="grupo" data-key="${key}"><h3 class="grupo-h">${titulo}</h3>${lista.join('')}</div>` : '';
  const ents = c.entradas;
  const sinPrecio = ents.some(e => !e.gratis && !(e.precio > 0));

  // Pulseras a entregar: lo que hay que pasarle al cliente, en grande
  const porColor = {};
  lineas.forEach(l => { if (!porColor[l.color]) porColor[l.color] = { cant: 0, sale: '' }; porColor[l.color].cant += l.cant; if (l.minutos) porColor[l.color].sale = sumarMin(entrada, l.minutos); });
  const cruzan = hayRot ? rotativosQueCruzan(entrada, S.registros, S.editId).filter(t => t.entrada !== entrada) : [];
  const resumenCarrito = lineas.map(l => l.cant + ' × ' + l.nombre).concat(prods.map(p => p.cant + ' × ' + p.nombre.toLowerCase())).join(', ');

  return `${prev ? `<div class="editando" data-key="editando"><div><b>Editando ${esc(prev.nombre)}</b><small>La registró ${esc(prev.creadoPor || '?')} a las ${esc(horaDe(prev.creadoEn))}</small></div><button class="btn sm" data-act="cancelar">Cancelar</button></div>` : ''}
  ${otroDia ? `<p class="aviso-dia" data-key="otro-dia">Estás vendiendo en el ${esc(fechaLarga(S.fecha))}, no hoy.</p>` : ''}
  <section class="paso" data-key="s-que">
    <h2 class="paso-h"><span class="paso-n">1</span>¿Qué compran?</h2>
    ${grupo('Parque', ents.filter(e => grupoEntrada(e) === 'parque').map(filaEnt), 'g-parque')}
    ${grupo('Juegos', ents.filter(e => grupoEntrada(e) === 'juego').map(filaEnt), 'g-juegos')}
    ${grupo('Gratis', ents.filter(e => grupoEntrada(e) === 'gratis').map(filaEnt), 'g-gratis')}
    ${grupo('Productos', c.productos.map(filaProd), 'g-prods')}
    ${sinPrecio && esAdmin() ? '<p class="ayuda" data-key="sin-precio">Lo que dice "Sin precio" se activa poniéndole precio en Ajustes (toca tu nombre arriba).</p>' : ''}
  </section>

  ${lineas.length ? `<section class="entrega" data-key="entrega">
    <p class="entrega-t">Entrega ${plural(nPul, 'pulsera', 'pulseras')}</p>
    <div class="entrega-pul">${Object.keys(porColor).map(col => `<div class="ep" data-key="ep-${esc(col)}" style="--c:${colorHex(col)}"><i></i><b>${porColor[col].cant}</b><span>${esc(col)}${porColor[col].sale ? `<small>salen ${porColor[col].sale}</small>` : ''}</span></div>`).join('')}</div>
    ${hayRot && !DEMO && (S.syncState === 'offline' || !navigator.onLine) ? '<p class="aviso-dia" data-key="sin-senal-color">Sin señal: este teléfono no ve lo que se vende en el otro. Antes de entregar, confirma el color con la otra persona que está vendiendo.</p>' : ''}
    <button type="button" class="link" data-act="ver-mas" data-v="hora">${f.abrir === 'hora' ? 'Listo' : conTiempo.length ? 'Cambiar hora o color' : 'Cambiar color'}</button>
    ${f.abrir === 'hora' ? `<div class="ajuste" data-key="aj-hora">
      ${conTiempo.length ? `<p class="sub-t">Entran a las</p>
      <div class="hora-paso"><button type="button" data-act="hora" data-v="-5" aria-label="5 minutos antes">−5</button><b>${esc(entrada)}</b><button type="button" data-act="hora" data-v="5" aria-label="5 minutos después">+5</button></div>
      ${entradaAutoActiva() ? `<p class="ayuda">Son las ${ahoraHM()}: el turno parte a los 5 minutos siguientes.</p>` : ''}` : ''}
      ${hayRot ? `<p class="sub-t">Color del turno${f.colorManual ? ' (elegido a mano)' : ''}</p>
      <div class="colores-media">${c.colores_media.map(col => {
        const ocupado = cruzan.find(t => t.color === col);
        return `<button type="button" class="col-chip ${col === colRot ? 'on' : ''} ${ocupado ? 'ocupado' : ''}" data-act="pulsera" data-v="${esc(col)}"><i style="background:${colorHex(col)}"></i><span>${esc(col)}</span>${ocupado ? `<small>sale ${esc(ocupado.salida)}</small>` : ''}</button>`;
      }).join('')}</div>` : ''}
      ${lineas.filter(l => !l.rot).map(l => `<p class="sub-t">Color de ${esc(l.nombre)}</p>
      <div class="colores-media colores-fijos" data-key="cf-${esc(l.id)}">${S.config.pulseras.map(col => `<button type="button" class="col-chip ${col === l.color ? 'on' : ''}" data-act="color-linea" data-f="${esc(l.id)}" data-v="${esc(col)}"><i style="background:${colorHex(col)}"></i><span>${esc(col)}</span></button>`).join('')}</div>`).join('')}
      <p class="ayuda">Si se acabó un color, elige otro: el stock se descuenta del color que entregues.</p>
    </div>` : ''}
  </section>` : ''}

  <section class="paso" data-key="s-pago">
    <h2 class="paso-h"><span class="paso-n">2</span>¿Cómo pagan?</h2>
    <div class="tiles medios" style="--n:${c.medios_pago.length + (mixtoOk() ? 1 : 0)}">${c.medios_pago.map(m => `<button type="button" class="tile pago ${f.medio === m ? 'on' : ''}" data-act="set" data-f="medio" data-v="${esc(m)}">${ICON[sinTildes(m)] || ICON.efectivo}<b>${esc(m)}</b></button>`).join('')}${mixtoOk() ? `<button type="button" class="tile pago ${f.medio === 'Mixto' ? 'on' : ''}" data-act="set" data-f="medio" data-v="Mixto">${ICON.efectivo}<b>Efectivo y débito</b></button>` : ''}</div>
    ${f.medio === 'Mixto' ? (() => { const tot = totalCarrito(), ef = enteroDe(f.pagoEf) || 0, deb = tot - ef; return `<div class="ajuste mixto" data-key="aj-mixto">
      <label class="lbl" for="f-pagoef">¿Cuánto pagan en efectivo?</label>
      <input id="f-pagoef" class="inp" data-field="pagoEf" inputmode="numeric" value="${esc(f.pagoEf || '')}" placeholder="$0" autocomplete="off">
      <p class="mixto-deb ${ef > 0 && deb <= 0 ? 'err' : ''}">${ef > 0 && deb <= 0 ? 'El efectivo no puede ser igual o mayor que el total (' + fmt(tot) + ').' : `Con débito: <b>${fmt(Math.max(0, deb))}</b> <small>pásalo por la máquina</small>`}</p>
    </div>`; })() : ''}
    ${!descuentosOk() ? '' : f.abrir === 'desc' || f.desc ? (() => { const br = totalCarrito(), d = enteroDe(f.desc) || 0; return `<div class="ajuste" data-key="aj-desc">
      <label class="lbl" for="f-desc">Descuento (en pesos)</label>
      <input id="f-desc" class="inp" data-field="desc" inputmode="numeric" value="${esc(f.desc || '')}" placeholder="$0" autocomplete="off">
      <div class="chips desc-rap">${[10, 20, 50].map(pc => `<button type="button" class="chip" data-act="desc-pc" data-v="${pc}">${pc}%</button>`).join('')}</div>
      <label class="lbl" for="f-descmot">Motivo${esAdmin() ? ' (opcional)' : ''}</label>
      <input id="f-descmot" class="inp" data-field="descMot" value="${esc(f.descMot || '')}" placeholder="Ej: cliente frecuente, cumpleaños" autocomplete="off">
      <p class="ayuda">${d > 0 && d < br ? 'Total con descuento: <b>' + fmt(br - d) + '</b>. ' : ''}${esAdmin() ? 'Como administrador, el descuento se aplica al tiro.' : 'Queda pendiente hasta que un administrador lo apruebe; te llega el aviso aquí.'}</p>
    </div>`; })() : `<button type="button" class="link" data-act="ver-mas" data-v="desc" data-key="l-desc">+ Descuento</button>`}
    ${f.abrir === 'nota' || f.nombre || f.obs || prev || lineas.some(l => !l.rot && !l.color && +l.minutos > 0) ? `<div class="ajuste" data-key="aj-nota">
      <label class="lbl" for="f-nombre">${lineas.some(l => !l.rot && !l.color && +l.minutos > 0) ? 'Nombre del grupo (obligatorio: aquí no hay pulsera)' : 'Nombre o referencia'}</label>
      <input id="f-nombre" class="inp" data-field="nombre" value="${esc(f.nombre)}" placeholder="Ej: familia del quitasol azul" autocomplete="off" autocapitalize="sentences" enterkeyhint="done">
      <label class="lbl" for="f-obs">Nota</label>
      <input id="f-obs" class="inp" data-field="obs" value="${esc(f.obs)}" placeholder="Opcional" autocomplete="off">
      ${prev ? `<label class="lbl" for="f-dev">Devolución al cliente (en efectivo)</label>
      <input id="f-dev" class="inp" data-field="devolucion" inputmode="numeric" value="${esc(f.devolucion)}" placeholder="$0">` : ''}
    </div>` : `<button type="button" class="link" data-act="ver-mas" data-v="nota" data-key="l-nota">+ Agregar nombre o nota</button>`}
  </section>
  ${prev && f.abrir === 'anular' ? `<section class="paso anular-panel" data-key="anular-panel">
    <h2 class="paso-h">Anular ${esc(prev.nombre)}</h2>
    <p class="ayuda">No se cobra nada. ¿Qué pasó con las pulseras que ya se entregaron?</p>
    <button class="btn" data-act="anular-ok" data-f="${prev.id}" data-v="devueltas"><b>Las devolvieron enteras</b><small>Vuelven al stock</small></button>
    <button class="btn coral" data-act="anular-ok" data-f="${prev.id}" data-v="rotas"><b>Se tuvieron que romper</b><small>Se descuentan del stock como rotas</small></button>
    <button class="link" data-act="ver-mas" data-v="anular">No anular</button>
  </section>` : prev ? `<button class="btn quitar" data-act="${prev.estado === 'anulado' ? 'restaurar' : 'anular'}" data-v="${prev.id}">${prev.estado === 'anulado' ? 'Restaurar esta venta' : 'Cancelaron: anular esta venta'}</button>` : ''}
  <div class="accion" data-key="accion">
    <div class="acc-total"><small>${resumenCarrito ? esc(resumenCarrito) : 'Toca lo que compran'}${prev && dev ? ' · devolución ' + fmt(dev) : ''}</small><b>${cnt(total)}</b></div>
    <button class="btn coral" data-act="guardar" ${S.servidorViejo || (!lineas.length && !prods.length) ? 'disabled' : ''}>${prev ? 'Guardar' : 'Cobrar'}</button>
  </div>`;
}

/* ---------- En el agua ---------- */
function anillo(e, color) {
  const C = 2 * Math.PI * 22;
  const resto = e.pct == null ? 0 : Math.max(0, 100 - e.pct);
  const off = C * (1 - resto / 100);
  return `<div class="anillo ${e.cls}" style="--c:${colorHex(color)}">
    <svg viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="22" class="a-fondo"/><circle cx="26" cy="26" r="22" class="a-arco" style="stroke-dasharray:${C.toFixed(1)};stroke-dashoffset:${off.toFixed(1)}"/></svg>
    <span><b>${esc(e.corto)}</b><small>${e.cls === 'prox' ? 'entran' : 'min'}</small></span>
  </div>`;
}
function tarjetaTurno(t) {
  const e = estadoTurno(t);
  return `<article class="g g-vivo ${e.cls}" data-key="t-${t.id}" data-act="edit" data-v="${t.v.id}">
    ${anillo(e, t.color)}
    <div class="g-info"><b class="g-nom">${t.color ? 'Pulsera ' + esc(String(t.color)) : esc(t.nombre)}</b>
      <div class="tags"><span class="tag pul" style="--c:${colorHex(t.color)}"><i></i>${esc(t.l.nombre)}</span><span class="tag">${t.color ? plural(t.cant, 'pulsera', 'pulseras') : plural(t.cant, 'persona', 'personas')}</span></div>
      <small>${t.color ? esc(t.nombre) + ' · ' : ''}${esc(e.txt)}${t.v.ingreso && !sinMarca(t.v) ? ' · entró ' + esc(String(t.v.ingreso).split(' ').pop()) : ''}</small>
      ${esperaIngreso(t.v) && marcaIngresoOk() && S.fecha === hoy() ? `<button type="button" class="btn mini entro" data-act="entro" data-v="${t.v.id}">Entraron ahora</button>` : ''}</div>
  </article>`;
}
function textoRotas(x) {
  const m = {};
  Calc.rotasDe(x).forEach(r => { m[r.color] = (m[r.color] || 0) + r.cant; });
  return Object.keys(m).map(c => m[c] + ' ' + c).join(', ');
}
function filaVenta(x) {
  const ls = Calc.lineasDe(x), ps = Calc.productosDe(x);
  const partes = ls.map(l => l.cant + ' × ' + l.nombre).concat(ps.map(p => p.cant + ' × ' + p.nombre));
  const quien = 'Registró ' + (x.creadoPor || '?') + ' ' + horaDe(x.creadoEn) +
    (x.editadoPor ? (x.estado === 'anulado' ? ', anuló ' : ', editó ') + x.editadoPor + ' ' + horaDe(x.editadoEn) : '');
  return `<article class="g g-fila ${x.estado === 'anulado' ? 'anulado' : ''}" data-key="v-${x.id}" data-act="edit" data-v="${x.id}">
    <span class="pul-dots">${ls.filter(l => l.color).map(l => `<i style="--c:${colorHex(l.color)}"></i>`).join('') || '<i style="--c:var(--line)"></i>'}</span>
    <div class="g-info"><b class="g-nom">${esc(x.nombre)} <span class="muted">${esc(x.entrada)}</span></b><small>${esc(partes.join(', '))}</small>
      ${+x.devolucion ? `<small class="g-dev">Devolución de ${fmt(x.devolucion)}</small>` : ''}
      ${Calc.rotasDe(x).length ? `<small class="g-dev">Pulseras rotas: ${esc(textoRotas(x))}</small>` : ''}
      ${x.obs ? `<small class="g-obs">${esc(x.obs)}</small>` : ''}
      ${+x.descuento ? `<small class="g-desc ${esc(x.descuentoEstado)}">Descuento ${fmt(x.descuento)} · ${esc(textoEstadoDesc(x))}${x.descuentoMotivo ? ' · ' + esc(x.descuentoMotivo) : ''}</small>` : ''}
      <small class="g-quien">${esc(quien)}</small></div>
    <div class="g-monto"><b>${fmt(x.total)}</b><small>${esc(Calc.textoPago(x, fmt))}</small></div>
  </article>`;
}
function bloque(titulo, n, html, key) {
  if (!n) return '';
  return `<section class="bloque" data-key="${key}"><h2 class="bloque-h">${titulo}<span class="cuenta">${n}</span></h2>${html}</section>`;
}
function vistaGrupos() {
  const R = Calc.resumen(S.registros, S.gastos, S.config);
  const ventas = S.registros.slice().sort((a, b) => minutosDe(b.entrada) - minutosDe(a.entrada));
  const esHoy = S.fecha === hoy();
  const ctrl = esControl();
  const probar = PRUEBA && esHoy && !diaCerrado() && !ctrl ? `<section class="prueba-pie" data-key="probar-alerta">
      <p><b>¿Quieres ver la alerta?</b> Crea un grupo que termina en 1 minuto. Deja la app abierta y con volumen.</p>
      <button class="btn coral" data-act="probar-alerta">Probar la alerta</button>
    </section>` : '';
  if (!ventas.length) {
    return `${probar}<section class="vacio-card" data-key="vacio">
      <div class="vacio-ic">${iconoOla(48)}</div>
      <h2>${ctrl ? 'Todavía no hay grupos' : 'Todavía no hay ventas'}</h2>
      <p>Las ventas de ${esc(S.sede)} del ${esc(fechaLarga(S.fecha).toLowerCase())} aparecen aquí, con el tiempo que le queda a cada pulsera.</p>
      ${diaCerrado() || ctrl ? '' : '<button class="btn coral" data-act="tab" data-v="vender">Hacer la primera venta</button>'}
    </section>`;
  }
  const turnos = turnosDe(S.registros);
  const agua = [], prox = [];
  if (esHoy) turnos.forEach(t => { const e = estadoTurno(t); if (e.cls === 'activo' || e.cls === 'pronto') agua.push(t); else if (e.cls.indexOf('prox') === 0) prox.push(t); });
  agua.sort((a, b) => segSal(a) - segSal(b));
  const enAgua = agua.reduce((s, t) => s + t.cant, 0);
  const personas = Array.from(new Set(ventas.map(v => v.creadoPor).filter(Boolean)));
  if (S.filtroPersona && personas.indexOf(S.filtroPersona) < 0) S.filtroPersona = '';
  const fp = S.filtroPersona;
  const deFiltro = v => !fp || v.creadoPor === fp || v.editadoPor === fp;
  const vivas = ventas.filter(v => v.estado !== 'anulado' && deFiltro(v)), anuladas = ventas.filter(v => v.estado === 'anulado' && deFiltro(v));
  const filtro = personas.length > 1 ? `<div class="chips filtro-p" data-key="filtro-p"><button type="button" class="chip ${!fp ? 'on' : ''}" data-act="fpersona" data-v="">Todas</button>${personas.map(n => `<button type="button" class="chip ${fp === n ? 'on' : ''}" data-act="fpersona" data-v="${esc(n)}">${esc(n)}</button>`).join('')}</div>` : '';
  return `${probar}<section class="cifras" data-key="cifras">
      ${esHoy ? `<div class="c-agua"><b>${cnt(enAgua, 'n')}</b><small>${enAgua === 1 ? 'persona' : 'personas'} en el agua</small></div>` : ''}
      ${ctrl ? `<div><b>${cnt(prox.reduce((s, t) => s + t.cant, 0), 'n')}</b><small>por entrar</small></div>` : `<div><b>${cnt(R.ventas, 'n')}</b><small>${R.ventas === 1 ? 'venta' : 'ventas'} · ${plural(R.pulseras, 'pulsera', 'pulseras')}</small></div>
      ${esAdmin() ? `<div><b>${cnt(R.recaudado)}</b><small>recaudado</small></div>` : ''}`}
    </section>
    ${bloque('En el agua', agua.length, agua.map(tarjetaTurno).join(''), 'b-agua')}
    ${(() => { const pc = esHoy && marcaIngresoOk() ? esperandoPorColor() : {}; const cs = Object.keys(pc); return cs.length ? `<section class="bloque marcar-color" data-key="b-color"><h2 class="bloque-h">Marcar entrada por color</h2><p class="ayuda">Toca el color cuando ese grupo entre al agua; el tiempo parte en ese momento.</p><div class="mc-btns">${cs.map(c => `<button type="button" class="btn mc" data-act="entro-color" data-v="${esc(c)}" style="--c:${colorHex(c)}"><i></i><b>${esc(c)}</b><small>${plural(pc[c].cant, 'pulsera', 'pulseras')}</small></button>`).join('')}</div></section>` : ''; })()}
    ${bloque('Por entrar', prox.length, prox.map(tarjetaTurno).join(''), 'b-prox')}
    ${ctrl ? (esHoy ? '' : '<p class="muted" data-key="ctrl-otro">Aquí se ven los grupos de hoy.</p>') : `${personas.length > 1 ? `<section class="bloque" data-key="b-filtro"><h2 class="bloque-h">Ver ventas de</h2>${filtro}</section>` : ''}
    ${bloque(fp ? 'Ventas de ' + esc(fp) : 'Ventas del día', vivas.length, vivas.map(filaVenta).join(''), 'b-ventas')}
    ${bloque('Anuladas', anuladas.length, anuladas.map(filaVenta).join(''), 'b-anul')}`}`;
}

/* ---------- Inventario ---------- */
function vistaInventario() {
  const st = stockHoy();
  const f = S.iform;
  const cerrado = diaCerrado();
  const items = idsInventario();
  if (!f.producto || items.indexOf(f.producto) < 0) f.producto = items[0] || '';
  const tipo = TIPOS_MOV.find(t => t[0] === f.tipo) || TIPOS_MOV[0];
  const movs = S.inventario.slice().reverse();
  const R = Calc.resumen(S.registros, S.gastos, S.config);
  const fuenteTxt = { conteo: 'contado hoy', anterior: 'quedó de antes', sin: '' };
  const tipoTxt = { inicial: 'Stock al abrir', ingreso: 'Llegó mercadería', ajuste: 'Corrección por conteo' };

  const prodCard = p => {
    const s = st[p.id];
    const conocido = s.queda != null;
    const cls = !conocido ? 'sin' : s.queda < 0 ? 'neg' : s.queda <= p.aviso_bajo ? 'bajo' : 'ok';
    const base = (s.inicio || 0) + s.entradas;
    const pct = conocido && base > 0 ? Math.max(0, Math.min(100, s.queda / base * 100)) : 0;
    return `<section class="card prod ${cls}" data-key="p-${esc(p.id)}">
      <div class="p-top">
        <div><h2>${esc(p.nombre)}</h2><small>${fmt(p.precio)} cada una</small></div>
        <div class="p-queda">${conocido ? `<b>${cnt(s.queda, 'n')}</b><small>${s.queda === 1 ? 'queda' : 'quedan'}</small>` : '<b>?</b><small>falta contar</small>'}</div>
      </div>
      ${conocido ? `<div class="p-barra"><span style="width:${pct}%"></span></div>` : ''}
      <div class="p-grid">
        <div><small>Al abrir</small><b>${s.inicio == null ? '–' : s.inicio}</b>${s.inicio != null ? `<em>${fuenteTxt[s.fuente]}</em>` : ''}</div>
        <div><small>Llegaron</small><b>+${s.entradas}</b></div>
        <div><small>Vendidas</small><b>−${s.vendidas}</b></div>
        <div><small>Ajustes</small><b>${s.ajustes > 0 ? '+' : ''}${s.ajustes}</b></div>
      </div>
    </section>`;
  };
  const pulCard = col => {
    const s = st['pulsera:' + col] || { queda: null, vendidas: 0 };
    const g = (R.porColor[col] || {}).gratis || 0, rot = (R.porColor[col] || {}).rotas || 0;
    const cls = s.queda == null ? 'sin' : s.queda < 0 ? 'neg' : s.queda <= 10 ? 'bajo' : '';
    return `<button type="button" class="pul-card ${cls} ${f.producto === 'pulsera:' + col ? 'sel' : ''}" data-key="pc-${esc(col)}" data-act="iset" data-f="producto" data-v="pulsera:${esc(col)}">
      <span class="pc-banda" style="--c:${colorHex(col)}"></span>
      <span class="pc-nom">${esc(col)}</span>
      <b>${s.queda == null ? '?' : s.queda}</b><small>${s.queda == null ? 'falta contar' : 'quedan'}</small>
      <span class="pc-hoy">${s.vendidas ? 'Salieron hoy: ' + s.vendidas + ([g ? g + ' gratis' : '', rot ? rot + ' rotas' : ''].filter(Boolean).length ? ' (' + [g ? g + ' gratis' : '', rot ? rot + ' rotas' : ''].filter(Boolean).join(', ') + ')' : '') : 'Sin entregas hoy'}</span>
    </button>`;
  };

  return `${S.config.productos.map(prodCard).join('')}
  <section class="card" data-key="pulseras">
    <h2 class="card-h">Pulseras</h2>
    <p class="ayuda">Cada entrada, juego, free pass y cortesía descuenta una pulsera de su color. Toca un color para anotar su stock abajo.</p>
    <div class="pul-grid">${S.config.pulseras.map(pulCard).join('')}</div>
  </section>

  ${cerrado ? '' : `<section class="card" data-key="mov-form">
    <h2 class="card-h">Anotar en el inventario</h2>
    ${S.fecha !== hoy() ? `<p class="aviso-dia" data-key="inv-otro-dia">Ojo: estás anotando en el <b>${esc(fechaLarga(S.fecha))}</b>, no hoy. Las ventas de ese día se descuentan de lo que anotes y el resultado pasa a los días siguientes. Para anotar lo de hoy, toca <b>Hoy</b> arriba.</p>` : ''}
    <p class="sub-t">¿Qué?</p>
    ${chips('producto', items.map(id => [id, id.indexOf('pulsera:') === 0 ? `<i class="chip-dot" style="background:${colorHex(id.slice(8))}"></i>${esc(id.slice(8))}` : esc(nombreItem(id))]), f.producto, 'iset')}
    <p class="sub-t">¿Qué pasó?</p>
    ${chips('tipo', TIPOS_MOV.map(t => [t[0], t[1]]), f.tipo, 'iset')}
    <label class="lbl" for="i-cant">${esc(nombreItem(f.producto))}: ${tipo[2].toLowerCase()}</label>
    <div class="row2">
      <input id="i-cant" class="inp" data-ifield="cantidad" value="${esc(f.cantidad)}" inputmode="numeric" placeholder="Cantidad" autocomplete="off">
      <input class="inp" data-ifield="nota" value="${esc(f.nota)}" placeholder="Nota (opcional)" autocomplete="off">
    </div>
    ${f.tipo === 'conteo' ? '<p class="ayuda" data-key="ayuda-conteo">Cuenta lo que hay físicamente. Si no coincide con lo que dice la app, se corrige y queda anotada la diferencia.</p>' : ''}
    <button class="btn coral" data-act="guardar-mov">Guardar</button>
  </section>`}

  <section class="card" data-key="movs">
    <h2 class="card-h">Movimientos del día</h2>
    ${movs.length ? movs.map(m => {
      const anul = m.estado === 'anulado';
      const signo = m.tipo === 'ingreso' ? '+' + m.cantidad : m.tipo === 'ajuste' ? (m.cantidad > 0 ? '+' : '') + m.cantidad : String(m.cantidad);
      return `<div class="fila mov ${anul ? 'anulado' : ''}" data-key="mv-${m.id}"><span>${esc(tipoTxt[m.tipo] || m.tipo)}, ${esc(nombreItem(m.producto))}<small>${esc(m.creadoPor || '')} a las ${esc(horaDe(m.creadoEn))}${m.nota ? '. ' + esc(m.nota) : ''}${anul ? '. Anulado por ' + esc(m.editadoPor || '') : ''}</small></span><b>${esc(signo)}</b>${anul || cerrado ? '' : `<button class="x" data-act="anular-mov" data-v="${m.id}" aria-label="Anular movimiento">×</button>`}</div>`;
    }).join('') : '<p class="muted" data-key="sin-mov">Nada anotado hoy. Las ventas se descuentan solas.</p>'}
  </section>
  <p class="pie">Para agregar productos o cambiar precios, usa las pestañas Productos y Entradas de la planilla.</p>`;
}


function tablaPersonas(pp, key) {
  const ns = Object.keys(pp || {}).sort((a, b) => pp[b].monto - pp[a].monto);
  if (!ns.length) return '';
  return `<section class="card" data-key="${key}">
    <h2 class="card-h">Quién registró qué</h2>
    <p class="ayuda">Cada venta queda a nombre de quien la anotó. Si algo no cuadra, aquí se ve quién cobró cuánto y en qué.</p>
    ${ns.map(n => {
      const x = pp[n];
      const verEd = x.editadas && key === 'personas' && esAdmin();
      const extra = [x.devol ? 'devolvió ' + fmt(x.devol) : '', x.gastos ? 'gastos ' + fmt(x.gastos) : '', x.editadas && !verEd ? plural(x.editadas, 'edición', 'ediciones') : '', x.anuladas ? plural(x.anuladas, 'anulación', 'anulaciones') : '', x.rotas ? plural(x.rotas, 'pulsera rota', 'pulseras rotas') : ''].filter(Boolean);
      return `<div class="persona" data-key="pp-${esc(n)}">
        <span class="avatar sm">${inicial(n)}</span>
        <div class="pe-txt"><b>${esc(n)}</b><small>${plural(x.ventas, 'venta', 'ventas')} · ${plural(x.pulseras, 'pulsera', 'pulseras')}${x.gratis ? ' (' + x.gratis + ' gratis)' : ''}</small>
          <small>Efectivo ${fmt(x.efectivo)} · Débito ${fmt(x.debito)}${x.otros ? ' · Otros ' + fmt(x.otros) : ''}</small>
          ${extra.length ? `<small class="pe-extra">${esc(extra.join(' · '))}</small>` : ''}
          ${verEd ? `<button type="button" class="btn mini ver-ed" data-act="ver-ediciones" data-v="${esc(n)}">Ver ${plural(x.editadas, 'edición', 'ediciones')}</button>` : ''}</div>
        <b class="pe-monto">${fmt(x.monto)}</b>
      </div>`;
    }).join('')}
  </section>`;
}
/* ---------- Caja ---------- */
function difTexto(d) {
  if (d === 0) return '<span class="dif ok">Cuadra</span>';
  return `<span class="dif ${d > 0 ? 'sobra' : 'falta'}">${d > 0 ? 'Sobran' : 'Faltan'} ${fmt(Math.abs(d))}</span>`;
}
function vistaCaja() {
  // Con cajas por persona: cada uno ve y cuadra solo lo que registró; un administrador ve además el lugar completo y las cajas de todos
  const pp = porPersona(), adm = esAdmin();
  const Rlugar = Calc.resumen(S.registros, S.gastos, S.config);
  const Rm = pp ? resumenDe(S.user.nombre) : Rlugar;       // mi caja
  const R = adm ? Rlugar : Rm;                              // lo que se muestra en Lo vendido, pulseras y gastos
  const C = miCierre();
  const g = S.gform, c = S.config;
  const cerrado = diaCerrado();
  const conMiCaja = !pp || !adm || Rm.ventas > 0 || Rm.listaGastos.length > 0 || !!C;
  const st = stockHoy();
  const fila = (l, v, cls, key) => `<div class="fila ${cls || ''}"${key ? ` data-key="${key}"` : ''}><span>${l}</span><b>${v}</b></div>`;
  const medios = c.medios_pago.slice();
  Object.keys(R.porMedio).forEach(m => { if (medios.indexOf(m) < 0) medios.push(m); });
  const suma = medios.reduce((s, m) => s + (R.porMedio[m] || 0), 0);
  const Cv = cerradaC(cierreLugar()) ? cierreLugar() : C;   // el cierre que se muestra como cerrado
  const contado = cerrado ? (Cv.efectivoContado === '' || Cv.efectivoContado == null ? null : +Cv.efectivoContado) : enteroDe(S.cform.efectivo);
  const maquina = cerrado ? (Cv.debitoMaquina === '' || Cv.debitoMaquina == null ? null : +Cv.debitoMaquina) : enteroDe(S.cform.debito);
  const cajas = pp && adm ? personasDelDia().map(p => {
    const Rp = resumenDe(p), cp = cajaDe(p), ce = cerradaC(cp);
    const num = v => v === '' || v == null ? null : +v;
    const ef = ce ? num(cp.efectivoContado) : null, mq = ce ? num(cp.debitoMaquina) : null;
    const estado = ce ? 'Cerró a las ' + esc(horaDe(cp.cerradoEn)) : (cp && cp.estado === 'reabierta' ? 'Reabierta, falta que vuelva a cerrar' : 'Caja abierta, todavía no cuadra');
    const linea = (txt, sist, cont, a, b) => `<div class="cp-l"><span>${txt}</span><span>${a} ${fmt(sist)}${ce ? ' · ' + b + ' ' + (cont == null ? 'no ingresado' : fmt(cont)) : ''}</span>${ce && cont != null ? difTexto(cont - sist) : ''}</div>`;
    return `<div class="caja-p" data-key="cp-${esc(p)}">
      <div class="cp-h"><b>${esc(p)}</b><small>${plural(Rp.ventas, 'venta', 'ventas')} · ${estado}</small></div>
      ${linea('Efectivo', Rp.efectivoEsperado, ef, 'debía haber', 'contó')}
      ${Rp.debito || mq ? linea('Débito', Rp.debito, mq, 'según app', 'máquina') : ''}
      ${ce ? `<button type="button" class="btn mini" data-act="reabrir" data-v="${esc(p)}">Reabrir caja de ${esc(p)}</button>` : ''}
    </div>`;
  }).join('') : '';

  // El total del día solo lo ve un administrador
  const faltaScript = adm && !pp && !DEMO && !cerradaC(cierreLugar()) && S.syncState !== 'offline';
  return `${faltaScript ? '<p class="aviso-dia" data-key="falta-script">Todavía hay una sola caja para todo el lugar: falta actualizar el Apps Script con la versión nueva (Implementar → Gestionar implementaciones → Nueva versión). Después, cierren y vuelvan a abrir la app.</p>' : ''}${esAdmin() ? `<section class="total-dia" data-key="total">
    <small>Total del día · ${esc(S.sede)}</small>
    <b class="t-num">${cnt(R.recaudado)}</b>
    ${R.devol ? `<small class="t-nota">Ya descontadas devoluciones por ${fmt(R.devol)}</small>` : ''}
    <div class="split" role="img" aria-label="Cómo se pagó">${suma ? medios.filter(m => R.porMedio[m] > 0).map(m => `<span style="flex-grow:${R.porMedio[m]};background:${COLOR_MEDIO[m] || '#90a4ae'}"></span>`).join('') : '<span class="vacia"></span>'}</div>
    <ul class="leyenda">${medios.map(m => `<li data-key="l-${esc(m)}"><i style="background:${COLOR_MEDIO[m] || '#90a4ae'}"></i><span>${esc(m)}</span><b>${cnt(R.porMedio[m] || 0)}</b></li>`).join('')}</ul>
  </section>` : ''}

  <section class="card" data-key="vendido">
    <h2 class="card-h">Lo vendido</h2>
    ${Object.keys(R.porEntrada).length ? Object.keys(R.porEntrada).map(k => { const e = R.porEntrada[k]; return fila(esc(e.nombre) + ` <small>${plural(e.cant, 'pulsera', 'pulseras')}</small>`, e.gratis ? 'Gratis' : cnt(e.monto), '', 've-' + k); }).join('')
      : '<p class="muted" data-key="sin-ent">Sin entradas vendidas.</p>'}
    ${Object.keys(R.porProducto).map(k => fila(esc(R.porProducto[k].nombre) + ` <small>${R.porProducto[k].cant} unidades</small>`, cnt(R.porProducto[k].monto), '', 'vp-' + k)).join('')}
  </section>

  <section class="card" data-key="pul-caja">
    <h2 class="card-h">Pulseras entregadas</h2>
    ${Object.keys(R.porColor).length ? ordenColores(Object.keys(R.porColor)).map(col => {
      const pc = R.porColor[col], s = st['pulsera:' + col];
      return `<div class="fila pul" data-key="pk-${esc(col)}"><span><i class="chip-dot" style="background:${colorHex(col)}"></i>${esc(col)}<small>${[pc.gratis ? pc.gratis + ' gratis' : '', pc.rotas ? pc.rotas + ' rotas por cancelación' : ''].filter(Boolean).join(' · ') || 'Todas pagadas'}${s && s.queda != null ? ' · quedan ' + s.queda : ''}</small></span><b>${pc.cant}</b></div>`;
    }).join('') + fila('Total' + (R.rotas ? ` <small>+ ${R.rotas} rotas</small>` : ''), `${R.pulseras}`, 'tot', 'pk-tot') : '<p class="muted" data-key="sin-pul">Todavía no se entregan pulseras.</p>'}
  </section>

  ${esAdmin() ? tablaPersonas(R.porPersona, 'personas') : ''}

  <section class="card" data-key="gastos">
    <h2 class="card-h">Gastos</h2>
    ${R.listaGastos.length ? R.listaGastos.map(x => `<div class="fila gasto" data-key="x-${x.id}"><span>${esc(x.concepto)}<small>${x.pagadoDesde === 'Efectivo' ? 'Con efectivo de la caja' : 'Pagado aparte'}, anotó ${esc(x.creadoPor || '')}</small></span><b>−${fmt(x.monto)}</b>${cerrado ? '' : `<button class="x" data-act="anular-gasto" data-v="${x.id}" aria-label="Anular gasto">×</button>`}</div>`).join('') : '<p class="muted" data-key="sin-gastos">Sin gastos anotados.</p>'}
    ${R.totalGastos ? fila('Total de gastos', '−' + fmt(R.totalGastos), 'tot neg', 'tg') : ''}
    ${cerrado ? '' : `<div class="gform" data-key="gform">
      <div class="chips mini">${['Almuerzo', 'Bencina', 'Hielo', 'Bolsas'].map(q => `<button type="button" class="chip" data-act="gq" data-v="${q}">${q}</button>`).join('')}</div>
      <div class="row2">
        <input class="inp" data-gfield="concepto" value="${esc(g.concepto)}" placeholder="En qué se gastó" autocomplete="off">
        <input class="inp" data-gfield="monto" value="${esc(g.monto)}" placeholder="Monto" inputmode="numeric">
      </div>
      <p class="sub-t">Se pagó con</p>
      ${chips('pagadoDesde', [['Efectivo', 'Efectivo de la caja'], ['Aparte', 'Pagado aparte']], g.pagadoDesde, 'gset')}
      <button class="btn" data-act="agregar-gasto">Anotar gasto</button>
    </div>`}
  </section>

  ${pp && adm ? `<section class="card" data-key="cajas"><h2 class="card-h">Cajas del día</h2>
    ${cajas || '<p class="muted" data-key="sin-cajas">Todavía nadie registra ventas hoy.</p>'}
    <p class="ayuda">Cada persona cuenta y cierra su propia caja. Aquí ves el cuadre que hizo cada persona; si alguien se equivocó, reabre su caja para que vuelva a contar.</p>
  </section>` : ''}

  ${conMiCaja ? `<section class="card cuadre" data-key="cuadre">
    <h2 class="card-h">${pp ? 'Cuadre de mi caja' : 'Cuadre de caja'}</h2>
    <p class="frase">${pp ? 'Lo que registraste tú' : 'Neto del día'} <b>${cnt(Rm.neto)}</b>${Rm.totalGastos ? ' (total menos gastos)' : ''}.</p>
    <div class="cq">
      <div class="cq-fila" data-key="cq-ef">
        <div><span>Efectivo que debe haber</span><b>${cnt(Rm.efectivoEsperado)}</b><small>cobrado ${fmt(Rm.efectivo)}${Rm.devol ? ' − devoluciones ' + fmt(Rm.devol) : ''}${Rm.gastosCaja ? ' − gastos de caja ' + fmt(Rm.gastosCaja) : ''}</small></div>
        ${cerrado ? `<div class="cq-in"><span>Contado</span><b>${contado == null ? 'No ingresado' : fmt(contado)}</b>${contado != null ? difTexto(contado - Rm.efectivoEsperado) : ''}</div>`
          : `<label class="cq-in"><span>Efectivo contado</span><input class="inp" data-cfield="efectivo" inputmode="numeric" value="${esc(S.cform.efectivo)}" placeholder="$0">${contado != null ? difTexto(contado - Rm.efectivoEsperado) : ''}</label>`}
      </div>
      <div class="cq-fila" data-key="cq-deb">
        <div><span>Débito según la app</span><b>${cnt(Rm.debito)}</b><small>suma de las ventas con débito</small></div>
        ${cerrado ? `<div class="cq-in"><span>Máquina</span><b>${maquina == null ? 'No ingresado' : fmt(maquina)}</b>${maquina != null ? difTexto(maquina - Rm.debito) : ''}</div>`
          : `<label class="cq-in"><span>Total de la máquina</span><input class="inp" data-cfield="debito" inputmode="numeric" value="${esc(S.cform.debito)}" placeholder="$0">${maquina != null ? difTexto(maquina - Rm.debito) : ''}</label>`}
      </div>
    </div>
  </section>

  </section>` : ''}

  <section class="card cierre ${cerrado ? 'cerrada' : ''}" data-key="cierre">
    ${cerrado ? `<div class="c-estado"><span class="cerrado-ic">${ICON.lock}</span><div><b>${pp ? 'Tu caja está cerrada' : 'Caja cerrada'}</b><small>La cerró ${esc(Cv.cerradoPor)} a las ${esc(horaDe(Cv.cerradoEn))}.</small></div></div>
      ${+Cv.cambiosTardios ? `<p class="ayuda alerta" data-key="tardios">Después del cierre llegaron ${plural(+Cv.cambiosTardios, 'registro hecho', 'registros hechos')} sin señal antes de cerrar. Los totales, el cuadre y el archivo del día ya los incluyen.</p>` : ''}
      ${linkArchivo('btn')}
      ${!DEMO && !(Cv.archivo) ? '<p class="ayuda" data-key="arch-pend">El archivo del día aparece aquí cuando el cierre llega a la planilla.</p>' : ''}
      ${Cv.archivo && !/^https?:/.test(Cv.archivo) ? `<p class="ayuda alerta" data-key="arch-err">${esc(Cv.archivo)}</p>` : ''}
      ${DEMO ? '<p class="ayuda" data-key="arch-demo">En la versión real, aquí aparece el botón para abrir el archivo de este día guardado en Drive.</p>' : ''}`
    : `${C && C.estado === 'reabierta' ? `<p class="ayuda alerta" data-key="reab">La caja fue reabierta por ${esc(C.reabiertoPor || '')} a las ${esc(horaDe(C.reabiertoEn))}. Vuelve a cerrarla cuando termines.</p>` : ''}
      ${conMiCaja ? `<button class="btn coral big" data-act="cerrar">${pp ? 'Cerrar mi caja' : 'Cerrar caja del día'}</button>
      <p class="ayuda">${pp ? 'Cuenta el efectivo de tu caja y escríbelo arriba antes de cerrar. Al cerrar ya no puedes vender ni cambiar tus ventas de hoy; las demás personas siguen con la suya. El día queda guardado en una planilla en la carpeta de ' + esc(S.sede) + ' del Drive.' : 'Cuenta el efectivo y escríbelo arriba antes de cerrar. Al cerrar, el día queda bloqueado y se guarda una planilla con todo en la carpeta de ' + esc(S.sede) + ' del Drive.'}</p>` : linkArchivo('btn')}`}
    <button class="btn" data-act="compartir">${ICON.compartir}<span>Compartir resumen</span></button>
    ${cerrado && adm ? `<button class="btn quitar" data-act="reabrir" data-v="${cerradaC(cierreLugar()) ? '' : esc(S.user.nombre)}">Reabrir caja (administrador)</button>` : ''}
  </section>
  ${PRUEBA ? `<section class="prueba-pie" data-key="prueba">
    <p><b>Estás en la versión de prueba.</b> Para ver los días anteriores, toca la fecha de arriba.${esAdmin() ? ' Para cambiar de lugar, toca el nombre del lugar.' : ''}</p>
    <button class="btn" data-act="reiniciar-prueba">Volver a los días de prueba originales</button>
  </section>` : ''}`;
}

/* ---------- Reportes ---------- */
function vistaReportes() {
  const r = S.rep, d = r.datos;
  const rapidos = [['hoy', 'Hoy'], ['ayer', 'Ayer'], ['7', '7 días'], ['mes', 'Este mes'], ['30', '30 días']];
  const tile = (l, v, cls) => `<div class="rt ${cls || ''}"><small>${l}</small><b>${v}</b></div>`;
  let res = '';
  if (r.cargando) res = '<p class="muted" data-key="cargando">Calculando…</p>';
  else if (r.error) res = `<p class="ayuda alerta" data-key="err">${esc(r.error)}</p>`;
  else if (d) {
    const T = d.total;
    const ents = Object.keys(T.porEntrada), cols = Object.keys(T.porColor), prs = Object.keys(T.porProducto);
    res = `<section class="card" data-key="r-tot">
      <h2 class="card-h">${d.sede === '*' ? 'Todos los lugares' : esc(d.sede)} <span class="muted">· ${fechaCorta(d.desde)} al ${fechaCorta(d.hasta)}</span></h2>
      <div class="rt-grid">
        ${tile('Recaudado', fmt(T.recaudado), 'grande')}
        ${tile('Neto (menos gastos)', fmt(T.neto))}
        ${tile('Efectivo', fmt(T.efectivo))}
        ${tile('Débito', fmt(T.debito))}
        ${T.transferencia ? tile('Transferencia', fmt(T.transferencia)) : ''}
        ${tile('Ventas', T.ventas)}
        ${tile('Pulseras', T.pulseras)}
        ${tile('Gratis (free pass y cortesía)', T.gratis)}
        ${tile('Gastos', fmt(T.totalGastos))}
        ${tile('Diferencias de caja', T.difEfectivo ? fmt(T.difEfectivo) : '$0', T.difEfectivo ? (T.difEfectivo < 0 ? 'neg' : 'pos') : '')}
      </div>
    </section>
    ${d.porSede.length > 1 ? `<section class="card" data-key="r-sedes"><h2 class="card-h">Por lugar</h2>
      <div class="r-tabla"><div class="r-cab"><span>Lugar</span><span>Recaudado</span><span>Neto</span><span>Pulseras</span><span>Días cerrados</span></div>
      ${d.porSede.map(s => `<div class="r-fila" data-key="rs-${esc(s.sede)}"><span><b>${esc(s.sede)}</b>${s.difEfectivo ? `<small class="${s.difEfectivo < 0 ? 'neg' : ''}">dif. caja ${fmt(s.difEfectivo)}</small>` : ''}</span><span>${fmt(s.recaudado)}</span><span>${fmt(s.neto)}</span><span>${s.pulseras}</span><span>${s.cerrados}/${s.dias}</span></div>`).join('')}
      </div></section>` : ''}
    <section class="card" data-key="r-ents"><h2 class="card-h">Entradas y juegos vendidos</h2>
      ${ents.length ? ents.map(k => { const e = T.porEntrada[k]; return `<div class="fila" data-key="re-${esc(k)}"><span>${esc(e.nombre)}<small>${plural(e.cant, 'pulsera', 'pulseras')}</small></span><b>${e.gratis ? 'Gratis' : fmt(e.monto)}</b></div>`; }).join('') : '<p class="muted">Sin ventas en el período.</p>'}
      ${prs.map(k => `<div class="fila" data-key="rp-${esc(k)}"><span>${esc(T.porProducto[k].nombre)}<small>${T.porProducto[k].cant} unidades</small></span><b>${fmt(T.porProducto[k].monto)}</b></div>`).join('')}
    </section>
    ${cols.length ? `<section class="card" data-key="r-cols"><h2 class="card-h">Pulseras por color</h2>
      <div class="r-cols">${cols.map(col => `<div class="r-col"><i style="background:${colorHex(col)}"></i><span>${esc(col)}</span><b>${T.porColor[col].cant}</b>${T.porColor[col].gratis ? `<small>${T.porColor[col].gratis} gratis</small>` : ''}</div>`).join('')}</div>
    </section>` : ''}
    ${tablaPersonas(T.porPersona, 'r-personas')}
    <section class="card" data-key="r-cie"><h2 class="card-h">Cierres de caja</h2>
      ${d.cierres.length ? d.cierres.map(c => {
        const dif = c.difEfectivo === '' || c.difEfectivo == null ? null : +c.difEfectivo;
        const ok = c.estado !== 'reabierta' && c.cerradoPor;
        return `<div class="fila cie" data-key="rc-${esc(c.fecha + c.sede + (c.persona || ''))}"><span><b>${esc(fechaLarga(c.fecha))}</b><small>${esc(c.sede)}${c.persona ? ' · caja de ' + esc(c.persona) : ''} · ${ok ? 'cerró ' + esc(c.cerradoPor) : 'reabierta'}${dif != null ? ' · ' + (dif === 0 ? 'cuadró' : (dif > 0 ? 'sobraron ' : 'faltaron ') + fmt(Math.abs(dif))) : ''}</small></span><b>${fmt(c.neto)}</b>${c.archivo && /^https?:/.test(c.archivo) ? `<a class="x" href="${esc(c.archivo)}" target="_blank" rel="noopener" aria-label="Abrir archivo del día">${ICON.archivo}</a>` : ''}</div>`;
      }).join('') : '<p class="muted">No hay cierres en el período.</p>'}
    </section>`;
  }
  return `<section class="card" data-key="r-filtro">
      <h2 class="card-h">Reportes</h2>
      <p class="sub-t">Lugar</p>
      ${esAdminLugar() ? `<p class="frase" data-key="r-mi-sede"><b>${esc(S.user.sede)}</b></p>` : chips('sede', [['*', 'Todos']].concat(S.sedes.map(s => [s, esc(s)])), r.sede, 'rset')}
      <p class="sub-t">Período</p>
      ${chips('rapido', rapidos, r.rapido, 'rset')}
      <div class="row2 r-fechas">
        <label><span class="lbl">Desde</span><input class="inp" type="date" data-rfield="desde" value="${r.desde}" max="${hoy()}"></label>
        <label><span class="lbl">Hasta</span><input class="inp" type="date" data-rfield="hasta" value="${r.hasta}" max="${hoy()}"></label>
      </div>
      <button class="btn coral" data-act="ver-reporte">Ver reporte</button>
    </section>
    ${res}`;
}


/* =========================================================
   Ajustes: todo se administra desde la app (sin abrir la planilla)
   ========================================================= */
const MEDIOS_POSIBLES = ['Efectivo', 'Débito', 'Transferencia'];
function nuevoAdm() { return { datos: null, cargando: false, error: '', edit: null, guardando: false, pin: { nuevo: '', repetir: '' }, colorNuevo: '', cfg: null }; }
async function cargarAdmin() {
  if (!esAdmin()) return;
  const a = S.adm;
  if (DEMO) { a.datos = adminDemo(); a.cfg = cfgDesde(a.datos); renderTab(); return; }
  a.cargando = true; a.error = ''; renderTab();
  try { const r = await api('admin'); a.datos = r.admin; a.cfg = cfgDesde(a.datos); }
  catch (e) { a.error = e.message; }
  a.cargando = false; renderTab();
}
function cfgDesde(d) {
  return { colores_media: d.colores_media.slice(), medios_pago: d.medios_pago.slice(), cambiado: false };
}
const soloSi = c => c === undefined ? true : c;
/* Las mismas reglas que el Apps Script, para la versión de prueba */
function guardarAdminLocal(tipo, it, original) {
  const d = JSON.parse(JSON.stringify(adminDemo()));
  const sedes = d.sedes.map(x => x.nombre);
  const idDesde = (nombre, ids) => { const b = sinTildes(nombre).replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'item'; let id = b, n = 2; while (ids.indexOf(id) >= 0) id = b + '_' + (n++); return id; };
  const textoSedes = v => { const t = String(v || '').trim(); if (!t || sinTildes(t) === 'todas') return 'todas'; const ok = t.split(',').map(x => sedes.find(sd => mismaSede(sd, x))).filter(Boolean); if (!ok.length) throw new Error('Elige al menos un lugar'); return ok.join(', '); };
  if (tipo === 'usuario' && it.eliminar) {
    const orig = d.usuarios.find(u => u.nombre === original);
    if (!orig) throw new Error('No se encontró ese usuario');
    if (orig.nombre === S.user.nombre) throw new Error('No puedes eliminarte a ti mismo');
    if (orig.activo && orig.rol === 'admin' && !d.usuarios.some(u => u !== orig && u.activo && u.rol === 'admin')) throw new Error('Tiene que quedar al menos un administrador activo');
    d.usuarios = d.usuarios.filter(u => u !== orig);
  } else if (tipo === 'usuario') {
    const nombre = String(it.nombre || '').trim().replace(/\s+/g, ' ');
    if (!nombre) throw new Error('Escribe el nombre');
    const orig = original ? d.usuarios.find(u => u.nombre === original) : null;
    if (d.usuarios.some(u => sinTildes(u.nombre) === sinTildes(nombre) && u !== orig)) throw new Error('Ya existe un usuario con ese nombre');
    const rol = rolDe(it.rol), activo = it.activo !== false;
    const sede = rol === 'admin' ? '' : (sedes.find(x => mismaSede(x, it.sede)) || '');
    if (rol !== 'admin' && !sede) throw new Error('Elige el lugar donde trabaja');
    if (orig && orig.nombre === S.user.nombre && (!activo || rol !== 'admin')) throw new Error('No puedes quitarte el rol de administrador ni desactivarte a ti mismo');
    if (!d.usuarios.filter(u => u !== orig && u.activo && u.rol === 'admin').length && !(rol === 'admin' && activo)) throw new Error('Tiene que quedar al menos un administrador activo');
    if (it.pin) { const min = pinLargo(rol) ? 6 : 4; if (!new RegExp('^\\d{' + min + ',8}$').test(it.pin)) throw new Error('El PIN debe tener entre ' + min + ' y 8 números'); }
    else if (!orig) throw new Error('Ponle un PIN de 4 a 8 números');
    const obj = { nombre, rol, sede, activo, tienePin: true };
    if (orig) Object.assign(orig, obj); else d.usuarios.push(obj);
  } else if (tipo === 'sede') {
    const orig = original ? d.sedes.find(x => x.nombre === original) : null;
    const nombre = orig ? orig.nombre : String(it.nombre || '').trim().replace(/\s+/g, ' ');
    if (!nombre) throw new Error('Escribe el nombre del lugar');
    if (!orig && d.sedes.some(x => mismaSede(x.nombre, nombre))) throw new Error('Ese lugar ya existe');
    const activo = it.activo !== false;
    if (!activo && !d.sedes.filter(x => x !== orig && x.activo).length) throw new Error('Tiene que quedar al menos un lugar activo');
    if (orig) orig.activo = activo; else { d.sedes.push({ nombre, activo, orden: d.sedes.length + 1 }); }
  } else if ((tipo === 'entrada' || tipo === 'producto') && it.eliminar) {
    const lista = tipo === 'entrada' ? d.entradas : d.productos;
    if (!lista.some(x => x.id === original)) throw new Error('No se encontró');
    if (tipo === 'entrada' && lista.length <= 1) throw new Error('Tiene que quedar al menos una entrada');
    if (tipo === 'entrada') d.entradas = lista.filter(x => x.id !== original); else d.productos = lista.filter(x => x.id !== original);
  } else if (tipo === 'entrada' || tipo === 'producto') {
    const lista = tipo === 'entrada' ? d.entradas : d.productos;
    const orig = original ? lista.find(x => x.id === original) : null;
    const nombre = String(it.nombre || '').trim();
    if (!nombre) throw new Error('Escribe el nombre');
    const precio = Math.round(Number(it.precio));
    if (!(precio >= 0)) throw new Error('El precio no es válido');
    const obj = { id: orig ? orig.id : idDesde(nombre, lista.map(x => x.id)), nombre, precio, activo: it.activo !== false, sedes: textoSedes(it.sedes), orden: orig ? orig.orden : lista.length + 1 };
    if (tipo === 'entrada') {
      const minutos = Math.round(Number(it.minutos) || 0);
      if (minutos < 0 || minutos > 720) throw new Error('Los minutos no son válidos');
      Object.assign(obj, { minutos, color: String(it.color || '').trim(), gratis: !!it.gratis, nota: !it.gratis && !precio ? 'Falta precio' : '' });
    } else obj.aviso_bajo = Math.max(0, Math.round(Number(it.aviso_bajo) || 0));
    if (orig) Object.assign(orig, obj); else lista.push(obj);
  } else if (tipo === 'config') {
    if (it.colores_media) { const c = it.colores_media.filter((x, i, a) => a.findIndex(y => sinTildes(y) === sinTildes(x)) === i); if (c.length < 2) throw new Error('Deja al menos dos colores para rotar'); d.colores_media = c; }
    if (it.medios_pago) { const m = MEDIOS_POSIBLES.filter(x => it.medios_pago.indexOf(x) >= 0); if (!m.length) throw new Error('Deja al menos un medio de pago'); d.medios_pago = m; }
  }
  LS.set('pa_admin', d);
  return d;
}
async function guardarAdmin(tipo, item, original) {
  const a = S.adm;
  if (a.guardando) return;
  a.guardando = true; renderTab();
  try {
    if (DEMO) a.datos = guardarAdminLocal(tipo, item, original);
    else a.datos = (await api('guardarAdmin', { tipo, item, original }, 45000)).admin;
    // Si me cambié el nombre a mí mismo, la sesión sigue con el nombre nuevo
    if (tipo === 'usuario' && original && original === S.user.nombre && item.nombre && item.nombre.trim() !== original) {
      S.user.nombre = item.nombre.trim(); if (item.pin) S.user.pin = item.pin; LS.set('pa_user', S.user);
    } else if (tipo === 'usuario' && original === S.user.nombre && item.pin) { S.user.pin = item.pin; LS.set('pa_user', S.user); }
    a.cfg = cfgDesde(a.datos);
    a.edit = null;
    toast(item && item.eliminar ? 'Eliminado.' : 'Guardado. Los teléfonos lo toman en la próxima sincronización.', 'ok');
    refrescarConfig();
  } catch (e) { toast(e.message, 'err'); }
  a.guardando = false; renderTab(); renderHeader();
}
function refrescarConfig() {
  if (DEMO) {
    S.sedes = sedesDemo();
    if (!S.sedes.some(x => mismaSede(x, S.sede))) S.sede = S.sedes[0];
    cargarConfig(); S.venta = nuevaVenta();
  } else sync();
}
async function cambiarMiPin() {
  const p = S.adm.pin;
  const min = esAdmin() ? 6 : 4;
  if (!new RegExp('^\\d{' + min + ',8}$').test(p.nuevo)) return toast('El PIN debe tener entre ' + min + ' y 8 números', 'err');
  if (p.nuevo !== p.repetir) return toast('Los dos PIN no coinciden', 'err');
  soltarFoco();
  try {
    if (!DEMO) await api('cambiarPin', { pinNuevo: p.nuevo });
    S.user.pin = p.nuevo; LS.set('pa_user', S.user);
    S.adm.pin = { nuevo: '', repetir: '' };
    toast(DEMO ? 'En la prueba el PIN no se usa, pero así se cambia' : 'PIN cambiado', 'ok');
  } catch (e) { toast(e.message, 'err'); }
  renderTab();
}

function editarAdmin(tipo, original) {
  const d = S.adm.datos; if (!d) return;
  let item;
  if (tipo === 'usuario') {
    const u = original ? d.usuarios.find(x => x.nombre === original) : null;
    item = u ? { nombre: u.nombre, rol: u.rol, sede: u.sede || (d.sedes[0] || {}).nombre, activo: u.activo, pin: '' }
      : { nombre: '', rol: 'cajero', sede: S.sede, activo: true, pin: '' };
  } else if (tipo === 'sede') {
    const x = original ? d.sedes.find(y => y.nombre === original) : null;
    item = x ? { nombre: x.nombre, activo: x.activo } : { nombre: '', activo: true };
  } else if (tipo === 'entrada') {
    const e = original ? d.entradas.find(y => y.id === original) : null;
    item = e ? { nombre: e.nombre, precio: String(e.precio), minutos: String(e.minutos), color: e.color, gratis: e.gratis, sedes: e.sedes, activo: e.activo }
      : { nombre: '', precio: '', minutos: '0', color: S.config.pulseras.find(c => !d.entradas.some(e2 => e2.color === c) && S.config.colores_media.indexOf(c) < 0) || '', gratis: false, sedes: 'todas', activo: true };
  } else if (tipo === 'producto') {
    const x = original ? d.productos.find(y => y.id === original) : null;
    item = x ? { nombre: x.nombre, precio: String(x.precio), aviso_bajo: String(x.aviso_bajo), sedes: x.sedes, activo: x.activo }
      : { nombre: '', precio: '', aviso_bajo: '5', sedes: 'todas', activo: true };
  }
  S.adm.edit = { tipo, original: original || null, item };
  renderTab();
  setTimeout(() => { const el = document.querySelector('.adm-form [data-afield]'); if (el && !original) el.focus(); const f = document.querySelector('.adm-form'); if (f && f.scrollIntoView) f.scrollIntoView({ block: 'center', behavior: REDUCE ? 'auto' : 'smooth' }); }, 30);
}
function guardarEdicion() {
  const e = S.adm.edit; if (!e) return;
  const it = Object.assign({}, e.item);
  if (e.tipo === 'entrada' || e.tipo === 'producto') {
    it.precio = enteroDe(it.precio); if (it.precio == null) return toast('Escribe el precio (0 si es gratis)', 'err');
    if (e.tipo === 'entrada') { it.minutos = enteroDe(it.minutos) || 0; if (it.gratis) it.precio = 0; }
    else it.aviso_bajo = enteroDe(it.aviso_bajo) || 0;
  }
  if (e.tipo === 'usuario') it.pin = String(it.pin || '').trim();
  guardarAdmin(e.tipo, it, e.original);
}
function guardarCfg() {
  const c = S.adm.cfg;
  guardarAdmin('config', { colores_media: c.colores_media, medios_pago: c.medios_pago });
}

/* ---------- vista ---------- */
function toggle(f, on, act, txtSi, txtNo) {
  return `<button type="button" class="tgl ${on ? 'on' : ''}" data-act="${act || 'aset'}" data-f="${f}" data-v="${on ? '0' : '1'}" role="switch" aria-checked="${on}"><i></i><span>${on ? (txtSi || 'Activo') : (txtNo || 'Desactivado')}</span></button>`;
}
function sedesElegidas(v, todas) {
  if (!v || sinTildes(v) === 'todas') return todas.slice();
  return todas.filter(sd => String(v).split(',').some(x => mismaSede(x, sd)));
}
function formAdmin() {
  const e = S.adm.edit, it = e.item, d = S.adm.datos;
  const sedes = d.sedes.map(x => x.nombre);
  const nuevo = !e.original;
  const campo = (f, label, extra) => `<label class="lbl" for="af-${f}">${label}</label><input id="af-${f}" class="inp" data-afield="${f}" value="${esc(it[f] == null ? '' : it[f])}" autocomplete="off" ${extra || ''}>`;
  const elegirSedes = () => {
    const el = sedesElegidas(it.sedes, sedes);
    return `<p class="sub-t">¿En qué lugares?</p><div class="chips">
      <button type="button" class="chip ${el.length === sedes.length ? 'on' : ''}" data-act="asedes" data-v="*">Todos</button>
      ${sedes.map(sd => `<button type="button" class="chip ${el.length !== sedes.length && el.indexOf(sd) >= 0 ? 'on' : ''}" data-act="asedes" data-v="${esc(sd)}">${esc(sd)}</button>`).join('')}</div>`;
  };
  let cuerpo = '', titulo = '';
  if (e.tipo === 'usuario') {
    titulo = nuevo ? 'Nuevo usuario' : 'Editar a ' + esc(e.original);
    cuerpo = `${campo('nombre', 'Nombre', 'autocapitalize="words" maxlength="40"')}
      ${campo('pin', (nuevo ? 'PIN' : 'PIN nuevo') + (pinLargo(it.rol) ? ' (6 a 8 números)' : ' (4 a 8 números)') + (nuevo ? '' : ' <span class="muted">(vacío = no cambia)</span>'), 'inputmode="numeric" maxlength="8" type="password"')}
      <p class="sub-t">Rol</p>
      ${chips('rol', [['cajero', 'Trabajador'], ['control', 'Control'], ['adminlugar', 'Administrador de lugar'], ['admin', 'Administrador']], it.rol, 'aset')}
      <p class="ayuda">${it.rol === 'admin' ? 'Ve los tres lugares, los reportes y estos ajustes, y puede reabrir cajas.' : it.rol === 'control' ? 'Solo ve En el agua de su lugar: quién está, con qué color y cuándo sale. No vende ni ve montos.' : it.rol === 'adminlugar' ? 'Solo ve Inventario y Reportes de su lugar. Puede anotar llegadas y conteos, pero no vende ni cambia ajustes.' : 'Solo ve y registra en su lugar.'}</p>
      ${it.rol !== 'admin' ? `<p class="sub-t">Lugar donde trabaja</p>${chips('sede', sedes.map(x => [x, esc(x)]), it.sede, 'aset')}` : ''}
      ${nuevo ? '' : toggle('activo', it.activo, 'aset', 'Puede entrar', 'Sin acceso')}
      ${nuevo || e.original === S.user.nombre ? '' : '<button type="button" class="btn quitar" data-act="aeliminar" data-key="eliminar-usuario">Eliminar usuario</button>'}`;
  } else if (e.tipo === 'sede') {
    titulo = nuevo ? 'Nuevo lugar' : esc(e.original);
    cuerpo = `${nuevo ? campo('nombre', 'Nombre del lugar', 'autocapitalize="words" maxlength="40"') + '<p class="ayuda">El nombre no se puede cambiar después, porque las cajas quedan guardadas con él.</p>' : ''}
      ${nuevo ? '' : toggle('activo', it.activo, 'aset', 'Abierto', 'Cerrado (no aparece en la app)')}`;
  } else if (e.tipo === 'entrada') {
    titulo = nuevo ? 'Nueva entrada o juego' : 'Editar ' + esc(it.nombre || '');
    const cols = S.config.pulseras.filter(c => S.config.colores_media.indexOf(c) < 0);
    if (it.color && cols.indexOf(it.color) < 0 && !/^sin pulsera$/i.test(it.color)) cols.push(it.color);
    cuerpo = `${campo('nombre', 'Nombre', 'maxlength="40"')}
      ${toggle('gratis', it.gratis, 'aset', 'Gratis (free pass, cortesía)', 'Se cobra')}
      ${it.gratis ? '' : campo('precio', 'Precio', 'inputmode="numeric" placeholder="$0"')}
      <p class="sub-t">Tiempo</p>
      ${chips('minutos', [['0', 'Sin tiempo'], ['30', '30 min'], ['60', '1 hora']].concat(['0', '30', '60'].indexOf(String(it.minutos)) < 0 ? [[String(it.minutos), it.minutos + ' min']] : []), String(it.minutos), 'aset')}
      <input class="inp corto" data-afield="minutos" value="${esc(it.minutos)}" inputmode="numeric" aria-label="Otros minutos">
      <p class="ayuda">Con tiempo, la app cuenta los minutos y avisa cuando hay que llamarlos a salir.</p>
      <p class="sub-t">Color de pulsera</p>
      <div class="chips"><button type="button" class="chip ${!it.color ? 'on' : ''}" data-act="aset" data-f="color" data-v="">El del turno (rota)</button>
        <button type="button" class="chip ${/^sin pulsera$/i.test(it.color || '') ? 'on' : ''}" data-act="aset" data-f="color" data-v="Sin pulsera">Sin pulsera (solo nombre)</button>
        ${cols.map(c => `<button type="button" class="chip ${it.color === c ? 'on' : ''}" data-act="aset" data-f="color" data-v="${esc(c)}"><i class="chip-dot" style="background:${colorHex(c)}"></i>${esc(c)}</button>`).join('')}</div>
      <label class="lbl" for="af-colorotro">Otro color</label>
      <input id="af-colorotro" class="inp" data-afield="color" value="${esc(it.color && cols.indexOf(it.color) < 0 && !/^sin pulsera$/i.test(it.color) ? it.color : '')}" placeholder="Ej: Celeste flúor" autocomplete="off">
      ${elegirSedes()}
      ${nuevo ? '' : toggle('activo', it.activo, 'aset', 'Se vende', 'No se vende')}
      ${nuevo ? '' : '<button type="button" class="btn quitar" data-act="aeliminar" data-key="eliminar-item">Eliminar ' + (e.tipo === 'entrada' ? 'entrada' : 'producto') + '</button>'}`;
  } else if (e.tipo === 'producto') {
    titulo = nuevo ? 'Nuevo producto' : 'Editar ' + esc(it.nombre || '');
    cuerpo = `${campo('nombre', 'Nombre', 'maxlength="40"')}
      ${campo('precio', 'Precio', 'inputmode="numeric" placeholder="$0"')}
      ${campo('aviso_bajo', 'Avisar cuando queden', 'inputmode="numeric"')}
      ${elegirSedes()}
      ${nuevo ? '' : toggle('activo', it.activo, 'aset', 'Se vende', 'No se vende')}
      ${nuevo ? '' : '<button type="button" class="btn quitar" data-act="aeliminar" data-key="eliminar-item">Eliminar ' + (e.tipo === 'entrada' ? 'entrada' : 'producto') + '</button>'}`;
  }
  return `<div class="adm-form" data-key="form-${e.tipo}-${esc(e.original || 'nuevo')}">
    <h3>${titulo}</h3>${cuerpo}
    <div class="adm-btns"><button class="btn" data-act="acancelar">Cancelar</button><button class="btn coral" data-act="aguardar" ${S.adm.guardando ? 'disabled' : ''}>${S.adm.guardando ? 'Guardando…' : 'Guardar'}</button></div>
  </div>`;
}
function filaAdm(tipo, key, titulo, sub, extra, off) {
  const e = S.adm.edit;
  if (e && e.tipo === tipo && e.original === key) return formAdmin();
  return `<button type="button" class="adm-fila ${off ? 'off' : ''}" data-key="af-${tipo}-${esc(key)}" data-act="aeditar" data-f="${tipo}" data-v="${esc(key)}">
    ${extra || ''}<span><b>${titulo}</b><small>${sub}</small></span><i class="adm-ed">Editar</i></button>`;
}
// Lo apagado (no se vende, sin acceso, cerrado) queda guardado pero escondido bajo un botón, para que la lista no se llene
function listaAdm(tipo, items, activo, fila, txtOff) {
  const e = S.adm.edit, ver = (S.adm.ver || {})[tipo];
  const on = items.filter(activo), off = items.filter(x => !activo(x));
  const editando = x => e && e.tipo === tipo && e.original === (x.id || x.nombre);
  const visibles = ver ? off : off.filter(editando);
  return on.map(fila).join('') + visibles.map(fila).join('') + (off.length
    ? `<button type="button" class="link adm-ver" data-key="ver-${tipo}" data-act="aver" data-v="${tipo}">${ver ? 'Ocultar ' + txtOff : 'Ver ' + off.length + ' ' + txtOff}</button>` : '');
}
function botonNuevo(tipo, txt) {
  const e = S.adm.edit;
  if (e && e.tipo === tipo && !e.original) return formAdmin();
  return `<button type="button" class="btn adm-nuevo" data-key="nuevo-${tipo}" data-act="aeditar" data-f="${tipo}" data-v="">+ ${txt}</button>`;
}
function vistaAjustes() {
  const a = S.adm;
  const pin = `<section class="card" data-key="mi-pin">
    <h2 class="card-h">Mi PIN</h2>
    <p class="ayuda">Entras como <b>${esc(S.user.nombre)}</b>. Cambia tu PIN cuando quieras; nadie más necesita saberlo.</p>
    <div class="row2">
      <input class="inp" type="password" inputmode="numeric" maxlength="8" data-pfield="nuevo" value="${esc(a.pin.nuevo)}" placeholder="PIN nuevo" autocomplete="new-password">
      <input class="inp" type="password" inputmode="numeric" maxlength="8" data-pfield="repetir" value="${esc(a.pin.repetir)}" placeholder="Repetir PIN" autocomplete="new-password">
    </div>
    <button class="btn" data-act="cambiar-pin">Cambiar mi PIN</button>
  </section>
  <button class="btn quitar" data-act="logout" data-key="salir">Cerrar sesión</button>`;
  if (!esAdmin()) return pin;
  if (a.cargando && !a.datos) return '<p class="muted" data-key="cargando">Cargando ajustes…</p>' + pin;
  if (a.error && !a.datos) return `<p class="ayuda alerta" data-key="err">${esc(a.error)}</p><button class="btn" data-act="recargar-admin">Reintentar</button>` + pin;
  const d = a.datos; if (!d) return pin;
  const c = a.cfg;
  const rotan = c.colores_media;
  const conTiempo = e => e.minutos ? (e.minutos % 60 === 0 ? (e.minutos / 60) + ' h' : e.minutos + ' min') : 'sin tiempo';
  const lugaresTxt = v => !v || sinTildes(v) === 'todas' ? 'todos los lugares' : v;
  return `<section class="card" data-key="adm-usuarios">
    <h2 class="card-h">Usuarios</h2>
    <p class="ayuda">Cada persona entra con su nombre y PIN. A quien ya no trabaje, quítale el acceso (su nombre queda en las ventas que hizo).</p>
    ${listaAdm('usuario', d.usuarios, u => u.activo, u => filaAdm('usuario', u.nombre, esc(u.nombre) + (u.nombre === S.user.nombre ? ' <span class="muted">(tú)</span>' : ''),
      (u.rol === 'admin' ? 'Administrador · todos los lugares' : (u.rol === 'control' ? 'Control · ' : u.rol === 'adminlugar' ? 'Administrador de lugar · ' : 'Trabajador · ') + esc(u.sede || 'sin lugar')) + (u.activo ? '' : ' · <em>sin acceso</em>'),
      `<span class="avatar sm">${inicial(u.nombre)}</span>`, !u.activo), 'sin acceso')}
    ${botonNuevo('usuario', 'Agregar usuario')}
  </section>

  <section class="card" data-key="adm-entradas">
    <h2 class="card-h">Entradas y juegos</h2>
    <p class="ayuda">Un cambio de precio vale para las ventas nuevas; las ya hechas guardan el precio que se cobró.</p>
    ${listaAdm('entrada', d.entradas, e => e.activo, e => filaAdm('entrada', e.id, esc(e.nombre) + ' · ' + (e.gratis ? 'Gratis' : e.precio ? fmt(e.precio) : '<em>falta precio</em>'),
      conTiempo(e) + ' · pulsera ' + esc(e.color || 'del turno') + ' · ' + esc(lugaresTxt(e.sedes)) + (e.activo ? '' : ' · <em>no se vende</em>'),
      `<span class="pulsera-vis mini" style="--c:${e.color ? colorHex(e.color) : 'conic-gradient(#43a047 0 25%,#1e88e5 0 50%,#e53935 0 75%,#fdd835 0)'}"></span>`, !e.activo), 'que no se venden')}
    ${botonNuevo('entrada', 'Agregar entrada o juego')}
  </section>

  <section class="card" data-key="adm-productos">
    <h2 class="card-h">Productos</h2>
    ${listaAdm('producto', d.productos, p => p.activo, p => filaAdm('producto', p.id, esc(p.nombre) + ' · ' + fmt(p.precio), 'Aviso con ' + p.aviso_bajo + ' o menos · ' + esc(lugaresTxt(p.sedes)) + (p.activo ? '' : ' · <em>no se vende</em>'), '', !p.activo), 'que no se venden')}
    ${botonNuevo('producto', 'Agregar producto')}
  </section>

  <section class="card" data-key="adm-lugares">
    <h2 class="card-h">Lugares</h2>
    ${listaAdm('sede', d.sedes, x => x.activo, x => filaAdm('sede', x.nombre, esc(x.nombre), x.activo ? 'Abierto' : '<em>Cerrado</em>', `<span class="adm-ic">${ICON.pin}</span>`, !x.activo), 'cerrados')}
    <p class="ayuda">Para sumar un lugar nuevo, contacta al proveedor del sistema.</p>
  </section>

  <section class="card" data-key="adm-cfg">
    <h2 class="card-h">Pulseras del turno y medios de pago</h2>
    <p class="sub-t">Colores que rotan en ½ hora, free pass y cortesía (en este orden)</p>
    <div class="rotan">${rotan.map((col, i) => `<span class="rot-chip" data-key="rot-${esc(col)}"><i style="background:${colorHex(col)}"></i>${esc(col)}
      ${i > 0 ? `<button type="button" data-act="rot-sube" data-v="${i}" aria-label="Mover antes">‹</button>` : ''}
      <button type="button" data-act="rot-quitar" data-v="${i}" aria-label="Quitar ${esc(col)}">×</button></span>`).join('')}</div>
    <div class="row2 rot-add"><input class="inp" data-cfg="colorNuevo" value="${esc(a.colorNuevo)}" placeholder="Agregar color (ej: Celeste)" autocomplete="off"><button class="btn" data-act="rot-agregar">Agregar</button></div>
    <p class="sub-t">Medios de pago</p>
    <div class="chips">${MEDIOS_POSIBLES.map(m => `<button type="button" class="chip ${c.medios_pago.indexOf(m) >= 0 ? 'on' : ''}" data-act="medio-tgl" data-v="${m}">${c.medios_pago.indexOf(m) >= 0 ? '✓ ' : ''}${m}</button>`).join('')}</div>
    ${c.medios_pago.indexOf('Transferencia') >= 0 ? '<p class="ayuda alerta" data-key="aviso-transf">Ojo: con transferencia hay que revisar que la plata realmente llegó antes de entregar pulseras.</p>' : ''}
    <button class="btn coral" data-act="guardar-cfg" ${c.cambiado && !a.guardando ? '' : 'disabled'}>${a.guardando ? 'Guardando…' : c.cambiado ? 'Guardar cambios' : 'Sin cambios'}</button>
  </section>
  ${pin}
  <p class="pie">Todo cambio queda anotado con tu nombre en el historial.</p>`;
}

/* =========================================================
   Eventos
   ========================================================= */
const ACT = {
  login, logout,
  ajustes() {
    if (S.tab === 'ajustes') return;
    irA('ajustes', () => { if (S.editId) { S.editId = null; S.venta = nuevaVenta(); } S.adm = Object.assign(nuevoAdm(), { datos: S.adm && S.adm.datos, cfg: S.adm && S.adm.cfg }); });
    renderHeader();
    cargarAdmin();
  },
  'recargar-admin'() { cargarAdmin(); },
  fpersona(v) { S.filtroPersona = v; renderTab(); },
  aeditar(v, el) { if (S.adm.guardando) return; editarAdmin(el.dataset.f, v || null); },
  acancelar() { S.adm.edit = null; renderTab(); },
  aguardar: guardarEdicion,
  aset(v, el) {
    const it = S.adm.edit && S.adm.edit.item; if (!it) return;
    const f = el.dataset.f;
    it[f] = (f === 'activo' || f === 'gratis') ? v === '1' : v;
    renderTab();
  },
  asedes(v) {
    const it = S.adm.edit && S.adm.edit.item; if (!it) return;
    const todas = S.adm.datos.sedes.map(x => x.nombre);
    if (v === '*') { it.sedes = 'todas'; renderTab(); return; }
    let el = sedesElegidas(it.sedes, todas);
    if (el.length === todas.length) el = [v];
    else if (el.indexOf(v) >= 0) el = el.filter(x => x !== v); else el.push(v);
    it.sedes = !el.length || el.length === todas.length ? 'todas' : el.join(', ');
    renderTab();
  },
  'rot-quitar'(v) { const c = S.adm.cfg; if (c.colores_media.length <= 2) return toast('Deja al menos dos colores', 'err'); c.colores_media.splice(+v, 1); c.cambiado = true; renderTab(); },
  'rot-sube'(v) { const c = S.adm.cfg, i = +v; const x = c.colores_media[i]; c.colores_media[i] = c.colores_media[i - 1]; c.colores_media[i - 1] = x; c.cambiado = true; renderTab(); },
  'rot-agregar'() {
    const c = S.adm.cfg, n = String(S.adm.colorNuevo || '').trim().replace(/\s+/g, ' ');
    if (!n) return toast('Escribe el color', 'err');
    const nom = n.charAt(0).toUpperCase() + n.slice(1);
    if (c.colores_media.some(x => sinTildes(x) === sinTildes(nom))) return toast('Ese color ya está', 'err');
    c.colores_media.push(nom); c.cambiado = true; S.adm.colorNuevo = ''; renderTab();
  },
  'medio-tgl'(v) { const c = S.adm.cfg; const i = c.medios_pago.indexOf(v); if (i >= 0) { if (c.medios_pago.length === 1) return toast('Deja al menos un medio de pago', 'err'); c.medios_pago.splice(i, 1); } else c.medios_pago = MEDIOS_POSIBLES.filter(m => m === v || c.medios_pago.indexOf(m) >= 0); c.cambiado = true; renderTab(); },
  'guardar-cfg': guardarCfg,
  'cambiar-pin': cambiarMiPin, sync: () => { if (DEMO) return toast('Modo de prueba: no hay planilla conectada'); if (S.syncState === 'error' && S.syncError) toast('No se pudo conectar con la planilla: ' + S.syncError + '. Reintentando…', 'err'); sync(); },
  tab(v) {
    if (v === S.tab && !S.editId) return;
    irA(v, () => { if (S.editId) { S.editId = null; S.venta = nuevaVenta(); } });
  },
  'sede-menu'() { S.sedeMenu = !S.sedeMenu; renderHeader(); },
  sede(v) { cambiarSede(v); },
  set(v, el) {
    const f = el.dataset.f;
    S.venta[f] = v;
    renderTab();
  },
  ent(v) {
    if (bloqueado()) return;
    S.venta.ents[v] = (+S.venta.ents[v] || 0) + 1;
    audioCtx();
    renderTab();
  },
  'ent-'(v) { S.venta.ents[v] = Math.max(0, (+S.venta.ents[v] || 0) - 1); renderTab(); },
  pulsera(v) { S.venta.colorRot = v; S.venta.colorManual = true; renderTab(); },
  'ver-mas'(v) { S.venta.abrir = S.venta.abrir === v ? '' : v; renderTab(); if (v === 'nota' && S.venta.abrir) { const i = $('#f-nombre'); if (i) i.focus(); } },
  hora(v) {
    const f = S.venta;
    f.entrada = sumarMin(horaVenta(), +v); f.entradaAuto = false;
    if (!f.colorManual) f.colorRot = '';
    renderTab();
  },
  pstep(v, el) {
    const id = el.dataset.f;
    S.venta.prods[id] = Math.max(0, (+S.venta.prods[id] || 0) + (+v));
    renderTab();
  },
  guardar: guardarVenta,
  cancelar() { irA('grupos', () => { S.editId = null; S.venta = nuevaVenta(); }); },
  edit(v) {
    const r = S.registros.find(x => x.id === v); if (!r) return;
    if (esControl() || bloqueado(r.creadoPor)) return;
    irA('vender', () => { S.editId = v; S.venta = ventaDesde(r); });
  },
  anular(v) { cambiarEstado(v, 'anulado'); },
  entro(v) { marcarIngreso(v); },
  'entro-color'(v) { const o = esperandoPorColor()[v]; if (o) marcarIngresos(o.ids, v); },
  'ver-ediciones'(v) { verEdiciones(v); },
  'ver-desc'() { revisarDescuento(); },
  'desc-pc'(v) { S.venta.desc = String(Math.round(totalCarrito() * (+v) / 100 / 100) * 100); S.venta.abrir = 'desc'; renderTab(); },
  'anular-ok'(v, el) { cambiarEstado(el.dataset.f, 'anulado', v === 'rotas'); },
  'color-linea'(v, el) { S.venta.colores[el.dataset.f] = v; renderTab(); },
  restaurar(v) { cambiarEstado(v, 'ok'); },
  iset(v, el) { S.iform[el.dataset.f] = v; renderTab(); if (el.dataset.f === 'tipo') { const i = $('#i-cant'); if (i) i.focus(); } },
  'guardar-mov': guardarMovimiento,
  'anular-mov': anularMovimiento,
  gq(v) { S.gform.concepto = v; renderTab(); const m = document.querySelector('[data-gfield="monto"]'); if (m) m.focus(); },
  gset(v) { S.gform.pagadoDesde = v; renderTab(); },
  'agregar-gasto': agregarGasto,
  'anular-gasto': anularGasto,
  'alerta-ok': cerrarAlerta,
  cerrar: cerrarCaja,
  reabrir: reabrirCaja,
  'ir-hoy'() { cambiarDia(hoy()); },
  dia(v) { cambiarDia(v); },
  calendario() {
    // Abre el calendario del sistema (en computador, Chrome no lo abre con un clic normal sobre el campo)
    const i = $('#fecha'); if (!i) return;
    try { if (i.showPicker) { i.showPicker(); return; } } catch (e) { }
    i.style.pointerEvents = 'auto'; i.focus(); i.click();
  },
  rset(v, el) {
    const f = el.dataset.f;
    if (f === 'rapido') { const rr = rangoRapido(v); S.rep.desde = rr[0]; S.rep.hasta = rr[1]; S.rep.rapido = v; }
    else S.rep[f] = v;
    renderTab();
    verReporte();
  },
  'ver-reporte': verReporte,
  async aeliminar() {
    const e = S.adm.edit; if (!e || !e.original || S.confirmando || ['usuario', 'entrada', 'producto'].indexOf(e.tipo) < 0) return;
    const usr = e.tipo === 'usuario';
    const nombre = usr ? e.original : ((e.tipo === 'entrada' ? S.adm.datos.entradas : S.adm.datos.productos).find(x => x.id === e.original) || {}).nombre || e.original;
    const ok = await hojaConfirmar({
      titulo: '¿Eliminar ' + (usr ? 'a ' : '') + esc(nombre) + '?',
      cuerpo: '<p class="cf-nota">' + (usr ? 'Deja de aparecer en la app y ya no puede entrar. Las ventas que hizo quedan guardadas con su nombre.'
        : 'Deja de aparecer al vender y en esta lista. Las ventas que ya se hicieron quedan guardadas con su nombre y precio.') + ' No se puede deshacer: si se necesita de nuevo, hay que crearlo otra vez.</p>',
      si: 'Sí, eliminar', no: 'No', peligro: true
    });
    if (ok) guardarAdmin(e.tipo, { eliminar: true }, e.original);
  },
  aver(v) { S.adm.ver = Object.assign({}, S.adm.ver, { [v]: !(S.adm.ver || {})[v] }); renderTab(); },
  compartir,
  'probar-alerta'() {
    if (bloqueado()) return;
    audioCtx(); pedirPermisoNotif();
    const entrada = hmDe(Math.floor((segAhora() + 60) / 60) - 30);    // sale al cambiar el próximo minuto
    const e = entradaPorId('media');
    const l = { id: 'media', nombre: e.nombre, cant: 2, precio: e.precio, minutos: 30, color: colorMedia(entrada, S.registros), rot: true, gratis: false };
    const rec = {
      id: uid(), fecha: S.fecha, nombre: 'Prueba de alerta', entrada, salida: sumarMin(entrada, 30), lineas: [l], productos: [],
      personas: 2, pulsera: l.color, minutos: 0, precioPersona: 0, calcetas: 0, precioCalceta: 0,
      medio: 'Efectivo', cuenta: '', obs: '', devolucion: 0, devolucionDesde: '', estado: 'ok', demoVivo: true,
      creadoPor: S.user.nombre, creadoEn: nowLocal()
    };
    rec.total = Calc.totalVenta(rec);
    guardarLocal('registro', rec);
    toast('Listo: a las ' + rec.salida + ' suena la alerta', 'ok');
    renderTab();
  },
  'reiniciar-prueba'() {
    if (!confirm('¿Volver a los días de prueba originales? Se borra lo que hayas registrado en esta prueba.')) return;
    const u = LS.get('pa_user', null);
    borrarPrueba(); if (u) LS.set('pa_user', u);
    location.reload();
  }
};

document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]'); if (!el || el.disabled) return;
  const fn = ACT[el.dataset.act]; if (fn) { e.preventDefault(); fn(el.dataset.v, el); }
});
document.addEventListener('pointerdown', () => audioCtx(), { passive: true });
document.addEventListener('input', e => {
  const t = e.target;
  if (t.dataset.field && S.venta) {
    S.venta[t.dataset.field] = t.value;
    if (t.dataset.field === 'entrada') { S.venta.entradaAuto = false; if (!S.venta.colorManual) S.venta.colorRot = ''; }
    if (t.dataset.field === 'entrada' || t.dataset.field === 'devolucion' || t.dataset.field === 'pagoEf' || t.dataset.field === 'desc') renderTab();
  }
  if (t.dataset.gfield) S.gform[t.dataset.gfield] = t.value;
  if (t.dataset.ifield) S.iform[t.dataset.ifield] = t.value;
  if (t.dataset.cfield) { S.cform[t.dataset.cfield] = t.value; renderTab(); }
  if (t.dataset.rfield) { S.rep[t.dataset.rfield] = t.value; S.rep.rapido = ''; }
  if (t.dataset.afield && S.adm && S.adm.edit) {
    S.adm.edit.item[t.dataset.afield] = t.value;
    if (t.dataset.afield === 'minutos' || t.dataset.afield === 'color') renderTab();
  }
  if (t.dataset.pfield && S.adm) S.adm.pin[t.dataset.pfield] = t.value;
  if (t.dataset.cfg && S.adm) S.adm[t.dataset.cfg] = t.value;

});
document.addEventListener('change', e => {
  if (e.target.id === 'fecha' && e.target.value) cambiarDia(e.target.value > hoy() ? hoy() : e.target.value);
  if (e.target.dataset && e.target.dataset.rfield) renderTab();
});
document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target.id === 'lp') login();
  if (e.key === 'Enter' && e.target.id === 'lu' && $('#lp')) $('#lp').focus();
  if (e.key === 'Enter' && e.target.id === 'f-nombre') e.target.blur();
  if (e.key === 'Enter' && e.target.dataset && e.target.dataset.cfg === 'colorNuevo') ACT['rot-agregar']();
  if (e.key === 'Enter' && e.target.dataset && e.target.dataset.ifield) guardarMovimiento();
});
window.addEventListener('online', () => { sync(); if (S.user && S.tab === 'vender') renderTab(); });
window.addEventListener('offline', () => { if (!DEMO) { S.syncState = 'offline'; renderHeader(); if (S.user && S.tab === 'vender') renderTab(); } });
document.addEventListener('visibilitychange', () => {
  if (document.hidden || !S.user) return;
  revisarAlertas(); renderTab(); pantallaEncendida(); sync();
});

// Cada 5 s: alertas, cuenta regresiva y anillos. Cada 30 s: sincronizar con la planilla.
setInterval(() => {
  if (!S.user) return;
  revisarAlertas();
  if (S.fecha === hoy() && (S.tab === 'vender' || S.tab === 'grupos')) renderTab();
  pantallaEncendida();
}, 5000);
setInterval(() => { if (S.user) sync(); }, 30000);
// Mientras hay descuentos esperando (el que pidió, o el administrador con pedidos), se revisa más seguido
let vueltaDesc = 0;
setInterval(() => {
  if (!S.user || DEMO || S.syncState === 'sync' || document.visibilityState === 'hidden') return;
  vueltaDesc++;
  if (S.sinc_rapido || (esAdmin() && pendientesDesc().length) || (esAdmin() && vueltaDesc % 2 === 0)) sync();
}, 10000);

/* ---------- inicio ---------- */
if (PRUEBA) {
  const sem = LS.get('pa_semilla', null);
  if (!sem || sem.v !== 6 || sem.fecha !== hoy()) {
    // Primera vez, o es otro día: se arman los días de nuevo (se mantiene la sesión si el usuario existe)
    const u = LS.get('pa_user', null);
    borrarPrueba();
    if (u && USUARIOS_PRUEBA.some(x => x.nombre === u.nombre)) LS.set('pa_user', u); else S.user = null;
    S.sedes = SEDES_DEF.slice();
    sembrarPrueba();
  } else sembrarPrueba(true);   // mismo día: solo se rearman los grupos en el agua según la hora actual
}
if (S.user && !S.user.rol && !DEMO) { S.user = null; LS.del('pa_user'); }  // sesión de una versión anterior: volver a entrar
if (DEMO) S.sedes = sedesDemo();
if (S.user && DEMO) { const u = usuariosDemo().find(x => x.nombre === S.user.nombre); if (u) S.user = { nombre: u.nombre, rol: u.rol, sede: u.sede, pin: '' }; else S.user = null; }
S.sede = sedeInicial();
cargarConfig();
loadDay();
if (S.user) { S.venta = nuevaVenta(); S.rep = nuevoReporte(); S.adm = nuevoAdm(); }
render();
if (S.user) { sync(); revisarAlertas(); pantallaEncendida(); } else cargarUsuarios();
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('sw.js').catch(() => { });
}
// Que el teléfono no borre por su cuenta lo guardado de la app, y avisar si está en navegación privada
if (!DEMO) {
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => { }); } catch (e) { }
  detectarPrivado().then(p => { if (p) avisoPrivado(); }).catch(() => { });
}
window.addEventListener('beforeunload', e => { if (!DEMO && getQueue().length) { e.preventDefault(); e.returnValue = ''; } });
