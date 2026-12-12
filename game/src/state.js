// Run state and rules: movement, fog-of-war, pickups, the locked ember
// gate on the exit, wisps, scoring and stars. Pure logic (no DOM, no
// timers of its own) so the Node tests can drive it directly; main.js
// feeds it elapsed time and renders the result.

import { buildLevel } from './levels.js';
import { canStep, findPath, idx, openNeighbours } from './maze.js';
import { mulberry32, randInt } from './random.js';

export const LIGHT_RADIUS = 3;

export function createRun(levelIndex, seed) {
  const level = buildLevel(levelIndex, seed);
  const run = {
    levelIndex,
    seed,
    cfg: level.cfg,
    maze: level.maze,
    key: level.key,
    shards: level.shards.map((s) => ({ ...s, taken: false })),
    traps: level.traps.map((t) => ({ ...t, sprung: false })),
    wisps: level.wisps,
    solution: level.solution,
    parSteps: level.parSteps,
    player: { x: level.maze.start.x, y: level.maze.start.y, px: level.maze.start.x, py: level.maze.start.y, facing: 1 },
    hasKey: false,
    hearts: 3,
    steps: 0,
    elapsedMs: 0,
    penaltyMs: 0,
    shardsGot: 0,
    phase: 'ready', // ready -> playing -> won | lost
    explored: new Set(),
    seenExit: false,
    seenKey: false,
    dashReadyAt: 0,
    invulnerableUntil: 0,
    message: '',
    messageUntil: 0,
    rng: mulberry32(seed ^ 0x51ab),
  };
  revealAround(run, run.player.x, run.player.y, LIGHT_RADIUS);
  return run;
}

/** Mark a disc of cells explored (the lantern light + memory map). */
export function revealAround(run, cx, cy, radius) {
  const { cols, rows } = run.maze;
  for (let y = Math.max(0, cy - radius); y <= Math.min(rows - 1, cy + radius); y++) {
    for (let x = Math.max(0, cx - radius); x <= Math.min(cols - 1, cx + radius); x++) {
      if ((x - cx) ** 2 + (y - cy) ** 2 <= radius * radius + 0.5) {
        run.explored.add(y * cols + x);
      }
    }
  }
  if (run.explored.has(idx(run.maze, run.maze.exit.x, run.maze.exit.y))) run.seenExit = true;
  if (run.explored.has(idx(run.maze, run.key.x, run.key.y))) run.seenKey = true;
}

export const isExplored = (run, x, y) => run.explored.has(y * run.maze.cols + x);

/**
 * Try one grid step. Returns what happened:
 * 'blocked' | 'locked' | 'moved' | 'shard' | 'key' | 'trap' | 'won'
 */
export function tryMove(run, dx, dy) {
  if (run.phase === 'won' || run.phase === 'lost') return 'blocked';
  const { player, maze } = run;
  if (!canStep(maze, player.x, player.y, dx, dy)) return 'blocked';
  const nx = player.x + dx;
  const ny = player.y + dy;
  if (nx === maze.exit.x && ny === maze.exit.y && !run.hasKey) {
    run.message = 'The ember gate is locked — find the brass key first.';
    run.messageUntil = run.elapsedMs + 2600;
    return 'locked';
  }
  player.x = nx;
  player.y = ny;
  if (dx !== 0) player.facing = dx;
  run.steps++;
  if (run.phase === 'ready') run.phase = 'playing';
  revealAround(run, nx, ny, LIGHT_RADIUS + (run.shardsGot >= 4 ? 1 : 0));

  if (nx === maze.exit.x && ny === maze.exit.y) {
    run.phase = 'won';
    return 'won';
  }
  if (!run.hasKey && nx === run.key.x && ny === run.key.y) {
    run.hasKey = true;
    run.message = 'Brass key found! The ember gate will open now.';
    run.messageUntil = run.elapsedMs + 3200;
    return 'key';
  }
  const shard = run.shards.find((s) => !s.taken && s.x === nx && s.y === ny);
  if (shard) {
    shard.taken = true;
    run.shardsGot++;
    return 'shard';
  }
  const trap = run.traps.find((t) => !t.sprung && t.x === nx && t.y === ny);
  if (trap) {
    trap.sprung = true;
    run.penaltyMs += 3000;
    run.message = 'Cracked tile! +3s on the clock.';
    run.messageUntil = run.elapsedMs + 2200;
    return 'trap';
  }
  return 'moved';
}

/** Advance wisps one step: drift, but hunt when the lantern is close. */
export function stepWisps(run) {
  if (run.phase !== 'playing') return null;
  for (const wisp of run.wisps) {
    const distToPlayer = Math.abs(wisp.x - run.player.x) + Math.abs(wisp.y - run.player.y);
    let next = null;
    if (distToPlayer <= 6) {
      const path = findPath(run.maze, wisp, run.player);
      if (path && path.length > 1) next = path[1];
    }
    if (!next) {
      const options = openNeighbours(run.maze, wisp.x, wisp.y)
        .filter((n) => !(n.x === run.maze.exit.x && n.y === run.maze.exit.y));
      if (options.length > 0) next = options[randInt(run.rng, options.length)];
    }
    if (next) {
      wisp.x = next.x;
      wisp.y = next.y;
    }
    if (wisp.x === run.player.x && wisp.y === run.player.y
      && run.elapsedMs >= run.invulnerableUntil) {
      run.hearts--;
      run.penaltyMs += 5000;
      run.invulnerableUntil = run.elapsedMs + 2500;
      run.message = run.hearts > 0
        ? 'A wisp singed you! +5s — keep moving.'
        : 'The wisps snuffed your lantern…';
      run.messageUntil = run.elapsedMs + 2600;
      if (run.hearts <= 0) run.phase = 'lost';
      return 'hurt';
    }
  }
  return null;
}

export const totalMs = (run) => run.elapsedMs + run.penaltyMs;

export function scoreFor(run) {
  let score = run.shardsGot * 100 + (run.hasKey ? 150 : 0);
  if (run.phase === 'won') {
    score += 500;
    score += Math.max(0, 600 - Math.floor(totalMs(run) / 1000) * 4);
    score += Math.max(0, (run.parSteps * 2 - run.steps) * 5);
    score += run.hearts * 100;
  }
  return score;
}

/** 1-3 stars from time and steps against the level's par route. */
export function starsFor(run) {
  const seconds = totalMs(run) / 1000;
  const parSeconds = run.parSteps * 1.15;
  let stars = 1;
  if (run.steps <= run.parSteps * 1.7 && seconds <= parSeconds * 2.2) stars = 2;
  if (run.steps <= run.parSteps * 1.25 && seconds <= parSeconds * 1.4) stars = 3;
  return stars;
}

export function formatTime(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}
