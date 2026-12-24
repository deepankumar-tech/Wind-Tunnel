/* ==========================================================================
   WIND TUNNEL — Physics Simulation Engine (physics.js)
   Fixed-timestep 2D aerodynamic simulation with fans, wind occlusion,
   pressure zones, moving obstacles, switches, gates, hazards, and targets.
   Works in both browser (window.WindTunnel.Physics) and Node.js tests.
   ========================================================================== */
(function (root) {
  'use strict';

  const WORLD_W = 1000;
  const WORLD_H = 620;
  const WALL_T = 36;
  const FIXED_DT = 1 / 60;
  const MAX_SPEED = 580;

  const DEFAULTS = {
    GRAVITY: 210,
    PAR_TIME: 45,
    FAN_RADIUS: 28,
    FAN_MAX_FORCE: 620,
    FAN_RANGE: 520,
    FAN_HALF_WIDTH: 38,
    FAN_SPREAD_DEG: 10,
    ORB_RADIUS: 19,
    ORB_MASS: 1.0,
    ORB_AIR_DRAG: 0.92,
    ORB_BOUNCE: 0.42,
    SWITCH_RADIUS: 24,
    CORE_RADIUS: 16,
    TARGET_RADIUS: 42,
    TARGET_HOLD_SEC: 0.72,
    GATE_OPEN_RATE: 2.8,
    GATE_CLOSE_RATE: 1.9,
    STUCK_TIME_SEC: 1.1,
    STUCK_WIND_THRESHOLD: 140,
    TRAIL_MAX_POINTS: 22,
  };

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function normalizeAngle(rad) {
    let a = rad % (Math.PI * 2);
    if (a > Math.PI) a -= Math.PI * 2;
    if (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  /**
   * Shortest angular distance from `from` to `to`, respecting optional bounds.
   */
  function lerpAngle(from, to, t) {
    let diff = normalizeAngle(to - from);
    return from + diff * t;
  }

  function degToRad(deg) {
    return (deg * Math.PI) / 180;
  }

  function radToDeg(rad) {
    return (rad * 180) / Math.PI;
  }

  /**
   * Clamp an angle (radians) between optional minDeg/maxDeg bounds.
   */
  function clampFanAngle(rad, fan) {
    if (typeof fan.minDeg !== 'number' || typeof fan.maxDeg !== 'number') {
      return normalizeAngle(rad);
    }
    const minR = degToRad(fan.minDeg);
    const maxR = degToRad(fan.maxDeg);
    const mid = (minR + maxR) * 0.5;
    const half = (maxR - minR) * 0.5;
    const rel = normalizeAngle(rad - mid);
    return mid + clamp(rel, -half, half);
  }

  /**
   * Segment vs AABB intersection test (Liang-Barsky slab method).
   * Returns true if segment (x1,y1)->(x2,y2) intersects rectangle r.
   */
  function segmentIntersectsRect(x1, y1, x2, y2, r) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    let t0 = 0;
    let t1 = 1;

    const checks = [
      [-dx, x1 - r.x],
      [dx, r.x + r.w - x1],
      [-dy, y1 - r.y],
      [dy, r.y + r.h - y1],
    ];

    for (let i = 0; i < 4; i++) {
      const p = checks[i][0];
      const q = checks[i][1];
      if (Math.abs(p) < 1e-8) {
        if (q < 0) return false;
      } else {
        const t = q / p;
        if (p < 0) {
          if (t > t1) return false;
          if (t > t0) t0 = t;
        } else {
          if (t < t0) return false;
          if (t < t1) t1 = t;
        }
      }
    }
    return t0 <= t1;
  }

  /**
   * Circle vs AABB overlap test.
   */
  function circleIntersectsRect(cx, cy, cr, r) {
    const closestX = clamp(cx, r.x, r.x + r.w);
    const closestY = clamp(cy, r.y, r.y + r.h);
    const dx = cx - closestX;
    const dy = cy - closestY;
    return dx * dx + dy * dy < cr * cr;
  }

  /**
   * Returns the current world-space rectangle for a sliding gate.
   */
  function getGateRect(gate) {
    const p = gate.openProgress || 0;
    const ox = (gate.openDx || 0) * p;
    const oy = (gate.openDy || 0) * p;
    return {
      x: gate.x + ox,
      y: gate.y + oy,
      w: gate.w,
      h: gate.h,
    };
  }

  /**
   * Computes current effective power (0..~1.2) of a fan including turbulence pulsing.
   */
  function getFanEffectivePower(fan, time) {
    const base = clamp(fan.power, 0, 100) / 100;
    if (!fan.pulseAmp) return base;
    const wave = Math.sin(time * (fan.pulseFreq || 2.1) + (fan.pulsePhase || 0));
    return clamp(base * (1 + fan.pulseAmp * wave), 0, 1.25);
  }

  /**
   * Computes instantaneous force vector of a pressure zone at `time`.
   */
  function getZoneForce(zone, time) {
    if (!zone.pulseAmp) {
      return { fx: zone.fx, fy: zone.fy };
    }
    const wave = Math.sin(time * (zone.pulseFreq || 1.6) + (zone.pulsePhase || 0));
    return {
      fx: zone.fx + (zone.pulseFx || 0) * wave,
      fy: zone.fy + (zone.pulseFy || 0) * wave,
    };
  }

  /**
   * Deep-clone level definition into a live mutable simulation state.
   */
  function createSimulation(levelDef) {
    const fans = levelDef.fans.map((f) => ({
      id: f.id,
      label: f.label || f.id,
      x: f.x,
      y: f.y,
      r: f.r || DEFAULTS.FAN_RADIUS,
      angle: degToRad(f.angleDeg),
      targetAngle: degToRad(f.angleDeg),
      initialAngleDeg: f.angleDeg,
      minDeg: typeof f.minDeg === 'number' ? f.minDeg : undefined,
      maxDeg: typeof f.maxDeg === 'number' ? f.maxDeg : undefined,
      power: f.power,
      maxForce: f.maxForce || DEFAULTS.FAN_MAX_FORCE,
      range: f.range || DEFAULTS.FAN_RANGE,
      halfWidth: f.halfWidth || DEFAULTS.FAN_HALF_WIDTH,
      halfSpread: degToRad(typeof f.spreadDeg === 'number' ? f.spreadDeg : DEFAULTS.FAN_SPREAD_DEG),
      mode: f.mode || 'blower', // 'blower' or 'suction'
      allowModeToggle: Boolean(f.allowModeToggle),
      rotatable: f.rotatable !== false,
      adjustable: f.adjustable !== false,
      pulseAmp: f.pulseAmp || 0,
      pulseFreq: f.pulseFreq || 2.0,
      pulsePhase: f.pulsePhase || 0,
      bladePhase: Math.random() * Math.PI * 2,
      disabled: Boolean(f.disabled),
    }));

    const orbs = levelDef.orbs.map((o, idx) => ({
      id: o.id || 'orb-' + idx,
      x: o.x,
      y: o.y,
      vx: o.vx || 0,
      vy: o.vy || 0,
      r: o.r || DEFAULTS.ORB_RADIUS,
      mass: o.mass || DEFAULTS.ORB_MASS,
      gravScale: typeof o.gravScale === 'number' ? o.gravScale : 1.0,
      airDrag: typeof o.airDrag === 'number' ? o.airDrag : DEFAULTS.ORB_AIR_DRAG,
      bounce: typeof o.bounce === 'number' ? o.bounce : DEFAULTS.ORB_BOUNCE,
      spin: 0,
      spinVel: 0,
      captured: false,
      destroyed: false,
      trail: [],
      stuckTimer: 0,
    }));

    const walls = (levelDef.walls || []).map((w) => ({
      x: w.x,
      y: w.y,
      w: w.w,
      h: w.h,
      kind: w.kind || 'metal',
      blocksWind: w.blocksWind !== false,
    }));

    const gates = (levelDef.gates || []).map((g) => ({
      id: g.id,
      x: g.x,
      y: g.y,
      w: g.w,
      h: g.h,
      openDx: g.openDx || 0,
      openDy: g.openDy || 0,
      switchIds: (g.switchIds || []).slice(),
      openProgress: 0,
      isOpen: false,
      label: g.label || g.id,
    }));

    const switches = (levelDef.switches || []).map((s) => ({
      id: s.id,
      x: s.x,
      y: s.y,
      r: s.r || DEFAULTS.SWITCH_RADIUS,
      type: s.type || 'latch',
      active: false,
      holdGrace: 0,
      pulse: 0,
      label: s.label || s.id,
      links: (s.links || []).slice(),
    }));

    const zones = (levelDef.zones || []).map((z) => ({
      id: z.id,
      x: z.x,
      y: z.y,
      w: z.w,
      h: z.h,
      fx: z.fx || 0,
      fy: z.fy || 0,
      pulseAmp: z.pulseAmp || 0,
      pulseFreq: z.pulseFreq || 1.6,
      pulsePhase: z.pulsePhase || 0,
      pulseFx: z.pulseFx || 0,
      pulseFy: z.pulseFy || 0,
      kind: z.kind || 'pressure',
      label: z.label || '',
    }));

    const movers = (levelDef.movers || []).map((m) => {
      const startX = m.x1 + (m.x2 - m.x1) * (0.5 + 0.5 * Math.sin(m.phase || 0));
      const startY = m.y1 + (m.y2 - m.y1) * (0.5 + 0.5 * Math.sin(m.phase || 0));
      return {
        id: m.id,
        x1: m.x1,
        y1: m.y1,
        x2: m.x2,
        y2: m.y2,
        w: m.w,
        h: m.h,
        speed: m.speed || 1.2,
        phase: m.phase || 0,
        x: startX,
        y: startY,
        vx: 0,
        vy: 0,
        blocksWind: m.blocksWind !== false,
      };
    });

    const hazards = (levelDef.hazards || []).map((h) => ({
      x: h.x,
      y: h.y,
      w: h.w,
      h: h.h,
      label: h.label || '',
    }));

    const cores = (levelDef.cores || []).map((c) => ({
      id: c.id,
      x: c.x,
      y: c.y,
      r: c.r || DEFAULTS.CORE_RADIUS,
      collected: false,
      bobPhase: Math.random() * Math.PI * 2,
    }));

    const targets = (levelDef.targets || []).map((t, idx) => ({
      id: t.id || 'target-' + idx,
      x: t.x,
      y: t.y,
      r: t.r || DEFAULTS.TARGET_RADIUS,
      holdRequired: t.holdRequired || DEFAULTS.TARGET_HOLD_SEC,
      holdProgress: 0,
      label: t.label || 'TARGET',
      activeOrbId: null,
    }));

    return {
      levelId: levelDef.id,
      time: 0,
      gravity: typeof levelDef.gravity === 'number' ? levelDef.gravity : DEFAULTS.GRAVITY,
      parTime: levelDef.parTime || DEFAULTS.PAR_TIME,
      fans,
      orbs,
      walls,
      gates,
      switches,
      zones,
      movers,
      hazards,
      cores,
      targets,
      status: 'playing', // 'playing' | 'victory' | 'failed'
      failReason: '',
      failPoint: null,
      coresCollected: 0,
      totalCores: cores.length,
      bounceCount: 0,
      switchActivations: 0,
    };
  }

  /**
   * Computes net wind occlusion factor (0 = fully blocked, 1 = unobstructed).
   */
  function computeWindOcclusion(sim, fx, fy, ox, oy) {
    let visibility = 1.0;

    for (let i = 0; i < sim.walls.length; i++) {
      const w = sim.walls[i];
      if (!w.blocksWind) continue;
      if (segmentIntersectsRect(fx, fy, ox, oy, w)) {
        return 0;
      }
    }

    for (let i = 0; i < sim.gates.length; i++) {
      const g = sim.gates[i];
      if (g.openProgress >= 0.92) continue;
      const rect = getGateRect(g);
      if (segmentIntersectsRect(fx, fy, ox, oy, rect)) {
        visibility *= g.openProgress;
        if (visibility < 0.05) return 0;
      }
    }

    for (let i = 0; i < sim.movers.length; i++) {
      const m = sim.movers[i];
      if (!m.blocksWind) continue;
      const rect = { x: m.x, y: m.y, w: m.w, h: m.h };
      if (segmentIntersectsRect(fx, fy, ox, oy, rect)) {
        visibility *= 0.25;
      }
    }

    return visibility;
  }

  /**
   * Computes the wind force applied by a single fan at world point (px, py).
   */
  function sampleFanForce(sim, fan, px, py, time, includeOcclusion) {
    if (fan.disabled) return { fx: 0, fy: 0, strength: 0 };
    const effPower = getFanEffectivePower(fan, time);
    if (effPower <= 0.005) return { fx: 0, fy: 0, strength: 0 };

    const cos = Math.cos(fan.angle);
    const sin = Math.sin(fan.angle);
    const dx = px - fan.x;
    const dy = py - fan.y;

    const u = dx * cos + dy * sin;
    const v = -dx * sin + dy * cos;

    if (u < 6 || u > fan.range) return { fx: 0, fy: 0, strength: 0 };

    // Wider pickup envelope near the nozzle so resting orbs on the floor lift cleanly
    const pickupBoost = u < 180 ? (1 - u / 180) * 24 : 0;
    const halfW = fan.halfWidth + pickupBoost + u * Math.tan(fan.halfSpread);
    if (Math.abs(v) > halfW) return { fx: 0, fy: 0, strength: 0 };

    let occlusion = 1.0;
    if (includeOcclusion !== false) {
      const nozzleX = fan.x + cos * (fan.r * 0.72);
      const nozzleY = fan.y + sin * (fan.r * 0.72);
      occlusion = computeWindOcclusion(sim, nozzleX, nozzleY, px, py);
      if (occlusion <= 0.01) return { fx: 0, fy: 0, strength: 0 };
    }

    const distT = u / fan.range;
    const distFactor = Math.max(0.38, 1.0 - 0.54 * Math.pow(distT, 1.15));
    const edgeT = Math.min(1, Math.abs(v) / halfW);
    const edgeFactor = Math.pow(Math.cos(edgeT * Math.PI * 0.5), 0.48);

    const sign = fan.mode === 'suction' ? -1 : 1;
    const mag = fan.maxForce * effPower * distFactor * edgeFactor * occlusion;

    // Gentle Bernoulli-style centering force helps orbs ride streams smoothly
    const centerPull = -v * 0.65 * effPower * edgeFactor * occlusion;

    return {
      fx: cos * mag * sign + -sin * centerPull,
      fy: sin * mag * sign + cos * centerPull,
      strength: mag,
    };
  }

  /**
   * Resolves circle vs axis-aligned rectangle collision with optional moving obstacle velocity.
   */
  function resolveCircleRect(orb, rect, obsVx, obsVy, events, surfaceKind) {
    const closestX = clamp(orb.x, rect.x, rect.x + rect.w);
    const closestY = clamp(orb.y, rect.y, rect.y + rect.h);
    let dx = orb.x - closestX;
    let dy = orb.y - closestY;
    let distSq = dx * dx + dy * dy;

    if (distSq >= orb.r * orb.r) return false;

    let nx = 0;
    let ny = 0;
    let overlap = 0;

    if (distSq > 1e-6) {
      const dist = Math.sqrt(distSq);
      nx = dx / dist;
      ny = dy / dist;
      overlap = orb.r - dist;
    } else {
      // Center is inside rect — push out along shallowest axis
      const left = orb.x - rect.x;
      const right = rect.x + rect.w - orb.x;
      const top = orb.y - rect.y;
      const bottom = rect.y + rect.h - orb.y;
      const minEdge = Math.min(left, right, top, bottom);
      if (minEdge === left) {
        nx = -1;
        overlap = left + orb.r;
      } else if (minEdge === right) {
        nx = 1;
        overlap = right + orb.r;
      } else if (minEdge === top) {
        ny = -1;
        overlap = top + orb.r;
      } else {
        ny = 1;
        overlap = bottom + orb.r;
      }
    }

    orb.x += nx * overlap;
    orb.y += ny * overlap;

    const rvx = orb.vx - obsVx;
    const rvy = orb.vy - obsVy;
    const velAlongNormal = rvx * nx + rvy * ny;

    if (velAlongNormal < 0) {
      const e = orb.bounce;
      const impulse = -(1 + e) * velAlongNormal;
      orb.vx += nx * impulse;
      orb.vy += ny * impulse;

      // Slight tangential damping & visual spin
      const tx = -ny;
      const ty = nx;
      const vt = rvx * tx + rvy * ty;
      orb.vx -= tx * vt * 0.06;
      orb.vy -= ty * vt * 0.06;
      orb.spinVel = clamp(vt / Math.max(8, orb.r), -14, 14);

      const impactSpeed = Math.abs(velAlongNormal);
      if (impactSpeed > 65 && events) {
        events.push({
          type: 'bounce',
          x: closestX,
          y: closestY,
          intensity: clamp(impactSpeed / 320, 0.15, 1),
          surface: surfaceKind || 'wall',
        });
      }
    } else if (Math.abs(obsVx) + Math.abs(obsVy) > 5) {
      // Gently carry orb clear of moving obstacle face
      orb.vx += obsVx * 0.12;
      orb.vy += obsVy * 0.12;
    }

    return true;
  }

  /**
   * Resolves orb collision against a circular fan housing so orbs bounce off fans cleanly.
   */
  function resolveCircleFan(orb, fan, events) {
    const dx = orb.x - fan.x;
    const dy = orb.y - fan.y;
    const minDist = orb.r + fan.r * 0.88;
    const distSq = dx * dx + dy * dy;
    if (distSq >= minDist * minDist || distSq < 1e-6) return false;

    const dist = Math.sqrt(distSq);
    const nx = dx / dist;
    const ny = dy / dist;
    const overlap = minDist - dist;
    orb.x += nx * overlap;
    orb.y += ny * overlap;

    const vn = orb.vx * nx + orb.vy * ny;
    if (vn < 0) {
      const imp = -(1 + orb.bounce * 0.85) * vn;
      orb.vx += nx * imp;
      orb.vy += ny * imp;
      if (Math.abs(vn) > 70 && events) {
        events.push({
          type: 'bounce',
          x: fan.x + nx * fan.r,
          y: fan.y + ny * fan.r,
          intensity: clamp(Math.abs(vn) / 300, 0.2, 0.9),
          surface: 'fan',
        });
      }
    }
    return true;
  }

  /**
   * Resolves elastic collision between two floating orbs.
   */
  function resolveOrbPair(a, b, events) {
    if (a.destroyed || b.destroyed) return false;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const minDist = a.r + b.r;
    const distSq = dx * dx + dy * dy;
    if (distSq >= minDist * minDist || distSq < 1e-6) return false;

    const dist = Math.sqrt(distSq);
    const nx = dx / dist;
    const ny = dy / dist;
    const overlap = minDist - dist;
    const totalMass = a.mass + b.mass;
    const ratioA = b.mass / totalMass;
    const ratioB = a.mass / totalMass;

    a.x -= nx * overlap * ratioA;
    a.y -= ny * overlap * ratioA;
    b.x += nx * overlap * ratioB;
    b.y += ny * overlap * ratioB;

    const rvx = b.vx - a.vx;
    const rvy = b.vy - a.vy;
    const vn = rvx * nx + rvy * ny;
    if (vn < 0) {
      const restitution = Math.min(a.bounce, b.bounce);
      const j = (-(1 + restitution) * vn) / (1 / a.mass + 1 / b.mass);
      a.vx -= (j / a.mass) * nx;
      a.vy -= (j / a.mass) * ny;
      b.vx += (j / b.mass) * nx;
      b.vy += (j / b.mass) * ny;
      if (Math.abs(vn) > 65 && events) {
        events.push({
          type: 'bounce',
          x: a.x + nx * a.r,
          y: a.y + ny * a.r,
          intensity: clamp(Math.abs(vn) / 300, 0.2, 0.9),
          surface: 'orb',
        });
      }
    }
    return true;
  }

  /**
   * Advance the simulation by one fixed step `dt` (typically 1/60s).
   * Returns an array of gameplay events for audio and particle feedback.
   */
  function stepSimulation(sim, dt) {
    const events = [];
    if (sim.status !== 'playing') {
      // Keep fans spinning softly during victory/failure overlay
      for (let i = 0; i < sim.fans.length; i++) {
        const f = sim.fans[i];
        f.bladePhase += (0.8 + getFanEffectivePower(f, sim.time) * 14) * dt;
      }
      return events;
    }

    sim.time += dt;

    // 1. Update fans (smooth rotation + blade spin)
    for (let i = 0; i < sim.fans.length; i++) {
      const f = sim.fans[i];
      f.angle = clampFanAngle(lerpAngle(f.angle, f.targetAngle, Math.min(1, dt * 11)), f);
      const eff = getFanEffectivePower(f, sim.time);
      const dir = f.mode === 'suction' ? -1 : 1;
      f.bladePhase += dir * (0.4 + eff * 19.5) * dt;
    }

    // 2. Update moving obstacles
    for (let i = 0; i < sim.movers.length; i++) {
      const m = sim.movers[i];
      const prevX = m.x;
      const prevY = m.y;
      const t = 0.5 + 0.5 * Math.sin(sim.time * m.speed + m.phase);
      m.x = lerp(m.x1, m.x2, t);
      m.y = lerp(m.y1, m.y2, t);
      m.vx = (m.x - prevX) / dt;
      m.vy = (m.y - prevY) / dt;
    }

    // 3. Decrement hold-type switch grace timer before checking orb contacts
    for (let i = 0; i < sim.switches.length; i++) {
      const sw = sim.switches[i];
      if (sw.type === 'hold') {
        sw.holdGrace = Math.max(0, (sw.holdGrace || 0) - dt);
        sw.active = sw.holdGrace > 0;
      }
      sw.pulse += dt * 3.5;
    }

    // 4. Integrate each orb
    for (let oi = 0; oi < sim.orbs.length; oi++) {
      const orb = sim.orbs[oi];
      if (orb.destroyed) continue;

      let fx = 0;
      let fy = sim.gravity * orb.mass * orb.gravScale;

      // Fan forces
      let localWindMag = 0;
      for (let fi = 0; fi < sim.fans.length; fi++) {
        const res = sampleFanForce(sim, sim.fans[fi], orb.x, orb.y, sim.time, true);
        fx += res.fx;
        fy += res.fy;
        localWindMag += res.strength;
      }

      // Pressure zones
      for (let zi = 0; zi < sim.zones.length; zi++) {
        const z = sim.zones[zi];
        if (orb.x >= z.x && orb.x <= z.x + z.w && orb.y >= z.y && orb.y <= z.y + z.h) {
          const zf = getZoneForce(z, sim.time);
          // Smooth edge feathering so entering a pressure zone feels organic
          const margin = 18;
          const ex = Math.min(1, Math.min(orb.x - z.x, z.x + z.w - orb.x) / margin);
          const ey = Math.min(1, Math.min(orb.y - z.y, z.y + z.h - orb.y) / margin);
          const blend = clamp(Math.min(ex, ey) * 0.6 + 0.4, 0.35, 1);
          fx += zf.fx * blend;
          fy += zf.fy * blend;
          localWindMag += Math.hypot(zf.fx, zf.fy) * 0.6 * blend;
        }
      }

      // Magnetic capture assist inside & near target zone
      for (let ti = 0; ti < sim.targets.length; ti++) {
        const tgt = sim.targets[ti];
        const dx = tgt.x - orb.x;
        const dy = tgt.y - orb.y;
        const dist = Math.hypot(dx, dy);
        const attractR = tgt.r * 2.1;
        if (dist < attractR) {
          const pullT = 1 - dist / attractR;
          fx += dx * 9.2 * pullT * orb.mass;
          fy += dy * 9.2 * pullT * orb.mass;
          // Damping inside target ring makes capture crisp and gratifying
          const damp = 1 - clamp(pullT * 4.4 * dt, 0, 0.16);
          orb.vx *= damp;
          orb.vy *= damp;
        }
      }

      // Apply acceleration & exponential air drag
      orb.vx += (fx / orb.mass) * dt;
      orb.vy += (fy / orb.mass) * dt;

      const dragFactor = Math.exp(-orb.airDrag * dt);
      orb.vx *= dragFactor;
      orb.vy *= dragFactor;

      // Clamp maximum velocity for tunneling prevention
      const spd = Math.hypot(orb.vx, orb.vy);
      if (spd > MAX_SPEED) {
        const s = MAX_SPEED / spd;
        orb.vx *= s;
        orb.vy *= s;
      }

      // Sub-step position to keep high-speed collisions bulletproof
      const subSteps = spd > 280 ? 2 : 1;
      const subDt = dt / subSteps;
      for (let s = 0; s < subSteps; s++) {
        orb.x += orb.vx * subDt;
        orb.y += orb.vy * subDt;

        // Chamber boundary collision
        if (orb.x - orb.r < WALL_T) {
          orb.x = WALL_T + orb.r;
          if (orb.vx < 0) {
            if (Math.abs(orb.vx) > 75) {
              events.push({ type: 'bounce', x: WALL_T, y: orb.y, intensity: clamp(Math.abs(orb.vx) / 320, 0.15, 0.9), surface: 'wall' });
            }
            orb.vx = -orb.vx * orb.bounce;
          }
        } else if (orb.x + orb.r > WORLD_W - WALL_T) {
          orb.x = WORLD_W - WALL_T - orb.r;
          if (orb.vx > 0) {
            if (Math.abs(orb.vx) > 75) {
              events.push({ type: 'bounce', x: WORLD_W - WALL_T, y: orb.y, intensity: clamp(Math.abs(orb.vx) / 320, 0.15, 0.9), surface: 'wall' });
            }
            orb.vx = -orb.vx * orb.bounce;
          }
        }

        if (orb.y - orb.r < WALL_T) {
          orb.y = WALL_T + orb.r;
          if (orb.vy < 0) {
            if (Math.abs(orb.vy) > 75) {
              events.push({ type: 'bounce', x: orb.x, y: WALL_T, intensity: clamp(Math.abs(orb.vy) / 320, 0.15, 0.9), surface: 'wall' });
            }
            orb.vy = -orb.vy * orb.bounce;
          }
        } else if (orb.y + orb.r > WORLD_H - WALL_T) {
          orb.y = WORLD_H - WALL_T - orb.r;
          if (orb.vy > 0) {
            if (Math.abs(orb.vy) > 75) {
              events.push({ type: 'bounce', x: orb.x, y: WORLD_H - WALL_T, intensity: clamp(Math.abs(orb.vy) / 320, 0.15, 0.9), surface: 'wall' });
            }
            orb.vy = -orb.vy * orb.bounce;
            orb.vx *= 0.97;
          }
        }

        // Static walls
        for (let wi = 0; wi < sim.walls.length; wi++) {
          resolveCircleRect(orb, sim.walls[wi], 0, 0, events, 'wall');
        }

        // Moving obstacles
        for (let mi = 0; mi < sim.movers.length; mi++) {
          const m = sim.movers[mi];
          resolveCircleRect(orb, { x: m.x, y: m.y, w: m.w, h: m.h }, m.vx, m.vy, events, 'mover');
        }

        // Closed/sliding gates
        for (let gi = 0; gi < sim.gates.length; gi++) {
          const g = sim.gates[gi];
          if (g.openProgress >= 0.98) continue;
          resolveCircleRect(orb, getGateRect(g), 0, 0, events, 'gate');
        }

        // Fan housings
        for (let fi = 0; fi < sim.fans.length; fi++) {
          resolveCircleFan(orb, sim.fans[fi], events);
        }
      }

      // Spin physics
      orb.spinVel += (localWindMag * 0.004 - orb.spinVel * 1.4) * dt;
      orb.spin += orb.spinVel * dt;

      // Trail history
      if (sim.time % 0.01 < dt || orb.trail.length === 0) {
        orb.trail.push({ x: orb.x, y: orb.y });
        if (orb.trail.length > DEFAULTS.TRAIL_MAX_POINTS) orb.trail.shift();
      }

      // Anti-stuck safeguard: if trapped under strong opposing contact with tiny velocity
      if (Math.hypot(orb.vx, orb.vy) < 3 && localWindMag > DEFAULTS.STUCK_WIND_THRESHOLD) {
        orb.stuckTimer += dt;
        if (orb.stuckTimer > DEFAULTS.STUCK_TIME_SEC) {
          orb.vy -= 42;
          orb.vx += (orb.x < WORLD_W * 0.5 ? 1 : -1) * 24;
          orb.stuckTimer = 0;
        }
      } else {
        orb.stuckTimer = 0;
      }

      // Switches
      for (let si = 0; si < sim.switches.length; si++) {
        const sw = sim.switches[si];
        const dist = Math.hypot(orb.x - sw.x, orb.y - sw.y);
        if (dist <= sw.r + orb.r * 0.78) {
          if (!sw.active) {
            sw.active = true;
            if (sw.type === 'hold') sw.holdGrace = 0.25;
            events.push({ type: 'switch', id: sw.id, x: sw.x, y: sw.y, label: sw.label });
          } else if (sw.type === 'hold') {
            sw.active = true;
            sw.holdGrace = 0.25;
          }
        }
      }

      // Bonus Data Cores
      for (let ci = 0; ci < sim.cores.length; ci++) {
        const c = sim.cores[ci];
        if (c.collected) continue;
        if (Math.hypot(orb.x - c.x, orb.y - c.y) <= c.r + orb.r) {
          c.collected = true;
          sim.coresCollected += 1;
          events.push({ type: 'core', id: c.id, x: c.x, y: c.y });
        }
      }

      // Hazards
      for (let hi = 0; hi < sim.hazards.length; hi++) {
        const h = sim.hazards[hi];
        // Slight forgiving inset so grazing visual glow feels fair
        const hitbox = { x: h.x + 4, y: h.y + 4, w: Math.max(4, h.w - 8), h: Math.max(4, h.h - 8) };
        if (circleIntersectsRect(orb.x, orb.y, orb.r * 0.85, hitbox)) {
          orb.destroyed = true;
          sim.status = 'failed';
          sim.failReason = 'Discharge Hazard Triggered';
          sim.failPoint = { x: orb.x, y: orb.y };
          events.push({ type: 'hazard', x: orb.x, y: orb.y });
          return events;
        }
      }
    }

    // 4b. Orb-to-orb elastic collisions for multi-probe chambers
    if (sim.orbs.length > 1) {
      for (let i = 0; i < sim.orbs.length; i++) {
        for (let j = i + 1; j < sim.orbs.length; j++) {
          resolveOrbPair(sim.orbs[i], sim.orbs[j], events);
        }
      }
    }

    // 5. Update gates from linked switches
    for (let gi = 0; gi < sim.gates.length; gi++) {
      const g = sim.gates[gi];
      const allActive = g.switchIds.length > 0 && g.switchIds.every((id) => {
        const sw = sim.switches.find((s) => s.id === id);
        return sw && sw.active;
      });
      const wasOpen = g.isOpen;
      g.isOpen = allActive;
      const targetP = allActive ? 1 : 0;
      const rate = allActive ? DEFAULTS.GATE_OPEN_RATE : DEFAULTS.GATE_CLOSE_RATE;
      if (g.openProgress < targetP) {
        g.openProgress = Math.min(targetP, g.openProgress + rate * dt);
      } else if (g.openProgress > targetP) {
        g.openProgress = Math.max(targetP, g.openProgress - rate * dt);
      }
      if (!wasOpen && g.isOpen) {
        events.push({ type: 'gateOpen', id: g.id, x: g.x + g.w * 0.5, y: g.y + g.h * 0.5 });
      } else if (wasOpen && !g.isOpen) {
        events.push({ type: 'gateClose', id: g.id, x: g.x + g.w * 0.5, y: g.y + g.h * 0.5 });
      }
    }

    // 6. Check targets
    let allCaptured = sim.targets.length > 0;
    for (let ti = 0; ti < sim.targets.length; ti++) {
      const tgt = sim.targets[ti];
      let insideOrb = null;
      for (let oi = 0; oi < sim.orbs.length; oi++) {
        const orb = sim.orbs[oi];
        if (orb.destroyed) continue;
        if (Math.hypot(orb.x - tgt.x, orb.y - tgt.y) <= tgt.r) {
          insideOrb = orb;
          break;
        }
      }

      if (insideOrb) {
        if (!tgt.activeOrbId) {
          events.push({ type: 'targetEnter', id: tgt.id, orbId: insideOrb.id, x: tgt.x, y: tgt.y });
        }
        const prevStep = Math.floor(tgt.holdProgress * 4);
        tgt.holdProgress = Math.min(1, tgt.holdProgress + dt / tgt.holdRequired);
        tgt.activeOrbId = insideOrb.id;
        const nextStep = Math.floor(tgt.holdProgress * 4);
        if (nextStep > prevStep && tgt.holdProgress < 1) {
          events.push({ type: 'captureTick', progress: tgt.holdProgress, x: tgt.x, y: tgt.y });
        }
        if (tgt.holdProgress >= 1) {
          insideOrb.captured = true;
        }
      } else {
        if (tgt.activeOrbId) {
          events.push({ type: 'targetExit', id: tgt.id, x: tgt.x, y: tgt.y });
        }
        tgt.holdProgress = Math.max(0, tgt.holdProgress - dt * 1.15);
        tgt.activeOrbId = null;
      }

      if (tgt.holdProgress < 1) {
        allCaptured = false;
      }
    }

    if (allCaptured) {
      sim.status = 'victory';
      events.push({ type: 'victory', time: sim.time, cores: sim.coresCollected, totalCores: sim.totalCores });
    }

    for (let i = 0; i < events.length; i++) {
      if (events[i].type === 'bounce') sim.bounceCount += 1;
      else if (events[i].type === 'switch') sim.switchActivations += 1;
    }

    return events;
  }

  /**
   * Predicts an orb's short-term trajectory under the current fan & pressure forces.
   * Returns an array of { x, y } points without mutating the live simulation.
   */
  function predictTrajectory(sim, steps, stepDt) {
    const count = Math.max(4, Math.min(60, steps || 28));
    const dt = stepDt || (FIXED_DT * 2);
    const orb = sim.orbs.find((o) => !o.destroyed);
    if (!orb) return [];

    let x = orb.x;
    let y = orb.y;
    let vx = orb.vx;
    let vy = orb.vy;
    let t = sim.time;
    const points = [];

    for (let i = 0; i < count; i++) {
      t += dt;
      let fx = 0;
      let fy = sim.gravity * orb.mass * orb.gravScale;

      for (let fi = 0; fi < sim.fans.length; fi++) {
        const res = sampleFanForce(sim, sim.fans[fi], x, y, t, true);
        fx += res.fx;
        fy += res.fy;
      }

      for (let zi = 0; zi < sim.zones.length; zi++) {
        const z = sim.zones[zi];
        if (x >= z.x && x <= z.x + z.w && y >= z.y && y <= z.y + z.h) {
          const zf = getZoneForce(z, t);
          fx += zf.fx;
          fy += zf.fy;
        }
      }

      vx += (fx / orb.mass) * dt;
      vy += (fy / orb.mass) * dt;
      const dragFactor = Math.exp(-orb.airDrag * dt);
      vx *= dragFactor;
      vy *= dragFactor;

      const spd = Math.hypot(vx, vy);
      if (spd > MAX_SPEED) {
        const s = MAX_SPEED / spd;
        vx *= s;
        vy *= s;
      }

      x += vx * dt;
      y += vy * dt;

      if (x - orb.r < WALL_T || x + orb.r > WORLD_W - WALL_T || y - orb.r < WALL_T || y + orb.r > WORLD_H - WALL_T) {
        x = clamp(x, WALL_T + orb.r, WORLD_W - WALL_T - orb.r);
        y = clamp(y, WALL_T + orb.r, WORLD_H - WALL_T - orb.r);
        points.push({ x, y });
        break;
      }
      points.push({ x, y });
    }
    return points;
  }

  /**
   * Computes star rating earned on level completion (1 to 3 stars).
   */
  function computeStars(sim) {
    if (sim.status !== 'victory') return 0;
    let stars = 1;
    if (sim.totalCores === 0 || sim.coresCollected >= sim.totalCores) stars += 1;
    if (sim.time <= sim.parTime) stars += 1;
    return stars;
  }

  const Physics = {
    WORLD_W,
    WORLD_H,
    WALL_T,
    FIXED_DT,
    MAX_SPEED,
    DEFAULTS,
    clamp,
    lerp,
    normalizeAngle,
    lerpAngle,
    degToRad,
    radToDeg,
    clampFanAngle,
    segmentIntersectsRect,
    circleIntersectsRect,
    getGateRect,
    getFanEffectivePower,
    getZoneForce,
    createSimulation,
    sampleFanForce,
    resolveOrbPair,
    predictTrajectory,
    stepSimulation,
    computeStars,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Physics;
  }
  if (root) {
    root.WindTunnel = root.WindTunnel || {};
    root.WindTunnel.Physics = Physics;
  }
})(typeof window !== 'undefined' ? window : globalThis);
