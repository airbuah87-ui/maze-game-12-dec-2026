// Maze generation and pathfinding. Pure logic, no DOM: the Node tests
// import this file directly.
//
// A maze is { cols, rows, walls, start, exit } where walls is a Uint8Array
// of per-cell bitmasks (N=1, E=2, S=4, W=8). Neighbouring cells always
// agree about the wall between them, and the outer border is closed.

import { mulberry32, randInt } from './random.js';

export const DIRS = {
  N: { dx: 0, dy: -1, bit: 1, opposite: 'S' },
  E: { dx: 1, dy: 0, bit: 2, opposite: 'W' },
  S: { dx: 0, dy: 1, bit: 4, opposite: 'N' },
  W: { dx: -1, dy: 0, bit: 8, opposite: 'E' },
};
export const DIR_LIST = [DIRS.N, DIRS.E, DIRS.S, DIRS.W];

export const idx = (maze, x, y) => y * maze.cols + x;
export const inBounds = (maze, x, y) => x >= 0 && y >= 0 && x < maze.cols && y < maze.rows;

/** True when a step from (x, y) by (dx, dy) is not blocked by a wall. */
export function canStep(maze, x, y, dx, dy) {
  const dir = DIR_LIST.find((d) => d.dx === dx && d.dy === dy);
  if (!dir || !inBounds(maze, x + dx, y + dy)) return false;
  return (maze.walls[idx(maze, x, y)] & dir.bit) === 0;
}

/** Open neighbours of a cell, as {x, y} list. */
export function openNeighbours(maze, x, y) {
  const out = [];
  for (const d of DIR_LIST) {
    if (canStep(maze, x, y, d.dx, d.dy)) out.push({ x: x + d.dx, y: y + d.dy });
  }
  return out;
}

/**
 * Generate a maze with an iterative recursive-backtracker, then braid it:
 * knock out a few extra walls so there are loops to flee through and more
 * than one route to most places. The exit is the cell farthest (by walking
 * distance) from the start in the bottom-left corner.
 */
export function generateMaze(cols, rows, seed) {
  const rng = mulberry32(seed);
  const walls = new Uint8Array(cols * rows).fill(15);
  const maze = { cols, rows, walls, start: { x: 0, y: rows - 1 }, exit: { x: cols - 1, y: 0 } };
  const visited = new Uint8Array(cols * rows);
  const stack = [{ x: 0, y: rows - 1 }];
  visited[idx(maze, 0, rows - 1)] = 1;

  const carve = (x, y, dir) => {
    walls[idx(maze, x, y)] &= ~dir.bit;
    walls[idx(maze, x + dir.dx, y + dir.dy)] &= ~DIRS[dir.opposite].bit;
  };

  while (stack.length > 0) {
    const cur = stack[stack.length - 1];
    const options = DIR_LIST.filter((d) => {
      const nx = cur.x + d.dx;
      const ny = cur.y + d.dy;
      return inBounds(maze, nx, ny) && !visited[idx(maze, nx, ny)];
    });
    if (options.length === 0) {
      stack.pop();
      continue;
    }
    const dir = options[randInt(rng, options.length)];
    carve(cur.x, cur.y, dir);
    const next = { x: cur.x + dir.dx, y: cur.y + dir.dy };
    visited[idx(maze, next.x, next.y)] = 1;
    stack.push(next);
  }

  // Braid: remove ~9% of remaining interior walls to create loops.
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      for (const d of [DIRS.E, DIRS.S]) {
        const nx = x + d.dx;
        const ny = y + d.dy;
        if (!inBounds(maze, nx, ny)) continue;
        if ((walls[idx(maze, x, y)] & d.bit) !== 0 && rng() < 0.09) carve(x, y, d);
      }
    }
  }

  // Exit = farthest reachable cell from the start (ties broken by seed).
  const dist = distances(maze, maze.start);
  let best = -1;
  let candidates = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const d = dist[idx(maze, x, y)];
      if (d > best) {
        best = d;
        candidates = [{ x, y }];
      } else if (d === best) {
        candidates.push({ x, y });
      }
    }
  }
  maze.exit = candidates[randInt(rng, candidates.length)];
  return maze;
}

/** Breadth-first walking distances from a cell; -1 where unreachable. */
export function distances(maze, from) {
  const dist = new Int32Array(maze.cols * maze.rows).fill(-1);
  const queue = [from];
  dist[idx(maze, from.x, from.y)] = 0;
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    for (const n of openNeighbours(maze, cur.x, cur.y)) {
      if (dist[idx(maze, n.x, n.y)] === -1) {
        dist[idx(maze, n.x, n.y)] = dist[idx(maze, cur.x, cur.y)] + 1;
        queue.push(n);
      }
    }
  }
  return dist;
}

/** Shortest path (inclusive of both ends) or null when unreachable. */
export function findPath(maze, from, to) {
  if (from.x === to.x && from.y === to.y) return [{ ...from }];
  const prev = new Int32Array(maze.cols * maze.rows).fill(-2);
  const queue = [from];
  prev[idx(maze, from.x, from.y)] = -1;
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    for (const n of openNeighbours(maze, cur.x, cur.y)) {
      if (prev[idx(maze, n.x, n.y)] !== -2) continue;
      prev[idx(maze, n.x, n.y)] = idx(maze, cur.x, cur.y);
      if (n.x === to.x && n.y === to.y) {
        const path = [];
        let at = idx(maze, to.x, to.y);
        while (at !== -1) {
          path.push({ x: at % maze.cols, y: Math.floor(at / maze.cols) });
          at = prev[at];
        }
        return path.reverse();
      }
      queue.push(n);
    }
  }
  return null;
}
