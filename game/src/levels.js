// The five lantern depths: bigger mazes, more wisps and traps, and a
// different palette each. buildLevel places the key, ember shards, cracked
// trap tiles and patrol wisps deterministically from the seed, with the
// guarantee that the key is reachable without entering the locked exit.

import { generateMaze, distances, findPath, idx } from './maze.js';
import { mulberry32, randInt } from './random.js';

export const LEVELS = [
  {
    name: 'First Embers', cols: 17, rows: 12, shards: 6, traps: 3, wisps: 1,
    theme: { floorA: '#16262e', floorB: '#122028', wall: '#2e4a52', wallTop: '#4d7a80', accent: '#ffb454', glow: '#ffcf8a', bg: '#0a1418' },
  },
  {
    name: 'Violet Hollow', cols: 20, rows: 13, shards: 8, traps: 5, wisps: 2,
    theme: { floorA: '#211a33', floorB: '#1a1429', wall: '#43356b', wallTop: '#6f5aa8', accent: '#c9a7ff', glow: '#e4d2ff', bg: '#0e0a1a' },
  },
  {
    name: 'Mosslight Deep', cols: 23, rows: 14, shards: 10, traps: 7, wisps: 2,
    theme: { floorA: '#14261a', floorB: '#0f1f15', wall: '#2c5138', wallTop: '#4d8560', accent: '#a8e063', glow: '#dcffb0', bg: '#08130c' },
  },
  {
    name: 'Crimson Dusk', cols: 26, rows: 15, shards: 12, traps: 9, wisps: 3,
    theme: { floorA: '#2b1720', floorB: '#22121a', wall: '#5c2e3e', wallTop: '#94506a', accent: '#ff8a7a', glow: '#ffc4a3', bg: '#160a10' },
  },
  {
    name: 'The Gilded Dark', cols: 29, rows: 16, shards: 14, traps: 11, wisps: 4,
    theme: { floorA: '#26200f', floorB: '#1d180c', wall: '#57471f', wallTop: '#8f7838', accent: '#ffd95e', glow: '#ffedb0', bg: '#141005' },
  },
];

/**
 * Build one playable level. Placement rules (all verified in tests):
 * - key: a far cell whose route from the start never enters the exit;
 * - shards: spread out, away from the start, never on key/exit;
 * - traps: on or beside the solution route, never on start/key/exit;
 * - wisps: spawn far from the start so the opening is safe.
 */
export function buildLevel(levelIndex, seed) {
  const cfg = LEVELS[levelIndex % LEVELS.length];
  const maze = generateMaze(cfg.cols, cfg.rows, seed);
  const rng = mulberry32(seed ^ 0x9e3779b9);
  const fromStart = distances(maze, maze.start);
  const fromExit = distances(maze, maze.exit);
  const solution = findPath(maze, maze.start, maze.exit);
  const onSolution = new Set(solution.map((p) => idx(maze, p.x, p.y)));
  const taken = new Set([idx(maze, maze.start.x, maze.start.y), idx(maze, maze.exit.x, maze.exit.y)]);

  const cellsWhere = (fn) => {
    const out = [];
    for (let y = 0; y < maze.rows; y++) {
      for (let x = 0; x < maze.cols; x++) {
        if (fn(x, y, fromStart[idx(maze, x, y)], fromExit[idx(maze, x, y)])) out.push({ x, y });
      }
    }
    return out;
  };

  // Key: prefer a real detour — far from start AND far from exit, off the
  // direct solution when possible, but always reachable without the exit.
  const maxDist = Math.max(...fromStart);
  let keyPool = cellsWhere((x, y, ds, de) =>
    !taken.has(idx(maze, x, y)) && ds > maxDist * 0.45 && de > maxDist * 0.3 && !onSolution.has(idx(maze, x, y)));
  if (keyPool.length === 0) {
    keyPool = cellsWhere((x, y, ds) => !taken.has(idx(maze, x, y)) && ds > maxDist * 0.4);
  }
  keyPool.sort((a, b) => (fromStart[idx(maze, b.x, b.y)] + fromExit[idx(maze, b.x, b.y)])
    - (fromStart[idx(maze, a.x, a.y)] + fromExit[idx(maze, a.x, a.y)]));
  const key = keyPool[randInt(rng, Math.min(keyPool.length, 8))];
  taken.add(idx(maze, key.x, key.y));

  const scatter = (count, pool) => {
    const chosen = [];
    const shuffled = [...pool];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = randInt(rng, i + 1);
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    for (const cell of shuffled) {
      if (chosen.length >= count) break;
      const id = idx(maze, cell.x, cell.y);
      if (taken.has(id)) continue;
      // Keep pickups a couple of cells apart so exploring pays off.
      if (chosen.some((c) => Math.abs(c.x - cell.x) + Math.abs(c.y - cell.y) < 3)) continue;
      chosen.push(cell);
      taken.add(id);
    }
    return chosen;
  };

  const shards = scatter(cfg.shards,
    cellsWhere((x, y, ds) => ds >= 4 && !taken.has(idx(maze, x, y))));
  const traps = scatter(cfg.traps,
    cellsWhere((x, y, ds) => ds >= 5 && onSolution.has(idx(maze, x, y)) && !taken.has(idx(maze, x, y))));
  const wisps = scatter(cfg.wisps,
    cellsWhere((x, y, ds) => ds > maxDist * 0.55 && !taken.has(idx(maze, x, y))))
    .map((cell) => ({ x: cell.x, y: cell.y, px: cell.x, py: cell.y, cooldown: 0 }));

  return {
    cfg, maze, key, shards, traps, wisps, solution,
    parSteps: solution.length + (findPath(maze, maze.start, key)?.length ?? 0),
  };
}
