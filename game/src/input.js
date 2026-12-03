// Keyboard and mouse input. The race reads one plain `input` object per step:
// arrows or WASD drive, Space is the handbrake, Shift spends nitro, Enter
// starts and restarts, P pauses. Buttons on the title and results screens are
// plain canvas rectangles the mouse can click, tracked here too.

export function createInput(canvas) {
  const keys = new Set();
  const input = {
    throttle: 0,
    steer: 0,
    handbrake: false,
    boost: false,
    startPressed: false,
    enterPressed: false,
    pausePressed: false,
    click: null, // {x, y} in canvas coordinates, consumed by the race
    keys,
  };

  const down = (event) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) event.preventDefault();
    if (event.code === 'Enter' && !event.repeat) { input.startPressed = true; input.enterPressed = true; }
    if ((event.code === 'KeyP' || event.code === 'Escape') && !event.repeat) input.pausePressed = true;
    keys.add(event.code);
  };
  const up = (event) => keys.delete(event.code);
  window.addEventListener('keydown', down);
  window.addEventListener('keyup', up);
  window.addEventListener('blur', () => keys.clear());
  canvas.addEventListener('pointerdown', (event) => {
    const rect = canvas.getBoundingClientRect();
    input.click = {
      x: (event.clientX - rect.left) * (canvas.width / rect.width),
      y: (event.clientY - rect.top) * (canvas.height / rect.height),
    };
    input.startPressed = true;
  });

  /** Refresh the held-key fields; called once per step by the race. */
  input.poll = () => {
    const held = (code) => keys.has(code);
    input.throttle = (held('ArrowUp') || held('KeyW') ? 1 : 0) - (held('ArrowDown') || held('KeyS') ? 1 : 0);
    input.steer = (held('ArrowRight') || held('KeyD') ? 1 : 0) - (held('ArrowLeft') || held('KeyA') ? 1 : 0);
    input.handbrake = held('Space');
    input.boost = held('ShiftLeft') || held('ShiftRight');
  };
  /** Take the click if one landed since the last call. */
  input.takeClick = () => {
    const click = input.click;
    input.click = null;
    return click;
  };
  return input;
}
