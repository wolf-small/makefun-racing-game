// main.js — SLIPSTREAM GP: race state machine and fixed-step loop.
// The twist: sit in a rival's slipstream to charge your draft meter, then
// spend it on a boost burst (Space). Boost pads help, oil slicks hurt.
// First to complete 3 laps against five AI rivals wins.

const TOTAL_LAPS = 3;
const STEP = 1 / 120;

const seed = seedFromUrl();
const scenery = TRACK.buildScenery(seed);
const canvas = document.getElementById('game');
const renderer = createRenderer(canvas, TRACK, scenery);
const hud = createHud(TRACK);
const input = createInput(canvas);
const audio = createAudio();

const state = {
  cars: [],
  drivers: [],
  phase: 'title', // title -> countdown -> race -> finished
  time: 0,
  raceTime: 0,
  countdownT: 0,
  totalLaps: TOTAL_LAPS,
  playerPosition: 6,
  snapCamera: true,
  wrongWayTimer: 0,
  lastProgressCheck: 0,
  shotMode: null,
};

function resetRace() {
  const rng = rngKit(seed ^ 0xca25);
  state.cars = CAR_DEFS.map((def, i) => {
    const slot = TRACK.gridSlot(i);
    const car = makeCar(def, i, slot);
    car.hint = Math.floor(((TRACK.length - 46 - Math.floor(i / 2) * 52) / TRACK.length) * TRACK.points.length);
    const near = TRACK.nearest(car.x, car.y, car.hint);
    car.s = TRACK.wrapS(near.s);
    car.prevS = car.s;
    car.progress = -46 - Math.floor(i / 2) * 52; // grid sits behind the line
    car.lastPadS = -9999;
    return car;
  });
  state.drivers = state.cars.map((car, i) => (i === 0 ? null : makeAiDriver(rngKit(seed + i * 131), 0.55 + rng.next() * 0.4)));
  state.raceTime = 0;
  state.countdownT = 0;
  state.snapCamera = true;
  state.playerPosition = 6;
  document.getElementById('results').classList.add('hidden');
  updateLights(0);
}

function updateProgress(car, dt) {
  let delta = car.s - car.prevS;
  if (delta < -TRACK.length / 2) delta += TRACK.length;
  if (delta > TRACK.length / 2) delta -= TRACK.length;
  car.progress += delta;
  car.prevS = car.s;
  const lap = Math.floor(car.progress / TRACK.length) + 1;
  // Count a lap only when the car has genuinely covered most of one since
  // the last counted crossing — a pile-up straddling the line must not
  // mint 0.7-second "laps". The lap number never goes backwards either.
  if (lap > car.lap && state.phase === 'race' && car.progress - (car.lapMark || 0) >= TRACK.length * 0.6) {
    car.lapMark = car.progress;
    car.lastLap = state.raceTime - car.lapStart;
    if (car.bestLap === 0 || car.lastLap < car.bestLap) car.bestLap = car.lastLap;
    car.lapStart = state.raceTime;
    if (car.index === 0) {
      if (lap === TOTAL_LAPS) hud.showMessage('FINAL LAP!', `last lap ${formatTime(car.lastLap)}`, 2.2, state.time);
      else if (lap <= TOTAL_LAPS) hud.showMessage(`LAP ${lap}`, `last lap ${formatTime(car.lastLap)}`, 2, state.time);
      audio.lap();
    }
  }
  car.lap = Math.max(car.lap, lap);
  if (!car.finished && car.progress >= TOTAL_LAPS * TRACK.length) {
    car.finished = true;
    car.finishTime = state.raceTime;
  }
  void dt;
}

function applySlipstreamAndPads(car, wantBoost, dt) {
  // Draft: tucked behind another car on roughly the same line.
  let drafting = false;
  for (const other of state.cars) {
    if (other === car) continue;
    const gap = other.progress - car.progress;
    if (gap > 6 && gap < 115 && Math.abs(other.lateral - car.lateral) < 24) {
      drafting = true;
      break;
    }
  }
  if (drafting && car.boostTime <= 0) car.draft = Math.min(1, car.draft + dt * 0.55);
  if (wantBoost && car.draft >= 0.3 && car.boostTime <= 0) {
    car.boostTime = 0.7 + car.draft * 1.1;
    car.boostPower = 300;
    car.draft = 0;
    if (car.index === 0) audio.boost();
  }
  // Boost pads.
  for (const pad of scenery.pads) {
    let d = Math.abs(TRACK.wrapS(car.s - pad.s + TRACK.length / 2) - TRACK.length / 2);
    if (d < 20 && Math.abs(car.lateral - pad.lateral) < 22 && Math.abs(car.progress - car.lastPadS) > 200) {
      car.lastPadS = car.progress;
      car.boostTime = Math.max(car.boostTime, 1.05);
      car.boostPower = 320;
      if (car.index === 0) audio.boost();
    }
  }
  // Oil slicks.
  car.onSlick = false;
  for (const slick of scenery.slicks) {
    const p = TRACK.posAt(slick.s, slick.lateral);
    const dx = car.x - p.x;
    const dy = car.y - p.y;
    if (dx * dx + dy * dy < slick.r * slick.r) {
      car.onSlick = true;
      break;
    }
  }
}

function stepRace(dt) {
  state.time += dt;
  if (state.phase === 'countdown') {
    state.countdownT += dt;
    const t = state.countdownT;
    const lit = t < 0.6 ? 0 : t < 1.4 ? 1 : t < 2.2 ? 2 : 3;
    updateLights(lit);
    if (t >= 0.6 && !state.beeped1) { audio.countdown(false); state.beeped1 = true; }
    if (t >= 1.4 && !state.beeped2) { audio.countdown(false); state.beeped2 = true; }
    if (t >= 2.2 && !state.beeped3) { audio.countdown(false); state.beeped3 = true; }
    if (t >= 3.0) {
      state.phase = 'race';
      state.raceTime = 0;
      for (const car of state.cars) car.lapStart = 0;
      updateLights(4);
      hud.showMessage('GO!', '', 1.2, state.time);
      audio.countdown(true);
    }
    return;
  }
  if (state.phase !== 'race') return;
  state.raceTime += dt;

  const playerInput = state.shotMode ? state.drivers[0].update(state.cars[0], state.cars, dt, TRACK, state.cars[0].progress) : input.read();
  for (let i = 0; i < state.cars.length; i++) {
    const car = state.cars[i];
    const driver = state.drivers[i];
    const inp = i === 0 ? playerInput : driver.update(car, state.cars, dt, TRACK, state.cars[0].progress);
    applySlipstreamAndPads(car, inp.boost, dt);
    stepCar(car, inp, dt, TRACK);
    updateProgress(car, dt);
  }
  for (let i = 0; i < state.cars.length; i++) {
    for (let j = i + 1; j < state.cars.length; j++) collideCars(state.cars[i], state.cars[j]);
  }

  const ranked = [...state.cars].sort((a, b) => b.progress - a.progress);
  state.playerPosition = ranked.indexOf(state.cars[0]) + 1;

  // Wrong-way nudge for the player.
  state.wrongWayTimer += dt;
  if (state.wrongWayTimer > 1) {
    const p = state.cars[0];
    if (p.progress < state.lastProgressCheck - 30 && Math.hypot(p.vx, p.vy) > 40) {
      hud.showMessage('WRONG WAY!', 'turn around', 1.4, state.time);
    }
    state.lastProgressCheck = p.progress;
    state.wrongWayTimer = 0;
  }

  if (state.cars[0].scraping && Math.random() < 0.3) audio.scrape();
  audio.engine(Math.min(1, Math.hypot(state.cars[0].vx, state.cars[0].vy) / 340), state.cars[0].boostTime > 0);

  if (state.cars[0].finished) finishRace(ranked);
}

function finishRace(ranked) {
  state.phase = 'finished';
  audio.finish();
  const f = TRACK.frameAt(0);
  renderer.spawnConfetti(f.x, f.y);
  const rows = ranked.map((car, i) => {
    const time = car.finished ? formatTime(car.finishTime) : `+${Math.max(0, Math.round((TOTAL_LAPS * TRACK.length - car.progress) / 55))}s`;
    const cls = car.index === 0 ? ' class="you"' : '';
    return `<tr${cls}><td>${ordinal(i + 1)}</td><td><span class="swatch" style="background:${car.def.body}"></span>${car.def.name}</td><td>${car.def.driver}</td><td>${time}</td><td>${formatTime(car.bestLap)}</td></tr>`;
  }).join('');
  document.getElementById('results-body').innerHTML = rows;
  document.getElementById('results-title').textContent = state.playerPosition === 1 ? 'YOU WIN!' : `FINISHED ${ordinal(state.playerPosition).toUpperCase()}`;
  document.getElementById('results').classList.remove('hidden');
}

function updateLights(lit) {
  const lights = document.querySelectorAll('.light');
  lights.forEach((el, i) => {
    el.classList.toggle('on', lit === 4 ? false : i < lit);
    el.classList.toggle('go', lit === 4);
  });
  document.getElementById('lights').style.opacity = lit === 4 ? '0' : '1';
}

function startCountdown() {
  state.phase = 'countdown';
  state.countdownT = 0;
  state.beeped1 = state.beeped2 = state.beeped3 = false;
  document.getElementById('title').classList.add('hidden');
  audio.unlock();
}

// ---------- screenshot scenes (?shot=grid|race|boost|finish) ----------
function setupShot(mode) {
  state.shotMode = mode;
  document.getElementById('title').classList.add('hidden');
  resetRace();
  // In shot scenes the player car is AI-driven too.
  state.drivers[0] = makeAiDriver(rngKit(seed + 999), 0.85);
  if (mode === 'grid') {
    state.phase = 'countdown';
    state.countdownT = 1.5;
    updateLights(2);
    return;
  }
  state.phase = 'race';
  state.raceTime = 0;
  for (const car of state.cars) car.lapStart = 0;
  updateLights(4);
  const run = (seconds) => {
    const steps = Math.floor(seconds / STEP);
    for (let i = 0; i < steps; i++) stepRace(STEP);
  };
  if (mode === 'race') {
    run(6);
  } else if (mode === 'boost') {
    run(9);
    const p = state.cars[0];
    p.draft = 0.9;
    p.boostTime = 1.6;
    p.boostPower = 320;
    run(0.7);
  } else if (mode === 'finish') {
    run(240);
    if (state.phase !== 'finished') {
      const ranked = [...state.cars].sort((a, b) => b.progress - a.progress);
      finishRace(ranked);
    }
    run(0.5);
  }
  state.snapCamera = true;
}

// ---------- boot ----------
resetRace();
renderer.resize();
window.addEventListener('resize', () => renderer.resize());

const shotParam = new URLSearchParams(window.location.search).get('shot');
if (shotParam) {
  setupShot(shotParam);
  renderer.draw(state, 1 / 60);
  hud.update(state);
  state.snapCamera = false;
  renderer.draw(state, 1 / 60);
  hud.update(state);
} else {
  let last = performance.now();
  let acc = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    let dt = (now - last) / 1000;
    last = now;
    if (dt > 0.25) dt = 0.25;
    acc += dt;
    while (acc >= STEP) {
      stepRace(STEP);
      acc -= STEP;
    }
    renderer.draw(state, dt);
    hud.update(state);
    state.snapCamera = false;
    if (input.pressed('Enter') && state.phase === 'title') startCountdown();
    if (input.pressed('KeyR') && state.phase !== 'title') {
      resetRace();
      startCountdown();
    }
  }
  requestAnimationFrame(frame);
  document.getElementById('title').addEventListener('click', () => {
    if (state.phase === 'title') startCountdown();
  });
  document.getElementById('btn-restart').addEventListener('click', () => {
    resetRace();
    startCountdown();
  });
  document.getElementById('btn-mute').addEventListener('click', (e) => {
    const muted = e.target.textContent === 'SOUND ON';
    e.target.textContent = muted ? 'SOUND OFF' : 'SOUND ON';
    audio.setMuted(muted);
  });
}
