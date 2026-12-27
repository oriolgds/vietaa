export const SNOW_LEVEL_THRESHOLDS = Object.freeze([0, 4, 10, 20, 35]);

const PROFILE_SNOW_COUNTS = Object.freeze({
  enhanced: 150,
  balanced: 105,
  performance: 44,
});

const STATIC_SNOW_LIMIT = 48;
const GRAVITY = 128;
const MAX_DPR = 2;

export function snowLevelForSolved(solved = 0) {
  const count = Math.max(0, Math.floor(Number(solved) || 0));
  let level = 0;
  for (let i = 0; i < SNOW_LEVEL_THRESHOLDS.length; i += 1) {
    if (count >= SNOW_LEVEL_THRESHOLDS[i]) level = i;
  }
  return level;
}

export function isSnowSeasonActive(date = new Date()) {
  const month = date.getMonth();
  const day = date.getDate();
  return (month === 11 && day >= 21) || (month === 0 && day <= 8);
}

export function snowParticleTarget(profile = "balanced", level = 0) {
  const normalizedProfile = PROFILE_SNOW_COUNTS[profile] ? profile : "balanced";
  const safeLevel = Math.max(0, Math.min(SNOW_LEVEL_THRESHOLDS.length - 1, Math.floor(Number(level) || 0)));
  return Math.min(190, PROFILE_SNOW_COUNTS[normalizedProfile] + safeLevel * 12);
}

function createSpriteCanvas(kind) {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  ctx.translate(size / 2, size / 2);

  if (kind === "crystal") {
    ctx.strokeStyle = "rgba(255,255,255,0.94)";
    ctx.lineWidth = 1.45;
    ctx.lineCap = "round";
    ctx.shadowColor = "rgba(190,220,255,0.75)";
    ctx.shadowBlur = 3;
    for (let i = 0; i < 6; i += 1) {
      ctx.save();
      ctx.rotate((Math.PI / 3) * i);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -23);
      ctx.stroke();
      for (const offset of [-15, -20]) {
        ctx.beginPath();
        ctx.moveTo(0, offset);
        ctx.lineTo(-3.2, offset - 4.2);
        ctx.moveTo(0, offset);
        ctx.lineTo(3.2, offset - 4.2);
        ctx.stroke();
      }
      ctx.restore();
    }
    ctx.beginPath();
    ctx.arc(0, 0, 1.8, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255,255,255,0.95)";
    ctx.fill();
    return canvas;
  }

  const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, 27);
  gradient.addColorStop(0, "rgba(255,255,255,0.98)");
  gradient.addColorStop(0.32, "rgba(244,250,255,0.82)");
  gradient.addColorStop(0.68, "rgba(226,239,255,0.28)");
  gradient.addColorStop(1, "rgba(226,239,255,0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(-size / 2, -size / 2, size, size);
  return canvas;
}

let controller = null;

function createController() {
  const canvas = document.getElementById("xmas-snow-canvas");
  if (!canvas) return null;

  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const sprites = {
    soft: createSpriteCanvas("soft"),
    crystal: createSpriteCanvas("crystal"),
  };
  const reducedMotionQuery = window.matchMedia
    ? window.matchMedia("(prefers-reduced-motion: reduce)")
    : null;
  const motionObserver = typeof MutationObserver !== "undefined"
    ? new MutationObserver(() => syncLoop())
    : null;

  let width = 1;
  let height = 1;
  let flakes = [];
  let rafId = null;
  let lastTimestamp = 0;
  let elapsed = 0;
  let solvedCount = 0;
  let level = 0;
  let burstUntil = 0;
  let destroyed = false;
  let seasonWasActive = null;
  let seasonTimer = null;

  const profile = () => window.VietaaMotion?.getProfile?.() || "balanced";
  const canAnimate = () => isSnowSeasonActive() && !document.hidden &&
    !(reducedMotionQuery && reducedMotionQuery.matches) &&
    (window.VietaaMotion?.shouldAnimate?.("ambient") ?? true);

  const random = (min, max) => min + Math.random() * (max - min);

  function createFlake(initial = false) {
    const depth = Math.random();
    const crystal = Math.random() < 0.24;
    const size = depth < 0.46
      ? random(1.25, 2.35)
      : depth < 0.8
        ? random(2.35, 4)
        : random(4, 6.4);
    return {
      x: random(-60, width + 60),
      y: initial ? random(-48, height) : random(-48, -8),
      size,
      depth,
      vy: random(3, 16),
      terminal: 38 + depth * 62 + size * 4,
      sway: 10 + depth * 30 + random(0, 16),
      swaySpeed: random(0.5, 1.8),
      phase: random(0, Math.PI * 2),
      windFactor: random(0.45, 1.3),
      opacity: 0.34 + depth * 0.54,
      kind: crystal ? "crystal" : "soft",
      drawSize: size * (crystal ? 5.1 : 4.5),
      rotation: random(0, Math.PI * 2),
      rotationSpeed: random(-0.7, 0.7),
    };
  }

  function targetCount() {
    const target = snowParticleTarget(profile(), level);
    return canAnimate() ? target : Math.min(target, STATIC_SNOW_LIMIT);
  }

  function ensureFlakeCount() {
    const target = Math.max(8, targetCount());
    while (flakes.length < target) flakes.push(createFlake(true));
    if (flakes.length > target) flakes.length = target;
    flakes.sort((a, b) => a.depth - b.depth);
  }

  function respawn(flake) {
    const fresh = createFlake(false);
    flake.x = fresh.x;
    flake.y = fresh.y;
    flake.vy = fresh.vy;
    flake.size = fresh.size;
    flake.depth = fresh.depth;
    flake.terminal = fresh.terminal;
    flake.sway = fresh.sway;
    flake.swaySpeed = fresh.swaySpeed;
    flake.phase = fresh.phase;
    flake.windFactor = fresh.windFactor;
    flake.opacity = fresh.opacity;
    flake.kind = fresh.kind;
    flake.drawSize = fresh.drawSize;
    flake.rotation = fresh.rotation;
    flake.rotationSpeed = fresh.rotationSpeed;
  }

  function applySeason(force = false) {
    const active = isSnowSeasonActive();
    const changed = seasonWasActive !== active;
    seasonWasActive = active;
    canvas.style.display = active ? "" : "none";
    const seasonKey = active ? "active" : "inactive";
    if (document.documentElement.dataset.snowSeason !== seasonKey) {
      document.documentElement.dataset.snowSeason = seasonKey;
    }
    if (force || changed) syncLoop();
  }

  function resize() {
    width = Math.max(1, window.innerWidth || document.documentElement.clientWidth || 1);
    height = Math.max(1, window.innerHeight || document.documentElement.clientHeight || 1);
    const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    canvas.width = Math.max(1, Math.round(width * dpr));
    canvas.height = Math.max(1, Math.round(height * dpr));
    canvas.style.width = "100%";
    canvas.style.height = "100%";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = true;
    flakes = [];
    ensureFlakeCount();
    if (!canAnimate()) draw();
  }

  function drawFlake(flake) {
    const half = flake.drawSize / 2;
    ctx.globalAlpha = flake.opacity;
    ctx.save();
    ctx.translate(flake.x, flake.y);
    if (flake.kind === "crystal") ctx.rotate(flake.rotation);
    ctx.drawImage(sprites[flake.kind], -half, -half, flake.drawSize, flake.drawSize);
    ctx.restore();
  }

  function draw() {
    ctx.clearRect(0, 0, width, height);
    for (const flake of flakes) drawFlake(flake);
    ctx.globalAlpha = 1;
  }

  function step(dt) {
    elapsed += dt;
    const boosting = performance.now() < burstUntil ? 1.3 : 1;
    const wind = Math.sin(elapsed * 0.36) * 17 + Math.sin(elapsed * 0.14 + 1.4) * 10;
    const floorY = height + 48;

    for (const flake of flakes) {
      flake.vy = Math.min(flake.vy + GRAVITY * dt * boosting, flake.terminal * boosting);
      const gust = Math.sin(elapsed * flake.swaySpeed + flake.phase);
      flake.x += (wind * flake.windFactor + gust * flake.sway) * dt * boosting;
      flake.y += flake.vy * dt * boosting;
      flake.rotation += flake.rotationSpeed * dt;

      if (flake.y > floorY || flake.x < -72 || flake.x > width + 72) respawn(flake);
    }
  }

  function frame(timestamp) {
    rafId = null;
    if (destroyed) return;
    if (!canAnimate()) {
      ensureFlakeCount();
      draw();
      return;
    }

    const delta = lastTimestamp ? Math.min(0.05, Math.max(0, (timestamp - lastTimestamp) / 1000)) : 0.016;
    lastTimestamp = timestamp;
    step(delta);
    draw();
    rafId = window.requestAnimationFrame(frame);
  }

  function start() {
    if (destroyed || rafId !== null || !canAnimate()) return;
    lastTimestamp = 0;
    rafId = window.requestAnimationFrame(frame);
  }

  function stop() {
    if (rafId !== null && window.cancelAnimationFrame) window.cancelAnimationFrame(rafId);
    rafId = null;
    lastTimestamp = 0;
  }

  function syncLoop() {
    if (destroyed) return;
    ensureFlakeCount();
    if (canAnimate()) start();
    else {
      stop();
      draw();
    }
  }

  function setSolvedCount(count) {
    const previousCount = solvedCount;
    const previousLevel = level;
    const nextCount = Math.max(0, Math.floor(Number(count) || 0));
    const nextLevel = snowLevelForSolved(nextCount);
    const leveledUp = nextLevel > previousLevel;
    solvedCount = nextCount;
    level = nextLevel;
    const levelKey = String(level);
    const solvedKey = String(solvedCount);
    if (document.documentElement.dataset.snowLevel !== levelKey) {
      document.documentElement.dataset.snowLevel = levelKey;
    }
    if (document.documentElement.dataset.snowSolved !== solvedKey) {
      document.documentElement.dataset.snowSolved = solvedKey;
    }
    if (nextCount === previousCount && nextLevel === previousLevel) return;
    if (leveledUp) burstUntil = performance.now() + 2400;
    ensureFlakeCount();
    syncLoop();
  }

  function burst() {
    burstUntil = performance.now() + 2200;
    syncLoop();
  }

  resize();
  setSolvedCount(0);
  applySeason(true);

  window.addEventListener("resize", resize);
  window.addEventListener("orientationchange", resize);

  const onVisibilityChange = () => syncLoop();
  const onReducedMotionChange = () => syncLoop();
  document.addEventListener("visibilitychange", onVisibilityChange);
  if (reducedMotionQuery) {
    if (typeof reducedMotionQuery.addEventListener === "function") {
      reducedMotionQuery.addEventListener("change", onReducedMotionChange);
    } else if (typeof reducedMotionQuery.addListener === "function") {
      reducedMotionQuery.addListener(onReducedMotionChange);
    }
  }
  if (motionObserver) {
    motionObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-motion-quality", "data-reduced-motion"],
    });
  }

  seasonTimer = window.setInterval(() => applySeason(false), 30000);

  return {
    setSolvedCount,
    burst,
    destroy() {
      destroyed = true;
      stop();
      if (seasonTimer !== null) window.clearInterval(seasonTimer);
      window.removeEventListener("resize", resize);
      window.removeEventListener("orientationchange", resize);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      if (reducedMotionQuery) {
        if (typeof reducedMotionQuery.removeEventListener === "function") {
          reducedMotionQuery.removeEventListener("change", onReducedMotionChange);
        } else if (typeof reducedMotionQuery.removeListener === "function") {
          reducedMotionQuery.removeListener(onReducedMotionChange);
        }
      }
      if (motionObserver) motionObserver.disconnect();
    },
  };
}

export function initWinterDecoration() {
  if (typeof document === "undefined") return null;
  if (!controller) controller = createController();
  return controller;
}

export function setWinterSnowProgress(solvedCount) {
  controller?.setSolvedCount(solvedCount);
}

export function burstWinterSnow() {
  controller?.burst();
}
