// check-unsaved-prompt — the "unsaved changes" prompt (D-866) and proof that it changed nothing else.
//
// John, 2026-12-17 (via O): prompt on ✕ and backdrop only, Cancel stays silent; three choices Keep editing / Save changes /
// Discard; Esc and the prompt's own backdrop = Keep editing; scope = the Chores & Rewards Options modal + the freeform
// voice-prompt editor.
//
// ── WHAT IS PROVEN HERE, AND BY WHICH MECHANISM (the two surfaces do NOT share one) ─────────────────────────────
//   A  ConfirmModal.confirm()/prompt() are BYTE-IDENTICAL to the pre-D-866 file (GOLDEN_BASE) for every distinct
//      opts shape the console's call sites pass, on every answer path: markup, resolved value, and whether the dialog
//      is gone. The shape list is PINNED and re-derived from source each run, so a new call site with a new shape
//      reds here as a new row to add — it cannot slip in untested.
//   B  ConfirmModal.choose(): three buttons, explicit Save/Discard resolve so, EVERYTHING else resolves 'keep' —
//      Esc, its own backdrop, its Keep button, and a RE-ENTRANT open of confirm/prompt/choose over it.
//   C  OptionsModal: dirty = D-826's _changes() diff. ✕/backdrop prompt only when dirty; Cancel never prompts.
//   D  VoiceAiFreeform: dirty = text vs text-at-open (its `dirty` flag latches, so it is NOT used). ✕/backdrop.
//   C and D are separate mechanisms with separate legs: a green on one says nothing about the other.
//
// ── WHAT A GREEN DOES NOT PROVE (printed on every run) ───────────────────────────────────────────────────────────
//   • Focus placement: the focus-on-open setTimeout is stubbed out, so which button holds focus is not compared.
//   • Real input semantics: deno_dom inputs have no live `.value`; both files read it identically here, not as a browser.
//   • Appearance: no layout, no CSS — the three-button row's look is unmeasured.
//   • That the console LOADS these files in a working order — check-freeform-ui.mjs loads the real console for that.
//
// ⚠️ NETWORK DEPENDENCY: deno_dom is fetched from deno.land/x (pinned v0.1.45 — keep it pinned) and the asserts from
// jsr:. If either host is unreachable on a cold cache this gate FAILS TO RUN, which stops a release for a reason that has
// nothing to do with the code. Read such a red as "could not run", not as a finding about the prompt.
//
// Run:  deno test --allow-read --allow-run=git scripts/check-unsaved-prompt.test.ts   (wired in scripts/release.sh)

import { DOMParser } from 'https://deno.land/x/deno_dom@v0.1.45/deno-dom-wasm.ts';
import { assert, assertEquals } from 'jsr:@std/assert@1';

const ROOT = new URL('..', import.meta.url);
const JS = 'dashie-ha/frontend/console/js/';
const CONFIRM = `${JS}components/confirm-modal.js`;
// The last commit to change confirm-modal.js before D-866. Moving this is a deliberate act: it re-baselines what
// "unchanged for existing callers" means.
const GOLDEN_BASE = '4cb54fb';

const read = (p: string) => Deno.readTextFileSync(new URL(p, ROOT));
async function gitShow(sha: string, p: string) {
  const o = await new Deno.Command('git', { args: ['show', `${sha}:${p}`], cwd: ROOT }).output();
  if (!o.success) throw new Error(`git show ${sha}:${p} failed — the golden base is unreadable: ${new TextDecoder().decode(o.stderr)}`);
  return new TextDecoder().decode(o.stdout);
}

// ── a fresh document + a ConfirmModal built from a given source, with deterministic ids ──────────────────────────
function loadConfirm(src: string) {
  const doc = new DOMParser().parseFromString('<html><head></head><body></body></html>', 'text/html')!;
  // deno_dom elements have no CSSStyleDeclaration; the modal sets style.cssText on its root. Map it to the attribute
  // so the root's inline style is part of the compared markup (identically for both files).
  const make = doc.createElement.bind(doc);
  // deno-lint-ignore no-explicit-any
  (doc as any).createElement = (t: string) => {
    const el = make(t);
    Object.defineProperty(el, 'style', { value: { set cssText(v: string) { el.setAttribute('style', v); }, get cssText() { return el.getAttribute('style') ?? ''; } } });
    return el;
  };
  let seed = 7;
  const M = Object.create(Math);
  M.random = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
  // deno-lint-ignore no-explicit-any
  const CM = new Function('document', 'setTimeout', 'Math', `${src}\n;return ConfirmModal;`)(doc, () => 0, M) as any;
  return { doc, CM };
}
const ev = (type: string, key?: string) => { const e = new Event(type, { cancelable: true }); if (key) Object.defineProperty(e, 'key', { value: key }); return e; };
const PENDING = Symbol('pending');
async function settle<T>(p: Promise<T>): Promise<T | typeof PENDING> {
  let id = 0;
  try { return await Promise.race([p, new Promise<typeof PENDING>((r) => { id = setTimeout(() => r(PENDING), 20); })]); }
  finally { clearTimeout(id); }
}

// ── A: the call-site shapes, pinned (sites recorded 2026-12-17; 31 sites incl. confirm-modal.js's own doc example) ─
type Shape = { fn: 'confirm' | 'prompt'; keys: string[]; opts: Record<string, unknown> };
const SHAPES: Shape[] = [
  { fn: 'prompt', keys: ['confirmLabel', 'label', 'placeholder', 'title'], opts: { title: 'Name it', label: 'Name', placeholder: 'e.g. Kitchen', confirmLabel: 'Create' } },
  { fn: 'prompt', keys: ['confirmLabel', 'label', 'title', 'value'], opts: { title: 'Rename', label: 'Name', value: 'Old <name>', confirmLabel: 'Save' } },
  { fn: 'confirm', keys: ['confirmLabel', 'danger', 'message', 'title'], opts: { title: 'Remove "x"?', message: 'Line one\nline <two>', confirmLabel: 'Remove', danger: true } },
  { fn: 'confirm', keys: ['cancelLabel', 'confirmLabel', 'danger', 'message', 'requireTypedConfirmation', 'title', 'typedConfirmationLabel'], opts: { title: 'Delete account', message: 'Gone for good.', confirmLabel: 'Delete', cancelLabel: 'Keep it', danger: true, requireTypedConfirmation: 'DELETE', typedConfirmationLabel: 'Type DELETE' } },
  { fn: 'confirm', keys: ['confirmLabel', 'hideCancel', 'message', 'title'], opts: { title: 'Done', message: 'It worked.', confirmLabel: 'OK', hideCancel: true } },
  { fn: 'confirm', keys: ['confirmLabel', 'messageHtml', 'title'], opts: { title: 'Heads up', messageHtml: '<b>trusted</b> <a href="#x">link</a>', confirmLabel: 'Go' } },
  { fn: 'confirm', keys: ['cancelLabel', 'confirmLabel', 'message', 'title'], opts: { title: 'Sign out?', message: 'Sure?', confirmLabel: 'Sign out', cancelLabel: 'Stay' } },
  { fn: 'confirm', keys: ['cancelLabel', 'confirmLabel', 'messageHtml', 'title'], opts: { title: 'Switch', messageHtml: '<ul><li>a</li></ul>', confirmLabel: 'Switch', cancelLabel: 'Not now' } },
  { fn: 'confirm', keys: ['cancelLabel', 'confirmLabel', 'danger', 'message', 'title'], opts: { title: 'Forget device', message: 'It will sign out.', confirmLabel: 'Forget', cancelLabel: 'Back', danger: true } },
  { fn: 'confirm', keys: ['confirmLabel', 'danger', 'hideCancel', 'message', 'title'], opts: { title: 'Key removed', message: 'Re-add it any time.', confirmLabel: 'OK', danger: true, hideCancel: true } },
];
const OPT_KEYS = new Set(['title', 'message', 'messageHtml', 'confirmLabel', 'cancelLabel', 'danger', 'requireTypedConfirmation', 'typedConfirmationLabel', 'hideCancel', 'label', 'value', 'placeholder', 'required']);
const shapeId = (fn: string, keys: string[]) => `${fn}(${[...keys].sort().join(',')})`;

/** Re-derive every call site's shape from the CURRENT source (balanced-paren scan of each ConfirmModal.confirm/prompt). */
function callSiteShapes() {
  const out = new Map<string, string[]>();
  const walk = (dir: URL) => {
    for (const e of Deno.readDirSync(dir)) {
      const u = new URL(e.name + (e.isDirectory ? '/' : ''), dir);
      if (e.isDirectory) { if (e.name !== 'vendor') walk(u); continue; }
      if (!e.name.endsWith('.js')) continue;
      const s = Deno.readTextFileSync(u);
      for (const m of s.matchAll(/ConfirmModal\.(confirm|prompt)\(/g)) {
        let i = m.index! + m[0].length, d = 1;
        const start = i;
        while (d && i < s.length) { d += s[i] === '(' ? 1 : s[i] === ')' ? -1 : 0; i++; }
        const arg = s.slice(start, i - 1);
        const keys = [...new Set([...arg.matchAll(/(?:^|[,{\s])(\w+)\s*:/g)].map((k) => k[1]).filter((k) => OPT_KEYS.has(k)))];
        const id = shapeId(m[1], keys);
        out.set(id, [...(out.get(id) ?? []), `${e.name}:${s.slice(0, m.index).split('\n').length}`]);
      }
    }
  };
  walk(new URL(JS, ROOT));
  return out;
}

const PATHS = ['confirm-click', 'cancel-click', 'escape', 'enter', 'backdrop', 'typed-mismatch-enter', 'typed-match-click'] as const;
async function drive(src: string, shape: Shape, path: typeof PATHS[number]) {
  const { doc, CM } = loadConfirm(src);
  const p = CM[shape.fn]({ ...shape.opts });
  const root = doc.querySelector('.confirm-modal-root');
  const markup = root?.outerHTML ?? null;
  const btn = (a: string) => root?.querySelector(`[data-confirm-action="${a}"]`);
  const typed = root?.querySelector('input[id^="confirm-typed-"]');
  let note = '';
  switch (path) {
    case 'confirm-click': btn('confirm')?.dispatchEvent(ev('click')); break;
    case 'cancel-click': { const b = btn('cancel'); if (b) b.dispatchEvent(ev('click')); else note = 'no cancel button'; break; }
    case 'escape': doc.dispatchEvent(ev('keydown', 'Escape')); break;
    case 'enter': doc.dispatchEvent(ev('keydown', 'Enter')); break;
    case 'backdrop': root?.dispatchEvent(ev('click')); break;
    case 'typed-mismatch-enter': if (typed) { (typed as unknown as { value: string }).value = 'nope'; typed.dispatchEvent(ev('input')); } else note = 'no gate'; doc.dispatchEvent(ev('keydown', 'Enter')); break;
    case 'typed-match-click': if (typed) { (typed as unknown as { value: string }).value = String(shape.opts.requireTypedConfirmation); typed.dispatchEvent(ev('input')); } else note = 'no gate'; btn('confirm')?.dispatchEvent(ev('click')); break;
  }
  const value = await settle(p);
  return JSON.stringify({ markup, value: value === PENDING ? 'PENDING' : value, open: !!doc.querySelector('.confirm-modal-root'), note });
}

const FLOOR = `FLOOR: ${SHAPES.length} pinned call-site shapes × ${PATHS.length} answer paths vs ${GOLDEN_BASE}; NOT compared: focus placement, real input .value, appearance, console load order (check-freeform-ui.mjs).`;

Deno.test('A0 every call-site shape in the console is one of the pinned shapes (a new shape is a new row to add)', () => {
  console.log(FLOOR);
  const found = callSiteShapes();
  const pinned = new Set(SHAPES.map((s) => shapeId(s.fn, s.keys)));
  assert(found.size >= 10, `only ${found.size} shapes found — the call-site scan is blind`);
  const unpinned = [...found].filter(([id]) => !pinned.has(id)).map(([id, sites]) => `${id} at ${sites.join(', ')}`);
  assertEquals(unpinned, [], 'add these shapes to SHAPES');
  const stale = [...pinned].filter((id) => !found.has(id));
  assertEquals(stale, [], 'pinned shapes no call site uses any more — remove them');
});

Deno.test(`A1 GOLDEN: confirm()/prompt() behave byte-identically to ${GOLDEN_BASE} for every shape × every path`, async () => {
  console.log(FLOOR);
  const before = await gitShow(GOLDEN_BASE, CONFIRM);
  const after = read(CONFIRM);
  assert(!before.includes('choose(') && after.includes('choose('), 'GOLDEN_BASE must be pre-D-866 and the working file post — otherwise this compares a file with itself');
  assert(SHAPES.length >= 10, 'shape floor');
  const diffs: string[] = [];
  let compared = 0;
  for (const s of SHAPES) {
    for (const path of PATHS) {
      const [a, b] = [await drive(before, s, path), await drive(after, s, path)];
      compared++;
      if (a !== b) diffs.push(`${shapeId(s.fn, s.keys)} / ${path}\n   before ${a}\n   after  ${b}`);
    }
  }
  assertEquals(compared, SHAPES.length * PATHS.length);
  assertEquals(diffs, [], `${diffs.length} of ${compared} comparisons differ`);
});

Deno.test('A2 CONTROL: the golden harness can see a difference (a changed cancel default reds it)', async () => {
  const before = await gitShow(GOLDEN_BASE, CONFIRM);
  const mutated = before.replace("cancelLabel = 'Cancel',", "cancelLabel = 'Cancel ',");
  assert(mutated !== before, 'control injection matched nothing');
  const s = SHAPES.find((x) => !x.keys.includes('cancelLabel') && !x.keys.includes('hideCancel') && x.fn === 'confirm')!;
  assert((await drive(before, s, 'cancel-click')) !== (await drive(mutated, s, 'cancel-click')), 'the harness is blind to markup');
});

// ── B: choose() ───────────────────────────────────────────────────────────────────────────────────────────────────
async function choose(path: string) {
  const { doc, CM } = loadConfirm(read(CONFIRM));
  const p = CM.choose();
  const root = doc.querySelector('.confirm-modal-root')!;
  const b = (a: string) => root.querySelector(`[data-confirm-action="${a}"]`)!;
  if (path === 'save') b('confirm').dispatchEvent(ev('click'));
  if (path === 'discard') b('extra').dispatchEvent(ev('click'));
  if (path === 'keep') b('cancel').dispatchEvent(ev('click'));
  if (path === 'escape') doc.dispatchEvent(ev('keydown', 'Escape'));
  if (path === 'backdrop') root.dispatchEvent(ev('click'));
  if (path === 'enter') doc.dispatchEvent(ev('keydown', 'Enter'));
  if (path === 're-confirm') CM.confirm({ title: 'other' });
  if (path === 're-prompt') CM.prompt({ title: 'other' });
  if (path === 're-choose') CM.choose();
  return { value: await settle(p), root };
}

Deno.test('B1 choose() draws the dashboard\'s three choices and its wording', async () => {
  const { root } = await choose('none');
  const labels = [...root.querySelectorAll('button')].map((b) => b.textContent.trim());
  assertEquals(labels, ['Discard', 'Keep editing', 'Save changes']);
  assert(root.textContent.includes('Unsaved changes') && root.textContent.includes('You have unsaved changes. What would you like to do?'));
});

Deno.test('B2 explicit Save and Discard resolve so; Enter on the focused Save saves', async () => {
  assertEquals((await choose('save')).value, 'save');
  assertEquals((await choose('discard')).value, 'discard');
  assertEquals((await choose('enter')).value, 'save');
});

Deno.test('B3 everything else is KEEP: its Keep button, Esc, its own backdrop', async () => {
  for (const p of ['keep', 'escape', 'backdrop']) assertEquals((await choose(p)).value, 'keep', p);
});

Deno.test('B4 RE-ENTRANT: confirm(), prompt() or choose() opening over a pending choose() resolves it KEEP, never discard', async () => {
  for (const p of ['re-confirm', 're-prompt', 're-choose']) assertEquals((await choose(p)).value, 'keep', p);
});

// ── C: OptionsModal ───────────────────────────────────────────────────────────────────────────────────────────────
function loadOptions(choice: string | null) {
  const log = { prompts: 0, writes: [] as unknown[] };
  let pending: ((v: string) => void) | null = null;
  const ConfirmModal = { choose: () => { log.prompts++; return choice === null ? new Promise<string>((r) => { pending = r; }) : Promise.resolve(choice); } };
  const App = { renderPage() {} };
  const DashieAuth = { patchUserSettings: (p: unknown) => { log.writes.push(p); return Promise.resolve(); } };
  const Toast = { error() {}, friendly: () => 'x' };
  // deno-lint-ignore no-explicit-any
  const OM = new Function('ConfirmModal', 'App', 'DashieAuth', 'Toast', `${read(`${JS}components/options-modal.js`)}\n;return OptionsModal;`)(ConfirmModal, App, DashieAuth, Toast) as any;
  OM.open({ chores: { participants: ['a', 'b'] }, rewards: { enabled: true } }, [{ id: 'a' }, { id: 'b' }], () => {});
  return { OM, log, resolve: (v: string) => pending?.(v) };
}
const backdrop = (OM: { _onBackdrop: (e: unknown) => unknown }) => { const t = {}; return OM._onBackdrop({ target: t, currentTarget: t }); };
const tick = () => new Promise((r) => setTimeout(r, 0));

Deno.test('C1 Options, UNCHANGED: ✕, backdrop and Cancel all close at once with no prompt', async () => {
  for (const how of ['x', 'backdrop', 'cancel']) {
    const { OM, log } = loadOptions('discard');
    if (how === 'x') await OM._requestClose(); else if (how === 'backdrop') await backdrop(OM); else OM.close();
    assertEquals([OM._open, log.prompts], [false, 0], how);
  }
});

Deno.test('C2 Options, CHANGED: ✕ and backdrop PROMPT; Keep leaves it open with the edit intact and nothing written', async () => {
  for (const how of ['x', 'backdrop']) {
    const { OM, log } = loadOptions('keep');
    OM._form.rewardsEnabled = false;
    if (how === 'x') await OM._requestClose(); else await backdrop(OM); await tick();
    assertEquals([OM._open, OM._form?.rewardsEnabled, log.prompts, log.writes.length], [true, false, 1, 0], how);
  }
});

Deno.test('C3 Options, CHANGED: Discard closes and writes nothing; Save writes ONLY the change and closes', async () => {
  const d = loadOptions('discard');
  d.OM._form.rewardsEnabled = false;
  await d.OM._requestClose(); await tick();
  assertEquals([d.OM._open, d.log.writes.length], [false, 0]);
  const s = loadOptions('save');
  s.OM._form.rewardsEnabled = false;
  await s.OM._requestClose(); await tick(); await tick();
  assertEquals([s.OM._open, s.log.writes], [false, [{ rewards: { enabled: false } }]]);
});

Deno.test('C4 Options, CHANGED: Cancel does NOT prompt — it is the explicit discard (John (a))', () => {
  const { OM, log } = loadOptions('keep');
  OM._form.rewardsEnabled = false;
  OM.close();
  assertEquals([OM._open, log.prompts, log.writes.length], [false, 0, 0]);
});

Deno.test('C5 Options: the same people in another order, or a toggle flipped back, is NOT a change (D-826 diff, not JSON)', async () => {
  const { OM, log } = loadOptions('keep');
  OM._form.participants = ['b', 'a'];
  OM._form.rewardsEnabled = false; OM._form.rewardsEnabled = true;
  assert(JSON.stringify(OM._form) !== JSON.stringify(OM._opened), 'CONTROL: a raw JSON compare WOULD call this dirty — else this leg proves nothing');
  await OM._requestClose();
  assertEquals([OM._open, log.prompts], [false, 0]);
});

Deno.test('C6 Options: the markup wires ✕ to the prompt and Cancel straight to close', () => {
  const { OM } = loadOptions('keep');
  const html = OM.render();
  assert(html.includes('class="modal-close" onclick="OptionsModal._requestClose()"'), '✕ not wired to _requestClose');
  assert(/onclick="OptionsModal\.close\(\)"[^>]*>Cancel</.test(html), 'Cancel not wired straight to close()');
  assert(html.includes('onclick="OptionsModal._onBackdrop(event)"'), 'backdrop handler not wired');
});

Deno.test('C7 Options: closed while the prompt was up ⇒ the late answer does nothing', async () => {
  const { OM, log, resolve } = loadOptions(null);
  OM._form.rewardsEnabled = false;
  const pending = OM._requestClose();
  OM.close();
  resolve('save');
  await pending; await tick();
  assertEquals([OM._open, log.writes.length], [false, 0]);
});

// ── D: VoiceAiFreeform ────────────────────────────────────────────────────────────────────────────────────────────
function loadFreeform(choice: string) {
  const log = { prompts: 0, saves: [] as unknown[] };
  const ConfirmModal = { choose: () => { log.prompts++; return Promise.resolve(choice); } };
  const App = { renderPage() {} };
  const VoiceAiPage = { _defaults: { 'ai.freeformPrompt': 'Be brief.' }, saveDefault: (k: string, v: string) => { log.saves.push([k, v]); return Promise.resolve(); }, _escape: (s: string) => s };
  const window = { FreeformPrompt: { seed: () => 'seed' } } as Record<string, unknown>;
  // deno-lint-ignore no-explicit-any
  const FF = new Function('ConfirmModal', 'App', 'VoiceAiPage', 'window', 'DashieAuth', `${read(`${JS}pages/voice-ai-freeform.js`)}\n;return VoiceAiFreeform;`)(ConfirmModal, App, VoiceAiPage, window, {}) as any;
  FF.open();
  return { FF, log };
}
const ffBackdrop = (FF: { _maybeCloseBackdrop: (e: unknown) => unknown }) => { const t = {}; return FF._maybeCloseBackdrop({ target: t, currentTarget: t }); };

Deno.test('D1 Freeform, UNCHANGED: ✕ and backdrop close at once, no prompt', async () => {
  for (const how of ['x', 'backdrop']) {
    const { FF, log } = loadFreeform('keep');
    if (how === 'x') await FF._requestClose(); else await ffBackdrop(FF);
    assertEquals([FF._open, log.prompts], [null, 0], how);
  }
});

Deno.test('D2 Freeform: typed then typed BACK is not a change, even though its own `dirty` flag latched', async () => {
  const { FF, log } = loadFreeform('keep');
  FF.set('Be brief!'); FF.set('Be brief.');
  assert(FF._open.dirty === true, 'CONTROL: the latched flag WOULD call this dirty — else this leg proves nothing');
  await FF._requestClose();
  assertEquals([FF._open, log.prompts], [null, 0]);
});

Deno.test('D3 Freeform, CHANGED: ✕ and backdrop PROMPT; Keep leaves the text in place and saves nothing', async () => {
  for (const how of ['x', 'backdrop']) {
    const { FF, log } = loadFreeform('keep');
    FF.set('A long prompt.');
    if (how === 'x') await FF._requestClose(); else await ffBackdrop(FF); await tick();
    assertEquals([FF._open?.prompt, log.prompts, log.saves.length], ['A long prompt.', 1, 0], how);
  }
});

Deno.test('D4 Freeform, CHANGED: Discard closes and saves nothing; Save stores the text and closes', async () => {
  const d = loadFreeform('discard');
  d.FF.set('A long prompt.');
  await d.FF._requestClose(); await tick();
  assertEquals([d.FF._open, d.log.saves.length], [null, 0]);
  const s = loadFreeform('save');
  s.FF.set('A long prompt.');
  await s.FF._requestClose(); await tick(); await tick();
  assertEquals([s.FF._open, s.log.saves], [null, [['ai.freeformPrompt', 'A long prompt.']]]);
});

Deno.test('D5 Freeform: the ✕ in the markup is wired to the prompt', () => {
  const src = read(`${JS}pages/voice-ai-freeform.js`);
  assert(src.includes('onclick="VoiceAiFreeform._requestClose()" aria-label="Close">✕'), '✕ not wired to _requestClose');
  assert(!/VoiceAiFreeform\.close\(\)/.test(src), 'something in the editor still calls close() directly from markup');
});

// ── E: cache skew (found 12-18 by the staging pre-cut probe) ─────────────────────────────────────────────────────
// The three files load under HAND-SET per-file ?v= stamps in index.html (the vendor stamp covers only the delta
// block). Change a file's bytes without moving its stamp and Cloudflare's edge + the browser cache can pair a NEW
// options-modal.js with an OLD confirm-modal.js — where ConfirmModal.choose does not exist. E1 makes the stamps move;
// E2/E3 make the skewed pairing degrade to the old close with a loud DROP instead of a dead ✕.
const INDEX = 'dashie-ha/frontend/console/index.html';
// The index as SERVED just before D-866 (origin/main then). NOT GOLDEN_BASE: at 4cb54fb voice-ai-freeform.js had no tag
// yet, so comparing against it red E1 for 'tag not found' — an instrument red, caught 12-18.
const PRE_D866 = 'dff11c8';
const D866_FILES = ['js/components/options-modal.js', 'js/components/confirm-modal.js', 'js/pages/voice-ai-freeform.js'];
const stampOf = (html: string, f: string) => html.match(new RegExp(`src="${f.replace(/[.]/g, '\\.')}\\?v=([^"]+)"`))?.[1] ?? null;

Deno.test('E1 each D-866 file\'s ?v= stamp has MOVED since the golden base (else caches pair old and new)', async () => {
  const before = await gitShow(PRE_D866, INDEX);
  const now = read(INDEX);
  const rows = D866_FILES.map((f) => ({ f, before: stampOf(before, f), now: stampOf(now, f) }));
  assert(rows.every((r) => r.before && r.now), `a tag was not found: ${JSON.stringify(rows)}`);
  const unmoved = rows.filter((r) => r.before === r.now).map((r) => `${r.f}?v=${r.now}`);
  assertEquals(unmoved, [], 'content changed under an unchanged URL');
});

async function withWarn<T>(fn: () => Promise<T>) {
  const warns: string[] = []; const orig = console.warn;
  console.warn = (...a: unknown[]) => { warns.push(a.join(' ')); };
  try { return { value: await fn(), warns }; } finally { console.warn = orig; }
}

Deno.test('E2 Options, SKEWED (stale confirm-modal without choose): a dirty ✕ still closes, and says so loudly', async () => {
  const stale = new Function('ConfirmModal', 'App', 'DashieAuth', 'Toast', `${read(`${JS}components/options-modal.js`)}\n;return OptionsModal;`)({ confirm() {} }, { renderPage() {} }, {}, {}) as any;
  stale.open({ rewards: { enabled: true } }, [], () => {});
  stale._form.rewardsEnabled = false;
  const { warns } = await withWarn(async () => { await stale._requestClose(); });
  assertEquals(stale._open, false, 'a dirty ✕ did not close when choose() is missing');
  assert(warns.some((w) => w.includes('DROP: UNSAVED_PROMPT')), `no DROP warning: ${JSON.stringify(warns)}`);
});

Deno.test('E3 Freeform, SKEWED: a dirty ✕ still closes, and says so loudly', async () => {
  const VoiceAiPage = { _defaults: { 'ai.freeformPrompt': 'x' }, saveDefault: () => Promise.resolve(), _escape: (s: string) => s };
  const FF = new Function('ConfirmModal', 'App', 'VoiceAiPage', 'window', 'DashieAuth', `${read(`${JS}pages/voice-ai-freeform.js`)}\n;return VoiceAiFreeform;`)({ confirm() {} }, { renderPage() {} }, VoiceAiPage, { FreeformPrompt: { seed: () => '' } }, {}) as any;
  FF.open(); FF.set('changed');
  const { warns } = await withWarn(async () => { await FF._requestClose(); });
  assertEquals(FF._open, null, 'a dirty ✕ did not close when choose() is missing');
  assert(warns.some((w) => w.includes('DROP: UNSAVED_PROMPT')), `no DROP warning: ${JSON.stringify(warns)}`);
});
