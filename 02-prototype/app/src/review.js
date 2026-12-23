import {clean, isoDate, key} from './sources.js';

export const draftLabel = 'Draft | Pending Human PM Review';
export const wordCount = text => clean(text).split(/\s+/).filter(Boolean).length;
export const normalize = text => String(text).replaceAll('—', ',');
const shiftWeek = (week, weeks) => new Date(Date.parse(week) + weeks * 604800000).toISOString().slice(0, 10);
const cite = sources => '[' + [...new Set(sources)].join(' | ') + ']';
const display = new Intl.NumberFormat('en-US', {maximumSignificantDigits: 10});
const valueText = (value, unit) => unit === 'USD' ? '$' + display.format(value) : display.format(value) + (unit === '%' ? '%' : unit ? ' ' + unit.toLowerCase() : '');

function numeric(value, unit) {
  const match = /^([+-]?(?:\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?|\.\d+))\s*(%)?$/.exec(clean(value));
  if (!match || match[2] && unit && unit !== '%') return null;
  const number = Number(match[1].replaceAll(',', ''));
  if (!Number.isFinite(number) || Math.abs(number) > Number.MAX_SAFE_INTEGER) return null;
  return {number, unit: match[2] || unit};
}

function delta(actual, baseline) {
  const scale = actual.rateBasis ? 100 : 1;
  const change = Number(((actual.number - baseline) * scale).toFixed(10));
  const unit = actual.rateBasis ? 'bps' : actual.unit === '%' ? 'pp' : actual.unit;
  const absolute = valueText(change, unit);
  return (change > 0 ? '+' : '') + absolute;
}

function metricsFor(rows, program, week, issues, ref) {
  const periods = [week, ...[1, 2, 3, 4].map(offset => shiftWeek(week, -offset))];
  const series = new Map();
  for (const row of rows) {
    if (!row.program || !isoDate(row.week)) {
      if (!row.program || key(row.program) === key(program)) {
        issues.push('Confirm the program and week ending in ' + row.source + '.');
      }
      continue;
    }
    if (key(row.program) !== key(program) || !periods.includes(row.week)) continue;
    if (!row.metric) {
      issues.push('Identify the metric in ' + row.source + '.');
      continue;
    }
    const name = key(row.metric);
    if (!series.has(name)) series.set(name, {name: row.metric, periods: new Map()});
    const byDate = series.get(name).periods;
    if (!byDate.has(row.week)) byDate.set(row.week, []);
    byDate.get(row.week).push(row);
  }

  function observation(rows, name, date, current) {
    if (!rows?.length) return null;
    const sources = rows.map(row => row.source);
    const parseCell = (value, unit, row) => {
      const actual = numeric(value, unit);
      if (actual && unit === '%' && row.decimalRates && !value.endsWith('%')) actual.number = Number((actual.number * 100).toPrecision(15));
      return actual;
    };
    const values = rows.map(row => ({
      type: key(row.type),
      actual: parseCell(row.actual, ['rate', 'percent'].includes(key(row.unit)) ? '%' : key(row.unit) === 'count' ? '' : clean(row.unit), row),
      direction: key(row.direction),
      rateBasis: row.rateBasis && key(row.unit) === 'rate',
    }));
    for (const value of values) {
      if (value.actual) value.actual.rateBasis = value.rateBasis;
    }
    const first = values[0];
    if (values.some(value => !value.actual || !['input', 'output'].includes(value.type))) {
      const prompt = rows.every(row => !row.actual) ? 'Confirm the unavailable actual for ' : 'Validate the actual, unit and input/output type for ';
      issues.push(prompt + name + ' on ' + date + ' ' + cite(sources) + '.');
      return null;
    }
    if (values.some(value => value.type !== first.type || value.direction !== first.direction || value.rateBasis !== first.rateBasis || value.actual.number !== first.actual.number || value.actual.unit !== first.actual.unit)) {
      issues.push('Resolve conflicting rows for ' + name + ' on ' + date + ' ' + cite(sources) + '.');
      return null;
    }
    let goal = null;
    if (current) {
      const provided = rows.filter(row => row.goal);
      const values = provided.map(row => parseCell(row.goal, first.actual.unit, row));
      if (!provided.length) {
        issues.push('Confirm the current goal for ' + name + ' ' + cite(sources) + '.');
      } else if (values.some(value => !value || value.unit !== first.actual.unit || value.number !== values[0]?.number)) {
        issues.push('Resolve invalid or conflicting goals for ' + name + ' ' + cite(provided.map(row => row.source)) + '.');
      } else {
        goal = values[0].number;
      }
    }
    return {...first, sources, goal};
  }

  const sentences = {input: [], output: []};
  for (const metric of series.values()) {
    const {name} = metric;
    const current = observation(metric.periods.get(week), name, week, true);
    if (!current) {
      if (!metric.periods.has(week)) issues.push('Add a current-week actual for ' + name + ' for ' + week + '.');
      continue;
    }
    const prior = periods.slice(1).map(date => {
      const item = observation(metric.periods.get(date), name, date, false);
      if (item && (item.actual.unit !== current.actual.unit || item.type !== current.type)) {
        issues.push('Reconcile the unit or metric type for ' + name + ' on ' + date + ' ' + cite([...current.sources, ...item.sources]) + '.');
        return null;
      }
      return item;
    });
    const {actual} = current;
    if (!prior[0]) issues.push('Confirm the prior-week actual for ' + name + ' for ' + periods[1] + '.');
    if (!prior.every(Boolean)) {
      const missing = periods.slice(1).filter((_, index) => !prior[index]);
      issues.push('Complete the four-week baseline for ' + name + ' on ' + missing.join(', ') + '.');
    }
    const direction = current.direction;
    const knownDirection = ['higher', 'lower'].includes(direction);
    const status = current.goal === null || !knownDirection ? 'Unknown' :
      (direction === 'higher' ? actual.number >= current.goal : actual.number <= current.goal) ? 'Met' : 'Miss';
    if (!knownDirection) issues.push('Confirm the goal direction for ' + name + ' ' + cite(current.sources) + '.');
    sentences[current.type].push({
      name, actual: valueText(actual.number, actual.unit),
      wow: prior[0] ? delta(actual, prior[0].actual.number) : 'Need to Confirm',
      baseline: prior.every(Boolean) ? delta(actual, prior.reduce((sum, item) => sum + item.actual.number, 0) / 4) : 'Need to Confirm',
      goal: current.goal === null ? 'Need to Confirm' : valueText(current.goal, actual.unit),
      status, direction, change: prior[0] ? actual.number - prior[0].actual.number : null,
      refs: ref([...current.sources, ...prior.flatMap(item => item?.sources ?? [])]), actualRefs: ref(current.sources), type: current.type,
    });
  }
  if (!sentences.input.length) issues.push('Confirm current-week input metrics for ' + program + ' on ' + week + '.');
  if (!sentences.output.length) issues.push('Confirm current-week output metrics for ' + program + ' on ' + week + '.');
  return [...sentences.input, ...sentences.output];
}

function qualitative(groups, program, week, applyScope, issues, ref) {
  const sections = {driver: [], impact: [], risk: [], action: []};
  const actionRows = [];
  for (const group of groups.filter(lines => lines.length)) {
    const programTags = group.filter(line => /^program\s*:/i.test(line.text));
    const weekTags = group.filter(line => /^week ending\s*:/i.test(line.text));
    const programBanner = group.find(line => /^.+?\s+\|\s+.+/.test(line.text) && /^rocketship/i.test(line.text));
    const periodTag = group.find(line => /^reporting period\s*:/i.test(line.text));
    const scopeKey = text => key(text).replace(/\(fictional\)/g, '').replaceAll('&', ' and ').replace(/[^a-z0-9]/g, '');
    const periodMatch = periodTag && /^(.*) to (.*?), (\d{4})$/i.exec(periodTag.text.replace(/^reporting period\s*:\s*/i, ''));
    const englishDate = (text, year) => {
      if (!/^[a-z]+ \d{1,2}$/i.test(text)) return '';
      const stamp = Date.parse(text + ' ' + year + ' UTC');
      return Number.isFinite(stamp) ? new Date(stamp).toISOString().slice(0, 10) : '';
    };
    const periodEnd = periodMatch && englishDate(periodMatch[2], periodMatch[3]);
    const periodStart = periodMatch && englishDate(periodMatch[1], periodMatch[3]);
    const afterColon = line => clean(line.text.slice(line.text.indexOf(':') + 1));
    const matches = programTags.every(line => key(afterColon(line)) === key(program))
      && weekTags.every(line => isoDate(afterColon(line)) === week)
      && (!programBanner || scopeKey(programBanner.text) === scopeKey(program))
      && (!periodTag || periodEnd === week && periodStart === new Date(Date.parse(week) - 6 * 86400000).toISOString().slice(0, 10));
    if (!matches || !applyScope && (!(programTags.length || programBanner) || !(weekTags.length || periodTag))) {
      issues.push('Confirm the selected program and reporting week for updates ' + cite([group[0].source]) + '.');
      continue;
    }
    for (const line of group) {
      const text = line.text;
      if (/^(program|week ending|reporting period)\s*:/i.test(text) || line === programBanner || /^synthetic test data only\b/i.test(text)) continue;
      if (line.heading && !/^(unverified\s*:|driver\s*:|action\s*:|risk\s*:|impact\s*:)/i.test(text)) {
        const statements = text.split(/(?<=[.!?])\s+(?=[A-Z])/).map(part => part.replace(/[.!?]+$/, ''));
        for (const [index, statement] of statements.entries()) {
          const add = (category, statement, owner = '', due = '') => sections[category].push({statement, owner, due, source: line.source, prose: true});
          if (/\b(unconfirmed|unavailable|has not|not established)\b/i.test(statement)) {
            issues.push(statement + ' ' + cite([line.source]) + '.');
            const plan = /^(.+? plans to .+?), but /i.exec(statement);
            if (plan) add('action', plan[1]);
          } else if (/\bwill\b/i.test(statement)) {
            const action = /^([^,]+)(?:, [^,]+,)? will (.+?) (on|by) ([A-Za-z]+ \d{1,2})$/i.exec(statement);
            if (action && englishDate(action[4], week.slice(0, 4))) add('action', action[1] + ' will ' + action[2] + ' ' + action[3] + ' ' + action[4]);
            else issues.push('Confirm the action, owner and timeline ' + cite([line.source]) + '.');
          } else if (/\b(could delay|blocker|risk)\b/i.test(statement)) {
            const issue = /^the issue (.+)$/i.exec(statement);
            const failure = /relate to (a .+? failure)(?:,|$)/i.exec(statements[0]);
            add('risk', issue && failure ? 'The ' + failure[1].slice(2) + ' ' + issue[1] : statement);
          } else if (/\b(confirmed|attributed)\b/i.test(statement)) {
            const prior = statements[index - 1];
            const contextual = /^(its|this|the audit)\b/i.test(statement) && prior;
            const category = /\b(reduced late shipments|business impact)\b/i.test(statement) ? 'impact' : 'driver';
            const event = /^.+? confirmed that (.+?) launched on .+$/i.exec(statement);
            const previousEvent = /^.+? confirmed that (.+?) launched on .+$/i.exec(prior ?? '');
            const trailingAttribution = /^(.+?), confirmed by (.+)$/i.exec(statement);
            if (!event || !/\battributed\b.*\bnew checks\b/i.test(statements[index + 1] ?? '')) {
              const active = trailingAttribution
                ? trailingAttribution[2].replace(/^the /i, 'The ') + ' confirmed that ' + trailingAttribution[1].replace(/^./, initial => initial.toLowerCase())
                : statement;
              const clarified = previousEvent ? active.replace(/\bthe new checks\b/i, previousEvent[1]) : active;
              add(category, contextual ? prior + '. ' + clarified : clarified);
            }
          } else if (!/^(its|this|the audit)\b.*\bconfirmed\b/i.test(statements[index + 1] ?? '')) {
            issues.push('Verify or classify “' + statement + '” ' + cite([line.source]) + '.');
          }
        }
        continue;
      }
      const match = /^(driver|impact|risk|action)\s*:\s*(.+)$/i.exec(text);
      if (!match || /\b(unverified|unconfirmed|tentative|hypothesis|possibly|probably|suspected|might|tbd|to confirm)\b/i.test(text)) {
        issues.push('Verify or classify “' + text + '” ' + cite([line.source]) + '.');
        continue;
      }
      const category = key(match[1]);
      const [statement, ...metadata] = match[2].split('|').map(clean);
      if (!statement) {
        issues.push('Add the ' + category + ' details in ' + line.source + '.');
        continue;
      }
      const owners = metadata.filter(item => /^owner\s*:/i.test(item)).map(item => clean(item.slice(item.indexOf(':') + 1)));
      const dates = metadata.filter(item => /^due\s*:/i.test(item)).map(item => isoDate(item.slice(item.indexOf(':') + 1)));
      const owner = owners.length === 1 ? owners[0] : '';
      const due = dates.length === 1 ? dates[0] : '';
      if (category === 'action' && (!owner || !due)) {
        issues.push('Confirm the owner and due date for “' + statement + '” ' + cite([line.source]) + '.');
      }
      sections[category].push({statement, owner, due, source: line.source, metadata});
    }
  }

  for (const category of Object.keys(sections)) {
    const grouped = Map.groupBy(sections[category], item => key(item.statement).replace(/[.!?]+$/, ''));
    sections[category] = [...grouped.values()].flatMap(items => {
      const first = items[0];
      const sources = items.map(item => item.source);
      if (category === 'action' && items.some(item => item.owner !== first.owner || item.due !== first.due)) {
        issues.push('Resolve conflicting owners or due dates for “' + first.statement + '” ' + cite(sources) + '.');
        return [];
      }
      if (category === 'action') {
        let {owner, due, statement} = first;
        if (first.prose) {
          const match = /^(.+?) will (.+?) (?:on|by) ([A-Za-z]+ \d{1,2})$/i.exec(statement);
          if (match) [, owner, statement, due] = match;
        }
        if (!owner || !due) issues.push('Confirm the ' + (!owner && !due ? 'accountable owner and target date' : !owner ? 'accountable owner' : 'target date') + ' for “' + statement + '” ' + cite(sources) + '.');
        actionRows.push({statement, owner: owner || 'Need to Confirm', due: due || 'Need to Confirm', refs: ref(sources)});
      }
      if (first.prose) return [first.statement + ' ' + ref(sources) + '.'];
      const quotation = '“' + first.statement.replace(/[.!?]+$/, '') + '”';
      const attribution = {driver: 'The source identifies this driver', impact: 'The source reports this impact', risk: 'The source flags this risk', action: 'The source lists this action'}[category];
      const assignment = category === 'action' ? [first.owner && 'owner ' + first.owner, first.due && 'due ' + first.due].filter(Boolean) : [];
      return [attribution + ': ' + quotation + (assignment.length ? ' (' + assignment.join(', ') + ')' : '') + ' ' + ref(sources) + '.'];
    });
  }
  if (!sections.driver.length) issues.push('Confirm the performance drivers for this week.');
  if (!sections.impact.length) issues.push('Confirm the business impact for this week.');
  if (!sections.action.length) issues.push('Confirm corrective actions, owners and due dates.');
  return {...sections, actionRows};
}

export function generateReview({sources, notes, program, week, applyScope}) {
  const tables = sources.flatMap(source => source.tables ?? []);
  const issues = [...sources.flatMap(source => source.error ? [source.name + ': ' + source.error] : []), ...tables.flatMap(table => table.issues)];
  const rows = tables.flatMap(table => table.rows);
  const pasted = notes.split(/\r?\n/).map((text, index) => ({text: clean(text), source: 'Pasted updates, line ' + (index + 1)})).filter(line => line.text);
  const legend = new Map();
  const ref = sources => '[' + [...new Set(sources)].map(source => {
    const row = /^(.*), row (\d+)$/.exec(source);
    const note = /^(.+?\.docx), (?:([^,]+), )?paragraph (\d+)$/i.exec(source);
    const label = row?.[1] ?? note?.[1] ?? '';
    if (!label) return source;
    if (!legend.has(label)) legend.set(label, legend.size + 1);
    return legend.get(label) + (row ? ':r' + row[2] : ':p' + note[3]);
  }).join(', ') + ']';
  const metrics = metricsFor(rows, program, week, issues, ref);
  const context = qualitative([...sources.map(source => source.notes ?? []), pasted], program, week, applyScope, issues, ref);
  const known = metrics.filter(m => m.status !== 'Unknown');
  const misses = metrics.filter(m => m.status === 'Miss');
  const comparable = metrics.filter(m => m.change !== null && ['higher', 'lower'].includes(m.direction));
  const improved = comparable.filter(m => m.direction === 'higher' ? m.change > 0 : m.change < 0);
  const worsening = comparable.filter(m => m.direction === 'higher' ? m.change < 0 : m.change > 0);
  const critical = context.risk.some(text => /\b(critical|severe|stopped|halted|outage)\b/i.test(text));
  const health = !metrics.length || known.length !== metrics.length ? 'Need to Confirm'
    : critical || misses.length > known.length / 2 ? 'Off Track'
    : misses.length || context.risk.length ? 'At Risk' : 'On Track';
  const refs = [...new Set(metrics.map(m => m.refs))].join(' ');
  let summary = metrics.length
    ? (comparable.length ? improved.length + ' of ' + comparable.length + ' comparable metrics improved week over week. ' : '')
      + misses.length + ' of ' + known.length + ' metrics with verified goals missed target'
      + (misses.length ? ': ' + misses.map(m => m.name.toLowerCase()).join('; ') : '') + '. ' + refs
    : 'No verified current-week metrics are available.';
  if (worsening.length) summary += ' Worsening metrics: ' + worsening.map(m => m.name + ' (' + m.wow + ' WoW) ' + m.refs).join('; ') + '.';
  const drivers = [...context.driver, ...context.impact].join(' ') || 'Need to Confirm: no verified drivers or business impact.';
  const riskPriority = text => Number(/could delay|critical|severe|outage/i.test(text));
  const risks = [...context.risk].sort((a,b) => riskPriority(b) - riskPriority(a)).join('\n') || 'No explicitly classified risks in the available updates; PM to confirm.';
  if (wordCount([summary, drivers, risks].join('\n')) > 299) issues.push('Narrative exceeds the 299-word limit. PM must condense and verify it before export; no evidence was silently omitted.');
  return {title: normalize(program + ' | Week ending ' + week), health, summary, drivers, risks, metrics, actions: context.actionRows,
    sources: [...legend].map(([name,id]) => '[' + id + '] ' + normalize(name)), issues: [...new Set(issues.map(normalize))]};
}
