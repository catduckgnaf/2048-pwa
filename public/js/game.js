// Pure game logic for the 2048 sliding tile puzzle. No DOM, no storage, no
// globals except an optional injectable random function, so it can be unit
// tested in Node and reused by the UI unchanged.
//
// A board is an array of 4 rows, each an array of 4 numbers (0 means empty).
// Every function treats boards and states as immutable and returns new ones.

export const SIZE = 4;
export const WIN_TILE = 2048;
export const SPAWN_FOUR_CHANCE = 0.1;
export const DIRECTIONS = Object.freeze(['left', 'right', 'up', 'down']);

export function emptyBoard() {
  return Array.from({ length: SIZE }, () => new Array(SIZE).fill(0));
}

export function cloneBoard(board) {
  return board.map((row) => row.slice());
}

export function emptyCells(board) {
  const cells = [];
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      if (board[r][c] === 0) cells.push([r, c]);
    }
  }
  return cells;
}

export function maxTile(board) {
  let max = 0;
  for (const row of board) for (const v of row) if (v > max) max = v;
  return max;
}

/**
 * Slide one line toward index 0 and merge equal neighbours.
 * Each tile merges at most once per move: [2,2,2,2] becomes [4,4,0,0].
 * `trace` describes where every non-empty tile went (indices in the line),
 * which the UI uses to animate.
 */
export function slideLine(line) {
  const tiles = [];
  line.forEach((value, index) => {
    if (value !== 0) tiles.push({ value, from: index });
  });

  const out = [];
  const trace = [];
  let score = 0;

  for (let i = 0; i < tiles.length; i++) {
    const tile = tiles[i];
    const next = tiles[i + 1];
    const to = out.length;
    if (next && next.value === tile.value) {
      const merged = tile.value * 2;
      out.push(merged);
      score += merged;
      trace.push({ from: tile.from, to, value: tile.value, merged: true });
      trace.push({ from: next.from, to, value: next.value, merged: true });
      i++; // the neighbour is consumed; a merged tile cannot merge again
    } else {
      out.push(tile.value);
      trace.push({ from: tile.from, to, value: tile.value, merged: false });
    }
  }
  while (out.length < line.length) out.push(0);

  const moved = out.some((value, index) => value !== line[index]);
  return { line: out, score, moved, trace };
}

// Cell coordinates of line `i`, ordered from the edge tiles slide toward.
function lineCoords(direction, i) {
  const coords = [];
  for (let k = 0; k < SIZE; k++) {
    switch (direction) {
      case 'left':
        coords.push([i, k]);
        break;
      case 'right':
        coords.push([i, SIZE - 1 - k]);
        break;
      case 'up':
        coords.push([k, i]);
        break;
      case 'down':
        coords.push([SIZE - 1 - k, i]);
        break;
      default:
        throw new RangeError(`Unknown direction: ${direction}`);
    }
  }
  return coords;
}

/**
 * Apply one move to a board (no spawning).
 * Returns { board, score, moved, moves } where `score` is the points gained
 * and `moves` lists tile movements as { from:[r,c], to:[r,c], value, merged }.
 */
export function move(board, direction) {
  const next = emptyBoard();
  const moves = [];
  let score = 0;
  let moved = false;

  for (let i = 0; i < SIZE; i++) {
    const coords = lineCoords(direction, i);
    const line = coords.map(([r, c]) => board[r][c]);
    const result = slideLine(line);
    result.line.forEach((value, k) => {
      const [r, c] = coords[k];
      next[r][c] = value;
    });
    for (const t of result.trace) {
      moves.push({ from: coords[t.from], to: coords[t.to], value: t.value, merged: t.merged });
    }
    score += result.score;
    if (result.moved) moved = true;
  }
  return { board: next, score, moved, moves };
}

/** Value of a freshly spawned tile: 2 with 90% chance, 4 with 10%. */
export function spawnValue(rng = Math.random) {
  return rng() < 1 - SPAWN_FOUR_CHANCE ? 2 : 4;
}

/**
 * Put a new tile on a uniformly chosen empty cell.
 * Returns { board, spawned } where spawned is { r, c, value } or null if full.
 */
export function spawnTile(board, rng = Math.random) {
  const cells = emptyCells(board);
  if (cells.length === 0) return { board, spawned: null };
  // The value is drawn first, then the cell; tests rely on this order.
  const value = spawnValue(rng);
  const index = Math.min(cells.length - 1, Math.floor(rng() * cells.length));
  const [r, c] = cells[index];
  const next = cloneBoard(board);
  next[r][c] = value;
  return { board: next, spawned: { r, c, value } };
}

/** True when any move would change the board. */
export function canMove(board) {
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      const v = board[r][c];
      if (v === 0) return true;
      if (c + 1 < SIZE && board[r][c + 1] === v) return true;
      if (r + 1 < SIZE && board[r + 1][c] === v) return true;
    }
  }
  return false;
}

export function isGameOver(board) {
  return !canMove(board);
}

/** True when the board holds a 2048 tile or higher. */
export function hasWon(board) {
  return maxTile(board) >= WIN_TILE;
}

/**
 * Game state:
 *   board        4x4 grid
 *   score        points this game
 *   won          a 2048 tile has been made in this game
 *   keepPlaying  the player chose to continue after winning
 *   over         no moves remain
 */
export function newGame(rng = Math.random) {
  let board = emptyBoard();
  board = spawnTile(board, rng).board;
  board = spawnTile(board, rng).board;
  return { board, score: 0, won: false, keepPlaying: false, over: false };
}

/** True while the win message is up and moves are paused. */
export function isAwaitingWinChoice(state) {
  return state.won && !state.keepPlaying;
}

/**
 * Play one move. Returns { state, moved, gained, moves, spawned }.
 * If the move changes nothing, or play is paused/over, `state` is the very
 * same object that was passed in and `moved` is false.
 */
export function play(state, direction, rng = Math.random) {
  if (state.over || isAwaitingWinChoice(state)) {
    return { state, moved: false, gained: 0, moves: [], spawned: null };
  }
  const result = move(state.board, direction);
  if (!result.moved) {
    return { state, moved: false, gained: 0, moves: [], spawned: null };
  }
  const { board, spawned } = spawnTile(result.board, rng);
  const won = state.won || hasWon(board);
  const next = {
    board,
    score: state.score + result.score,
    won,
    keepPlaying: state.keepPlaying,
    over: isGameOver(board),
  };
  return { state: next, moved: true, gained: result.score, moves: result.moves, spawned };
}

/** Convenience wrapper that returns only the new state. */
export function step(state, direction, rng = Math.random) {
  return play(state, direction, rng).state;
}

/** Dismiss the win message and keep playing past 2048. */
export function keepPlaying(state) {
  if (!state.won || state.keepPlaying) return state;
  return { ...state, keepPlaying: true };
}

function isTileValue(v) {
  return Number.isInteger(v) && (v === 0 || (v >= 2 && (v & (v - 1)) === 0));
}

/**
 * Validate and normalize untrusted data (for example from localStorage).
 * Returns a clean state object or null if it cannot be trusted.
 */
export function parseState(data) {
  if (!data || typeof data !== 'object') return null;
  const { board, score } = data;
  if (!Array.isArray(board) || board.length !== SIZE) return null;
  for (const row of board) {
    if (!Array.isArray(row) || row.length !== SIZE) return null;
    if (!row.every(isTileValue)) return null;
  }
  if (!Number.isInteger(score) || score < 0) return null;
  const copy = cloneBoard(board);
  if (emptyCells(copy).length === SIZE * SIZE) return null; // blank board is not a game
  const won = data.won === true || hasWon(copy);
  return {
    board: copy,
    score,
    won,
    keepPlaying: won && data.keepPlaying === true,
    over: isGameOver(copy),
  };
}
