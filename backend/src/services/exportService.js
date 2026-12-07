import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import { safeCell } from '../utils/text.js';

/** def = { title, subtitle, columns: [{header, key, width}], rows: [{...}] } */
export async function toXlsx(def) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Villagio Scolastico AFAKA';
  const ws = wb.addWorksheet(def.title.slice(0, 30));
  ws.columns = def.columns.map((c) => ({ header: c.header, key: c.key, width: Math.max(12, Math.round((c.width || 90) / 6)) }));
  const head = ws.getRow(1);
  head.font = { bold: true, color: { argb: 'FF333333' } };
  head.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFC926' } };
  for (const r of def.rows) ws.addRow(Object.fromEntries(def.columns.map((c) => [c.key, safeCell(r[c.key])])));
  ws.views = [{ state: 'frozen', ySplit: 1 }];
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export function toPdf(def) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 36 });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const pageW = doc.page.width - 72;
    const total = def.columns.reduce((s, c) => s + (c.width || 90), 0);
    const widths = def.columns.map((c) => ((c.width || 90) / total) * pageW);

    const header = () => {
      doc.fontSize(15).fillColor('#333').text(`Villagio Scolastico AFAKA — ${def.title}`);
      doc.fontSize(9).fillColor('#666').text(`${def.subtitle || ''}  ·  Généré le ${new Date().toLocaleString('fr-FR')}`);
      doc.moveDown(0.5);
      let x = 36;
      const y = doc.y;
      doc.rect(36, y, pageW, 18).fill('#FFC926');
      doc.fillColor('#333').fontSize(8.5).font('Helvetica-Bold');
      def.columns.forEach((c, i) => { doc.text(c.header, x + 3, y + 5, { width: widths[i] - 6, lineBreak: false, ellipsis: true }); x += widths[i]; });
      doc.font('Helvetica');
      doc.y = y + 22;
    };
    header();
    def.rows.forEach((r, idx) => {
      if (doc.y > doc.page.height - 60) { doc.addPage(); header(); }
      const y = doc.y;
      if (idx % 2 === 0) doc.rect(36, y - 2, pageW, 15).fill('#f4f4f4');
      doc.fillColor('#222').fontSize(8);
      let x = 36;
      def.columns.forEach((c, i) => {
        const val = r[c.key] === null || r[c.key] === undefined ? '' : String(r[c.key]);
        doc.text(val, x + 3, y + 1, { width: widths[i] - 6, lineBreak: false, ellipsis: true });
        x += widths[i];
      });
      doc.y = y + 15;
    });
    if (!def.rows.length) doc.fillColor('#666').fontSize(10).text('Aucune donnée pour ces filtres.');
    doc.end();
  });
}
