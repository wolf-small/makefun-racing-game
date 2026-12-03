// render.js — everything drawn: a pre-rendered static circuit (grass,
// asphalt, kerbs, scenery), persistent tire marks, the six cars in their
// own silhouettes, particles, and speed effects. The camera follows the
// player and pulls back as speed rises so the road ahead stays readable.

function createRenderer(canvas, track, scenery) {
  const ctx = canvas.getContext('2d');
  const W = track.WORLD.w;
  const H = track.WORLD.h;

  const staticLayer = document.createElement('canvas');
  staticLayer.width = W;
  staticLayer.height = H;
  paintStatic(staticLayer.getContext('2d'));

  const marksLayer = document.createElement('canvas');
  marksLayer.width = W;
  marksLayer.height = H;
  const marksCtx = marksLayer.getContext('2d');

  const particles = [];
  const camera = { x: 0, y: 0, zoom: 1 };

  function resize() {
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    canvas.width = Math.floor(canvas.clientWidth * dpr);
    canvas.height = Math.floor(canvas.clientHeight * dpr);
  }

  // ---------- static circuit painting ----------
  function paintStatic(g) {
    // Grass with mowing stripes.
    g.fillStyle = '#3f9e4d';
    g.fillRect(0, 0, W, H);
    g.fillStyle = 'rgba(255,255,255,0.05)';
    for (let x = 0; x < W; x += 160) g.fillRect(x, 0, 80, H);
    // Sand runoff tint under the whole circuit footprint.
    strokePath(g, 0, track.ROAD_HALF * 2 + 90, '#c9b083');
    // Kerbs: alternate red/white segments along both edges.
    paintKerbs(g);
    // Asphalt.
    strokePath(g, 0, track.ROAD_HALF * 2, '#3a3f47');
    strokePath(g, 0, track.ROAD_HALF * 2 - 14, '#434954');
    // Edge lines.
    strokePath(g, -track.ROAD_HALF + 4, 3, 'rgba(255,255,255,0.85)');
    strokePath(g, track.ROAD_HALF - 4, 3, 'rgba(255,255,255,0.85)');
    paintStartLine(g);
    paintGrid(g);
    paintPadsAndSlicks(g);
    paintGrandstand(g);
    for (const t of scenery.tires) paintTireStack(g, t.x, t.y);
    for (const c of scenery.cones) paintCone(g, c.x, c.y);
    for (const t of scenery.trees) paintTree(g, t);
  }

  function strokePath(g, lateral, width, color) {
    g.strokeStyle = color;
    g.lineWidth = width;
    g.lineJoin = 'round';
    g.lineCap = 'round';
    g.beginPath();
    const pts = track.points;
    for (let i = 0; i <= pts.length; i++) {
      const p = pts[i % pts.length];
      const x = p.x + p.nx * lateral;
      const y = p.y + p.ny * lateral;
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.closePath();
    g.stroke();
  }

  function paintKerbs(g) {
    const pts = track.points;
    for (const side of [-1, 1]) {
      for (let i = 0; i < pts.length; i += 3) {
        const p = pts[i];
        const q = pts[(i + 3) % pts.length];
        g.strokeStyle = (i / 3) % 2 === 0 ? '#d93b3b' : '#f2f2f2';
        g.lineWidth = track.KERB;
        g.beginPath();
        g.moveTo(p.x + p.nx * side * (track.ROAD_HALF + track.KERB / 2), p.y + p.ny * side * (track.ROAD_HALF + track.KERB / 2));
        g.lineTo(q.x + q.nx * side * (track.ROAD_HALF + track.KERB / 2), q.y + q.ny * side * (track.ROAD_HALF + track.KERB / 2));
        g.stroke();
      }
    }
  }

  function paintStartLine(g) {
    const f = track.frameAt(0);
    const half = track.ROAD_HALF;
    const cell = 9;
    g.save();
    g.translate(f.x, f.y);
    g.rotate(Math.atan2(f.ty, f.tx));
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < Math.floor((half * 2) / cell); col++) {
        g.fillStyle = (row + col) % 2 === 0 ? '#111' : '#fff';
        g.fillRect(-cell * 1.5 + row * cell, -half + col * cell, cell, cell);
      }
    }
    g.restore();
    // Start gantry: two posts and a banner beam over the line.
    const a = track.posAt(0, -half - 22);
    const b = track.posAt(0, half + 22);
    g.strokeStyle = '#22262e';
    g.lineWidth = 7;
    g.beginPath();
    g.moveTo(a.x, a.y);
    g.lineTo(b.x, b.y);
    g.stroke();
    g.fillStyle = '#ffd23f';
    g.beginPath();
    g.arc(a.x, a.y, 7, 0, Math.PI * 2);
    g.arc(b.x, b.y, 7, 0, Math.PI * 2);
    g.fill();
  }

  function paintGrid(g) {
    g.strokeStyle = 'rgba(255,255,255,0.55)';
    g.lineWidth = 2.5;
    for (let i = 0; i < 6; i++) {
      const slot = track.gridSlot(i);
      g.save();
      g.translate(slot.x, slot.y);
      g.rotate(Math.atan2(slot.ty, slot.tx));
      g.strokeRect(-26, -13, 52, 26);
      g.restore();
    }
  }

  function paintPadsAndSlicks(g) {
    for (const pad of scenery.pads) {
      const p = track.posAt(pad.s, pad.lateral);
      g.save();
      g.translate(p.x, p.y);
      g.rotate(Math.atan2(p.ty, p.tx));
      g.fillStyle = 'rgba(34,211,238,0.85)';
      for (let i = 0; i < 3; i++) {
        g.beginPath();
        g.moveTo(-18 + i * 14, -16);
        g.lineTo(-6 + i * 14, 0);
        g.lineTo(-18 + i * 14, 16);
        g.lineTo(-12 + i * 14, 0);
        g.closePath();
        g.fill();
      }
      g.restore();
    }
    for (const slick of scenery.slicks) {
      const p = track.posAt(slick.s, slick.lateral);
      g.fillStyle = 'rgba(12,12,20,0.75)';
      g.beginPath();
      g.ellipse(p.x, p.y, slick.r, slick.r * 0.62, Math.atan2(p.ty, p.tx), 0, Math.PI * 2);
      g.fill();
      g.fillStyle = 'rgba(140,160,255,0.25)';
      g.beginPath();
      g.ellipse(p.x - 5, p.y - 4, slick.r * 0.5, slick.r * 0.28, Math.atan2(p.ty, p.tx), 0, Math.PI * 2);
      g.fill();
    }
  }

  function paintGrandstand(g) {
    // Inside the circuit, just before the start line on the main straight.
    const p = track.posAt(track.length * 0.97, -track.ROAD_HALF - 105);
    g.save();
    g.translate(p.x, p.y);
    g.rotate(Math.atan2(p.ty, p.tx));
    g.fillStyle = '#e8e8ee';
    g.fillRect(-150, -34, 300, 68);
    g.fillStyle = '#c33';
    g.fillRect(-150, -34, 300, 12);
    const rng = rngKit(777);
    for (let i = 0; i < 240; i++) {
      g.fillStyle = ['#ffd23f', '#4cc9f0', '#f72585', '#80ed99', '#ffffff'][rng.int(0, 4)];
      g.fillRect(-144 + rng.next() * 288, -18 + rng.next() * 44, 4, 4);
    }
    g.restore();
  }

  function paintTireStack(g, x, y) {
    g.fillStyle = '#1c1e24';
    g.beginPath();
    g.arc(x, y, 12, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#e8e8ee';
    g.beginPath();
    g.arc(x, y, 6.5, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#1c1e24';
    g.beginPath();
    g.arc(x, y, 3, 0, Math.PI * 2);
    g.fill();
  }

  function paintCone(g, x, y) {
    g.fillStyle = '#ff7b1c';
    g.beginPath();
    g.moveTo(x, y - 8);
    g.lineTo(x + 6, y + 6);
    g.lineTo(x - 6, y + 6);
    g.closePath();
    g.fill();
    g.fillStyle = '#fff';
    g.fillRect(x - 3.4, y - 1, 6.8, 2.6);
  }

  function paintTree(g, t) {
    const base = 40 + t.shade * 40;
    g.fillStyle = `rgb(${base * 0.5},${base + 60},${base * 0.6})`;
    g.beginPath();
    g.arc(t.x, t.y, t.r, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.13)';
    g.beginPath();
    g.arc(t.x - t.r * 0.3, t.y - t.r * 0.3, t.r * 0.55, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#5b4028';
    g.beginPath();
    g.arc(t.x, t.y, 3.2, 0, Math.PI * 2);
    g.fill();
  }

  // ---------- particles ----------
  function spawn(x, y, vx, vy, life, color, size, grow) {
    if (particles.length > 420) particles.shift();
    particles.push({ x, y, vx, vy, life, maxLife: life, color, size, grow: grow || 0 });
  }
  function spawnDust(car) {
    spawn(car.x + (Math.random() - 0.5) * 14, car.y + (Math.random() - 0.5) * 14, -car.vx * 0.12, -car.vy * 0.12, 0.7, 'rgba(194,164,110,0.5)', 5, 14);
  }
  function spawnSparks(car) {
    for (let i = 0; i < 3; i++) {
      spawn(car.x, car.y, (Math.random() - 0.5) * 160 - car.vx * 0.2, (Math.random() - 0.5) * 160 - car.vy * 0.2, 0.35, 'rgba(255,190,60,0.9)', 2.2, 0);
    }
  }
  function spawnFlame(car) {
    const bx = car.x - Math.cos(car.angle) * 24;
    const by = car.y - Math.sin(car.angle) * 24;
    spawn(bx, by, -Math.cos(car.angle) * 60, -Math.sin(car.angle) * 60, 0.28, 'rgba(56,189,248,0.85)', 6, -6);
  }
  function spawnConfetti(x, y) {
    const colors = ['#ffd23f', '#f72585', '#4cc9f0', '#80ed99', '#ff7b1c'];
    for (let i = 0; i < 90; i++) {
      spawn(x, y, (Math.random() - 0.5) * 320, -Math.random() * 260 - 60, 1.6 + Math.random(), colors[i % colors.length], 3.4, 0);
    }
  }

  // ---------- cars ----------
  function drawCar(g, car, isPlayer) {
    const d = car.def;
    g.save();
    g.translate(car.x, car.y);
    // shadow
    g.fillStyle = 'rgba(0,0,0,0.28)';
    g.beginPath();
    g.ellipse(3, 5, 26, 13, car.angle, 0, Math.PI * 2);
    g.fill();
    g.rotate(car.angle);
    // wheels
    g.fillStyle = '#14161a';
    const wheel = (x, y, steer) => {
      g.save();
      g.translate(x, y);
      g.rotate(steer || 0);
      g.fillRect(-6, -3.4, 12, 6.8);
      g.restore();
    };
    const wy = d.shape === 'kart' ? 12 : 13.5;
    wheel(15, -wy, car.steerVis * 0.45);
    wheel(15, wy, car.steerVis * 0.45);
    wheel(-15, -wy, 0);
    wheel(-15, wy, 0);
    // body by silhouette
    g.fillStyle = d.body;
    g.strokeStyle = 'rgba(0,0,0,0.35)';
    g.lineWidth = 1.4;
    bodyPath(g, d.shape);
    g.fill();
    g.stroke();
    // accent stripe + cockpit
    g.fillStyle = d.accent;
    g.fillRect(-20, -3.2, 40, 6.4);
    g.fillStyle = 'rgba(10,18,28,0.92)';
    if (d.shape === 'f1') {
      g.beginPath();
      g.ellipse(-2, 0, 9, 5.5, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = d.accent;
      g.fillRect(-24, -11, 5, 22); // rear wing
      g.fillRect(20, -12, 4, 24); // front wing
    } else if (d.shape === 'kart') {
      g.beginPath();
      g.arc(-3, 0, 6.5, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = d.accent;
      g.fillRect(-19, -9, 4, 18);
    } else if (d.shape === 'buggy') {
      g.fillRect(-9, -8, 17, 16);
      g.strokeStyle = 'rgba(0,0,0,0.5)';
      g.strokeRect(-9, -8, 17, 16);
      g.fillStyle = d.accent;
      g.fillRect(17, -10, 5, 20); // bull bar
    } else {
      g.beginPath();
      g.ellipse(-1, 0, 11, 7.6, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = d.accent;
      g.fillRect(-23, -10, 4.5, 20); // spoiler
    }
    // number roundel
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(9, 0, 5.6, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#14161a';
    g.font = 'bold 8px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(String(car.index + 1), 9, 0.5);
    g.restore();
    // name plate for rivals
    if (!isPlayer) {
      g.font = '600 10px system-ui, sans-serif';
      g.textAlign = 'center';
      g.fillStyle = 'rgba(0,0,0,0.45)';
      const w = g.measureText(d.name).width + 8;
      g.fillRect(car.x - w / 2, car.y - 34, w, 13);
      g.fillStyle = '#fff';
      g.fillText(d.name, car.x, car.y - 27);
    }
  }

  function bodyPath(g, shape) {
    g.beginPath();
    if (shape === 'f1') {
      g.moveTo(26, 0);
      g.lineTo(14, -5);
      g.lineTo(-6, -7);
      g.lineTo(-20, -9);
      g.lineTo(-22, 0);
      g.lineTo(-20, 9);
      g.lineTo(-6, 7);
      g.lineTo(14, 5);
    } else if (shape === 'kart') {
      g.moveTo(18, 0);
      g.lineTo(10, -10);
      g.lineTo(-12, -10);
      g.lineTo(-17, 0);
      g.lineTo(-12, 10);
      g.lineTo(10, 10);
    } else if (shape === 'buggy') {
      g.moveTo(22, 0);
      g.lineTo(16, -11);
      g.lineTo(-16, -12);
      g.lineTo(-21, 0);
      g.lineTo(-16, 12);
      g.lineTo(16, 11);
    } else if (shape === 'muscle') {
      g.moveTo(24, 0);
      g.lineTo(18, -12);
      g.lineTo(-18, -12);
      g.lineTo(-22, 0);
      g.lineTo(-18, 12);
      g.lineTo(18, 12);
    } else {
      // gt / coupe: sleek rounded wedge
      g.moveTo(25, 0);
      g.quadraticCurveTo(18, -11, 4, -12);
      g.lineTo(-16, -11);
      g.quadraticCurveTo(-23, 0, -16, 11);
      g.lineTo(4, 12);
      g.quadraticCurveTo(18, 11, 25, 0);
    }
    g.closePath();
  }

  // ---------- frame ----------
  function draw(state, dt) {
    const player = state.cars[0];
    const speed = Math.hypot(player.vx, player.vy);
    const targetZoom = 1.12 - Math.min(0.34, speed / 1100) + (player.boostTime > 0 ? -0.05 : 0);
    camera.zoom += (targetZoom - camera.zoom) * Math.min(1, dt * 2.2);
    const lookX = player.x + player.vx * 0.32;
    const lookY = player.y + player.vy * 0.32;
    camera.x += (lookX - camera.x) * Math.min(1, dt * 4.5);
    camera.y += (lookY - camera.y) * Math.min(1, dt * 4.5);
    if (state.snapCamera) {
      camera.x = lookX;
      camera.y = lookY;
      camera.zoom = targetZoom;
    }

    const vw = canvas.width;
    const vh = canvas.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#2c7a3a';
    ctx.fillRect(0, 0, vw, vh);
    ctx.translate(vw / 2, vh / 2);
    ctx.scale(camera.zoom, camera.zoom);
    ctx.translate(-camera.x, -camera.y);

    ctx.drawImage(staticLayer, 0, 0);
    ctx.drawImage(marksLayer, 0, 0);

    // Tire marks where cars are sliding.
    for (const car of state.cars) {
      if (car.skid > 0.35 && Math.hypot(car.vx, car.vy) > 60) {
        marksCtx.fillStyle = 'rgba(18,18,22,0.5)';
        const bx = car.x - Math.cos(car.angle) * 15;
        const by = car.y - Math.sin(car.angle) * 15;
        marksCtx.beginPath();
        marksCtx.arc(bx, by, 3.4, 0, Math.PI * 2);
        marksCtx.fill();
      }
      if (car.offroad && Math.hypot(car.vx, car.vy) > 50 && Math.random() < 0.5) spawnDust(car);
      if (car.scraping) spawnSparks(car);
      if (car.boostTime > 0) spawnFlame(car);
    }

    for (const car of state.cars) drawCar(ctx, car, car === player);

    // Particles.
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += (p.color.includes('255,190') ? 0 : 26) * dt;
      const a = Math.max(0, p.life / p.maxLife);
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      const size = Math.max(0.5, p.size + p.grow * (1 - a));
      ctx.beginPath();
      ctx.arc(p.x, p.y, size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Boost speed lines at the screen edges.
    if (player.boostTime > 0) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 2;
      const cx = vw / 2;
      const cy = vh / 2;
      for (let i = 0; i < 14; i++) {
        const ang = (i / 14) * Math.PI * 2 + state.time * 0.7;
        const r1 = Math.min(vw, vh) * 0.36;
        const r2 = r1 + 40 + Math.random() * 60;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
        ctx.lineTo(cx + Math.cos(ang) * r2, cy + Math.sin(ang) * r2);
        ctx.stroke();
      }
    }
  }

  return { resize, draw, spawnConfetti, camera };
}
