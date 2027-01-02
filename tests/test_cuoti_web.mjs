import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const root = path.resolve(__dirname, '..');
const require = createRequire(import.meta.url);

const core = require(path.join(root, 'js', 'core.js'));
const sandbox = { window: {}, Date, Math, Object, Array, Number, String, JSON };
vm.runInNewContext(fs.readFileSync(path.join(root, 'js', 'fsrs.js'), 'utf8'), sandbox, { filename: 'js/fsrs.js' });
const fsrs = sandbox.window.CuotiFSRS;

function read(rel) {
  return fs.readFileSync(path.join(root, rel), 'utf8');
}

// 1. core.js: applyReview classic mastery & reset
{
  const q = {
    id: '20261229-01-01',
    module: '言语理解',
    question_text: '测试题干',
    correct_answer: 'A',
    status: '待二刷',
    interval_index: 0,
    consecutive_correct: 0,
    review_count: 0,
    review_history: []
  };
  core.applyReview(q, 'correct', '2026-12-29', 30);
  assert.equal(q.status, '待二刷');
  assert.equal(q.consecutive_correct, 1);
  assert.equal(q.review_history.at(-1).elapsed_sec, 30);

  core.applyReview(q, 'correct', q.next_review, 20);
  assert.equal(q.status, '已掌握');
  assert.equal(q.consecutive_correct, 2);

  core.applyReview(q, 'incorrect', '2027-01-10', 45);
  assert.equal(q.status, '待二刷');
  assert.equal(q.consecutive_correct, 0);
  assert.equal(q.interval_index, 0);
  assert.equal(q.review_history.at(-1).elapsed_sec, 45);
}

// 2. core.js: relativeLabel guards & rounding
{
  assert.equal(core.relativeLabel('', '2026-12-29'), '未排期');
  assert.equal(core.relativeLabel('not-a-date', '2026-12-29'), '未排期');
  assert.equal(core.relativeLabel('2026-12-29', '2026-12-29'), '今天');
  assert.equal(core.relativeLabel('2026-12-30', '2026-12-29'), '明天');
  assert.equal(core.relativeLabel('2026-12-27', '2026-12-29'), '逾期 2 天');
  // DST-safe rounding check across spring/fall boundaries
  assert.equal(core.relativeLabel('2026-03-10', '2026-03-07'), '3 天后');
}

// 3. core.js: normalizeQuestion preserves fsrs, imgs, u
{
  const norm = core.normalizeQuestion({
    id: '20261229-02-02',
    module: '资料分析',
    question_text: '同比增速是多少？',
    correct_answer: 'B',
    fsrs: { s: 2.4, d: 4.93, last: '2026-12-28' },
    imgs: { 'img-1': 'space/img-1.jpg' },
    u: 1798500000000
  });
  assert.ok(norm);
  assert.deepEqual(norm.fsrs, { s: 2.4, d: 4.93, last: '2026-12-28' });
  assert.deepEqual(norm.imgs, { 'img-1': 'space/img-1.jpg' });
  assert.equal(norm.u, 1798500000000);
}

// 4. fsrs.js sanity check
{
  const q = { id: 'fsrs-1', status: '待二刷', interval_index: 0, consecutive_correct: 0, review_count: 0, review_history: [] };
  const r = fsrs.apply(q, 3, '2026-12-29', 40);
  assert.ok(r.interval_days >= 1);
  assert.equal(q.review_history.at(-1).elapsed_sec, 40);
}

// 5. sw.js version & network-first JS/CSS rules
{
  const sw = read('sw.js');
  assert.match(sw, /const CACHE = 'cuoti-2027-01-02-v15'/);
  assert.match(sw, /req\.destination === 'script' \|\| req\.destination === 'style'/);
  assert.match(sw, /fetch\(req\)\.then\(\(res\) =>/);
}

// 6. sync.js security & correctness invariants
{
  const sync = read('js/sync.js');
  assert.ok(!sync.includes('postgres_changes'), 'sync.js must not subscribe to dead postgres_changes');
  assert.ok(!sync.includes('getPublicUrl'), 'sync.js must use private bucket download() instead of getPublicUrl()');
  assert.match(sync, /\.download\(remotePath\)/);
  assert.match(sync, /TOMBSTONE_KEY/);
  assert.match(sync, /manualDisconnect/);
  assert.ok(!sync.includes('Object.assign(local, q,'), 'applyRow must replace object rather than resurrecting cleared fields via Object.assign(local, q)');
  assert.match(sync, /const nextQ = Object\.assign\(\{\}, q, \{ u: ru \}\)/);
}

// 7. index.html version & swUpdateBar
{
  const html = read('index.html');
  assert.match(html, /id="appVer">v1\.2\.13</);
  assert.match(html, /id="swUpdateBar"/);
}

// 8. app.js ink ergonomics: next question auto-switches to pen, eraser returns to pen after erasing
{
  const app = read('js/app.js');
  assert.match(app, /function setInkActive\(on, initialTool\)/);
  assert.match(app, /else renderReview\(\{ autoPen: true \}\);/);
  assert.match(app, /switchSetSub\(set\.subPos \+ 1, \{ autoPen: true \}\)/);
  assert.match(app, /switchSetSub\(session\.activeSet\.subPos \+ 1, \{ autoPen: true \}\)/);
  assert.match(app, /if \(ink\.active && autoPen && !set\.submitted\) \{\s*inkSetTool\('pen'\);/);
  assert.match(app, /const erased = !!ink\.gestureChanged;[\s\S]*?if \(erased\) inkSetTool\('pen'\);/);
}

// 9. iOS viewport zoom guard & ink touch state machine hardening
{
  const html = read('index.html');
  const css = read('styles.css');
  const app = read('js/app.js');
  assert.match(html, /maximum-scale=1,\s*minimum-scale=1,\s*user-scalable=no/);
  assert.match(html, /id="zoomResetBtn"/);
  assert.match(css, /touch-action:\s*manipulation/);
  assert.match(css, /touch-action:\s*pan-y/);
  assert.match(css, /\.zoom-reset-btn/);
  assert.match(css, /@supports \(-webkit-touch-callout: none\)/);
  assert.match(app, /function wireIosZoomGuard\(/);
  assert.match(app, /gesturestart/);
  assert.match(app, /function resetViewportZoom\(/);
  assert.match(app, /function syncZoomResetBtn\(/);
  assert.match(app, /touchIds/);
  assert.match(app, /function countDirectTouches\(/);
  assert.match(app, /cv\.addEventListener\('touchend'/);
  assert.match(app, /ink\.onBlur/);
  assert.match(app, /ink\.onVis/);
}

// 10. iOS Apple Pencil vs finger auto-switch & listener cleanup
{
  const app = read('js/app.js');
  assert.match(app, /function inkIsUiControl\(/);
  assert.match(app, /function inkTapPassThrough\(/);
  assert.match(app, /ink\.onSheetTouchStart =/);
  assert.match(app, /ink\.onSheetPointerDown =/);
  assert.match(app, /ink\.onWinMove = inkMove;/);
  assert.match(app, /ink\.onWinUp = inkUp;/);
  assert.match(app, /ink\.onWinCancel = inkUp;/);
  assert.match(app, /const isCleanTap =/);
  assert.match(app, /inkSetTool\('pen', \{ silent: true \}\)/);
  assert.match(app, /inkSetTool\('hand', \{ silent: true \}\)/);
  assert.match(app, /sheetEl\.removeEventListener\('touchstart', ink\.onSheetTouchStart, true\)/);
  assert.match(app, /sheetEl\.removeEventListener\('pointerdown', ink\.onSheetPointerDown, true\)/);
  assert.match(app, /window\.removeEventListener\('pointermove', ink\.onWinMove\)/);
  assert.match(app, /window\.removeEventListener\('pointerup', ink\.onWinUp\)/);
  assert.match(app, /window\.removeEventListener\('pointercancel', ink\.onWinCancel\)/);
  assert.ok(!app.includes("cv.addEventListener('pointermove', inkMove);"), 'pointermove must be bound on window, not duplicated on cv');
  assert.ok(!app.includes("cv.addEventListener('pointerup', inkUp);"), 'pointerup must be bound on window, not duplicated on cv');
  assert.ok(!app.includes("cv.addEventListener('pointercancel', inkUp);"), 'pointercancel must be bound on window, not duplicated on cv');
}

// 11. iOS ink mode text selection & system callout prevention
{
  const css = read('styles.css');
  const app = read('js/app.js');
  assert.match(css, /\.exam-opt\s*\{[^}]*-webkit-user-select:\s*none;/);
  assert.match(css, /body\.ink-full-on,/);
  assert.match(css, /\.sheet-wrap\.ink-full \.sheet \*\s*\{/);
  assert.match(css, /-webkit-touch-callout:\s*none;/);
  assert.match(css, /-webkit-user-drag:\s*none;/);
  assert.match(app, /function inkIsEditable\(/);
  assert.match(app, /function inkClearSelection\(/);
  assert.match(app, /ink\.onSheetSelectStart =/);
  assert.match(app, /ink\.onSheetContextMenu =/);
  assert.match(app, /ink\.onSelChange =/);
  assert.match(app, /e\.target === cv && !allowZoomOut/);
  assert.match(app, /sheetEl\.removeEventListener\('selectstart', ink\.onSheetSelectStart, true\)/);
  assert.match(app, /sheetEl\.removeEventListener\('contextmenu', ink\.onSheetContextMenu, true\)/);
  assert.match(app, /document\.removeEventListener\('selectionchange', ink\.onSelChange\)/);
}

console.log('ALL WEB TESTS PASSED (11/11)');
