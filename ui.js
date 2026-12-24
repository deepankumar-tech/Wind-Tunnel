/* ==========================================================================
   WIND TUNNEL — UI, Persistence & Tutorial Manager (ui.js)
   Manages localStorage save state, screen transitions, HUD bindings,
   Level Select cards, Settings, Victory/Failure overlays, and the
   real-action interactive Level 1 tutorial.
   ========================================================================== */
(function (root) {
  'use strict';

  const STORAGE_KEY = 'wind_tunnel_save_v1';
  const SAVE_VERSION = 1;
  const VALID_PARTICLE_MODES = ['low', 'medium', 'high'];

  const DEFAULT_SAVE = {
    version: SAVE_VERSION,
    unlockedLevel: 1,
    totalScore: 0,
    stars: {},      // { "1": 3, "2": 2, ... }
    bestTimes: {},  // { "1": 18.4, ... }
    tutorialCompleted: false,
    settings: {
      muted: false,
      musicVolume: 0.45,
      sfxVolume: 0.78,
      particles: 'medium',
      difficulty: 'easy',
    },
  };

  function createDefaultSave(keepSettings) {
    const fresh = JSON.parse(JSON.stringify(DEFAULT_SAVE));
    if (keepSettings && typeof keepSettings === 'object') {
      fresh.settings = Object.assign({}, fresh.settings, keepSettings);
    }
    return fresh;
  }

  function normalizeSave(parsed) {
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return createDefaultSave();
    }
    const maxLevels = (root.WindTunnel && root.WindTunnel.Levels)
      ? root.WindTunnel.Levels.getCount()
      : 6;
    const rawSettings = parsed.settings && typeof parsed.settings === 'object' ? parsed.settings : {};
    const particles = VALID_PARTICLE_MODES.includes(rawSettings.particles) ? rawSettings.particles : 'medium';

    return {
      version: SAVE_VERSION,
      unlockedLevel: Math.max(1, Math.min(maxLevels, Math.floor(Number(parsed.unlockedLevel) || 1))),
      totalScore: Math.max(0, Math.floor(Number(parsed.totalScore) || 0)),
      stars: parsed.stars && typeof parsed.stars === 'object' && !Array.isArray(parsed.stars) ? parsed.stars : {},
      bestTimes: parsed.bestTimes && typeof parsed.bestTimes === 'object' && !Array.isArray(parsed.bestTimes) ? parsed.bestTimes : {},
      tutorialCompleted: Boolean(parsed.tutorialCompleted),
      settings: {
        muted: Boolean(rawSettings.muted),
        musicVolume: typeof rawSettings.musicVolume === 'number' ? rawSettings.musicVolume : DEFAULT_SAVE.settings.musicVolume,
        sfxVolume: typeof rawSettings.sfxVolume === 'number' ? rawSettings.sfxVolume : DEFAULT_SAVE.settings.sfxVolume,
        particles,
        difficulty: ['easy', 'normal', 'auto'].includes(rawSettings.difficulty) ? rawSettings.difficulty : 'easy',
      },
    };
  }

  function loadSave() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return createDefaultSave();
      return normalizeSave(JSON.parse(raw));
    } catch (_) {
      return createDefaultSave();
    }
  }

  function persistSave(save) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(save));
    } catch (_) {
      // Storage unavailable (private browsing) — gracefully ignore
    }
  }

  const TUTORIAL_STEPS = [
    {
      id: 'select',
      title: '1. Select Fan 1',
      text: 'Tap the glowing Fan 1 on the canvas (or its bottom button) to activate controls.',
    },
    {
      id: 'aim',
      title: '2. Aim Airflow Upward',
      text: 'Drag the glowing handle on Fan 1 upward (or use ↺ / Angle slider) toward the amber Switch A.',
    },
    {
      id: 'boost',
      title: '3. Increase Wind Power',
      text: 'Slide Wind Power above 65% (or tap + / W key) to launch the Aero-Sphere!',
    },
    {
      id: 'switch',
      title: '4. Trigger Switch A',
      text: 'Guide the sphere through glowing Switch A to slide open the locked Gate A.',
    },
    {
      id: 'ease',
      title: '5. Fine-Tune Strength',
      text: 'Lower Wind Power slightly (tap − or drag down) or steady your aim to catch the Target.',
    },
    {
      id: 'complete',
      title: '6. Capture Objective',
      text: 'Hold the Aero-Sphere inside the emerald Target Zone to complete Level 1!',
    },
  ];

  class UIManager {
    constructor(handlers) {
      this.handlers = handlers;
      this.save = loadSave();
      this.toastTimer = null;
      this.activeFanId = null;
      this.prevReturnScreen = 'menu';

      // Interactive tutorial state
      this.tutorialActive = false;
      this.tutorialStepIdx = 0;
      this.tutorialProgress = {
        selectedFan: false,
        aimedUp: false,
        boostedPower: false,
        triggeredSwitch: false,
        easedPower: false,
        peakPower: 0,
      };

      this._cacheElements();
      this._bindEvents();
      this.applySettingsToUI();
      this.updateMenuSummary();
    }

    _cacheElements() {
      const $ = (id) => document.getElementById(id);
      this.el = {
        app: $('app'),
        hudTop: $('hud-top'),
        hudBottom: $('hud-bottom'),
        hudLevelCode: $('hud-level-code'),
        hudLevelName: $('hud-level-name'),
        hudObjective: $('hud-objective'),
        hudTimer: $('hud-timer'),
        hudScore: $('hud-score'),
        hudAttempts: $('hud-attempts'),
        hudPar: $('hud-par'),
        hudCores: $('hud-cores'),
        hudSwitchStat: $('hud-switch-stat'),
        hudSwitches: $('hud-switches'),
        iconSoundOn: $('icon-sound-on'),
        iconSoundOff: $('icon-sound-off'),
        btnTrajectory: $('btn-hud-trajectory'),

        fanSelector: $('fan-selector'),
        angleVal: $('ctrl-angle-val'),
        angleSlider: $('slider-angle'),
        angleDec: $('btn-angle-dec'),
        angleInc: $('btn-angle-inc'),
        powerVal: $('ctrl-power-val'),
        powerSlider: $('slider-power'),
        powerBarFill: $('power-bar-fill'),
        powerDec: $('btn-power-dec'),
        powerInc: $('btn-power-inc'),
        pulseTag: $('ctrl-pulse-tag'),
        btnFanMode: $('btn-fan-mode'),
        btnFanCut: $('btn-fan-cut'),
        btnAutoAim: $('btn-auto-aim'),
        btnAutoPower: $('btn-auto-power'),
        btnOneShoot: $('btn-one-shoot'),
        btnAutoPlay: $('btn-auto-play'),

        tutorialBanner: $('tutorial-banner'),
        tutorialBadge: $('tutorial-step-badge'),
        tutorialTitle: $('tutorial-title'),
        tutorialText: $('tutorial-text'),
        btnTutorialSkip: $('btn-tutorial-skip'),

        eventToast: $('event-toast'),
        hintPopover: $('hint-popover'),
        hintBody: $('hint-body'),
        btnCloseHint: $('btn-close-hint'),

        screens: {
          menu: $('screen-menu'),
          levels: $('screen-levels'),
          howto: $('screen-howto'),
          settings: $('screen-settings'),
          credits: $('screen-credits'),
          pause: $('screen-pause'),
          victory: $('screen-victory'),
          fail: $('screen-fail'),
        },

        menuCleared: $('menu-cleared-count'),
        menuStars: $('menu-stars-count'),
        btnPlayLabel: $('btn-play-label'),
        levelsGrid: $('levels-grid'),
        levelsProgressFill: $('levels-progress-fill'),
        levelsProgressText: $('levels-progress-text'),

        settingMute: $('setting-mute'),
        settingMusic: $('setting-music'),
        settingMusicVal: $('setting-music-val'),
        settingSfx: $('setting-sfx'),
        settingSfxVal: $('setting-sfx-val'),
        settingParticles: $('setting-particles'),

        victoryKicker: $('victory-kicker'),
        victoryTitle: $('victory-title'),
        victoryStars: $('victory-stars'),
        critClear: $('crit-clear'),
        critCore: $('crit-core'),
        critPar: $('crit-par'),
        victoryTime: $('victory-time'),
        victoryNewBest: $('victory-new-best'),
        victoryPar: $('victory-par'),
        victoryCore: $('victory-core'),
        victoryCampaignNote: $('victory-campaign-note'),
        btnNextLevel: $('btn-next-level'),
        failReason: $('fail-reason'),
      };
    }

    _bindEvents() {
      const click = (id, fn) => {
        const node = document.getElementById(id);
        if (!node) return;
        node.addEventListener('click', () => {
          this.handlers.onClickSound();
          fn();
        });
      };

      // Main Menu
      click('btn-play', () => {
        const startId = Math.min(6, this.save.unlockedLevel || 1);
        this.handlers.onStartLevel(startId);
      });
      click('btn-level-select', () => {
        this.renderLevelsGrid();
        this.showScreen('levels');
      });
      click('btn-how-to-play', () => this.showScreen('howto'));
      click('btn-settings', () => {
        this.prevReturnScreen = 'menu';
        this.showScreen('settings');
      });
      click('btn-credits', () => this.showScreen('credits'));

      // Back / Close buttons
      click('btn-levels-back', () => this.showScreen('menu'));
      click('btn-howto-back', () => this.showScreen('menu'));
      click('btn-howto-done', () => this.showScreen('menu'));
      click('btn-replay-tutorial', () => {
        this.save.tutorialCompleted = false;
        persistSave(this.save);
        this.handlers.onStartLevel(1, true);
      });
      click('btn-settings-back', () => this.showScreen(this.prevReturnScreen));
      click('btn-settings-done', () => this.showScreen(this.prevReturnScreen));
      click('btn-credits-back', () => this.showScreen('menu'));
      click('btn-credits-done', () => this.showScreen('menu'));

      // HUD Buttons
      click('btn-hud-menu', () => this.handlers.onReturnToMenu());
      click('btn-hud-trajectory', () => {
        if (this.handlers.onToggleTrajectory) this.handlers.onToggleTrajectory();
      });
      click('btn-hud-hint', () => this.toggleHint());
      click('btn-close-hint', () => this.el.hintPopover.classList.add('hidden'));
      click('btn-hud-sound', () => {
        this.save.settings.muted = !this.save.settings.muted;
        persistSave(this.save);
        this.applySettingsToUI();
        this.handlers.onSettingsChanged(this.save.settings);
      });
      click('btn-hud-restart', () => this.handlers.onRestartLevel());
      click('btn-hud-pause', () => this.handlers.onTogglePause());

      // Tutorial skip
      click('btn-tutorial-skip', () => {
        this.tutorialActive = false;
        this.el.tutorialBanner.classList.add('hidden');
        this.save.tutorialCompleted = true;
        persistSave(this.save);
      });

      // Pause Menu
      click('btn-resume', () => this.handlers.onTogglePause());
      click('btn-pause-restart', () => this.handlers.onRestartLevel());
      click('btn-pause-settings', () => {
        this.prevReturnScreen = 'pause';
        this.showScreen('settings');
      });
      click('btn-pause-menu', () => this.handlers.onReturnToMenu());

      // Victory
      click('btn-next-level', () => this.handlers.onNextLevel());
      click('btn-victory-replay', () => this.handlers.onRestartLevel());
      click('btn-victory-menu', () => this.handlers.onReturnToMenu());

      // Fail
      click('btn-fail-retry', () => this.handlers.onRestartLevel());
      click('btn-fail-menu', () => this.handlers.onReturnToMenu());

      // Bottom Dock Fan Controls
      this.el.angleSlider.addEventListener('input', () => {
        this.handlers.onUserGesture();
        const deg = parseFloat(this.el.angleSlider.value);
        this.handlers.onSetSelectedFanAngleDeg(deg);
      });
      this.el.powerSlider.addEventListener('input', () => {
        this.handlers.onUserGesture();
        const pwr = parseFloat(this.el.powerSlider.value);
        this.handlers.onSetSelectedFanPower(pwr);
      });

      this._bindRepeatButton(this.el.angleDec, () => this.handlers.onNudgeSelectedFanAngle(-5));
      this._bindRepeatButton(this.el.angleInc, () => this.handlers.onNudgeSelectedFanAngle(5));
      this._bindRepeatButton(this.el.powerDec, () => this.handlers.onNudgeSelectedFanPower(-6));
      this._bindRepeatButton(this.el.powerInc, () => this.handlers.onNudgeSelectedFanPower(6));

      click('btn-fan-mode', () => {
        if (this.handlers.onToggleSelectedFanMode) this.handlers.onToggleSelectedFanMode();
      });
      click('btn-fan-cut', () => {
        if (this.handlers.onCutSelectedFanPower) this.handlers.onCutSelectedFanPower();
      });
      click('btn-auto-aim', () => {
        if (this.handlers.onAutoAim) this.handlers.onAutoAim();
      });
      click('btn-auto-power', () => {
        if (this.handlers.onAutoPower) this.handlers.onAutoPower();
      });
      click('btn-one-shoot', () => {
        if (this.handlers.onOneClickShoot) this.handlers.onOneClickShoot();
      });
      click('btn-auto-play', () => {
        if (this.handlers.onToggleAutoPlay) this.handlers.onToggleAutoPlay();
      });
      click('btn-auto-complete', () => {
        if (this.handlers.onAutoComplete) this.handlers.onAutoComplete();
      });

      document.querySelectorAll('.diff-pill').forEach((pill) => {
        pill.addEventListener('click', () => {
          this.handlers.onClickSound();
          const diff = pill.dataset.diff || 'easy';
          this.save.settings.difficulty = diff;
          persistSave(this.save);
          this.applySettingsToUI();
          this.handlers.onSettingsChanged(this.save.settings);
        });
      });

      // Settings Inputs
      this.el.settingMute.addEventListener('change', () => {
        this.save.settings.muted = this.el.settingMute.checked;
        persistSave(this.save);
        this.applySettingsToUI();
        this.handlers.onSettingsChanged(this.save.settings);
      });
      this.el.settingMusic.addEventListener('input', () => {
        const v = parseInt(this.el.settingMusic.value, 10);
        this.save.settings.musicVolume = v / 100;
        this.el.settingMusicVal.textContent = v + '%';
        persistSave(this.save);
        this.handlers.onSettingsChanged(this.save.settings);
      });
      this.el.settingSfx.addEventListener('input', () => {
        const v = parseInt(this.el.settingSfx.value, 10);
        this.save.settings.sfxVolume = v / 100;
        this.el.settingSfxVal.textContent = v + '%';
        persistSave(this.save);
        this.handlers.onSettingsChanged(this.save.settings);
      });
      this.el.settingParticles.addEventListener('change', () => {
        this.save.settings.particles = this.el.settingParticles.value;
        persistSave(this.save);
        this.handlers.onSettingsChanged(this.save.settings);
      });

      click('btn-reset-tutorial', () => {
        this.save.tutorialCompleted = false;
        persistSave(this.save);
        this.showToast('Tutorial guide reset for Level 1');
      });
      click('btn-reset-progress', () => {
        const btn = document.getElementById('btn-reset-progress');
        if (!btn) return;
        if (btn.dataset.confirm !== '1') {
          btn.dataset.confirm = '1';
          btn.textContent = 'CONFIRM?';
          this.showToast('Tap CONFIRM? again to erase all progress');
          window.setTimeout(() => {
            btn.dataset.confirm = '';
            btn.textContent = 'ERASE';
          }, 3200);
          return;
        }
        btn.dataset.confirm = '';
        btn.textContent = 'ERASE';
        this.save = createDefaultSave(this.save.settings);
        persistSave(this.save);
        this.updateMenuSummary();
        this.renderLevelsGrid();
        this.showToast('Progress cleared');
      });
    }

    _bindRepeatButton(btn, action) {
      let timer = null;
      const start = (e) => {
        e.preventDefault();
        this.handlers.onUserGesture();
        action();
        timer = window.setInterval(action, 110);
      };
      const stop = () => {
        if (timer) {
          window.clearInterval(timer);
          timer = null;
        }
      };
      btn.addEventListener('pointerdown', start);
      btn.addEventListener('pointerup', stop);
      btn.addEventListener('pointercancel', stop);
      btn.addEventListener('pointerleave', stop);
    }

    showScreen(name) {
      Object.keys(this.el.screens).forEach((key) => {
        this.el.screens[key].classList.toggle('hidden', key !== name);
      });

      const isGameplay = name === 'none' || name === 'pause' || name === 'victory' || name === 'fail';
      this.el.hudTop.classList.toggle('hidden', !isGameplay);
      this.el.hudBottom.classList.toggle('hidden', !isGameplay);
      this.el.app.classList.toggle('menu-active', !isGameplay);

      if (name === 'menu') {
        this.el.tutorialBanner.classList.add('hidden');
        this.el.hintPopover.classList.add('hidden');
        this.updateMenuSummary();
      }
      if (this.handlers.onLayoutChange) {
        this.handlers.onLayoutChange();
      }
    }

    applySettingsToUI() {
      const s = this.save.settings;
      this.el.settingMute.checked = Boolean(s.muted);
      const mPct = Math.round((s.musicVolume || 0) * 100);
      const sPct = Math.round((s.sfxVolume || 0) * 100);
      this.el.settingMusic.value = mPct;
      this.el.settingMusicVal.textContent = mPct + '%';
      this.el.settingSfx.value = sPct;
      this.el.settingSfxVal.textContent = sPct + '%';
      this.el.settingParticles.value = s.particles || 'medium';

      this.el.iconSoundOn.classList.toggle('hidden', Boolean(s.muted));
      this.el.iconSoundOff.classList.toggle('hidden', !s.muted);

      const diff = s.difficulty || 'easy';
      document.querySelectorAll('.diff-pill').forEach((pill) => {
        pill.classList.toggle('active', pill.dataset.diff === diff);
      });
      if (this.el.btnAutoPlay) {
        this.el.btnAutoPlay.classList.toggle('auto-active', diff === 'auto');
      }
    }

    updateMenuSummary() {
      const levels = root.WindTunnel.Levels.LEVELS;
      let cleared = 0;
      let totalStars = 0;
      levels.forEach((l) => {
        const st = this.save.stars[String(l.id)] || 0;
        if (st > 0) cleared += 1;
        totalStars += st;
      });
      const pct = Math.round((cleared / Math.max(1, levels.length)) * 100);
      this.el.menuCleared.textContent = cleared + ' / ' + levels.length + ' (' + pct + '%)';
      this.el.menuStars.textContent = '★ ' + totalStars + ' / ' + (levels.length * 3);
      this.el.btnPlayLabel.textContent = cleared === 0 ? 'PLAY' : cleared >= levels.length ? 'REPLAY' : 'CONTINUE';
    }

    renderLevelsGrid() {
      const levels = root.WindTunnel.Levels.LEVELS;
      this.el.levelsGrid.innerHTML = '';

      let totalStars = 0;
      const maxStars = levels.length * 3;
      levels.forEach((lvl) => {
        totalStars += this.save.stars[String(lvl.id)] || 0;
      });
      if (this.el.levelsProgressFill) {
        this.el.levelsProgressFill.style.width = Math.round((totalStars / Math.max(1, maxStars)) * 100) + '%';
      }
      if (this.el.levelsProgressText) {
        this.el.levelsProgressText.textContent = totalStars + ' / ' + maxStars + ' ★ COLLECTED';
      }

      levels.forEach((lvl) => {
        const unlocked = lvl.id <= this.save.unlockedLevel;
        const stars = this.save.stars[String(lvl.id)] || 0;
        const best = this.save.bestTimes[String(lvl.id)];

        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'level-card' + (stars === 3 ? ' mastered' : '');
        card.disabled = !unlocked;

        const starsHtml = [1, 2, 3]
          .map((n) => '<span class="star' + (n <= stars ? ' earned' : '') + '">★</span>')
          .join('');

        card.innerHTML =
          '<div class="level-card-top">' +
          '<span class="badge-code">' + lvl.code + '</span>' +
          '<span class="level-diff">' + lvl.difficulty + '</span>' +
          '</div>' +
          '<h3>' + lvl.name + '</h3>' +
          '<p>' + lvl.subtitle + '</p>' +
          '<div class="level-card-bottom">' +
          (unlocked
            ? '<span class="card-stars">' + starsHtml + '</span>' +
              '<span class="card-best">' + (best ? best.toFixed(1) + 's' : 'PAR ' + lvl.parTime + 's') + '</span>'
            : '<span class="lock-tag">🔒 LOCKED</span>') +
          '</div>';

        if (unlocked) {
          card.addEventListener('click', () => {
            this.handlers.onClickSound();
            this.handlers.onStartLevel(lvl.id);
          });
        }
        this.el.levelsGrid.appendChild(card);
      });
    }

    setupLevelHUD(levelDef, sim, forceTutorial) {
      this.el.hudLevelCode.textContent = levelDef.code;
      this.el.hudLevelName.textContent = levelDef.name;
      this.el.hudObjective.textContent = levelDef.objective;
      this.el.hudPar.textContent = '/ ' + levelDef.parTime + 's';
      this.el.hintBody.textContent = levelDef.hint || levelDef.objective;
      this.el.hintPopover.classList.add('hidden');

      this.el.hudSwitchStat.classList.toggle('hidden', sim.switches.length === 0);

      this.renderFanSelector(sim);

      // Activate interactive tutorial on Level 1 if not yet completed or explicitly requested
      if (levelDef.hasTutorial && (forceTutorial || !this.save.tutorialCompleted)) {
        this.tutorialActive = true;
        this.tutorialStepIdx = 0;
        this.tutorialProgress = {
          selectedFan: false,
          aimedUp: false,
          boostedPower: false,
          triggeredSwitch: false,
          easedPower: false,
          peakPower: 0,
        };
        this.el.tutorialBanner.classList.remove('hidden');
        this._renderTutorialStep();
      } else {
        this.tutorialActive = false;
        this.el.tutorialBanner.classList.add('hidden');
      }
    }

    renderFanSelector(sim) {
      this.el.fanSelector.innerHTML = '';
      sim.fans.forEach((fan) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'fan-pill' + (fan.pulseAmp > 0 ? ' pulse-fan' : '');
        btn.dataset.fanId = fan.id;
        btn.innerHTML =
          '<span class="fan-dot"></span>' +
          '<span>' + fan.label + '</span>' +
          '<span class="fan-pwr" data-pwr-id="' + fan.id + '">' + Math.round(fan.power) + '%</span>';
        btn.addEventListener('click', () => {
          this.handlers.onUserGesture();
          this.handlers.onSelectFan(fan.id, true);
        });
        this.el.fanSelector.appendChild(btn);
      });
    }

    syncFanControls(sim, selectedFan) {
      if (!selectedFan) return;
      this.activeFanId = selectedFan.id;

      // Update selector pills
      const pills = this.el.fanSelector.querySelectorAll('.fan-pill');
      pills.forEach((pill) => {
        const f = sim.fans.find((item) => item.id === pill.dataset.fanId);
        pill.classList.toggle('active', pill.dataset.fanId === selectedFan.id);
        const pwrSpan = pill.querySelector('.fan-pwr');
        if (f && pwrSpan) pwrSpan.textContent = Math.round(f.power) + '%';
      });

      const minDeg = typeof selectedFan.minDeg === 'number' ? selectedFan.minDeg : -180;
      const maxDeg = typeof selectedFan.maxDeg === 'number' ? selectedFan.maxDeg : 180;
      const curDeg = Math.round(root.WindTunnel.Physics.radToDeg(selectedFan.targetAngle));

      this.el.angleSlider.min = minDeg;
      this.el.angleSlider.max = maxDeg;
      this.el.angleSlider.value = curDeg;
      this.el.angleSlider.disabled = !selectedFan.rotatable;
      this.el.angleVal.textContent = curDeg + '°';

      const pwr = Math.round(selectedFan.power);
      this.el.powerSlider.value = pwr;
      this.el.powerSlider.disabled = !selectedFan.adjustable;
      this.el.powerVal.textContent = pwr + '%';
      this.el.powerBarFill.style.width = pwr + '%';

      this.el.pulseTag.classList.toggle('hidden', !(selectedFan.pulseAmp > 0));

      if (this.el.btnFanMode) {
        this.el.btnFanMode.classList.toggle('hidden', !selectedFan.allowModeToggle);
        const isSuction = selectedFan.mode === 'suction';
        this.el.btnFanMode.textContent = isSuction ? 'PULL' : 'BLOW';
        this.el.btnFanMode.classList.toggle('mode-suction', isSuction);
      }
      if (this.el.btnFanCut) {
        this.el.btnFanCut.classList.toggle('cut-active', pwr === 0);
      }
    }

    updateHUDTelemetry(sim) {
      this.el.hudTimer.textContent = sim.time.toFixed(1) + 's';
      if (this.el.hudScore) this.el.hudScore.textContent = String(this.save.totalScore || 0);
      if (this.el.hudAttempts) {
        this.el.hudAttempts.textContent = '∞';
      }
      this.el.hudCores.textContent = '◆ ' + sim.coresCollected + '/' + sim.totalCores;
      if (sim.switches.length > 0) {
        const activeCount = sim.switches.filter((s) => s.active).length;
        this.el.hudSwitches.textContent = activeCount + '/' + sim.switches.length;
      }
    }

    notifyTutorialAction(kind, data) {
      if (!this.tutorialActive) return;
      const p = this.tutorialProgress;
      if (kind === 'select') p.selectedFan = true;
      if (kind === 'aim' && data && data.angleDeg <= -18) p.aimedUp = true;
      if (kind === 'power' && data) {
        if (data.power > p.peakPower) p.peakPower = data.power;
        if (data.power >= 65) p.boostedPower = true;
        if (p.triggeredSwitch && data.power <= p.peakPower - 4) p.easedPower = true;
      }
      if (kind === 'switch') p.triggeredSwitch = true;
      if (kind === 'capture') p.easedPower = true;

      // Advance strictly in order based on actual player actions
      if (this.tutorialStepIdx === 0 && p.selectedFan) this.tutorialStepIdx = 1;
      if (this.tutorialStepIdx === 1 && p.aimedUp) this.tutorialStepIdx = 2;
      if (this.tutorialStepIdx === 2 && p.boostedPower) this.tutorialStepIdx = 3;
      if (this.tutorialStepIdx === 3 && p.triggeredSwitch) this.tutorialStepIdx = 4;
      if (this.tutorialStepIdx === 4 && p.easedPower) this.tutorialStepIdx = 5;

      this._renderTutorialStep();
    }

    _renderTutorialStep() {
      const step = TUTORIAL_STEPS[this.tutorialStepIdx];
      if (!step) return;
      this.el.tutorialBadge.textContent = (this.tutorialStepIdx + 1) + ' / ' + TUTORIAL_STEPS.length;
      this.el.tutorialTitle.textContent = step.title;
      this.el.tutorialText.textContent = step.text;
    }

    getTutorialStepId() {
      if (!this.tutorialActive) return null;
      const step = TUTORIAL_STEPS[this.tutorialStepIdx];
      return step ? step.id : null;
    }

    setTrajectoryActive(active) {
      if (!this.el.btnTrajectory) return;
      this.el.btnTrajectory.classList.toggle('active', Boolean(active));
      this.el.btnTrajectory.setAttribute('aria-pressed', active ? 'true' : 'false');
    }

    toggleHint() {
      this.el.hintPopover.classList.toggle('hidden');
    }

    showToast(msg) {
      this.el.eventToast.textContent = msg;
      this.el.eventToast.classList.remove('hidden');
      if (this.toastTimer) window.clearTimeout(this.toastTimer);
      this.toastTimer = window.setTimeout(() => {
        this.el.eventToast.classList.add('hidden');
      }, 1900);
    }

    showVictory(sim, stars) {
      const totalLevels = root.WindTunnel.Levels.getCount();
      const idStr = String(sim.levelId);

      // Persist best stars, best time, and unlock next level
      const prevStars = this.save.stars[idStr] || 0;
      if (stars > prevStars) this.save.stars[idStr] = stars;
      const prevBest = this.save.bestTimes[idStr];
      const isNewBest = !prevBest || sim.time < prevBest;
      if (isNewBest) this.save.bestTimes[idStr] = sim.time;
      if (this.el.victoryNewBest) {
        this.el.victoryNewBest.classList.toggle('hidden', !isNewBest);
      }
      if (sim.levelId < totalLevels && this.save.unlockedLevel < sim.levelId + 1) {
        this.save.unlockedLevel = sim.levelId + 1;
      }
      if (sim.levelId === 1) {
        this.save.tutorialCompleted = true;
      }
      this.save.totalScore = (this.save.totalScore || 0) + stars * 100 + (sim.coresCollected || 0) * 50;
      persistSave(this.save);

      this.tutorialActive = false;
      this.el.tutorialBanner.classList.add('hidden');

      const isFinal = sim.levelId >= totalLevels;
      this.el.victoryKicker.textContent = isFinal ? 'FACILITY MASTERED' : 'CHAMBER CLEARED';
      this.el.victoryTitle.textContent = isFinal ? 'Core Stabilized!' : 'Level ' + sim.levelId + ' Complete';
      this.el.victoryTime.textContent = sim.time.toFixed(1) + 's';
      this.el.victoryPar.textContent = sim.parTime + 's';
      this.el.victoryCore.textContent = sim.coresCollected + ' / ' + sim.totalCores;
      this.el.victoryCampaignNote.classList.toggle('hidden', !isFinal);
      this.el.btnNextLevel.classList.toggle('hidden', isFinal);

      const gotCore = sim.totalCores === 0 || sim.coresCollected >= sim.totalCores;
      const gotPar = sim.time <= sim.parTime;
      if (this.el.critClear) this.el.critClear.classList.add('earned');
      if (this.el.critCore) this.el.critCore.classList.toggle('earned', gotCore);
      if (this.el.critPar) this.el.critPar.classList.toggle('earned', gotPar);

      // Stagger star reveal animations
      const starEls = this.el.victoryStars.querySelectorAll('.star');
      starEls.forEach((el, idx) => {
        el.classList.remove('earned');
        if (idx < stars) {
          window.setTimeout(() => el.classList.add('earned'), 160 + idx * 170);
        }
      });

      this.showScreen('victory');
    }

    showFailure(reason) {
      this.el.failReason.textContent = reason || 'Containment lost';
      this.showScreen('fail');
    }
  }

  root.WindTunnel = root.WindTunnel || {};
  root.WindTunnel.UIManager = UIManager;
})(window);
