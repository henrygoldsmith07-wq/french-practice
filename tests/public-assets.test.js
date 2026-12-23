// Public-asset contract tests.
//
// Commit c35cbbf ("feat: improve practice flows and accessibility") deleted
// public/manifest.webmanifest, the icons, the logo, the screenshots, the
// sitemap and one font file while index.html, public/sw.js, src/index.css and
// the manifest still referenced them. The build broke on the missing sitemap
// (scripts/sync-public-urls.mjs) and the scheduled cross-browser job could not
// start; the other missing files were silent 404s. These tests pin every local
// asset the public shell names to a file that actually exists.

import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(root, rel), 'utf8');
const publicFile = (urlPath) => join(root, 'public', urlPath.replace(/^\.?\//, ''));

test('every local asset index.html links to exists in public/', () => {
  const html = read('index.html');
  const refs = new Set();
  for (const m of html.matchAll(/(?:href|content)="(\/[^"]+)"/g)) refs.add(m[1]);
  for (const m of html.matchAll(/content="https:\/\/[^/]+\/([^"]+)"/g)) refs.add(`/${m[1]}`);
  assert.ok(refs.size > 0, 'index.html must reference local assets');
  for (const ref of refs) {
    assert.ok(existsSync(publicFile(ref)), `index.html references ${ref} but public/${ref.replace(/^\//, '')} is missing`);
  }
});

test('every icon and screenshot the web manifest names exists in public/', () => {
  const manifest = JSON.parse(read('public/manifest.webmanifest'));
  const assets = [...(manifest.icons || []), ...(manifest.screenshots || [])].map((a) => a.src);
  assert.ok(assets.length > 0, 'manifest must declare icons');
  for (const src of assets) {
    assert.ok(existsSync(publicFile(src)), `manifest references ${src} but public/${src.replace(/^\.\//, '')} is missing`);
  }
});

test('every shell URL the service worker precaches exists in public/', () => {
  const sw = read('public/sw.js');
  const shell = sw.match(/const SHELL = \[([^\]]*)\]/);
  assert.ok(shell, 'public/sw.js must declare SHELL');
  const urls = [...shell[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  assert.ok(urls.length > 0, 'SHELL must list the app shell');
  for (const url of urls) {
    if (url === './' || url === './index.html') {
      assert.ok(existsSync(join(root, 'index.html')), `SHELL ${url} needs index.html`);
      continue;
    }
    assert.ok(existsSync(publicFile(url)), `sw.js SHELL references ${url} but public/${url.replace(/^\.\//, '')} is missing`);
  }
});

test('every font file src/index.css loads exists under src/', () => {
  const css = read('src/index.css');
  const urls = [...css.matchAll(/url\(["']?([^"')]+)["']?\)/g)]
    .map((m) => m[1])
    .filter((u) => !/^(?:data:|https?:)/.test(u));
  assert.ok(urls.length > 0, 'index.css must declare the self-hosted Inter faces');
  for (const url of urls) {
    const target = resolve(join(root, 'src'), url);
    assert.ok(existsSync(target), `src/index.css loads ${url} but ${target} is missing`);
  }
});

test('robots.txt points at a sitemap that exists', () => {
  const robots = read('public/robots.txt');
  const m = robots.match(/^Sitemap:\s*(\S+)/m);
  assert.ok(m, 'robots.txt must declare a Sitemap');
  const path = new URL(m[1]).pathname.replace(/^\//, '');
  assert.ok(existsSync(join(root, 'public', path)), `robots.txt names ${m[1]} but public/${path} is missing`);
});
