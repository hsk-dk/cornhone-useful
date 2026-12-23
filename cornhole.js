import { toast, confirmDialog } from './useful.js';

const $ = (id) => document.getElementById(id);

/** Small DOM helper: element with class and text. */
function h(tag, className, text) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
}

// ── PWA: Service worker registration ─────────────────────────────────────────
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

// ── PWA: Canvas icon (fallback for apple-touch-icon / favicon) ────────────────
// Colours come from the useful-design tokens, so the icon follows the design.
(function () {
  const css = getComputedStyle(document.documentElement);
  const action = css.getPropertyValue('--color-action-strong').trim() || '#446ea8';
  const c = document.createElement('canvas'); c.width = c.height = 192;
  const x = c.getContext('2d');
  x.fillStyle = action; x.beginPath(); x.roundRect(0, 0, 192, 192, 36); x.fill();
  x.fillStyle = 'rgba(255,255,255,.18)'; x.beginPath(); x.roundRect(16, 16, 160, 160, 24); x.fill();
  x.fillStyle = '#fff'; x.beginPath(); x.arc(96, 96, 30, 0, Math.PI * 2); x.fill();
  x.fillStyle = action; x.beginPath(); x.arc(96, 96, 18, 0, Math.PI * 2); x.fill();
  x.strokeStyle = 'rgba(255,255,255,.8)'; x.lineWidth = 4; x.beginPath(); x.arc(96, 96, 48, 0, Math.PI * 2); x.stroke();
  const icon = c.toDataURL('image/png');
  ['apple-touch-icon', 'icon'].forEach((r) => {
    const l = document.createElement('link'); l.rel = r; l.href = icon; document.head.appendChild(l);
  });
})();

// ── Offline banner ────────────────────────────────────────────────────────────
function updOnline() { $('offlineBanner').hidden = navigator.onLine; }
window.addEventListener('online', updOnline);
window.addEventListener('offline', updOnline);
updOnline();

// ── iOS install hint ──────────────────────────────────────────────────────────
if (/iphone|ipad|ipod/i.test(navigator.userAgent) && !window.navigator.standalone && !localStorage.getItem('ch-hint')) {
  setTimeout(() => { $('installHint').hidden = false; }, 2500);
}
$('dismissHintBtn').addEventListener('click', () => {
  $('installHint').hidden = true;
  localStorage.setItem('ch-hint', '1');
});

// ── State ─────────────────────────────────────────────────────────────────────
let scores = [0, 0], inp = [0, 0], round = 1, exactMode = true, history = [], gameOver = false;
let firstStarter = 0; // which team (0 or 1) starts round 1 — rounds alternate from here
// bagState[team][bag]: 0 = empty, 1 = board (1pt), 3 = hole (3pt)
let bagState = [[0, 0, 0, 0], [0, 0, 0, 0]];
const BAG_CYCLE = [0, 1, 3]; // empty → board → hole → empty

// Each history entry: { round, raw0, raw1, n0, n1, preScores, bust0, bust1, starter }

const teamName = (i) => $('name' + i).value.trim() || 'Hold ' + (i + 1);

/** Starter is derived from the round number, so edit and delete can never leave it out of step. */
function starterForRound(r) {
  return (firstStarter + (r - 1)) % 2;
}

function save() {
  try {
    localStorage.setItem('ch-state', JSON.stringify({
      scores, round, exactMode, history, gameOver, firstStarter, bagState,
      names: [$('name0').value, $('name1').value]
    }));
  } catch (e) {}
}

function load() {
  try {
    const raw = localStorage.getItem('ch-state'); if (!raw) return;
    const s = JSON.parse(raw);
    scores = s.scores || [0, 0]; round = s.round || 1;
    exactMode = s.exactMode !== undefined ? s.exactMode : true;
    history = s.history || []; gameOver = s.gameOver || false;
    firstStarter = s.firstStarter !== undefined ? s.firstStarter : 0;
    if (Array.isArray(s.bagState) && s.bagState.length === 2 && s.bagState.every((t) => Array.isArray(t) && t.length === 4)) {
      bagState = s.bagState;
    }
    if (s.names) {
      $('name0').value = s.names[0] || 'Hold 1';
      $('name1').value = s.names[1] || 'Hold 2';
    }
    applyModeUi();
  } catch (e) {}
}

// ── Labels and names ──────────────────────────────────────────────────────────
function syncLabels() {
  for (let i = 0; i < 2; i++) {
    $('inputLabel' + i).textContent = teamName(i);
    $('editLabel' + i).textContent = teamName(i);
  }
  renderStarter();
  renderBags();
  renderHistory();
}
for (const i of [0, 1]) {
  $('name' + i).addEventListener('input', () => { syncLabels(); save(); });
  $('name' + i).addEventListener('keydown', (e) => { if (e.key === 'Enter') e.target.blur(); });
}

// ── Starter indicator ─────────────────────────────────────────────────────────
function renderStarter() {
  const s = starterForRound(round);
  $('starterText').textContent = teamName(s) + ' starter';
  $('starterChip0').hidden = s !== 0;
  $('starterChip1').hidden = s !== 1;
  $('starterBtn').disabled = gameOver;
}

function toggleStarter() {
  if (gameOver) return;
  // Starter alternates strictly, so flipping firstStarter changes who starts this round
  // and every round after it. That is what a wrong tap at the start needs.
  firstStarter = 1 - firstStarter;
  renderStarter(); renderHistory(); save();
}
$('starterBtn').addEventListener('click', toggleStarter);

// ── Mode ──────────────────────────────────────────────────────────────────────
function applyModeUi() {
  document.querySelectorAll('input[name="mode"]').forEach((r) => { r.checked = (r.value === 'exact') === exactMode; });
  $('modeInfo').textContent = exactMode
    ? 'Vinder ved præcis 21 — bust sender dig tilbage til 15'
    : 'Vinder ved 21 eller derover';
}
document.querySelectorAll('input[name="mode"]').forEach((r) => {
  r.addEventListener('change', () => {
    if (!r.checked) return;
    exactMode = r.value === 'exact';
    applyModeUi(); renderBoards(); save();
  });
});

// ── Bag tapper ────────────────────────────────────────────────────────────────
const BAG_TEXT = {
  0: { pts: '0', label: 'Tom', say: 'tom' },
  1: { pts: '1', label: 'Bræt', say: 'på brættet, 1 point' },
  3: { pts: '3', label: 'Hul', say: 'i hullet, 3 point' }
};

function renderBags() {
  for (let t = 0; t < 2; t++) {
    let total = 0;
    document.querySelectorAll(`.ch-bag[data-team="${t}"]`).forEach((btn, i) => {
      const v = bagState[t][i];
      total += v;
      btn.dataset.state = v;
      btn.disabled = gameOver;
      btn.replaceChildren(h('span', 'ch-bag__pts', BAG_TEXT[v].pts), h('span', 'ch-bag__label', BAG_TEXT[v].label));
      btn.setAttribute('aria-label', `${teamName(t)}, pose ${i + 1}: ${BAG_TEXT[v].say}`);
    });
    inp[t] = total;
    $('bagPreview' + t).textContent = total + ' point';
  }
  const net0 = Math.max(0, inp[0] - inp[1]);
  const net1 = Math.max(0, inp[1] - inp[0]);
  const netEl = $('bagNetPreview');
  if (inp[0] === 0 && inp[1] === 0) {
    netEl.textContent = '';
  } else if (net0 === 0 && net1 === 0) {
    netEl.textContent = 'Udligner — 0 net til begge';
  } else {
    const parts = [];
    if (net0 > 0) parts.push(`${teamName(0)} +${net0}`);
    if (net1 > 0) parts.push(`${teamName(1)} +${net1}`);
    netEl.textContent = 'Net: ' + parts.join(' · ');
  }
}

function tapBag(team, bag) {
  if (gameOver) return;
  if (navigator.vibrate) navigator.vibrate(8);
  const idx = BAG_CYCLE.indexOf(bagState[team][bag]);
  bagState[team][bag] = BAG_CYCLE[(idx + 1) % BAG_CYCLE.length];
  renderBags(); updateAbortBtn(); save();
}
document.querySelectorAll('.ch-bag').forEach((btn) => {
  btn.addEventListener('click', () => tapBag(+btn.dataset.team, +btn.dataset.bag));
});

function resetBags() {
  bagState = [[0, 0, 0, 0], [0, 0, 0, 0]];
  inp = [0, 0];
  renderBags();
}

// ── Game logic ────────────────────────────────────────────────────────────────
function applyRound(raw0, raw1, preScores) {
  const n0 = Math.max(0, raw0 - raw1), n1 = Math.max(0, raw1 - raw0);
  let s0 = preScores[0] + n0, s1 = preScores[1] + n1;
  let bust0 = false, bust1 = false;
  if (exactMode) {
    if (s0 > 21) { s0 = 15; bust0 = true; }
    if (s1 > 21) { s1 = 15; bust1 = true; }
  }
  return { n0, n1, s0, s1, bust0, bust1 };
}

function addRound() {
  if (gameOver) return;
  if (navigator.vibrate) navigator.vibrate(10);
  const raw0 = inp[0], raw1 = inp[1];
  const pre = [...scores];
  const { n0, n1, s0, s1, bust0, bust1 } = applyRound(raw0, raw1, pre);
  history.push({ round, raw0, raw1, n0, n1, preScores: pre, bust0, bust1, starter: starterForRound(round) });
  scores = [s0, s1]; round++;
  resetBags();
  renderAll(); save(); checkWin();
}

function winnerIndex() {
  if (exactMode) {
    if (scores[0] === 21) return 0;
    if (scores[1] === 21) return 1;
    return -1;
  }
  if (scores[0] >= 21 && scores[1] >= 21) return scores[0] >= scores[1] ? 0 : 1;
  if (scores[0] >= 21) return 0;
  if (scores[1] >= 21) return 1;
  return -1;
}

let shownScores = [null, null];

function renderBoards() {
  const leading = scores[0] === scores[1] ? -1 : (scores[0] > scores[1] ? 0 : 1);
  const w = winnerIndex();
  const last = history[history.length - 1];
  for (let i = 0; i < 2; i++) {
    const num = $('score' + i);
    num.textContent = scores[i];
    // Confirm a change once (D16); never on first render or when nothing changed.
    if (shownScores[i] !== null && shownScores[i] !== scores[i]) {
      num.classList.remove('is-changed'); void num.offsetWidth; num.classList.add('is-changed');
    }
    shownScores[i] = scores[i];

    const card = $('board' + i);
    card.classList.toggle('is-winning', w === i);
    card.classList.toggle('is-leading', w < 0 && leading === i && scores[i] > 0);

    // Status always carries text and a shape, never colour alone (D11).
    const bust = last && (i === 0 ? last.bust0 : last.bust1);
    const status = $('status' + i);
    status.replaceChildren();
    if (w === i) status.append(h('span', 'u-chip u-chip--good', '★ Vinder'));
    else if (bust) status.append(h('span', 'u-chip u-chip--bad', '▼ Bust → 15'));
    else if (w < 0 && leading === i && scores[i] > 0) status.append(h('span', 'u-chip u-chip--good', '▲ Leder'));
  }
  $('roundNum').textContent = round;
}

function renderHistory() {
  const host = $('historyList');
  host.replaceChildren();
  if (!history.length) {
    const empty = h('div', 'u-empty');
    empty.append(h('p', 'u-empty__title', 'Ingen runder endnu.'), h('span', '', 'Registrér den første runde ovenfor.'));
    host.append(empty);
    return;
  }

  const table = h('table', 'u-table');
  table.append(h('caption', 'u-visually-hidden', 'Runder, nyeste først'));
  const headRow = h('tr');
  [['Runde', ''], [teamName(0), 'u-num'], [teamName(1), 'u-num'], ['Handling', 'u-visually-hidden']].forEach(([text, cls]) => {
    const th = h('th', cls, text); th.scope = 'col'; headRow.append(th);
  });
  const thead = h('thead');
  thead.append(headRow);
  table.append(thead);

  const body = h('tbody');
  [...history].reverse().forEach((row, idx) => {
    const tr = h('tr');
    tr.append(h('td', 'u-num', 'R' + row.round));
    [0, 1].forEach((t) => {
      const n = t === 0 ? row.n0 : row.n1;
      const bust = t === 0 ? row.bust0 : row.bust1;
      const td = h('td', 'u-num');
      td.append(h('span', 'ch-pts' + (n > 0 ? '' : ' ch-pts--zero'), '+' + n));
      if (row.starter === t) {
        const mark = h('span', 'ch-start');
        mark.append(h('span', '', '●'), h('span', 'u-visually-hidden', ' startede'));
        td.append(mark);
      }
      if (bust) td.append(h('span', 'ch-bust', 'bust'));
      tr.append(td);
    });
    const act = h('td');
    if (idx === 0) {
      const b = h('button', 'u-btn u-btn--secondary', 'Ret');
      b.type = 'button';
      b.setAttribute('aria-label', `Ret runde ${row.round}`);
      b.addEventListener('click', showEdit);
      act.append(b);
    }
    tr.append(act);
    body.append(tr);
  });
  table.append(body);
  host.append(table, h('p', 'ch-legend', '● = startede runden'));
}

// ── Win ───────────────────────────────────────────────────────────────────────
function tile(label, value, opts = {}) {
  const t = h('div', 'u-tile' + (opts.wide ? ' u-tile--wide' : ''));
  t.append(h('span', 'u-tile__label', label), h('span', 'u-tile__value u-num' + (opts.lead ? ' u-tile__value--lead' : ''), String(value)));
  return t;
}

function checkWin() {
  const w = winnerIndex();
  if (w < 0) { gameOver = false; renderAll(); save(); return; }

  gameOver = true;
  renderAll();
  $('winTitle').textContent = teamName(w) + ' vinder!';
  $('winSub').textContent = scores[w] + ' point efter ' + history.length + ' runder';

  const name0 = teamName(0), name1 = teamName(1);
  const tot = (k) => history.reduce((s, r) => s + r[k], 0);
  const best = (k) => history.reduce((m, r) => Math.max(m, r[k]), 0);
  const scoring = (k) => history.filter((r) => r[k] > 0).length;
  const busts = (k) => history.filter((r) => r[k]).length;
  const bestRound = history.reduce((b, r) => {
    const t = r.n0 + r.n1; return t > b.t ? { t, r: r.round } : b;
  }, { t: -1, r: 0 });

  const grid = $('statsGrid');
  grid.replaceChildren(
    tile(`${name0} · Samlede point`, tot('n0'), { lead: w === 0 }),
    tile(`${name1} · Samlede point`, tot('n1'), { lead: w === 1 }),
    tile(`${name0} · Bedste runde`, best('n0')),
    tile(`${name1} · Bedste runde`, best('n1')),
    tile(`${name0} · Scoringsrunder`, scoring('n0')),
    tile(`${name1} · Scoringsrunder`, scoring('n1'))
  );
  if (exactMode) {
    grid.append(tile(`${name0} · Busts`, busts('bust0')), tile(`${name1} · Busts`, busts('bust1')));
  }
  if (bestRound.t >= 0) grid.append(tile('Mest aktive runde', `R${bestRound.r} (${bestRound.t} net-point)`, { wide: true }));

  const dlg = $('winDialog');
  if (!dlg.open) { dlg.returnValue = ''; dlg.showModal(); }
  save();
}

$('winDialog').addEventListener('close', () => {
  const v = $('winDialog').returnValue;
  if (v === 'new') newGame();
  else if (v === 'undo') deleteLastRound();
  // Escape leaves the finished game on screen; the main button then reads "Ny kamp".
});

function newGame() {
  scores = [0, 0]; inp = [0, 0]; round = 1; history = []; gameOver = false; firstStarter = 0;
  shownScores = [null, null];
  resetBags();
  renderAll();
  localStorage.removeItem('ch-state');
}

function updateAbortBtn() {
  const touched = bagState.some((t) => t.some((v) => v > 0));
  const show = (round > 1 || scores[0] > 0 || scores[1] > 0 || touched) && !gameOver;
  $('abortBtn').hidden = !show;
}

function renderAll() {
  renderBoards(); renderHistory(); renderStarter(); renderBags(); updateAbortBtn();
  $('addRoundBtn').textContent = gameOver ? 'Ny kamp' : 'Registrér runde';
}

// ── Abort (cannot be undone, so it asks, D34) ─────────────────────────────────
async function abortGame() {
  const ok = await confirmDialog({
    title: 'Afbryd spillet?',
    body: 'Alle point og runder nulstilles. Det kan ikke fortrydes.',
    confirm: 'Afbryd spillet',
    cancel: 'Fortsæt',
    danger: true
  });
  if (ok) newGame();
}

// ── Edit and delete last round ────────────────────────────────────────────────
let editInp = [0, 0];

function showEdit() {
  if (!history.length) return;
  const r = history[history.length - 1];
  editInp = [r.raw0, r.raw1];
  $('editVal0').textContent = editInp[0];
  $('editVal1').textContent = editInp[1];
  $('editSheetSub').textContent = 'Runde ' + r.round + ' — ændr de kastede point';
  syncLabels();
  const dlg = $('editDialog');
  dlg.returnValue = '';
  dlg.showModal();
}

function editChange(t, d) {
  editInp[t] = Math.max(0, editInp[t] + d);
  $('editVal' + t).textContent = editInp[t];
}

function saveEdit() {
  if (!history.length) return;
  const r = history[history.length - 1];
  const { n0, n1, s0, s1, bust0, bust1 } = applyRound(editInp[0], editInp[1], r.preScores);
  r.raw0 = editInp[0]; r.raw1 = editInp[1]; r.n0 = n0; r.n1 = n1; r.bust0 = bust0; r.bust1 = bust1;
  scores = [s0, s1];
  gameOver = false;
  renderAll(); save(); checkWin();
}

$('editDialog').addEventListener('close', () => {
  const v = $('editDialog').returnValue;
  if (v === 'save') saveEdit();
  else if (v === 'delete') deleteLastRound();
});

function snapshot() {
  return JSON.parse(JSON.stringify({ scores, round, history, firstStarter }));
}

function restore(s) {
  scores = s.scores; round = s.round; history = s.history; firstStarter = s.firstStarter;
  gameOver = false;
  renderAll(); save(); checkWin();
}

/** Deleting can be undone, so it just does it and offers Fortryd (D34). */
function deleteLastRound() {
  if (!history.length) return;
  const before = snapshot();
  const r = history.pop();
  scores = [...r.preScores];
  round = r.round;
  gameOver = false;
  renderAll(); save();
  toast(`Runde ${r.round} er slettet.`, { action: 'Fortryd', onAction: () => restore(before) });
}

// ── Event listeners ───────────────────────────────────────────────────────────
$('abortBtn').addEventListener('click', abortGame);
$('addRoundBtn').addEventListener('click', () => { if (gameOver) newGame(); else addRound(); });
$('editMinus0').addEventListener('click', () => editChange(0, -1));
$('editPlus0').addEventListener('click', () => editChange(0, 1));
$('editMinus1').addEventListener('click', () => editChange(1, -1));
$('editPlus1').addEventListener('click', () => editChange(1, 1));

// ── Boot ──────────────────────────────────────────────────────────────────────
load();
syncLabels();
renderAll();
if (gameOver) checkWin();
