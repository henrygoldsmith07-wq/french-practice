// Design-bar guard: catches recurring slop miss classes by script before a PR
// (Henry's software-factory rule, 31 Dec 2026). The check itself lives in
// scripts/check-design-bar.mjs; this test fails if it regresses.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

describe('design bar guard (scripted)', () => {
  it('passes on the current tree', () => {
    const run = spawnSync(process.execPath, [join(root, 'scripts/check-design-bar.mjs')], { encoding: 'utf8' });
    assert.equal(run.status, 0, 'design-bar check failed:\n' + (run.stderr || run.stdout));
    assert.match(run.stdout, /design-bar: OK/);
  });
});
