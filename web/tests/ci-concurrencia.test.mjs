// CFG-10 (revision): el grupo de concurrency del CI no debe borrar ejecuciones de main.
// En un grupo de GitHub solo cabe una ejecucion en marcha y una pendiente; al llegar otra,
// la pendiente se cancela aunque cancel-in-progress sea false. Fuera de los PR el grupo
// tiene que ser unico por commit (github.sha) para que cada push a main tenga resultado.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const yml = readFileSync(new URL('../../.github/workflows/ci.yml', import.meta.url), 'utf8');
const grupo = /^\s*group:\s*(.+?)\s*$/m.exec(yml)?.[1] ?? '';

test('el grupo es unico por commit fuera de los PR', () => {
  assert.ok(grupo.startsWith('ci-frontend-'), grupo);
  assert.ok(grupo.includes("github.event_name == 'pull_request'"), grupo);
  assert.ok(grupo.includes('github.sha'), grupo);
});

test('solo se cancela la ejecucion anterior en los PR', () => {
  assert.match(yml, /cancel-in-progress:\s*\$\{\{\s*github\.event_name == 'pull_request'\s*\}\}/);
});
