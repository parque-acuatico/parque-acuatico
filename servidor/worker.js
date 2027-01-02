/*
 * Servidor rápido de la Caja (Cloudflare Worker + base de datos D1).
 *
 * Qué hace:
 *  - Recibe las ventas, gastos, cierres e inventario de los teléfonos y los guarda al instante en la base de datos.
 *    El teléfono queda libre en menos de un segundo, aunque Google esté lento.
 *  - Después los entrega al Apps Script (la planilla sigue siendo el registro oficial y el respaldo para Pia).
 *    Si Google falla, reintenta solo cada minuto hasta que queden guardados.
 *  - Lo demás (entrar, ver el día, reportes, ajustes) pasa directo al Apps Script. Al ver el día, suma lo que
 *    todavía está en camino a la planilla, para que nadie vea "desaparecer" una venta.
 *
 * Configuración en Cloudflare (una vez):
 *  - Variable APPS_SCRIPT_URL = la URL /exec del Apps Script.
 *  - Base de datos D1 enlazada con el nombre DB.
 *  - Activador programado (cron) "* * * * *" para los reintentos.
 */

import { DurableObject } from 'cloudflare:workers';
import { crearPlanilla } from './planilla.js';
import { crearLogica } from './logica.js';

/* ======================================================================
 * Base de datos principal (Durable Object con SQLite).
 * Corre las mismas reglas del Apps Script (logica.js se genera desde Codigo.gs) sobre sus propias tablas,
 * y mantiene la planilla de Google como copia exacta (espejo). La planilla diaria del Drive la genera el Apps Script.
 * Mientras no se migre, todo sigue pasando por la planilla como antes.
 * ====================================================================== */
export class Caja extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.env = env;
    this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS trabajos (fecha TEXT NOT NULL, sede TEXT NOT NULL, PRIMARY KEY (fecha, sede))');
    this.G = crearPlanilla(this.sql);
    this.L = crearLogica(this.G, {
      archivoDelDia: (fecha, sede, actual) => {
        this.sql.exec('INSERT OR IGNORE INTO trabajos (fecha, sede) VALUES (?, ?)', String(fecha), String(sede));
        const a = actual || {};
        return { id: a.archivoId || '', url: /^https?:/.test(String(a.archivo || '')) ? a.archivo : 'Se está generando en el Drive…' };
      }
    });
  }
  migrado() { return this.G.PropertiesService.getScriptProperties().getProperty('__migrado') === '1'; }

  // Atiende una solicitud de la app. Devuelve null si la base todavía no está activa.
  async manejar(texto) {
    if (!this.migrado()) return null;
    let req; try { req = JSON.parse(texto); } catch (e) { return { ok: false, error: 'Solicitud inválida' }; }
    let r;
    this.G.reiniciarMemo();
    try { r = this.ctx.storage.transactionSync(() => this.L.manejar(req)); }
    catch (e) { r = { ok: false, error: String(e && e.message || e) }; }
    this.G.reiniciarMemo();
    await this.programarEspejo(1000);
    return r;
  }
  async programarEspejo(ms) {
    const hay = this.sql.exec('SELECT (SELECT COUNT(*) FROM espejo) + (SELECT COUNT(*) FROM trabajos) AS n').toArray()[0].n;
    if (!hay) return;
    const act = await this.ctx.storage.getAlarm();
    if (!act || act > Date.now() + ms) await this.ctx.storage.setAlarm(Date.now() + ms);
  }
  async alPlanilla(cuerpo, espera) {
    const clave = this.env.CLAVE_PLANILLA;
    if (!clave) throw new Error('Falta CLAVE_PLANILLA en el servidor');
    const r = await alAppsScript(this.env, JSON.stringify(Object.assign({ clave }, cuerpo)), espera || 120000);
    if (!r || !r.ok) throw new Error((r && r.error) || 'La planilla no respondió');
    return r;
  }
  // Copia a la planilla lo que cambió y pide las planillas diarias pendientes
  async alarm() {
    try {
      for (let vuelta = 0; vuelta < 20; vuelta++) {
        const filas = this.sql.exec('SELECT n, op FROM espejo ORDER BY n LIMIT 300').toArray();
        if (!filas.length) break;
        await this.alPlanilla({ action: 'espejo', ops: filas.map(f => JSON.parse(f.op)) });
        this.sql.exec('DELETE FROM espejo WHERE n <= ?', filas[filas.length - 1].n);
      }
      const trabajos = this.sql.exec('SELECT fecha, sede FROM trabajos').toArray();
      for (const t of trabajos) {
        const r = await this.alPlanilla({ action: 'archivoDia', fecha: t.fecha, sede: t.sede }, 240000);
        this.G.reiniciarMemo();
        this.ctx.storage.transactionSync(() => {
          this.guardarArchivo(t.fecha, t.sede, r.url, r.id);
          this.sql.exec('DELETE FROM trabajos WHERE fecha = ? AND sede = ?', t.fecha, t.sede);
        });
        this.G.reiniciarMemo();
      }
      await this.programarEspejo(1000);
    } catch (e) {
      this.sql.exec("INSERT OR REPLACE INTO kv (tipo, k, v, vence) VALUES ('estado', 'errorEspejo', ?, NULL)", new Date().toISOString() + ' ' + String(e.message || e));
      await this.ctx.storage.setAlarm(Date.now() + 60000);   // se reintenta en un minuto
    }
  }
  guardarArchivo(fecha, sede, url, id) {
    const sh = this.G.SpreadsheetApp.getActive().getSheetByName('Cierres'); if (!sh) return;
    const h = this.L.HOJAS.Cierres, cf = h.indexOf('fecha'), cs = h.indexOf('sede'), ce = h.indexOf('estado'), ca = h.indexOf('archivo'), ci = h.indexOf('archivoId');
    const n = sh.getLastRow(); if (n < 2) return;
    const vals = sh.getRange(2, 1, n - 1, h.length).getValues();
    const sin = x => String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
    vals.forEach((f, i) => {
      if (String(f[cf]) === fecha && sin(f[cs]) === sin(sede) && String(f[ce]) === 'cerrada') {
        sh.getRange(i + 2, ca + 1, 1, 1).setValues([[url || '']]);
        sh.getRange(i + 2, ci + 1, 1, 1).setValues([[id || '']]);
      }
    });
  }
  estado() {
    const kv = this.G.PropertiesService.getScriptProperties();
    const n = t => this.sql.exec('SELECT COUNT(*) AS n FROM ' + t).toArray()[0].n;
    const err = this.sql.exec("SELECT v FROM kv WHERE tipo = 'estado' AND k = 'errorEspejo'").toArray()[0];
    const filas = {};
    this.sql.exec('SELECT hoja, COUNT(*) AS n FROM filas GROUP BY hoja').toArray().forEach(f => { filas[f.hoja] = f.n - 1; });
    return { base: this.migrado() ? 'activa' : 'sin migrar', migradoEn: kv.getProperty('__migradoEn'), espejoPendiente: n('espejo'), planillasPendientes: n('trabajos'), ultimoErrorEspejo: err ? err.v : null, filas };
  }
  // Trae todo desde la planilla y deja la base activa. La planilla pasa a ser copia (ya no recibe escrituras directas).
  async migrar() {
    const r = await this.alPlanilla({ action: 'exportar' }, 240000);
    this.ctx.storage.transactionSync(() => {
      this.G.importar(r.hojas);
      this.sql.exec('DELETE FROM espejo'); this.sql.exec('DELETE FROM trabajos');
      this.sql.exec("DELETE FROM kv WHERE tipo = 'prop'");
      const p = this.G.PropertiesService.getScriptProperties();
      Object.keys(r.propiedades || {}).forEach(k => p.setProperty(k, r.propiedades[k]));
      p.setProperty('__migrado', '1'); p.setProperty('__migradoEn', new Date().toISOString());
      // El esquema ya está al día en la planilla: no se vuelve a revisar al primer uso
      this.G.CacheService.getScriptCache().remove('esquema');
    });
    this.G.reiniciarMemo();
    const filas = {}; Object.keys(r.hojas).forEach(k => { filas[k] = r.hojas[k].length - 1; });
    return { ok: true, filas };
  }
  async volverALaPlanilla() {
    await this.alarm();   // primero se copia todo lo pendiente
    const pend = this.sql.exec('SELECT COUNT(*) AS n FROM espejo').toArray()[0].n;
    if (pend) return { ok: false, error: 'Quedan ' + pend + ' cambios sin copiar a la planilla; reintenta en un minuto' };
    await this.alPlanilla({ action: 'modoNormal' });
    this.G.PropertiesService.getScriptProperties().setProperty('__migrado', '0');
    return { ok: true };
  }
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type'
};

function json(obj, status) {
  return new Response(JSON.stringify(obj), { status: status || 200, headers: Object.assign({ 'Content-Type': 'application/json; charset=utf-8' }, CORS) });
}

let tablasListas = false;
async function asegurar(env) {
  if (tablasListas) return;
  await env.DB.batch([
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS lotes (
      id TEXT PRIMARY KEY, creado INTEGER NOT NULL, disp TEXT, usuario TEXT, body TEXT,
      estado TEXT NOT NULL, intentos INTEGER NOT NULL DEFAULT 0, tomado INTEGER, error TEXT, ops INTEGER)`),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS lotes_estado ON lotes (estado, creado)'),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS rechazos (
      opId TEXT PRIMARY KEY, disp TEXT, kind TEXT, fecha TEXT, motivo TEXT, entregado INTEGER NOT NULL DEFAULT 0, creado INTEGER)`),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS rechazos_disp ON rechazos (disp, entregado)'),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS dia_cache (k TEXT PRIMARY KEY, t INTEGER NOT NULL, body TEXT NOT NULL)')
  ]);
  tablasListas = true;
}

/* ---------- hablar con el Apps Script ---------- */
async function alAppsScript(env, texto, esperaMs) {
  if (!env.APPS_SCRIPT_URL) throw new Error('Falta configurar APPS_SCRIPT_URL en el servidor');
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), esperaMs || 60000);
  try {
    const r = await fetch(env.APPS_SCRIPT_URL, {
      method: 'POST', body: texto, redirect: 'follow', signal: ctrl.signal,
      headers: { 'Content-Type': 'text/plain;charset=utf-8' }
    });
    const t2 = await r.text();
    try { return JSON.parse(t2); } catch (e) { throw new Error('Google respondió algo inesperado (' + r.status + ')'); }
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('Google no respondió a tiempo');
    throw e;
  } finally { clearTimeout(t); }
}

/* ---------- entregar a la planilla lo que está en camino ---------- */
const ERROR_DE_ACCESO = /PIN incorrecto/i;   // PIN cambiado: no se reintenta (bloquearía al usuario); se avisa al teléfono

async function entregarPendientes(env, limite) {
  const ahora = Date.now();
  const { results } = await env.DB.prepare(
    "SELECT id FROM lotes WHERE estado = 'pendiente' OR (estado = 'enviando' AND tomado < ?) ORDER BY creado LIMIT ?"
  ).bind(ahora - 120000, limite || 10).all();
  for (const { id } of results) {
    // Tomarlo de forma segura: si otro proceso ya lo está enviando, se salta
    const tomado = await env.DB.prepare(
      "UPDATE lotes SET estado = 'enviando', tomado = ? WHERE id = ? AND (estado = 'pendiente' OR (estado = 'enviando' AND tomado < ?))"
    ).bind(Date.now(), id, Date.now() - 120000).run();
    if (!tomado.meta || !tomado.meta.changes) continue;
    const fila = await env.DB.prepare('SELECT * FROM lotes WHERE id = ?').bind(id).first();
    if (!fila) continue;
    let res;
    try {
      res = await alAppsScript(env, fila.body, 60000);
    } catch (e) {
      // Google lento o caído: vuelve a la fila y se reintenta en el próximo minuto
      await env.DB.prepare("UPDATE lotes SET estado = 'pendiente', intentos = intentos + 1, error = ? WHERE id = ?").bind(String(e.message || e), id).run();
      break; // no seguir martillando a Google en esta vuelta
    }
    let body = {};
    try { body = JSON.parse(fila.body); } catch (e) { }
    const ops = Array.isArray(body.ops) ? body.ops : [];
    const rech = [];
    if (res && res.ok) {
      (res.rechazados || []).forEach(r => rech.push(r));
    } else if (res && ERROR_DE_ACCESO.test(String(res.error || ''))) {
      ops.forEach(o => rech.push({ opId: o.opId, kind: o.kind, fecha: o.fecha, motivo: String(res.error) }));
    } else {
      await env.DB.prepare("UPDATE lotes SET estado = 'pendiente', intentos = intentos + 1, error = ? WHERE id = ?").bind(String((res && res.error) || 'error'), id).run();
      continue;
    }
    const stmts = rech.map(r => env.DB.prepare(
      'INSERT OR REPLACE INTO rechazos (opId, disp, kind, fecha, motivo, entregado, creado) VALUES (?, ?, ?, ?, ?, 0, ?)'
    ).bind(String(r.opId), fila.disp || '', r.kind || '', r.fecha || '', r.motivo || 'rechazado', Date.now()));
    // Ya quedó en la planilla: se guarda solo lo vendido, sin usuario ni PIN (sirve para mostrarlo mientras la copia del día se pone al día)
    stmts.push(env.DB.prepare("UPDATE lotes SET estado = 'hecho', body = ?, error = NULL WHERE id = ?").bind(JSON.stringify({ ops }), id));
    await env.DB.batch(stmts);
  }
}

async function rechazosPara(env, disp) {
  if (!disp) return [];
  const { results } = await env.DB.prepare('SELECT opId, kind, fecha, motivo FROM rechazos WHERE disp = ? AND entregado = 0').bind(disp).all();
  if (results.length) await env.DB.prepare('UPDATE rechazos SET entregado = 1 WHERE disp = ? AND entregado = 0').bind(disp).run();
  return results;
}

async function clave(txt) {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(txt));
  return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join('');
}
/* ---------- al ver el día: sumar lo que todavía va en camino ---------- */
function sinTildes(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim(); }
function upsert(arr, obj) {
  const out = (arr || []).slice(); const i = out.findIndex(x => x.id === obj.id);
  if (i >= 0) out[i] = obj; else out.push(obj);
  return out;
}
async function sumarEnCamino(env, d, fecha, sede, desde) {
  const { results } = await env.DB.prepare("SELECT body FROM lotes WHERE (estado IN ('pendiente', 'enviando') OR (estado = 'hecho' AND creado > ?)) AND body IS NOT NULL ORDER BY creado").bind(desde || Date.now()).all();
  results.forEach(({ body }) => {
    let b; try { b = JSON.parse(body); } catch (e) { return; }
    (b.ops || []).filter(o => o && o.data && o.fecha === fecha && sinTildes(o.data.sede) === sinTildes(sede)).forEach(o => {
      if (o.kind === 'registro' && o.data.marcaIngreso) {
        const x = (d.registros || []).find(r => r.id === o.data.id);
        if (x) { const m = Object.assign({}, o.data); delete m.marcaIngreso; d.registros = upsert(d.registros, Object.assign({}, x, m)); }
      } else if (o.kind === 'registro') d.registros = upsert(d.registros, o.data);
      else if (o.kind === 'gasto') d.gastos = upsert(d.gastos, o.data);
      else if (o.kind === 'inventario') d.inventario = upsert(d.inventario, o.data);
      else if (o.kind === 'cierre') {
        const per = c => String((c && c.persona) || '').trim();
        const lista = (d.cierres || []).slice(); const i = lista.findIndex(c => per(c) === per(o.data));
        if (i >= 0) lista[i] = Object.assign({}, lista[i], o.data); else lista.push(o.data);
        d.cierres = lista;
      }
    });
  });
  return d;
}

export default {
  async fetch(req, env, ctx) {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    // Administración desde el navegador: /servidor?clave=...&que=estado|migrar|volver
    const url = new URL(req.url);
    if (req.method === 'GET' && url.pathname.replace(/\/+$/, '') === '/servidor') {
      req = new Request(req.url, { method: 'POST', body: JSON.stringify({ action: 'servidor', clave: url.searchParams.get('clave') || '', que: url.searchParams.get('que') || 'estado' }) });
    }
    if (req.method !== 'POST') {
      // Para revisar que el servidor está vivo, y cuántas cosas van en camino a la planilla
      await asegurar(env);
      const p = await env.DB.prepare("SELECT COUNT(*) AS n, MIN(creado) AS desde FROM lotes WHERE estado IN ('pendiente', 'enviando')").first();
      const ult = await env.DB.prepare("SELECT error FROM lotes WHERE error IS NOT NULL AND estado = 'pendiente' ORDER BY creado DESC LIMIT 1").first();
      let base = 'no enlazada';
      if (env.CAJA) { try { const e = await env.CAJA.get(env.CAJA.idFromName('principal')).estado(); base = e.base + (e.espejoPendiente ? ', ' + e.espejoPendiente + ' cambios por copiar a la planilla' : '') + (e.ultimoErrorEspejo ? ' (último error: ' + e.ultimoErrorEspejo + ')' : ''); } catch (e) { base = 'error: ' + e.message; } }
      return json({ ok: true, servidor: 'caja', planilla: env.APPS_SCRIPT_URL ? 'configurada' : 'FALTA APPS_SCRIPT_URL', baseDeDatos: base, enCamino: p ? p.n : 0, desde: p && p.desde ? new Date(p.desde).toISOString() : null, ultimoError: ult ? ult.error : null });
    }
    const texto = await req.text();
    let body;
    try { body = JSON.parse(texto); } catch (e) { return json({ ok: false, error: 'Solicitud inválida' }); }
    const caja = env.CAJA ? env.CAJA.get(env.CAJA.idFromName('principal')) : null;
    try {
      // Administración del servidor (con la clave): migrar, volver a la planilla, ver estado
      if (body.action === 'servidor') {
        if (!env.CLAVE_PLANILLA || body.clave !== env.CLAVE_PLANILLA) return json({ ok: false, error: 'Clave incorrecta' });
        if (!caja) return json({ ok: false, error: 'Falta enlazar la base de datos (CAJA)' });
        if (body.que === 'migrar') {
          const r = await caja.migrar();
          await asegurar(env);
          // Lo que estaba en camino a la planilla entra ahora a la base de datos, en orden
          const { results } = await env.DB.prepare("SELECT id, body FROM lotes WHERE estado IN ('pendiente', 'enviando') ORDER BY creado").all();
          let lotes = 0;
          for (const l of results) { await caja.manejar(l.body); await env.DB.prepare("UPDATE lotes SET estado = 'hecho', body = NULL WHERE id = ?").bind(l.id).run(); lotes++; }
          return json(Object.assign(r, { lotesPendientesAplicados: lotes }));
        }
        if (body.que === 'volver') return json(await caja.volverALaPlanilla());
        return json(Object.assign({ ok: true }, await caja.estado()));
      }
      // Con la base de datos activa, la responde ella (rápido, sin pasar por Google)
      if (caja && body.action !== 'servidor') {
        const r = await caja.manejar(texto);
        if (r) return json(r);
      }
      await asegurar(env);
      if (body.action === 'sync' && Array.isArray(body.ops)) {
        const ops = body.ops.filter(o => o && o.opId);
        await env.DB.prepare('INSERT INTO lotes (id, creado, disp, usuario, body, estado, intentos, ops) VALUES (?, ?, ?, ?, ?, ?, 0, ?)')
          .bind(crypto.randomUUID(), Date.now(), String(body.disp || ''), String(body.usuario || ''), texto, 'pendiente', ops.length).run();
        ctx.waitUntil(entregarPendientes(env).catch(() => { }));
        return json({ ok: true, applied: ops.map(o => o.opId), rechazados: await rechazosPara(env, body.disp), servidor: true });
      }
      // Ver el día: responde al instante con la última copia (si es reciente) y la actualiza por detrás
      if (body.action === 'getDay') {
        const k = await clave([body.usuario, body.pin, body.fecha, body.sede].join('|'));
        const c = await env.DB.prepare('SELECT t, body FROM dia_cache WHERE k = ?').bind(k).first();
        const refrescar = async () => {
          const r = await alAppsScript(env, texto, 60000);
          if (r && r.ok) await env.DB.prepare('INSERT OR REPLACE INTO dia_cache (k, t, body) VALUES (?, ?, ?)').bind(k, Date.now(), JSON.stringify(r)).run();
          return r;
        };
        let r, desde = Date.now();
        if (c && Date.now() - c.t < 20 * 60000) {
          r = JSON.parse(c.body); desde = c.t - 120000;
          ctx.waitUntil(refrescar().catch(() => { }));
        } else {
          r = await refrescar();
        }
        if (r && r.ok) {
          await sumarEnCamino(env, r, String(body.fecha || ''), String(body.sede || ''), desde);
          const rech = await rechazosPara(env, body.disp);
          if (rech.length) r.rechazadosServidor = rech;
        }
        ctx.waitUntil(entregarPendientes(env).catch(() => { }));
        return json(r);
      }
      // Todo lo demás pasa directo a la planilla
      const r = await alAppsScript(env, texto, 60000);
      if (r && r.ok && body.action === 'getDay') {
        await sumarEnCamino(env, r, String(body.fecha || ''), String(body.sede || ''));
        const rech = await rechazosPara(env, body.disp);
        if (rech.length) r.rechazadosServidor = rech;
      }
      ctx.waitUntil(entregarPendientes(env).catch(() => { }));
      return json(r);
    } catch (e) {
      return json({ ok: false, error: String(e.message || e) });
    }
  },
  async scheduled(evento, env, ctx) {
    await asegurar(env);
    ctx.waitUntil(entregarPendientes(env, 30));
    // Limpieza: lo ya entregado hace más de 3 días y las copias del día viejas
    ctx.waitUntil(env.DB.batch([
      env.DB.prepare("DELETE FROM lotes WHERE estado = 'hecho' AND creado < ?").bind(Date.now() - 3 * 86400000),
      env.DB.prepare('DELETE FROM dia_cache WHERE t < ?').bind(Date.now() - 86400000),
      env.DB.prepare('DELETE FROM rechazos WHERE creado < ?').bind(Date.now() - 7 * 86400000)
    ]).catch(() => { }));
  }
};
