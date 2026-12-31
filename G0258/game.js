(() => {
  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");

  const startBtn = document.getElementById("start-btn");
  const nextBtn = document.getElementById("next-btn");
  const retryBtn = document.getElementById("retry-btn");
  const muteBtn = document.getElementById("mute-btn");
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
  const VEHICLE_BOUNDS = { halfW: 14, halfH: 9 };
  const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  let audioCtx = null;
  let isMuted = false;

  function ensureAudio() {
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) audioCtx = new Ctx();
    }
    if (audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
  }

  function playCue(type) {
    if (isMuted || !audioCtx) return;
    const now = audioCtx.currentTime;
    const playTone = (freqStart, freqEnd, dur, wave, startOffset = 0, gainVal = 0.08) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = wave;
      osc.frequency.setValueAtTime(freqStart, now + startOffset);
      osc.frequency.exponentialRampToValueAtTime(freqEnd, now + startOffset + dur);
      gain.gain.setValueAtTime(gainVal, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(0.001, now + startOffset + dur);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + dur);
    };

    if (type === "valid") {
      playTone(520, 780, 0.12, "triangle");
    } else if (type === "warning") {
      playTone(180, 120, 0.15, "sawtooth", 0, 0.07);
    } else if (type === "complete") {
      playTone(523, 523, 0.1, "triangle", 0);
      playTone(659, 659, 0.1, "triangle", 0.09);
      playTone(784, 784, 0.16, "triangle", 0.18);
    }
  }

  muteBtn.addEventListener("click", () => {
    ensureAudio();
    isMuted = !isMuted;
    muteBtn.textContent = isMuted ? "SOUND: OFF" : "SOUND: ON";
  });

  function circleIntersectsSprite(cx, cy, r, vx, vy) {
    const closestX = Math.max(vx - VEHICLE_BOUNDS.halfW, Math.min(cx, vx + VEHICLE_BOUNDS.halfW));
    const closestY = Math.max(vy - VEHICLE_BOUNDS.halfH, Math.min(cy, vy + VEHICLE_BOUNDS.halfH));
    return Math.hypot(cx - closestX, cy - closestY) <= r;
  }

  function getCanvasPoint(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * W,
      y: ((clientY - rect.top) / rect.height) * H
    };
  }

  // Interactive traction gates with position, shape, state, and resetValue
  const tractionGates = [
    { x: 260, y: 108, shape: { kind: "circle", r: 22 }, state: "idle", resetValue: { x: 260, y: 108, state: "idle" } },
    { x: 620, y: 105, shape: { kind: "circle", r: 22 }, state: "idle", resetValue: { x: 620, y: 105, state: "idle" } },
    { x: 830, y: 205, shape: { kind: "circle", r: 22 }, state: "idle", resetValue: { x: 830, y: 205, state: "idle" } },
    { x: 610, y: 472, shape: { kind: "circle", r: 22 }, state: "idle", resetValue: { x: 610, y: 472, state: "idle" } },
    { x: 145, y: 350, shape: { kind: "circle", r: 22 }, state: "idle", resetValue: { x: 145, y: 350, state: "idle" } }
  ];

  const pointer = { active: false, x: W / 2, y: H / 2 };
  canvas.addEventListener("pointerdown", (e) => {
    const pt = getCanvasPoint(e.clientX, e.clientY);
    pointer.active = true;
    pointer.x = pt.x;
    pointer.y = pt.y;
    for (const gate of tractionGates) {
      if (gate.state === "completed") continue;
      if (Math.hypot(pt.x - gate.x, pt.y - gate.y) <= gate.shape.r + 8) {
        gate.state = gate.state === "selected" ? "idle" : "selected";
      }
    }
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
    if (e.key.toLowerCase() === "r") {
      resetGame();
      return;
    }
    keys.add(e.key.toLowerCase());
  });
  window.addEventListener("keyup", (e) => {
    keys.delete(e.key.toLowerCase());
  });
  window.addEventListener("blur", () => {
    keys.clear();
    pointer.active = false;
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

  // Static obstacles (trees & boulders)
  const staticObstacles = [
    { x: 330, y: 102, r: 16, type: "pine", step: 1 },
    { x: 640, y: 108, r: 16, type: "rock", step: 2 },
    { x: 805, y: 375, r: 17, type: "pine", step: 2 },
    { x: 340, y: 440, r: 16, type: "rock", step: 2 }
  ];

  // Slick ice patches on the track (active in step 2)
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

  // Separate Level 2 constraint: dual targets required + tuned medium precision limits
  const level2Constraint = {
    requireDualTargets: true,
    precisionGripPenalty: 1.25,
    hazardTractionDrop: 14,
    hazardSpeedScale: 0.45
  };

  // Dynamic hazards & dual simultaneous targets for Level 2
  const dynamicHazards = [
    { x: 480, y: 110, baseX: 480, baseY: 110, dx: 0, dy: 34, speed: 2.2, r: 16, phase: 0 },
    { x: 480, y: 440, baseX: 480, baseY: 440, dx: 0, dy: 36, speed: 2.5, r: 16, phase: 1.6 }
  ];

  const dualTargets = [
    { id: "A", x: 310, y: 108, r: 20, hit: false },
    { id: "B", x: 650, y: 445, r: 20, hit: false }
  ];

  const state = {
    level: 1,
    running: false,
    finished: false,
    elapsed: 0,
    lap: 1,
    nextCheckpoint: 1,
    step1Done: false,
    lastTime: 0,
    tracks: [],
    feedback: { successPulse: 0, invalidShake: 0 },
    vehicle: {
      x: 180,
      y: 112,
      vx: 0,
      vy: 0,
      angle: 0,
      traction: 100
    }
  };

  function startLevel(levelNum) {
    state.level = levelNum;
    state.running = true;
    state.finished = false;
    state.elapsed = 0;
    state.lap = 1;
    state.nextCheckpoint = 1;
    state.step1Done = levelNum === 2;
    state.tracks = [];
    state.feedback = { successPulse: 0, invalidShake: 0 };
    keys.clear();
    pointer.active = false;
    for (const gate of tractionGates) {
      gate.x = gate.resetValue.x;
      gate.y = gate.resetValue.y;
      gate.state = gate.resetValue.state;
    }
    for (const t of dualTargets) t.hit = false;
    state.vehicle = {
      x: trackPoints[0].x,
      y: trackPoints[0].y,
      vx: 0,
      vy: 0,
      angle: 0,
      traction: 100
    };
    nextBtn.classList.add("hidden");
    overlay.classList.add("hidden");
    updateHud();
  }

  function resetGame() {
    startLevel(state.level);
  }

  startBtn.addEventListener("click", () => {
    ensureAudio();
    if (startBtn.textContent === "PLAY AGAIN") startLevel(1);
    else startLevel(state.level);
  });
  nextBtn.addEventListener("click", () => { ensureAudio(); startLevel(2); });
  retryBtn.addEventListener("click", () => { ensureAudio(); resetGame(); });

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
    if (!state.step1Done) return false;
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

    if (!state.running || state.finished) return;

    state.elapsed += dt;
    state.feedback.successPulse = Math.max(0, state.feedback.successPulse - dt * 2.5);
    state.feedback.invalidShake = Math.max(0, state.feedback.invalidShake - dt * 3.2);
    const v = state.vehicle;

    // Unified actions from keyboard + pointer
    const actions = {
      throttle: (keys.has("w") || keys.has("arrowup")) ? 1 : 0,
      brake: (keys.has("s") || keys.has("arrowdown")) ? 1 : 0,
      steerLeft: (keys.has("a") || keys.has("arrowleft")) ? 1 : 0,
      steerRight: (keys.has("d") || keys.has("arrowright")) ? 1 : 0,
      feather: keys.has(" ")
    };

    if (pointer.active) {
      const targetAngle = Math.atan2(pointer.y - v.y, pointer.x - v.x);
      let diff = targetAngle - v.angle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      actions.throttle = 1;
      if (diff < -0.12) actions.steerLeft = 1;
      else if (diff > 0.12) actions.steerRight = 1;
    }

    const { throttle, brake, steerLeft, steerRight, feather } = actions;

    const onTrack = isOnTrack(v.x, v.y);
    const onIce = isOnIce(v.x, v.y);

    // Traction management
    const steerInput = steerRight - steerLeft;
    const speed = Math.hypot(v.vx, v.vy);

    let tractionDelta = 24 * dt;
    const penaltyScale = state.level === 2 ? level2Constraint.precisionGripPenalty : 1;
    if (onIce) tractionDelta -= 58 * penaltyScale * dt;
    if (!onTrack) tractionDelta -= 32 * penaltyScale * dt;
    if (Math.abs(steerInput) > 0 && speed > 130) tractionDelta -= 22 * penaltyScale * dt;
    if (feather && speed > 30) tractionDelta += 26 * dt;

    v.traction = Math.max(12, Math.min(100, v.traction + tractionDelta));

    if (v.traction <= 12) {
      state.running = false;
      state.finished = true;
      overlayTitle.textContent = "TRACTION LOST!";
      overlayDesc.textContent = "Spun out in deep snow (traction hit 12%). Press R or Retry to reset.";
      startBtn.textContent = "RETRY";
      overlay.classList.remove("hidden");
      updateHud();
      return;
    }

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

    // Reduce lateral grip on loose snow (!onTrack) and ice; recover on compacted snow
    const lateralDamping = onIce ? 0.988 : (!onTrack ? 0.965 : (0.85 + 0.1 * (1 - gripFactor)));
    const newLateral = lateralSpeed * Math.pow(lateralDamping, dt * 60);

    const drag = onTrack ? (feather ? 0.982 : 0.988) : 0.955;
    const newForward = forwardSpeed * Math.pow(drag, dt * 60);

    v.vx = fx * newForward - fy * newLateral;
    v.vy = fy * newForward + fx * newLateral;

    v.x = Math.max(24, Math.min(W - 24, v.x + v.vx * dt));
    v.y = Math.max(24, Math.min(H - 24, v.y + v.vy * dt));

    // Step 1 completion: pass the first pine obstacle
    if (!state.step1Done && v.x > 365) {
      state.step1Done = true;
    }

    // Static obstacle collision (only active obstacles)
    for (const obs of staticObstacles) {
      if (obs.step === 2 && !state.step1Done) continue;
      const dx = v.x - obs.x;
      const dy = v.y - obs.y;
      const dist = Math.hypot(dx, dy);
      const minDist = obs.r + 13;
      if (dist < minDist && dist > 0.001) {
        const nx = dx / dist;
        const ny = dy / dist;
        v.x = obs.x + nx * minDist;
        v.y = obs.y + ny * minDist;
        v.vx *= 0.45;
        v.vy *= 0.45;
        v.traction = Math.max(12, v.traction - 14);
        state.feedback.invalidShake = 1;
        playCue("warning");
      }
    }

    // Leave snow tread marks
    if (speed > 25) {
      state.tracks.push({ x: v.x, y: v.y, alpha: 0.45 });
      if (state.tracks.length > 220) state.tracks.shift();
    }
    for (const t of state.tracks) {
      t.alpha *= Math.pow(0.985, dt * 60);
    }

    // Interactive traction gates: exact state check prevents double credit
    for (const gate of tractionGates) {
      if ((gate.state === "idle" || gate.state === "selected") && circleIntersectsSprite(gate.x, gate.y, gate.shape.r, v.x, v.y)) {
        gate.state = "completed";
        v.traction = Math.min(100, v.traction + 22);
        state.feedback.successPulse = 1;
        playCue("valid");
      }
    }

    // Level 2 dynamic hazards & dual simultaneous targets
    if (state.level === 2) {
      for (const h of dynamicHazards) {
        h.x = h.baseX + Math.sin(state.elapsed * h.speed + h.phase) * h.dx;
        h.y = h.baseY + Math.sin(state.elapsed * h.speed + h.phase) * h.dy;
        if (circleIntersectsSprite(h.x, h.y, h.r, v.x, v.y)) {
          v.vx *= level2Constraint.hazardSpeedScale;
          v.vy *= level2Constraint.hazardSpeedScale;
          v.traction = Math.max(12, v.traction - level2Constraint.hazardTractionDrop * dt * 10);
        }
      }
      for (const t of dualTargets) {
        if (!t.hit && circleIntersectsSprite(t.x, t.y, t.r, v.x, v.y)) {
          t.hit = true;
          v.traction = Math.min(100, v.traction + 15);
        }
      }
    }

    // Checkpoints & lap progression
    const cp = trackPoints[state.nextCheckpoint];
    if (Math.hypot(v.x - cp.x, v.y - cp.y) < 64) {
      state.nextCheckpoint = (state.nextCheckpoint + 1) % trackPoints.length;
      if (state.nextCheckpoint === 1) {
        const dualOk = state.level !== 2 || !level2Constraint.requireDualTargets || dualTargets.every((t) => t.hit);
        if (state.lap >= TOTAL_LAPS) {
          state.running = false;
          state.finished = true;
          if (dualOk) {
            overlayTitle.textContent = state.level === 1 ? "LEVEL 1 COMPLETE!" : "LEVEL 2 COMPLETE!";
            overlayDesc.textContent = `Finished 3 laps in ${state.elapsed.toFixed(1)}s. Ready for another run?`;
            startBtn.textContent = "PLAY AGAIN";
            if (state.level === 1) nextBtn.classList.remove("hidden");
            else nextBtn.classList.add("hidden");
            playCue("complete");
          } else {
            const aState = dualTargets[0].hit ? "OK" : "MISSING";
            const bState = dualTargets[1].hit ? "OK" : "MISSING";
            overlayTitle.textContent = "LEVEL 2 FAILED!";
            overlayDesc.textContent = `Crossed finish without both dual targets (T-A: ${aState}, T-B: ${bState}). Press R or Retry.`;
            startBtn.textContent = "RETRY";
            nextBtn.classList.add("hidden");
          }
          overlay.classList.remove("hidden");
          updateHud();
          return;
        } else {
          state.lap += 1;
        }
      }
    }

    updateHud();
  }

  function updateHud() {
    if (state.finished) return;
    const speed = Math.round(Math.hypot(state.vehicle.vx, state.vehicle.vy) * 0.45);
    const cpDone = state.nextCheckpoint === 0 ? trackPoints.length - 1 : state.nextCheckpoint - 1;
    const totalProgress = Math.round((((state.lap - 1) * trackPoints.length + cpDone) / (TOTAL_LAPS * trackPoints.length)) * 100);
    lapValue.textContent = state.step1Done ? `${state.lap} / ${TOTAL_LAPS} (${totalProgress}%)` : "STEP 1 / 2";
    timeValue.textContent = `${state.elapsed.toFixed(1)}s`;
    speedValue.textContent = `${speed} km/h`;
    tractionFill.style.width = `${Math.round(state.vehicle.traction)}%`;
  }

  function drawTrack() {
    // Low-contrast background snowfield & distant ridge
    ctx.fillStyle = "#cfe4f5";
    ctx.fillRect(0, 0, W, H);

    ctx.fillStyle = "#bdd6ea";
    ctx.beginPath();
    ctx.moveTo(0, 70);
    ctx.lineTo(140, 32);
    ctx.lineTo(290, 58);
    ctx.lineTo(470, 24);
    ctx.lineTo(660, 54);
    ctx.lineTo(830, 28);
    ctx.lineTo(W, 60);
    ctx.lineTo(W, 0);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.fill();

    // Outer snow banks
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    trackPoints.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.strokeStyle = "#94b8d8";
    ctx.lineWidth = 118;
    ctx.stroke();

    // High-contrast packed snow racing surface
    ctx.strokeStyle = "#f8fbff";
    ctx.lineWidth = 96;
    ctx.stroke();

    // Centerline guide
    ctx.setLineDash([14, 16]);
    ctx.strokeStyle = "rgba(71, 115, 158, 0.35)";
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.setLineDash([]);

    // Ice patches (muted while inactive in step 1, vivid in step 2)
    for (const p of icePatches) {
      const grad = ctx.createRadialGradient(p.x, p.y, 4, p.x, p.y, p.r);
      if (state.step1Done) {
        grad.addColorStop(0, "rgba(56, 189, 248, 0.8)");
        grad.addColorStop(1, "rgba(186, 230, 253, 0.3)");
      } else {
        grad.addColorStop(0, "rgba(148, 163, 184, 0.25)");
        grad.addColorStop(1, "rgba(203, 213, 225, 0.1)");
      }
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Static obstacles (high-contrast when active, faded when inactive)
    for (const obs of staticObstacles) {
      const active = obs.step === 1 || state.step1Done;
      ctx.save();
      ctx.globalAlpha = active ? 1 : 0.28;
      ctx.translate(obs.x, obs.y);
      if (obs.type === "pine") {
        ctx.fillStyle = "#0f172a";
        ctx.beginPath();
        ctx.arc(0, 3, obs.r + 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#166534";
        ctx.beginPath();
        ctx.arc(0, 0, obs.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#4ade80";
        ctx.beginPath();
        ctx.arc(-3, -3, obs.r * 0.45, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = "#1e293b";
        ctx.beginPath();
        ctx.arc(0, 2, obs.r + 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#64748b";
        ctx.beginPath();
        ctx.arc(0, 0, obs.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // First-interaction hint (removed after step 1 succeeds)
    if (state.running && !state.step1Done) {
      ctx.save();
      ctx.fillStyle = "rgba(15, 23, 42, 0.86)";
      ctx.beginPath();
      ctx.roundRect(195, 34, 300, 32, 8);
      ctx.fill();
      ctx.fillStyle = "#f8fafc";
      ctx.font = "600 13px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("Hold W / ↑ & steer past the pine!", 345, 55);
      ctx.restore();
    }

    // Surface & grip status pill on screen
    if (state.running) {
      const v = state.vehicle;
      const onTrack = isOnTrack(v.x, v.y);
      const onIce = isOnIce(v.x, v.y);
      const label = onIce ? "ICE: SLIP!" : (!onTrack ? "LOOSE SNOW: -GRIP" : "COMPACTED: +GRIP");
      const bg = onIce ? "rgba(220, 38, 38, 0.88)" : (!onTrack ? "rgba(217, 119, 6, 0.88)" : "rgba(22, 163, 74, 0.88)");
      ctx.save();
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.roundRect(W - 190, 14, 174, 28, 7);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.font = "700 12px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(label, W - 103, 28);
      ctx.restore();
    }

    // Interactive traction gates (distinct idle, selected, completed states)
    for (const gate of tractionGates) {
      ctx.save();
      ctx.translate(gate.x, gate.y);
      if (gate.state === "idle") {
        ctx.strokeStyle = "#0284c7";
        ctx.fillStyle = "rgba(56, 189, 248, 0.22)";
        ctx.lineWidth = 3;
      } else if (gate.state === "selected") {
        ctx.strokeStyle = "#f59e0b";
        ctx.fillStyle = "rgba(251, 191, 36, 0.35)";
        ctx.lineWidth = 4;
      } else {
        ctx.strokeStyle = "#16a34a";
        ctx.fillStyle = "rgba(74, 222, 128, 0.28)";
        ctx.lineWidth = 3;
      }
      ctx.beginPath();
      ctx.arc(0, 0, gate.shape.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = gate.state === "completed" ? "#15803d" : "#0f172a";
      ctx.font = "700 11px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(gate.state === "completed" ? "OK" : "+GRIP", 0, 0);
      ctx.restore();
    }

    // Level 2 dual simultaneous targets & dynamic hazards
    if (state.level === 2) {
      // Overlap window status pill for dual targets
      const aHit = dualTargets[0].hit;
      const bHit = dualTargets[1].hit;
      const dualLabel = (aHit && bHit)
        ? "TARGETS A & B: SYNCED"
        : `TARGETS: A[${aHit ? "OK" : "--"}] B[${bHit ? "OK" : "--"}]`;
      ctx.save();
      ctx.fillStyle = (aHit && bHit) ? "rgba(22, 163, 74, 0.88)" : "rgba(15, 23, 42, 0.86)";
      ctx.beginPath();
      ctx.roundRect(16, 14, 210, 28, 7);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.font = "700 12px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(dualLabel, 121, 28);
      ctx.restore();

      for (const t of dualTargets) {
        ctx.save();
        ctx.translate(t.x, t.y);
        ctx.strokeStyle = t.hit ? "#16a34a" : "#e11d48";
        ctx.fillStyle = t.hit ? "rgba(74, 222, 128, 0.3)" : "rgba(244, 63, 94, 0.25)";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, t.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#0f172a";
        ctx.font = "700 11px Segoe UI, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(t.hit ? "OK" : `T-${t.id}`, 0, 0);
        ctx.restore();
      }
      for (const h of dynamicHazards) {
        ctx.save();
        ctx.translate(h.x, h.y);
        ctx.fillStyle = "#dc2626";
        ctx.beginPath();
        ctx.arc(0, 0, h.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#fef2f2";
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
      }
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
    const shakeX = (!prefersReducedMotion && state.feedback.invalidShake > 0)
      ? Math.sin(state.elapsed * 55) * 3.5 * state.feedback.invalidShake
      : 0;
    ctx.save();
    ctx.translate(v.x + shakeX, v.y);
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

    // Success outline (compacted snow recovery or gate/target completion)
    if (state.running && (state.feedback.successPulse > 0 || (isOnTrack(v.x, v.y) && !isOnIce(v.x, v.y) && v.traction < 98))) {
      const pulse = prefersReducedMotion ? 1 : (1 + state.feedback.successPulse * 4);
      ctx.strokeStyle = "rgba(74, 222, 128, 0.9)";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(-16 - pulse * 0.5, -11 - pulse * 0.5, 32 + pulse, 22 + pulse, 7);
      ctx.stroke();
    }

    // Invalid-action cue (collision or loose-snow/ice slip)
    if (state.running && (state.feedback.invalidShake > 0 || !isOnTrack(v.x, v.y) || isOnIce(v.x, v.y))) {
      ctx.strokeStyle = "rgba(239, 68, 68, 0.92)";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(-17, -12, 34, 24, 7);
      ctx.stroke();
    }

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
