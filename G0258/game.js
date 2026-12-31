(() => {
  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");

  const startBtn = document.getElementById("start-btn");
  const retryBtn = document.getElementById("retry-btn");
  const overlay = document.getElementById("overlay");
  const overlayTitle = document.getElementById("overlay-title");
  const overlayDesc = document.getElementById("overlay-desc");

  const lapValue = document.getElementById("lap-value");
  const timeValue = document.getElementById("time-value");
  const speedValue = document.getElementById("speed-value");
  const tractionFill = document.getElementById("traction-fill");

  const W = canvas.width;
  const H = canvas.height;
  const TOTAL_LAPS = 3;

  function getCanvasPoint(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * W,
      y: ((clientY - rect.top) / rect.height) * H
    };
  }

  const pointer = { active: false, x: W / 2, y: H / 2 };
  canvas.addEventListener("pointerdown", (e) => {
    const pt = getCanvasPoint(e.clientX, e.clientY);
    pointer.active = true;
    pointer.x = pt.x;
    pointer.y = pt.y;
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!pointer.active) return;
    const pt = getCanvasPoint(e.clientX, e.clientY);
    pointer.x = pt.x;
    pointer.y = pt.y;
  });
  window.addEventListener("pointerup", () => {
    pointer.active = false;
  });

  const keys = new Set();
  window.addEventListener("keydown", (e) => {
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " "].includes(e.key)) {
      e.preventDefault();
    }
    keys.add(e.key.toLowerCase());
  });
  window.addEventListener("keyup", (e) => {
    keys.delete(e.key.toLowerCase());
  });

  // Single-screen closed circuit waypoints (960x540)
  const trackPoints = [
    { x: 180, y: 112 },
    { x: 480, y: 90 },
    { x: 780, y: 120 },
    { x: 845, y: 270 },
    { x: 760, y: 430 },
    { x: 480, y: 455 },
    { x: 195, y: 420 },
    { x: 115, y: 270 }
  ];

  // Slick ice patches on the track
  const icePatches = [
    { x: 480, y: 92, r: 40 },
    { x: 825, y: 270, r: 44 },
    { x: 470, y: 453, r: 42 },
    { x: 130, y: 270, r: 36 }
  ];

  // Snowflakes for atmosphere
  const snowflakes = Array.from({ length: 65 }, () => ({
    x: Math.random() * W,
    y: Math.random() * H,
    r: 1 + Math.random() * 2.2,
    vy: 18 + Math.random() * 32,
    vx: -8 + Math.random() * 16
  }));

  const state = {
    running: false,
    finished: false,
    elapsed: 0,
    lap: 1,
    nextCheckpoint: 1,
    lastTime: 0,
    tracks: [],
    vehicle: {
      x: 180,
      y: 120,
      vx: 0,
      vy: 0,
      angle: 0,
      traction: 100
    }
  };

  function resetGame() {
    state.running = true;
    state.finished = false;
    state.elapsed = 0;
    state.lap = 1;
    state.nextCheckpoint = 1;
    state.tracks = [];
    state.vehicle = {
      x: trackPoints[0].x,
      y: trackPoints[0].y,
      vx: 0,
      vy: 0,
      angle: 0,
      traction: 100
    };
    overlay.classList.add("hidden");
    updateHud();
  }

  startBtn.addEventListener("click", resetGame);
  retryBtn.addEventListener("click", resetGame);

  function distToSegment(px, py, ax, ay, bx, by) {
    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    if (lenSq === 0) return Math.hypot(px - ax, py - ay);
    let t = ((px - ax) * dx + (py - ay) * dy) / lenSq;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
  }

  function isOnTrack(x, y) {
    let minD = Infinity;
    for (let i = 0; i < trackPoints.length; i++) {
      const a = trackPoints[i];
      const b = trackPoints[(i + 1) % trackPoints.length];
      const d = distToSegment(x, y, a.x, a.y, b.x, b.y);
      if (d < minD) minD = d;
    }
    return minD <= 54;
  }

  function isOnIce(x, y) {
    return icePatches.some((p) => Math.hypot(x - p.x, y - p.y) <= p.r);
  }

  function update(dt) {
    // Always animate ambient snow
    for (const f of snowflakes) {
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      if (f.y > H) {
        f.y = -4;
        f.x = Math.random() * W;
      }
      if (f.x < 0) f.x = W;
      if (f.x > W) f.x = 0;
    }

    if (!state.running) return;

    state.elapsed += dt;
    const v = state.vehicle;

    const throttle = (keys.has("w") || keys.has("arrowup")) ? 1 : 0;
    const brake = (keys.has("s") || keys.has("arrowdown")) ? 1 : 0;
    const steerLeft = (keys.has("a") || keys.has("arrowleft")) ? 1 : 0;
    const steerRight = (keys.has("d") || keys.has("arrowright")) ? 1 : 0;
    const feather = keys.has(" ");

    const onTrack = isOnTrack(v.x, v.y);
    const onIce = isOnIce(v.x, v.y);

    // Traction management
    const steerInput = steerRight - steerLeft;
    const speed = Math.hypot(v.vx, v.vy);

    let tractionDelta = 24 * dt;
    if (onIce) tractionDelta -= 58 * dt;
    if (!onTrack) tractionDelta -= 32 * dt;
    if (Math.abs(steerInput) > 0 && speed > 130) tractionDelta -= 22 * dt;
    if (feather && speed > 30) tractionDelta += 26 * dt;

    v.traction = Math.max(12, Math.min(100, v.traction + tractionDelta));

    const gripFactor = v.traction / 100;
    const turnRate = (2.1 + 1.1 * gripFactor) * (speed > 15 ? 1 : 0.45);
    v.angle += steerInput * turnRate * dt;

    const accel = (throttle * 290 - brake * 190) * (0.55 + 0.45 * gripFactor);
    v.vx += Math.cos(v.angle) * accel * dt;
    v.vy += Math.sin(v.angle) * accel * dt;

    // Lateral grip vs snow drift
    const fx = Math.cos(v.angle);
    const fy = Math.sin(v.angle);
    const forwardSpeed = v.vx * fx + v.vy * fy;
    const lateralSpeed = v.vx * -fy + v.vy * fx;

    const lateralDamping = onIce ? 0.985 : (0.86 + 0.1 * (1 - gripFactor));
    const newLateral = lateralSpeed * Math.pow(lateralDamping, dt * 60);

    const drag = onTrack ? (feather ? 0.982 : 0.988) : 0.955;
    const newForward = forwardSpeed * Math.pow(drag, dt * 60);

    v.vx = fx * newForward - fy * newLateral;
    v.vy = fy * newForward + fx * newLateral;

    v.x = Math.max(24, Math.min(W - 24, v.x + v.vx * dt));
    v.y = Math.max(24, Math.min(H - 24, v.y + v.vy * dt));

    // Leave snow tread marks
    if (speed > 25) {
      state.tracks.push({ x: v.x, y: v.y, alpha: 0.45 });
      if (state.tracks.length > 220) state.tracks.shift();
    }
    for (const t of state.tracks) {
      t.alpha *= Math.pow(0.985, dt * 60);
    }

    // Checkpoints & lap progression
    const cp = trackPoints[state.nextCheckpoint];
    if (Math.hypot(v.x - cp.x, v.y - cp.y) < 64) {
      state.nextCheckpoint = (state.nextCheckpoint + 1) % trackPoints.length;
      if (state.nextCheckpoint === 1) {
        if (state.lap >= TOTAL_LAPS) {
          state.running = false;
          state.finished = true;
          overlayTitle.textContent = "RACE COMPLETE!";
          overlayDesc.textContent = `Finished 3 laps in ${state.elapsed.toFixed(1)}s. Ready for another run?`;
          startBtn.textContent = "RACE AGAIN";
          overlay.classList.remove("hidden");
        } else {
          state.lap += 1;
        }
      }
    }

    updateHud();
  }

  function updateHud() {
    const speed = Math.round(Math.hypot(state.vehicle.vx, state.vehicle.vy) * 0.45);
    lapValue.textContent = `${state.lap} / ${TOTAL_LAPS}`;
    timeValue.textContent = `${state.elapsed.toFixed(1)}s`;
    speedValue.textContent = `${speed} km/h`;
    tractionFill.style.width = `${Math.round(state.vehicle.traction)}%`;
  }

  function drawTrack() {
    // Deep snow background
    ctx.fillStyle = "#d9ecfa";
    ctx.fillRect(0, 0, W, H);

    // Outer snow banks
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    trackPoints.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.strokeStyle = "#b7d6ee";
    ctx.lineWidth = 118;
    ctx.stroke();

    // Packed snow racing surface
    ctx.strokeStyle = "#f4f9ff";
    ctx.lineWidth = 96;
    ctx.stroke();

    // Centerline guide
    ctx.setLineDash([14, 16]);
    ctx.strokeStyle = "rgba(100, 150, 195, 0.35)";
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.setLineDash([]);

    // Ice patches
    for (const p of icePatches) {
      const grad = ctx.createRadialGradient(p.x, p.y, 4, p.x, p.y, p.r);
      grad.addColorStop(0, "rgba(125, 211, 252, 0.72)");
      grad.addColorStop(1, "rgba(186, 230, 253, 0.25)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Start/finish line
    const s = trackPoints[0];
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(-6, -48, 12, 96);
    ctx.fillStyle = "#38bdf8";
    for (let y = -48; y < 48; y += 16) {
      ctx.fillRect(-6, y, 6, 8);
      ctx.fillRect(0, y + 8, 6, 8);
    }
    ctx.restore();
  }

  function drawVehicle() {
    // Tread marks
    for (const t of state.tracks) {
      ctx.fillStyle = `rgba(120, 155, 185, ${t.alpha})`;
      ctx.fillRect(t.x - 2, t.y - 2, 4, 4);
    }

    const v = state.vehicle;
    ctx.save();
    ctx.translate(v.x, v.y);
    ctx.rotate(v.angle);

    // Snowmobile skis
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(10, -11, 14, 4);
    ctx.fillRect(10, 7, 14, 4);

    // Chassis
    ctx.fillStyle = "#0284c7";
    ctx.beginPath();
    ctx.roundRect(-14, -9, 28, 18, 5);
    ctx.fill();

    // Canopy / visor
    ctx.fillStyle = "#e0f2fe";
    ctx.fillRect(0, -5, 9, 10);

    ctx.restore();
  }

  function drawSnow() {
    ctx.fillStyle = "rgba(255, 255, 255, 0.75)";
    for (const f of snowflakes) {
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function loop(timestamp) {
    if (!state.lastTime) state.lastTime = timestamp;
    const dt = Math.min(0.05, (timestamp - state.lastTime) / 1000);
    state.lastTime = timestamp;

    update(dt);
    drawTrack();
    drawVehicle();
    drawSnow();

    requestAnimationFrame(loop);
  }

  updateHud();
  requestAnimationFrame(loop);
})();
