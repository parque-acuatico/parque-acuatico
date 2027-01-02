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
    env.DB.prepare('CREATE INDEX IF NOT EXISTS rechazos_disp ON rechazos (disp, entregado)')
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
    // Ya quedó en la planilla: se borra el contenido (trae el PIN) y se deja solo el registro de que se entregó
    stmts.push(env.DB.prepare("UPDATE lotes SET estado = 'hecho', body = NULL, error = NULL WHERE id = ?").bind(id));
    await env.DB.batch(stmts);
  }
}

async function rechazosPara(env, disp) {
  if (!disp) return [];
  const { results } = await env.DB.prepare('SELECT opId, kind, fecha, motivo FROM rechazos WHERE disp = ? AND entregado = 0').bind(disp).all();
  if (results.length) await env.DB.prepare('UPDATE rechazos SET entregado = 1 WHERE disp = ? AND entregado = 0').bind(disp).run();
  return results;
}

/* ---------- al ver el día: sumar lo que todavía va en camino ---------- */
function sinTildes(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim(); }
function upsert(arr, obj) {
  const out = (arr || []).slice(); const i = out.findIndex(x => x.id === obj.id);
  if (i >= 0) out[i] = obj; else out.push(obj);
  return out;
}
async function sumarEnCamino(env, d, fecha, sede) {
  const { results } = await env.DB.prepare("SELECT body FROM lotes WHERE estado IN ('pendiente', 'enviando') ORDER BY creado").all();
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
    if (req.method !== 'POST') {
      // Para revisar que el servidor está vivo, y cuántas cosas van en camino a la planilla
      await asegurar(env);
      const p = await env.DB.prepare("SELECT COUNT(*) AS n, MIN(creado) AS desde FROM lotes WHERE estado IN ('pendiente', 'enviando')").first();
      const ult = await env.DB.prepare("SELECT error FROM lotes WHERE error IS NOT NULL AND estado = 'pendiente' ORDER BY creado DESC LIMIT 1").first();
      return json({ ok: true, servidor: 'caja', planilla: env.APPS_SCRIPT_URL ? 'configurada' : 'FALTA APPS_SCRIPT_URL', enCamino: p ? p.n : 0, desde: p && p.desde ? new Date(p.desde).toISOString() : null, ultimoError: ult ? ult.error : null });
    }
    const texto = await req.text();
    let body;
    try { body = JSON.parse(texto); } catch (e) { return json({ ok: false, error: 'Solicitud inválida' }); }
    try {
      await asegurar(env);
      if (body.action === 'sync' && Array.isArray(body.ops)) {
        const ops = body.ops.filter(o => o && o.opId);
        await env.DB.prepare('INSERT INTO lotes (id, creado, disp, usuario, body, estado, intentos, ops) VALUES (?, ?, ?, ?, ?, ?, 0, ?)')
          .bind(crypto.randomUUID(), Date.now(), String(body.disp || ''), String(body.usuario || ''), texto, 'pendiente', ops.length).run();
        ctx.waitUntil(entregarPendientes(env).catch(() => { }));
        return json({ ok: true, applied: ops.map(o => o.opId), rechazados: await rechazosPara(env, body.disp), servidor: true });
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
  }
};
