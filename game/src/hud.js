// hud.js — the race interface: lap counter, race clock, position, speed
// readout, draft/boost meter, minimap and center-screen messages. All of
// it sits in the corners and edges so the road stays clear.

function formatTime(seconds) {
  if (!seconds || seconds <= 0) return '--:--.-';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}`;
}

function ordinal(n) {
  return ['1st', '2nd', '3rd', '4th', '5th', '6th'][n - 1] || `${n}th`;
}

function createHud(track) {
  const el = (id) => document.getElementById(id);
  const lapEl = el('hud-lap');
  const timeEl = el('hud-time');
  const posEl = el('hud-pos');
  const speedEl = el('hud-speed');
  const draftFill = el('draft-fill');
  const draftLabel = el('draft-label');
  const messageEl = el('hud-message');
  const subMessageEl = el('hud-submessage');
  const mapCanvas = el('minimap');
  const mapCtx = mapCanvas.getContext('2d');
  const map = track.minimapPoints(mapCanvas.width, mapCanvas.height, 8);

  let messageUntil = 0;

  function showMessage(text, sub, seconds, now) {
    messageEl.textContent = text;
    subMessageEl.textContent = sub || '';
    messageEl.style.opacity = '1';
    subMessageEl.style.opacity = '1';
    messageUntil = now + (seconds || 2);
  }

  function drawMinimap(cars) {
    mapCtx.clearRect(0, 0, mapCanvas.width, mapCanvas.height);
    mapCtx.strokeStyle = 'rgba(255,255,255,0.75)';
    mapCtx.lineWidth = 3;
    mapCtx.lineJoin = 'round';
    mapCtx.beginPath();
    map.pts.forEach((p, i) => (i === 0 ? mapCtx.moveTo(p.x, p.y) : mapCtx.lineTo(p.x, p.y)));
    mapCtx.closePath();
    mapCtx.stroke();
    // start line tick
    const s0 = map.pts[0];
    mapCtx.fillStyle = '#ffd23f';
    mapCtx.fillRect(s0.x - 3, s0.y - 3, 6, 6);
    for (const car of cars) {
      const p = map.project(car.x, car.y);
      mapCtx.fillStyle = car.def.body;
      mapCtx.strokeStyle = car.index === 0 ? '#fff' : 'rgba(0,0,0,0.5)';
      mapCtx.lineWidth = car.index === 0 ? 2 : 1;
      mapCtx.beginPath();
      mapCtx.arc(p.x, p.y, car.index === 0 ? 4.4 : 3.4, 0, Math.PI * 2);
      mapCtx.fill();
      mapCtx.stroke();
    }
  }

  function update(state) {
    const player = state.cars[0];
    lapEl.textContent = `LAP ${Math.min(player.lap, state.totalLaps)}/${state.totalLaps}`;
    timeEl.textContent = formatTime(state.raceTime);
    posEl.textContent = ordinal(state.playerPosition);
    speedEl.textContent = String(carSpeedKmh(player));
    const pct = Math.round(player.draft * 100);
    draftFill.style.width = `${pct}%`;
    draftFill.classList.toggle('ready', player.draft >= 0.3);
    draftLabel.textContent = player.boostTime > 0 ? 'BOOSTING!' : player.draft >= 0.3 ? 'SPACE = BOOST' : 'DRAFT TO CHARGE';
    if (state.time > messageUntil) {
      messageEl.style.opacity = '0';
      subMessageEl.style.opacity = '0';
    }
    drawMinimap(state.cars);
  }

  return { update, showMessage };
}
