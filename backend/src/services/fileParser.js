// Lecture de fichiers Excel / CSV / PDF -> tableau de lignes. Bibliothèques gratuites, aucune IA.
import path from 'node:path';
import crypto from 'node:crypto';
import ExcelJS from 'exceljs';
import { parse as parseCsv } from 'csv-parse/sync';
import pdfParse from 'pdf-parse/lib/pdf-parse.js';
import { HttpError } from '../utils/errors.js';
import { parseDate, cleanText } from '../utils/text.js';
import { detectColumns, looksLikeHeader, guessMappingWithoutHeader } from '../utils/columns.js';

export const MAX_ROWS = 5000;

export const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

export function detectFileType(filename, buf) {
  const ext = path.extname(filename || '').toLowerCase();
  if (!buf || buf.length === 0) throw new HttpError(400, 'Le fichier est vide.');
  if (ext === '.xlsx') {
    if (buf.subarray(0, 2).toString('latin1') !== 'PK') throw new HttpError(400, "Ce fichier n'est pas un classeur Excel (.xlsx) valide.");
    return 'xlsx';
  }
  if (ext === '.csv') {
    if (buf.subarray(0, 4096).includes(0)) throw new HttpError(400, "Ce fichier n'est pas un CSV texte valide.");
    return 'csv';
  }
  if (ext === '.pdf') {
    if (buf.subarray(0, 5).toString('latin1') !== '%PDF-') throw new HttpError(400, "Ce fichier n'est pas un PDF valide.");
    return 'pdf';
  }
  throw new HttpError(400, 'Format non accepté. Formats autorisés : Excel (.xlsx), CSV (.csv) et PDF (.pdf).');
}

function cellValue(v) {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return parseDate(v) || '';
  if (typeof v === 'object') {
    if ('result' in v) return cellValue(v.result);
    if (Array.isArray(v.richText)) return v.richText.map((t) => t.text).join('').trim();
    if ('text' in v) return cellValue(v.text);
    if ('error' in v) return '';
    return '';
  }
  return typeof v === 'string' ? v.trim() : v;
}

async function readXlsx(buf) {
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(buf);
  } catch {
    throw new HttpError(400, 'Impossible de lire ce classeur Excel (fichier corrompu ou protégé).');
  }
  const ws = wb.worksheets.find((w) => w.actualRowCount > 0);
  if (!ws) throw new HttpError(400, 'Le classeur ne contient aucune donnée.');
  if (ws.actualRowCount > MAX_ROWS + 20) throw new HttpError(400, `Trop de lignes (maximum ${MAX_ROWS}).`);
  const width = ws.columnCount;
  const rows = [];
  ws.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    rows.push({ line: rowNumber, cells: Array.from({ length: width }, (_, i) => cellValue(row.getCell(i + 1).value)) });
  });
  return { rows, sheet: ws.name };
}

function readCsv(buf) {
  let text = buf.toString('utf8');
  if (text.includes('\uFFFD')) text = buf.toString('latin1');
  text = text.replace(/^\uFEFF/, '');
  const head = text.split(/\r?\n/).slice(0, 5).join('\n');
  const delimiter = [';', ',', '\t', '|']
    .map((d) => ({ d, n: head.split(d).length - 1 }))
    .sort((a, b) => b.n - a.n)[0];
  let records;
  try {
    records = parseCsv(text, { delimiter: delimiter.n > 0 ? delimiter.d : ',', relax_column_count: true, relax_quotes: true, skip_empty_lines: true, trim: true });
  } catch {
    throw new HttpError(400, 'Le fichier CSV est mal formé et ne peut pas être lu.');
  }
  if (records.length > MAX_ROWS + 20) throw new HttpError(400, `Trop de lignes (maximum ${MAX_ROWS}).`);
  return { rows: records.map((cells, i) => ({ line: i + 1, cells })) };
}

async function readPdf(buf) {
  let data;
  try {
    data = await pdfParse(buf);
  } catch {
    throw new HttpError(400, 'Impossible de lire ce PDF (fichier corrompu ou protégé par mot de passe).');
  }
  const text = (data.text || '').trim();
  if (text.length < 20) {
    throw new HttpError(422, "Ce PDF ne contient pas de texte extractible (document scanné). L'OCR n'est pas pris en charge : saisissez les données manuellement ou fournissez un fichier Excel/CSV.");
  }
  const rows = [];
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (!line) return;
    let cells = line.split(/\t| {2,}|\s*[;|]\s*/).map((c) => c.trim()).filter(Boolean);
    if (cells.length < 2) {
      const m = line.match(/^(.+?)\s+(\d+(?:[.,]\d+)?)\s*([A-Za-zÀ-ÿ.]{1,12})?$/);
      if (m) cells = [m[1], m[2], m[3]].filter(Boolean);
    }
    if (cells.length >= 2) rows.push({ line: i + 1, cells });
  });
  if (rows.length < 1) throw new HttpError(422, 'Aucun tableau exploitable détecté dans ce PDF. Utilisez un fichier Excel ou CSV.');
  if (rows.length > MAX_ROWS) throw new HttpError(400, `Trop de lignes (maximum ${MAX_ROWS}).`);
  return { rows };
}

/** Retourne { type, headers, rows:[{line,cells}], hasHeader, mapping, confidence, warnings, requiresReview } */
export async function parseDocument(filename, buf) {
  const type = detectFileType(filename, buf);
  const raw = type === 'xlsx' ? await readXlsx(buf) : type === 'csv' ? readCsv(buf) : await readPdf(buf);
  const width = Math.max(0, ...raw.rows.map((r) => r.cells.length));
  let all = raw.rows
    .map((r) => ({ line: r.line, cells: Array.from({ length: width }, (_, i) => (r.cells[i] === undefined ? '' : r.cells[i])) }))
    .filter((r) => r.cells.some((c) => String(c).trim() !== ''));
  if (!all.length) throw new HttpError(400, 'Le document ne contient aucune ligne exploitable.');

  const warnings = [];
  let headerIdx = -1;
  for (let i = 0; i < Math.min(10, all.length); i++) {
    if (looksLikeHeader(all[i].cells)) { headerIdx = i; break; }
  }
  let headers;
  let mapping;
  let confidence = {};
  if (headerIdx >= 0) {
    headers = all[headerIdx].cells.map((c, i) => cleanText(c, 80) || `Colonne ${i + 1}`);
    ({ mapping, confidence } = detectColumns(headers));
    all = all.slice(headerIdx + 1);
  } else {
    headers = Array.from({ length: width }, (_, i) => `Colonne ${i + 1}`);
    mapping = guessMappingWithoutHeader(all);
    warnings.push("Aucun en-tête reconnu : les colonnes ont été devinées d'après leur contenu. Vérifiez-les attentivement.");
  }
  if (!all.length) throw new HttpError(400, 'Le document ne contient que des en-têtes, aucune donnée.');
  if (type === 'pdf') warnings.push("Extraction PDF approximative : relisez chaque ligne avant de valider l'importation.");
  return { type, headers, rows: all, hasHeader: headerIdx >= 0, mapping, confidence, warnings, requiresReview: type === 'pdf' };
}
