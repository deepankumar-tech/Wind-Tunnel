/* ==========================================================================
   WIND TUNNEL — Input & Touch Controls Module (controls.js)
   Unified Pointer Events (Android touch, iOS touch, mouse) + Keyboard
   shortcuts for desktop. Minimum 44px equivalent hit targets on fans.
   ========================================================================== */
(function (root) {
  'use strict';

  class InputController {
    constructor(canvas, callbacks) {
      this.canvas = canvas;
      this.cb = callbacks;
      this.activePointerId = null;
      this.draggingFanId = null;
      this.dragMode = null; // 'aim' | 'none'
      this.keys = new Set();
      this.shiftHeld = false;
      this._lastTapFanId = null;
      this._lastTapTime = 0;

      this._onPointerDown = this.handlePointerDown.bind(this);
      this._onPointerMove = this.handlePointerMove.bind(this);
      this._onPointerUp = this.handlePointerUp.bind(this);
      this._onKeyDown = this.handleKeyDown.bind(this);
      this._onKeyUp = this.handleKeyUp.bind(this);
      this._onWheel = this.handleWheel.bind(this);
      this._onContextMenu = (e) => e.preventDefault();

      canvas.addEventListener('pointerdown', this._onPointerDown, { passive: false });
      window.addEventListener('pointermove', this._onPointerMove, { passive: false });
      window.addEventListener('pointerup', this._onPointerUp, { passive: false });
      window.addEventListener('pointercancel', this._onPointerUp, { passive: false });
      canvas.addEventListener('wheel', this._onWheel, { passive: false });
      canvas.addEventListener('contextmenu', this._onContextMenu);

      window.addEventListener('keydown', this._onKeyDown);
      window.addEventListener('keyup', this._onKeyUp);
    }

    _getFanHitRadius(fan, scale) {
      // Guarantee minimum ~48 CSS px touch target diameter even on tiny Android screens
      const minWorldRadius = 26 / Math.max(0.25, scale || 1);
      return Math.max(fan.r + 18, minWorldRadius);
    }

    _getHandlePosition(fan) {
      const dist = fan.r + 36;
      return {
        x: fan.x + Math.cos(fan.angle) * dist,
        y: fan.y + Math.sin(fan.angle) * dist,
      };
    }

    handlePointerDown(e) {
      if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
      this.cb.onUserGesture();
      if (!this.cb.isPlaying()) return;

      e.preventDefault();
      if (this.activePointerId !== null) return;

      const pt = this.cb.screenToWorld(e.clientX, e.clientY);
      const sim = this.cb.getSim();
      const viewScale = this.cb.getScale();
      if (!sim) return;

      // 1. Check currently selected fan's aim handle first for crisp aiming
      const selectedFan = this.cb.getSelectedFan();
      if (selectedFan && selectedFan.rotatable) {
        const handle = this._getHandlePosition(selectedFan);
        const handleHitR = Math.max(30, 26 / Math.max(0.25, viewScale));
        if (Math.hypot(pt.x - handle.x, pt.y - handle.y) <= handleHitR) {
          this.activePointerId = e.pointerId;
          this.draggingFanId = selectedFan.id;
          this.dragMode = 'aim';
          try { this.canvas.setPointerCapture(e.pointerId); } catch (_) {}
          this._aimFanToPoint(selectedFan, pt);
          return;
        }
      }

      // 2. Check tapping any fan body to select & begin dragging angle
      let closestFan = null;
      let closestDist = Infinity;
      for (let i = 0; i < sim.fans.length; i++) {
        const f = sim.fans[i];
        const hitR = this._getFanHitRadius(f, viewScale);
        const d = Math.hypot(pt.x - f.x, pt.y - f.y);
        if (d <= hitR && d < closestDist) {
          closestDist = d;
          closestFan = f;
        }
      }

      if (closestFan) {
        const now = performance.now();
        if (this._lastTapFanId === closestFan.id && (now - this._lastTapTime) < 320 && this.cb.resetFanAngle) {
          this.cb.resetFanAngle(closestFan.id);
          this._lastTapFanId = null;
          this._lastTapTime = 0;
          return;
        }
        this._lastTapFanId = closestFan.id;
        this._lastTapTime = now;
        this.cb.selectFan(closestFan.id, true);
        if (closestFan.rotatable) {
          this.activePointerId = e.pointerId;
          this.draggingFanId = closestFan.id;
          this.dragMode = 'aim';
          try { this.canvas.setPointerCapture(e.pointerId); } catch (_) {}
        }
        return;
      }

      // 3. If user drags anywhere near the selected fan's wind cone, aim directly toward pointer
      if (selectedFan && selectedFan.rotatable) {
        const d = Math.hypot(pt.x - selectedFan.x, pt.y - selectedFan.y);
        if (d > selectedFan.r && d < 240) {
          this.activePointerId = e.pointerId;
          this.draggingFanId = selectedFan.id;
          this.dragMode = 'aim';
          try { this.canvas.setPointerCapture(e.pointerId); } catch (_) {}
          this._aimFanToPoint(selectedFan, pt);
        }
      }
    }

    handlePointerMove(e) {
      if (this.activePointerId !== e.pointerId || this.dragMode !== 'aim') return;
      if (!this.cb.isPlaying()) return;
      e.preventDefault();

      const sim = this.cb.getSim();
      if (!sim) return;
      const fan = sim.fans.find((f) => f.id === this.draggingFanId);
      if (!fan || !fan.rotatable) return;

      const pt = this.cb.screenToWorld(e.clientX, e.clientY);
      this._aimFanToPoint(fan, pt);
    }

    handlePointerUp(e) {
      if (this.activePointerId !== e.pointerId) return;
      try { this.canvas.releasePointerCapture(e.pointerId); } catch (_) {}
      this.activePointerId = null;
      this.draggingFanId = null;
      this.dragMode = null;
    }

    _aimFanToPoint(fan, pt) {
      const dx = pt.x - fan.x;
      const dy = pt.y - fan.y;
      if (Math.hypot(dx, dy) < 12) return;
      let rawAngle = Math.atan2(dy, dx);

      // Gentle magnetic snap near horizontal/vertical cardinals unless Shift is held
      if (!this.shiftHeld) {
        const snapRad = (3 * Math.PI) / 180;
        const cardinals = [0, Math.PI * 0.5, -Math.PI * 0.5, Math.PI, -Math.PI];
        for (let i = 0; i < cardinals.length; i++) {
          if (Math.abs(rawAngle - cardinals[i]) < snapRad) {
            rawAngle = cardinals[i];
            break;
          }
        }
      }
      this.cb.setFanAngle(fan.id, rawAngle);
    }

    handleWheel(e) {
      if (!this.cb.isPlaying()) return;
      const fan = this.cb.getSelectedFan();
      if (!fan || !fan.adjustable) return;
      e.preventDefault();
      this.cb.onUserGesture();
      const step = this.shiftHeld ? 2 : 5;
      const delta = e.deltaY < 0 ? step : -step;
      this.cb.nudgeFanPower(fan.id, delta);
    }

    handleKeyDown(e) {
      this.cb.onUserGesture();
      const key = e.key.toLowerCase();

      if (key === 'shift') {
        this.shiftHeld = true;
        return;
      }

      if (key === 'r') {
        if (this.cb.isPlayingOrPaused()) {
          e.preventDefault();
          this.cb.restartLevel();
        }
        return;
      }

      if (key === 'p' || key === 'escape') {
        if (this.cb.isPlayingOrPaused()) {
          e.preventDefault();
          this.cb.togglePause();
        }
        return;
      }

      if (!this.cb.isPlaying()) return;

      if (key === 'tab') {
        e.preventDefault();
        this.cb.cycleFan(e.shiftKey ? -1 : 1);
        return;
      }

      if (key === '1' || key === '2' || key === '3') {
        const idx = parseInt(key, 10) - 1;
        this.cb.selectFanByIndex(idx);
        return;
      }

      if (key === 'm' && this.cb.toggleFanMode) {
        e.preventDefault();
        this.cb.toggleFanMode();
        return;
      }

      if ((key === ' ' || key === '0') && this.cb.cutFanPower) {
        e.preventDefault();
        if (!e.repeat) this.cb.cutFanPower();
        return;
      }

      if (key === 't' && this.cb.toggleTrajectory) {
        e.preventDefault();
        if (!e.repeat) this.cb.toggleTrajectory();
        return;
      }

      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd'].includes(key)) {
        e.preventDefault();
        this.keys.add(key);
      }
    }

    handleKeyUp(e) {
      const key = e.key.toLowerCase();
      if (key === 'shift') this.shiftHeld = false;
      this.keys.delete(key);
    }

    /**
     * Applies smooth held-key adjustments each animation frame.
     * Hold Shift for fine precision trimming.
     */
    updateKeyboard(dt) {
      if (!this.cb.isPlaying() || this.keys.size === 0) return;
      const fan = this.cb.getSelectedFan();
      if (!fan) return;

      const precision = this.shiftHeld ? 0.35 : 1.0;
      const rotSpeed = 1.65 * precision; // rad/s
      const pwrSpeed = 68 * precision; // %/s

      if (fan.rotatable) {
        if (this.keys.has('arrowleft') || this.keys.has('a')) {
          this.cb.nudgeFanAngle(fan.id, -rotSpeed * dt);
        }
        if (this.keys.has('arrowright') || this.keys.has('d')) {
          this.cb.nudgeFanAngle(fan.id, rotSpeed * dt);
        }
      }

      if (fan.adjustable) {
        if (this.keys.has('arrowup') || this.keys.has('w')) {
          this.cb.nudgeFanPower(fan.id, pwrSpeed * dt);
        }
        if (this.keys.has('arrowdown') || this.keys.has('s')) {
          this.cb.nudgeFanPower(fan.id, -pwrSpeed * dt);
        }
      }
    }

    dispose() {
      this.canvas.removeEventListener('pointerdown', this._onPointerDown);
      window.removeEventListener('pointermove', this._onPointerMove);
      window.removeEventListener('pointerup', this._onPointerUp);
      window.removeEventListener('pointercancel', this._onPointerUp);
      this.canvas.removeEventListener('wheel', this._onWheel);
      this.canvas.removeEventListener('contextmenu', this._onContextMenu);
      window.removeEventListener('keydown', this._onKeyDown);
      window.removeEventListener('keyup', this._onKeyUp);
      this.keys.clear();
    }
  }

  root.WindTunnel = root.WindTunnel || {};
  root.WindTunnel.InputController = InputController;
})(window);
