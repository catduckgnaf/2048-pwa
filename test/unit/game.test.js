import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SIZE,
  emptyBoard,
  slideLine,
  move,
  spawnValue,
  spawnTile,
  canMove,
  isGameOver,
  hasWon,
  newGame,
  play,
  step,
  keepPlaying,
  parseState,
  emptyCells,
} from '../../public/js/game.js';

// Deterministic rng that returns the given values in order, then repeats the last.
function seq(...values) {
  let i = 0;
  return () => values[Math.min(i++, values.length - 1)];
}

const B = (...rows) => rows;

test('slideLine: slides tiles toward the start', () => {
  assert.deepEqual(slideLine([0, 0, 0, 2]).line, [2, 0, 0, 0]);
  assert.deepEqual(slideLine([0, 2, 0, 4]).line, [2, 4, 0, 0]);
});

test('slideLine: merges equal neighbours and scores the merged value', () => {
  const r = slideLine([2, 2, 0, 0]);
  assert.deepEqual(r.line, [4, 0, 0, 0]);
  assert.equal(r.score, 4);
  assert.equal(r.moved, true);
});

test('slideLine: no double merge in one move', () => {
  assert.deepEqual(slideLine([2, 2, 2, 2]).line, [4, 4, 0, 0]);
  assert.equal(slideLine([2, 2, 2, 2]).score, 8);
  assert.deepEqual(slideLine([4, 2, 2, 0]).line, [4, 4, 0, 0]);
  assert.deepEqual(slideLine([2, 2, 4, 0]).line, [4, 4, 0, 0]);
  assert.deepEqual(slideLine([2, 2, 2, 0]).line, [4, 2, 0, 0]);
});

test('slideLine: leading pair merges first (not the trailing pair)', () => {
  assert.deepEqual(slideLine([2, 2, 2, 0]).line, [4, 2, 0, 0]);
});

test('slideLine: merged result does not merge with the next equal tile', () => {
  // 2,2 -> 4, then the existing 4 must stay separate this move.
  assert.deepEqual(slideLine([2, 2, 4, 8]).line, [4, 4, 8, 0]);
});

test('slideLine: non adjacent equal tiles merge after sliding together', () => {
  assert.deepEqual(slideLine([2, 0, 0, 2]).line, [4, 0, 0, 0]);
  assert.deepEqual(slideLine([4, 0, 4, 0]).line, [8, 0, 0, 0]);
});

test('slideLine: unequal tiles do not merge', () => {
  const r = slideLine([2, 4, 8, 16]);
  assert.deepEqual(r.line, [2, 4, 8, 16]);
  assert.equal(r.moved, false);
  assert.equal(r.score, 0);
});

test('slideLine: reports moved=false for an already packed line', () => {
  assert.equal(slideLine([2, 4, 0, 0]).moved, false);
  assert.equal(slideLine([0, 0, 0, 0]).moved, false);
});

test('slideLine: does not mutate its input', () => {
  const input = [2, 2, 0, 4];
  slideLine(input);
  assert.deepEqual(input, [2, 2, 0, 4]);
});

test('move left/right/up/down on a simple board', () => {
  const board = B([0, 0, 0, 2], [0, 0, 0, 0], [2, 0, 0, 0], [0, 0, 0, 0]);
  assert.deepEqual(move(board, 'left').board, B([2, 0, 0, 0], [0, 0, 0, 0], [2, 0, 0, 0], [0, 0, 0, 0]));
  assert.deepEqual(move(board, 'right').board, B([0, 0, 0, 2], [0, 0, 0, 0], [0, 0, 0, 2], [0, 0, 0, 0]));
  assert.deepEqual(move(board, 'up').board, B([2, 0, 0, 2], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]));
  assert.deepEqual(move(board, 'down').board, B([0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [2, 0, 0, 2]));
});

test('move: merges in the direction of travel', () => {
  const board = B([2, 2, 2, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]);
  assert.deepEqual(move(board, 'left').board[0], [4, 2, 0, 0]);
  assert.deepEqual(move(board, 'right').board[0], [0, 0, 2, 4]);
});

test('move: vertical merges, no double merge in a column', () => {
  const board = B([2, 0, 0, 0], [2, 0, 0, 0], [2, 0, 0, 0], [2, 0, 0, 0]);
  const up = move(board, 'up');
  assert.deepEqual(up.board.map((r) => r[0]), [4, 4, 0, 0]);
  assert.equal(up.score, 8);
  const down = move(board, 'down');
  assert.deepEqual(down.board.map((r) => r[0]), [0, 0, 4, 4]);
});

test('move: score sums every merge across all lines', () => {
  const board = B([2, 2, 0, 0], [4, 4, 0, 0], [8, 8, 0, 0], [0, 0, 0, 0]);
  const r = move(board, 'left');
  assert.equal(r.score, 4 + 8 + 16);
  assert.equal(r.moved, true);
});

test('move: moved=false when nothing changes, board returned equal', () => {
  const board = B([2, 0, 0, 0], [4, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]);
  const r = move(board, 'left');
  assert.equal(r.moved, false);
  assert.deepEqual(r.board, board);
});

test('move: does not mutate the source board', () => {
  const board = B([2, 2, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]);
  const copy = JSON.parse(JSON.stringify(board));
  move(board, 'left');
  assert.deepEqual(board, copy);
});

test('move: rejects unknown direction', () => {
  assert.throws(() => move(emptyBoard(), 'diagonal'), RangeError);
});

test('move: trace records merges for animation', () => {
  const board = B([2, 2, 0, 4], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]);
  const r = move(board, 'left');
  const merged = r.moves.filter((m) => m.merged);
  assert.equal(merged.length, 2);
  assert.deepEqual(merged.map((m) => m.to), [[0, 0], [0, 0]]);
  const plain = r.moves.find((m) => !m.merged);
  assert.deepEqual(plain.from, [0, 3]);
  assert.deepEqual(plain.to, [0, 1]);
});

test('spawnValue: 2 at 90%, 4 at 10% (boundary values)', () => {
  assert.equal(spawnValue(() => 0), 2);
  assert.equal(spawnValue(() => 0.5), 2);
  assert.equal(spawnValue(() => 0.8999), 2);
  assert.equal(spawnValue(() => 0.9), 4);
  assert.equal(spawnValue(() => 0.9999), 4);
});

test('spawnValue: statistical split is about 90/10', () => {
  // Deterministic low discrepancy sweep over [0,1): exactly 10% land at >= 0.9.
  let fours = 0;
  const n = 10000;
  for (let i = 0; i < n; i++) if (spawnValue(() => i / n) === 4) fours++;
  assert.equal(fours, 1000);
});

test('spawnTile: places one tile on an empty cell only', () => {
  const board = B([2, 4, 8, 16], [32, 64, 128, 256], [2, 4, 8, 16], [32, 64, 128, 0]);
  const { board: next, spawned } = spawnTile(board, seq(0, 0));
  assert.deepEqual(spawned, { r: 3, c: 3, value: 2 });
  assert.equal(next[3][3], 2);
  assert.equal(emptyCells(next).length, 0);
  assert.equal(board[3][3], 0, 'original untouched');
});

test('spawnTile: picks the cell by index among empties', () => {
  const board = emptyBoard();
  // value draw 0 -> 2; cell draw 0.5 of 16 -> index 8 -> row 2 col 0
  const { spawned } = spawnTile(board, seq(0, 0.5));
  assert.deepEqual(spawned, { r: 2, c: 0, value: 2 });
  // rng at 0.999.. picks the last cell, never out of range
  const last = spawnTile(board, seq(0.95, 0.9999999));
  assert.deepEqual(last.spawned, { r: 3, c: 3, value: 4 });
});

test('spawnTile: full board returns unchanged with spawned=null', () => {
  const full = B([2, 4, 2, 4], [4, 2, 4, 2], [2, 4, 2, 4], [4, 2, 4, 2]);
  const r = spawnTile(full);
  assert.equal(r.spawned, null);
  assert.deepEqual(r.board, full);
});

test('canMove / isGameOver: empty cell means playable', () => {
  assert.equal(canMove(B([2, 4, 2, 4], [4, 2, 4, 2], [2, 4, 2, 4], [4, 2, 4, 0])), true);
});

test('canMove: full board with a horizontal pair is playable', () => {
  assert.equal(canMove(B([2, 2, 4, 8], [4, 8, 2, 4], [2, 4, 8, 2], [4, 2, 4, 8])), true);
});

test('canMove: full board with a vertical pair is playable', () => {
  assert.equal(canMove(B([2, 4, 8, 16], [2, 8, 4, 2], [4, 2, 8, 4], [8, 4, 2, 8])), true);
});

test('isGameOver: full board with no equal neighbours', () => {
  const dead = B([2, 4, 2, 4], [4, 2, 4, 2], [2, 4, 2, 4], [4, 2, 4, 2]);
  assert.equal(isGameOver(dead), true);
  assert.equal(canMove(dead), false);
});

test('isGameOver: full board, only the last pair can merge', () => {
  const almost = B([2, 4, 2, 4], [4, 2, 4, 2], [2, 4, 2, 4], [4, 2, 8, 8]);
  assert.equal(isGameOver(almost), false);
});

test('hasWon: detects 2048 and above, not below', () => {
  assert.equal(hasWon(B([1024, 1024, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0])), false);
  assert.equal(hasWon(B([2048, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0])), true);
  assert.equal(hasWon(B([4096, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0])), true);
});

test('newGame: two starting tiles, score 0, flags clear', () => {
  const g = newGame(seq(0, 0, 0, 0));
  const tiles = g.board.flat().filter((v) => v !== 0);
  assert.equal(tiles.length, 2);
  assert.ok(tiles.every((v) => v === 2 || v === 4));
  assert.equal(g.score, 0);
  assert.equal(g.won, false);
  assert.equal(g.over, false);
  assert.equal(g.board.length, SIZE);
});

test('play: a move adds score and spawns exactly one new tile', () => {
  const state = {
    board: B([2, 2, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]),
    score: 10, won: false, keepPlaying: false, over: false,
  };
  const r = play(state, 'left', seq(0, 0));
  assert.equal(r.moved, true);
  assert.equal(r.gained, 4);
  assert.equal(r.state.score, 14);
  assert.equal(r.state.board.flat().filter((v) => v !== 0).length, 2);
  assert.equal(r.state.board[0][0], 4);
  assert.deepEqual(r.spawned, { r: 0, c: 1, value: 2 });
});

test('play: a move that changes nothing spawns nothing and returns same state', () => {
  const state = {
    board: B([2, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]),
    score: 0, won: false, keepPlaying: false, over: false,
  };
  const r = play(state, 'left', seq(0, 0));
  assert.equal(r.moved, false);
  assert.equal(r.state, state);
  assert.equal(r.spawned, null);
});

test('play: reaching 2048 sets won and pauses further moves', () => {
  const state = {
    board: B([1024, 1024, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]),
    score: 0, won: false, keepPlaying: false, over: false,
  };
  const r = play(state, 'left', seq(0, 0));
  assert.equal(r.state.won, true);
  assert.equal(r.state.score, 2048);
  const blocked = play(r.state, 'right', seq(0, 0));
  assert.equal(blocked.moved, false, 'moves blocked until the player chooses');
  assert.equal(blocked.state, r.state);
});

test('keepPlaying: unblocks moves after winning and win is not re-announced', () => {
  const won = {
    board: B([2048, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]),
    score: 5000, won: true, keepPlaying: false, over: false,
  };
  const cont = keepPlaying(won);
  assert.equal(cont.keepPlaying, true);
  assert.equal(cont.won, true);
  const r = play(cont, 'down', seq(0, 0));
  assert.equal(r.moved, true);
  assert.equal(keepPlaying(cont), cont, 'idempotent');
  assert.equal(keepPlaying({ ...won, won: false }).keepPlaying, false, 'no-op before a win');
});

test('play: game over is detected right after the final move', () => {
  // Sliding the bottom row left leaves one gap; the spawned 2 fills it and
  // the board becomes a dead checkerboard.
  const state = {
    board: B([2, 4, 2, 4], [4, 2, 4, 2], [2, 4, 2, 4], [0, 4, 2, 4]),
    score: 0, won: false, keepPlaying: false, over: false,
  };
  const r = play(state, 'left', seq(0, 0)); // value 2, only empty cell
  assert.equal(r.moved, true);
  assert.deepEqual(r.state.board[3], [4, 2, 4, 2]);
  assert.equal(r.state.over, true);
  assert.equal(isGameOver(r.state.board), true);
  // And once over, further moves are refused.
  assert.equal(play(r.state, 'right', seq(0, 0)).moved, false);
});

test('play: not over while a merge remains after the move', () => {
  const state = {
    board: B([2, 4, 2, 4], [4, 2, 4, 2], [2, 4, 2, 4], [0, 4, 4, 8]),
    score: 0, won: false, keepPlaying: false, over: false,
  };
  const r = play(state, 'left', seq(0, 0));
  assert.equal(r.state.board.flat().includes(0), true, 'merge freed a cell');
  assert.equal(r.state.over, false);
});

test('play: no moves are accepted once over', () => {
  const dead = B([2, 4, 2, 4], [4, 2, 4, 2], [2, 4, 2, 4], [4, 2, 4, 2]);
  const state = { board: dead, score: 100, won: false, keepPlaying: false, over: true };
  for (const d of ['left', 'right', 'up', 'down']) {
    assert.equal(play(state, d).moved, false);
  }
});

test('step: returns only the next state', () => {
  const s = newGame(seq(0, 0, 0, 0.5));
  const next = step(s, 'left', seq(0, 0));
  assert.ok(next && typeof next.score === 'number');
});

test('parseState: accepts a valid saved game and recomputes over', () => {
  const dead = B([2, 4, 2, 4], [4, 2, 4, 2], [2, 4, 2, 4], [4, 2, 4, 2]);
  const s = parseState({ board: dead, score: 123, won: false, keepPlaying: false });
  assert.equal(s.over, true);
  assert.equal(s.score, 123);
});

test('parseState: rejects malformed or tampered data', () => {
  assert.equal(parseState(null), null);
  assert.equal(parseState('x'), null);
  assert.equal(parseState({ board: [[2]], score: 0 }), null);
  assert.equal(parseState({ board: emptyBoard(), score: 0 }), null, 'blank board');
  assert.equal(parseState({ board: B([3, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]), score: 0 }), null, 'not a power of two');
  assert.equal(parseState({ board: B([2, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]), score: -5 }), null);
  assert.equal(parseState({ board: B([2, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]), score: 1.5 }), null);
  assert.equal(parseState({ board: B([1, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]), score: 0 }), null, 'tile 1 invalid');
});

test('parseState: board holding 2048 is treated as won', () => {
  const s = parseState({
    board: B([2048, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]),
    score: 1,
  });
  assert.equal(s.won, true);
  assert.equal(s.keepPlaying, false);
});

test('parseState: copies the board so callers cannot alias saved data', () => {
  const raw = { board: B([2, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]), score: 0 };
  const s = parseState(raw);
  s.board[0][0] = 4;
  assert.equal(raw.board[0][0], 2);
});
