// Keyboard and mouse input. Translates raw events into game intents and
// hands them to main.js through callbacks; holds no game state itself.

const KEY_DIRS = {
  ArrowUp: [0, -1], KeyW: [0, -1],
  ArrowDown: [0, 1], KeyS: [0, 1],
  ArrowLeft: [-1, 0], KeyA: [-1, 0],
  ArrowRight: [1, 0], KeyD: [1, 0],
};

export function attachInput(canvas, handlers) {
  const held = [];
  const dirOf = (code) => KEY_DIRS[code];

  window.addEventListener('keydown', (event) => {
    const dir = dirOf(event.code);
    if (dir) {
      event.preventDefault();
      if (!held.includes(event.code)) held.push(event.code);
      handlers.onDirection(dir[0], dir[1], event.shiftKey);
      return;
    }
    if (event.code === 'Space') {
      event.preventDefault();
      handlers.onDash();
    } else if (event.code === 'KeyP' || event.code === 'Escape') handlers.onPause();
    else if (event.code === 'KeyH') handlers.onHelp();
    else if (event.code === 'KeyR') handlers.onRestart();
    else if (event.code === 'KeyM') handlers.onMute();
    else if (event.code === 'Enter') handlers.onConfirm();
  });

  window.addEventListener('keyup', (event) => {
    const i = held.indexOf(event.code);
    if (i >= 0) held.splice(i, 1);
  });

  canvas.addEventListener('pointerdown', (event) => {
    const rect = canvas.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * canvas.width;
    const y = ((event.clientY - rect.top) / rect.height) * canvas.height;
    handlers.onClick(x, y);
  });

  return {
    /** Most recently pressed still-held direction, or null. */
    heldDirection() {
      for (let i = held.length - 1; i >= 0; i--) {
        const dir = dirOf(held[i]);
        if (dir) return dir;
      }
      return null;
    },
  };
}
