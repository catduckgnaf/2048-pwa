// Thin, failure tolerant wrapper around localStorage. Private browsing or a
// full disk must never break the game, so every call is guarded.

import { parseState } from './game.js';

export const KEYS = Object.freeze({
  state: '2048pwa:v1:state',
  best: '2048pwa:v1:best',
  theme: '2048pwa:v1:theme',
});

export function createStorage(backing) {
  let store = backing;
  if (store === undefined) {
    try {
      store = globalThis.localStorage;
    } catch {
      store = null;
    }
  }

  function read(key) {
    try {
      return store ? store.getItem(key) : null;
    } catch {
      return null;
    }
  }

  function write(key, value) {
    try {
      if (store) store.setItem(key, value);
    } catch {
      // Storage unavailable or full: the game keeps working without saving.
    }
  }

  return {
    loadState() {
      const raw = read(KEYS.state);
      if (!raw) return null;
      try {
        return parseState(JSON.parse(raw));
      } catch {
        return null;
      }
    },
    saveState(state) {
      write(
        KEYS.state,
        JSON.stringify({
          board: state.board,
          score: state.score,
          won: state.won,
          keepPlaying: state.keepPlaying,
        }),
      );
    },
    loadBest() {
      const n = Number.parseInt(read(KEYS.best) ?? '', 10);
      return Number.isInteger(n) && n > 0 ? n : 0;
    },
    saveBest(best) {
      write(KEYS.best, String(best));
    },
    loadTheme() {
      const value = read(KEYS.theme);
      return value === 'light' || value === 'dark' ? value : null;
    },
    saveTheme(theme) {
      write(KEYS.theme, theme);
    },
  };
}
