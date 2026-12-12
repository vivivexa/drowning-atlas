// input.js — keyboard and mouse for the desktop cartographer.
// WASD/arrows walk cell to cell, a click pathfinds there (or lights a
// beacon), the wheel zooms the atlas, P pauses, R restarts, M mutes.

export const KEY_DIRECTIONS = {
  ArrowUp: { dx: 0, dy: -1 }, KeyW: { dx: 0, dy: -1 },
  ArrowRight: { dx: 1, dy: 0 }, KeyD: { dx: 1, dy: 0 },
  ArrowDown: { dx: 0, dy: 1 }, KeyS: { dx: 0, dy: 1 },
  ArrowLeft: { dx: -1, dy: 0 }, KeyA: { dx: -1, dy: 0 },
};

export function attachInput(canvas, handlers) {
  const held = new Set();
  window.addEventListener("keydown", (event) => {
    if (KEY_DIRECTIONS[event.code]) {
      event.preventDefault();
      if (!held.has(event.code)) handlers.onDirectionPress(KEY_DIRECTIONS[event.code]);
      held.add(event.code);
      handlers.onHeldChange(heldDirections(held));
    } else if (event.code === "KeyP" || event.code === "Escape") {
      handlers.onPause();
    } else if (event.code === "KeyR") {
      handlers.onRestart();
    } else if (event.code === "KeyM") {
      handlers.onMute();
    } else if (event.code === "Enter" || event.code === "Space") {
      event.preventDefault();
      handlers.onConfirm();
    }
  });
  window.addEventListener("keyup", (event) => {
    if (held.delete(event.code)) handlers.onHeldChange(heldDirections(held));
  });
  window.addEventListener("blur", () => {
    held.clear();
    handlers.onHeldChange([]);
  });
  canvas.addEventListener("pointerdown", (event) => {
    const rect = canvas.getBoundingClientRect();
    const px = ((event.clientX - rect.left) / rect.width) * canvas.width;
    const py = ((event.clientY - rect.top) / rect.height) * canvas.height;
    handlers.onClick(px, py);
  });
  canvas.addEventListener("wheel", (event) => {
    event.preventDefault();
    handlers.onZoom(event.deltaY < 0 ? 1 : -1);
  }, { passive: false });
  return { heldDirections: () => heldDirections(held) };
}

export function heldDirections(heldCodes) {
  const dirs = [];
  for (const code of heldCodes) {
    const dir = KEY_DIRECTIONS[code];
    if (dir && !dirs.some((d) => d.dx === dir.dx && d.dy === dir.dy)) dirs.push(dir);
  }
  return dirs;
}
