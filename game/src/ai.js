// ai.js — rival drivers. Each one aims at a point on the racing line ahead
// of the car, brakes for curvature it can see coming, avoids traffic, and
// rubber-bands gently toward the player's pace so the field stays close.

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function makeAiDriver(rng, skill) {
  return {
    skill, // 0..1 — braking points, line discipline, top-speed use
    offset: rng.range(-26, 26), // preferred lateral line
    offsetTarget: 0,
    wander: rng.range(2, 6), // seconds between line changes
    aggression: rng.range(0.3, 1),
    stuckTime: 0,
    reverseTime: 0,

    update(car, field, dt, track, playerProgress) {
      const speedNow = Math.hypot(car.vx, car.vy);
      // Stuck recovery: pinned against a barrier or another car for a
      // while -> back up briefly with opposite lock, then drive on.
      if (speedNow < 18) this.stuckTime += dt;
      else this.stuckTime = 0;
      if (this.stuckTime > 1.1 && this.reverseTime <= 0) this.reverseTime = 0.8;
      if (this.reverseTime > 0) {
        this.reverseTime -= dt;
        this.stuckTime = 0;
        const target = track.posAt(car.s + 80, this.offset);
        const wanted = Math.atan2(target.y - car.y, target.x - car.x);
        const steer = clamp(-wrapAngle(wanted - car.angle) * 2.2, -1, 1);
        return { throttle: -1, steer, handbrake: false, boost: false };
      }
      this.wander -= dt;
      if (this.wander <= 0) {
        this.wander = 2 + rng.next() * 5;
        this.offsetTarget = (rng.next() * 2 - 1) * (18 + this.aggression * 22);
      }
      this.offset += (this.offsetTarget - this.offset) * Math.min(1, dt * 0.7);

      const speed = Math.hypot(car.vx, car.vy);
      const lookahead = 70 + speed * (0.55 + this.skill * 0.35);

      // Traffic: if someone is just ahead on our line, step aside.
      let avoid = 0;
      for (const other of field) {
        if (other === car) continue;
        const gap = other.progress - car.progress;
        if (gap > 4 && gap < 90 && Math.abs(other.lateral - this.offset) < 26) {
          avoid = other.lateral > this.offset ? -30 : 30;
          break;
        }
      }

      const target = track.posAt(car.s + lookahead, clamp(this.offset + avoid, -40, 40));
      const wanted = Math.atan2(target.y - car.y, target.x - car.x);
      const steer = clamp(wrapAngle(wanted - car.angle) * 2.2, -1, 1);

      // Corner speed from the sharpest curvature in the braking zone.
      let sharpest = 0;
      for (let d = 40; d < 40 + speed * 1.1; d += 40) {
        const c = Math.abs(track.frameAt(car.s + d).curve);
        if (c > sharpest) sharpest = c;
      }
      const latBudget = 1500 + this.skill * 900; // lateral accel the driver trusts
      let targetSpeed = sharpest > 0.0004 ? Math.sqrt(latBudget / sharpest) : car.def.topSpeed;
      targetSpeed = Math.min(targetSpeed, car.def.topSpeed * (0.9 + this.skill * 0.1));

      // Rubber band: stretch or shrink pace by the gap to the player (±7%).
      const gapToPlayer = car.progress - playerProgress;
      const band = clamp(-gapToPlayer / 2600, -0.07, 0.07);
      targetSpeed *= 1 + band;

      let throttle = 1;
      if (speed > targetSpeed + 12) throttle = -0.85;
      else if (speed > targetSpeed) throttle = 0.15;

      // Spend a charged draft on a straight.
      const boost = car.draft >= 0.55 && sharpest < 0.004 && speed > 150;
      return { throttle, steer, handbrake: false, boost };
    },
  };
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}
