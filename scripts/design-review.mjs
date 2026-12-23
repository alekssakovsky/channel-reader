/** Compare the independent, complete source tree with explicit browser observations. */
import { createHash } from 'node:crypto';

/** @typedef {{id: string, type: string, name: string, children: string[]}} SourceNode */
/** @typedef {{id: string, frame: string, route: string, state: string, width: number, nodes: SourceNode[], count: number, reference?: string, requirement?: string, decision?: string, reason?: string}} SourceScreen */
/** @typedef {{status: string, evidence: string, requirement?: string, decision?: string, issue?: string, reason?: string, platform?: string}} Observation */
/** @typedef {{id: string, referenceIds: string[], screenshot: string, entries: (Observation & {ids: string[]})[], extras: (Observation & {element: string})[], files?: string[]}} ReviewedScreen */
/** @typedef {{sourceHash: string, revision?: string, cases: ReviewedScreen[]}} Review */
/** @typedef {{requirements: Set<string>, checkScreenshot: (file: string, frame: SourceScreen) => string | false}} ReviewOptions */
/** @typedef {{total: number, counts: Record<string, number>, requirementsOnly: {id: string, total: number, counts: Record<string, number>, reason?: string}[], extras: {id: string, element: string, status: string}[], problems: string[]}} ReviewResult */

/** @type {(value: unknown) => value is string} */
const present = value => typeof value === 'string' && value.trim() !== '';
/** @type {(value: unknown) => value is string} */
const text = value => present(value) &&
  !/^(?:[-—…?]+|n\/?a|todo|tbd|pending|ok|pass(?:ed)?|not run)$/i.test(value.trim());
/** @type {(value: unknown) => value is unknown[]} */
const list = value => Array.isArray(value) && value.length > 0;
const statuses = ['match', 'different', 'missing', 'exception'];
/** @type {(value: string | Buffer) => string} */
export const digest = value => createHash('sha256').update(value).digest('hex');

/** @param {unknown} condition @param {string} message @returns {asserts condition} */
function requireValue(condition, message) {
  if (!condition) throw new Error(message);
}

/** @template {{id: string}} T @param {T[]} items @param {string} label @returns {Map<string, T>} */
function unique(items, label) {
  requireValue(list(items), `${label} — пустой список`);
  const map = new Map();
  for (const item of items) {
    requireValue(present(item?.id) && !map.has(item.id), `${label} — пустой или повторный ID ${item?.id}`);
    map.set(item.id, item);
  }
  return map;
}

/** @param {SourceScreen} screen @returns {Map<string, SourceNode>} */
function inventory(screen) {
  const { id, frame, route, state, width, nodes, count } = screen;
  requireValue(['pencil', 'dom', 'requirements'].includes(screen.reference ?? 'pencil'),
    `${id} — неизвестный источник сравнения`);
  requireValue(present(frame) && present(route) && present(state) && Number.isInteger(width) && width > 0,
    `${id} — нужны кадр, маршрут, состояние и ширина`);
  const index = unique(nodes, id);
  requireValue(count === index.size, `${id} — размер дерева отличается от исходного обхода`);
  requireValue(!(index.size === 1 && (index.get(frame)?.type === 'frame' || screen.reference === 'requirements')),
    `${id} — пустой корень кадра не подтверждает полный обход`);
  const seen = new Set();
  const pending = [frame];
  while (pending.length) {
    const key = pending.pop();
    const node = index.get(key);
    requireValue(node && !seen.has(key), `${id} — пропущен или повторно вложен узел ${key}`);
    requireValue(present(node.type) && present(node.name) && Array.isArray(node.children),
      `${id}/${key} — неполный узел, нужен развёрнутый список children`);
    seen.add(key);
    pending.push(...node.children);
  }
  requireValue(index.size === seen.size, `${id} — есть узлы вне дерева кадра`);
  return index;
}

// OS chrome is accounted for too. It must not be copied into an application header.
/** @param {Map<string, SourceNode>} nodes @returns {Set<string>} */
function systemBar(nodes) {
  const ids = new Set();
  for (const node of nodes.values()) {
    if (node.type !== 'frame' || !/^status bar$/i.test(node.name)) continue;
    const pending = [node.id];
    while (pending.length) {
      const current = nodes.get(pending.pop());
      ids.add(current.id);
      pending.push(...current.children);
    }
  }
  return ids;
}

/** @param {SourceScreen[]} source @returns {Map<string, SourceScreen>} */
export function readInventory(source) {
  const cases = unique(source, 'Эталон');
  for (const screen of cases.values()) inventory(screen);
  return cases;
}

/** @param {unknown} value @returns {boolean} */
function validDecision(value) {
  if (!text(value)) return false;
  const [day, ...words] = value.trim().split(/\s+/);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !text(words.join(' '))) return false;
  const date = new Date(day);
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Minsk' });
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === day && day <= today;
}

/** @param {SourceScreen[]} source @param {Review} review @param {ReviewOptions} options @returns {Promise<ReviewResult>} */
export async function checkDesign(source, review, { requirements, checkScreenshot }) {
  const frames = readInventory(source);
  const screens = unique(review?.cases, 'Ревью');
  const problems = [];
  /** @type {() => Record<string, number>} */
  const tally = () => Object.fromEntries(statuses.map(key => [key, 0]));
  const counts = tally();
  const requirementsOnly = [];
  const extras = [];
  const captures = new Map();
  let total = 0;
  for (const id of screens.keys()) {
    if (!frames.has(id)) problems.push(`Неизвестный сценарий ${id}`);
  }
  for (const [id, frame] of frames) {
    const nodes = inventory(frame);
    const platform = systemBar(nodes);
    let nodeCounts = counts;
    if (frame.reference === 'requirements') {
      if (!text(frame.reason) || (frame.requirement !== undefined) === (frame.decision !== undefined) ||
          !(requirements.has(frame.requirement) || validDecision(frame.decision))) {
        problems.push(`${id} — для нового экрана без макета нужны причина и подтверждённое требование либо решение`);
      }
      nodeCounts = tally();
      requirementsOnly.push({ id, total: nodes.size, counts: nodeCounts, reason: frame.reason });
    } else total += nodes.size;
    const screen = screens.get(id);
    if (!screen) {
      problems.push(`${id} — нет результата по кадру ${frame.frame}`);
      continue;
    }
    const covered = new Set();
    /** @type {(message: string) => number} */
    const fail = message => problems.push(`${id} — ${message}`);
    const observed = screen.referenceIds;
    if (!Array.isArray(observed) || observed.length !== nodes.size ||
        new Set(observed).size !== nodes.size || !observed.every(key => nodes.has(key)))
      fail('ID независимого обхода L3 не совпадают с исходным деревом');
    const capture = text(screen.screenshot) && checkScreenshot(screen.screenshot, frame);
    if (!capture) fail('нет снимка нужной ширины');
    else if (captures.has(capture)) fail(`снимок уже использован для ${captures.get(capture)}`);
    else captures.set(capture, id);
    requireValue(list(screen.entries) && Array.isArray(screen.extras),
      `${id} — нужны entries и явный список extras`);
    if (nodes.size > 1 && screen.entries.length === 1) fail('общая оценка всего кадра недопустима');

    /** @param {Observation} entry @param {string} label @param {boolean} system @returns {Promise<number | void>} */
    async function classify(entry, label, system) {
      if (!text(entry.evidence)) fail(`${label} — нет наблюдения в браузере`);
      if (!statuses.includes(entry.status)) return fail(`${label} — неизвестный статус`);
      if (entry.status === 'match') return;
      if (entry.status !== 'exception') return fail(`${label} — ${entry.status}. ${entry.evidence}`);
      const { requirement, decision, issue, reason } = entry;
      const bases = [requirement, decision, issue, entry.platform].filter(value => value !== undefined);
      if (bases.length !== 1 || !text(reason)) return fail(`${label} — нужно одно основание исключения и причина`);
      if (requirement && requirements.has(requirement)) return;
      if (validDecision(decision)) return;
      if (system && entry.platform === 'system-status-bar') return;
      fail(`${label} — основание исключения не подтверждено`);
    }

    for (const entry of screen.entries) {
      requireValue(list(entry?.ids), `${id} — нет ID элементов в строке ревью`);
      for (const key of entry.ids) {
        if (!nodes.has(key)) fail(`неизвестный узел ${key}`);
        else if (covered.has(key)) fail(`повторный зачёт ${key}`);
        else {
          covered.add(key);
          if (statuses.includes(entry.status)) nodeCounts[entry.status]++;
        }
      }
      await classify(entry, entry.ids.join(', '), entry.ids.every(key => platform.has(key)));
    }
    for (const [key, node] of nodes) {
      if (!covered.has(key)) fail(`пропущен ${key} (${node.name})`);
    }
    for (const extra of screen.extras) {
      requireValue(text(extra?.element) && ['different', 'exception'].includes(extra.status),
        `${id} — лишний элемент требует названия и разбора`);
      extras.push({ id, element: extra.element, status: extra.status });
      await classify(extra, extra.element, false);
    }
  }
  return { total, counts, requirementsOnly, extras, problems };
}
