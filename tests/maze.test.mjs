// Acceptance tests for Ember Lantern Maze (pure logic, no DOM).
// Run: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateMaze, findPath, DIRS } from '../game/src/maze.js';
import { createRun, tryMove, revealAround, scoreFor, starsFor } from '../game/src/state.js';
import { LEVELS, buildLevel } from '../game/src/levels.js';

test('maze is solvable start->exit for many seeds and every level size', () => {
  for (const level of LEVELS) {
    for (let seed = 1; seed <= 60; seed++) {
      const maze = generateMaze(level.cols, level.rows, seed * 7919 + level.cols);
      const path = findPath(maze, maze.start, maze.exit);
      assert.ok(path && path.length > 5, `no path level ${level.name} seed ${seed}`);
      assert.deepEqual(path[0], maze.start);
      assert.deepEqual(path[path.length - 1], maze.exit);
    }
  }
});

test('walls are consistent between neighbours and border is closed', () => {
  const maze = generateMaze(19, 13, 4242);
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      const cell = maze.walls[y * maze.cols + x];
      if (x === 0) assert.ok(cell & DIRS.W.bit, 'west border open');
      if (y === 0) assert.ok(cell & DIRS.N.bit, 'north border open');
      if (x === maze.cols - 1) assert.ok(cell & DIRS.E.bit, 'east border open');
      if (y === maze.rows - 1) assert.ok(cell & DIRS.S.bit, 'south border open');
      if (x + 1 < maze.cols) {
        const east = maze.walls[y * maze.cols + x + 1];
        assert.equal(Boolean(cell & DIRS.E.bit), Boolean(east & DIRS.W.bit));
      }
      if (y + 1 < maze.rows) {
        const south = maze.walls[(y + 1) * maze.cols + x];
        assert.equal(Boolean(cell & DIRS.S.bit), Boolean(south & DIRS.N.bit));
      }
    }
  }
});

test('same seed builds the same maze, different seed differs', () => {
  const a = generateMaze(17, 11, 99);
  const b = generateMaze(17, 11, 99);
  const c = generateMaze(17, 11, 100);
  assert.deepEqual([...a.walls], [...b.walls]);
  assert.notDeepEqual([...a.walls], [...c.walls]);
});

test('key is reachable without entering the locked exit (no soft-lock)', () => {
  for (let i = 0; i < LEVELS.length; i++) {
    for (let seed = 1; seed <= 40; seed++) {
      const lvl = buildLevel(i, seed * 131);
      const toKey = findPath(lvl.maze, lvl.maze.start, lvl.key);
      assert.ok(toKey, `key unreachable level ${i} seed ${seed}`);
      assert.ok(!toKey.some((p) => p.x === lvl.maze.exit.x && p.y === lvl.maze.exit.y),
        'path to key passes through exit');
      const keyToExit = findPath(lvl.maze, lvl.key, lvl.maze.exit);
      assert.ok(keyToExit, 'exit unreachable from key');
    }
  }
});

test('fog: revealAround marks a disc explored and grows the map', () => {
  const run = createRun(0, 1234);
  const before = run.explored.size;
  assert.ok(before > 0, 'start area should begin explored');
  revealAround(run, run.maze.exit.x, run.maze.exit.y, 2);
  assert.ok(run.explored.size > before);
  assert.ok(run.explored.has(run.maze.exit.y * run.maze.cols + run.maze.exit.x));
});

test('movement: walls block, open steps count, exit needs the key', () => {
  const run = createRun(0, 777);
  // Find a walled direction from start and confirm it blocks without counting.
  const startWalls = run.maze.walls[run.player.y * run.maze.cols + run.player.x];
  for (const d of Object.values(DIRS)) {
    if (startWalls & d.bit) {
      const steps = run.steps;
      assert.equal(tryMove(run, d.dx, d.dy), 'blocked');
      assert.equal(run.steps, steps);
      break;
    }
  }
  // Walk the true solution: stepping onto the exit without the key is refused.
  const path = findPath(run.maze, run.maze.start, run.maze.exit);
  run.hasKey = false;
  for (let i = 1; i < path.length - 1; i++) {
    run.player.x = path[i].x; run.player.y = path[i].y;
  }
  const last = path[path.length - 1];
  const prev = path[path.length - 2];
  assert.equal(tryMove(run, last.x - prev.x, last.y - prev.y), 'locked');
  assert.notEqual(run.phase, 'won');
  // With the key the same step wins.
  run.hasKey = true;
  assert.equal(tryMove(run, last.x - prev.x, last.y - prev.y), 'won');
  assert.equal(run.phase, 'won');
});

test('picking up the key and shards updates state and score', () => {
  const run = createRun(0, 31337);
  // Teleport next to the key, then step onto it along a real path segment.
  const toKey = findPath(run.maze, run.maze.start, run.key);
  const prev = toKey[toKey.length - 2];
  run.player.x = prev.x; run.player.y = prev.y;
  const event = tryMove(run, run.key.x - prev.x, run.key.y - prev.y);
  assert.equal(event, 'key');
  assert.equal(run.hasKey, true);
  assert.ok(scoreFor(run) >= 150);
});

test('stars reward fast, short runs and never drop below one', () => {
  const run = createRun(0, 55);
  run.elapsedMs = 1000; run.steps = run.parSteps;
  assert.equal(starsFor(run), 3);
  run.elapsedMs = 999999; run.steps = run.parSteps * 9;
  assert.equal(starsFor(run), 1);
});
