// cars.js — the six cars of the field (silhouette, colours, handling) and
// the arcade physics step: velocity split into forward/lateral parts so
// grip, drift and off-road slowdown all fall out of one small model.

const CAR_DEFS = [
  { name: 'YOU', driver: 'You', shape: 'gt', body: '#19c2e6', accent: '#0b3d54', topSpeed: 342, accel: 215, grip: 7.2, turn: 2.35 },
  { name: 'VIPER', driver: 'R. Viper', shape: 'f1', body: '#e63946', accent: '#ffffff', topSpeed: 352, accel: 205, grip: 8.0, turn: 2.5 },
  { name: 'DUSTER', driver: 'M. Duster', shape: 'buggy', body: '#f59e0b', accent: '#3f2a05', topSpeed: 330, accel: 228, grip: 6.2, turn: 2.2 },
  { name: 'NOCTURNE', driver: 'S. Nocturne', shape: 'coupe', body: '#8b5cf6', accent: '#1e1033', topSpeed: 346, accel: 210, grip: 7.6, turn: 2.42 },
  { name: 'BRUISER', driver: 'T. Bruiser', shape: 'muscle', body: '#22c55e', accent: '#052e16', topSpeed: 338, accel: 232, grip: 6.6, turn: 2.12 },
  { name: 'PEBBLE', driver: 'K. Pebble', shape: 'kart', body: '#facc15', accent: '#713f12', topSpeed: 326, accel: 222, grip: 8.4, turn: 2.62 },
];

const CAR_RADIUS = 19; // collision circle, world units
const KMH = 0.55; // world units per second -> km/h for the speed readout

function makeCar(def, index, slot) {
  return {
    def,
    index,
    x: slot.x,
    y: slot.y,
    angle: Math.atan2(slot.ty, slot.tx),
    vx: 0,
    vy: 0,
    steerVis: 0, // smoothed steering for drawing the front wheels
    hint: 0, // last nearest centerline sample
    s: 0, // arc length along the lap
    lateral: 0,
    progress: 0, // total race distance (laps * length + s)
    lap: 1,
    lapStart: 0,
    lastLap: 0,
    bestLap: 0,
    finished: false,
    finishTime: 0,
    offroad: false,
    scraping: false,
    drifting: false,
    onSlick: false,
    draft: 0, // slipstream charge 0..1
    boostTime: 0, // seconds of boost left
    boostPower: 0,
    wrongWay: false,
    skid: 0, // 0..1 how much the tires are sliding (for marks/particles)
  };
}

// One physics step. input = { throttle, steer, handbrake, boost }.
function stepCar(car, input, dt, track) {
  const def = car.def;
  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  const rx = -fy;
  const ry = fx;

  let vForward = car.vx * fx + car.vy * fy;
  let vLateral = car.vx * rx + car.vy * ry;

  const near = track.nearest(car.x, car.y, car.hint);
  car.hint = near.index;
  car.s = track.wrapS(near.s);
  car.lateral = near.lateral;
  car.offroad = Math.abs(near.lateral) > track.ROAD_HALF;

  // Steering: turn rate grows with speed, then eases off near top speed.
  // A floor keeps some authority at a crawl so a stopped car can turn away
  // from a barrier instead of being pinned forever.
  const speedFactor = Math.max(0.35, Math.min(1, Math.abs(vForward) / 90)) * (1 - 0.35 * Math.min(1, Math.abs(vForward) / def.topSpeed));
  const turnRate = def.turn * speedFactor * (vForward < -1 ? -1 : 1);
  car.angle += input.steer * turnRate * dt;
  car.steerVis += (input.steer - car.steerVis) * Math.min(1, dt * 10);

  // Grip: lateral velocity bleeds away; handbrake or oil lets it live (drift).
  let grip = def.grip;
  if (input.handbrake) grip *= 0.32;
  if (car.onSlick) grip *= 0.22;
  if (car.offroad) grip *= 0.8;
  vLateral *= Math.exp(-grip * dt);
  car.skid = Math.min(1, Math.abs(vLateral) / 120);
  car.drifting = Math.abs(vLateral) > 55 && Math.abs(vForward) > 60;

  // Engine, brake and drag along the heading.
  const boosting = car.boostTime > 0;
  const top = def.topSpeed * (boosting ? 1.24 : 1) * (car.offroad ? 0.62 : 1);
  if (input.throttle > 0) {
    const room = Math.max(0, 1 - vForward / top);
    vForward += def.accel * input.throttle * (0.35 + 0.65 * room) * dt;
    if (boosting) vForward += car.boostPower * dt;
  } else if (input.throttle < 0) {
    if (vForward > 8) vForward += input.throttle * 340 * dt; // brake
    else vForward = Math.max(-70, vForward + input.throttle * 120 * dt); // reverse
  }
  vForward -= vForward * (car.offroad ? 0.55 : 0.12) * dt; // rolling drag
  vForward -= vForward * Math.abs(vForward) * 0.00012 * dt; // air drag
  if (input.handbrake) vForward -= vForward * 0.5 * dt;

  // Recompose velocity in the (possibly rotated) heading frame.
  const nfx = Math.cos(car.angle);
  const nfy = Math.sin(car.angle);
  car.vx = nfx * vForward + -nfy * vLateral;
  car.vy = nfy * vForward + nfx * vLateral;
  car.x += car.vx * dt;
  car.y += car.vy * dt;

  // Soft barrier beyond the kerbs: clamp back inside, cancel the outward
  // velocity (with a slight bounce), and scrub speed gently — frame-rate
  // independent, so a car can slide along the wall and drive away again
  // instead of being glued to it.
  car.scraping = false;
  const after = track.nearest(car.x, car.y, car.hint);
  car.hint = after.index;
  const limit = track.ROAD_HALF + track.KERB + 14;
  if (Math.abs(after.lateral) > limit) {
    const frame = track.frameAt(after.s);
    const clamped = Math.sign(after.lateral) * (limit - 1);
    car.x = frame.x + frame.nx * clamped;
    car.y = frame.y + frame.ny * clamped;
    const outward = car.vx * frame.nx * Math.sign(after.lateral) + car.vy * frame.ny * Math.sign(after.lateral);
    if (outward > 0) {
      car.vx -= frame.nx * Math.sign(after.lateral) * outward * 1.15;
      car.vy -= frame.ny * Math.sign(after.lateral) * outward * 1.15;
    }
    const scrub = Math.exp(-1.6 * dt);
    car.vx *= scrub;
    car.vy *= scrub;
    car.scraping = Math.abs(vForward) > 40;
  }

  car.s = track.wrapS(after.s);
  car.lateral = after.lateral;
  if (car.boostTime > 0) car.boostTime = Math.max(0, car.boostTime - dt);
  return car;
}

// Circle-vs-circle car collisions: separate, swap a little momentum.
function collideCars(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d2 = dx * dx + dy * dy;
  const min = CAR_RADIUS * 2;
  if (d2 >= min * min || d2 === 0) return false;
  const d = Math.sqrt(d2);
  const nx = dx / d;
  const ny = dy / d;
  const push = (min - d) / 2;
  a.x -= nx * push;
  a.y -= ny * push;
  b.x += nx * push;
  b.y += ny * push;
  const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
  if (rel < 0) {
    const impulse = -rel * 0.55;
    a.vx -= nx * impulse;
    a.vy -= ny * impulse;
    b.vx += nx * impulse;
    b.vy += ny * impulse;
    a.scraping = b.scraping = true;
  }
  return true;
}

function carSpeedKmh(car) {
  return Math.round(Math.hypot(car.vx, car.vy) * KMH);
}
