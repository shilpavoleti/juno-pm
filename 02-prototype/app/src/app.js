import './style.css';
import sampleMetrics from './sample/Weekly_Program_Metrics.xlsx?url';
import sampleUpdates from './sample/Weekly_Program_Updates.docx?url';
import {clean, isoDate, key, readSource} from './sources.js';
import {draftLabel, generateReview, normalize, wordCount} from './review.js';

const byId = id => document.getElementById(id);
const program = byId('program');
const week = byId('week');
const notes = byId('notes');
const scope = byId('scope');
const files = byId('files');
const editor = byId('editor');
const status = byId('status');
const exportStatus = byId('export-status');
const generate = byId('generate');
const copy = byId('copy');
const download = byId('download');
const confirmations = byId('confirmations');
const sources = [];
let pending = 0;
let generated = '';
let stale = false;

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function draftText() {
  const body = clean(normalize(editor.innerText));
  return body ? draftLabel + '\n\n' + body : '';
}

function updateExport() {
  const count = wordCount(draftText());
  byId('words').textContent = count + ' / 299 words';
  byId('words').classList.toggle('over', count > 299);
  copy.disabled = download.disabled = !count || count > 299 || stale;
}

function markChanged() {
  if (!generated) return;
  stale = true;
  status.textContent = 'Sources or scope changed. Generate again to refresh the draft.';
  updateExport();
}

function sourcePeriods() {
  const periods = new Map();
  for (const source of sources) {
    for (const table of source.tables ?? []) {
      for (const row of table.rows) {
        if (!row.program || !isoDate(row.week)) continue;
        const name = key(row.program);
        if (!periods.has(name)) periods.set(name, {name: row.program, weeks: new Set()});
        periods.get(name).weeks.add(row.week);
      }
    }
  }
  return periods;
}

function updateSourceScope(fillEmpty = false) {
  const periods = sourcePeriods();
  const selected = periods.get(key(program.value));
  const proposed = selected ?? (periods.size === 1 ? periods.values().next().value : null);
  const latest = proposed && [...proposed.weeks].sort().at(-1);
  if (fillEmpty && proposed) {
    if (!clean(program.value)) program.value = proposed.name;
    if (!week.value && key(program.value) === key(proposed.name)) week.value = latest;
  }
  const message = byId('source-scope-message');
  const panel = byId('source-scope');
  const useSource = byId('use-source-scope');
  if (!periods.size || periods.get(key(program.value))?.weeks.has(week.value)) {
    panel.hidden = true;
    return false;
  }
  panel.hidden = false;
  useSource.hidden = !proposed;
  message.textContent = proposed
    ? 'The uploaded metrics contain ' + proposed.name + '. Latest week ending ' + latest + '.'
    : 'Select a program from the uploaded data: ' + [...periods.values()].map(item => item.name).join(', ') + '.';
  useSource.onclick = proposed ? () => {
    program.value = proposed.name;
    if (!proposed.weeks.has(week.value)) week.value = latest;
    markChanged();
    if (!generated) status.textContent = 'Source program and week selected.';
    updateSourceScope();
  } : null;
  return true;
}

function renderSources() {
  const list = byId('files-list');
  const available = new Set();
  list.replaceChildren();
  for (const [index, source] of sources.entries()) {
    const file = element('div', undefined, 'file');
    const view = element('details');
    const summary = element('summary', source.name);
    view.append(summary);
    if (source.error) {
      view.append(element('p', 'Need to Confirm · ' + source.error, 'file-error'));
      view.open = true;
    }
    for (const sheet of source.tables ?? []) {
      sheet.rows.forEach(row => { if (row.program) available.add(row.program); });
      const box = element('div', undefined, 'preview');
      const records = sheet.records.slice(0, 51);
      box.append(element('p', sheet.label + ' · ' + Math.max(0, records.length - 1) + ' of ' + Math.max(0, sheet.records.length - 1) + ' rows'));
      for (const issue of sheet.issues) box.append(element('p', 'Need to Confirm · ' + issue, 'file-error'));
      const scroll = element('div', undefined, 'table-scroll');
      const table = element('table');
      records.forEach(({cells, line}, rowIndex) => {
        const row = element('tr');
        const tag = rowIndex === 0 ? 'th' : 'td';
        row.append(element(tag, rowIndex === 0 ? 'Row' : String(line)));
        for (const value of cells) row.append(element(tag, clean(value)));
        table.append(row);
      });
      scroll.append(table);
      box.append(scroll);
      view.append(box);
    }
    if (source.notes) {
      const box = element('div', undefined, 'preview');
      for (const note of source.notes.slice(0, 50)) {
        box.append(element('small', note.source), element('p', note.text));
      }
      if (source.notes.length > 50) box.append(element('p', 'Showing the first 50 text entries.'));
      view.append(box);
    }
    const remove = element('button', '×', 'remove');
    remove.type = 'button';
    remove.setAttribute('aria-label', 'Remove ' + source.name);
    remove.addEventListener('click', () => {
      sources.splice(index, 1);
      renderSources();
      markChanged();
      updateSourceScope();
    });
    file.append(view, remove);
    list.append(file);
  }
  byId('programs').replaceChildren(...[...available].sort().map(value => {
    const option = element('option');
    option.value = value;
    return option;
  }));
}

function renderConfirmations(issues) {
  byId('confirm-count').textContent = issues.length;
  if (!issues.length) {
    confirmations.replaceChildren(element('p', 'Source checks found no outstanding items. The draft still needs PM review.', 'empty'));
    return;
  }
  const list = element('ul', undefined, 'issue-list');
  for (const issue of issues) {
    const item = element('li');
    item.append(element('mark', 'Need to Confirm'), element('p', issue));
    list.append(item);
  }
  confirmations.replaceChildren(list);
}

async function addFiles(selection) {
  if (!selection.length) return;
  pending++;
  generate.disabled = true;
  status.textContent = 'Reading source files…';
  const results = await Promise.all([...selection].map(async file => {
    try {
      return await readSource(file);
    } catch (error) {
      return {name: file.name, error: error.message || 'This file could not be read.'};
    }
  }));
  sources.push(...results);
  pending--;
  generate.disabled = pending > 0;
  renderSources();
  if (pending) return;
  updateSourceScope(true);
  status.textContent = sources.some(source => source.error) ? 'Check the file list for upload issues.' : 'Sources ready to preview.';
  markChanged();
}

files.addEventListener('change', () => {
  addFiles(files.files);
  files.value = '';
});
const drop = byId('drop');
drop.addEventListener('dragover', event => {
  event.preventDefault();
  drop.classList.add('dragging');
});
drop.addEventListener('dragleave', () => drop.classList.remove('dragging'));
drop.addEventListener('drop', event => {
  event.preventDefault();
  drop.classList.remove('dragging');
  addFiles(event.dataTransfer.files);
});
for (const input of [program, week, notes, scope]) {
  input.addEventListener('input', () => {
    markChanged();
    if (input === program || input === week) updateSourceScope();
  });
}
editor.addEventListener('input', () => {
  exportStatus.textContent = '';
  updateExport();
});

generate.addEventListener('click', () => {
  if (!clean(program.value) || wordCount(program.value) > 20 || !isoDate(week.value)) {
    status.textContent = 'Enter a program name of up to 20 words and a valid week-ending date.';
    (!clean(program.value) || wordCount(program.value) > 20 ? program : week).focus();
    return;
  }
  const mismatch = updateSourceScope();
  const edited = generated && clean(normalize(editor.innerText)) !== generated;
  if (edited && !window.confirm('Replace your edits with a new draft?')) return;
  const result = generateReview({
    sources, notes: notes.value, program: clean(program.value), week: week.value, applyScope: scope.checked,
  });
  generated = result.text;
  editor.textContent = generated;
  if (result.issues.length) {
    const marker = 'Need to Confirm';
    const index = generated.indexOf(marker);
    if (index >= 0) editor.replaceChildren(generated.slice(0, index), element('mark', marker), generated.slice(index + marker.length));
  }
  stale = false;
  if (mismatch) result.issues.unshift(
    'The uploaded metrics have no rows for ' + clean(program.value) + ' on ' + week.value
    + '. ' + byId('source-scope-message').textContent
  );
  renderConfirmations(result.issues);
  exportStatus.textContent = '';
  status.textContent = mismatch ? 'Check the program and week against your uploaded metrics.' : 'Draft ready for review.';
  updateExport();
  editor.focus({preventScroll: true});
});

copy.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(draftText());
    exportStatus.textContent = 'Draft copied.';
  } catch {
    exportStatus.textContent = 'Clipboard unavailable. Use Download .txt.';
  }
});

download.addEventListener('click', () => {
  const url = URL.createObjectURL(new Blob([draftText()], {type: 'text/plain;charset=utf-8'}));
  const link = element('a');
  link.href = url;
  link.download = 'juno-weekly-review-' + week.value + '.txt';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  exportStatus.textContent = 'Draft downloaded.';
});

byId('sample').addEventListener('click', async () => {
  if (pending) {
    status.textContent = 'Wait for the current files to finish loading.';
    return;
  }
  if ((sources.length || clean(notes.value) || generated) && !window.confirm('Replace your current sources and updates with the fictional sample?')) return;
  const button = byId('sample');
  button.disabled = generate.disabled = true;
  pending++;
  try {
    const loaded = await Promise.all([
      [sampleMetrics, 'Weekly_Program_Metrics.xlsx'],
      [sampleUpdates, 'Weekly_Program_Updates.docx'],
    ].map(async ([url, name]) => {
      const response = await fetch(url);
      if (!response.ok) throw new Error('Sample file unavailable.');
      return readSource(new File([await response.blob()], name));
    }));
    const rows = loaded[0].tables.flatMap(table => table.rows);
    sources.splice(0, sources.length, ...loaded);
    program.value = rows[0]?.program ?? '';
    week.value = rows.map(row => row.week).sort().at(-1) ?? '';
    scope.checked = false;
    notes.value = '';
    renderSources();
    updateSourceScope();
    markChanged();
    status.textContent = 'Fictional sample loaded. Generate a draft to see the review.';
  } catch {
    status.textContent = 'The fictional sample could not load. Upload files to continue.';
  } finally {
    pending--;
    button.disabled = false;
    generate.disabled = pending > 0;
  }
});
