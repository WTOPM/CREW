import ExcelJS from 'exceljs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const src = path.join(root, '_ad_user_sample.xlsx');
const dest = path.join(root, 'public', 'templates', 'a-and-d.xlsx');

/** Rows that must stay numeric (qty / wait / drafts) — never date-formatted. */
const NUMBER_ROWS = [
  14, 20, 26, 32, 37, 42, // pilot wait
  46, 50, 52, 56, // tug qty + wait
  60, 65, 66, 67, // boatmen / hatch / drafts
];

/** Rows that hold date-times. */
const DATE_ROWS = [
  12, 13, 18, 19, 24, 25, 30, 31, 35, 36, 40, 41, // pilot on/off
  47, 48, 53, 54, // tug start/end
];

const DATE_FMT = 'm/d/yy "h":mm';

const wb = new ExcelJS.Workbook();
await wb.xlsx.readFile(src);
const ws = wb.getWorksheet('A&D report NEW') ?? wb.worksheets[0];
if (!ws) throw new Error('A&D sheet missing');

for (const [r, c] of [
  [2, 4],
  [3, 4],
  [4, 4],
  [5, 4],
]) {
  ws.getCell(r, c).value = null;
}

for (let c = 4; c <= 40; c++) {
  ws.getCell(6, c).value = null;
  ws.getCell(7, c).value = null;
}

for (const row of NUMBER_ROWS) {
  for (let c = 4; c <= 40; c++) {
    ws.getCell(row, c).numFmt = 'General';
  }
}

for (const row of DATE_ROWS) {
  for (let c = 4; c <= 40; c++) {
    ws.getCell(row, c).numFmt = DATE_FMT;
  }
}

await wb.xlsx.writeFile(dest);
console.log('Wrote', dest);

const check = new ExcelJS.Workbook();
await check.xlsx.readFile(dest);
const sheet = check.worksheets[0];
const codes = [];
for (let c = 4; c <= 18; c++) codes.push(sheet.getCell(6, c).value);
console.log('vessel', sheet.getCell(2, 4).value, 'codes', codes);
console.log('r46', sheet.getCell(46, 10).numFmt, 'r47', sheet.getCell(47, 10).numFmt);
