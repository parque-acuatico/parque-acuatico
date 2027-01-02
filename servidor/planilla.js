/*
 * Emulador de Google Sheets sobre SQLite (Durable Object).
 * Permite correr el código del Apps Script (Codigo.gs) sin cambios: cada pestaña es una lista de filas,
 * y cada cambio queda anotado para copiarlo igual en la planilla de Google (espejo).
 *
 * sql: objeto con exec(query, ...params) → { toArray() }  (API de Durable Objects)
 */

export function crearPlanilla(sql, opciones) {
  const zona = (opciones && opciones.zona) || 'America/Santiago';
  sql.exec(`CREATE TABLE IF NOT EXISTS hojas (nombre TEXT PRIMARY KEY, orden INTEGER)`);
  sql.exec(`CREATE TABLE IF NOT EXISTS filas (hoja TEXT NOT NULL, n INTEGER NOT NULL, v TEXT NOT NULL, PRIMARY KEY (hoja, n))`);
  sql.exec(`CREATE TABLE IF NOT EXISTS kv (tipo TEXT NOT NULL, k TEXT NOT NULL, v TEXT, vence INTEGER, PRIMARY KEY (tipo, k))`);
  sql.exec(`CREATE TABLE IF NOT EXISTS espejo (n INTEGER PRIMARY KEY AUTOINCREMENT, op TEXT NOT NULL)`);

  // Copia en memoria de cada hoja durante una solicitud (se descarta al terminar)
  let memo = {};
  const anotar = op => { if (!opciones || opciones.espejo !== false) sql.exec('INSERT INTO espejo (op) VALUES (?)', JSON.stringify(op)); };

  function filasDe(nombre) {
    if (!memo[nombre]) {
      const out = [];
      sql.exec('SELECT n, v FROM filas WHERE hoja = ? ORDER BY n', nombre).toArray().forEach(f => { out[f.n - 1] = JSON.parse(f.v); });
      memo[nombre] = out;
    }
    return memo[nombre];
  }
  function guardarFila(nombre, n) {
    const fila = filasDe(nombre)[n - 1] || [];
    sql.exec('INSERT OR REPLACE INTO filas (hoja, n, v) VALUES (?, ?, ?)', nombre, n, JSON.stringify(fila));
  }
  function ultimaFila(nombre) {
    const f = filasDe(nombre);
    for (let i = f.length - 1; i >= 0; i--) if (f[i] && f[i].some(x => x !== '' && x != null)) return i + 1;
    return 0;
  }
  function ultimaColumna(nombre) {
    let m = 0; filasDe(nombre).forEach(f => { if (!f) return; for (let i = f.length - 1; i >= 0; i--) if (f[i] !== '' && f[i] != null) { m = Math.max(m, i + 1); break; } });
    return m;
  }

  function rango(nombre, r, c, nr, nc) {
    nr = nr || 1; nc = nc || 1;
    const R = {
      getValues() {
        const f = filasDe(nombre), out = [];
        for (let i = 0; i < nr; i++) {
          const fila = f[r - 1 + i] || [], o = [];
          for (let j = 0; j < nc; j++) { const v = fila[c - 1 + j]; o.push(v == null ? '' : v); }
          out.push(o);
        }
        return out;
      },
      getValue() { return R.getValues()[0][0]; },
      setValues(vals) {
        const f = filasDe(nombre);
        vals.forEach((filaV, i) => {
          const n = r + i; const fila = (f[n - 1] || []).slice();
          filaV.forEach((v, j) => { while (fila.length < c - 1 + j) fila.push(''); fila[c - 1 + j] = v instanceof Date ? v.toISOString() : (v == null ? '' : v); });
          f[n - 1] = fila; guardarFila(nombre, n);
        });
        anotar({ h: nombre, op: 'set', r, c, v: vals });
        return R;
      },
      setValue(v) { return R.setValues([[v]]); },
      // Formato: no aplica en la base de datos
      setNumberFormat() { return R; }, setNumberFormats() { return R; }, setFontWeight() { return R; }, setBackground() { return R; },
      setFontColor() { return R; }, setHorizontalAlignment() { return R; }, setWrap() { return R; }, merge() { return R; }, setBorder() { return R; },
      clearContent() { return R.setValues(Array.from({ length: nr }, () => Array.from({ length: nc }, () => ''))); }
    };
    return R;
  }

  function hoja(nombre) {
    const H = {
      getName: () => nombre,
      getLastRow: () => ultimaFila(nombre),
      getLastColumn: () => ultimaColumna(nombre),
      getMaxRows: () => Math.max(ultimaFila(nombre) + 1000, 1000),
      getMaxColumns: () => Math.max(ultimaColumna(nombre), 26),
      insertRowsAfter() { return H; }, insertColumnsAfter() { return H; },
      getRange(r, c, nr, nc) { return rango(nombre, r, c, nr, nc); },
      getDataRange() { return rango(nombre, 1, 1, Math.max(ultimaFila(nombre), 1), Math.max(ultimaColumna(nombre), 1)); },
      deleteRow(n) {
        const f = filasDe(nombre);
        f.splice(n - 1, 1);
        sql.exec('DELETE FROM filas WHERE hoja = ? AND n = ?', nombre, n);
        sql.exec('UPDATE filas SET n = -(n - 1) WHERE hoja = ? AND n > ?', nombre, n);
        sql.exec('UPDATE filas SET n = -n WHERE hoja = ? AND n < 0', nombre);
        anotar({ h: nombre, op: 'del', r: n });
        return H;
      },
      appendRow(vals) { rango(nombre, ultimaFila(nombre) + 1, 1, 1, vals.length).setValues([vals]); return H; },
      setFrozenRows() { return H; }, setColumnWidth() { return H; }, autoResizeColumns() { return H; }, hideColumns() { return H; },
      protect() { return { setDescription() { return this; }, setWarningOnly() { return this; } }; },
      getProtections() { return []; }
    };
    return H;
  }

  const libro = {
    getSheetByName(nombre) {
      return sql.exec('SELECT nombre FROM hojas WHERE nombre = ?', nombre).toArray().length ? hoja(nombre) : null;
    },
    insertSheet(nombre) {
      const o = sql.exec('SELECT COALESCE(MAX(orden), 0) + 1 AS o FROM hojas').toArray()[0].o;
      sql.exec('INSERT OR IGNORE INTO hojas (nombre, orden) VALUES (?, ?)', nombre, o);
      anotar({ h: nombre, op: 'hoja' });
      return hoja(nombre);
    },
    getSheets() { return sql.exec('SELECT nombre FROM hojas ORDER BY orden').toArray().map(x => hoja(x.nombre)); },
    deleteSheet(h) { const n = h.getName(); sql.exec('DELETE FROM hojas WHERE nombre = ?', n); sql.exec('DELETE FROM filas WHERE hoja = ?', n); delete memo[n]; },
    toast() { }, getId: () => 'base-de-datos', getUrl: () => '',
    setSpreadsheetLocale() { }, setSpreadsheetTimeZone() { }
  };

  const kv = tipo => ({
    get(k) {
      const f = sql.exec('SELECT v, vence FROM kv WHERE tipo = ? AND k = ?', tipo, k).toArray()[0];
      if (!f) return null;
      if (f.vence && f.vence < Date.now()) { sql.exec('DELETE FROM kv WHERE tipo = ? AND k = ?', tipo, k); return null; }
      return f.v;
    },
    put(k, v, seg) { sql.exec('INSERT OR REPLACE INTO kv (tipo, k, v, vence) VALUES (?, ?, ?, ?)', tipo, k, String(v), seg ? Date.now() + seg * 1000 : null); },
    remove(k) { sql.exec('DELETE FROM kv WHERE tipo = ? AND k = ?', tipo, k); },
    getProperty(k) { return this.get(k); },
    setProperty(k, v) { this.put(k, v); return this; },
    deleteProperty(k) { this.remove(k); return this; }
  });

  const fmt = (d, patron) => {
    const p = {};
    new Intl.DateTimeFormat('en-CA', { timeZone: zona, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
      .formatToParts(d).forEach(x => { p[x.type] = x.value; });
    return patron.replace('yyyy', p.year).replace('MM', p.month).replace('dd', p.day).replace('HH', p.hour).replace('mm', p.minute).replace('ss', p.second);
  };

  return {
    SpreadsheetApp: { getActive: () => libro, getActiveSpreadsheet: () => libro, flush() { } },
    CacheService: { getScriptCache: () => kv('cache') },
    PropertiesService: { getScriptProperties: () => kv('prop') },
    LockService: { getScriptLock: () => ({ waitLock() { }, tryLock: () => true, releaseLock() { } }) },
    Utilities: {
      formatDate: (d, tz, patron) => fmt(d, patron),
      getUuid: () => crypto.randomUUID(),
      sleep() { }
    },
    Session: { getScriptTimeZone: () => zona, getEffectiveUser: () => ({ getEmail: () => '' }), getActiveUser: () => ({ getEmail: () => '' }) },
    reiniciarMemo() { memo = {}; },
    // Cargar una planilla completa (migración): { Hoja: [[encabezados], [fila], ...] }
    importar(datos) {
      sql.exec('DELETE FROM filas'); sql.exec('DELETE FROM hojas'); memo = {};
      let o = 1;
      Object.keys(datos).forEach(nombre => {
        sql.exec('INSERT INTO hojas (nombre, orden) VALUES (?, ?)', nombre, o++);
        (datos[nombre] || []).forEach((fila, i) => sql.exec('INSERT INTO filas (hoja, n, v) VALUES (?, ?, ?)', nombre, i + 1, JSON.stringify(fila)));
      });
    },
    exportar() {
      const out = {};
      sql.exec('SELECT nombre FROM hojas ORDER BY orden').toArray().forEach(h => { out[h.nombre] = filasDe(h.nombre).map(f => f || []); });
      return out;
    }
  };
}
