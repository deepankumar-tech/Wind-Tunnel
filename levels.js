/* ==========================================================================
   WIND TUNNEL — Level Definitions (levels.js)
   Contains all 6 complete, handcrafted laboratory levels plus metadata
   for the interactive Level 1 tutorial and level progression UI.
   ========================================================================== */
(function (root) {
  'use strict';

  const LEVELS = [
    /* ------------------------------------------------------------------
       LEVEL 1 — FIRST BREEZE (Interactive Tutorial Level)
       Teaches: Selecting fans, aiming direction, raising & lowering power,
       triggering a switch/gate with the floating probe, and target capture.
       ------------------------------------------------------------------ */
    {
      id: 1,
      code: 'LAB-01',
      name: 'First Breeze',
      subtitle: 'Airflow Basics & Training Gate',
      objective: 'Activate the gate switch & guide the Aero-Sphere into the Target.',
      difficulty: 'Easy',
      parTime: 40,
      gravity: 78,
      hasTutorial: true,
      accent: '#22e1ff',
      sectorTag: 'TRAINING BAY',
      hint: 'Tap Fan 1, aim upward toward the glowing switch, raise power above 65%, then ease power slightly to settle into the Target.',
      orbs: [
        { id: 'probe', x: 205, y: 495, r: 19, mass: 1.0, gravScale: 0.9, airDrag: 0.92, bounce: 0.42 },
      ],
      fans: [
        {
          id: 'F1',
          label: 'Fan 1',
          x: 112,
          y: 525,
          r: 28,
          angleDeg: 0,
          minDeg: -72,
          maxDeg: 18,
          power: 28,
          maxForce: 780,
          range: 920,
          halfWidth: 58,
          spreadDeg: 14,
          mode: 'blower',
          rotatable: true,
          adjustable: true,
        },
        {
          id: 'F2',
          label: 'Guide Fan',
          x: 520,
          y: 448,
          r: 26,
          angleDeg: -38,
          minDeg: -85,
          maxDeg: 10,
          power: 55,
          maxForce: 780,
          range: 560,
          halfWidth: 58,
          spreadDeg: 15,
          mode: 'blower',
          rotatable: true,
          adjustable: true,
        },
      ],
      walls: [
        // Low guide ramp shelf in middle (air-permeable grate)
        { x: 350, y: 470, w: 190, h: 20, kind: 'grate', blocksWind: false },
        // Lower bulkhead below Gate A (air-permeable grate)
        { x: 655, y: 386, w: 24, h: 198, kind: 'grate', blocksWind: false },
        // Support shelf beneath target (no trap gap)
        { x: 679, y: 386, w: 285, h: 20, kind: 'grate', blocksWind: false },
      ],
      switches: [
        { id: 'S1', label: 'A', x: 465, y: 345, r: 28, type: 'latch', links: ['G1'] },
      ],
      gates: [
        { id: 'G1', label: 'Gate A', x: 655, y: 36, w: 24, h: 350, openDx: 0, openDy: -310, switchIds: ['S1'] },
      ],
      zones: [
        {
          id: 'Z1',
          x: 685,
          y: 120,
          w: 270,
          h: 255,
          fx: 0,
          fy: -42,
          kind: 'updraft',
          label: 'SOFT LIFT',
        },
      ],
      movers: [],
      hazards: [],
      cores: [
        { id: 'C1', x: 580, y: 315, r: 16 },
      ],
      targets: [
        { id: 'T1', x: 830, y: 260, r: 56, holdRequired: 0.45, label: 'TARGET' },
      ],
    },

    /* ------------------------------------------------------------------
       LEVEL 2 — DUAL CURRENTS
       Two opposing fans converge at the chamber center. Aim both streams
       slightly upward and balance their power to float the probe straight
       up between the deflectors through the Core into the upper Target!
       ------------------------------------------------------------------ */
    {
      id: 2,
      code: 'LAB-02',
      name: 'Dual Currents',
      subtitle: 'Opposing Streams & Vector Balance',
      objective: 'Balance both opposing fans to lift the probe into the upper Target.',
      difficulty: 'Easy+',
      parTime: 36,
      gravity: 88,
      accent: '#4fffe0',
      sectorTag: 'CONVERGENCE LAB',
      hint: 'Both fans face each other! Angle Fan 1 and Fan 2 slightly upward and balance their power so the converging air cushion lifts the probe straight up.',
      orbs: [
        { id: 'probe', x: 320, y: 430, r: 19, mass: 1.0, gravScale: 0.92, airDrag: 0.95, bounce: 0.42 },
      ],
      fans: [
        {
          id: 'F1',
          label: 'West Fan',
          x: 112,
          y: 470,
          r: 28,
          angleDeg: -10,
          minDeg: -62,
          maxDeg: 25,
          power: 42,
          maxForce: 820,
          range: 700,
          halfWidth: 62,
          spreadDeg: 15,
          mode: 'blower',
          rotatable: true,
          adjustable: true,
        },
        {
          id: 'F2',
          label: 'East Fan',
          x: 888,
          y: 470,
          r: 28,
          angleDeg: -170,
          minDeg: -205,
          maxDeg: -118,
          power: 42,
          maxForce: 820,
          range: 700,
          halfWidth: 62,
          spreadDeg: 15,
          mode: 'blower',
          rotatable: true,
          adjustable: true,
        },
        {
          id: 'F3',
          label: 'Center Lift',
          x: 500,
          y: 525,
          r: 26,
          angleDeg: -90,
          minDeg: -120,
          maxDeg: -60,
          power: 58,
          maxForce: 820,
          range: 560,
          halfWidth: 64,
          spreadDeg: 16,
          mode: 'blower',
          rotatable: true,
          adjustable: true,
        },
      ],
      walls: [
        // Symmetrical side deflectors creating the converging vertical chimney
        { x: 36, y: 205, w: 330, h: 22, kind: 'grate', blocksWind: false },
        { x: 634, y: 205, w: 330, h: 22, kind: 'grate', blocksWind: false },
        // Small center bumper shelf below start
        { x: 430, y: 540, w: 140, h: 20, kind: 'grate', blocksWind: false },
      ],
      switches: [],
      gates: [],
      zones: [
        {
          id: 'Z1',
          x: 380,
          y: 235,
          w: 240,
          h: 285,
          fx: 0,
          fy: -72,
          kind: 'updraft',
          label: 'CONVERGENCE',
        },
      ],
      movers: [],
      hazards: [],
      cores: [
        { id: 'C1', x: 500, y: 270, r: 16 },
      ],
      targets: [
        { id: 'T1', x: 500, y: 120, r: 56, holdRequired: 0.45, label: 'TARGET' },
      ],
    },

    /* ------------------------------------------------------------------
       LEVEL 3 — PRESSURE GATES
       Activate Switch A with Fan 1 to retract the main blast gate, then
       steer across with Fan 2 to hit Switch B and unlock the Target vault!
       ------------------------------------------------------------------ */
    {
      id: 3,
      code: 'LAB-03',
      name: 'Pressure Gates',
      subtitle: 'Airflow Locks & Switch Sequencing',
      objective: 'Trigger both switches to open the locked airflow gates.',
      difficulty: 'Medium',
      parTime: 46,
      gravity: 90,
      accent: '#ffab2e',
      sectorTag: 'AIRLOCK WING',
      hint: 'Fan 1 lifts the probe up to Switch A to retract Gate A. Then use Fan 2 and the right pressure lift to trigger Switch B and enter the Target.',
      orbs: [
        { id: 'probe', x: 205, y: 495, r: 19, mass: 1.0, gravScale: 0.92, airDrag: 0.92, bounce: 0.4 },
      ],
      fans: [
        {
          id: 'F1',
          label: 'Lift Fan',
          x: 112,
          y: 528,
          r: 28,
          angleDeg: -22,
          minDeg: -82,
          maxDeg: 18,
          power: 55,
          maxForce: 840,
          range: 620,
          halfWidth: 62,
          spreadDeg: 14,
          mode: 'blower',
          rotatable: true,
          adjustable: true,
        },
        {
          id: 'F2',
          label: 'Relay Fan',
          x: 118,
          y: 165,
          r: 28,
          angleDeg: 8,
          minDeg: -28,
          maxDeg: 45,
          power: 45,
          maxForce: 820,
          range: 820,
          halfWidth: 58,
          spreadDeg: 13,
          mode: 'blower',
          rotatable: true,
          adjustable: true,
        },
        {
          id: 'F3',
          label: 'East Lift',
          x: 840,
          y: 525,
          r: 26,
          angleDeg: -88,
          minDeg: -125,
          maxDeg: -50,
          power: 64,
          maxForce: 840,
          range: 580,
          halfWidth: 64,
          spreadDeg: 16,
          mode: 'blower',
          rotatable: true,
          adjustable: true,
        },
      ],
      walls: [
        // Lower divider wall separating west chamber from east pressure shaft
        { x: 525, y: 318, w: 26, h: 266, kind: 'metal', blocksWind: true },
        // Mid horizontal air-grate ledge guiding across toward Gate B (wide drop chute at x:551..710)
        { x: 710, y: 295, w: 80, h: 20, kind: 'grate', blocksWind: false },
      ],
      switches: [
        { id: 'S1', label: 'A', x: 478, y: 195, r: 28, type: 'latch', links: ['G1'] },
        { id: 'S2', label: 'B', x: 672, y: 425, r: 28, type: 'latch', links: ['G2'] },
      ],
      gates: [
        { id: 'G1', label: 'Gate A', x: 525, y: 36, w: 26, h: 282, openDx: 0, openDy: -255, switchIds: ['S1'] },
        { id: 'G2', label: 'Gate B', x: 785, y: 36, w: 24, h: 260, openDx: 0, openDy: -235, switchIds: ['S2'] },
      ],
      zones: [
        {
          id: 'Z1',
          x: 565,
          y: 430,
          w: 225,
          h: 145,
          fx: 120,
          fy: -40,
          kind: 'crosswind',
          label: 'AIR PUSH',
        },
        {
          id: 'Z2',
          x: 785,
          y: 105,
          w: 170,
          h: 470,
          fx: 0,
          fy: -175,
          kind: 'high_pressure',
          label: 'PRESSURE LIFT',
        },
      ],
      movers: [],
      hazards: [],
      cores: [
        { id: 'C1', x: 660, y: 150, r: 16 },
      ],
      targets: [
        { id: 'T1', x: 882, y: 170, r: 54, holdRequired: 0.48, label: 'TARGET' },
      ],
    },

    /* ------------------------------------------------------------------
       LEVEL 4 — CROSSWIND CHALLENGE
       Navigate staggered baffles through a horizontal crosswind tunnel and
       vertical updraft shaft while dodging a discharge hazard pocket.
       ------------------------------------------------------------------ */
    {
      id: 4,
      code: 'LAB-04',
      name: 'Crosswind Challenge',
      subtitle: 'Precision Horizontal & Vertical Airflow',
      objective: 'Thread the crosswind slalom and reach the upper receiver.',
      difficulty: 'Medium+',
      parTime: 50,
      gravity: 92,
      accent: '#38bdf8',
      sectorTag: 'SLALOM TUNNEL',
      hint: 'Counter the westward crosswind using Fan 1 and Fan 2 below, then ride the East Updraft shaft. Fan 3 can toggle BLOW/PULL mode to guide you smoothly into the Target.',
      orbs: [
        { id: 'probe', x: 180, y: 495, r: 18, mass: 1.0, gravScale: 0.92, airDrag: 0.92, bounce: 0.4 },
      ],
      fans: [
        {
          id: 'F1',
          label: 'Entry Fan',
          x: 100,
          y: 528,
          r: 26,
          angleDeg: -14,
          minDeg: -75,
          maxDeg: 20,
          power: 55,
          maxForce: 840,
          range: 560,
          halfWidth: 58,
          spreadDeg: 14,
          mode: 'blower',
          rotatable: true,
          adjustable: true,
        },
        {
          id: 'F2',
          label: 'Lift Trim',
          x: 410,
          y: 528,
          r: 26,
          angleDeg: -68,
          minDeg: -120,
          maxDeg: -22,
          power: 62,
          maxForce: 860,
          range: 560,
          halfWidth: 68,
          spreadDeg: 16,
          mode: 'blower',
          rotatable: true,
          adjustable: true,
        },
        {
          id: 'F3',
          label: 'Dock Fan',
          x: 926,
          y: 125,
          r: 26,
          angleDeg: 180,
          minDeg: 145,
          maxDeg: 215,
          power: 35,
          maxForce: 720,
          range: 520,
          halfWidth: 58,
          spreadDeg: 14,
          mode: 'blower',
          allowModeToggle: true,
          rotatable: true,
          adjustable: true,
        },
        {
          id: 'F4',
          label: 'Shaft Lift',
          x: 790,
          y: 525,
          r: 26,
          angleDeg: -90,
          minDeg: -125,
          maxDeg: -55,
          power: 62,
          maxForce: 840,
          range: 560,
          halfWidth: 64,
          spreadDeg: 16,
          mode: 'blower',
          rotatable: true,
          adjustable: true,
        },
      ],
      walls: [
        // Staggered slalom baffles
        { x: 265, y: 355, w: 26, h: 229, kind: 'metal', blocksWind: true },
        { x: 645, y: 36, w: 26, h: 255, kind: 'metal', blocksWind: true },
        // Bottom air-permeable grate above Fan 2
        { x: 380, y: 405, w: 200, h: 20, kind: 'grate', blocksWind: false },
      ],
      switches: [],
      gates: [],
      zones: [
        {
          id: 'Z1',
          x: 298,
          y: 190,
          w: 338,
          h: 130,
          fx: -72,
          fy: 0,
          kind: 'crosswind',
          label: 'CROSSWIND',
        },
        {
          id: 'Z2',
          x: 685,
          y: 72,
          w: 255,
          h: 473,
          fx: 0,
          fy: -158,
          kind: 'updraft',
          label: 'UPDRAFT SHAFT',
        },
      ],
      movers: [],
      hazards: [
        { x: 291, y: 558, w: 150, h: 24, label: 'ZAP' },
      ],
      cores: [
        { id: 'C1', x: 475, y: 112, r: 16 },
      ],
      targets: [
        { id: 'T1', x: 790, y: 120, r: 52, holdRequired: 0.5, label: 'TARGET' },
      ],
    },

    /* ------------------------------------------------------------------
       LEVEL 5 — TURBULENCE ZONE
       Moving steel pistons, a pulsing variable-strength mid fan, and a
       gusting turbulence chamber demand smart timing and trim control!
       ------------------------------------------------------------------ */
    {
      id: 5,
      code: 'LAB-05',
      name: 'Turbulence Zone',
      subtitle: 'Moving Pistons & Variable Gusts',
      objective: 'Time your airflow past the pistons and pulsing turbulence.',
      difficulty: 'Hard',
      parTime: 52,
      gravity: 90,
      accent: '#a78bfa',
      sectorTag: 'GUST CHAMBER',
      hint: 'Fan 2 pulses in intensity! Time your launch past the moving piston when the window opens and steer across the oscillating Turbulence Zone.',
      orbs: [
        { id: 'probe', x: 185, y: 315, r: 18, mass: 1.0, gravScale: 0.92, airDrag: 0.92, bounce: 0.42 },
      ],
      fans: [
        {
          id: 'F1',
          label: 'Launch Fan',
          x: 100,
          y: 345,
          r: 26,
          angleDeg: -6,
          minDeg: -58,
          maxDeg: 46,
          power: 58,
          maxForce: 840,
          range: 640,
          halfWidth: 62,
          spreadDeg: 14,
          mode: 'blower',
          rotatable: true,
          adjustable: true,
        },
        {
          id: 'F2',
          label: 'Pulse Fan',
          x: 500,
          y: 528,
          r: 26,
          angleDeg: -85,
          minDeg: -135,
          maxDeg: -40,
          power: 62,
          maxForce: 840,
          range: 540,
          halfWidth: 66,
          spreadDeg: 15,
          mode: 'blower',
          rotatable: true,
          adjustable: true,
          pulseAmp: 0.34,
          pulseFreq: 2.3,
          pulsePhase: 0.4,
        },
        {
          id: 'F3',
          label: 'Trim Fan',
          x: 890,
          y: 150,
          r: 26,
          angleDeg: 148,
          minDeg: 112,
          maxDeg: 205,
          power: 30,
          maxForce: 720,
          range: 500,
          halfWidth: 52,
          spreadDeg: 13,
          mode: 'blower',
          allowModeToggle: true,
          rotatable: true,
          adjustable: true,
        },
        {
          id: 'F4',
          label: 'East Boost',
          x: 760,
          y: 525,
          r: 26,
          angleDeg: -72,
          minDeg: -115,
          maxDeg: -30,
          power: 56,
          maxForce: 820,
          range: 520,
          halfWidth: 60,
          spreadDeg: 15,
          mode: 'blower',
          rotatable: true,
          adjustable: true,
        },
      ],
      walls: [],
      switches: [],
      gates: [],
      zones: [
        {
          id: 'Z1',
          x: 345,
          y: 110,
          w: 310,
          h: 350,
          fx: 38,
          fy: -30,
          pulseAmp: 1,
          pulseFreq: 1.55,
          pulsePhase: 0,
          pulseFx: 28,
          pulseFy: 135,
          kind: 'turbulence',
          label: 'TURBULENCE',
        },
      ],
      movers: [
        { id: 'M1', x1: 305, y1: 58, x2: 305, y2: 245, w: 24, h: 120, speed: 1.25, phase: 0, blocksWind: false },
        { id: 'M2', x1: 675, y1: 315, x2: 675, y2: 115, w: 24, h: 125, speed: 1.45, phase: 1.8, blocksWind: false },
      ],
      hazards: [
        { x: 385, y: 38, w: 230, h: 20, label: 'HAZARD' },
        { x: 255, y: 562, w: 185, h: 20, label: 'HAZARD' },
      ],
      cores: [
        { id: 'C1', x: 500, y: 270, r: 16 },
      ],
      targets: [
        { id: 'T1', x: 842, y: 330, r: 54, holdRequired: 0.5, label: 'TARGET' },
      ],
    },

    /* ------------------------------------------------------------------
       LEVEL 6 — THE WIND CORE (Grand Finale)
       Combines ALL mechanics: 3 fans (one pulsing), opposing streams,
       2 switches unlocking 2 blast gates around the central Wind Core,
       updraft + crosswind + turbulence, a moving stabilizer baffle, and
       discharge hazard corners!
       ------------------------------------------------------------------ */
    {
      id: 6,
      code: 'LAB-06',
      name: 'The Wind Core',
      subtitle: 'Final Laboratory Containment Trial',
      objective: 'Unlock both Core switches and stabilize the probe inside The Wind Core.',
      difficulty: 'Master',
      parTime: 62,
      gravity: 92,
      accent: '#ff4d7e',
      sectorTag: 'REACTOR CORE',
      hint: 'Sweep clockwise around the Core: lift left to Switch A (unlocks Gate A), cross the top past Switch B (unlocks Gate B), then guide down from the right into The Wind Core! Core Trim (F3) also supports BLOW/PULL mode.',
      orbs: [
        { id: 'probe', x: 148, y: 492, r: 18, mass: 1.0, gravScale: 0.92, airDrag: 0.92, bounce: 0.42 },
      ],
      fans: [
        {
          id: 'F1',
          label: 'West Launch',
          x: 100,
          y: 528,
          r: 26,
          angleDeg: -72,
          minDeg: -102,
          maxDeg: 10,
          power: 38,
          maxForce: 860,
          range: 620,
          halfWidth: 64,
          spreadDeg: 15,
          mode: 'blower',
          rotatable: true,
          adjustable: true,
        },
        {
          id: 'F2',
          label: 'Top Jet',
          x: 102,
          y: 132,
          r: 26,
          angleDeg: 0,
          minDeg: -26,
          maxDeg: 40,
          power: 56,
          maxForce: 840,
          range: 780,
          halfWidth: 58,
          spreadDeg: 13,
          mode: 'blower',
          rotatable: true,
          adjustable: true,
          pulseAmp: 0.2,
          pulseFreq: 2.0,
          pulsePhase: 0.6,
        },
        {
          id: 'F3',
          label: 'Core Trim',
          x: 926,
          y: 335,
          r: 26,
          angleDeg: 180,
          minDeg: 132,
          maxDeg: 226,
          power: 52,
          maxForce: 840,
          range: 590,
          halfWidth: 64,
          spreadDeg: 15,
          mode: 'blower',
          allowModeToggle: true,
          rotatable: true,
          adjustable: true,
        },
        {
          id: 'F4',
          label: 'Core Lift',
          x: 500,
          y: 525,
          r: 26,
          angleDeg: -90,
          minDeg: -125,
          maxDeg: -55,
          power: 45,
          maxForce: 780,
          range: 420,
          halfWidth: 60,
          spreadDeg: 15,
          mode: 'blower',
          rotatable: true,
          adjustable: true,
        },
      ],
      walls: [
        // Central Core cradle (air-permeable reactor housing)
        { x: 350, y: 240, w: 22, h: 208, kind: 'grate', blocksWind: false },
        { x: 350, y: 426, w: 300, h: 22, kind: 'grate', blocksWind: false },
        // Top divider separating upper track from central core ceiling
        { x: 350, y: 218, w: 300, h: 22, kind: 'grate', blocksWind: false },
      ],
      switches: [
        { id: 'S1', label: 'A', x: 255, y: 128, r: 28, type: 'latch', links: ['G1'] },
        { id: 'S2', label: 'B', x: 795, y: 185, r: 28, type: 'latch', links: ['G2'] },
      ],
      gates: [
        { id: 'G1', label: 'Gate A', x: 350, y: 36, w: 24, h: 182, openDx: 0, openDy: -165, switchIds: ['S1'] },
        { id: 'G2', label: 'Core Seal', x: 628, y: 240, w: 24, h: 186, openDx: 0, openDy: 165, switchIds: ['S2'] },
      ],
      zones: [
        {
          id: 'Z1',
          x: 42,
          y: 225,
          w: 185,
          h: 235,
          fx: 12,
          fy: -175,
          kind: 'updraft',
          label: 'UPDRAFT',
        },
        {
          id: 'Z2',
          x: 385,
          y: 52,
          w: 230,
          h: 152,
          fx: 120,
          fy: 0,
          kind: 'crosswind',
          label: 'JETSTREAM',
        },
        {
          id: 'Z3',
          x: 685,
          y: 190,
          w: 170,
          h: 230,
          fx: -24,
          fy: 52,
          pulseAmp: 1,
          pulseFreq: 1.7,
          pulsePhase: 0.9,
          pulseFx: 24,
          pulseFy: 68,
          kind: 'turbulence',
          label: 'CORE GUST',
        },
      ],
      movers: [
        { id: 'M1', x1: 500, y1: 42, x2: 500, y2: 128, w: 22, h: 72, speed: 1.4, phase: 0.2, blocksWind: false },
      ],
      hazards: [
        { x: 340, y: 562, w: 320, h: 20, label: 'HAZARD' },
      ],
      cores: [
        { id: 'C1', x: 560, y: 128, r: 16 },
      ],
      targets: [
        { id: 'T1', x: 500, y: 356, r: 58, holdRequired: 0.52, label: 'WIND CORE' },
      ],
    },
  ];

  /**
   * Validates structural integrity of a level definition object.
   * Returns an array of error strings (empty array means valid).
   * @param {Object} level
   * @returns {string[]}
   */
  function validateLevel(level) {
    const errors = [];
    if (!level || typeof level !== 'object') return ['Level definition must be an object'];
    if (typeof level.id !== 'number') errors.push('Missing numeric level id');
    if (!level.name || typeof level.name !== 'string') errors.push('Missing level name');
    if (!Array.isArray(level.orbs) || level.orbs.length === 0) errors.push('Level ' + level.id + ' needs at least one orb');
    if (!Array.isArray(level.fans) || level.fans.length === 0) errors.push('Level ' + level.id + ' needs at least one fan');
    if (!Array.isArray(level.targets) || level.targets.length === 0) errors.push('Level ' + level.id + ' needs at least one target');

    const switchIds = new Set((level.switches || []).map((s) => s.id));
    (level.gates || []).forEach((g) => {
      (g.switchIds || []).forEach((sid) => {
        if (!switchIds.has(sid)) {
          errors.push('Gate ' + g.id + ' references missing switch ' + sid);
        }
      });
    });

    const fanIds = new Set((level.fans || []).map((f) => f.id));
    if (fanIds.size !== (level.fans || []).length) {
      errors.push('Duplicate fan id in level ' + level.id);
    }

    const W = (root.WindTunnel && root.WindTunnel.Physics) ? root.WindTunnel.Physics.WORLD_W : 1000;
    const H = (root.WindTunnel && root.WindTunnel.Physics) ? root.WindTunnel.Physics.WORLD_H : 620;
    const T = (root.WindTunnel && root.WindTunnel.Physics) ? root.WindTunnel.Physics.WALL_T : 36;

    (level.orbs || []).forEach((o) => {
      const r = o.r || 19;
      if (o.x - r < T || o.x + r > W - T || o.y - r < T || o.y + r > H - T) {
        errors.push('Orb ' + o.id + ' spawns out of chamber bounds in level ' + level.id);
      }
      (level.hazards || []).forEach((h) => {
        if (o.x + r > h.x && o.x - r < h.x + h.w && o.y + r > h.y && o.y - r < h.y + h.h) {
          errors.push('Orb ' + o.id + ' overlaps hazard at spawn in level ' + level.id);
        }
      });
    });

    (level.fans || []).forEach((f) => {
      if (typeof f.power !== 'number' || f.power < 0 || f.power > 100) {
        errors.push('Fan ' + f.id + ' power out of range [0..100] in level ' + level.id);
      }
      if (f.range !== undefined && f.range <= 0) {
        errors.push('Fan ' + f.id + ' has non-positive range in level ' + level.id);
      }
    });

    (level.targets || []).forEach((tgt) => {
      const r = tgt.r || 42;
      if (tgt.x - r < T - 10 || tgt.x + r > W - T + 10 || tgt.y - r < T - 10 || tgt.y + r > H - T + 10) {
        errors.push('Target ' + tgt.id + ' is outside chamber bounds in level ' + level.id);
      }
    });

    return errors;
  }

  /**
   * Validates all configured laboratory levels.
   * @returns {{ valid: boolean, errors: string[] }}
   */
  function validateAll() {
    const errors = [];
    const ids = new Set();
    LEVELS.forEach((lvl) => {
      if (ids.has(lvl.id)) errors.push('Duplicate level id ' + lvl.id);
      ids.add(lvl.id);
      validateLevel(lvl).forEach((e) => errors.push(e));
    });
    return { valid: errors.length === 0, errors };
  }

  const LevelsAPI = {
    LEVELS,
    getLevel(id) {
      return LEVELS.find((l) => l.id === id) || LEVELS[0];
    },
    getCount() {
      return LEVELS.length;
    },
    validateLevel,
    validateAll,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = LevelsAPI;
  }
  if (root) {
    root.WindTunnel = root.WindTunnel || {};
    root.WindTunnel.Levels = LevelsAPI;
  }
})(typeof window !== 'undefined' ? window : globalThis);
