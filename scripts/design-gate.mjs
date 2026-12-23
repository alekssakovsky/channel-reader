#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { crc32 } from 'node:zlib';
import { assertOwnGitRoot, PROJECT_ROOT } from './project.mjs';
import { checkDesign, digest, readInventory } from './design-review.mjs';

/** @import {Review, ReviewResult, SourceScreen} from './design-review.mjs' */
/** @typedef {{files: string[], revision?: string, stamp?: string}} StagedScope */
/** @typedef {{files: string[], revision?: string, sourceHash: string}} ScopeReport */

/** @type {(cwd: string, ...args: string[]) => string} */
const git = (cwd, ...args) => execFileSync('git', args, {
  cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 32 * 1024 * 1024,
});
const inputs = ['apps', ':(exclude)apps/api', 'libs/frontend', 'libs/shared', 'docs/design',
  'docs/BUSINESS-REQUIREMENTS.md', 'package.json', 'package-lock.json', 'angular.json', 'nx.json', 'tsconfig.base.json'];

// Keep serve-only changes (e.g. a port) independent of visual acceptance.
/** @param {string} root @param {string} hash @returns {string} */
function visualOptions(root, hash) {
  const options = [];
  const keys = new Set(['styles', 'stylePreprocessorOptions', 'inlineStyleLanguage', 'assets', 'index',
    'browser', 'scripts', 'fileReplacements', 'configDir', 'browserTarget']);
  /** @param {unknown} value @param {string[]} path @returns {void} */
  function collect(value, path) {
    if (!value || typeof value !== 'object') return;
    for (const [key, child] of Object.entries(value)) {
      if (keys.has(key)) options.push([path, key, child]);
      else collect(child, [...path, key]);
    }
  }
  if (!/^0+$/.test(hash)) collect(JSON.parse(git(root, 'cat-file', 'blob', hash)), []);
  return JSON.stringify(options);
}

/** @param {string} root @param {string} path @param {string} before @param {string} after @returns {boolean} */
function visual(root, path, before, after) {
  if (path.startsWith('docs/design/') || path === 'docs/BUSINESS-REQUIREMENTS.md') return true;
  if (path !== 'angular.json' && path !== 'nx.json' && !/^(?:apps\/(?!api\/)|libs\/frontend\/)/.test(path)) return false;
  if (path === 'angular.json' || path === 'nx.json' || path.endsWith('/project.json'))
    return visualOptions(root, before) !== visualOptions(root, after);
  if (/\/\.storybook\/(?:main|preview|manager)\.[cm]?[jt]s$/.test(path)) return true;
  if (/\.(?:html|css|scss|sass|less|svg|png|jpe?g|webp|gif|avif|woff2?|tsx|jsx|stories\.ts)$/i.test(path)) return true;
  if (!path.endsWith('.ts') || /\.(?:spec|test)\.ts$/.test(path)) return false;
  if (/\/(?:ui|ui-kit)\/|(?:^|[-./])(?:labels|translations|messages|strings|routes)\.ts$/.test(path)) return true;
  // Look at both versions, including renames and deletion of the last component.
  return [before, after].some(hash => !/^0+$/.test(hash) &&
    /@Component\s*\(|\b(?:templateUrl|styleUrls?|template)\s*:|\bReaderStore\b/.test(git(root, 'cat-file', 'blob', hash)));
}

/** @param {string} root @returns {StagedScope} */
function stagedScope(root) {
  assertOwnGitRoot(root);
  const raw = git(root, 'diff', '--cached', '--raw', '--no-renames', '--no-abbrev', '-z', '--', ...inputs);
  const pieces = raw.split('\0');
  const files = [];
  for (let i = 0; i < pieces.length - 1; i += 2) {
    const [, , before, after] = pieces[i].split(' ');
    const path = pieces[i + 1];
    if (visual(root, path, before, after)) files.push(path);
  }
  if (!files.length) return { files };
  const tree = git(root, 'ls-files', '--stage', '-z', '--', ...inputs);
  const stamp = resolve(root, git(root, 'rev-parse', '--git-path', 'channel-reader-design-review').trim());
  return { files, revision: digest(JSON.stringify([raw, tree])), stamp };
}

/** @param {string} root @returns {void} */
function checkStaged(root) {
  const { files, revision, stamp } = stagedScope(root);
  if (!files.length) return;
  if (!existsSync(stamp) || readFileSync(stamp, 'utf8').trim() !== revision) {
    throw new Error(`Нет пройденного дизайн-ревью текущего индекса (${files.length} UI-файлов). ` +
      'Выполни npm run review:design по docs/design/README.md');
  }
}

/** @param {string} dir @param {string} file @param {{width: number}} frame @returns {string | false} */
function screenshot(dir, file, { width }) {
  if (isAbsolute(file) || file.split(/[\\/]/).includes('..') || !/\.png$/i.test(file)) return false;
  try {
    const png = readFileSync(resolve(dir, file));
    if (png.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a' ||
        png.readUInt32BE(8) !== 13 || png.toString('ascii', 12, 16) !== 'IHDR' ||
        png.readUInt32BE(16) !== width || !png.readUInt32BE(20)) return false;
    let data = false;
    for (let offset = 8; offset + 12 <= png.length;) {
      const length = png.readUInt32BE(offset);
      const type = png.toString('ascii', offset + 4, offset + 8);
      const end = offset + 8 + length;
      if (end + 4 > png.length || crc32(png.subarray(offset + 4, end)) !== png.readUInt32BE(end)) return false;
      if (type === 'IDAT' && length) data = true;
      if (type === 'IEND') return !length && end + 4 === png.length && data && digest(png);
      offset = end + 4;
    }
    return false;
  } catch { return false; }
}

/** @template T @param {string} path @returns {T} */
function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''));
}

/** @param {string} root @param {string[]} args @returns {Promise<ScopeReport | ReviewResult | void>} */
async function reviewDesign(root, args) {
  const [mode, sourceFile, reviewFile] = args;
  if (mode === '--staged' && args.length === 1) return checkStaged(root);
  if (!(mode === '--scope' && args.length === 2) &&
      !(['--check', '--record'].includes(mode) && args.length === 3)) {
    throw new Error('npm run review:design -- --scope source.json | --check source.json review.json | --record source.json review.json | --staged');
  }
  const scope = mode !== '--check' ? stagedScope(root) : undefined;
  if (mode === '--record' && !scope.files.length) throw new Error('В индексе нет изменений UI. Для аудита используй --check');
  if (mode === '--record' && existsSync(scope.stamp)) writeFileSync(scope.stamp, '');
  /** @type {SourceScreen[]} */
  const source = readJson(sourceFile);
  readInventory(source);
  const sourceHash = digest(JSON.stringify(source));
  if (mode === '--scope') return { revision: scope.revision, files: scope.files, sourceHash };
  /** @type {Review} */
  const report = readJson(reviewFile);
  if (report.sourceHash !== sourceHash) throw new Error('Изменился исходный макет. Сверь sourceHash из --scope');
  if (scope) {
    if (scope.revision !== report.revision)
      throw new Error('Изменился исходный макет или состав индекса. Повтори сверку');
    const files = new Set(report.cases.flatMap(item => item.files ?? []));
    if (files.size !== scope.files.length || scope.files.some(path => !files.has(path)))
      throw new Error('Привяжи каждый UI-файл из --scope к проверенному сценарию');
    assertSameInputs(root);
  }
  const doc = 'docs/BUSINESS-REQUIREMENTS.md';
  const requirements = new Set([...(scope ? git(root, 'show', ':' + doc) : readFileSync(resolve(root, doc), 'utf8'))
    .matchAll(/^\*\*(BR-[A-Z0-9-]+)\./gm)].map(match => match[1]));
  const result = await checkDesign(source, report, { requirements,
    checkScreenshot: (file, frame) => screenshot(dirname(reviewFile), file, frame) });
  if (scope && !result.problems.length) {
    if (stagedScope(root).revision !== scope.revision) throw new Error('Индекс изменился во время ревью');
    assertSameInputs(root);
    writeFileSync(scope.stamp, scope.revision + '\n');
  }
  return result;
}

/** @param {string} root @returns {void} */
function assertSameInputs(root) {
  if (git(root, 'diff', '--name-only', '-z', '--', ...inputs) ||
      git(root, 'ls-files', '--others', '--exclude-standard', '-z', '--', ...inputs))
    throw new Error('Входные файлы ревью в рабочем дереве отличаются от индекса. Проверь UI в изоляции');
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const args = process.argv.slice(2);
    const result = await reviewDesign(args[0] === '--staged' ? process.cwd() : PROJECT_ROOT, args);
    if (result) console.log(JSON.stringify(result, null, 2));
    if (result && 'problems' in result && result.problems.length) process.exitCode = 1;
  } catch (error) {
    console.error(`Дизайн-ревью не пройдено. ${error.message}`);
    process.exitCode = 1;
  }
}
