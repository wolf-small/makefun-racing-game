// track.js — the circuit: a closed Catmull-Rom spline sampled into a
// centerline with arc length, tangents, normals and curvature, plus the
// scenery, boost pads, oil slicks and start grid placed around it.
// Everything else (physics, AI, rendering, minimap) reads geometry from here.

const TRACK = (() => {
  const ROAD_HALF = 58; // half the road width in world units
  const KERB = 11; // red/white kerb width beyond the asphalt
  const SAMPLES = 720; // centerline samples around the whole lap

  // Control points of the circuit, in driving order, starting mid-way along
  // the long bottom straight (so the start line and grid sit on a straight).
  // Collinear points keep the straights straight under Catmull-Rom; then a
  // fast sweeper up the right side, an S-bend across the top and a tight
  // hairpin on the left that rewards braking early.
  const CONTROL = [
    [1150, 1450], [1600, 1450], [2000, 1380], [2250, 1150], [2300, 800],
    [2180, 480], [1900, 320], [1500, 300], [1150, 300], [900, 420],
    [700, 320], [420, 480], [330, 780], [420, 1080], [300, 1280],
    [250, 1450], [700, 1450],
  ];

  function catmullRom(p0, p1, p2, p3, t) {
    const t2 = t * t;
    const t3 = t2 * t;
    return {
      x: 0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
      y: 0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
    };
  }

  // Sample the closed spline evenly by segment, then measure arc length.
  const raw = [];
  const perSegment = Math.floor(SAMPLES / CONTROL.length);
  for (let i = 0; i < CONTROL.length; i++) {
    const p0 = CONTROL[(i - 1 + CONTROL.length) % CONTROL.length];
    const p1 = CONTROL[i];
    const p2 = CONTROL[(i + 1) % CONTROL.length];
    const p3 = CONTROL[(i + 2) % CONTROL.length];
    for (let j = 0; j < perSegment; j++) raw.push(catmullRom(p0, p1, p2, p3, j / perSegment));
  }

  const points = [];
  let length = 0;
  for (let i = 0; i < raw.length; i++) {
    const a = raw[i];
    const b = raw[(i + 1) % raw.length];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const segLen = Math.hypot(dx, dy) || 0.0001;
    points.push({ x: a.x, y: a.y, s: length, tx: dx / segLen, ty: dy / segLen, segLen });
    length += segLen;
  }
  // Normals and smoothed curvature (angle change per unit length).
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    p.nx = -p.ty;
    p.ny = p.tx;
    const prev = points[(i - 1 + points.length) % points.length];
    const next = points[(i + 1) % points.length];
    const a1 = Math.atan2(p.ty, p.tx);
    const a2 = Math.atan2(next.ty, next.tx);
    let d = a2 - a1;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    p.curve = d / Math.max(1, p.segLen + prev.segLen);
  }
  for (let pass = 0; pass < 2; pass++) {
    const copy = points.map((p) => p.curve);
    for (let i = 0; i < points.length; i++) {
      const n = points.length;
      points[i].curve = (copy[(i - 2 + n) % n] + copy[(i - 1 + n) % n] * 2 + copy[i] * 3 + copy[(i + 1) % n] * 2 + copy[(i + 2) % n]) / 9;
    }
  }

  const wrapS = (s) => ((s % length) + length) % length;

  // Interpolated centerline frame at arc length s (wraps).
  function frameAt(s) {
    const target = wrapS(s);
    let lo = 0;
    let hi = points.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (points[mid].s <= target) lo = mid;
      else hi = mid - 1;
    }
    const a = points[lo];
    const b = points[(lo + 1) % points.length];
    const t = a.segLen > 0 ? (target - a.s) / a.segLen : 0;
    const x = a.x + (b.x - a.x) * t;
    const y = a.y + (b.y - a.y) * t;
    let tx = a.tx + (b.tx - a.tx) * t;
    let ty = a.ty + (b.ty - a.ty) * t;
    const m = Math.hypot(tx, ty) || 1;
    tx /= m;
    ty /= m;
    return { x, y, tx, ty, nx: -ty, ny: tx, curve: a.curve + (b.curve - a.curve) * t, index: lo };
  }

  // World position at arc length s with a lateral offset (positive = left).
  function posAt(s, lateral) {
    const f = frameAt(s);
    return { x: f.x + f.nx * lateral, y: f.y + f.ny * lateral, tx: f.tx, ty: f.ty, nx: f.nx, ny: f.ny, curve: f.curve };
  }

  // Nearest centerline sample to (x, y), searching a window around hint.
  function nearest(x, y, hint) {
    const n = points.length;
    let best = hint | 0;
    let bestD = Infinity;
    for (let k = -30; k <= 30; k++) {
      const i = (best + k + n * 2) % n;
      const p = points[i];
      const d = (p.x - x) * (p.x - x) + (p.y - y) * (p.y - y);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    // One wider sweep in case the hint was far off (teleports, resets).
    if (bestD > 400 * 400) {
      for (let i = 0; i < n; i += 4) {
        const p = points[i];
        const d = (p.x - x) * (p.x - x) + (p.y - y) * (p.y - y);
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      }
    }
    const p = points[best];
    const dx = x - p.x;
    const dy = y - p.y;
    return {
      index: best,
      s: p.s + dx * p.tx + dy * p.ty,
      lateral: dx * p.nx + dy * p.ny,
      dist: Math.sqrt(bestD),
    };
  }

  // ---- scenery and track furniture, placed deterministically ----
  function buildScenery(seed) {
    const rng = rngKit(seed ^ 0x5eed);
    const trees = [];
    const tires = [];
    const cones = [];
    // A tree candidate must clear EVERY part of the circuit, not just the
    // stretch it was scattered from — tight bends fold back on themselves.
    const clearsTrack = (x, y, margin) => {
      for (let i = 0; i < points.length; i += 4) {
        const dx = points[i].x - x;
        const dy = points[i].y - y;
        if (dx * dx + dy * dy < margin * margin) return false;
      }
      return true;
    };
    for (let i = 0; i < 260; i++) {
      const s = rng.next() * length;
      const side = rng.chance(0.5) ? 1 : -1;
      const lateral = side * rng.range(ROAD_HALF + 55, ROAD_HALF + 330);
      const p = posAt(s, lateral);
      if (p.x < 30 || p.y < 30 || p.x > 2570 || p.y > 1770) continue;
      if (!clearsTrack(p.x, p.y, ROAD_HALF + 42)) continue;
      trees.push({ x: p.x, y: p.y, r: rng.range(13, 30), shade: rng.next() });
    }
    // Tire stacks guarding the outside of the tightest corners.
    for (let i = 0; i < points.length; i += 6) {
      const p = points[i];
      if (Math.abs(p.curve) < 0.011) continue;
      const side = p.curve > 0 ? -1 : 1; // outside of the bend
      const at = posAt(p.s, side * (ROAD_HALF + 26));
      tires.push({ x: at.x, y: at.y, r: 12 });
    }
    // Cones marking the hairpin entry.
    const hairpin = posAt(length * 0.62, 0);
    for (let i = 0; i < 7; i++) {
      const at = posAt(length * 0.62 - 60 + i * 20, ROAD_HALF - 6);
      cones.push({ x: at.x, y: at.y });
    }
    void hairpin;
    // Boost pads (chevrons) and oil slicks at fixed arc lengths.
    const pads = [0.08, 0.34, 0.55, 0.83].map((f) => ({ s: length * f, lateral: (f * 1000 % 3 - 1) * 22 }));
    const slicks = [0.22, 0.47, 0.71, 0.93].map((f) => ({ s: length * f, lateral: ((f * 977) % 3 - 1) * 20, r: 26 }));
    return { trees, tires, cones, pads, slicks };
  }

  // Start grid: two columns behind the start line (s = 0).
  function gridSlot(i) {
    const row = Math.floor(i / 2);
    const col = i % 2 === 0 ? -24 : 24;
    return posAt(-46 - row * 52, col);
  }

  // Minimap polyline, scaled into a box of the given size with padding.
  function minimapPoints(width, height, pad) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const p of points) {
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
    }
    const scale = Math.min((width - pad * 2) / (maxX - minX), (height - pad * 2) / (maxY - minY));
    const ox = pad + (width - pad * 2 - (maxX - minX) * scale) / 2;
    const oy = pad + (height - pad * 2 - (maxY - minY) * scale) / 2;
    const out = [];
    for (let i = 0; i < points.length; i += 6) {
      out.push({ x: ox + (points[i].x - minX) * scale, y: oy + (points[i].y - minY) * scale });
    }
    return { pts: out, project: (x, y) => ({ x: ox + (x - minX) * scale, y: oy + (y - minY) * scale }) };
  }

  return {
    ROAD_HALF,
    KERB,
    points,
    length,
    wrapS,
    frameAt,
    posAt,
    nearest,
    buildScenery,
    gridSlot,
    minimapPoints,
    WORLD: { w: 2600, h: 1800 },
  };
})();
