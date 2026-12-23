/* ==========================================================================
   WIND TUNNEL — Procedural Web Audio Engine (audio.js)
   Synthesizes ambient laboratory music/pad, dynamic wind noise, fan hum,
   switches, pneumatic gates, collisions, target capture, victory, and UI SFX.
   Zero external audio assets required; mobile-safe unlock on first gesture.
   ========================================================================== */
(function (root) {
  'use strict';

  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.masterGain = null;
      this.musicGain = null;
      this.sfxGain = null;
      this.windGain = null;
      this.windFilter = null;
      this.fanOsc = null;
      this.fanOscGain = null;
      this.musicTimer = null;
      this.initialized = false;

      this.settings = {
        muted: false,
        musicVolume: 0.45,
        sfxVolume: 0.78,
      };
      this.musicStep = 0;
      this._lastTickTime = 0;
    }

    configure(settings) {
      if (!settings) return;
      if (typeof settings.muted === 'boolean') this.settings.muted = settings.muted;
      if (typeof settings.musicVolume === 'number') this.settings.musicVolume = settings.musicVolume;
      if (typeof settings.sfxVolume === 'number') this.settings.sfxVolume = settings.sfxVolume;
      this.applyVolumes();
    }

    unlock() {
      if (this.initialized) {
        if (this.ctx && this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
        return;
      }

      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;

      try {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.musicGain = this.ctx.createGain();
        this.sfxGain = this.ctx.createGain();

        this.musicGain.connect(this.masterGain);
        this.sfxGain.connect(this.masterGain);
        this.masterGain.connect(this.ctx.destination);

        this._setupWindBed();
        this._setupAmbientMusic();
        this.initialized = true;
        this.applyVolumes();
      } catch (err) {
        this.initialized = false;
      }
    }

    applyVolumes() {
      if (!this.ctx || !this.masterGain) return;
      const now = this.ctx.currentTime;
      const master = this.settings.muted ? 0 : 1;
      this.masterGain.gain.setTargetAtTime(master, now, 0.04);
      this.musicGain.gain.setTargetAtTime(this.settings.musicVolume * 0.28, now, 0.06);
      this.sfxGain.gain.setTargetAtTime(this.settings.sfxVolume * 0.65, now, 0.04);
    }

    _setupWindBed() {
      const ctx = this.ctx;
      const sampleRate = ctx.sampleRate;
      const bufSize = sampleRate * 2;
      const noiseBuf = ctx.createBuffer(1, bufSize, sampleRate);
      const data = noiseBuf.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < bufSize; i++) {
        const white = Math.random() * 2 - 1;
        // Soft pink-ish noise
        data[i] = (lastOut + 0.06 * white) / 1.06;
        lastOut = data[i];
        data[i] *= 2.4;
      }

      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      src.loop = true;

      this.windFilter = ctx.createBiquadFilter();
      this.windFilter.type = 'bandpass';
      this.windFilter.frequency.value = 320;
      this.windFilter.Q.value = 0.85;

      this.windGain = ctx.createGain();
      this.windGain.gain.value = 0;

      src.connect(this.windFilter);
      this.windFilter.connect(this.windGain);
      this.windGain.connect(this.sfxGain);
      src.start();

      // Subtle turbine hum oscillator
      this.fanOsc = ctx.createOscillator();
      this.fanOsc.type = 'triangle';
      this.fanOsc.frequency.value = 68;
      this.fanOscGain = ctx.createGain();
      this.fanOscGain.gain.value = 0;
      this.fanOsc.connect(this.fanOscGain);
      this.fanOscGain.connect(this.sfxGain);
      this.fanOsc.start();
    }

    _setupAmbientMusic() {
      // Gentle futuristic ambient laboratory chord progression (D minor 9 / F maj 7 / C add 9 / Bb maj 7)
      const chords = [
        [146.83, 220.0, 261.63, 329.63],
        [174.61, 220.0, 261.63, 349.23],
        [130.81, 196.0, 246.94, 293.66],
        [116.54, 174.61, 220.0, 293.66],
      ];

      const playPadPulse = () => {
        if (!this.ctx || this.ctx.state !== 'running' || this.settings.muted || this.settings.musicVolume <= 0.01) {
          return;
        }
        const now = this.ctx.currentTime;
        const chord = chords[this.musicStep % chords.length];
        this.musicStep += 1;

        chord.forEach((freq, i) => {
          const osc = this.ctx.createOscillator();
          const filter = this.ctx.createBiquadFilter();
          const gain = this.ctx.createGain();

          osc.type = i === 0 ? 'sine' : 'triangle';
          osc.frequency.setValueAtTime(freq, now);

          filter.type = 'lowpass';
          filter.frequency.setValueAtTime(520 + i * 160, now);

          const peak = i === 0 ? 0.14 : 0.06;
          gain.gain.setValueAtTime(0.0001, now);
          gain.gain.linearRampToValueAtTime(peak, now + 0.9);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + 3.8);

          osc.connect(filter);
          filter.connect(gain);
          gain.connect(this.musicGain);
          osc.start(now);
          osc.stop(now + 4.0);
        });
      };

      playPadPulse();
      this.musicTimer = window.setInterval(playPadPulse, 3600);
    }

    updateWind(normalizedPower, isActive, hasSuction) {
      if (!this.ctx || !this.windGain) return;
      const now = this.ctx.currentTime;
      const p = isActive ? Math.max(0, Math.min(1.2, normalizedPower)) : 0;
      const targetGain = p * 0.22;
      const targetFreq = (hasSuction ? 180 : 220) + p * (hasSuction ? 520 : 740);
      this.windGain.gain.setTargetAtTime(targetGain, now, 0.08);
      this.windFilter.frequency.setTargetAtTime(targetFreq, now, 0.08);

      if (this.fanOsc && this.fanOscGain) {
        const basePitch = hasSuction ? 48 : 58;
        this.fanOsc.frequency.setTargetAtTime(basePitch + p * 66, now, 0.09);
        this.fanOscGain.gain.setTargetAtTime(p * 0.035, now, 0.09);
      }
    }

    _playTone(freq, duration, type, volume, slideTo, pan) {
      if (!this.ctx || this.settings.muted || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freq, now);
      if (slideTo) {
        osc.frequency.exponentialRampToValueAtTime(slideTo, now + duration);
      }
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(volume, now + 0.014);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      osc.connect(gain);
      if (typeof pan === 'number' && typeof this.ctx.createStereoPanner === 'function') {
        const panner = this.ctx.createStereoPanner();
        panner.pan.setValueAtTime(Math.max(-0.85, Math.min(0.85, pan)), now);
        gain.connect(panner);
        panner.connect(this.sfxGain);
      } else {
        gain.connect(this.sfxGain);
      }
      osc.start(now);
      osc.stop(now + duration + 0.02);
    }

    playClick() {
      this._playTone(540, 0.075, 'triangle', 0.14, 720);
    }

    playSelectFan() {
      this._playTone(420, 0.09, 'sine', 0.14, 620);
    }

    playSliderTick(norm) {
      const nowMs = performance.now();
      if (nowMs - this._lastTickTime < 75) return;
      this._lastTickTime = nowMs;
      const n = Math.max(0, Math.min(1, norm || 0));
      this._playTone(300 + n * 280, 0.032, 'sine', 0.045);
    }

    playSnapDetent() {
      this._playTone(760, 0.045, 'triangle', 0.075, 880);
    }

    playModeToggle(isSuction) {
      if (isSuction) {
        this._playTone(540, 0.12, 'triangle', 0.14, 280);
      } else {
        this._playTone(280, 0.12, 'triangle', 0.14, 540);
      }
    }

    playPowerCut(isCut) {
      this._playTone(isCut ? 320 : 240, 0.1, 'sine', 0.12, isCut ? 140 : 420);
    }

    playBounce(intensity, pan) {
      const vol = 0.06 + Math.min(1, intensity || 0.5) * 0.18;
      this._playTone(150 + intensity * 75, 0.09, 'triangle', vol, 68, pan);
    }

    playSwitch(pan) {
      this._playTone(523.25, 0.16, 'sine', 0.22, 659.25, pan);
      window.setTimeout(() => this._playTone(783.99, 0.24, 'triangle', 0.18, null, pan), 80);
    }

    playGateOpen() {
      if (!this.ctx || this.settings.muted || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      // Short filtered pneumatic hiss
      const len = Math.floor(this.ctx.sampleRate * 0.42);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        d[i] = (Math.random() * 2 - 1) * (1 - i / len);
      }
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.setValueAtTime(1400, now);
      filter.frequency.exponentialRampToValueAtTime(320, now + 0.38);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.sfxGain);
      src.start(now);
    }

    playGateClose() {
      this._playTone(190, 0.19, 'triangle', 0.16, 78);
    }

    playCore(pan) {
      const notes = [587.33, 739.99, 880.0, 1174.66];
      notes.forEach((n, i) => {
        window.setTimeout(() => this._playTone(n, 0.22, 'sine', 0.18, null, pan), i * 55);
      });
    }

    playCaptureTick(progress) {
      this._playTone(360 + progress * 440, 0.11, 'sine', 0.13);
    }

    playHazard() {
      this._playTone(220, 0.28, 'sawtooth', 0.24, 62);
      window.setTimeout(() => this._playTone(135, 0.26, 'square', 0.14, 48), 45);
    }

    playVictory() {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((n, i) => {
        window.setTimeout(() => this._playTone(n, 0.38, 'triangle', 0.22), i * 95);
      });
    }

    suspend() {
      if (this.ctx && this.ctx.state === 'running') {
        this.ctx.suspend().catch(() => {});
      }
    }

    resume() {
      if (this.ctx && this.ctx.state === 'suspended' && !this.settings.muted) {
        this.ctx.resume().catch(() => {});
      }
    }

    dispose() {
      if (this.musicTimer) {
        window.clearInterval(this.musicTimer);
        this.musicTimer = null;
      }
      if (this.ctx) {
        this.ctx.close().catch(() => {});
        this.ctx = null;
      }
      this.initialized = false;
    }
  }

  root.WindTunnel = root.WindTunnel || {};
  root.WindTunnel.Audio = new SoundEngine();
})(window);
