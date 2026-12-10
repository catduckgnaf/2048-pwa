import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStorage, KEYS } from '../../public/js/storage.js';

function memory(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => void data.set(k, String(v)),
    data,
  };
}

const GOOD = {
  board: [[2, 0, 0, 0], [0, 4, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]],
  score: 8, won: false, keepPlaying: false,
};

test('state round trips through storage', () => {
  const mem = memory();
  const s = createStorage(mem);
  assert.equal(s.loadState(), null);
  s.saveState({ ...GOOD, over: false });
  const back = s.loadState();
  assert.deepEqual(back.board, GOOD.board);
  assert.equal(back.score, 8);
});

test('best score persists, ignores junk', () => {
  const mem = memory();
  const s = createStorage(mem);
  assert.equal(s.loadBest(), 0);
  s.saveBest(4096);
  assert.equal(createStorage(mem).loadBest(), 4096);
  mem.data.set(KEYS.best, 'abc');
  assert.equal(s.loadBest(), 0);
  mem.data.set(KEYS.best, '-4');
  assert.equal(s.loadBest(), 0);
});

test('theme persists and only accepts light or dark', () => {
  const mem = memory();
  const s = createStorage(mem);
  assert.equal(s.loadTheme(), null);
  s.saveTheme('dark');
  assert.equal(s.loadTheme(), 'dark');
  mem.data.set(KEYS.theme, 'purple');
  assert.equal(s.loadTheme(), null);
});

test('corrupt saved state is discarded rather than thrown', () => {
  const s = createStorage(memory({ [KEYS.state]: '{not json' }));
  assert.equal(s.loadState(), null);
  const t = createStorage(memory({ [KEYS.state]: JSON.stringify({ board: 'x', score: 1 }) }));
  assert.equal(t.loadState(), null);
});

test('throwing storage never breaks the game', () => {
  const broken = {
    getItem() { throw new Error('denied'); },
    setItem() { throw new Error('quota'); },
  };
  const s = createStorage(broken);
  assert.equal(s.loadState(), null);
  assert.equal(s.loadBest(), 0);
  assert.equal(s.loadTheme(), null);
  assert.doesNotThrow(() => s.saveState(GOOD));
  assert.doesNotThrow(() => s.saveBest(10));
  assert.doesNotThrow(() => s.saveTheme('light'));
});

test('null storage (unavailable) is tolerated', () => {
  const s = createStorage(null);
  assert.equal(s.loadState(), null);
  assert.doesNotThrow(() => s.saveBest(1));
});
