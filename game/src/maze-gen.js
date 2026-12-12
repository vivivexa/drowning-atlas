// maze-gen.js — seeded chamber generation for The Drowning Atlas.
// Recursive-backtracker maze + braid loops, elevation field for the flood,
// BFS solvability proof, and feature placement (beacons, relics, gate key).

export const DIRECTIONS = [
  { name: "north", dx: 0, dy: -1, wall: 0, opposite: 2 },
  { name: "east", dx: 1, dy: 0, wall: 1, opposite: 3 },
  { name: "south", dx: 0, dy: 1, wall: 2, opposite: 0 },
  { name: "west", dx: -1, dy: 0, wall: 3, opposite: 1 },
];

export function seededRng(seed) {
  let state = (seed >>> 0) || 1;
  return function nextRandom() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function cellIndex(chamber, x, y) {
  return y * chamber.width + x;
}

export function cellAt(chamber, x, y) {
  if (x < 0 || y < 0 || x >= chamber.width || y >= chamber.height) return null;
  return chamber.cells[cellIndex(chamber, x, y)];
}

export function openNeighbours(chamber, x, y) {
  const cell = cellAt(chamber, x, y);
  const result = [];
  for (const dir of DIRECTIONS) {
    if (!cell.walls[dir.wall]) result.push({ x: x + dir.dx, y: y + dir.dy, dir });
  }
  return result;
}

export function bfsDistances(chamber, start, passable) {
  const dist = new Map();
  const queue = [{ x: start.x, y: start.y }];
  dist.set(start.y * chamber.width + start.x, 0);
  while (queue.length > 0) {
    const cur = queue.shift();
    const d = dist.get(cur.y * chamber.width + cur.x);
    for (const next of openNeighbours(chamber, cur.x, cur.y)) {
      const key = next.y * chamber.width + next.x;
      if (dist.has(key)) continue;
      if (passable && !passable(next.x, next.y)) continue;
      dist.set(key, d + 1);
      queue.push(next);
    }
  }
  return dist;
}

export function bfsPath(chamber, start, goal, passable) {
  const cameFrom = new Map();
  const queue = [{ x: start.x, y: start.y }];
  cameFrom.set(start.y * chamber.width + start.x, null);
  while (queue.length > 0) {
    const cur = queue.shift();
    if (cur.x === goal.x && cur.y === goal.y) break;
    for (const next of openNeighbours(chamber, cur.x, cur.y)) {
      const key = next.y * chamber.width + next.x;
      if (cameFrom.has(key)) continue;
      if (passable && !(next.x === goal.x && next.y === goal.y) && !passable(next.x, next.y)) continue;
      cameFrom.set(key, cur);
      queue.push(next);
    }
  }
  const goalKey = goal.y * chamber.width + goal.x;
  if (!cameFrom.has(goalKey)) return null;
  const path = [];
  let cur = { x: goal.x, y: goal.y };
  while (cur) {
    path.push(cur);
    cur = cameFrom.get(cur.y * chamber.width + cur.x);
  }
  return path.reverse();
}

export function verifySolvable(chamber) {
  const path = bfsPath(chamber, chamber.start, chamber.exit, null);
  return path !== null && path.length > 1;
}

function carveMaze(chamber, rng) {
  const visited = new Set();
  const stack = [{ x: chamber.start.x, y: chamber.start.y }];
  visited.add(chamber.start.y * chamber.width + chamber.start.x);
  while (stack.length > 0) {
    const cur = stack[stack.length - 1];
    const options = DIRECTIONS.filter((dir) => {
      const nx = cur.x + dir.dx;
      const ny = cur.y + dir.dy;
      return nx >= 0 && ny >= 0 && nx < chamber.width && ny < chamber.height &&
        !visited.has(ny * chamber.width + nx);
    });
    if (options.length === 0) {
      stack.pop();
      continue;
    }
    const dir = options[Math.floor(rng() * options.length)];
    const nx = cur.x + dir.dx;
    const ny = cur.y + dir.dy;
    cellAt(chamber, cur.x, cur.y).walls[dir.wall] = false;
    cellAt(chamber, nx, ny).walls[dir.opposite] = false;
    visited.add(ny * chamber.width + nx);
    stack.push({ x: nx, y: ny });
  }
}

function braidMaze(chamber, rng, braidFactor) {
  // Knock out some dead-end walls so wrong turns loop back instead of
  // always forcing a full retreat; the flood then decides which loop is open.
  for (const cell of chamber.cells) {
    const openCount = cell.walls.filter((w) => !w).length;
    if (openCount !== 1 || rng() > braidFactor) continue;
    const closed = DIRECTIONS.filter((dir) => {
      const nx = cell.x + dir.dx;
      const ny = cell.y + dir.dy;
      return cell.walls[dir.wall] && nx >= 0 && ny >= 0 && nx < chamber.width && ny < chamber.height;
    });
    if (closed.length === 0) continue;
    const dir = closed[Math.floor(rng() * closed.length)];
    cell.walls[dir.wall] = false;
    cellAt(chamber, cell.x + dir.dx, cell.y + dir.dy).walls[dir.opposite] = false;
  }
}

function paintElevation(chamber, rng) {
  // Smooth low ground: coarse random field, bilinearly sampled, so whole
  // corridors flood together instead of single random cells.
  const coarseW = Math.ceil(chamber.width / 4) + 1;
  const coarseH = Math.ceil(chamber.height / 4) + 1;
  const coarse = [];
  for (let i = 0; i < coarseW * coarseH; i++) coarse.push(rng());
  for (const cell of chamber.cells) {
    const gx = cell.x / 4;
    const gy = cell.y / 4;
    const x0 = Math.floor(gx);
    const y0 = Math.floor(gy);
    const fx = gx - x0;
    const fy = gy - y0;
    const sample = (cx, cy) => coarse[Math.min(cy, coarseH - 1) * coarseW + Math.min(cx, coarseW - 1)];
    const top = sample(x0, y0) * (1 - fx) + sample(x0 + 1, y0) * fx;
    const bottom = sample(x0, y0 + 1) * (1 - fx) + sample(x0 + 1, y0 + 1) * fx;
    cell.elevation = Math.max(0.04, Math.min(0.96, top * (1 - fy) + bottom * fy + (rng() - 0.5) * 0.08));
    cell.glyph = Math.floor(rng() * 5);
    cell.tone = rng();
  }
  // The true route stays on higher stone: it can wade, never seal shut,
  // while low side corridors drown first and change the best route.
  for (const step of chamber.solution) {
    const cell = cellAt(chamber, step.x, step.y);
    cell.elevation = Math.max(cell.elevation, 0.58 + rng() * 0.2);
  }
}

function deadEndsByDistance(chamber) {
  const dist = bfsDistances(chamber, chamber.start, null);
  return chamber.cells
    .filter((cell) => cell.walls.filter((w) => !w).length === 1)
    .filter((cell) => !(cell.x === chamber.start.x && cell.y === chamber.start.y))
    .filter((cell) => !(cell.x === chamber.exit.x && cell.y === chamber.exit.y))
    .sort((a, b) => (dist.get(b.y * chamber.width + b.x) || 0) - (dist.get(a.y * chamber.width + a.x) || 0));
}

function placeFeatures(chamber, config, rng) {
  const taken = new Set([
    chamber.start.y * chamber.width + chamber.start.x,
    chamber.exit.y * chamber.width + chamber.exit.x,
  ]);
  const deadEnds = deadEndsByDistance(chamber);
  const spreadPick = (count, minGap) => {
    const picked = [];
    for (const cell of deadEnds) {
      if (picked.length >= count) break;
      const key = cell.y * chamber.width + cell.x;
      if (taken.has(key)) continue;
      if (picked.some((p) => Math.abs(p.x - cell.x) + Math.abs(p.y - cell.y) < minGap)) continue;
      picked.push(cell);
      taken.add(key);
    }
    // Fall back to any far cell if dead ends run short.
    if (picked.length < count) {
      const dist = bfsDistances(chamber, chamber.start, null);
      const far = [...chamber.cells].sort(
        (a, b) => (dist.get(b.y * chamber.width + b.x) || 0) - (dist.get(a.y * chamber.width + a.x) || 0),
      );
      for (const cell of far) {
        if (picked.length >= count) break;
        const key = cell.y * chamber.width + cell.x;
        if (taken.has(key)) continue;
        picked.push(cell);
        taken.add(key);
      }
    }
    return picked;
  };
  chamber.beacons = spreadPick(config.beacons, 6).map((cell, i) => ({
    id: i, x: cell.x, y: cell.y, lit: false, litAt: 0,
  }));
  chamber.relics = spreadPick(config.relics, 5).map((cell, i) => ({
    id: i, x: cell.x, y: cell.y, taken: false,
  }));
  chamber.key = null;
  if (config.needsKey) {
    const spot = spreadPick(1, 0)[0];
    if (spot) chamber.key = { x: spot.x, y: spot.y, taken: false };
  }
  for (const feature of [...chamber.beacons, ...chamber.relics, ...(chamber.key ? [chamber.key] : [])]) {
    cellAt(chamber, feature.x, feature.y).elevation = Math.max(
      cellAt(chamber, feature.x, feature.y).elevation, 0.74,
    );
  }
  void rng;
}

export function generateChamber(config, seed) {
  const rng = seededRng(seed);
  const chamber = {
    name: config.name,
    subtitle: config.subtitle,
    width: config.width,
    height: config.height,
    cells: [],
    start: { x: 0, y: config.height - 1 },
    exit: { x: config.width - 1, y: 0 },
    beacons: [],
    relics: [],
    key: null,
    solution: [],
    optimalSteps: 0,
    solvable: false,
  };
  for (let y = 0; y < config.height; y++) {
    for (let x = 0; x < config.width; x++) {
      chamber.cells.push({ x, y, walls: [true, true, true, true], elevation: 0.5, glyph: 0, tone: 0 });
    }
  }
  carveMaze(chamber, rng);
  braidMaze(chamber, rng, config.braid);
  chamber.solution = bfsPath(chamber, chamber.start, chamber.exit, null) || [];
  chamber.optimalSteps = Math.max(1, chamber.solution.length - 1);
  paintElevation(chamber, rng);
  placeFeatures(chamber, config, rng);
  chamber.solvable = verifySolvable(chamber);
  return chamber;
}
