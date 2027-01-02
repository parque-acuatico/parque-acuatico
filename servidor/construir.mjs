// Genera logica.js a partir de apps-script/Codigo.gs: las mismas reglas corren en el servidor.
// Se ejecuta antes de publicar (wrangler.toml → [build]) y en las pruebas.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const aqui = dirname(fileURLToPath(import.meta.url));
const codigo = readFileSync(join(aqui, '..', 'apps-script', 'Codigo.gs'), 'utf8');

const salida = `// GENERADO por construir.mjs desde apps-script/Codigo.gs — no editar a mano.
export function crearLogica(G, ganchos) {
  const { SpreadsheetApp, CacheService, PropertiesService, LockService, Utilities, Session } = G;
  const noDisponible = n => new Proxy({}, { get() { throw new Error(n + ' no está disponible en el servidor'); } });
  const DriveApp = noDisponible('Drive'), UrlFetchApp = noDisponible('UrlFetch'), ScriptApp = noDisponible('ScriptApp');
  const ContentService = { createTextOutput: t => ({ texto: t, setMimeType() { return this; } }), MimeType: { JSON: 'json' } };

${codigo}

  // ---- Ajustes del servidor: lo que necesita Google Drive lo sigue haciendo el Apps Script ----
  archivoDelDia = function (fecha, sede, actual) { return ganchos.archivoDelDia(fecha, sede, actual); };
  protegerPlanilla = function () { };
  carpetaCajas = function () { return null; };
  return { manejar: req => manejar(req), asegurarEsquema: f => asegurarEsquema(f), HOJAS };
}
`;
writeFileSync(join(aqui, 'logica.js'), salida);
console.log('logica.js generado (' + salida.length + ' bytes)');
