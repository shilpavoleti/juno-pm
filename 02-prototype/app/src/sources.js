import Papa from 'papaparse';
import { read, utils, SSF } from 'xlsx';
import { unzipSync, strFromU8 } from 'fflate';

const WORD_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const get = (node, name) => [...node.getElementsByTagNameNS(WORD_NS, name)];
const wanted = new Map(Object.entries({
  program: 'program', weekending: 'week', week: 'week', metric: 'metric',
  type: 'type', metrictype: 'type', actual: 'actual', goal: 'goal', unit: 'unit', direction: 'direction',
}));

export const clean = value => String(value ?? '').trim();
export const key = value => clean(value).toLowerCase();

export function isoDate(value) {
  const date = clean(value);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return '';
  const parsed = new Date(date + 'T00:00:00Z');
  return Number.isFinite(+parsed) && parsed.toISOString().slice(0, 10) === date ? date : '';
}

function table(name, sheet, records, metadata = {}) {
  const label = sheet ? name + ', ' + sheet : name;
  const issues = [];
  const rows = [];
  const [header, ...body] = records.filter(record => record.cells.some(cell => clean(cell)));
  if (!header) return {label, rows, issues: ['Add data to ' + label + '.'], records};
  const fields = header.cells.map(cell => wanted.get(key(cell).replace(/[^a-z]/g, '')));
  const required = ['program', 'week', 'metric', 'type', 'actual'];
  const datedColumns = header.cells.map(isoDate);
  if (datedColumns.some(Boolean) && ['type', 'metric', 'unit'].every(field => fields.includes(field))) {
    for (const {cells, line} of body) {
      const row = {source: label + ', row ' + line, program: metadata.program,
        rateBasis: metadata.rateBasis, decimalRates: metadata.decimalRates};
      fields.forEach((field, index) => { if (field) row[field] = clean(cells[index]); });
      datedColumns.forEach((week, index) => {
        if (week) rows.push({...row, week, actual: clean(cells[index])});
      });
    }
    if (!metadata.program) issues.push('Add a Program entry on a Read Me sheet to scope ' + label + '.');
    return {label, rows, issues, records: [header, ...body]};
  }
  const missing = required.filter(field => !fields.includes(field));
  const knownFields = fields.filter(Boolean);
  if (missing.length || new Set(knownFields).size !== knownFields.length) {
    issues.push(label + ', row ' + header.line + ' needs unique metric headers. Check the source format guide.');
  } else {
    for (const {cells, line} of body) {
      const row = {source: label + ', row ' + line};
      fields.forEach((field, index) => { if (field) row[field] = clean(cells[index]); });
      rows.push(row);
    }
    if (!rows.length) issues.push('Add metric rows to ' + label + '.');
  }
  return {label, rows, issues, records: [header, ...body]};
}

export function csvSource(name, text) {
  const records = [];
  const errors = [];
  let previous = 0;
  let line = 1;
  Papa.parse(text.replace(/^\uFEFF/, ''), {
    delimiter: ',',
    step(result) {
      records.push({cells: result.data, line});
      if (result.errors.length) errors.push(name + ', row ' + line + ' contains malformed CSV.');
      line += (text.slice(previous, result.meta.cursor).match(/\r\n|\r|\n/g) ?? []).length;
      previous = result.meta.cursor;
    },
  });
  const parsed = table(name, '', records);
  if (errors.length) parsed.rows = [];
  parsed.issues.push(...errors);
  return {name, tables: [parsed]};
}

function excelSource(name, data) {
  const book = read(data, {cellNF: true});
  const readMeName = book.SheetNames.find(sheet => /^read\s*me$/i.test(sheet));
  const readMe = readMeName && book.Sheets[readMeName];
  const definitions = readMe ? utils.sheet_to_json(readMe, {header: 1}) : [];
  const rates = clean(definitions.find(row => key(row[0]) === 'rates')?.[1]);
  const metadata = {
    program: clean(definitions.find(row => key(row[0]) === 'program')?.[1]),
    rateBasis: /basis points/i.test(rates),
    decimalRates: /as decimals/i.test(rates),
  };
  const tables = book.SheetNames.map(sheet => {
    const grid = book.Sheets[sheet];
    if (!grid['!ref']) return table(name, sheet, []);
    const range = utils.decode_range(grid['!ref']);
    if ((range.e.r - range.s.r + 1) * (range.e.c - range.s.c + 1) > 500000) {
      throw new Error('Use a smaller worksheet than ' + sheet + '.');
    }
    const records = [];
    for (let r = range.s.r; r <= range.e.r; r++) {
      const cells = [];
      for (let c = range.s.c; c <= range.e.c; c++) {
        const cell = grid[utils.encode_cell({r, c})];
        let value = cell?.v ?? '';
        if (cell?.t === 'e' || cell?.f && (value === '' || value === undefined)) {
          value = '#INVALID';
        } else if (cell?.t === 'n' && cell.z && SSF.is_date(cell.z)) {
          const date = SSF.parse_date_code(value, {date1904: book.Workbook?.WBProps?.date1904});
          value = date ? [date.y, date.m, date.d].map(part => String(part).padStart(2, '0')).join('-') : '#INVALID';
        } else if (cell?.t === 'n' && cell.w?.endsWith('%')) {
          value = String(Number((value * 100).toPrecision(15))) + '%';
        }
        cells.push(value);
      }
      records.push({cells, line: r + 1});
    }
    if (sheet === readMeName) return {label: name + ', ' + sheet, rows: [], issues: [], records};
    return table(name, sheet, records, metadata);
  });
  return {name, tables};
}

function wordSource(name, data) {
  const entries = unzipSync(new Uint8Array(data), {
    filter: entry => entry.name === 'word/document.xml' && entry.originalSize <= 12_000_000,
  });
  if (!entries['word/document.xml']) throw new Error('Use a standard Word document under the text size limit.');
  const xml = new DOMParser().parseFromString(strFromU8(entries['word/document.xml']), 'application/xml');
  const body = get(xml, 'body')[0];
  if (!body) throw new Error('Word document text could not be read.');
  let heading = '';
  const notes = get(body, 'p').flatMap((paragraph, index) => {
    const walker = xml.createTreeWalker(paragraph, NodeFilter.SHOW_ELEMENT);
    let value = '';
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node.namespaceURI !== WORD_NS) continue;
      if (node.localName === 't') value += node.textContent;
      if (node.localName === 'br') value += '\n';
      if (node.localName === 'tab') value += '\t';
    }
    const style = get(paragraph, 'pStyle')[0]?.getAttributeNS(WORD_NS, 'val');
    if (style && /heading|title/i.test(style)) {
      heading = clean(value);
      return [];
    }
    return value.split('\n').filter(clean).map(text => ({
      text: clean(text),
      source: name + (heading ? ', ' + heading : '') + ', paragraph ' + (index + 1),
      heading, paragraph: index + 1,
    }));
  });
  if (!notes.length) throw new Error('Add readable text to this Word document.');
  return {name, notes};
}

export async function readSource(file) {
  if (file.size > 15_000_000) throw new Error('Choose a file smaller than 15 MB.');
  const extension = file.name.split('.').pop().toLowerCase();
  if (extension === 'csv') return csvSource(file.name, await file.text());
  if (extension === 'docx') return wordSource(file.name, await file.arrayBuffer());
  if (extension === 'xlsx' || extension === 'xls') return excelSource(file.name, await file.arrayBuffer());
  throw new Error('Choose an Excel (.xlsx or .xls), CSV or Word (.docx) file.');
}
