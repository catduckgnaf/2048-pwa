// UI glue: renders the board, handles input, persistence, theme and the
// service worker. All game rules live in game.js.

import { newGame, play, keepPlaying, isAwaitingWinChoice, SIZE } from './game.js';
import { createStorage } from './storage.js';

const SLIDE_MS = 110;
const MIN_SWIPE = 24; // px
const THEME_COLORS = { light: '#faf6ef', dark: '#1b1a1f' };

const $ = (id) => document.getElementById(id);
const els = {
  root: document.documentElement,
  score: $('score'),
  best: $('best'),
  gain: $('gain'),
  tiles: $('tiles'),
  board: $('board'),
  overlay: $('overlay'),
  overlayTitle: $('overlay-title'),
  overlayText: $('overlay-text'),
  overlayActions: $('overlay-actions'),
  newGame: $('new-game'),
  themeToggle: $('theme-toggle'),
  announce: $('announce'),
};

const storage = createStorage();
let state = storage.loadState() ?? newGame();
let best = Math.max(storage.loadBest(), 0);
let animTimer = null;
let overlayKind = null; // 'win' | 'over' | null

/* ---------- rendering ---------- */

function buildCells() {
  const holder = els.board.querySelector('.cells');
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      const cell = document.createElement('div');
      cell.className = 'cell';
      cell.style.setProperty('--r', r);
      cell.style.setProperty('--c', c);
      holder.appendChild(cell);
    }
  }
}

function makeTile(value, r, c, extraClass) {
  const el = document.createElement('div');
  el.className = 'tile' + (extraClass ? ` ${extraClass}` : '');
  el.dataset.v = value > 2048 ? 'super' : String(value);
  el.dataset.len = String(String(value).length);
  el.textContent = String(value);
  el.style.setProperty('--r', r);
  el.style.setProperty('--c', c);
  return el;
}

function renderBoard(spawned, mergedAt) {
  els.tiles.replaceChildren();
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      const value = state.board[r][c];
      if (!value) continue;
      let extra = '';
      if (spawned && spawned.r === r && spawned.c === c) extra = 'tile-new';
      else if (mergedAt && mergedAt.has(`${r},${c}`)) extra = 'tile-merged';
      els.tiles.appendChild(makeTile(value, r, c, extra));
    }
  }
}

function renderScores() {
  els.score.textContent = String(state.score);
  els.best.textContent = String(best);
}

function showGain(points) {
  if (!points) return;
  els.gain.textContent = `+${points}`;
  els.gain.classList.remove('show');
  void els.gain.offsetWidth; // restart the animation
  els.gain.classList.add('show');
}

/* ---------- overlay ---------- */

function addButton(label, onClick, primary) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'btn' + (primary ? ' btn-primary' : '');
  b.textContent = label;
  b.addEventListener('click', onClick);
  els.overlayActions.appendChild(b);
  return b;
}

function showOverlay(kind) {
  overlayKind = kind;
  els.overlayActions.replaceChildren();
  let focusTarget;
  if (kind === 'win') {
    els.overlayTitle.textContent = 'You made 2048!';
    els.overlayText.textContent = 'Amazing! Keep going for a higher score?';
    focusTarget = addButton('Keep Going', onKeepPlaying, true);
    addButton('New Game', onNewGame, false);
  } else {
    els.overlayTitle.textContent = 'Game over';
    els.overlayText.textContent = `No more moves. Your score: ${state.score}`;
    focusTarget = addButton('Try Again', onNewGame, true);
  }
  els.overlay.hidden = false;
  els.announce.textContent = els.overlayTitle.textContent;
  focusTarget.focus({ preventScroll: true });
}

function hideOverlay() {
  overlayKind = null;
  els.overlay.hidden = true;
  els.overlayActions.replaceChildren();
}

function syncOverlay() {
  if (state.over) showOverlay('over');
  else if (isAwaitingWinChoice(state)) showOverlay('win');
  else if (overlayKind) hideOverlay();
}

/* ---------- game flow ---------- */

function persist() {
  storage.saveState(state);
  storage.saveBest(best);
}

// Finish any slide animation in progress right now, so the DOM matches the model.
function settle() {
  if (animTimer === null) return;
  clearTimeout(animTimer);
  animTimer = null;
  renderBoard();
  syncOverlay();
}

function onNewGame() {
  if (animTimer !== null) {
    clearTimeout(animTimer);
    animTimer = null;
  }
  state = newGame();
  hideOverlay();
  renderBoard();
  renderScores();
  persist();
  els.announce.textContent = 'New game started';
}

function onKeepPlaying() {
  state = keepPlaying(state);
  hideOverlay();
  persist();
}

function handleMove(direction) {
  if (overlayKind) return;
  settle();
  if (overlayKind) return; // settling may have raised the win or game over message
  const result = play(state, direction);
  if (!result.moved) return;

  // Slide the pre move tiles to their destinations, then redraw from the
  // model so the DOM always ends up matching the game state.
  els.tiles.replaceChildren();
  const sliders = result.moves.map((m) => {
    const el = makeTile(m.value, m.from[0], m.from[1]);
    els.tiles.appendChild(el);
    return { el, m };
  });
  void els.tiles.offsetWidth; // flush so the transition runs from the old spot
  for (const { el, m } of sliders) {
    el.style.setProperty('--r', m.to[0]);
    el.style.setProperty('--c', m.to[1]);
  }

  state = result.state;
  if (state.score > best) best = state.score;
  renderScores();
  showGain(result.gained);
  persist();

  const mergedAt = new Set(
    result.moves.filter((m) => m.merged).map((m) => `${m.to[0]},${m.to[1]}`),
  );
  animTimer = setTimeout(() => {
    animTimer = null;
    renderBoard(result.spawned, mergedAt);
    syncOverlay();
  }, SLIDE_MS);
}

/* ---------- input ---------- */

const KEY_DIRECTIONS = {
  ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down',
  a: 'left', d: 'right', w: 'up', s: 'down',
  A: 'left', D: 'right', W: 'up', S: 'down',
};

window.addEventListener('keydown', (event) => {
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  const direction = KEY_DIRECTIONS[event.key];
  if (!direction) return;
  event.preventDefault();
  handleMove(direction);
});

let touchStart = null;

function swipeDirection(dx, dy) {
  if (Math.max(Math.abs(dx), Math.abs(dy)) < MIN_SWIPE) return null;
  if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? 'right' : 'left';
  return dy > 0 ? 'down' : 'up';
}

// Swipes work anywhere on the page, not only on the board, which is easier
// for small hands. Buttons keep their normal tap behaviour.
document.addEventListener('pointerdown', (event) => {
  if (event.target.closest('button')) return;
  touchStart = { id: event.pointerId, x: event.clientX, y: event.clientY };
});

document.addEventListener('pointerup', (event) => {
  if (!touchStart || touchStart.id !== event.pointerId) return;
  const direction = swipeDirection(event.clientX - touchStart.x, event.clientY - touchStart.y);
  touchStart = null;
  if (direction) handleMove(direction);
});

document.addEventListener('pointercancel', () => { touchStart = null; });

// Belt and braces for iOS: never let a touch drag scroll or bounce the page.
document.addEventListener('touchmove', (event) => event.preventDefault(), { passive: false });
document.addEventListener('gesturestart', (event) => event.preventDefault());
document.addEventListener('contextmenu', (event) => event.preventDefault());

els.newGame.addEventListener('click', onNewGame);

/* ---------- theme ---------- */

const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');

function effectiveTheme() {
  const chosen = storage.loadTheme();
  if (chosen) return chosen;
  return darkQuery.matches ? 'dark' : 'light';
}

function applyTheme() {
  const theme = effectiveTheme();
  const chosen = storage.loadTheme();
  if (chosen) els.root.setAttribute('data-theme', chosen);
  else els.root.removeAttribute('data-theme');
  els.root.setAttribute('data-effective', theme);
  els.themeToggle.setAttribute(
    'aria-label',
    theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode',
  );
  // With a manual choice, force both media-scoped theme-color tags to match it.
  document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => {
    const media = meta.getAttribute('media') || '';
    const defaultFor = media.includes('dark') ? 'dark' : 'light';
    meta.setAttribute('content', THEME_COLORS[chosen || defaultFor]);
  });
}

els.themeToggle.addEventListener('click', () => {
  storage.saveTheme(effectiveTheme() === 'dark' ? 'light' : 'dark');
  applyTheme();
});

darkQuery.addEventListener('change', applyTheme);

/* ---------- service worker ---------- */

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js', { scope: './' }).catch(() => {
      // Offline support is a bonus; the game still works without it.
    });
  });
}

/* ---------- start ---------- */

buildCells();
applyTheme();
if (best < state.score) best = state.score;
renderBoard();
renderScores();
syncOverlay();
persist();
