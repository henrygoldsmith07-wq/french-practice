#!/usr/bin/env node
// Design-bar guard (Henry, 29–31 Dec 2026): catches the recurring slop miss
// classes by script instead of by re-review. Run standalone or via
// `npm run check:design`; tests/design-bar.test.js fails if this regresses.
//
// Miss classes encoded here (each was a real miss in this repo):
//  1. Gradient utility cards ("bg-gradient-to-br") in hub screens.
//  2. A card that repeats an "Open ›" / "Try ›" label instead of being the row.
//  3. A hub screen with no accent anchor (a `--speak` numeral).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');

const HUBS = ['src/components/LearnHub.jsx', 'src/components/ProgressHub.jsx'];
const ANCHOR = ['src/components/LearnHub.jsx', 'src/components/YourFrench.jsx'];

const failures = [];
for (const file of HUBS) {
  const src = read(file);
  if (/bg-gradient-to-/.test(src)) failures.push(file + ': gradient card class (bg-gradient-to-*)');
  if (/Open\s*<ChevronRight|Try\s*<ChevronRight/.test(src)) failures.push(file + ': repeated "Open/Try" label on cards');
}
for (const file of ANCHOR) {
  const src = read(file);
  if (!/text-speak/.test(src) || !/tabular-nums/.test(src)) failures.push(file + ': missing accent numeral anchor (text-speak + tabular-nums)');
}

if (failures.length) {
  console.error('design-bar: FAIL');
  for (const f of failures) console.error('  - ' + f);
  process.exit(1);
}
console.log('design-bar: OK (' + (HUBS.length + ANCHOR.length) + ' files)');
