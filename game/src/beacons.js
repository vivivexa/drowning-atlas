// beacons.js — amber beacons: the tool that fights the flood.
// Lighting one pushes the tide back, holds it for a while, widens the
// cartographer's sight, and inks the atlas permanently around it.

import { pushTideBack } from "./flood.js";

export const BEACON_TIDE_PUSH = 0.17;
export const BEACON_HOLD_SECONDS = 14;
export const BEACON_INK_RADIUS = 4;
export const BEACON_SCORE = 150;

export function beaconAt(chamber, x, y) {
  return chamber.beacons.find((b) => b.x === x && b.y === y) || null;
}

export function litBeaconCount(chamber) {
  return chamber.beacons.filter((b) => b.lit).length;
}

export function sightRadius(chamber) {
  return 4.2 + litBeaconCount(chamber) * 0.9;
}

export function lightBeacon(chamber, beacon, flood, inkAround, nowSeconds) {
  if (!beacon || beacon.lit) return null;
  beacon.lit = true;
  beacon.litAt = nowSeconds;
  const tideDrop = pushTideBack(flood, BEACON_TIDE_PUSH, BEACON_HOLD_SECONDS);
  const inked = inkAround(beacon.x, beacon.y, BEACON_INK_RADIUS);
  return { tideDrop, inked, points: BEACON_SCORE };
}

export function nearestUnlitBeacon(chamber, x, y) {
  let best = null;
  let bestDist = Infinity;
  for (const beacon of chamber.beacons) {
    if (beacon.lit) continue;
    const dist = Math.abs(beacon.x - x) + Math.abs(beacon.y - y);
    if (dist < bestDist) {
      bestDist = dist;
      best = beacon;
    }
  }
  return best;
}
