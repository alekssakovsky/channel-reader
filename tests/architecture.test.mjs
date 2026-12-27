import assert from 'node:assert/strict';
import { glob, readFile } from 'node:fs/promises';
import { dirname, posix, resolve } from 'node:path';
import test from 'node:test';
import ts from 'typescript';
import workspace from '../tsconfig.base.json' with { type: 'json' };

const entryPoints = new Set(['apps/web/main.ts', 'apps/web/app.routes.ts', 'apps/api/server.ts']);

const libraryRoots = Object.values(workspace.compilerOptions.paths)
  .map(([entry]) => posix.normalize(entry).replace(/(?:\/index)?\.ts$/, ''));

/** @param {string} file */
function libraryOf(file) {
  const path = file.replace(/\.ts$/, '');
  return libraryRoots.find(root => path === root || path.startsWith(root + '/'));
}

/** @param {string} source */
function checkLocation(source) {
  if (source.startsWith('apps/')) assert.ok(entryPoints.has(source), 'Move feature code into a library: ' + source);
  if (source.startsWith('libs/')) assert.ok(libraryOf(source), 'Missing public library entry for ' + source);
}

/** @param {string} source @param {string} target */
function checkImport(source, target) {
  const edge = `${source} imports ${target}`;
  const relative = target.startsWith('.');
  const alias = target.startsWith('@channel-reader/');
  const local = relative || alias;
  const entry = workspace.compilerOptions.paths[target]?.[0];
  if (alias) assert.ok(entry, edge);
  if (relative) assert.doesNotMatch(target, /\.(?:[cm]?[jt]s)$/, edge);
  const dependency = entry
    ? posix.normalize(entry).replace(/(?:\/index)?\.ts$/, '')
    : relative ? posix.normalize(posix.join(posix.dirname(source), target)) : target;
  if (local && dependency.startsWith('libs/')) {
    const owner = libraryOf(dependency);
    assert.ok(owner, edge);
    assert.equal(alias, owner !== libraryOf(source), edge);
  }

  if (source.startsWith('apps/')) {
    assert.doesNotMatch(dependency, /^(postgres|sharp)$/, edge);
    if (local && dependency.startsWith('apps/')) {
      assert.equal(source, 'apps/web/main.ts', edge);
      assert.equal(dependency, 'apps/web/app.routes', edge);
    }
    if (dependency.startsWith('libs/') && source.startsWith('apps/web/')) {
      assert.match(dependency, /^libs\/frontend\/(?:[^/]+|[^/]+\/feature-[^/]+)$/, edge);
    }
    if (dependency.startsWith('libs/') && source.startsWith('apps/api/')) {
      assert.match(dependency, /^libs\/backend\/[^/]+$/, edge);
    }
  }
  if (source.startsWith('libs/')) assert.doesNotMatch(dependency, /^apps\//, edge);
  if (source.startsWith('libs/shared/')) {
    assert.ok(dependency.startsWith('libs/shared/'), edge);
  }

  if (source.startsWith('libs/backend/')) {
    assert.doesNotMatch(dependency, /^(libs\/frontend\/|@angular\/)/, edge);
    if (/\/(domain|application)\//.test(source)) {
      assert.doesNotMatch(dependency, /\/(infrastructure|rest-api)\/|^(?:@nestjs\/|postgres$|sharp$)/, edge);
    }
    if (local && /\/(domain|application)\//.test(source)) {
      const layers = source.includes('/domain/') ? ['domain'] : ['domain', 'application'];
      assert.ok(dependency.startsWith('libs/shared/') || layers.some(layer => dependency.startsWith('libs/backend/messaging/' + layer + '/')), edge);
    }
    if (source.includes('/rest-api/')) assert.doesNotMatch(dependency, /\/infrastructure\/|^(postgres|sharp)$/, edge);
  }

  if (source.startsWith('libs/frontend/')) {
    assert.doesNotMatch(dependency, /^libs\/backend\//, edge);
    if (!source.includes('/infrastructure/')) assert.doesNotMatch(dependency, /^@angular\/common\/http(?:\/|$)/, edge);
    if (!source.startsWith('libs/frontend/messaging/')) {
      assert.doesNotMatch(dependency, /^libs\/frontend\/messaging\//, edge);
    }
    if (local && source.includes('/messaging/domain/')) {
      assert.ok(dependency.startsWith('libs/frontend/messaging/domain/') || dependency.startsWith('libs/shared/'), edge);
    }
    if (source.includes('/messaging/feature-')) {
      // Screens consume the domain's public API. Sibling screens meet only in the route table.
      assert.doesNotMatch(dependency, /\/messaging\/domain\/.+/, edge);
      if (dependency.includes('/messaging/feature-')) {
        assert.equal(dependency.split('/')[3], source.split('/')[3], edge);
      }
    }
    if (/\/messaging\/(domain|ui)\//.test(source)) assert.doesNotMatch(dependency, /\/feature-/, edge);
    if (source.includes('/messaging/ui/')) assert.doesNotMatch(dependency, /\/messaging\/domain(?:\/|$)/, edge);
  }
}

test('library dependencies respect the messaging boundaries', async () => {
  for await (const path of glob('{apps,libs}/**/*.ts')) {
    const source = path.replaceAll('\\', '/');
    checkLocation(source);
    const imports = ts.preProcessFile(await readFile(source, 'utf8'), true, true).importedFiles;
    for (const { fileName } of imports) checkImport(source, fileName);
  }
});

test('the boundary check rejects application-owned features and UI dependencies in the domain', () => {
  assert.throws(() => checkLocation('apps/web/reader.store.ts'), assert.AssertionError);
  assert.throws(() => checkImport('apps/web/main.ts', './reader.store'), assert.AssertionError);
  assert.throws(() => checkImport('apps/api/server.ts', './messaging/publish-message'), assert.AssertionError);
  assert.throws(() => checkImport('libs/frontend/messaging/feature-compose/admin-composer.ts', '../ui/image-picker/image-picker'), assert.AssertionError);
  assert.throws(() => checkImport('libs/frontend/workspace-shell/workspace-shell.ts', '../appearance/appearance-controls'), assert.AssertionError);
  assert.throws(() => checkImport('libs/backend/messaging/application/publish-message.ts', '../../../shared/contracts'), assert.AssertionError);
  assert.throws(() => checkImport('libs/frontend/ui-kit/button/button.ts', '@channel-reader/ui-kit'), assert.AssertionError);
  const facade = 'libs/frontend/messaging/domain/application/messaging.facade.ts';
  assert.throws(() => checkImport(facade, '../../ui/message-image/message-image'), assert.AssertionError);
  assert.throws(() => checkImport(facade, '../../../ui-kit'), assert.AssertionError);
  assert.throws(() => checkImport(facade, '@channel-reader/ui-kit'), assert.AssertionError);
  assert.throws(() => checkImport('apps/api/server.ts', '@channel-reader/backend/missing'), assert.AssertionError);
  assert.throws(() => checkImport('libs/backend/messaging/messaging.module.ts', './application/publish-message.js'), assert.AssertionError);
});

test('an editor opening the inbox directly resolves shared contracts', () => {
  const inbox = resolve('libs/backend/messaging/application/reader-inbox.ts');
  const configPath = ts.findConfigFile(dirname(inbox), ts.sys.fileExists);
  const config = ts.getParsedCommandLineOfConfigFile(configPath, {}, {
    ...ts.sys,
    onUnRecoverableConfigFileDiagnostic: diagnostic => assert.fail(ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n')),
  });
  assert.ok(config.fileNames.some(file => resolve(file) === inbox), 'The nearest tsconfig must own the inbox');
  const { resolvedModule } = ts.resolveModuleName('@channel-reader/contracts', inbox, config.options, ts.sys);
  assert.equal(resolve(resolvedModule.resolvedFileName), resolve('libs/shared/contracts.ts'));
});
