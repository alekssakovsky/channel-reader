import assert from 'node:assert/strict';
import { glob, readFile } from 'node:fs/promises';
import { posix } from 'node:path';
import test from 'node:test';
import ts from 'typescript';

const entryPoints = new Set(['apps/web/main.ts', 'apps/web/app.routes.ts', 'apps/api/server.ts']);

/** @param {string} source */
function checkLocation(source) {
  if (source.startsWith('apps/')) assert.ok(entryPoints.has(source), 'Move feature code into a library: ' + source);
}

/** @param {string} source @param {string} target */
function checkImport(source, target) {
  const local = target.startsWith('.');
  const dependency = local ? posix.normalize(posix.join(posix.dirname(source), target)) : target;
  const edge = source + ' imports ' + target;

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
      assert.match(dependency, /^libs\/backend\/[^/]+\/index\.js$/, edge);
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
  const facade = 'libs/frontend/messaging/domain/application/messaging.facade.ts';
  assert.throws(() => checkImport(facade, '../../ui/message-image/message-image'), assert.AssertionError);
  assert.throws(() => checkImport(facade, '../../../ui-kit'), assert.AssertionError);
});
