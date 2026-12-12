// minimap.js — the atlas itself: a parchment map that inks in as you walk.
// Visited stone is drawn in teal ink, beacons in amber, the gate in gold;
// uncharted chambers stay blank parchment, so progress is visible at a glance.

export function createAtlas(width, height) {
  return { width, height, inked: new Uint8Array(width * height), inkedTotal: 0 };
}

export function inkCell(atlas, x, y) {
  if (x < 0 || y < 0 || x >= atlas.width || y >= atlas.height) return 0;
  const index = y * atlas.width + x;
  if (atlas.inked[index]) return 0;
  atlas.inked[index] = 1;
  atlas.inkedTotal++;
  return 1;
}

export function inkAround(atlas, cx, cy, radius) {
  let added = 0;
  for (let y = cy - radius; y <= cy + radius; y++) {
    for (let x = cx - radius; x <= cx + radius; x++) {
      if (Math.hypot(x - cx, y - cy) <= radius + 0.4) added += inkCell(atlas, x, y);
    }
  }
  return added;
}

export function inkPath(atlas, path, radius) {
  let added = 0;
  for (const step of path) added += inkAround(atlas, step.x, step.y, radius);
  return added;
}

export function chartedPercent(atlas) {
  return Math.round((atlas.inkedTotal / (atlas.width * atlas.height)) * 100);
}

export function drawAtlas(ctx, chamber, atlas, player, rect, zoom, tide) {
  const { x, y, w, h } = rect;
  ctx.save();
  ctx.fillStyle = "#e9d7ab";
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = "#8a6b3a";
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
  // Clip to the parchment so a zoomed atlas crops around the cartographer.
  ctx.beginPath();
  ctx.rect(x + 3, y + 3, w - 6, h - 6);
  ctx.clip();
  const cellW = ((w - 12) / chamber.width) * zoom;
  const cellH = ((h - 12) / chamber.height) * zoom;
  const originX = x + w / 2 - (player.px + 0.5) * cellW;
  const originY = y + h / 2 - (player.py + 0.5) * cellH;
  const clampedX = zoom <= 1 ? x + 6 : Math.min(x + 6, Math.max(x + w - 6 - chamber.width * cellW, originX));
  const clampedY = zoom <= 1 ? y + 6 : Math.min(y + 6, Math.max(y + h - 6 - chamber.height * cellH, originY));
  for (const cell of chamber.cells) {
    const px = clampedX + cell.x * cellW;
    const py = clampedY + cell.y * cellH;
    if (px + cellW < x || py + cellH < y || px > x + w || py > y + h) continue;
    const inked = atlas.inked[cell.y * chamber.width + cell.x];
    if (!inked) {
      ctx.fillStyle = "rgba(138,107,58,0.16)";
      ctx.fillRect(px, py, cellW, cellH);
      continue;
    }
    const flooded = tide > cell.elevation;
    ctx.fillStyle = flooded ? "#2b7d8c" : "#f4e8c4";
    ctx.fillRect(px, py, cellW, cellH);
    ctx.strokeStyle = "#14505c";
    ctx.lineWidth = Math.max(1, cellW * 0.16);
    ctx.beginPath();
    if (cell.walls[0]) { ctx.moveTo(px, py); ctx.lineTo(px + cellW, py); }
    if (cell.walls[1]) { ctx.moveTo(px + cellW, py); ctx.lineTo(px + cellW, py + cellH); }
    if (cell.walls[2]) { ctx.moveTo(px, py + cellH); ctx.lineTo(px + cellW, py + cellH); }
    if (cell.walls[3]) { ctx.moveTo(px, py); ctx.lineTo(px, py + cellH); }
    ctx.stroke();
  }
  const dot = (cx, cy, radius, fill, ring) => {
    const px = clampedX + (cx + 0.5) * cellW;
    const py = clampedY + (cy + 0.5) * cellH;
    ctx.beginPath();
    ctx.arc(px, py, radius, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
    if (ring) {
      ctx.strokeStyle = ring;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
  };
  for (const beacon of chamber.beacons) {
    dot(beacon.x, beacon.y, Math.max(2.4, cellW * 0.3), beacon.lit ? "#f5a623" : "#b9a888", "#6b4a12");
  }
  for (const relic of chamber.relics) {
    if (!relic.taken) dot(relic.x, relic.y, Math.max(2, cellW * 0.22), "#8e5bd6", "#4a2a73");
  }
  if (chamber.key && !chamber.key.taken) {
    dot(chamber.key.x, chamber.key.y, Math.max(2.6, cellW * 0.32), "#ffd94d", "#7a5a00");
  }
  // The gate is always marked in gold: the way out is worth finding.
  const gateX = clampedX + (chamber.exit.x + 0.5) * cellW;
  const gateY = clampedY + (chamber.exit.y + 0.5) * cellH;
  ctx.fillStyle = "#c98f00";
  ctx.strokeStyle = "#5e4300";
  ctx.lineWidth = 1.4;
  const s = Math.max(4, cellW * 0.42);
  ctx.beginPath();
  ctx.moveTo(gateX, gateY - s);
  ctx.lineTo(gateX + s * 0.32, gateY - s * 0.32);
  ctx.lineTo(gateX + s, gateY);
  ctx.lineTo(gateX + s * 0.32, gateY + s * 0.32);
  ctx.lineTo(gateX, gateY + s);
  ctx.lineTo(gateX - s * 0.32, gateY + s * 0.32);
  ctx.lineTo(gateX - s, gateY);
  ctx.lineTo(gateX - s * 0.32, gateY - s * 0.32);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  dot(player.px, player.py, Math.max(3, cellW * 0.34), "#ffffff", "#0d3b47");
  ctx.restore();
}
