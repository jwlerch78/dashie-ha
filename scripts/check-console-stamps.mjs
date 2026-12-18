#!/usr/bin/env node
/**
 * check-console-stamps — a console script whose BYTES changed must have its ?v= stamp in index.html CHANGED too.
 *
 * ── WHY (D-875, 2026-12-18) ──────────────────────────────────────────────────────────────────────────────────────
 * Console scripts load as classic <script src="js/…?v=STAMP"> tags with HAND-SET per-file stamps. Change a file's
 * bytes under an unchanged URL and Cloudflare's edge cache and the browser's HTTP cache may serve ANY mix of old and
 * new files. Usually harmless; fatal the moment one file calls a NEW member of another. D-866 (6b49e1a) did exactly
 * that: options-modal.js called the new ConfirmModal.choose() while all three stamps stayed put, so a stale
 * confirm-modal.js left a dead ✕. Found by a staging probe, not by any gate — there was none. Measured then:
 * 292 of 458 console-js file changes in this repo's history moved no stamp (the miss rate of a habit nobody had).
 *
 * ── RULE ─────────────────────────────────────────────────────────────────────────────────────────────────────────
 * For every dashie-ha/frontend/console/js/**.js whose content differs between BASE_REF and HEAD_REF and which
 * index.html loads by <script src>, the stamp at HEAD_REF must differ from the stamp at BASE_REF.
 * BASE_REF defaults to origin/main (what the public repo already serves) — the same model as lint:new-exports.
 *
 * ── WHAT A GREEN DOES NOT PROVE (printed on every run) ───────────────────────────────────────────────────────────
 *   • It reads THIS repo only. It does NOT see dashie-console, dashie-ha-app's vendored consoles, or dashieapp_staging
 *     console/ — each of those carries its own copy of index.html, and a copy can hold new bytes under old stamps
 *     (D-875: dashie-console 2017f2e did) while this gate is green.
 *   • Once pushed, HEAD == origin/main and there is nothing to compare: it guards AUTHORSHIP, not the served state.
 *   • Files loaded by import() or not listed in index.html are reported as unchecked, not passed.
 *   • A moved stamp is necessary, not sufficient: it proves the URL changed, not that every cache honours it.
 *
 * Control (must RED, 3 unmoved): BASE_REF=dff11c8 HEAD_REF=6b49e1a node scripts/check-console-stamps.mjs
 * Requires an ALL PASS token; exits 1 on any unmoved stamp or an unreadable baseline.
 */
import { execFileSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CONSOLE = 'dashie-ha/frontend/console/';
const INDEX = `${CONSOLE}index.html`;
const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const gitQuiet = (...a) => { try { return git(...a).trim(); } catch { return null; } };

const FLOOR = 'FLOOR: reads THIS repo only — NOT dashie-console, NOT dashie-ha-app vendored consoles, NOT staging console/ '
  + '(each has its own index.html); vacuous once pushed (guards authorship, not what is served); import()-loaded files '
  + 'are unchecked; compares COMMITS (HEAD_REF), not uncommitted edits; a moved stamp proves the URL changed, not that '
  + 'every cache honours it.';

const baseRef = process.env.BASE_REF || 'origin/main';
const headRef = process.env.HEAD_REF || 'HEAD';
const base = gitQuiet('rev-parse', '--verify', '--quiet', `${baseRef}^{commit}`);
const head = gitQuiet('rev-parse', '--verify', '--quiet', `${headRef}^{commit}`);
if (!base || !head) {
  console.error(`check-console-stamps: ❌ cannot resolve ${!base ? `BASE_REF ${baseRef}` : `HEAD_REF ${headRef}`} — refusing to print a pass.`);
  console.error(FLOOR);
  process.exit(1);
}

const stamps = (sha) => {
  const html = gitQuiet('show', `${sha}:${INDEX}`) ?? '';
  const m = new Map();
  for (const [, src, v] of html.matchAll(/<script[^>]*\ssrc="(js\/[^"?]+\.js)\?v=([^"]+)"/g)) m.set(src, v);
  return m;
};
const [sBase, sHead] = [stamps(base), stamps(head)];
if (sHead.size === 0) {
  console.error(`check-console-stamps: ❌ found no stamped <script> tags in ${INDEX} at ${headRef} — the reader is blind, not the tree clean.`);
  console.error(FLOOR);
  process.exit(1);
}

const changed = git('diff', '--name-only', base, head, '--', `${CONSOLE}js`).split('\n')
  .filter((f) => f.endsWith('.js')).map((f) => f.slice(CONSOLE.length));
const unmoved = [], moved = [], unlisted = [], added = [];
for (const f of changed) {
  if (!sHead.has(f)) { unlisted.push(f); continue; }
  if (!sBase.has(f)) { added.push(f); continue; }          // a new tag is a new URL — nothing cached under it
  (sBase.get(f) === sHead.get(f) ? unmoved : moved).push(f);
}

console.log(`check-console-stamps — ${baseRef} (${base.slice(0, 7)}) → ${headRef} (${head.slice(0, 7)}): `
  + `${changed.length} changed console js file(s); ${moved.length} stamp moved, ${added.length} newly tagged, `
  + `${unlisted.length} not in index.html (unchecked), ${unmoved.length} UNMOVED`);
for (const f of unmoved) console.log(`  ❌ ${f} — bytes changed, URL did not (?v=${sHead.get(f)}). Bump its ?v= in ${INDEX}.`);
for (const f of unlisted) console.log(`  ➖ ${f} — not loaded by an index.html <script> tag; not checked`);
if (changed.length === 0) console.log('  (nothing changed between the two refs — this run checked nothing; it is not coverage)');
console.log(FLOOR);
if (unmoved.length) {
  console.log(`check-console-stamps: FAILED — ${unmoved.length} script(s) would be served new bytes under a cached URL.`);
  process.exit(1);
}
console.log('check-console-stamps: ALL PASS');
