// input.js — keyboard and mouse driving. Arrows/WASD steer and pedal,
// Shift is the handbrake, Space spends a charged draft boost. Holding the
// mouse steers toward the pointer side and the on-screen buttons mirror
// the keys, so the game is playable with keyboard and mouse alike.

function createInput(canvas) {
  const keys = new Set();
  const mouse = { down: false, x: 0, y: 0 };
  const buttons = { left: false, right: false, gas: false, brake: false, boost: false };

  const GAME_KEYS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'ShiftRight'];

  window.addEventListener('keydown', (e) => {
    if (GAME_KEYS.includes(e.code)) e.preventDefault();
    keys.add(e.code);
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', () => keys.clear());

  canvas.addEventListener('pointerdown', (e) => {
    mouse.down = true;
    mouse.x = e.clientX;
    mouse.y = e.clientY;
  });
  window.addEventListener('pointermove', (e) => {
    mouse.x = e.clientX;
    mouse.y = e.clientY;
  });
  window.addEventListener('pointerup', () => {
    mouse.down = false;
  });

  function bindButton(id, name) {
    const el = document.getElementById(id);
    if (!el) return;
    const on = (e) => {
      e.preventDefault();
      buttons[name] = true;
      el.classList.add('active');
    };
    const off = () => {
      buttons[name] = false;
      el.classList.remove('active');
    };
    el.addEventListener('pointerdown', on);
    el.addEventListener('pointerup', off);
    el.addEventListener('pointerleave', off);
  }
  bindButton('btn-left', 'left');
  bindButton('btn-right', 'right');
  bindButton('btn-gas', 'gas');
  bindButton('btn-brake', 'brake');
  bindButton('btn-boost', 'boost');

  function read() {
    let steer = 0;
    if (keys.has('ArrowLeft') || keys.has('KeyA') || buttons.left) steer -= 1;
    if (keys.has('ArrowRight') || keys.has('KeyD') || buttons.right) steer += 1;
    if (steer === 0 && mouse.down) {
      const mid = window.innerWidth / 2;
      steer = mouse.x < mid - 30 ? -1 : mouse.x > mid + 30 ? 1 : 0;
    }
    let throttle = 0;
    if (keys.has('ArrowUp') || keys.has('KeyW') || buttons.gas || mouse.down) throttle = 1;
    if (keys.has('ArrowDown') || keys.has('KeyS') || buttons.brake) throttle = -1;
    return {
      throttle,
      steer,
      handbrake: keys.has('ShiftLeft') || keys.has('ShiftRight'),
      boost: keys.has('Space') || buttons.boost,
    };
  }

  function pressed(code) {
    return keys.has(code);
  }

  return { read, pressed };
}
