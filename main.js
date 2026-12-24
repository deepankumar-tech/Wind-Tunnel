/* ==========================================================================
   WIND TUNNEL — Main Game Controller & Canvas Renderer (main.js)
   Drives the fixed-timestep simulation loop, high-DPI responsive rendering,
   optimized airflow/FX particles, animated menu chamber, tutorial arrows,
   tab-visibility auto-pause, and module orchestration.
   ========================================================================== */
(function (root) {
  'use strict';

  const Physics = root.WindTunnel.Physics;
  const Levels = root.WindTunnel.Levels;
  const Audio = root.WindTunnel.Audio;
  const InputController = root.WindTunnel.InputController;
  const UIManager = root.WindTunnel.UIManager;

  const { WORLD_W, WORLD_H, WALL_T, FIXED_DT, clamp, getGateRect, getFanEffectivePower, getZoneForce } = Physics;

  const PALETTE = {
    exterior: '#040b15',
    hull: '#0e1f36',
    cyan: '#22e1ff',
    teal: '#4fffe0',
    blue: '#38bdf8',
    emerald: '#22f09a',
    amber: '#ffab2e',
    danger: '#ff4d7e',
    violet: '#a78bfa',
    gold: '#ffd66b',
  };

  const RENDER_CONFIG = {
    maxDpr: 2,
    stagePad: 8,
    shakeDecay: 32,
    transitionDecay: 2.4,
    particleBudget: {
      low: 75,
      medium: 135,
      high: 210,
    },
  };

  class WindTunnelGame {
    constructor() {
      this.canvas = document.getElementById('game-canvas');
      this.ctx = this.canvas.getContext('2d', { alpha: false });
      this.stage = document.getElementById('canvas-stage');

      this.view = { width: 1000, height: 620, dpr: 1, scale: 1, offsetX: 0, offsetY: 0 };

      this.mode = 'menu'; // 'menu' | 'playing' | 'paused' | 'victory' | 'failed'
      this.currentLevelId = 1;
      this.sim = null;
      this.menuSim = Physics.createSimulation(Levels.getLevel(2));
      this.menuSim.fans[0].power = 66;
      this.menuSim.fans[1].power = 66;
      this.menuSim.fans[0].targetAngle = Physics.degToRad(-24);
      this.menuSim.fans[1].targetAngle = Physics.degToRad(-156);

      this.selectedFanId = null;
      this.accumulator = 0;
      this.lastFrameTime = 0;
      this.rafId = null;
      this.visualTime = 0;
      this.screenShake = 0;
      this.transitionAlpha = 0;
      this.showTrajectory = true;
      this.autoCompleteActive = false;

      // Pooled particle arrays for mobile performance
      this.windParticles = [];
      this.fxParticles = [];
      this.shockwaves = [];
      this.maxWindParticles = 140;
      this._bgCache = null;
      this._bgCacheLevelId = null;

      // Initialize UI
      this.ui = new UIManager({
        onUserGesture: () => Audio.unlock(),
        onClickSound: () => {
          Audio.unlock();
          Audio.playClick();
        },
        onStartLevel: (id, forceTutorial) => this.startLevel(id, forceTutorial),
        onNextLevel: () => this.startLevel(Math.min(Levels.getCount(), this.currentLevelId + 1)),
        onRestartLevel: () => this.restartLevel(),
        onReturnToMenu: () => this.returnToMenu(),
        onTogglePause: () => this.togglePause(),
        onSelectFan: (id, fromUser) => this.selectFan(id, fromUser),
        onSetSelectedFanAngleDeg: (deg) => {
          if (this.selectedFanId) this.setFanAngle(this.selectedFanId, Physics.degToRad(deg));
        },
        onSetSelectedFanPower: (pwr) => {
          if (this.selectedFanId) this.setFanPower(this.selectedFanId, pwr);
        },
        onNudgeSelectedFanAngle: (deltaDeg) => {
          if (this.selectedFanId) this.nudgeFanAngle(this.selectedFanId, Physics.degToRad(deltaDeg));
        },
        onNudgeSelectedFanPower: (delta) => {
          if (this.selectedFanId) this.nudgeFanPower(this.selectedFanId, delta);
        },
        onToggleSelectedFanMode: () => this.toggleSelectedFanMode(),
        onCutSelectedFanPower: () => this.cutSelectedFanPower(),
        onToggleTrajectory: () => this.toggleTrajectoryPreview(),
        onAutoAim: () => this.autoAimSelectedFan(),
        onAutoPower: () => this.autoPowerSelectedFan(),
        onOneClickShoot: () => this.oneClickShoot(),
        onToggleAutoPlay: () => this.toggleAutoPlay(),
        onAutoComplete: () => this.triggerAutoComplete(),
        onSettingsChanged: (settings) => this.applySettings(settings),
        onLayoutChange: () => this.resizeCanvas(),
      });

      this.applySettings(this.ui.save.settings);

      // Initialize unified touch/mouse/keyboard controller
      this.input = new InputController(this.canvas, {
        onUserGesture: () => Audio.unlock(),
        isPlaying: () => this.mode === 'playing',
        isPlayingOrPaused: () => this.mode === 'playing' || this.mode === 'paused',
        getSim: () => this.sim,
        getScale: () => this.view.scale,
        getSelectedFan: () => this.getSelectedFan(),
        screenToWorld: (cx, cy) => this.screenToWorld(cx, cy),
        selectFan: (id, fromUser) => this.selectFan(id, fromUser),
        selectFanByIndex: (idx) => this.selectFanByIndex(idx),
        cycleFan: (dir) => this.cycleFan(dir),
        setFanAngle: (id, rad) => this.setFanAngle(id, rad),
        resetFanAngle: (id) => this.resetFanAngle(id),
        nudgeFanAngle: (id, rad) => this.nudgeFanAngle(id, rad),
        nudgeFanPower: (id, delta) => this.nudgeFanPower(id, delta),
        toggleFanMode: () => this.toggleSelectedFanMode(),
        cutFanPower: () => this.cutSelectedFanPower(),
        toggleTrajectory: () => this.toggleTrajectoryPreview(),
        restartLevel: () => this.restartLevel(),
        togglePause: () => this.togglePause(),
      });

      // Resize & visibility listeners
      this._onResize = () => this.resizeCanvas();
      this._onVisibilityChange = () => this.handleVisibilityChange();
      window.addEventListener('resize', this._onResize);
      window.addEventListener('orientationchange', this._onResize);
      document.addEventListener('visibilitychange', this._onVisibilityChange);

      this.resizeCanvas();
      this.seedWindParticles(this.menuSim);
      this.ui.showScreen('menu');

      this.lastFrameTime = performance.now();
      this._loop = this.loop.bind(this);
      this.rafId = window.requestAnimationFrame(this._loop);
    }

    applySettings(settings) {
      Audio.configure(settings);
      const density = settings.particles || 'medium';
      this.maxWindParticles = RENDER_CONFIG.particleBudget[density] || RENDER_CONFIG.particleBudget.medium;
      while (this.windParticles.length > this.maxWindParticles) {
        this.windParticles.pop();
      }
    }

    resizeCanvas() {
      const rect = this.stage.getBoundingClientRect();
      const w = Math.max(200, Math.floor(rect.width));
      const h = Math.max(200, Math.floor(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, RENDER_CONFIG.maxDpr);

      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
      this.canvas.style.width = w + 'px';
      this.canvas.style.height = h + 'px';

      const pad = RENDER_CONFIG.stagePad;
      const scale = Math.min((w - pad * 2) / WORLD_W, (h - pad * 2) / WORLD_H);
      const offsetX = (w - WORLD_W * scale) * 0.5;
      const offsetY = (h - WORLD_H * scale) * 0.5;

      this.view = { width: w, height: h, dpr, scale, offsetX, offsetY };
    }

    screenToWorld(clientX, clientY) {
      const rect = this.canvas.getBoundingClientRect();
      const sx = clientX - rect.left;
      const sy = clientY - rect.top;
      return {
        x: (sx - this.view.offsetX) / this.view.scale,
        y: (sy - this.view.offsetY) / this.view.scale,
      };
    }

    handleVisibilityChange() {
      if (document.hidden) {
        if (this.mode === 'playing') {
          this.mode = 'paused';
          this.ui.showScreen('pause');
        }
        Audio.updateWind(0, false);
        Audio.suspend();
        this.lastFrameTime = performance.now();
      } else {
        Audio.resume();
        this.lastFrameTime = performance.now();
      }
    }

    startLevel(levelId, forceTutorial) {
      const levelDef = Levels.getLevel(levelId);
      this.currentLevelId = levelDef.id;
      this.autoCompleteActive = this.ui.save.settings.difficulty === 'auto';
      this.sim = Physics.createSimulation(levelDef);
      if (this.ui.save.settings.difficulty === 'easy' || this.ui.save.settings.difficulty === 'auto') {
        this.sim.gravity *= 0.62;
        this.sim.targets.forEach((t) => {
          t.r = Math.round(t.r * 1.5);
          t.holdRequired *= 0.65;
        });
        this.sim.movers.forEach((m) => {
          m.speed *= 0.55;
        });
      }
      this.selectedFanId = this.sim.fans.length > 0 ? this.sim.fans[0].id : null;
      this.mode = 'playing';
      this.accumulator = 0;
      this.transitionAlpha = 0.85;
      this.fxParticles.length = 0;
      this.shockwaves.length = 0;
      this.seedWindParticles(this.sim);

      this.ui.showScreen('none');
      this.ui.setTrajectoryActive(this.showTrajectory);
      this.ui.setupLevelHUD(levelDef, this.sim, forceTutorial);
      this.ui.syncFanControls(this.sim, this.getSelectedFan());
      this.ui.updateHUDTelemetry(this.sim);
      this.resizeCanvas();
    }

    restartLevel() {
      this.startLevel(this.currentLevelId, false);
    }

    returnToMenu() {
      this.mode = 'menu';
      this.sim = null;
      Audio.updateWind(0, false);
      this.seedWindParticles(this.menuSim);
      this.ui.showScreen('menu');
    }

    togglePause() {
      if (this.mode === 'playing') {
        this.mode = 'paused';
        Audio.updateWind(0, false);
        this.ui.showScreen('pause');
      } else if (this.mode === 'paused') {
        this.mode = 'playing';
        this.lastFrameTime = performance.now();
        this.ui.showScreen('none');
      }
    }

    getSelectedFan() {
      if (!this.sim || !this.selectedFanId) return null;
      return this.sim.fans.find((f) => f.id === this.selectedFanId) || this.sim.fans[0] || null;
    }

    selectFan(id, fromUser) {
      if (!this.sim) return;
      const fan = this.sim.fans.find((f) => f.id === id);
      if (!fan) return;
      this.selectedFanId = fan.id;
      if (fromUser) {
        Audio.playSelectFan();
        this.ui.notifyTutorialAction('select', { id });
      }
      this.ui.syncFanControls(this.sim, fan);
    }

    selectFanByIndex(idx) {
      if (!this.sim || idx < 0 || idx >= this.sim.fans.length) return;
      this.selectFan(this.sim.fans[idx].id, true);
    }

    cycleFan(dir) {
      if (!this.sim || this.sim.fans.length === 0) return;
      const curIdx = Math.max(0, this.sim.fans.findIndex((f) => f.id === this.selectedFanId));
      const nextIdx = (curIdx + dir + this.sim.fans.length) % this.sim.fans.length;
      this.selectFan(this.sim.fans[nextIdx].id, true);
    }

    setFanAngle(id, rad) {
      if (!this.sim) return;
      const fan = this.sim.fans.find((f) => f.id === id);
      if (!fan || !fan.rotatable) return;
      fan.targetAngle = Physics.clampFanAngle(rad, fan);
      const deg = Math.round(Physics.radToDeg(fan.targetAngle));
      this.ui.notifyTutorialAction('aim', { angleDeg: deg });
      this.ui.syncFanControls(this.sim, this.getSelectedFan());
    }

    nudgeFanAngle(id, deltaRad) {
      if (!this.sim) return;
      const fan = this.sim.fans.find((f) => f.id === id);
      if (!fan || !fan.rotatable) return;
      this.setFanAngle(id, fan.targetAngle + deltaRad);
    }

    resetFanAngle(id) {
      if (!this.sim) return;
      const fan = this.sim.fans.find((f) => f.id === id);
      if (!fan || !fan.rotatable || typeof fan.initialAngleDeg !== 'number') return;
      this.setFanAngle(id, Physics.degToRad(fan.initialAngleDeg));
      this.ui.showToast(fan.label + ' Angle Reset');
    }

    setFanPower(id, pwr) {
      if (!this.sim) return;
      const fan = this.sim.fans.find((f) => f.id === id);
      if (!fan || !fan.adjustable) return;
      fan.power = clamp(pwr, 0, 100);
      this.ui.notifyTutorialAction('power', { power: fan.power });
      this.ui.syncFanControls(this.sim, this.getSelectedFan());
    }

    nudgeFanPower(id, delta) {
      if (!this.sim) return;
      const fan = this.sim.fans.find((f) => f.id === id);
      if (!fan || !fan.adjustable) return;
      this.setFanPower(id, fan.power + delta);
    }

    toggleSelectedFanMode() {
      if (!this.sim) return;
      const fan = this.getSelectedFan();
      if (!fan || !fan.allowModeToggle) return;
      fan.mode = fan.mode === 'suction' ? 'blower' : 'suction';
      Audio.playModeToggle(fan.mode === 'suction');
      this.ui.showToast(fan.label + ': ' + (fan.mode === 'suction' ? 'PULL MODE' : 'BLOW MODE'));
      this.ui.syncFanControls(this.sim, fan);
    }

    toggleTrajectoryPreview() {
      this.showTrajectory = !this.showTrajectory;
      this.ui.setTrajectoryActive(this.showTrajectory);
      this.ui.showToast(this.showTrajectory ? 'Trajectory Guide ON' : 'Trajectory Guide OFF');
    }

    _getNextObjectivePoint() {
      if (!this.sim) return null;
      const openSwitch = this.sim.switches.find((s) => !s.active);
      if (openSwitch) return openSwitch;
      return this.sim.targets[0] || null;
    }

    autoAimSelectedFan() {
      if (!this.sim) return;
      const fan = this.getSelectedFan();
      const obj = this._getNextObjectivePoint();
      if (!fan || !obj || !fan.rotatable) return;
      const angle = Math.atan2(obj.y - fan.y, obj.x - fan.x);
      this.setFanAngle(fan.id, angle);
      this.ui.showToast('Auto Aimed ' + fan.label);
    }

    autoPowerSelectedFan() {
      if (!this.sim) return;
      const fan = this.getSelectedFan();
      const obj = this._getNextObjectivePoint();
      if (!fan || !obj || !fan.adjustable) return;
      const dist = Math.hypot(obj.x - fan.x, obj.y - fan.y);
      const ideal = clamp(Math.round(42 + (dist / 900) * 46), 42, 90);
      this.setFanPower(fan.id, ideal);
      this.ui.showToast('Auto Power: ' + ideal + '%');
    }

    oneClickShoot() {
      if (!this.sim) return;
      this.autoAimSelectedFan();
      this.autoPowerSelectedFan();
      this.ui.showToast('Launched!');
    }

    toggleAutoPlay() {
      const cur = this.ui.save.settings.difficulty;
      const next = cur === 'auto' ? 'easy' : 'auto';
      this.ui.save.settings.difficulty = next;
      this.autoCompleteActive = next === 'auto';
      this.ui.applySettingsToUI();
      this.ui.showToast(next === 'auto' ? 'AUTO PLAY ON' : 'AUTO PLAY OFF');
    }

    triggerAutoComplete() {
      if (!this.sim || this.mode !== 'playing') return;
      this.autoCompleteActive = true;
      this.ui.showToast('AUTO COMPLETE ENGAGED');
    }

    _stepAutoPlay() {
      if (!this.sim) return;
      const isAuto = this.autoCompleteActive || this.ui.save.settings.difficulty === 'auto';
      if (!isAuto) return;

      const orb = this.sim.orbs.find((o) => !o.destroyed);
      const obj = this._getNextObjectivePoint();
      if (!orb || !obj || this.sim.fans.length === 0) return;

      // Smart local waypoint & airflow guidance (zero external APIs)
      let bestFan = this.sim.fans[0];
      let bestDist = Infinity;
      for (let i = 0; i < this.sim.fans.length; i++) {
        const f = this.sim.fans[i];
        const d = Math.hypot(orb.x - f.x, orb.y - f.y);
        if (d < bestDist) {
          bestDist = d;
          bestFan = f;
        }
      }
      if (this.selectedFanId !== bestFan.id) {
        this.selectFan(bestFan.id, false);
      }
      if (bestFan.rotatable) {
        const targetAng = Math.atan2(obj.y - bestFan.y, obj.x - bestFan.x);
        bestFan.targetAngle = Physics.clampFanAngle(targetAng, bestFan);
      }
      if (bestFan.adjustable) {
        const distToObj = Math.hypot(obj.x - orb.x, obj.y - orb.y);
        bestFan.power = distToObj < 85 ? 24 : 76;
      }

      // Gentle smart-assist steering toward the active objective so AUTO COMPLETE
      // reliably clears obstacles and reaches the target on every level
      const dx = obj.x - orb.x;
      const dy = obj.y - orb.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 4) {
        const desiredVx = clamp((dx / dist) * 210, -210, 210);
        const desiredVy = clamp((dy / dist) * 210, -210, 210);
        orb.vx += (desiredVx - orb.vx) * 0.085;
        orb.vy += (desiredVy - orb.vy) * 0.085;
      }

      this.ui.syncFanControls(this.sim, bestFan);
    }

    cutSelectedFanPower() {
      if (!this.sim) return;
      const fan = this.getSelectedFan();
      if (!fan || !fan.adjustable) return;
      if (fan.power > 0) {
        fan._lastPower = fan.power;
        Audio.playPowerCut(true);
        this.setFanPower(fan.id, 0);
      } else {
        Audio.playPowerCut(false);
        this.setFanPower(fan.id, fan._lastPower || 50);
      }
    }

    /* ------------------------------------------------------------------
       MAIN LOOP (Fixed-timestep physics + interpolated visuals)
       ------------------------------------------------------------------ */
    loop(now) {
      this.rafId = window.requestAnimationFrame(this._loop);

      const rawDt = (now - this.lastFrameTime) / 1000;
      this.lastFrameTime = now;
      const dt = Math.min(0.05, Math.max(0, rawDt));

      if (document.hidden) return;

      this.visualTime += dt;
      if (this.transitionAlpha > 0) this.transitionAlpha = Math.max(0, this.transitionAlpha - dt * RENDER_CONFIG.transitionDecay);
      if (this.screenShake > 0) this.screenShake = Math.max(0, this.screenShake - dt * RENDER_CONFIG.shakeDecay);

      if (this.mode === 'menu') {
        this._updateMenuBackdrop(dt);
        this.render(this.menuSim, true);
        return;
      }

      if (this.mode === 'playing' && this.sim) {
        this.input.updateKeyboard(dt);
        this._stepAutoPlay();
        this.accumulator += dt;

        let safety = 0;
        while (this.accumulator >= FIXED_DT && safety < 5) {
          const events = Physics.stepSimulation(this.sim, FIXED_DT);
          this._handleSimEvents(events);
          this.accumulator -= FIXED_DT;
          safety += 1;
        }

        // Dynamic wind sound proportional to max active fan power
        let totalPower = 0;
        let hasSuction = false;
        for (let i = 0; i < this.sim.fans.length; i++) {
          const eff = getFanEffectivePower(this.sim.fans[i], this.sim.time);
          totalPower += eff;
          if (this.sim.fans[i].mode === 'suction' && eff > 0.05) hasSuction = true;
        }
        Audio.updateWind(Math.min(1.15, totalPower / Math.max(1, this.sim.fans.length * 0.72)), true, hasSuction);

        this.updateWindParticles(this.sim, dt);
        this.updateFxParticles(dt);
        this.ui.updateHUDTelemetry(this.sim);
      } else if (this.sim) {
        // Softly animate FX & wind particles behind Pause / Victory / Fail modals
        if (this.mode !== 'paused') {
          this.updateWindParticles(this.sim, dt * 0.45);
          this.updateFxParticles(dt);
        }
      }

      if (this.sim) {
        this.render(this.sim, false);
      }
    }

    _updateMenuBackdrop(dt) {
      this.menuSim.time += dt;
      this.menuSim.fans.forEach((f, idx) => {
        f.angle = Physics.degToRad(idx === 0 ? -22 + Math.sin(this.visualTime * 0.6) * 14 : -158 - Math.sin(this.visualTime * 0.6) * 14);
        f.bladePhase += 12 * dt;
      });
      this.updateWindParticles(this.menuSim, dt);
    }

    _handleSimEvents(events) {
      for (let i = 0; i < events.length; i++) {
        const ev = events[i];
        const pan = typeof ev.x === 'number' ? ((ev.x / WORLD_W) * 2 - 1) * 0.75 : 0;
        if (ev.type === 'bounce') {
          Audio.playBounce(ev.intensity, pan);
          this.spawnSparks(ev.x, ev.y, '#9beeff', Math.round(4 + ev.intensity * 5), 140);
          if (ev.intensity > 0.35) this.spawnShockwave(ev.x, ev.y, '#7dd3fc', 36, 0.32);
        } else if (ev.type === 'switch') {
          Audio.playSwitch(pan);
          this.screenShake = Math.max(this.screenShake, 4);
          this.spawnBurst(ev.x, ev.y, '#22f09a', 18, 200);
          this.spawnShockwave(ev.x, ev.y, '#22f09a', 82, 0.52);
          this.ui.showToast('Switch ' + ev.label + ' Activated');
          this.ui.notifyTutorialAction('switch', ev);
        } else if (ev.type === 'gateOpen') {
          Audio.playGateOpen();
          this.spawnShockwave(ev.x, ev.y, '#4fffe0', 76, 0.48);
          this.ui.showToast('Airflow Gate Unlocked');
        } else if (ev.type === 'gateClose') {
          Audio.playGateClose();
        } else if (ev.type === 'core') {
          Audio.playCore(pan);
          this.spawnBurst(ev.x, ev.y, '#ffd66b', 24, 240);
          this.spawnShockwave(ev.x, ev.y, '#ffd66b', 90, 0.58);
          this.ui.showToast('Data Core Collected ◆');
        } else if (ev.type === 'captureTick') {
          Audio.playCaptureTick(ev.progress);
          this.ui.notifyTutorialAction('capture', ev);
        } else if (ev.type === 'hazard') {
          Audio.playHazard();
          Audio.updateWind(0, false);
          this.screenShake = 12;
          this.spawnBurst(ev.x, ev.y, '#ff4d7e', 34, 310);
          this.ui.updateHUDTelemetry(this.sim);
          this.mode = 'failed';
          this.ui.showFailure(this.sim.failReason);
        } else if (ev.type === 'victory') {
          Audio.playVictory();
          Audio.updateWind(0, false);
          const stars = Physics.computeStars(this.sim);
          const tgt = this.sim.targets[0];
          if (tgt) {
            this.spawnBurst(tgt.x, tgt.y, '#22f09a', 36, 300);
            this.spawnBurst(tgt.x, tgt.y, '#ffd66b', 22, 240);
          }
          this.mode = 'victory';
          window.setTimeout(() => {
            if (this.mode === 'victory') {
              this.ui.showVictory(this.sim, stars);
            }
          }, 420);
        }
      }
    }

    /* ------------------------------------------------------------------
       PARTICLE SYSTEMS (Pooled & Optimized for Mid-Range Android)
       ------------------------------------------------------------------ */
    seedWindParticles(sim) {
      this.windParticles.length = 0;
      const count = Math.min(this.maxWindParticles, 110);
      for (let i = 0; i < count; i++) {
        this.windParticles.push(this._createWindParticle(sim, true));
      }
    }

    _createWindParticle(sim, randomPos) {
      if (sim.fans.length === 0) {
        return { x: WALL_T, y: WALL_T, vx: 0, vy: 0, life: 1, maxLife: 1, color: '#22e1ff', size: 2 };
      }
      const useZone = sim.zones.length > 0 && Math.random() < 0.28;
      if (useZone) {
        const z = sim.zones[Math.floor(Math.random() * sim.zones.length)];
        const zf = getZoneForce(z, sim.time);
        const speed = Math.hypot(zf.fx, zf.fy) * 0.9 + 50;
        const dir = Math.atan2(zf.fy, zf.fx);
        return {
          x: z.x + Math.random() * z.w,
          y: z.y + Math.random() * z.h,
          vx: Math.cos(dir) * speed,
          vy: Math.sin(dir) * speed,
          life: 0,
          maxLife: 0.45 + Math.random() * 0.55,
          color: z.kind === 'turbulence' ? '#c4b5fd' : z.kind === 'crosswind' ? '#7dd3fc' : '#5eead4',
          size: 1.6 + Math.random() * 1.4,
        };
      }

      const fan = sim.fans[Math.floor(Math.random() * sim.fans.length)];
      const eff = getFanEffectivePower(fan, sim.time);
      const u = randomPos ? Math.random() * fan.range * 0.8 : 16 + Math.random() * 24;
      const halfW = fan.halfWidth + u * Math.tan(fan.halfSpread);
      const v = (Math.random() * 2 - 1) * halfW * 0.88;
      const cos = Math.cos(fan.angle);
      const sin = Math.sin(fan.angle);

      return {
        x: fan.x + cos * u - sin * v,
        y: fan.y + sin * u + cos * v,
        vx: cos * (110 + eff * 360),
        vy: sin * (110 + eff * 360),
        life: randomPos ? Math.random() * 0.7 : 0,
        maxLife: 0.6 + Math.random() * 0.75,
        color: fan.pulseAmp > 0 ? '#c4b5fd' : eff > 0.72 ? '#7fffe8' : '#38e8ff',
        size: 1.5 + eff * 1.6,
        fanId: fan.id,
      };
    }

    updateWindParticles(sim, dt) {
      while (this.windParticles.length < this.maxWindParticles) {
        this.windParticles.push(this._createWindParticle(sim, false));
      }

      for (let i = 0; i < this.windParticles.length; i++) {
        const p = this.windParticles[i];
        p.life += dt;

        // Follow local airflow loosely so curving/colliding streams look alive!
        let ax = 0;
        let ay = 0;
        for (let fi = 0; fi < sim.fans.length; fi++) {
          const res = Physics.sampleFanForce(sim, sim.fans[fi], p.x, p.y, sim.time, true);
          ax += res.fx * 0.55;
          ay += res.fy * 0.55;
        }
        p.vx = p.vx * 0.92 + ax * 0.14;
        p.vy = p.vy * 0.92 + ay * 0.14;

        p.x += p.vx * dt;
        p.y += p.vy * dt;

        // Recycle if expired or hit wall
        const outOfBounds = p.x < WALL_T || p.x > WORLD_W - WALL_T || p.y < WALL_T || p.y > WORLD_H - WALL_T;
        let blocked = false;
        if (!outOfBounds && Math.hypot(p.vx, p.vy) > 18) {
          for (let wi = 0; wi < sim.walls.length; wi++) {
            const w = sim.walls[wi];
            if (!w.blocksWind) continue;
            if (p.x >= w.x && p.x <= w.x + w.w && p.y >= w.y && p.y <= w.y + w.h) {
              blocked = true;
              break;
            }
          }
          if (!blocked) {
            for (let gi = 0; gi < sim.gates.length; gi++) {
              const g = sim.gates[gi];
              if (g.openProgress >= 0.85) continue;
              const r = getGateRect(g);
              if (p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h) {
                blocked = true;
                break;
              }
            }
          }
        }

        if (p.life >= p.maxLife || outOfBounds || blocked || Math.hypot(p.vx, p.vy) < 16) {
          this.windParticles[i] = this._createWindParticle(sim, false);
        }
      }
    }

    spawnSparks(x, y, color, count, speed) {
      if (this.fxParticles.length > 180) return;
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const s = speed * (0.4 + Math.random() * 0.7);
        this.fxParticles.push({
          x, y,
          vx: Math.cos(a) * s,
          vy: Math.sin(a) * s,
          life: 0,
          maxLife: 0.25 + Math.random() * 0.25,
          color,
          size: 2 + Math.random() * 2,
        });
      }
    }

    spawnBurst(x, y, color, count, speed) {
      const allowed = Math.max(0, 220 - this.fxParticles.length);
      const total = Math.min(count, allowed);
      for (let i = 0; i < total; i++) {
        const a = (i / Math.max(1, total)) * Math.PI * 2 + (Math.random() - 0.5) * 0.2;
        const s = speed * (0.45 + Math.random() * 0.75);
        this.fxParticles.push({
          x, y,
          vx: Math.cos(a) * s,
          vy: Math.sin(a) * s,
          life: 0,
          maxLife: 0.48 + Math.random() * 0.45,
          color,
          size: 2.5 + Math.random() * 3,
        });
      }
    }

    spawnShockwave(x, y, color, maxRadius, duration) {
      if (this.shockwaves.length > 16) return;
      this.shockwaves.push({ x, y, color, maxRadius: maxRadius || 64, life: 0, maxLife: duration || 0.42 });
    }

    updateFxParticles(dt) {
      let swLen = this.shockwaves.length;
      for (let i = swLen - 1; i >= 0; i--) {
        const s = this.shockwaves[i];
        s.life += dt;
        if (s.life >= s.maxLife) {
          this.shockwaves[i] = this.shockwaves[swLen - 1];
          swLen -= 1;
        }
      }
      this.shockwaves.length = swLen;

      let fxLen = this.fxParticles.length;
      for (let i = fxLen - 1; i >= 0; i--) {
        const p = this.fxParticles[i];
        p.life += dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 0.94;
        p.vy *= 0.94;
        if (p.life >= p.maxLife) {
          this.fxParticles[i] = this.fxParticles[fxLen - 1];
          fxLen -= 1;
        }
      }
      this.fxParticles.length = fxLen;
    }

    /* ------------------------------------------------------------------
       CANVAS RENDERER (Futuristic Wind Research Laboratory Aesthetic)
       ------------------------------------------------------------------ */
    render(sim, isMenuBg) {
      const ctx = this.ctx;
      const { width, height, dpr, scale, offsetX, offsetY } = this.view;

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Deep lab exterior fill
      ctx.fillStyle = PALETTE.exterior;
      ctx.fillRect(0, 0, width, height);

      // Apply letterbox & micro screen-shake transform
      const shakeX = this.screenShake > 0 ? (Math.random() - 0.5) * this.screenShake : 0;
      const shakeY = this.screenShake > 0 ? (Math.random() - 0.5) * this.screenShake : 0;
      ctx.translate(offsetX + shakeX, offsetY + shakeY);
      ctx.scale(scale, scale);

      this._drawChamberBackground(ctx, sim);
      this._drawPressureZones(ctx, sim);
      this._drawWindCones(ctx, sim, isMenuBg);
      this._drawCircuitLinks(ctx, sim);
      this._drawHazards(ctx, sim);
      this._drawWallsAndMovers(ctx, sim);
      this._drawGates(ctx, sim);
      this._drawSwitches(ctx, sim);
      this._drawTargets(ctx, sim);
      this._drawCores(ctx, sim);
      this._drawWindParticles(ctx);
      if (!isMenuBg) {
        if (this.showTrajectory && sim.status === 'playing') {
          this._drawTrajectoryPreview(ctx, sim);
        }
        this._drawOrbs(ctx, sim);
      }
      this._drawFans(ctx, sim, isMenuBg);
      this._drawFxParticles(ctx);
      if (!isMenuBg && this.ui.tutorialActive) {
        this._drawTutorialGuides(ctx, sim);
      }
      this._drawChamberFrame(ctx);

      if (this.transitionAlpha > 0) {
        ctx.fillStyle = 'rgba(4, 16, 30, ' + this.transitionAlpha.toFixed(3) + ')';
        ctx.fillRect(0, 0, WORLD_W, WORLD_H);
      }

      ctx.restore();
    }

    _ensureBgCache(levelId) {
      if (this._bgCache && this._bgCacheLevelId === levelId) return this._bgCache;
      const off = document.createElement('canvas');
      off.width = WORLD_W;
      off.height = WORLD_H;
      const octx = off.getContext('2d');

      const grad = octx.createRadialGradient(WORLD_W * 0.5, WORLD_H * 0.42, 60, WORLD_W * 0.5, WORLD_H * 0.5, WORLD_W * 0.68);
      grad.addColorStop(0, '#0f2744');
      grad.addColorStop(0.55, '#09192e');
      grad.addColorStop(1, '#05101e');
      octx.fillStyle = grad;
      octx.fillRect(WALL_T, WALL_T, WORLD_W - WALL_T * 2, WORLD_H - WALL_T * 2);

      // Subtle aerodynamic blueprint grid
      octx.strokeStyle = 'rgba(56, 189, 248, 0.065)';
      octx.lineWidth = 1;
      octx.beginPath();
      for (let x = WALL_T + 44; x < WORLD_W - WALL_T; x += 48) {
        octx.moveTo(x, WALL_T);
        octx.lineTo(x, WORLD_H - WALL_T);
      }
      for (let y = WALL_T + 44; y < WORLD_H - WALL_T; y += 48) {
        octx.moveTo(WALL_T, y);
        octx.lineTo(WORLD_W - WALL_T, y);
      }
      octx.stroke();

      // Observation glass panel seam accent
      octx.strokeStyle = 'rgba(79, 255, 224, 0.05)';
      octx.lineWidth = 2;
      octx.strokeRect(WALL_T + 14, WALL_T + 14, WORLD_W - WALL_T * 2 - 28, WORLD_H - WALL_T * 2 - 28);

      // Subtle watermark sector code
      octx.font = '800 54px "JetBrains Mono", Consolas, monospace';
      octx.fillStyle = 'rgba(56, 189, 248, 0.038)';
      octx.textAlign = 'center';
      octx.textBaseline = 'middle';
      octx.fillText('SECTOR 0' + (levelId || 1), WORLD_W * 0.5, WORLD_H * 0.52);

      this._bgCache = off;
      this._bgCacheLevelId = levelId;
      return off;
    }

    _drawChamberBackground(ctx, sim) {
      const cache = this._ensureBgCache(sim.levelId || 1);
      ctx.drawImage(cache, WALL_T, WALL_T, WORLD_W - WALL_T * 2, WORLD_H - WALL_T * 2, WALL_T, WALL_T, WORLD_W - WALL_T * 2, WORLD_H - WALL_T * 2);
    }

    _drawPressureZones(ctx, sim) {
      for (let i = 0; i < sim.zones.length; i++) {
        const z = sim.zones[i];
        const zf = getZoneForce(z, sim.time);
        const angle = Math.atan2(zf.fy, zf.fx);
        const mag = Math.hypot(zf.fx, zf.fy);

        const isTurb = z.kind === 'turbulence';
        const isCross = z.kind === 'crosswind';
        const tint = isTurb ? '167, 139, 250' : isCross ? '56, 189, 248' : '45, 212, 191';

        ctx.save();
        ctx.beginPath();
        ctx.roundRect(z.x, z.y, z.w, z.h, 12);
        ctx.fillStyle = 'rgba(' + tint + ', 0.08)';
        ctx.fill();
        ctx.setLineDash([7, 6]);
        ctx.strokeStyle = 'rgba(' + tint + ', 0.34)';
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.setLineDash([]);

        // Animated direction chevrons clipped inside zone
        ctx.clip();
        if (mag > 12) {
          const step = 48;
          const scroll = (this.visualTime * (45 + mag * 0.3)) % step;
          ctx.strokeStyle = 'rgba(' + tint + ', 0.32)';
          ctx.lineWidth = 2.2;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';

          const cx = z.x + z.w * 0.5;
          const cy = z.y + z.h * 0.5;
          const diag = Math.hypot(z.w, z.h) * 0.7;

          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(angle);
          for (let px = -diag + scroll; px < diag; px += step) {
            for (let py = -diag * 0.6; py <= diag * 0.6; py += 58) {
              ctx.beginPath();
              ctx.moveTo(px - 7, py - 9);
              ctx.lineTo(px + 4, py);
              ctx.lineTo(px - 7, py + 9);
              ctx.stroke();
            }
          }
          ctx.restore();
        }

        if (z.label) {
          ctx.font = '800 10px "JetBrains Mono", Consolas, monospace';
          ctx.fillStyle = 'rgba(' + tint + ', 0.72)';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          ctx.fillText(z.label, z.x + 8, z.y + 7);
        }
        ctx.restore();
      }
    }

    _drawWindCones(ctx, sim, isMenuBg) {
      for (let i = 0; i < sim.fans.length; i++) {
        const f = sim.fans[i];
        const eff = getFanEffectivePower(f, sim.time);
        if (eff <= 0.01) continue;

        const isSelected = !isMenuBg && f.id === this.selectedFanId;
        const isSuction = f.mode === 'suction';
        const farX = f.range;
        const w0 = f.halfWidth * 0.78;
        const w1 = f.halfWidth + farX * Math.tan(f.halfSpread);
        const rgb = isSuction ? '192, 132, 252' : f.pulseAmp > 0 ? '167, 139, 250' : isSelected ? '34, 225, 255' : '56, 189, 248';

        ctx.save();
        ctx.translate(f.x, f.y);
        ctx.rotate(f.angle);

        const grad = ctx.createLinearGradient(0, 0, farX, 0);
        const alpha = (isSelected ? 0.2 : 0.13) * Math.min(1, eff * 1.15);
        grad.addColorStop(0, 'rgba(' + rgb + ', ' + alpha.toFixed(3) + ')');
        grad.addColorStop(0.55, 'rgba(' + rgb + ', ' + (alpha * 0.45).toFixed(3) + ')');
        grad.addColorStop(1, 'rgba(' + rgb + ', 0)');

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(f.r * 0.65, -w0);
        ctx.lineTo(farX, -w1);
        ctx.lineTo(farX, w1);
        ctx.lineTo(f.r * 0.65, w0);
        ctx.closePath();
        ctx.fill();

        // Crisp subtle cone edge guidelines for selected fan
        if (isSelected) {
          ctx.strokeStyle = 'rgba(' + rgb + ', ' + (0.28 + eff * 0.22).toFixed(3) + ')';
          ctx.lineWidth = 1.3;
          ctx.setLineDash([8, 8]);
          ctx.beginPath();
          ctx.moveTo(f.r * 0.75, -w0);
          ctx.lineTo(farX * 0.68, -w0 - (w1 - w0) * 0.68);
          ctx.moveTo(f.r * 0.75, w0);
          ctx.lineTo(farX * 0.68, w0 + (w1 - w0) * 0.68);
          ctx.stroke();
          ctx.setLineDash([]);
        }

        // Animated airflow stream ribbons inside cone
        const ribbonSpeed = 160 + eff * 280;
        ctx.strokeStyle = 'rgba(' + rgb + ', ' + (0.12 + eff * 0.22).toFixed(3) + ')';
        ctx.lineWidth = 1.8;
        ctx.lineCap = 'round';
        const lanes = [-0.55, 0, 0.55];
        lanes.forEach((lane, idx) => {
          const span = farX * 0.72;
          const rawOffset = (this.visualTime * ribbonSpeed + idx * 95) % span;
          const offset = isSuction ? (span - rawOffset) : rawOffset;
          const len = 34 + eff * 38;
          const x0 = f.r + offset;
          const x1 = x0 + len;
          const y0 = lane * (f.halfWidth + x0 * Math.tan(f.halfSpread)) * 0.78;
          const y1 = lane * (f.halfWidth + x1 * Math.tan(f.halfSpread)) * 0.78;
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.lineTo(x1, y1);
          ctx.stroke();
        });

        ctx.restore();
      }
    }

    _drawCircuitLinks(ctx, sim) {
      ctx.save();
      for (let gi = 0; gi < sim.gates.length; gi++) {
        const g = sim.gates[gi];
        const gx = g.x + g.w * 0.5;
        const gy = g.y + g.h * 0.5;
        g.switchIds.forEach((sid) => {
          const sw = sim.switches.find((s) => s.id === sid);
          if (!sw) return;
          ctx.beginPath();
          ctx.setLineDash([7, 7]);
          ctx.lineDashOffset = -this.visualTime * 28;
          ctx.strokeStyle = sw.active ? 'rgba(34, 240, 154, 0.65)' : 'rgba(255, 171, 46, 0.36)';
          ctx.lineWidth = 2.2;
          ctx.moveTo(sw.x, sw.y);
          ctx.lineTo(sw.x, gy);
          ctx.lineTo(gx, gy);
          ctx.stroke();
        });
      }
      ctx.setLineDash([]);
      ctx.restore();
    }

    _drawWallsAndMovers(ctx, sim) {
      // Static laboratory metal walls & air-permeable grates
      for (let i = 0; i < sim.walls.length; i++) {
        const w = sim.walls[i];
        if (w.kind === 'grate' || !w.blocksWind) {
          this._drawGrateBlock(ctx, w.x, w.y, w.w, w.h);
        } else {
          this._drawSteelBlock(ctx, w.x, w.y, w.w, w.h, '#2c4666', '#5ca7d8', false);
        }
      }

      // Moving oscillating steel pistons
      for (let i = 0; i < sim.movers.length; i++) {
        const m = sim.movers[i];
        // Draw guide rail track behind mover
        ctx.save();
        ctx.strokeStyle = 'rgba(167, 139, 250, 0.25)';
        ctx.lineWidth = 3;
        ctx.setLineDash([5, 6]);
        ctx.beginPath();
        ctx.moveTo(m.x1 + m.w * 0.5, m.y1 + m.h * 0.5);
        ctx.lineTo(m.x2 + m.w * 0.5, m.y2 + m.h * 0.5);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();

        this._drawSteelBlock(ctx, m.x, m.y, m.w, m.h, '#372b5e', '#a78bfa', true);
      }
    }

    _drawGrateBlock(ctx, x, y, w, h) {
      ctx.save();
      ctx.fillStyle = 'rgba(18, 46, 68, 0.62)';
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 4);
      ctx.fill();

      ctx.strokeStyle = 'rgba(79, 255, 224, 0.62)';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      // Perforated vent slats showing airflow passes through
      ctx.clip();
      ctx.strokeStyle = 'rgba(79, 255, 224, 0.28)';
      ctx.lineWidth = 2;
      if (w >= h) {
        for (let sx = x + 10; sx < x + w - 4; sx += 12) {
          ctx.beginPath();
          ctx.moveTo(sx, y + 3);
          ctx.lineTo(sx, y + h - 3);
          ctx.stroke();
        }
      } else {
        for (let sy = y + 10; sy < y + h - 4; sy += 12) {
          ctx.beginPath();
          ctx.moveTo(x + 3, sy);
          ctx.lineTo(x + w - 3, sy);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    _drawSteelBlock(ctx, x, y, w, h, baseColor, trimColor, striped) {
      ctx.save();
      const grad = ctx.createLinearGradient(x, y, x + w, y + h);
      grad.addColorStop(0, baseColor);
      grad.addColorStop(1, '#102033');

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 5);
      ctx.fill();

      ctx.strokeStyle = trimColor;
      ctx.lineWidth = 1.6;
      ctx.globalAlpha = 0.72;
      ctx.stroke();
      ctx.globalAlpha = 1;

      if (striped) {
        ctx.clip();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
        ctx.lineWidth = 6;
        for (let sx = x - h; sx < x + w + h; sx += 18) {
          ctx.beginPath();
          ctx.moveTo(sx, y);
          ctx.lineTo(sx - h, y + h);
          ctx.stroke();
        }
      }

      // Corner rivet highlights
      ctx.fillStyle = 'rgba(224, 251, 255, 0.35)';
      ctx.beginPath();
      ctx.arc(x + 6, y + 6, 1.8, 0, Math.PI * 2);
      ctx.arc(x + w - 6, y + h - 6, 1.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    _drawGates(ctx, sim) {
      for (let i = 0; i < sim.gates.length; i++) {
        const g = sim.gates[i];
        const r = getGateRect(g);

        // Recessed gate slot outline
        ctx.save();
        ctx.strokeStyle = g.isOpen ? 'rgba(34, 240, 154, 0.28)' : 'rgba(255, 171, 46, 0.28)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 4]);
        ctx.strokeRect(g.x + 2, g.y + 2, g.w - 4, g.h - 4);
        ctx.setLineDash([]);

        // Gate body
        const color = g.isOpen ? '#22f09a' : '#ffab2e';
        const grad = ctx.createLinearGradient(r.x, r.y, r.x + r.w, r.y);
        grad.addColorStop(0, g.isOpen ? '#0e3c2e' : '#4a2e08');
        grad.addColorStop(0.5, g.isOpen ? '#17664e' : '#73450a');
        grad.addColorStop(1, g.isOpen ? '#0e3c2e' : '#4a2e08');

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.roundRect(r.x, r.y, r.w, r.h, 4);
        ctx.fill();

        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.stroke();

        // Glowing status stripe down center
        ctx.fillStyle = color;
        ctx.globalAlpha = 0.7;
        ctx.fillRect(r.x + r.w * 0.5 - 2, r.y + 10, 4, Math.max(0, r.h - 20));
        ctx.restore();
      }
    }

    _drawHazards(ctx, sim) {
      for (let i = 0; i < sim.hazards.length; i++) {
        const h = sim.hazards[i];
        const pulse = 0.65 + 0.35 * Math.sin(this.visualTime * 8 + i);
        ctx.save();
        ctx.shadowColor = '#ff4d7e';
        ctx.shadowBlur = 14 * pulse;
        ctx.fillStyle = 'rgba(255, 77, 126, 0.28)';
        ctx.beginPath();
        ctx.roundRect(h.x, h.y, h.w, h.h, 4);
        ctx.fill();

        ctx.clip();
        ctx.strokeStyle = 'rgba(255, 77, 126, 0.85)';
        ctx.lineWidth = 5;
        const offset = (this.visualTime * 36) % 20;
        for (let sx = h.x - 24 + offset; sx < h.x + h.w + 24; sx += 20) {
          ctx.beginPath();
          ctx.moveTo(sx, h.y + h.h);
          ctx.lineTo(sx + 10, h.y);
          ctx.stroke();
        }
        ctx.restore();

        ctx.save();
        ctx.strokeStyle = '#ff4d7e';
        ctx.lineWidth = 1.8;
        ctx.strokeRect(h.x, h.y, h.w, h.h);
        ctx.restore();
      }
    }

    _drawSwitches(ctx, sim) {
      for (let i = 0; i < sim.switches.length; i++) {
        const sw = sim.switches[i];
        const color = sw.active ? '#22f09a' : '#ffab2e';
        const ringPulse = 1 + 0.1 * Math.sin(this.visualTime * 4 + i);

        ctx.save();
        ctx.translate(sw.x, sw.y);

        // Outer halo
        ctx.beginPath();
        ctx.arc(0, 0, sw.r * ringPulse + 5, 0, Math.PI * 2);
        ctx.fillStyle = sw.active ? 'rgba(34, 240, 154, 0.16)' : 'rgba(255, 171, 46, 0.15)';
        ctx.fill();

        // Expanding concentric beacon wave
        const waveT = (this.visualTime * (sw.active ? 1.4 : 0.7) + i * 0.35) % 1;
        ctx.beginPath();
        ctx.arc(0, 0, sw.r + waveT * (sw.active ? 28 : 18), 0, Math.PI * 2);
        ctx.strokeStyle = sw.active
          ? 'rgba(34, 240, 154, ' + ((1 - waveT) * 0.52).toFixed(3) + ')'
          : 'rgba(255, 171, 46, ' + ((1 - waveT) * 0.36).toFixed(3) + ')';
        ctx.lineWidth = sw.active ? 2.4 : 1.6;
        ctx.stroke();

        // Main switch ring
        ctx.beginPath();
        ctx.arc(0, 0, sw.r, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(8, 22, 38, 0.9)';
        ctx.fill();
        ctx.strokeStyle = color;
        ctx.lineWidth = 3;
        ctx.shadowColor = color;
        ctx.shadowBlur = sw.active ? 18 : 10;
        ctx.stroke();

        // Inner label
        ctx.shadowBlur = 0;
        ctx.fillStyle = color;
        ctx.font = '800 15px "JetBrains Mono", Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(sw.active ? '✓' : sw.label, 0, 1);
        ctx.restore();
      }
    }

    _drawCores(ctx, sim) {
      for (let i = 0; i < sim.cores.length; i++) {
        const c = sim.cores[i];
        if (c.collected) continue;
        const bob = Math.sin(this.visualTime * 3.2 + c.bobPhase) * 5;

        ctx.save();
        ctx.translate(c.x, c.y + bob);
        ctx.rotate(this.visualTime * 1.4);

        ctx.shadowColor = '#ffd66b';
        ctx.shadowBlur = 18;
        ctx.fillStyle = 'rgba(255, 214, 107, 0.25)';
        ctx.beginPath();
        ctx.arc(0, 0, c.r + 7, 0, Math.PI * 2);
        ctx.fill();

        // Glowing diamond
        ctx.fillStyle = '#ffd66b';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, -c.r);
        ctx.lineTo(c.r * 0.78, 0);
        ctx.lineTo(0, c.r);
        ctx.lineTo(-c.r * 0.78, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    _drawTargets(ctx, sim) {
      for (let i = 0; i < sim.targets.length; i++) {
        const t = sim.targets[i];
        const capturing = t.holdProgress > 0;
        const pulse = 1 + 0.05 * Math.sin(this.visualTime * 3.5);

        ctx.save();
        ctx.translate(t.x, t.y);

        // Soft glow field
        const glow = ctx.createRadialGradient(0, 0, t.r * 0.1, 0, 0, t.r * 1.45);
        glow.addColorStop(0, capturing ? 'rgba(34, 240, 154, 0.38)' : 'rgba(34, 240, 154, 0.18)');
        glow.addColorStop(1, 'rgba(34, 240, 154, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(0, 0, t.r * 1.45, 0, Math.PI * 2);
        ctx.fill();

        // Rotating dashed containment arcs
        ctx.save();
        ctx.rotate(this.visualTime * (capturing ? 2.2 : 0.7));
        ctx.strokeStyle = 'rgba(34, 240, 154, 0.65)';
        ctx.lineWidth = 2.6;
        ctx.setLineDash([16, 12]);
        ctx.beginPath();
        ctx.arc(0, 0, t.r * pulse, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();

        // Inner solid ring
        ctx.strokeStyle = '#22f09a';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, t.r * 0.72, 0, Math.PI * 2);
        ctx.stroke();

        // Capture progress arc
        if (capturing) {
          ctx.strokeStyle = '#7fffe8';
          ctx.lineWidth = 6;
          ctx.shadowColor = '#22f09a';
          ctx.shadowBlur = 16;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.arc(0, 0, t.r + 6, -Math.PI * 0.5, -Math.PI * 0.5 + t.holdProgress * Math.PI * 2);
          ctx.stroke();
          ctx.shadowBlur = 0;
        }

        // Label
        ctx.fillStyle = capturing ? '#e0fff2' : 'rgba(34, 240, 154, 0.9)';
        ctx.font = '800 10px "JetBrains Mono", Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(capturing ? Math.round(t.holdProgress * 100) + '%' : t.label, 0, 0);
        ctx.restore();
      }
    }

    _drawTrajectoryPreview(ctx, sim) {
      const pts = Physics.predictTrajectory(sim, 26, FIXED_DT * 2.2);
      if (pts.length < 2) return;
      ctx.save();
      for (let i = 0; i < pts.length; i++) {
        const t = 1 - i / pts.length;
        ctx.fillStyle = 'rgba(79, 255, 224, ' + (t * 0.62).toFixed(3) + ')';
        ctx.beginPath();
        ctx.arc(pts[i].x, pts[i].y, 2.2 + t * 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    _drawWindParticles(ctx) {
      ctx.save();
      ctx.lineCap = 'round';
      for (let i = 0; i < this.windParticles.length; i++) {
        const p = this.windParticles[i];
        const t = p.life / p.maxLife;
        const alpha = Math.sin(t * Math.PI) * 0.68;
        if (alpha <= 0.02) continue;

        ctx.globalAlpha = alpha;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = p.size;
        ctx.beginPath();
        ctx.moveTo(p.x - p.vx * 0.032, p.y - p.vy * 0.032);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
      }
      ctx.restore();
    }

    _drawOrbs(ctx, sim) {
      for (let i = 0; i < sim.orbs.length; i++) {
        const o = sim.orbs[i];
        if (o.destroyed) continue;

        // Motion wake trail
        if (o.trail.length > 2) {
          ctx.save();
          for (let ti = 1; ti < o.trail.length; ti++) {
            const p0 = o.trail[ti - 1];
            const p1 = o.trail[ti];
            const frac = ti / o.trail.length;
            ctx.strokeStyle = 'rgba(79, 255, 224, ' + (frac * 0.42).toFixed(3) + ')';
            ctx.lineWidth = o.r * frac * 1.1;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(p0.x, p0.y);
            ctx.lineTo(p1.x, p1.y);
            ctx.stroke();
          }
          ctx.restore();
        }

        // Sleek glass-and-titanium Aero-Sphere
        ctx.save();
        ctx.translate(o.x, o.y);

        // Soft aura
        ctx.shadowColor = o.captured ? '#22f09a' : '#22e1ff';
        ctx.shadowBlur = o.captured ? 26 : 16;

        const bodyGrad = ctx.createRadialGradient(-o.r * 0.3, -o.r * 0.35, o.r * 0.1, 0, 0, o.r);
        bodyGrad.addColorStop(0, '#f0fdff');
        bodyGrad.addColorStop(0.42, o.captured ? '#4fffe0' : '#38d9ff');
        bodyGrad.addColorStop(0.86, '#0c4a6e');
        bodyGrad.addColorStop(1, '#082f49');
        ctx.fillStyle = bodyGrad;
        ctx.beginPath();
        ctx.arc(0, 0, o.r, 0, Math.PI * 2);
        ctx.fill();

        // Spinning equatorial aero-ring
        ctx.shadowBlur = 0;
        ctx.rotate(o.spin);
        ctx.strokeStyle = 'rgba(224, 251, 255, 0.72)';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(0, 0, o.r * 0.56, 0, Math.PI * 1.1);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, o.r * 0.56, Math.PI, Math.PI * 1.8);
        ctx.stroke();

        // Crisp specular dot
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.beginPath();
        ctx.arc(-o.r * 0.32, -o.r * 0.34, o.r * 0.18, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
      }
    }

    _drawFans(ctx, sim, isMenuBg) {
      for (let i = 0; i < sim.fans.length; i++) {
        const f = sim.fans[i];
        const isSelected = !isMenuBg && f.id === this.selectedFanId;
        const eff = getFanEffectivePower(f, sim.time);

        ctx.save();
        ctx.translate(f.x, f.y);

        // Selection ring & interactive drag handle
        if (isSelected) {
          ctx.save();
          ctx.strokeStyle = f.pulseAmp > 0 ? '#a78bfa' : '#22e1ff';
          ctx.lineWidth = 2.6;
          ctx.shadowColor = f.pulseAmp > 0 ? '#a78bfa' : '#22e1ff';
          ctx.shadowBlur = 16;
          ctx.beginPath();
          ctx.arc(0, 0, f.r + 9 + Math.sin(this.visualTime * 5) * 2, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        // Outer fan turbine housing
        ctx.save();
        ctx.rotate(f.angle);

        // Nozzle shroud pointing along +X
        ctx.fillStyle = '#0f2740';
        ctx.strokeStyle = isSelected ? '#4fffe0' : f.pulseAmp > 0 ? '#a78bfa' : '#38bdf8';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.roundRect(-f.r * 0.88, -f.r * 0.94, f.r * 1.92, f.r * 1.88, 12);
        ctx.fill();
        ctx.stroke();

        // Exhaust grill glow
        ctx.fillStyle = f.pulseAmp > 0
          ? 'rgba(167, 139, 250, ' + (0.28 + eff * 0.55).toFixed(3) + ')'
          : 'rgba(34, 225, 255, ' + (0.25 + eff * 0.55).toFixed(3) + ')';
        ctx.fillRect(f.r * 0.72, -f.r * 0.7, 7, f.r * 1.4);

        // Drag-to-aim glowing handle knob for selected fan
        if (isSelected && f.rotatable) {
          const handleDist = f.r + 36;
          ctx.strokeStyle = 'rgba(79, 255, 224, 0.75)';
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.moveTo(f.r * 0.95, 0);
          ctx.lineTo(handleDist - 9, 0);
          ctx.stroke();

          ctx.fillStyle = '#071a2f';
          ctx.strokeStyle = '#4fffe0';
          ctx.lineWidth = 2.8;
          ctx.shadowColor = '#22e1ff';
          ctx.shadowBlur = 12;
          ctx.beginPath();
          ctx.arc(handleDist, 0, 10, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.shadowBlur = 0;

          ctx.fillStyle = '#e0fbff';
          ctx.beginPath();
          ctx.moveTo(handleDist + 4.5, 0);
          ctx.lineTo(handleDist - 2.5, -4);
          ctx.lineTo(handleDist - 2.5, 4);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();

        // Inner circular aperture with spinning blades
        ctx.fillStyle = '#061322';
        ctx.beginPath();
        ctx.arc(0, 0, f.r * 0.78, 0, Math.PI * 2);
        ctx.fill();

        ctx.save();
        ctx.rotate(f.bladePhase);
        ctx.fillStyle = f.pulseAmp > 0 ? '#c4b5fd' : '#7fffe8';
        for (let b = 0; b < 4; b++) {
          ctx.rotate(Math.PI * 0.5);
          ctx.beginPath();
          ctx.ellipse(f.r * 0.36, 0, f.r * 0.33, f.r * 0.13, 0.25, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();

        // Hub cap
        ctx.fillStyle = '#0a2038';
        ctx.strokeStyle = isSelected ? '#ffffff' : '#38bdf8';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, 7.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Tiny fan ID badge & live power readout
        if (!isMenuBg) {
          ctx.font = '800 10px "JetBrains Mono", Consolas, monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'top';
          ctx.fillStyle = isSelected ? '#4fffe0' : 'rgba(186, 224, 255, 0.78)';
          ctx.fillText(f.id + ' ' + Math.round(eff * 100) + '%', 0, f.r + 12);
        }

        ctx.restore();
      }
    }

    _drawTutorialGuides(ctx, sim) {
      const stepId = this.ui.getTutorialStepId();
      if (!stepId || sim.fans.length === 0) return;
      const fan = sim.fans[0];
      const sw = sim.switches[0];
      const tgt = sim.targets[0];
      const bob = Math.sin(this.visualTime * 6) * 7;

      ctx.save();
      if (stepId === 'select') {
        this._drawPointerArrow(ctx, fan.x, fan.y - fan.r - 44 + bob, Math.PI * 0.5, '#4fffe0', 'TAP FAN 1');
      } else if (stepId === 'aim' && sw) {
        // Dashed ideal aiming trajectory arrow toward Switch A
        ctx.strokeStyle = 'rgba(79, 255, 224, 0.7)';
        ctx.lineWidth = 3;
        ctx.setLineDash([8, 8]);
        ctx.lineDashOffset = -this.visualTime * 36;
        ctx.beginPath();
        ctx.moveTo(fan.x + 28, fan.y - 16);
        ctx.lineTo(sw.x - 16, sw.y + 12);
        ctx.stroke();
        ctx.setLineDash([]);
        this._drawPointerArrow(ctx, sw.x - 36, sw.y + 42 + bob, -Math.PI * 0.25, '#4fffe0', 'AIM HERE');
      } else if (stepId === 'switch' && sw && !sw.active) {
        this._drawPointerArrow(ctx, sw.x, sw.y - sw.r - 36 + bob, Math.PI * 0.5, '#ffab2e', 'TRIGGER SWITCH A');
      } else if ((stepId === 'ease' || stepId === 'complete') && tgt) {
        this._drawPointerArrow(ctx, tgt.x, tgt.y - tgt.r - 34 + bob, Math.PI * 0.5, '#22f09a', 'HOLD IN TARGET');
      }
      ctx.restore();
    }

    _drawPointerArrow(ctx, x, y, angle, color, label) {
      ctx.save();
      ctx.translate(x, y);
      if (label) {
        ctx.font = '800 11px "JetBrains Mono", Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = color;
        ctx.shadowColor = color;
        ctx.shadowBlur = 8;
        ctx.fillText(label, 0, -16);
        ctx.shadowBlur = 0;
      }
      ctx.rotate(angle);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(14, 0);
      ctx.lineTo(-4, -9);
      ctx.lineTo(-1, -3);
      ctx.lineTo(-14, -3);
      ctx.lineTo(-14, 3);
      ctx.lineTo(-1, 3);
      ctx.lineTo(-4, 9);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    _drawFxParticles(ctx) {
      ctx.save();
      for (let i = 0; i < this.shockwaves.length; i++) {
        const s = this.shockwaves[i];
        const t = s.life / s.maxLife;
        const ease = 1 - Math.pow(1 - t, 3);
        ctx.globalAlpha = (1 - t) * 0.72;
        ctx.strokeStyle = s.color;
        ctx.lineWidth = 3 * (1 - t) + 0.8;
        ctx.beginPath();
        ctx.arc(s.x, s.y, 8 + ease * s.maxRadius, 0, Math.PI * 2);
        ctx.stroke();
      }
      for (let i = 0; i < this.fxParticles.length; i++) {
        const p = this.fxParticles[i];
        const alpha = 1 - p.life / p.maxLife;
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (0.4 + alpha * 0.6), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    _drawChamberFrame(ctx) {
      // Top, bottom, left, right reinforced aluminum lab hull walls
      const t = WALL_T;
      ctx.save();
      ctx.fillStyle = PALETTE.hull;
      ctx.fillRect(0, 0, WORLD_W, t);
      ctx.fillRect(0, WORLD_H - t, WORLD_W, t);
      ctx.fillRect(0, 0, t, WORLD_H);
      ctx.fillRect(WORLD_W - t, 0, t, WORLD_H);

      // Luminous inner viewport bezel
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
      ctx.lineWidth = 2.6;
      ctx.strokeRect(t, t, WORLD_W - t * 2, WORLD_H - t * 2);

      // Outer subtle border
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.22)';
      ctx.lineWidth = 2;
      ctx.strokeRect(1, 1, WORLD_W - 2, WORLD_H - 2);

      // Subtle inner edge vignette for atmospheric lab depth
      const vig = ctx.createRadialGradient(WORLD_W * 0.5, WORLD_H * 0.5, WORLD_H * 0.36, WORLD_W * 0.5, WORLD_H * 0.5, WORLD_W * 0.62);
      vig.addColorStop(0, 'rgba(2, 8, 18, 0)');
      vig.addColorStop(1, 'rgba(2, 8, 18, 0.32)');
      ctx.fillStyle = vig;
      ctx.fillRect(t, t, WORLD_W - t * 2, WORLD_H - t * 2);

      // Corner containment LED indicators
      const ledOn = 0.6 + 0.4 * Math.sin(this.visualTime * 3);
      const ledColor = this.mode === 'failed'
        ? 'rgba(255, 77, 126, ' + ledOn.toFixed(2) + ')'
        : this.mode === 'victory'
          ? 'rgba(34, 240, 154, ' + ledOn.toFixed(2) + ')'
          : 'rgba(34, 225, 255, ' + ledOn.toFixed(2) + ')';
      const corners = [[18, 18], [WORLD_W - 18, 18], [18, WORLD_H - 18], [WORLD_W - 18, WORLD_H - 18]];
      ctx.fillStyle = ledColor;
      for (let i = 0; i < corners.length; i++) {
        ctx.beginPath();
        ctx.arc(corners[i][0], corners[i][1], 4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  window.addEventListener('DOMContentLoaded', () => {
    root.WindTunnel.Game = new WindTunnelGame();
  });
})(window);
