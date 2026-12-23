/**
 * ECHOES OF TOMORROW — Chapter 01: The Silent City
 * Complete standalone 3D game engine (Three.js + WebRTC PeerJS + Web Audio API).
 */
import * as THREE from 'https://esm.sh/three@0.170.0';

/* ==========================================================================
   CONSTANTS & STORY DATA
   ========================================================================== */

const SAVE_KEY = 'echoes_of_tomorrow_save_v1';
const SETTINGS_KEY = 'echoes_of_tomorrow_settings_v1';
const ROOM_PREFIX = 'eot-';
const MAX_PLAYERS = 4;

const PLAYER_COLORS = [0x22d3ee, 0xf59e0b, 0x10b981, 0xa855f7];

const POWER_SOLUTION = [true, false, true]; // ALPHA: ON, BETA: OFF, GAMMA: ON
const CHRONO_SOLUTION = [0, 2, 1]; // Pillar 1: I (0), Pillar 2: III (2), Pillar 3: II (1)
const CHRONO_LABELS = ['I', 'II', 'III'];

const MISSIONS = [
  {
    id: 0,
    title: 'Mission 1: Awakening',
    objective: 'Pick up the glowing phone on your desk inside Apartment 4B.',
    target: { x: -18, y: 0.9, z: 24.4 },
    checkpoint: { x: -18, y: 0.25, z: 21.8, yaw: 0 },
  },
  {
    id: 1,
    title: 'Mission 2: First Echo',
    objective: 'Activate Echo Vision (F) to glimpse 10 minutes into the future.',
    target: { x: -18, y: 0.9, z: 18.2 },
    checkpoint: { x: -18, y: 0.25, z: 20.5, yaw: 0 },
  },
  {
    id: 2,
    title: 'Mission 3: Empty Streets',
    objective: 'Leave the apartment and inspect the Transit Terminal in the central boulevard.',
    target: { x: 2, y: 1.2, z: 8.5 },
    checkpoint: { x: -14, y: 0, z: 13, yaw: Math.PI * 0.7 },
  },
  {
    id: 3,
    title: 'Mission 4: Power Station',
    objective: 'Enter Sector-4 Power Station (west) and restore power using Echo Vision clues.',
    target: { x: -24, y: 1.2, z: -2 },
    checkpoint: { x: -8, y: 0, z: 5, yaw: -Math.PI * 0.5 },
  },
  {
    id: 4,
    title: 'Mission 5: Hidden Memories',
    objective: 'Recover all 3 Memory Fragments scattered across NOVA-7 (use Echo Vision at the east alley).',
    target: { x: 22.2, y: 1.2, z: 4 },
    checkpoint: { x: -18, y: 0, z: -2, yaw: Math.PI * 0.5 },
  },
  {
    id: 5,
    title: 'Mission 6: Underground Facility',
    objective: 'Descend the unlocked Security Gate north into the lab and align the 3 Chrono Pillars.',
    target: { x: 0, y: -2.0, z: -30 },
    checkpoint: { x: 0, y: 0, z: -9, yaw: Math.PI },
  },
  {
    id: 6,
    title: 'Mission 7: The Truth',
    objective: 'Access the Central Chrono Core Terminal and uncover what happened to NOVA-7.',
    target: { x: 0, y: -2.0, z: -35.5 },
    checkpoint: { x: 0, y: -3.2, z: -25, yaw: Math.PI },
  },
];

const MEMORY_DATA = [
  {
    id: 'mem_1',
    title: 'Memory Fragment 01 — Last Commute',
    speaker: 'AUDIO RESIDUE · 08:41 AM',
    text: 'Static crackles beneath the sound of rain. A commuter whispers: "Every watch on the platform just stopped at 08:41. The sky turned electric blue for a heartbeat—then everyone stepping off the train simply faded mid-stride."',
    pos: { x: -9.5, z: 2.5 },
  },
  {
    id: 'mem_2',
    title: 'Memory Fragment 02 — Project ECHO Memo',
    speaker: 'DR. ELENA VANCE · 08:39 AM',
    text: '"If anyone hears this, do not force the Chrono Core down. The containment burst shifted the entire district ten minutes ahead. Look for the override behind the east alley shutter—and align the pillars to their future echo, not the present."',
    pos: { x: 14, z: -4.5 },
  },
  {
    id: 'mem_3',
    title: 'Memory Fragment 03 — Secret Alley Recording',
    speaker: 'DIRECTOR KANE · 08:32 AM',
    text: '"Sector-4 power draw exceeded limits before the evacuation notice printed. Only one observer remained anchored to the present timeline. Whoever wakes up in Apartment 4B… check the Chrono Core log in Sector 09. You were never supposed to remember."',
    pos: { x: 26.8, z: 4 },
  },
];

/* Pre-allocated scratch math helpers (zero GC in render loop) */
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _color = new THREE.Color();
const _fogColor = new THREE.Color();

/* Detect software WebGL strictly for rendering cost tuning */
const isSoftwareGl = (() => {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
})();

function makeDefaultWorldState() {
  return {
    missionIndex: 0,
    phoneRead: false,
    echoUsed: false,
    transitRead: false,
    relays: [false, false, false],
    powerRestored: false,
    shutterOpen: false,
    memories: [],
    pillars: [0, 0, 0],
    chronoSolved: false,
    truthRevealed: false,
    timeOfDay: 0.88, // 0..1 (starts rainy blue night transitioning toward dawn)
    playTime: 0,
    checkpoint: { ...MISSIONS[0].checkpoint },
  };
}

function makeDefaultSettings() {
  return {
    quality: 'medium',
    sfxVolume: 0.75,
    musicVolume: 0.6,
    mouseSens: 1.0,
    camSens: 1.0,
    muted: false,
    touchMode: 'auto', // auto | on | off
  };
}

/* Procedural canvas helper */
function createCanvasTexture(width, height, drawFn, options = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  drawFn(ctx, width, height);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = options.linear ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  tex.wrapS = options.wrapS || THREE.RepeatWrapping;
  tex.wrapT = options.wrapT || THREE.RepeatWrapping;
  if (options.repeat) tex.repeat.set(options.repeat[0], options.repeat[1]);
  tex.anisotropy = options.anisotropy || 4;
  return tex;
}

/* Procedural PMREM studio environment (zero external addons) */
function buildProceduralEnvironment(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x0c1424);

  const skyGeo = new THREE.PlaneGeometry(40, 40);
  const skyPanel = new THREE.Mesh(
    skyGeo,
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide })
  );
  skyPanel.position.set(0, 12, 0);
  skyPanel.rotation.x = Math.PI / 2;
  envScene.add(skyPanel);

  const warmPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(18, 12),
    new THREE.MeshBasicMaterial({ color: 0xf59e0b, side: THREE.DoubleSide })
  );
  warmPanel.position.set(16, 4, -8);
  warmPanel.lookAt(0, 0, 0);
  envScene.add(warmPanel);

  const coolPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(18, 12),
    new THREE.MeshBasicMaterial({ color: 0x60a5fa, side: THREE.DoubleSide })
  );
  coolPanel.position.set(-16, 5, 10);
  coolPanel.lookAt(0, 0, 0);
  envScene.add(coolPanel);

  const groundPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(40, 40),
    new THREE.MeshBasicMaterial({ color: 0x111827, side: THREE.DoubleSide })
  );
  groundPanel.position.set(0, -8, 0);
  groundPanel.rotation.x = -Math.PI / 2;
  envScene.add(groundPanel);

  const rt = pmrem.fromScene(envScene, 0.04);
  pmrem.dispose();
  skyGeo.dispose();
  return rt.texture;
}

/* Ground heightmap spanning Apartment 4B, Street, Lab Ramp, and Underground Lab */
function groundHeightAt(x, z) {
  // Apartment 4B elevated interior floor
  if (x >= -24 && x <= -12 && z >= 18 && z <= 28) {
    return 0.25;
  }
  // Small entry step from street into apartment doorway
  if (x >= -20.2 && x <= -15.8 && z >= 16.5 && z < 18) {
    return THREE.MathUtils.clamp(((z - 16.5) / 1.5) * 0.25, 0, 0.25);
  }
  // Descending ramp into Underground Research Facility
  if (x >= -4.2 && x <= 4.2 && z >= -20 && z <= -12) {
    const t = (-12 - z) / 8; // 0 at -12, 1 at -20
    return -3.2 * THREE.MathUtils.clamp(t, 0, 1);
  }
  // Underground Facility floor
  if (x >= -16.5 && x <= 16.5 && z >= -44.5 && z < -20) {
    return -3.2;
  }
  return 0;
}

/* ==========================================================================
   1. SAVE MANAGER
   ========================================================================== */
class SaveManager {
  hasSave() {
    try {
      return Boolean(localStorage.getItem(SAVE_KEY));
    } catch {
      return false;
    }
  }

  loadSave() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      const data = JSON.parse(raw);
      return { ...makeDefaultWorldState(), ...data };
    } catch {
      return null;
    }
  }

  writeSave(state) {
    try {
      const payload = {
        ...state,
        savedAt: Date.now(),
      };
      localStorage.setItem(SAVE_KEY, JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  }

  clearSave() {
    try {
      localStorage.removeItem(SAVE_KEY);
    } catch {
      /* ignore storage restrictions */
    }
  }

  loadSettings() {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (!raw) return makeDefaultSettings();
      return { ...makeDefaultSettings(), ...JSON.parse(raw) };
    } catch {
      return makeDefaultSettings();
    }
  }

  writeSettings(settings) {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      /* ignore */
    }
  }
}

/* ==========================================================================
   2. AUDIO MANAGER (Procedural Web Audio API — Zero External Audio Files)
   ========================================================================== */
class AudioManager {
  constructor(settings) {
    this.settings = settings;
    this.ctx = null;
    this.masterGain = null;
    this.sfxGain = null;
    this.musicGain = null;
    this.padOsc1 = null;
    this.padOsc2 = null;
    this.padFilter = null;
    this.rainGain = null;
    this.unlocked = false;
    this.echoMode = false;
    this.lastStepTime = 0;
  }

  unlock() {
    if (this.unlocked) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();
      this.musicGain = this.ctx.createGain();
      this.sfxGain.connect(this.masterGain);
      this.musicGain.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);
      this.applyVolumes();
      this._startAmbience();
      this.unlocked = true;
    } catch {
      /* graceful no-audio fallback */
    }
  }

  applyVolumes() {
    if (!this.masterGain) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(this.settings.muted ? 0 : 1, now, 0.05);
    this.sfxGain.gain.setTargetAtTime(this.settings.sfxVolume, now, 0.05);
    this.musicGain.gain.setTargetAtTime(this.settings.musicVolume, now, 0.05);
  }

  _startAmbience() {
    // Filtered rain + wind noise buffer
    const sr = this.ctx.sampleRate;
    const len = sr * 2;
    const buf = this.ctx.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.06 * white) / 1.06;
      data[i] = white * 0.25 + last * 0.55;
    }
    const rainSrc = this.ctx.createBufferSource();
    rainSrc.buffer = buf;
    rainSrc.loop = true;
    const rainFilter = this.ctx.createBiquadFilter();
    rainFilter.type = 'bandpass';
    rainFilter.frequency.value = 1100;
    rainFilter.Q.value = 0.65;
    this.rainGain = this.ctx.createGain();
    this.rainGain.gain.value = 0.16;
    rainSrc.connect(rainFilter);
    rainFilter.connect(this.rainGain);
    this.rainGain.connect(this.musicGain);
    rainSrc.start();

    // Atmospheric sci-fi pad drone (shifts pitch/filter during Echo Vision)
    this.padFilter = this.ctx.createBiquadFilter();
    this.padFilter.type = 'lowpass';
    this.padFilter.frequency.value = 380;

    const padGain = this.ctx.createGain();
    padGain.gain.value = 0.09;

    this.padOsc1 = this.ctx.createOscillator();
    this.padOsc1.type = 'sawtooth';
    this.padOsc1.frequency.value = 55; // A1

    this.padOsc2 = this.ctx.createOscillator();
    this.padOsc2.type = 'triangle';
    this.padOsc2.frequency.value = 82.41; // E2

    this.padOsc1.connect(this.padFilter);
    this.padOsc2.connect(this.padFilter);
    this.padFilter.connect(padGain);
    padGain.connect(this.musicGain);
    this.padOsc1.start();
    this.padOsc2.start();
  }

  setEchoAudio(active) {
    this.echoMode = active;
    if (!this.ctx || !this.padFilter) return;
    const now = this.ctx.currentTime;
    this.padFilter.frequency.setTargetAtTime(active ? 1150 : 380, now, 0.25);
    this.padOsc1.frequency.setTargetAtTime(active ? 65.41 : 55, now, 0.35);
    this.padOsc2.frequency.setTargetAtTime(active ? 130.81 : 82.41, now, 0.35);
    if (this.rainGain) {
      this.rainGain.gain.setTargetAtTime(active ? 0.07 : 0.16, now, 0.25);
    }
    if (active) {
      this.playEchoSweep(true);
    } else {
      this.playEchoSweep(false);
    }
  }

  playEchoSweep(entering) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(entering ? 190 : 720, now);
    osc.frequency.exponentialRampToValueAtTime(entering ? 920 : 160, now + 0.42);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.18, now + 0.06);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.56);
  }

  playFootstep(running, underground) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const minGap = running ? 0.28 : 0.42;
    if (now - this.lastStepTime < minGap) return;
    this.lastStepTime = now;

    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = underground ? 'triangle' : 'sine';
    const base = underground ? 145 : 92;
    osc.frequency.setValueAtTime(base + Math.random() * 25, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.07);
    g.gain.setValueAtTime(running ? 0.12 : 0.07, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  playInteract() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(780, now + 0.09);
    g.gain.setValueAtTime(0.12, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  playPuzzleSuccess() {
    if (!this.ctx) return;
    const notes = [440, 554.37, 659.25, 880];
    notes.forEach((freq, i) => {
      const now = this.ctx.currentTime + i * 0.09;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      g.gain.setValueAtTime(0.14, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.36);
    });
  }

  playError() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.linearRampToValueAtTime(110, now + 0.22);
    g.gain.setValueAtTime(0.09, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.26);
  }
}

/* ==========================================================================
   3. TIMELINE MANAGER (Genuine Present → Future +10 Min Simulation Engine)
   ========================================================================== */
class TimelineManager {
  constructor(state) {
    this.state = state;
    this.isFuture = false;
  }

  /**
   * Computes a real future snapshot derived from the current present state.
   * Every present action visibly mutates what Echo Vision predicts.
   */
  computeFutureSnapshot() {
    const s = this.state;
    return {
      // Change 1: Security Gate future reflects whether power has been routed
      securityGateFuture: s.powerRestored ? 'OPEN_STABLE' : 'BLOCKED_NO_POWER',
      // Change 2: Power station relays show optimal surge target vs stabilized state
      powerFuture: s.powerRestored ? 'GRID_ONLINE' : 'ROUTE_HINT_101',
      // Change 3: Hidden alley shutter reveals secret memory chamber ahead of time
      shutterFuture: s.shutterOpen ? 'ALREADY_OPEN' : 'OVERRIDE_AVAILABLE',
      // Change 4: Underground Chrono Core predicts breach until pillars match future phase
      chronoFuture: s.chronoSolved ? 'SYNCHRONIZED' : 'BREACH_PREDICTED',
      // Bonus: Summary text shown on HUD
      statusLabel: s.chronoSolved
        ? 'Timeline Synchronized'
        : s.powerRestored
          ? 'Grid Restored · Breach Ahead'
          : 'Power Offline · Route Relays',
    };
  }
}

/* ==========================================================================
   4. MISSION MANAGER
   ========================================================================== */
class MissionManager {
  constructor(state, onMissionChange) {
    this.state = state;
    this.onMissionChange = onMissionChange;
  }

  getCurrent() {
    const idx = THREE.MathUtils.clamp(this.state.missionIndex, 0, MISSIONS.length - 1);
    return MISSIONS[idx];
  }

  advanceTo(index) {
    if (index > this.state.missionIndex && index < MISSIONS.length) {
      this.state.missionIndex = index;
      this.state.checkpoint = { ...MISSIONS[index].checkpoint };
      this.onMissionChange(MISSIONS[index]);
      return true;
    }
    return false;
  }

  getDynamicObjective() {
    const m = this.getCurrent();
    if (m.id === 4) {
      return `Recover all 3 Memory Fragments across NOVA-7 (${this.state.memories.length}/3 found).`;
    }
    return m.objective;
  }

  getTargetPosition() {
    const s = this.state;
    if (s.missionIndex === 4) {
      const next = MEMORY_DATA.find((mem) => !s.memories.includes(mem.id));
      if (next) return { x: next.pos.x, y: 1.0, z: next.pos.z };
    }
    return this.getCurrent().target;
  }
}

/* ==========================================================================
   5. PUZZLE MANAGER
   ========================================================================== */
class PuzzleManager {
  constructor(state) {
    this.state = state;
  }

  checkPowerSolution(relays) {
    return POWER_SOLUTION.every((val, i) => Boolean(relays[i]) === val);
  }

  checkChronoSolution(pillars) {
    return CHRONO_SOLUTION.every((val, i) => Number(pillars[i]) === val);
  }

  countSolved() {
    let n = 0;
    if (this.state.powerRestored) n++;
    if (this.state.shutterOpen) n++;
    if (this.state.chronoSolved) n++;
    return n;
  }
}

/* ==========================================================================
   6. INTERACTION MANAGER
   ========================================================================== */
class InteractionManager {
  constructor() {
    this.items = [];
    this.active = null;
  }

  register(item) {
    this.items.push(item);
  }

  findClosest(playerPos, isEcho) {
    let best = null;
    let bestDist = Infinity;
    for (const item of this.items) {
      if (item.enabled && !item.enabled(isEcho)) continue;
      const dx = playerPos.x - item.x;
      const dz = playerPos.z - item.z;
      const dy = Math.abs(playerPos.y - (item.y ?? 0));
      const d = Math.hypot(dx, dz);
      const radius = item.radius || 3.2;
      if (d <= radius && dy < 2.8 && d < bestDist) {
        best = item;
        bestDist = d;
      }
    }
    this.active = best;
    return best;
  }
}

/* ==========================================================================
   7. WORLD MANAGER (Detailed Procedural NOVA-7 City, Props & Echo Variants)
   ========================================================================== */
class WorldManager {
  constructor(scene, renderer, quality) {
    this.scene = scene;
    this.renderer = renderer;
    this.quality = quality;
    this.colliders = []; // { id, minX, maxX, minZ, maxZ, enabled }
    this.maxAniso = Math.min(renderer.capabilities.getMaxAnisotropy(), 8);

    // References mutated by present state & Echo Vision
    this.presentOnlyObjects = [];
    this.futureOnlyObjects = [];
    this.echoTintMaterials = [];
    this.streetLights = [];
    this.streetLampEmissives = [];
    this.conduitMaterials = [];
    this.relayOrbs = [];
    this.relayFutureHints = [];
    this.gateLeft = null;
    this.gateRight = null;
    this.gateStatusMat = null;
    this.gateFutureGhost = null;
    this.gateWarnSign = null;
    this.shutterMesh = null;
    this.shutterFutureGhost = null;
    this.memoryMeshes = {};
    this.pillarRings = [];
    this.pillarHintLabels = [];
    this.chronoCoreRings = [];
    this.chronoCoreMat = null;
    this.echoSilhouettes = [];
    this.waypointBeacon = null;
    this.echoGrid = null;
    this.rain = null;
    this.dust = null;
    this.sunLight = null;
    this.hemiLight = null;
    this.rimLight = null;
    this.beaconLights = [];
    this.holoPlanes = [];

    this._initTextures();
    this._initLights();
    this._buildTerrainAndRoads();
    this._buildApartment4B();
    this._buildStreetDetails();
    this._buildVehicles();
    this._buildPowerStation();
    this._buildSecurityGate();
    this._buildHiddenAlley();
    this._buildUndergroundLab();
    this._buildMemories();
    this._buildSkylineRing();
    this._buildEchoOverlayWorld();
    this._buildWeatherParticles();
    this._buildWaypointBeacon();
  }

  _initTextures() {
    const aniso = this.maxAniso;

    // Wet asphalt with subtle lane markings & puddle sheen
    this.texAsphalt = createCanvasTexture(512, 512, (ctx, w, h) => {
      ctx.fillStyle = '#1b2230';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 6500; i++) {
        const x = Math.random() * w;
        const y = Math.random() * h;
        const v = 22 + Math.floor(Math.random() * 24);
        ctx.fillStyle = `rgb(${v},${v + 5},${v + 12})`;
        ctx.fillRect(x, y, 2, 2);
      }
      // Subtle puddle patches
      for (let i = 0; i < 9; i++) {
        const grad = ctx.createRadialGradient(
          Math.random() * w, Math.random() * h, 4,
          Math.random() * w, Math.random() * h, 70
        );
        grad.addColorStop(0, 'rgba(56,189,248,0.08)');
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);
      }
      // Dashed lane line
      ctx.fillStyle = 'rgba(226,232,240,0.45)';
      ctx.fillRect(w * 0.49, 20, 6, 100);
      ctx.fillRect(w * 0.49, 200, 6, 100);
      ctx.fillRect(w * 0.49, 380, 6, 100);
    }, { repeat: [6, 6], anisotropy: aniso });

    // Sidewalk concrete tiles
    this.texSidewalk = createCanvasTexture(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#2b3446';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#171f2e';
      ctx.lineWidth = 4;
      for (let y = 0; y <= h; y += 64) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
      }
      for (let x = 0; x <= w; x += 64) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
      }
      for (let i = 0; i < 1600; i++) {
        ctx.fillStyle = `rgba(255,255,255,${Math.random() * 0.04})`;
        ctx.fillRect(Math.random() * w, Math.random() * h, 2, 2);
      }
    }, { repeat: [10, 10], anisotropy: aniso });

    // Building facade emissive window atlas
    this.texFacade = ['#22d3ee', '#f59e0b', '#93c5fd', '#67e8f9'].map((accent) =>
      createCanvasTexture(256, 512, (ctx, w, h) => {
        ctx.fillStyle = '#0e1626';
        ctx.fillRect(0, 0, w, h);
        for (let row = 0; row < 16; row++) {
          for (let col = 0; col < 8; col++) {
            const lit = Math.random() > 0.56;
            const warm = Math.random() > 0.65;
            ctx.fillStyle = lit
              ? (warm ? 'rgba(245,158,11,0.58)' : accent + '99')
              : '#162135';
            ctx.fillRect(8 + col * 30, 8 + row * 31, 20, 20);
          }
        }
        ctx.fillStyle = '#0a101d';
        for (let x = 0; x < w; x += 30) ctx.fillRect(x, 0, 5, h);
      }, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: aniso })
    );

    // Lab floor grid texture
    this.texLabFloor = createCanvasTexture(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#141e30';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(34,211,238,0.28)';
      ctx.lineWidth = 2;
      ctx.strokeRect(2, 2, w - 4, h - 4);
      ctx.strokeStyle = 'rgba(148,163,184,0.18)';
      ctx.beginPath(); ctx.moveTo(w / 2, 0); ctx.lineTo(w / 2, h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, h / 2); ctx.lineTo(w, h / 2); ctx.stroke();
    }, { repeat: [6, 6], anisotropy: aniso });

    // Contact shadow radial texture
    this.texShadow = createCanvasTexture(128, 128, (ctx, w, h) => {
      const grad = ctx.createRadialGradient(w / 2, h / 2, 6, w / 2, h / 2, w / 2);
      grad.addColorStop(0, 'rgba(0,0,0,0.68)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping });
  }

  _makeSignTexture(title, subtitle, color = '#22d3ee') {
    return createCanvasTexture(512, 160, (ctx, w, h) => {
      ctx.fillStyle = 'rgba(6, 12, 24, 0.94)';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = color;
      ctx.lineWidth = 6;
      ctx.strokeRect(8, 8, w - 16, h - 16);
      ctx.fillStyle = color;
      ctx.font = '700 42px Oxanium, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(title, w / 2, 74);
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '500 24px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(subtitle, w / 2, 118);
    }, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping, anisotropy: this.maxAniso });
  }

  _makeTextSprite(text, color = '#22d3ee', bg = 'rgba(6,12,24,0.88)', scale = 1.6) {
    const tex = createCanvasTexture(256, 64, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = bg;
      ctx.fillRect(4, 8, w - 8, h - 16);
      ctx.strokeStyle = color;
      ctx.lineWidth = 3;
      ctx.strokeRect(4, 8, w - 8, h - 16);
      ctx.fillStyle = color;
      ctx.font = '700 24px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, w / 2, h / 2 + 1);
    }, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping });
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(scale * 2.4, scale * 0.6, 1);
    return sprite;
  }

  _addCollider(id, minX, maxX, minZ, maxZ, enabled = true) {
    const col = { id, minX, maxX, minZ, maxZ, enabled };
    this.colliders.push(col);
    return col;
  }

  _initLights() {
    this.hemiLight = new THREE.HemisphereLight(0x5ea2d8, 0x162032, 0.85);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffe0b2, 1.35);
    this.sunLight.position.set(28, 42, 22);
    if (!isSoftwareGl) {
      this.sunLight.castShadow = true;
      const sm = this.quality === 'high' ? 2048 : 1024;
      this.sunLight.shadow.mapSize.set(sm, sm);
      const d = 46;
      this.sunLight.shadow.camera.left = -d;
      this.sunLight.shadow.camera.right = d;
      this.sunLight.shadow.camera.top = d;
      this.sunLight.shadow.camera.bottom = -d;
      this.sunLight.shadow.camera.near = 5;
      this.sunLight.shadow.camera.far = 120;
      this.sunLight.shadow.bias = -0.0005;
      this.sunLight.shadow.normalBias = 0.03;
    }
    this.scene.add(this.sunLight);

    this.rimLight = new THREE.DirectionalLight(0x22d3ee, 0.55);
    this.rimLight.position.set(-30, 18, -32);
    this.scene.add(this.rimLight);
  }

  _buildTerrainAndRoads() {
    // Extended outer ground so world never ends in an abrupt void
    const outerGround = new THREE.Mesh(
      new THREE.PlaneGeometry(360, 360),
      new THREE.MeshStandardMaterial({ color: 0x0d1320, roughness: 0.92, metalness: 0.08 })
    );
    outerGround.rotation.x = -Math.PI / 2;
    outerGround.position.y = -0.06;
    outerGround.receiveShadow = true;
    this.scene.add(outerGround);

    // Sidewalk plaza base (cutout around underground ramp zone via 3 clean slabs)
    const sidewalkMat = new THREE.MeshStandardMaterial({
      map: this.texSidewalk,
      roughness: 0.78,
      metalness: 0.14,
    });
    const roadMat = new THREE.MeshStandardMaterial({
      map: this.texAsphalt,
      roughness: 0.28,
      metalness: 0.35,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });

    const addSlab = (w, d, x, z, mat = sidewalkMat, y = -0.01) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.04, d), mat);
      m.position.set(x, y, z);
      m.receiveShadow = true;
      this.scene.add(m);
      return m;
    };

    // Main south plaza
    addSlab(84, 48, 0, 12);
    // West north slab (beside ramp)
    addSlab(37.8, 36, -23.1, -30);
    // East north slab (beside ramp)
    addSlab(37.8, 36, 23.1, -30);

    // Central wet asphalt boulevard (East-West)
    const ewRoad = new THREE.Mesh(new THREE.PlaneGeometry(92, 12), roadMat);
    ewRoad.rotation.x = -Math.PI / 2;
    ewRoad.position.set(0, 0.025, 4);
    ewRoad.receiveShadow = true;
    this.scene.add(ewRoad);

    // Cross avenue (North-South leading to Security Gate)
    const nsRoad = new THREE.Mesh(new THREE.PlaneGeometry(10, 42), roadMat);
    nsRoad.rotation.x = -Math.PI / 2;
    nsRoad.position.set(0, 0.028, 12);
    nsRoad.receiveShadow = true;
    this.scene.add(nsRoad);

    // Crosswalk stripes
    const stripeMat = new THREE.MeshStandardMaterial({
      color: 0xdbeafe,
      roughness: 0.55,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    for (let i = -2; i <= 2; i++) {
      const s = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 3.2), stripeMat);
      s.rotation.x = -Math.PI / 2;
      s.position.set(i * 1.7, 0.035, -3.2);
      this.scene.add(s);
    }

    // Glowing curb accents along the main avenue
    const curbMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      emissive: 0x0891b2,
      emissiveIntensity: 0.45,
      roughness: 0.45,
      metalness: 0.65,
    });
    this.conduitMaterials.push(curbMat);
    for (const z of [-2.1, 10.1]) {
      const curb = new THREE.Mesh(new THREE.BoxGeometry(72, 0.14, 0.25), curbMat);
      curb.position.set(0, 0.08, z);
      this.scene.add(curb);
    }

    // Invisible outer city boundary colliders
    this._addCollider('bound_w', -44, -42, -48, 38);
    this._addCollider('bound_e', 42, 44, -48, 38);
    this._addCollider('bound_s', -44, 44, 34, 36);
    this._addCollider('bound_n', -44, 44, -48, -46);
  }

  _buildApartment4B() {
    const g = new THREE.Group();
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x243044, roughness: 0.85, metalness: 0.1 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x3b4963, roughness: 0.45, metalness: 0.6 });
    const floorMat = new THREE.MeshStandardMaterial({ color: 0x2c2520, roughness: 0.62, metalness: 0.08 });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x93c5fd,
      transparent: true,
      opacity: 0.28,
      roughness: 0.1,
      metalness: 0.2,
      depthWrite: false,
    });

    // Raised floor deck (y = 0.25)
    const deck = new THREE.Mesh(new THREE.BoxGeometry(12, 0.25, 10), floorMat);
    deck.position.set(-18, 0.125, 23);
    deck.receiveShadow = true;
    g.add(deck);

    // Entry step connecting street (z=16.5) to deck (z=18)
    const step = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.25, 1.5), trimMat);
    step.position.set(-18, 0.09, 17.25);
    step.rotation.x = Math.atan2(0.25, 1.5);
    step.receiveShadow = true;
    g.add(step);

    // Walls (Back, West, East, Front left/right with wide doorway facing street)
    const addWall = (w, h, d, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
      m.position.set(x, y, z);
      m.castShadow = true;
      m.receiveShadow = true;
      g.add(m);
    };
    addWall(12, 4.2, 0.4, -18, 2.35, 28); // Back
    addWall(0.4, 4.2, 10, -24, 2.35, 23); // West
    addWall(0.4, 4.2, 10, -12, 2.35, 23); // East
    addWall(3.8, 4.2, 0.4, -22.1, 2.35, 18); // Front west
    addWall(3.8, 4.2, 0.4, -13.9, 2.35, 18); // Front east
    addWall(12.6, 0.35, 10.6, -18, 4.5, 23); // Roof slab

    // Door header & glowing apartment number sign
    const header = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.9, 0.45), trimMat);
    header.position.set(-18, 4.0, 18);
    g.add(header);
    const signTex = this._makeSignTexture('APT 4B', 'SECTOR 01 RESIDENCE', '#f59e0b');
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(3.2, 0.8),
      new THREE.MeshBasicMaterial({ map: signTex })
    );
    sign.position.set(-18, 4.0, 17.72);
    sign.rotation.y = Math.PI;
    g.add(sign);

    // Side window panes overlooking city
    const winL = new THREE.Mesh(new THREE.BoxGeometry(3.0, 2.2, 0.08), glassMat);
    winL.position.set(-22.1, 2.2, 17.78);
    g.add(winL);

    // Bed (composite: frame, mattress, blanket, pillow)
    const bedFrame = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.35, 3.2), trimMat);
    bedFrame.position.set(-21.8, 0.42, 25.4);
    g.add(bedFrame);
    const mattress = new THREE.Mesh(
      new THREE.BoxGeometry(2.35, 0.28, 2.95),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.9 })
    );
    mattress.position.set(-21.8, 0.68, 25.4);
    g.add(mattress);
    const blanket = new THREE.Mesh(
      new THREE.BoxGeometry(2.4, 0.32, 1.9),
      new THREE.MeshStandardMaterial({ color: 0x1e3a5f, roughness: 0.95 })
    );
    blanket.position.set(-21.8, 0.72, 25.9);
    g.add(blanket);

    // Desk + Monitor + Mysterious Phone (Mission 1)
    const deskTop = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.14, 1.2), trimMat);
    deskTop.position.set(-18, 1.15, 25.2);
    g.add(deskTop);
    for (const lx of [-19.4, -16.6]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.9, 0.9), wallMat);
      leg.position.set(lx, 0.7, 25.2);
      g.add(leg);
    }
    const monitor = new THREE.Mesh(
      new THREE.BoxGeometry(1.4, 0.85, 0.08),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, emissive: 0x0ea5e9, emissiveIntensity: 0.75, roughness: 0.2 })
    );
    monitor.position.set(-18.6, 1.72, 25.45);
    g.add(monitor);

    // Glowing mysterious phone
    this.phoneMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.05, 0.56),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, emissive: 0x22d3ee, emissiveIntensity: 1.8, roughness: 0.15, metalness: 0.8 })
    );
    this.phoneMesh.position.set(-17.4, 1.26, 25.0);
    g.add(this.phoneMesh);

    // Warm apartment ceiling light
    const strip = new THREE.Mesh(
      new THREE.BoxGeometry(4.2, 0.08, 0.4),
      new THREE.MeshBasicMaterial({ color: 0xfde68a })
    );
    strip.position.set(-18, 4.25, 23);
    g.add(strip);
    const aptLight = new THREE.PointLight(0xf59e0b, 3.2, 16, 1.6);
    aptLight.position.set(-18, 3.8, 22.8);
    g.add(aptLight);

    // Colliders for apartment walls (leaving doorway open x ∈ [-20.2, -15.8])
    this._addCollider('apt_b', -24.2, -11.8, 27.6, 28.4);
    this._addCollider('apt_w', -24.4, -23.6, 17.8, 28.4);
    this._addCollider('apt_e', -12.4, -11.6, 17.8, 28.4);
    this._addCollider('apt_fl', -24.4, -20.2, 17.6, 18.4);
    this._addCollider('apt_fr', -15.8, -11.6, 17.6, 18.4);

    this.scene.add(g);
  }

  _buildStreetDetails() {
    // Streetlights along main boulevard (dim until Power Station restored!)
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.8 });
    const positions = [
      { x: -16, z: 10.6, rot: 0 },
      { x: -4, z: 10.6, rot: 0 },
      { x: 10, z: 10.6, rot: 0 },
      { x: 24, z: 10.6, rot: 0 },
      { x: -16, z: -2.6, rot: Math.PI },
      { x: -4, z: -2.6, rot: Math.PI },
      { x: 10, z: -2.6, rot: Math.PI },
      { x: 24, z: -2.6, rot: Math.PI },
    ];
    positions.forEach((p, idx) => {
      const lamp = new THREE.Group();
      lamp.position.set(p.x, 0, p.z);
      lamp.rotation.y = p.rot;

      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 6.2, 8), poleMat);
      pole.position.y = 3.1;
      pole.castShadow = true;
      lamp.add(pole);

      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 2.2), poleMat);
      arm.position.set(0, 6.1, -1.0);
      lamp.add(arm);

      const bulbMat = new THREE.MeshStandardMaterial({
        color: 0xfef3c7,
        emissive: 0xf59e0b,
        emissiveIntensity: idx % 2 === 0 ? 1.4 : 0.35,
        roughness: 0.2,
      });
      const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.12, 0.85), bulbMat);
      bulb.position.set(0, 5.95, -1.85);
      lamp.add(bulb);
      this.streetLampEmissives.push(bulbMat);

      if (idx % 2 === 0) {
        const pl = new THREE.PointLight(0xfbbf24, 3.0, 22, 1.8);
        pl.position.set(0, 5.4, -1.85);
        lamp.add(pl);
        this.streetLights.push(pl);
      }

      this.scene.add(lamp);
    });

    // Transit Info Terminal (Mission 3)
    const term = new THREE.Group();
    term.position.set(2, 0, 8.5);
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.4, 0.7), poleMat);
    base.position.y = 0.2;
    term.add(base);
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.85, 1.5, 0.35), poleMat);
    body.position.y = 1.1;
    term.add(body);
    const scrTex = this._makeSignTexture('TRANSIT 07', 'EVACUATION ACTIVE', '#22d3ee');
    const scr = new THREE.Mesh(
      new THREE.PlaneGeometry(0.76, 0.9),
      new THREE.MeshBasicMaterial({ map: scrTex })
    );
    scr.position.set(0, 1.32, 0.19);
    term.add(scr);
    this.scene.add(term);

    // Floating holographic advertisements / street billboards
    const billboards = [
      { x: 14, y: 7.5, z: -6.5, rot: 0, title: 'CHRONO LABS', sub: 'TOMORROW STARTS TODAY', col: '#22d3ee' },
      { x: -12, y: 8.2, z: -7.5, rot: 0.25, title: 'NOVA-7 GRID', sub: 'SECTOR-4 EMERGENCY', col: '#f59e0b' },
      { x: 24, y: 6.5, z: 16.5, rot: -Math.PI * 0.65, title: 'EVACUATION', sub: 'ALL CITIZENS DEPARTED', col: '#f43f5e' },
    ];
    billboards.forEach((b) => {
      const mat = new THREE.MeshBasicMaterial({
        map: this._makeSignTexture(b.title, b.sub, b.col),
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(9.2, 2.9), mat);
      mesh.position.set(b.x, b.y, b.z);
      mesh.rotation.y = b.rot;
      this.scene.add(mesh);
      this.holoPlanes.push({ mesh, baseY: b.y, phase: Math.random() * 6 });
    });
  }

  _buildVehicles() {
    const spots = [
      { x: -9.5, z: 5.5, rot: 0.18, color: 0x334155 },
      { x: 8.2, z: 2.2, rot: -Math.PI + 0.08, color: 0x1e293b },
      { x: -2.0, z: 18.0, rot: 0.04, color: 0x475569 },
      { x: 18.5, z: 6.2, rot: Math.PI * 0.92, color: 0x0f172a },
    ];
    spots.forEach((s) => {
      const car = new THREE.Group();
      car.position.set(s.x, 0, s.z);
      car.rotation.y = s.rot;

      // Ground contact shadow
      const sh = new THREE.Mesh(
        new THREE.PlaneGeometry(3.4, 6.0),
        new THREE.MeshBasicMaterial({ map: this.texShadow, transparent: true, depthWrite: false, opacity: 0.65 })
      );
      sh.rotation.x = -Math.PI / 2;
      sh.position.y = 0.04;
      car.add(sh);

      const paint = new THREE.MeshPhysicalMaterial({
        color: s.color,
        metalness: 0.72,
        roughness: 0.25,
        clearcoat: 0.85,
        clearcoatRoughness: 0.15,
      });
      const trim = new THREE.MeshStandardMaterial({ color: 0x0b0f19, roughness: 0.7, metalness: 0.3 });
      const glass = new THREE.MeshPhysicalMaterial({
        color: 0x1e3a5f,
        roughness: 0.08,
        metalness: 0.4,
        clearcoat: 1.0,
      });

      // Lower chassis
      const body = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.72, 4.6), paint);
      body.position.y = 0.68;
      body.castShadow = true;
      body.receiveShadow = true;
      car.add(body);

      // Cabin & windshield
      const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.62, 2.2), glass);
      cabin.position.set(0, 1.32, -0.2);
      cabin.castShadow = true;
      car.add(cabin);

      const roof = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.1, 2.0), paint);
      roof.position.set(0, 1.65, -0.2);
      car.add(roof);

      // 4 futuristic wheels
      const wheelGeo = new THREE.CylinderGeometry(0.4, 0.4, 0.28, 12);
      wheelGeo.rotateZ(Math.PI / 2);
      [[-1.08, 0.4, 1.4], [1.08, 0.4, 1.4], [-1.08, 0.4, -1.4], [1.08, 0.4, -1.4]].forEach(([wx, wy, wz]) => {
        const w = new THREE.Mesh(wheelGeo, trim);
        w.position.set(wx, wy, wz);
        car.add(w);
      });

      // LED headlight bar + red taillight bar
      const head = new THREE.Mesh(
        new THREE.BoxGeometry(1.8, 0.12, 0.08),
        new THREE.MeshBasicMaterial({ color: 0xe0f2fe })
      );
      head.position.set(0, 0.74, 2.31);
      car.add(head);
      const tail = new THREE.Mesh(
        new THREE.BoxGeometry(1.8, 0.12, 0.08),
        new THREE.MeshBasicMaterial({ color: 0xf43f5e })
      );
      tail.position.set(0, 0.78, -2.31);
      car.add(tail);

      this.scene.add(car);
      this._addCollider(`car_${s.x}`, s.x - 1.4, s.x + 1.4, s.z - 2.4, s.z + 2.4);
    });
  }

  _buildPowerStation() {
    const g = new THREE.Group();
    const concrete = new THREE.MeshStandardMaterial({ color: 0x263142, roughness: 0.88, metalness: 0.12 });
    const steel = new THREE.MeshStandardMaterial({ color: 0x3f4c60, roughness: 0.4, metalness: 0.78 });

    // Concrete platform pad
    const pad = new THREE.Mesh(new THREE.BoxGeometry(13, 0.12, 12), concrete);
    pad.position.set(-28, 0.06, -2);
    pad.receiveShadow = true;
    g.add(pad);

    // Back & side bay walls
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.6, 5.2, 12), concrete);
    back.position.set(-34.2, 2.6, -2);
    back.castShadow = true;
    g.add(back);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(13.4, 0.4, 12.6), steel);
    roof.position.set(-28, 5.3, -2);
    g.add(roof);

    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(6.8, 1.8),
      new THREE.MeshBasicMaterial({ map: this._makeSignTexture('SECTOR-4 POWER', 'RELAY DISTRIBUTION', '#f59e0b') })
    );
    sign.position.set(-21.6, 4.3, -2);
    sign.rotation.y = Math.PI / 2;
    g.add(sign);

    // 3 Relay cabinets (ALPHA, BETA, GAMMA) + Echo Vision future hint holograms!
    const labels = ['ALPHA: ON', 'BETA: OFF', 'GAMMA: ON'];
    [-5.5, -2.0, 1.5].forEach((rz, i) => {
      const cab = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.8, 1.6), steel);
      cab.position.set(-31.8, 1.4, rz);
      cab.castShadow = true;
      g.add(cab);

      const orbMat = new THREE.MeshStandardMaterial({
        color: 0x334155,
        emissive: 0xf43f5e,
        emissiveIntensity: 0.9,
        roughness: 0.2,
      });
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.32, 16, 16), orbMat);
      orb.position.set(-30.9, 2.25, rz);
      g.add(orb);
      this.relayOrbs.push(orbMat);

      // Future-only holographic hint floating above each relay!
      const hint = this._makeTextSprite(labels[i], POWER_SOLUTION[i] ? '#22d3ee' : '#f59e0b', 'rgba(6,24,42,0.92)', 0.9);
      hint.position.set(-30.5, 3.65, rz);
      hint.visible = false;
      g.add(hint);
      this.futureOnlyObjects.push(hint);
      this.relayFutureHints.push(hint);
    });

    // Main Breaker Console (player interacts here to open Electrical Puzzle)
    const consoleMesh = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.45, 2.4), steel);
    consoleMesh.position.set(-24.2, 0.78, -2);
    consoleMesh.castShadow = true;
    g.add(consoleMesh);
    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(1.8, 0.65),
      new THREE.MeshBasicMaterial({ map: this._makeSignTexture('MAIN BREAKER', 'PRESS E TO ROUTE', '#f59e0b') })
    );
    screen.position.set(-23.48, 1.1, -2);
    screen.rotation.y = Math.PI / 2;
    g.add(screen);

    // High-voltage power conduit visually running from Power Station to Security Gate!
    const cableMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      emissive: 0xf43f5e,
      emissiveIntensity: 0.65,
      roughness: 0.4,
      metalness: 0.7,
    });
    this.conduitMaterials.push(cableMat);
    const cable1 = new THREE.Mesh(new THREE.BoxGeometry(22, 0.14, 0.36), cableMat);
    cable1.position.set(-14, 0.08, -11.5);
    g.add(cable1);
    const cable2 = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.14, 9.6), cableMat);
    cable2.position.set(-25, 0.08, -6.8);
    g.add(cable2);

    const bayLight = new THREE.PointLight(0xf59e0b, 2.6, 18, 1.6);
    bayLight.position.set(-27, 4.4, -2);
    g.add(bayLight);

    this._addCollider('pwr_back', -34.8, -33.6, -8.2, 4.2);
    this._addCollider('pwr_con', -25.1, -23.3, -3.3, -0.7);
    this.scene.add(g);
  }

  _buildSecurityGate() {
    const g = new THREE.Group();
    const steel = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.42, metalness: 0.82 });

    // Gate frame pillars around ramp opening (x ∈ [-4.2, 4.2], z = -11.5)
    [-5.0, 5.0].forEach((px) => {
      const p = new THREE.Mesh(new THREE.BoxGeometry(1.6, 5.4, 1.4), steel);
      p.position.set(px, 2.7, -11.5);
      p.castShadow = true;
      g.add(p);
    });
    const crossbar = new THREE.Mesh(new THREE.BoxGeometry(11.6, 1.2, 1.5), steel);
    crossbar.position.set(0, 5.2, -11.5);
    g.add(crossbar);

    this.gateStatusMat = new THREE.MeshStandardMaterial({
      color: 0xf43f5e,
      emissive: 0xf43f5e,
      emissiveIntensity: 1.8,
      roughness: 0.2,
    });
    const statusBar = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.25, 0.2), this.gateStatusMat);
    statusBar.position.set(0, 4.5, -10.72);
    g.add(statusBar);

    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(7.2, 1.2),
      new THREE.MeshBasicMaterial({ map: this._makeSignTexture('RESEARCH LAB', 'UNDERGROUND ACCESS', '#22d3ee') })
    );
    sign.position.set(0, 5.2, -10.72);
    g.add(sign);

    // Solid sliding doors (closed in present until powerRestored = true)
    const doorMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.85 });
    this.gateLeft = new THREE.Mesh(new THREE.BoxGeometry(4.2, 4.3, 0.35), doorMat);
    this.gateLeft.position.set(-2.1, 2.15, -11.5);
    g.add(this.gateLeft);
    this.gateRight = new THREE.Mesh(new THREE.BoxGeometry(4.2, 4.3, 0.35), doorMat);
    this.gateRight.position.set(2.1, 2.15, -11.5);
    g.add(this.gateRight);

    // Future-only holographic ghost frame + warning sprite
    const ghostMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      wireframe: true,
      transparent: true,
      opacity: 0.55,
    });
    this.gateFutureGhost = new THREE.Mesh(new THREE.BoxGeometry(8.2, 4.2, 0.6), ghostMat);
    this.gateFutureGhost.position.set(0, 2.1, -11.5);
    this.gateFutureGhost.visible = false;
    g.add(this.gateFutureGhost);
    this.futureOnlyObjects.push(this.gateFutureGhost);

    this.gateWarnSign = this._makeTextSprite('POWER REQUIRED', '#f43f5e', 'rgba(40,8,20,0.9)', 1.2);
    this.gateWarnSign.position.set(0, 3.0, -10.2);
    this.gateWarnSign.visible = false;
    g.add(this.gateWarnSign);
    this.futureOnlyObjects.push(this.gateWarnSign);

    this.gateCollider = this._addCollider('security_gate', -4.4, 4.4, -12.1, -10.9, true);
    this.scene.add(g);
  }

  _buildHiddenAlley() {
    const g = new THREE.Group();
    const concrete = new THREE.MeshStandardMaterial({ color: 0x232e40, roughness: 0.85, metalness: 0.14 });
    const steel = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.42, metalness: 0.72 });

    // Side walls framing the east secret passage (x = 22..30, z = 1..7)
    const wallN = new THREE.Mesh(new THREE.BoxGeometry(8.5, 4.6, 0.6), concrete);
    wallN.position.set(26.2, 2.3, 0.8);
    g.add(wallN);
    const wallS = new THREE.Mesh(new THREE.BoxGeometry(8.5, 4.6, 0.6), concrete);
    wallS.position.set(26.2, 2.3, 7.2);
    g.add(wallS);
    const wallE = new THREE.Mesh(new THREE.BoxGeometry(0.6, 4.6, 7.0), concrete);
    wallE.position.set(30.4, 2.3, 4.0);
    g.add(wallE);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(8.8, 0.35, 7.2), steel);
    roof.position.set(26.2, 4.7, 4.0);
    g.add(roof);

    // Movable steel shutter sealing Memory Fragment #3
    this.shutterMesh = new THREE.Mesh(new THREE.BoxGeometry(0.35, 4.2, 5.9), steel);
    this.shutterMesh.position.set(22.2, 2.1, 4.0);
    g.add(this.shutterMesh);

    // Future-only hint showing secret override + memory behind shutter
    this.shutterFutureGhost = this._makeTextSprite('SECRET PASSAGE +10m', '#22d3ee', 'rgba(6,24,42,0.92)', 1.15);
    this.shutterFutureGhost.position.set(21.4, 3.2, 4.0);
    this.shutterFutureGhost.visible = false;
    g.add(this.shutterFutureGhost);
    this.futureOnlyObjects.push(this.shutterFutureGhost);

    // Override panel pillar directly outside shutter (glows brighter in Echo Vision)
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.4, 0.6), steel);
    pillar.position.set(21.4, 0.7, 7.6);
    g.add(pillar);
    this.shutterBtnMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      emissive: 0x22d3ee,
      emissiveIntensity: 1.6,
      roughness: 0.2,
    });
    const btn = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.35, 0.25), this.shutterBtnMat);
    btn.position.set(21.1, 1.18, 7.6);
    g.add(btn);

    this._addCollider('alley_n', 21.8, 30.8, 0.4, 1.2);
    this._addCollider('alley_s', 21.8, 30.8, 6.8, 7.6);
    this._addCollider('alley_e', 30.0, 30.8, 0.4, 7.6);
    this.shutterCollider = this._addCollider('alley_shutter', 21.9, 22.6, 1.0, 7.0, true);
    this.scene.add(g);
  }

  _buildUndergroundLab() {
    const g = new THREE.Group();
    const labFloorMat = new THREE.MeshStandardMaterial({
      map: this.texLabFloor,
      roughness: 0.42,
      metalness: 0.55,
    });
    const labWallMat = new THREE.MeshStandardMaterial({ color: 0x162235, roughness: 0.65, metalness: 0.38 });
    const ribMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.35, metalness: 0.85 });

    // Ramp sloping smoothly from (y=0, z=-12) to (y=-3.2, z=-20)
    const rampLen = Math.hypot(8, 3.2);
    const ramp = new THREE.Mesh(new THREE.BoxGeometry(8.4, 0.3, rampLen), labFloorMat);
    ramp.position.set(0, -1.75, -16);
    ramp.rotation.x = Math.atan2(3.2, 8);
    ramp.receiveShadow = true;
    g.add(ramp);

    // Ramp side walls
    [-4.35, 4.35].forEach((rx) => {
      const rw = new THREE.Mesh(new THREE.BoxGeometry(0.35, 5.4, 8.6), labWallMat);
      rw.position.set(rx, -0.5, -16);
      g.add(rw);
    });

    // Main lab chamber floor (y = -3.2)
    const floor = new THREE.Mesh(new THREE.BoxGeometry(33, 0.3, 25), labFloorMat);
    floor.position.set(0, -3.35, -32.2);
    floor.receiveShadow = true;
    g.add(floor);

    // Chamber walls & ceiling
    const ceiling = new THREE.Mesh(new THREE.BoxGeometry(33.6, 0.4, 25.6), labWallMat);
    ceiling.position.set(0, 3.0, -32.2);
    g.add(ceiling);
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(33, 6.4, 0.5), labWallMat);
    backWall.position.set(0, -0.2, -44.6);
    g.add(backWall);
    [-16.4, 16.4].forEach((wx) => {
      const side = new THREE.Mesh(new THREE.BoxGeometry(0.5, 6.4, 25), labWallMat);
      side.position.set(wx, -0.2, -32.2);
      g.add(side);
    });

    // Architectural ceiling ribs
    for (let z = -23; z >= -42; z -= 6) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(32.2, 0.5, 0.6), ribMat);
      rib.position.set(0, 2.6, z);
      g.add(rib);
    }

    // Lab lighting
    const labLight1 = new THREE.PointLight(0x22d3ee, 4.0, 28, 1.4);
    labLight1.position.set(0, 1.8, -32);
    g.add(labLight1);
    const labLight2 = new THREE.PointLight(0x38bdf8, 2.2, 18, 1.6);
    labLight2.position.set(0, 1.5, -22);
    g.add(labLight2);

    // Central Chrono Core (hero multi-ring spinning reactor)
    this.chronoCoreGroup = new THREE.Group();
    this.chronoCoreGroup.position.set(0, -0.2, -36.5);
    const basePed = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.0, 0.6, 24), ribMat);
    basePed.position.y = -2.7;
    this.chronoCoreGroup.add(basePed);

    this.chronoCoreMat = new THREE.MeshStandardMaterial({
      color: 0x0ea5e9,
      emissive: 0xf43f5e, // Red breach until pillars aligned -> cyan stable!
      emissiveIntensity: 1.6,
      roughness: 0.12,
      metalness: 0.85,
    });
    const coreSphere = new THREE.Mesh(new THREE.IcosahedronGeometry(1.15, 1), this.chronoCoreMat);
    this.chronoCoreGroup.add(coreSphere);

    [2.0, 2.55, 3.0].forEach((r, idx) => {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(r, 0.08, 10, 48),
        new THREE.MeshStandardMaterial({
          color: 0x94a3b8,
          emissive: idx === 1 ? 0x22d3ee : 0x0ea5e9,
          emissiveIntensity: 0.9,
          metalness: 0.9,
          roughness: 0.2,
        })
      );
      this.chronoCoreGroup.add(ring);
      this.chronoCoreRings.push(ring);
    });
    g.add(this.chronoCoreGroup);

    // Truth Terminal pedestal in front of Chrono Core
    const termPed = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.3, 0.9), ribMat);
    termPed.position.set(0, -2.55, -32.2);
    g.add(termPed);
    const termScr = new THREE.Mesh(
      new THREE.PlaneGeometry(1.3, 0.7),
      new THREE.MeshBasicMaterial({ map: this._makeSignTexture('CHRONO CORE', 'TERMINAL ACCESS', '#22d3ee') })
    );
    termScr.position.set(0, -2.15, -31.72);
    g.add(termScr);

    // 3 Chrono Emitter Pillars (Puzzle 3: future Echo Vision reveals I, III, II!)
    const pillarPos = [
      { x: -7.5, z: -28.5, num: 'TARGET: I' },
      { x: 0, z: -26.0, num: 'TARGET: III' },
      { x: 7.5, z: -28.5, num: 'TARGET: II' },
    ];
    pillarPos.forEach((pp, i) => {
      const pMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.75, 2.8, 12), ribMat);
      pMesh.position.set(pp.x, -1.8, pp.z);
      g.add(pMesh);

      const ringMat = new THREE.MeshBasicMaterial({ color: 0x94a3b8 });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.08, 8, 24), ringMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(pp.x, -0.35, pp.z);
      g.add(ring);
      this.pillarRings.push({ ring, mat: ringMat });

      const hint = this._makeTextSprite(pp.num, '#22d3ee', 'rgba(6,24,42,0.94)', 1.0);
      hint.position.set(pp.x, 0.75, pp.z);
      hint.visible = false;
      g.add(hint);
      this.futureOnlyObjects.push(hint);
      this.pillarHintLabels.push(hint);
    });

    // Ramp & Lab chamber colliders
    this._addCollider('ramp_w', -4.7, -4.1, -20.2, -11.5);
    this._addCollider('ramp_e', 4.1, 4.7, -20.2, -11.5);
    this._addCollider('lab_w', -16.8, -16.1, -45, -19.8);
    this._addCollider('lab_e', 16.1, 16.8, -45, -19.8);
    this._addCollider('lab_b', -16.8, 16.8, -45.2, -44.2);
    this._addCollider('lab_core', -2.6, 2.6, -39.0, -34.0);
    this.scene.add(g);
  }

  _buildMemories() {
    MEMORY_DATA.forEach((mem) => {
      const group = new THREE.Group();
      group.position.set(mem.pos.x, 1.15, mem.pos.z);

      const shard = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.42, 0),
        new THREE.MeshStandardMaterial({
          color: 0x67e8f9,
          emissive: 0x22d3ee,
          emissiveIntensity: 1.6,
          roughness: 0.12,
          metalness: 0.8,
        })
      );
      group.add(shard);

      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.68, 0.04, 8, 28),
        new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.85 })
      );
      group.add(ring);

      const halo = new THREE.Mesh(
        new THREE.PlaneGeometry(2.2, 2.2),
        new THREE.MeshBasicMaterial({ map: this.texShadow, transparent: true, depthWrite: false, opacity: 0.45 })
      );
      halo.rotation.x = -Math.PI / 2;
      halo.position.y = -1.1;
      group.add(halo);

      this.scene.add(group);
      this.memoryMeshes[mem.id] = { group, shard, ring };
    });
  }

  _buildSkylineRing() {
    // Distant skyscrapers surrounding the city for cinematic depth (never empty void!)
    const ringData = [
      // South behind apartment
      [-34, 28, 10, 26, 10], [-6, 36, 12, 34, 12], [18, 34, 14, 42, 12], [36, 26, 12, 28, 12],
      // East skyline
      [42, 6, 12, 36, 12], [44, -14, 12, 46, 12], [38, -34, 14, 54, 14],
      // West skyline
      [-42, 10, 12, 38, 12], [-44, -12, 14, 48, 12], [-38, -32, 12, 40, 14],
      // North horizon towers framing lab entrance
      [-24, -46, 14, 58, 14], [0, -58, 20, 74, 16], [24, -48, 14, 62, 14],
      // Outer panoramic silhouette ring
      [-72, -62, 18, 86, 18], [-42, -78, 20, 96, 18], [46, -78, 20, 92, 18], [76, -54, 18, 78, 18],
      [-78, 20, 18, 68, 18], [78, 24, 18, 72, 18], [-64, 58, 18, 64, 18], [0, 76, 22, 72, 18], [62, 60, 18, 66, 18],
    ];
    ringData.forEach(([x, z, w, h, d], idx) => {
      const tex = this.texFacade[idx % this.texFacade.length];
      const mat = new THREE.MeshStandardMaterial({
        map: tex,
        emissiveMap: tex,
        emissive: 0xffffff,
        emissiveIntensity: 0.48,
        roughness: 0.35,
        metalness: 0.65,
      });
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      b.position.set(x, h / 2 - 0.1, z);
      this.scene.add(b);

      // Stepped crown + glowing rooftop beacon
      const crown = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.68, 3.2, d * 0.68),
        new THREE.MeshStandardMaterial({ color: 0x162133, roughness: 0.4, metalness: 0.8 })
      );
      crown.position.set(x, h + 1.5, z);
      this.scene.add(crown);

      if (idx % 3 === 0) {
        const beacon = new THREE.Mesh(
          new THREE.SphereGeometry(0.45, 8, 8),
          new THREE.MeshBasicMaterial({ color: idx % 2 === 0 ? 0xf43f5e : 0x22d3ee })
        );
        beacon.position.set(x, h + 3.8, z);
        this.scene.add(beacon);
        this.beaconLights.push(beacon);
      }
    });
  }

  _buildEchoOverlayWorld() {
    // Wireframe holographic ground grid visible only in Echo Vision
    this.echoGrid = new THREE.GridHelper(110, 55, 0x22d3ee, 0x0e7490);
    this.echoGrid.position.y = 0.06;
    this.echoGrid.material.transparent = true;
    this.echoGrid.material.opacity = 0.52;
    this.echoGrid.visible = false;
    this.scene.add(this.echoGrid);
    this.futureOnlyObjects.push(this.echoGrid);

    // 6 translucent ghostly Echo Silhouettes (citizens frozen 10 minutes out of phase)
    const ghostPositions = [
      { x: -16.5, z: 14.5, rot: 0.4 },
      { x: -4.2, z: 4.5, rot: Math.PI * 0.48 },
      { x: 5.5, z: 6.2, rot: -0.9 },
      { x: -18, z: -2.5, rot: -Math.PI * 0.5 },
      { x: 0, z: -6.5, rot: Math.PI },
      { x: 3.2, z: -26.5, rot: Math.PI * 0.8 },
    ];
    const ghostMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.42,
      wireframe: false,
      depthWrite: false,
    });
    ghostPositions.forEach((gp, idx) => {
      const s = new THREE.Group();
      const gy = groundHeightAt(gp.x, gp.z);
      s.position.set(gp.x, gy, gp.z);
      s.rotation.y = gp.rot;

      const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 0.9, 6, 10), ghostMat);
      body.position.y = 0.95;
      s.add(body);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 10), ghostMat);
      head.position.y = 1.68;
      s.add(head);
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.55, 0.03, 6, 20),
        new THREE.MeshBasicMaterial({ color: 0x67e8f9, transparent: true, opacity: 0.65 })
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.06;
      s.add(ring);

      s.visible = false;
      this.scene.add(s);
      this.futureOnlyObjects.push(s);
      this.echoSilhouettes.push({ group: s, baseY: gy, phase: idx * 1.1 });
    });
  }

  _buildWeatherParticles() {
    // Rain streaks
    const rainCount = this.quality === 'high' ? 950 : this.quality === 'medium' ? 580 : 260;
    const pos = new Float32Array(rainCount * 6);
    for (let i = 0; i < rainCount; i++) {
      const rx = (Math.random() - 0.5) * 90;
      const ry = Math.random() * 30;
      const rz = (Math.random() - 0.5) * 90;
      pos[i * 6 + 0] = rx;
      pos[i * 6 + 1] = ry;
      pos[i * 6 + 2] = rz;
      pos[i * 6 + 3] = rx;
      pos[i * 6 + 4] = ry - 1.1;
      pos[i * 6 + 5] = rz;
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const rainMat = new THREE.LineBasicMaterial({ color: 0x93c5fd, transparent: true, opacity: 0.34 });
    this.rain = new THREE.LineSegments(rainGeo, rainMat);
    this.rain.frustumCulled = false;
    this.scene.add(this.rain);

    // Subtle floating atmospheric dust / chrono embers
    const dCount = 160;
    const dPos = new Float32Array(dCount * 3);
    for (let i = 0; i < dCount; i++) {
      dPos[i * 3 + 0] = (Math.random() - 0.5) * 70;
      dPos[i * 3 + 1] = 0.5 + Math.random() * 14;
      dPos[i * 3 + 2] = (Math.random() - 0.5) * 70;
    }
    const dGeo = new THREE.BufferGeometry();
    dGeo.setAttribute('position', new THREE.BufferAttribute(dPos, 3));
    const dMat = new THREE.PointsMaterial({ color: 0x67e8f9, size: 0.14, transparent: true, opacity: 0.55 });
    this.dust = new THREE.Points(dGeo, dMat);
    this.scene.add(this.dust);
  }

  _buildWaypointBeacon() {
    const g = new THREE.Group();
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.45, 9, 12, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0x22d3ee,
        transparent: true,
        opacity: 0.24,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    beam.position.y = 4.5;
    g.add(beam);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.95, 0.06, 8, 28),
      new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.78 })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.15;
    g.add(ring);

    this.waypointBeacon = g;
    this.scene.add(g);
  }

  syncState(state, isEcho, dt, elapsed) {
    // Subtle day/night lighting blend + Echo Vision future shift
    const dayWave = Math.sin(state.timeOfDay * Math.PI * 2);
    const duskMix = THREE.MathUtils.clamp(dayWave * 0.5 + 0.5, 0, 1);

    if (isEcho) {
      _fogColor.setHex(0x051c2e);
      this.scene.background.lerp(_fogColor, dt * 6);
      this.scene.fog.color.copy(this.scene.background);
      this.scene.fog.density = THREE.MathUtils.lerp(this.scene.fog.density, 0.022, dt * 5);
      this.hemiLight.color.setHex(0x38bdf8);
      this.hemiLight.groundColor.setHex(0x062033);
      this.sunLight.color.setHex(0x67e8f9);
      this.sunLight.intensity = 1.05;
    } else {
      _color.setHex(0x0b1220).lerp(new THREE.Color(0x1f2e47), duskMix * 0.55);
      this.scene.background.lerp(_color, dt * 4);
      this.scene.fog.color.copy(this.scene.background);
      this.scene.fog.density = THREE.MathUtils.lerp(this.scene.fog.density, 0.014, dt * 4);
      this.hemiLight.color.setHex(0x5ea2d8);
      this.hemiLight.groundColor.setHex(0x162032);
      this.sunLight.color.setHex(0xffe0b2);
      this.sunLight.intensity = 1.15 + duskMix * 0.45;
    }

    // Show/hide future-only simulated objects
    for (const obj of this.futureOnlyObjects) {
      obj.visible = isEcho;
    }

    // Power Station relays + city street lights
    this.relayOrbs.forEach((mat, i) => {
      const on = state.powerRestored ? POWER_SOLUTION[i] : state.relays[i];
      mat.emissive.setHex(on ? 0x22d3ee : 0xf43f5e);
      mat.emissiveIntensity = on ? 1.8 : 0.7;
    });
    this.conduitMaterials.forEach((mat) => {
      mat.emissive.setHex(state.powerRestored ? 0x22d3ee : 0xf43f5e);
      mat.emissiveIntensity = state.powerRestored ? 1.25 : 0.45;
    });
    this.streetLights.forEach((pl) => {
      pl.intensity = state.powerRestored ? 4.4 : 1.5;
    });
    this.streetLampEmissives.forEach((mat, idx) => {
      mat.emissiveIntensity = state.powerRestored ? 1.9 : (idx % 2 === 0 ? 0.9 : 0.15);
    });

    // Security Gate (slides open smoothly once power is restored)
    const targetGateX = state.powerRestored ? 4.0 : 2.1;
    this.gateLeft.position.x = THREE.MathUtils.damp(this.gateLeft.position.x, -targetGateX, 3.5, dt);
    this.gateRight.position.x = THREE.MathUtils.damp(this.gateRight.position.x, targetGateX, 3.5, dt);
    this.gateCollider.enabled = !state.powerRestored;
    this.gateStatusMat.emissive.setHex(state.powerRestored ? 0x22d3ee : 0xf43f5e);
    if (this.gateFutureGhost) {
      this.gateFutureGhost.visible = isEcho && !state.powerRestored;
    }
    if (this.gateWarnSign) {
      this.gateWarnSign.visible = isEcho && !state.powerRestored;
    }

    // Hidden Alley Shutter (slides upward when opened)
    const targetShutterY = state.shutterOpen ? 6.0 : 2.1;
    this.shutterMesh.position.y = THREE.MathUtils.damp(this.shutterMesh.position.y, targetShutterY, 4.0, dt);
    this.shutterCollider.enabled = !state.shutterOpen;
    if (this.shutterFutureGhost) {
      this.shutterFutureGhost.visible = isEcho && !state.shutterOpen;
    }

    // Memory fragments bobbing & collection visibility
    Object.entries(this.memoryMeshes).forEach(([id, entry], idx) => {
      const collected = state.memories.includes(id);
      entry.group.visible = !collected;
      if (!collected) {
        entry.group.position.y = 1.15 + Math.sin(elapsed * 2.4 + idx) * 0.18;
        entry.shard.rotation.y += dt * 1.4;
        entry.ring.rotation.x = elapsed * 1.1 + idx;
        entry.ring.rotation.y = elapsed * 0.8;
      }
    });

    // Chrono Core & Pillar rings
    this.chronoCoreMat.emissive.setHex(state.chronoSolved ? 0x22d3ee : 0xf43f5e);
    this.chronoCoreRings.forEach((ring, i) => {
      const speed = state.chronoSolved ? 1.4 : 0.65;
      ring.rotation.x += dt * speed * (i % 2 === 0 ? 1 : -0.8);
      ring.rotation.y += dt * speed * 0.7;
    });
    this.pillarRings.forEach((p, i) => {
      const matched = state.pillars[i] === CHRONO_SOLUTION[i];
      p.mat.color.setHex(state.chronoSolved || (isEcho && matched) ? 0x22d3ee : (state.pillars[i] === 0 ? 0x94a3b8 : state.pillars[i] === 1 ? 0xf59e0b : 0xa855f7));
      p.ring.rotation.z += dt * 1.2;
    });

    // Echo ghost silhouettes gently hover
    if (isEcho) {
      this.echoSilhouettes.forEach((s) => {
        s.group.position.y = s.baseY + Math.sin(elapsed * 2.0 + s.phase) * 0.08;
      });
    }

    // Billboards slight vertical hover
    this.holoPlanes.forEach((h) => {
      h.mesh.position.y = h.baseY + Math.sin(elapsed * 1.1 + h.phase) * 0.15;
    });

    // Animate rain falling
    if (this.rain) {
      const attr = this.rain.geometry.attributes.position;
      const arr = attr.array;
      const fallSpeed = isEcho ? 4.5 : 22; // Time slows inside Echo Vision!
      for (let i = 0; i < arr.length; i += 6) {
        arr[i + 1] -= fallSpeed * dt;
        arr[i + 4] -= fallSpeed * dt;
        if (arr[i + 1] < 0) {
          const ny = 24 + Math.random() * 8;
          arr[i + 1] = ny;
          arr[i + 4] = ny - 1.1;
        }
      }
      attr.needsUpdate = true;
    }
    if (this.dust) {
      this.dust.rotation.y += dt * (isEcho ? 0.08 : 0.02);
    }

    // Rooftop warning beacons subtle blink
    this.beaconLights.forEach((b, i) => {
      const on = Math.sin(elapsed * 2.4 + i) > 0;
      b.scale.setScalar(on ? 1.2 : 0.7);
    });
  }

  updateWaypoint(targetPos, visible, elapsed) {
    this.waypointBeacon.visible = visible;
    if (visible && targetPos) {
      const gy = groundHeightAt(targetPos.x, targetPos.z);
      this.waypointBeacon.position.set(targetPos.x, gy, targetPos.z);
      this.waypointBeacon.children[1].scale.setScalar(1 + Math.sin(elapsed * 3.0) * 0.12);
    }
  }
}

/* ==========================================================================
   8. PLAYER CONTROLLER (Third-Person Composite Avatar + Physics + Collisions)
   ========================================================================== */
function createHumanoidAvatar(coatColor = 0x1e293b, accentColor = 0x22d3ee) {
  const root = new THREE.Group();

  // Contact shadow disc
  const shadowTex = createCanvasTexture(64, 64, (ctx, w, h) => {
    const gr = ctx.createRadialGradient(w / 2, h / 2, 4, w / 2, h / 2, w / 2);
    gr.addColorStop(0, 'rgba(0,0,0,0.6)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gr;
    ctx.fillRect(0, 0, w, h);
  });
  const sh = new THREE.Mesh(
    new THREE.PlaneGeometry(1.1, 1.1),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.7 })
  );
  sh.rotation.x = -Math.PI / 2;
  sh.position.y = 0.03;
  root.add(sh);

  const body = new THREE.Group();
  root.add(body);

  const coatMat = new THREE.MeshStandardMaterial({ color: coatColor, roughness: 0.62, metalness: 0.25 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.75, metalness: 0.2 });
  const accentMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    emissive: accentColor,
    emissiveIntensity: 1.5,
    roughness: 0.2,
    metalness: 0.7,
  });

  // Torso jacket
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.72, 0.34), coatMat);
  torso.position.y = 1.18;
  torso.castShadow = true;
  body.add(torso);

  // Backpack Chrono-Emitter
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.48, 0.18), darkMat);
  pack.position.set(0, 1.2, -0.22);
  body.add(pack);
  const core = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.03, 8, 16), accentMat);
  core.position.set(0, 1.22, -0.32);
  body.add(core);

  // Head + glowing visor band
  const head = new THREE.Mesh(
    new THREE.BoxGeometry(0.34, 0.36, 0.34),
    new THREE.MeshStandardMaterial({ color: 0xe2c7b0, roughness: 0.78 })
  );
  head.position.y = 1.76;
  head.castShadow = true;
  body.add(head);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.1, 0.16), accentMat);
  visor.position.set(0, 1.78, 0.13);
  body.add(visor);

  // Articulated arms & legs
  const makeLimb = (w, h, d, mat, px, py) => {
    const pivot = new THREE.Group();
    pivot.position.set(px, py, 0);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.y = -h / 2;
    mesh.castShadow = true;
    pivot.add(mesh);
    body.add(pivot);
    return pivot;
  };
  const armL = makeLimb(0.17, 0.62, 0.17, coatMat, -0.38, 1.48);
  const armR = makeLimb(0.17, 0.62, 0.17, coatMat, 0.38, 1.48);
  const legL = makeLimb(0.2, 0.78, 0.22, darkMat, -0.15, 0.82);
  const legR = makeLimb(0.2, 0.78, 0.22, darkMat, 0.15, 0.82);

  return { root, body, armL, armR, legL, legR, accentMat };
}

class PlayerController {
  constructor(scene, world, audio) {
    this.world = world;
    this.audio = audio;
    this.avatar = createHumanoidAvatar(0x1e293b, 0x22d3ee);
    this.pos = new THREE.Vector3(-18, 0.25, 21.8);
    this.vel = new THREE.Vector3();
    this.yaw = 0;
    this.grounded = true;
    this.radius = 0.48;
    this.stride = 0;
    this.isRunning = false;
    this.isMoving = false;
    this.keys = {};
    this.joyInput = { x: 0, y: 0 };
    this.touchSprint = false;
    this.jumpQueued = false;

    this.avatar.root.position.copy(this.pos);
    scene.add(this.avatar.root);
  }

  teleport(x, y, z, yaw) {
    this.pos.set(x, y, z);
    this.vel.set(0, 0, 0);
    if (typeof yaw === 'number') this.yaw = yaw;
    this.avatar.root.position.copy(this.pos);
    this.avatar.root.rotation.y = this.yaw;
  }

  update(dt, camYaw, active) {
    if (!active) return;

    let ix = this.joyInput.x;
    let iz = this.joyInput.y;
    if (this.keys['KeyW'] || this.keys['ArrowUp']) iz += 1;
    if (this.keys['KeyS'] || this.keys['ArrowDown']) iz -= 1;
    if (this.keys['KeyA'] || this.keys['ArrowLeft']) ix -= 1;
    if (this.keys['KeyD'] || this.keys['ArrowRight']) ix += 1;

    const len = Math.hypot(ix, iz);
    if (len > 1) {
      ix /= len;
      iz /= len;
    }

    const running = Boolean(this.keys['ShiftLeft'] || this.keys['ShiftRight'] || this.touchSprint);
    this.isRunning = running && len > 0.1;
    this.isMoving = len > 0.1;
    const speed = running ? 9.2 : 5.2;

    // Movement vector relative to camera horizontal yaw
    const sinY = Math.sin(camYaw);
    const cosY = Math.cos(camYaw);
    const wishX = (-sinY * iz + cosY * ix) * speed;
    const wishZ = (-cosY * iz - sinY * ix) * speed;

    this.vel.x = THREE.MathUtils.damp(this.vel.x, wishX, 12, dt);
    this.vel.z = THREE.MathUtils.damp(this.vel.z, wishZ, 12, dt);

    // Jump & gravity
    if (this.jumpQueued && this.grounded) {
      this.vel.y = 7.6;
      this.grounded = false;
    }
    this.jumpQueued = false;
    this.vel.y -= 19.8 * dt;

    // Axis-separated collision resolution with smooth wall sliding
    this.pos.x += this.vel.x * dt;
    this._resolveCollisions('x');
    this.pos.z += this.vel.z * dt;
    this._resolveCollisions('z');

    // Vertical ground heightmap follow (supports apartment deck, ramp, lab floor)
    this.pos.y += this.vel.y * dt;
    const gh = groundHeightAt(this.pos.x, this.pos.z);
    if (this.pos.y <= gh) {
      this.pos.y = gh;
      this.vel.y = 0;
      this.grounded = true;
    } else if (this.pos.y - gh < 0.28 && this.vel.y <= 0 && this.grounded) {
      // Stick smoothly going down the ramp
      this.pos.y = gh;
      this.vel.y = 0;
    }

    // Rotate avatar toward movement velocity
    const horizSpeed = Math.hypot(this.vel.x, this.vel.z);
    if (horizSpeed > 0.35) {
      const targetYaw = Math.atan2(this.vel.x, this.vel.z);
      let diff = targetYaw - this.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.yaw += diff * Math.min(1, dt * 11);
    }

    // Animate limbs
    if (horizSpeed > 0.35 && this.grounded) {
      this.stride += dt * horizSpeed * 2.3;
      const swing = Math.sin(this.stride) * (running ? 0.85 : 0.55);
      this.avatar.legL.rotation.x = swing;
      this.avatar.legR.rotation.x = -swing;
      this.avatar.armL.rotation.x = -swing * 0.7;
      this.avatar.armR.rotation.x = swing * 0.7;
      this.audio.playFootstep(running, this.pos.y < -0.5);
    } else {
      this.avatar.legL.rotation.x = THREE.MathUtils.damp(this.avatar.legL.rotation.x, 0, 10, dt);
      this.avatar.legR.rotation.x = THREE.MathUtils.damp(this.avatar.legR.rotation.x, 0, 10, dt);
      this.avatar.armL.rotation.x = THREE.MathUtils.damp(this.avatar.armL.rotation.x, 0, 10, dt);
      this.avatar.armR.rotation.x = THREE.MathUtils.damp(this.avatar.armR.rotation.x, 0, 10, dt);
    }

    this.avatar.root.position.copy(this.pos);
    this.avatar.root.rotation.y = this.yaw;
  }

  _resolveCollisions(axis) {
    const r = this.radius;
    for (const c of this.world.colliders) {
      if (!c.enabled) continue;
      if (
        this.pos.x + r > c.minX &&
        this.pos.x - r < c.maxX &&
        this.pos.z + r > c.minZ &&
        this.pos.z - r < c.maxZ
      ) {
        if (axis === 'x') {
          const leftPen = this.pos.x + r - c.minX;
          const rightPen = c.maxX - (this.pos.x - r);
          this.pos.x = leftPen < rightPen ? c.minX - r : c.maxX + r;
          this.vel.x = 0;
        } else {
          const topPen = this.pos.z + r - c.minZ;
          const botPen = c.maxZ - (this.pos.z - r);
          this.pos.z = topPen < botPen ? c.minZ - r : c.maxZ + r;
          this.vel.z = 0;
        }
      }
    }
  }
}

/* ==========================================================================
   9. CAMERA CONTROLLER (Smooth Third-Person Follow + Cinematic Menu Orbit)
   ========================================================================== */
class CameraController {
  constructor(camera, settings) {
    this.camera = camera;
    this.settings = settings;
    this.yaw = Math.PI;
    this.pitch = 0.28;
    this.distance = 6.4;
    this.currentPos = new THREE.Vector3(0, 8, 28);
    this.lookTarget = new THREE.Vector3(0, 2, 0);
    this.dragging = false;
    this.lastPointer = { x: 0, y: 0 };
  }

  rotate(dx, dy, isTouch = false) {
    const sens = (isTouch ? this.settings.camSens : this.settings.mouseSens) * 0.0042;
    this.yaw -= dx * sens;
    this.pitch = THREE.MathUtils.clamp(this.pitch + dy * sens, -0.18, 1.05);
  }

  updateMenuOrbit(elapsed, dt) {
    const radius = 34;
    const angle = elapsed * 0.09 + 0.5;
    _v1.set(Math.sin(angle) * radius, 13 + Math.sin(elapsed * 0.22) * 2.5, Math.cos(angle) * radius - 4);
    this.currentPos.lerp(_v1, Math.min(1, dt * 1.5));
    this.lookTarget.lerp(_v2.set(0, 3.5, -2), Math.min(1, dt * 1.5));
    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.lookTarget);
  }

  updateFollow(player, isEcho, dt) {
    const dist = player.isRunning ? this.distance + 0.7 : this.distance;
    const targetFov = isEcho ? 68 : (player.isRunning ? 65 : 60);
    this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 6, dt);
    this.camera.updateProjectionMatrix();

    _v1.set(player.pos.x, player.pos.y + 1.75, player.pos.z);
    const cp = Math.cos(this.pitch);
    _v2.set(
      _v1.x + Math.sin(this.yaw) * cp * dist,
      _v1.y + Math.sin(this.pitch) * dist + 0.45,
      _v1.z + Math.cos(this.yaw) * cp * dist
    );

    // Prevent camera sinking under apartment/lab floor or ceiling
    const minY = groundHeightAt(_v2.x, _v2.z) + 0.55;
    if (_v2.y < minY) _v2.y = minY;
    if (player.pos.y < -1.0 && _v2.y > 2.4) _v2.y = 2.4;

    this.currentPos.x = THREE.MathUtils.damp(this.currentPos.x, _v2.x, 9, dt);
    this.currentPos.y = THREE.MathUtils.damp(this.currentPos.y, _v2.y, 9, dt);
    this.currentPos.z = THREE.MathUtils.damp(this.currentPos.z, _v2.z, 9, dt);

    this.lookTarget.x = THREE.MathUtils.damp(this.lookTarget.x, _v1.x, 12, dt);
    this.lookTarget.y = THREE.MathUtils.damp(this.lookTarget.y, _v1.y, 12, dt);
    this.lookTarget.z = THREE.MathUtils.damp(this.lookTarget.z, _v1.z, 12, dt);

    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.lookTarget);
  }
}

/* ==========================================================================
   10. ECHO VISION SYSTEM (Wave Pulse, Energy, Future Transition)
   ========================================================================== */
class EchoVisionSystem {
  constructor(scene, timeline, audio, ui) {
    this.timeline = timeline;
    this.audio = audio;
    this.ui = ui;
    this.active = false;
    this.energy = 100;
    this.waveProgress = 1;

    this.waveMesh = new THREE.Mesh(
      new THREE.SphereGeometry(1, 24, 18),
      new THREE.MeshBasicMaterial({
        color: 0x22d3ee,
        transparent: true,
        opacity: 0,
        wireframe: true,
        depthWrite: false,
      })
    );
    this.waveMesh.visible = false;
    scene.add(this.waveMesh);
  }

  toggle(originPos, onToggleCallback) {
    if (!this.active && this.energy < 12) {
      this.audio.playError();
      this.ui.showToast('Echo Energy recharging…', 'amber');
      return false;
    }
    this.active = !this.active;
    this.timeline.isFuture = this.active;
    this.waveProgress = 0;
    this.waveMesh.position.copy(originPos);
    this.waveMesh.visible = true;
    this.audio.setEchoAudio(this.active);
    this.ui.setEchoVisual(this.active);
    if (onToggleCallback) onToggleCallback(this.active);
    return true;
  }

  update(dt, originPos) {
    if (this.active) {
      this.energy = Math.max(0, this.energy - dt * 5.2);
      if (this.energy <= 0.1) {
        this.active = false;
        this.timeline.isFuture = false;
        this.audio.setEchoAudio(false);
        this.ui.setEchoVisual(false);
        this.ui.showToast('Echo Vision depleted — returned to the Present.', 'amber');
      }
    } else {
      this.energy = Math.min(100, this.energy + dt * 11.5);
    }

    if (this.waveProgress < 1) {
      this.waveProgress = Math.min(1, this.waveProgress + dt * 1.9);
      const radius = 0.8 + this.waveProgress * 46;
      this.waveMesh.scale.setScalar(radius);
      this.waveMesh.material.opacity = (1 - this.waveProgress) * 0.42;
      if (this.waveProgress >= 1) this.waveMesh.visible = false;
    } else if (this.active) {
      this.waveMesh.position.copy(originPos);
    }
  }
}

/* ==========================================================================
   11. MULTIPLAYER MANAGER (Real WebRTC PeerJS — Up to 4 Players Co-op)
   ========================================================================== */
class MultiplayerManager {
  constructor(scene, onRemoteEvent, onRosterChange) {
    this.scene = scene;
    this.onRemoteEvent = onRemoteEvent;
    this.onRosterChange = onRosterChange;
    this.peer = null;
    this.conns = new Map(); // peerId -> DataConnection
    this.hostConn = null;
    this.isHost = false;
    this.connected = false;
    this.roomCode = '';
    this.localId = '';
    this.localName = 'Traveler';
    this.roster = []; // [{ id, name, color, isHost }]
    this.remoteAvatars = new Map(); // id -> { avatar, targetPos, targetYaw }
    this.lastSendTime = 0;
  }

  _genCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let out = '';
    for (let i = 0; i < 4; i++) out += chars[Math.floor(Math.random() * chars.length)];
    return `NOVA-${out}`;
  }

  async _loadPeerLib() {
    const mod = await import('https://esm.sh/peerjs@1.5.4');
    return mod.Peer || mod.default;
  }

  async createRoom(displayName, worldStateSnapshot, onStatus) {
    this.leave();
    this.localName = (displayName || 'Host').trim().slice(0, 16) || 'Host';
    onStatus('Loading WebRTC module…', 'info');
    let Peer;
    try {
      Peer = await this._loadPeerLib();
    } catch {
      throw new Error('Could not load PeerJS networking library (check your internet connection).');
    }

    const code = this._genCode();
    const peerId = `${ROOM_PREFIX}${code}`;

    return new Promise((resolve, reject) => {
      let settled = false;
      const peer = new Peer(peerId, { debug: 0 });
      this.peer = peer;

      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          this.leave();
          reject(new Error('Signaling server timed out. Check network/firewall settings.'));
        }
      }, 12000);

      peer.on('open', (id) => {
        settled = true;
        clearTimeout(timer);
        this.localId = id;
        this.roomCode = code;
        this.isHost = true;
        this.connected = true;
        this.roster = [{ id, name: this.localName, color: PLAYER_COLORS[0], isHost: true }];
        this.onRosterChange(this.roster);
        onStatus(`Room ${code} created. Share the code with up to 3 friends.`, 'success');
        resolve(code);
      });

      peer.on('error', (err) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          this.leave();
          reject(new Error(`Multiplayer error: ${err.type || err.message}`));
        }
      });

      peer.on('connection', (conn) => {
        if (this.roster.length >= MAX_PLAYERS) {
          conn.on('open', () => {
            conn.send({ type: 'room:full' });
            setTimeout(() => conn.close(), 200);
          });
          return;
        }
        conn.on('open', () => {
          this.conns.set(conn.peer, conn);
        });
        conn.on('data', (msg) => {
          this._handleHostMessage(conn, msg, worldStateSnapshot());
        });
        conn.on('close', () => {
          this._removePeer(conn.peer);
          this._broadcastRoster();
        });
      });
    });
  }

  async joinRoom(rawCode, displayName, onStatus) {
    this.leave();
    const code = (rawCode || '').trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
    if (!code || code.length < 4) {
      throw new Error('Enter a valid room code (example: NOVA-AB12).');
    }
    this.localName = (displayName || 'Traveler').trim().slice(0, 16) || 'Traveler';
    onStatus('Connecting to host…', 'info');

    let Peer;
    try {
      Peer = await this._loadPeerLib();
    } catch {
      throw new Error('Could not load PeerJS networking library.');
    }

    return new Promise((resolve, reject) => {
      let settled = false;
      const peer = new Peer(undefined, { debug: 0 });
      this.peer = peer;

      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          this.leave();
          reject(new Error('Could not reach room host. Verify the room code and try again.'));
        }
      }, 12000);

      peer.on('open', (id) => {
        this.localId = id;
        const hostId = `${ROOM_PREFIX}${code}`;
        const conn = peer.connect(hostId, { reliable: true });
        this.hostConn = conn;

        conn.on('open', () => {
          conn.send({ type: 'hello', name: this.localName });
        });

        conn.on('data', (msg) => {
          if (msg.type === 'room:full') {
            settled = true;
            clearTimeout(timer);
            this.leave();
            reject(new Error('Room is full (maximum 4 players).'));
            return;
          }
          if (msg.type === 'welcome') {
            settled = true;
            clearTimeout(timer);
            this.roomCode = code;
            this.isHost = false;
            this.connected = true;
            this.roster = msg.roster || [];
            this.onRosterChange(this.roster);
            if (msg.snapshot) this.onRemoteEvent({ type: 'world:snapshot', snapshot: msg.snapshot });
            onStatus(`Joined room ${code}!`, 'success');
            resolve(code);
            return;
          }
          this._handleClientMessage(msg);
        });

        conn.on('close', () => {
          if (this.connected) {
            this.onRemoteEvent({ type: 'mp:disconnected', reason: 'Host disconnected from the room.' });
            this.leave();
          }
        });
      });

      peer.on('error', (err) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          this.leave();
          reject(new Error(`Unable to join room: ${err.type || err.message}`));
        }
      });
    });
  }

  _handleHostMessage(conn, msg, snapshot) {
    if (msg.type === 'hello') {
      const color = PLAYER_COLORS[this.roster.length % PLAYER_COLORS.length];
      if (!this.roster.find((p) => p.id === conn.peer)) {
        this.roster.push({ id: conn.peer, name: String(msg.name || 'Player').slice(0, 16), color, isHost: false });
      }
      conn.send({ type: 'welcome', roster: this.roster, snapshot });
      this._broadcastRoster();
      return;
    }
    if (msg.type === 'player:state') {
      this._updateRemoteAvatar(conn.peer, msg);
      this._broadcast({ ...msg, id: conn.peer }, conn.peer);
      return;
    }
    if (msg.type === 'world:event') {
      // Host applies authoritatively and broadcasts to everyone
      this.onRemoteEvent(msg);
      this._broadcast(msg, conn.peer);
    }
  }

  _handleClientMessage(msg) {
    if (msg.type === 'roster') {
      this.roster = msg.roster || [];
      this.onRosterChange(this.roster);
      this._pruneAvatars();
      return;
    }
    if (msg.type === 'player:state') {
      this._updateRemoteAvatar(msg.id, msg);
      return;
    }
    if (msg.type === 'world:event' || msg.type === 'world:snapshot') {
      this.onRemoteEvent(msg);
    }
  }

  _broadcast(msg, excludeId = null) {
    if (this.isHost) {
      this.conns.forEach((conn, id) => {
        if (id !== excludeId && conn.open) conn.send(msg);
      });
    } else if (this.hostConn && this.hostConn.open) {
      this.hostConn.send(msg);
    }
  }

  _broadcastRoster() {
    this.onRosterChange(this.roster);
    this._pruneAvatars();
    this._broadcast({ type: 'roster', roster: this.roster });
  }

  sendPlayerState(player, isEcho) {
    if (!this.connected) return;
    const now = performance.now();
    if (now - this.lastSendTime < 65) return; // ~15 Hz
    this.lastSendTime = now;
    this._broadcast({
      type: 'player:state',
      id: this.localId,
      x: +player.pos.x.toFixed(2),
      y: +player.pos.y.toFixed(2),
      z: +player.pos.z.toFixed(2),
      yaw: +player.yaw.toFixed(2),
      moving: player.isMoving,
      echo: isEcho,
    });
  }

  sendWorldEvent(eventName, payload) {
    if (!this.connected) return;
    this._broadcast({ type: 'world:event', event: eventName, payload });
  }

  _updateRemoteAvatar(id, data) {
    if (!id || id === this.localId) return;
    let entry = this.remoteAvatars.get(id);
    if (!entry) {
      const info = this.roster.find((p) => p.id === id);
      const color = info ? info.color : 0x22d3ee;
      const avatar = createHumanoidAvatar(0x334155, color);
      // Floating name tag
      const label = document.createElement('canvas');
      label.width = 256;
      label.height = 56;
      const ctx = label.getContext('2d');
      ctx.fillStyle = 'rgba(7,11,20,0.85)';
      ctx.fillRect(8, 8, 240, 40);
      ctx.fillStyle = '#' + color.toString(16).padStart(6, '0');
      ctx.font = '700 22px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(info ? info.name : 'PLAYER', 128, 35);
      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(label), transparent: true, depthWrite: false })
      );
      sp.scale.set(2.1, 0.45, 1);
      sp.position.y = 2.35;
      avatar.root.add(sp);
      this.scene.add(avatar.root);
      entry = {
        avatar,
        targetPos: new THREE.Vector3(data.x, data.y, data.z),
        targetYaw: data.yaw || 0,
        moving: Boolean(data.moving),
        phase: Math.random() * 6,
      };
      avatar.root.position.copy(entry.targetPos);
      this.remoteAvatars.set(id, entry);
    } else {
      entry.targetPos.set(data.x, data.y, data.z);
      entry.targetYaw = data.yaw || 0;
      entry.moving = Boolean(data.moving);
    }
  }

  _removePeer(id) {
    this.conns.delete(id);
    this.roster = this.roster.filter((p) => p.id !== id);
    const entry = this.remoteAvatars.get(id);
    if (entry) {
      this.scene.remove(entry.avatar.root);
      this.remoteAvatars.delete(id);
    }
  }

  _pruneAvatars() {
    const alive = new Set(this.roster.map((r) => r.id));
    this.remoteAvatars.forEach((entry, id) => {
      if (!alive.has(id)) {
        this.scene.remove(entry.avatar.root);
        this.remoteAvatars.delete(id);
      }
    });
  }

  updateAvatars(dt) {
    this.remoteAvatars.forEach((entry) => {
      const r = entry.avatar.root;
      r.position.x = THREE.MathUtils.damp(r.position.x, entry.targetPos.x, 10, dt);
      r.position.y = THREE.MathUtils.damp(r.position.y, entry.targetPos.y, 10, dt);
      r.position.z = THREE.MathUtils.damp(r.position.z, entry.targetPos.z, 10, dt);
      r.rotation.y = THREE.MathUtils.damp(r.rotation.y, entry.targetYaw, 10, dt);
      if (entry.moving) {
        entry.phase += dt * 8;
        const s = Math.sin(entry.phase) * 0.55;
        entry.avatar.legL.rotation.x = s;
        entry.avatar.legR.rotation.x = -s;
        entry.avatar.armL.rotation.x = -s * 0.7;
        entry.avatar.armR.rotation.x = s * 0.7;
      } else {
        entry.avatar.legL.rotation.x = THREE.MathUtils.damp(entry.avatar.legL.rotation.x, 0, 10, dt);
        entry.avatar.legR.rotation.x = THREE.MathUtils.damp(entry.avatar.legR.rotation.x, 0, 10, dt);
      }
    });
  }

  leave() {
    if (this.peer) {
      try { this.peer.destroy(); } catch { /* ignore */ }
      this.peer = null;
    }
    this.conns.forEach((c) => { try { c.close(); } catch { /* ignore */ } });
    this.conns.clear();
    if (this.hostConn) { try { this.hostConn.close(); } catch { /* ignore */ } this.hostConn = null; }
    this.remoteAvatars.forEach((entry) => this.scene.remove(entry.avatar.root));
    this.remoteAvatars.clear();
    this.connected = false;
    this.isHost = false;
    this.roomCode = '';
    this.roster = [];
    this.onRosterChange([]);
  }
}

/* ==========================================================================
   12. UI MANAGER
   ========================================================================== */
class UIManager {
  constructor() {
    this.el = {
      loading: document.getElementById('loading-screen'),
      loadingBar: document.getElementById('loading-bar'),
      loadingStatus: document.getElementById('loading-status'),
      mainMenu: document.getElementById('main-menu'),
      hud: document.getElementById('hud'),
      echoOverlay: document.getElementById('echo-overlay'),
      echoFlash: document.getElementById('echo-flash'),
      btnContinue: document.getElementById('btn-continue'),
      continueMeta: document.getElementById('continue-meta'),
      hudMissionTitle: document.getElementById('hud-mission-title'),
      hudObjective: document.getElementById('hud-objective'),
      hudDistance: document.getElementById('hud-distance'),
      hudTimelineLabel: document.getElementById('hud-timeline-label'),
      hudTimelineMeta: document.getElementById('hud-timeline-meta'),
      hudEchoPct: document.getElementById('hud-echo-pct'),
      hudEchoFill: document.getElementById('hud-echo-fill'),
      hudEchoBtn: document.getElementById('btn-hud-echo'),
      hudMpBtn: document.getElementById('btn-hud-mp'),
      interactPrompt: document.getElementById('interact-prompt'),
      interactText: document.getElementById('interact-text'),
      toastBar: document.getElementById('toast-bar'),
      dock: document.getElementById('control-dock'),
      dockToggle: document.getElementById('btn-dock-toggle'),
      mobileControls: document.getElementById('mobile-controls'),
      pauseMenu: document.getElementById('pause-menu'),
      pauseMeta: document.getElementById('pause-mission-meta'),
      settingsMenu: document.getElementById('settings-menu'),
      creditsMenu: document.getElementById('credits-menu'),
      mpMenu: document.getElementById('mp-menu'),
      mpStatus: document.getElementById('mp-status-box'),
      mpLobby: document.getElementById('mp-lobby-controls'),
      mpActive: document.getElementById('mp-active-room'),
      mpRoomCode: document.getElementById('mp-room-code'),
      mpCount: document.getElementById('mp-player-count'),
      mpList: document.getElementById('mp-player-list'),
      mpMenuMeta: document.getElementById('mp-menu-meta'),
      storyModal: document.getElementById('story-modal'),
      storySpeaker: document.getElementById('story-speaker'),
      storyTitle: document.getElementById('story-title'),
      storyBody: document.getElementById('story-body'),
      puzzleModal: document.getElementById('puzzle-modal'),
      puzzleKicker: document.getElementById('puzzle-kicker'),
      puzzleTitle: document.getElementById('puzzle-title'),
      puzzleDesc: document.getElementById('puzzle-desc'),
      puzzleContent: document.getElementById('puzzle-content'),
      puzzleFeedback: document.getElementById('puzzle-feedback'),
      puzzleHint: document.getElementById('puzzle-hint'),
      confirmNew: document.getElementById('confirm-new-modal'),
      ending: document.getElementById('ending-screen'),
      errorBanner: document.getElementById('error-banner'),
      errorMsg: document.getElementById('error-message'),
    };
  }

  setLoading(pct, text) {
    this.el.loadingBar.style.width = `${pct}%`;
    if (text) this.el.loadingStatus.textContent = text;
  }

  hideLoading() {
    this.el.loading.classList.add('hidden');
  }

  showScreen(name) {
    this.el.mainMenu.classList.toggle('hidden', name !== 'menu');
    this.el.hud.classList.toggle('hidden', name !== 'play');
    this.el.pauseMenu.classList.toggle('hidden', name !== 'pause');
    this.el.ending.classList.toggle('hidden', name !== 'ending');
  }

  updateContinueButton(saved) {
    if (saved) {
      this.el.btnContinue.disabled = false;
      this.el.continueMeta.textContent = `Mission ${saved.missionIndex + 1} / ${MISSIONS.length}`;
    } else {
      this.el.btnContinue.disabled = true;
      this.el.continueMeta.textContent = 'No Save';
    }
  }

  setEchoVisual(active) {
    this.el.echoOverlay.classList.toggle('active', active);
    this.el.echoFlash.classList.add('pulse');
    setTimeout(() => this.el.echoFlash.classList.remove('pulse'), 180);
    this.el.hudEchoBtn.classList.toggle('btn-primary', active);
    this.el.hudEchoBtn.textContent = active ? 'Present (F)' : 'Echo (F)';
  }

  updateHud(mission, objective, dist, energy, isEcho, futureInfo, playTime) {
    this.el.hudMissionTitle.textContent = mission.title;
    this.el.hudObjective.textContent = objective;
    this.el.hudDistance.textContent = `Objective · ${Math.round(dist)} m`;
    this.el.hudEchoPct.textContent = `${Math.round(energy)}%`;
    this.el.hudEchoFill.style.width = `${energy}%`;
    this.el.hudEchoFill.style.background = energy < 20 ? '#f43f5e' : '#22d3ee';

    const mins = String(Math.floor(playTime / 60)).padStart(2, '0');
    const secs = String(Math.floor(playTime % 60)).padStart(2, '0');
    this.el.hudTimelineLabel.textContent = isEcho ? 'FUTURE · +10 MIN ECHO' : 'PRESENT · 2089';
    this.el.hudTimelineLabel.classList.toggle('future', isEcho);
    this.el.hudTimelineMeta.textContent = `${mins}:${secs} · ${futureInfo.statusLabel}`;
  }

  setInteractPrompt(item) {
    if (item) {
      this.el.interactPrompt.classList.remove('hidden');
      this.el.interactText.textContent = item.label;
    } else {
      this.el.interactPrompt.classList.add('hidden');
    }
  }

  showToast(text, tone = '') {
    const d = document.createElement('div');
    d.className = `toast-msg ${tone}`;
    d.textContent = text;
    this.el.toastBar.appendChild(d);
    setTimeout(() => d.remove(), 3800);
  }

  showStory(speaker, title, body, onClose) {
    this.el.storySpeaker.textContent = speaker;
    this.el.storyTitle.textContent = title;
    this.el.storyBody.textContent = body;
    this.el.storyModal.classList.remove('hidden');
    const btn = document.getElementById('btn-story-close');
    btn.onclick = () => {
      this.el.storyModal.classList.add('hidden');
      if (onClose) onClose();
    };
  }

  setMpStatus(text, tone = '') {
    this.el.mpStatus.textContent = text;
    this.el.mpStatus.className = `mp-notice ${tone}`;
  }

  updateMpRoster(roster, roomCode, connected) {
    this.el.mpLobby.classList.toggle('hidden', connected);
    this.el.mpActive.classList.toggle('hidden', !connected);
    this.el.hudMpBtn.classList.toggle('hidden', !connected);
    this.el.mpMenuMeta.textContent = connected ? `${roster.length}/4 Live` : 'Co-op 1–4';
    if (!connected) return;
    this.el.mpRoomCode.textContent = roomCode;
    this.el.mpCount.textContent = `${roster.length} / ${MAX_PLAYERS}`;
    this.el.mpList.innerHTML = '';
    roster.forEach((p) => {
      const row = document.createElement('div');
      row.className = 'player-row';
      const hex = '#' + (p.color || 0x22d3ee).toString(16).padStart(6, '0');
      row.innerHTML = `<span><span class="player-swatch" style="background:${hex}"></span>${p.name}</span><span class="field-value">${p.isHost ? 'HOST' : 'PEER'}</span>`;
      this.el.mpList.appendChild(row);
    });
  }

  showEnding(state, puzzlesSolved) {
    const mins = String(Math.floor(state.playTime / 60)).padStart(2, '0');
    const secs = String(Math.floor(state.playTime % 60)).padStart(2, '0');
    document.getElementById('end-memories').textContent = `${state.memories.length} / 3`;
    document.getElementById('end-puzzles').textContent = `${puzzlesSolved} / 3`;
    document.getElementById('end-time').textContent = `${mins}:${secs}`;
    this.showScreen('ending');
  }

  showError(msg) {
    this.el.loading.classList.add('hidden');
    this.el.errorMsg.textContent = msg;
    this.el.errorBanner.classList.remove('hidden');
  }
}

/* ==========================================================================
   13. GAME ENGINE (Main Orchestrator + Lifecycle + Input + Loop)
   ========================================================================== */
class GameEngine {
  constructor() {
    this.save = new SaveManager();
    this.settings = this.save.loadSettings();
    this.state = makeDefaultWorldState();
    this.mode = 'menu'; // menu | play | pause | modal | ending
    this.frameId = 0;
    this.clock = new THREE.Clock();
    this.elapsed = 0;
    this.autosaveTimer = 0;
    this.puzzleDraft = null;
    this.activePuzzle = null;

    this.ui = new UIManager();
    this.audio = new AudioManager(this.settings);
    this.timeline = new TimelineManager(this.state);
    this.puzzles = new PuzzleManager(this.state);
    this.interactions = new InteractionManager();
    this.missions = new MissionManager(this.state, (m) => {
      this.ui.showToast(`New Objective — ${m.title}`, 'cyan');
      this.save.writeSave(this.state);
    });

    this._initRenderer();
    this._bindEvents();
    this._registerInteractions();
    this._applySettingsUI();
    this._updateTouchVisibility();

    this.ui.updateContinueButton(this.save.loadSave());
    this.ui.setLoading(100, 'Ready');
    setTimeout(() => {
      this.ui.hideLoading();
      this.ui.showScreen('menu');
    }, 320);

    this._startLoop();
  }

  _initRenderer() {
    const container = document.getElementById('canvas-container');
    try {
      this.renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl && this.settings.quality !== 'low',
        powerPreference: 'high-performance',
      });
    } catch {
      this.ui.showError('WebGL is not supported or hardware acceleration is disabled in your browser.');
      throw new Error('WebGL unavailable');
    }

    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this._applyQuality();
    container.appendChild(this.renderer.domElement);

    this.renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.ui.showToast('WebGL context lost — attempting recovery…', 'amber');
    });

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0b1220);
    this.scene.fog = new THREE.FogExp2(0x0b1220, 0.014);
    this.scene.environment = buildProceduralEnvironment(this.renderer);

    this.camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.15, 220);
    this.ui.setLoading(40, 'Building NOVA-7 skyline…');
    this.world = new WorldManager(this.scene, this.renderer, this.settings.quality);

    this.ui.setLoading(70, 'Calibrating Echo Vision simulation…');
    this.player = new PlayerController(this.scene, this.world, this.audio);
    this.camCtrl = new CameraController(this.camera, this.settings);
    this.echo = new EchoVisionSystem(this.scene, this.timeline, this.audio, this.ui);

    this.mp = new MultiplayerManager(
      this.scene,
      (msg) => this._handleRemoteEvent(msg),
      (roster) => this.ui.updateMpRoster(roster, this.mp.roomCode, this.mp.connected)
    );

    if (!isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }
  }

  _applyQuality() {
    const q = this.settings.quality;
    const cap = q === 'high' ? 2 : q === 'medium' ? 1.5 : 1;
    this.renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, cap));
    this.renderer.shadowMap.enabled = !isSoftwareGl && q !== 'low';
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  }

  _registerInteractions() {
    // 1. Apartment Mysterious Phone (Mission 1)
    this.interactions.register({
      id: 'phone',
      x: -17.4, y: 0.25, z: 25.0,
      radius: 2.8,
      label: 'Read Mysterious Phone',
      enabled: () => !this.state.phoneRead,
      action: () => {
        this.state.phoneRead = true;
        this.audio.playInteract();
        this.openStory(
          'ENCRYPTED MESSAGE · 08:41 AM',
          'Mysterious Phone',
          '"Wake up! Every human in NOVA-7 vanished ten minutes ago. You can see ahead—press F to activate Echo Vision and watch what happens right outside your door." — Dr. Elena Vance',
          () => {
            this.missions.advanceTo(1);
            this.mp.sendWorldEvent('phoneRead', {});
          }
        );
      },
    });

    // 2. Transit Terminal (Mission 3)
    this.interactions.register({
      id: 'transit',
      x: 2, y: 0, z: 8.5,
      radius: 3.0,
      label: 'Inspect Transit Terminal',
      enabled: () => !this.state.transitRead,
      action: () => {
        this.state.transitRead = true;
        this.audio.playInteract();
        this.openStory(
          'NOVA-7 TRANSIT LOG',
          'Emergency Grid Notice',
          'All trains suspended at 08:41 AM. Sector-4 Power Station tripped offline, sealing the Underground Research Lab gate. Route the 3 relays inside Sector-4 (west side of the boulevard). Tip: Use Echo Vision near the relays to see the future active pattern.',
          () => {
            this.missions.advanceTo(3);
            this.mp.sendWorldEvent('transitRead', {});
          }
        );
      },
    });

    // 3. Sector-4 Power Station Master Breaker (Puzzle 1)
    this.interactions.register({
      id: 'power_panel',
      x: -24.2, y: 0, z: -2,
      radius: 3.4,
      label: 'Operate Power Breaker',
      action: () => {
        this.audio.playInteract();
        this._openPowerPuzzle();
      },
    });

    // 4. Hidden Alley Override Switch (Echo Vision Reveal -> Memory #3)
    this.interactions.register({
      id: 'shutter_switch',
      x: 21.4, y: 0, z: 7.6,
      radius: 3.0,
      label: 'Trigger Secret Shutter Override',
      enabled: () => !this.state.shutterOpen,
      action: () => {
        this.state.shutterOpen = true;
        this.audio.playPuzzleSuccess();
        this.ui.showToast('Alley shutter unlocked — secret passage opened!', 'cyan');
        this.mp.sendWorldEvent('shutterOpen', {});
        this.save.writeSave(this.state);
      },
    });

    // 5. Three Memory Fragments (Mission 5)
    MEMORY_DATA.forEach((mem) => {
      this.interactions.register({
        id: mem.id,
        x: mem.pos.x, y: 0, z: mem.pos.z,
        radius: 2.9,
        label: `Collect ${mem.title.split('—')[0].trim()}`,
        enabled: () => !this.state.memories.includes(mem.id),
        action: () => this._collectMemory(mem),
      });
    });

    // 6. Three Chrono Pillars (Puzzle 3: Underground Lab)
    const pillarCoords = [
      { x: -7.5, z: -28.5 },
      { x: 0, z: -26.0 },
      { x: 7.5, z: -28.5 },
    ];
    pillarCoords.forEach((pc, idx) => {
      this.interactions.register({
        id: `pillar_${idx}`,
        x: pc.x, y: -3.2, z: pc.z,
        radius: 3.0,
        label: `Cycle Pillar ${idx + 1} Phase (${CHRONO_LABELS[this.state.pillars[idx]]})`,
        enabled: () => !this.state.chronoSolved,
        action: () => {
          this.state.pillars[idx] = (this.state.pillars[idx] + 1) % 3;
          this.audio.playInteract();
          this._checkChronoSolved();
          this.mp.sendWorldEvent('pillarUpdate', { idx, value: this.state.pillars[idx] });
          this.save.writeSave(this.state);
        },
      });
    });

    // 7. Central Chrono Core Truth Terminal (Mission 7 Cliffhanger)
    this.interactions.register({
      id: 'truth_terminal',
      x: 0, y: -3.2, z: -32.2,
      radius: 3.2,
      label: 'Access Chrono Core Terminal',
      action: () => {
        if (!this.state.chronoSolved) {
          this.audio.playError();
          this.ui.showToast('Core locked — align all 3 Chrono Pillars using Echo Vision (F) first.', 'amber');
          return;
        }
        this.state.truthRevealed = true;
        this.audio.playPuzzleSuccess();
        this.save.writeSave(this.state);
        this.mode = 'ending';
        document.exitPointerLock?.();
        this.ui.showEnding(this.state, this.puzzles.countSolved());
        this.mp.sendWorldEvent('truthRevealed', {});
      },
    });
  }

  _collectMemory(mem) {
    if (this.state.memories.includes(mem.id)) return;
    this.state.memories.push(mem.id);
    this.echo.energy = 100; // Instant Echo Energy refill reward!
    this.audio.playPuzzleSuccess();
    this.mp.sendWorldEvent('memory', { id: mem.id });
    this.openStory(mem.speaker, mem.title, mem.text, () => {
      if (this.state.memories.length >= 3) {
        this.ui.showToast('All memories recovered — Security Gate ahead leads underground.', 'cyan');
        this.missions.advanceTo(5);
      } else {
        this.ui.showToast(`Memory ${this.state.memories.length} / 3 recovered · Echo Energy restored`, 'cyan');
      }
      this.save.writeSave(this.state);
    });
  }

  _openPowerPuzzle() {
    this.activePuzzle = 'power';
    this.puzzleDraft = [...this.state.relays];
    this.mode = 'modal';
    document.exitPointerLock?.();
    this.ui.el.puzzleKicker.textContent = 'SECTOR-4 POWER STATION';
    this.ui.el.puzzleTitle.textContent = 'Electrical Relay Distribution';
    this.ui.el.puzzleDesc.textContent = this.state.powerRestored
      ? 'Grid power is already online and feeding the Underground Lab gate.'
      : 'Toggle the three Sector-4 relays to match the stable future surge configuration.';
    this.ui.el.puzzleHint.textContent = 'Echo Vision Hint: Look above the relay cabinets outside to see ALPHA / BETA / GAMMA.';
    this.ui.el.puzzleFeedback.classList.add('hidden');
    this._renderPowerGrid();
    this.ui.el.puzzleModal.classList.remove('hidden');
  }

  _renderPowerGrid() {
    const names = ['ALPHA', 'BETA', 'GAMMA'];
    const wrap = document.createElement('div');
    wrap.className = 'relay-grid';
    this.puzzleDraft.forEach((on, i) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `relay-card ${on ? 'active' : ''}`;
      card.innerHTML = `<span class="relay-code">RELAY ${names[i]}</span><span class="relay-state">${on ? 'ON' : 'OFF'}</span>`;
      card.onclick = () => {
        if (this.state.powerRestored) return;
        this.audio.playInteract();
        this.puzzleDraft[i] = !this.puzzleDraft[i];
        this._renderPowerGrid();
      };
      wrap.appendChild(card);
    });
    this.ui.el.puzzleContent.innerHTML = '';
    this.ui.el.puzzleContent.appendChild(wrap);
  }

  _applyPuzzle() {
    if (this.activePuzzle !== 'power') return;
    if (this.state.powerRestored) {
      this._closePuzzle();
      return;
    }
    this.state.relays = [...this.puzzleDraft];
    if (this.puzzles.checkPowerSolution(this.puzzleDraft)) {
      this.state.powerRestored = true;
      this.audio.playPuzzleSuccess();
      this._closePuzzle();
      this.ui.showToast('Sector-4 Power Restored! Security Gate unlocked and street grid online.', 'cyan');
      this.missions.advanceTo(4);
      this.mp.sendWorldEvent('powerRestored', {});
      this.save.writeSave(this.state);
    } else {
      this.audio.playError();
      this.ui.el.puzzleFeedback.textContent = 'Circuit overload! Activate Echo Vision (F) outside to inspect the future relay configuration (1-0-1).';
      this.ui.el.puzzleFeedback.className = 'mp-notice error';
    }
  }

  _closePuzzle() {
    this.ui.el.puzzleModal.classList.add('hidden');
    this.activePuzzle = null;
    if (this.mode === 'modal') this.mode = 'play';
  }

  _checkChronoSolved() {
    if (this.puzzles.checkChronoSolution(this.state.pillars)) {
      this.state.chronoSolved = true;
      this.audio.playPuzzleSuccess();
      this.ui.showToast('Chrono Pillars synchronized! Future breach averted — access the Truth Terminal.', 'cyan');
      this.missions.advanceTo(6);
    } else {
      const labels = this.state.pillars.map((v) => CHRONO_LABELS[v]).join(' · ');
      this.ui.showToast(`Pillar phases: ${labels}`);
    }
  }

  openStory(speaker, title, body, onClose) {
    this.mode = 'modal';
    document.exitPointerLock?.();
    this.ui.showStory(speaker, title, body, () => {
      this.mode = 'play';
      if (onClose) onClose();
    });
  }

  startNewGame() {
    this.audio.unlock();
    this.state = makeDefaultWorldState();
    this.timeline.state = this.state;
    this.puzzles.state = this.state;
    this.missions.state = this.state;
    this.echo.active = false;
    this.echo.energy = 100;
    this.timeline.isFuture = false;
    this.ui.setEchoVisual(false);
    this.player.teleport(
      MISSIONS[0].checkpoint.x,
      MISSIONS[0].checkpoint.y,
      MISSIONS[0].checkpoint.z,
      MISSIONS[0].checkpoint.yaw
    );
    this.camCtrl.yaw = Math.PI;
    this.save.writeSave(this.state);
    this.ui.updateContinueButton(this.state);
    this.mode = 'play';
    this.ui.showScreen('play');
    this.ui.showToast('Chapter 01: The Silent City — Investigate the phone on your desk.', 'cyan');
  }

  continueGame() {
    this.audio.unlock();
    const saved = this.save.loadSave();
    if (!saved) return this.startNewGame();
    this.state = saved;
    this.timeline.state = this.state;
    this.puzzles.state = this.state;
    this.missions.state = this.state;
    const cp = saved.checkpoint || this.missions.getCurrent().checkpoint;
    this.player.teleport(cp.x, cp.y, cp.z, cp.yaw);
    this.camCtrl.yaw = (cp.yaw || 0) + Math.PI;
    this.mode = 'play';
    this.ui.showScreen('play');
    this.ui.showToast(`Resumed ${this.missions.getCurrent().title}`, 'cyan');
  }

  toggleEcho() {
    if (this.mode !== 'play') return;
    this.audio.unlock();
    const ok = this.echo.toggle(this.player.pos, (active) => {
      if (active && this.state.phoneRead && !this.state.echoUsed) {
        this.state.echoUsed = true;
        this.ui.showToast('Echo Vision active! Look at the street and locked gate ahead.', 'cyan');
        this.missions.advanceTo(2);
      }
      this.mp.sendWorldEvent('echoPulse', { active });
    });
    return ok;
  }

  tryInteract() {
    if (this.mode !== 'play') return;
    this.audio.unlock();
    const item = this.interactions.active;
    if (item && item.action) {
      item.action();
    }
  }

  _handleRemoteEvent(msg) {
    if (msg.type === 'mp:disconnected') {
      this.ui.showToast(msg.reason || 'Disconnected from multiplayer.', 'amber');
      return;
    }
    if (msg.type === 'world:snapshot' && msg.snapshot) {
      Object.assign(this.state, msg.snapshot);
      this.ui.showToast('Synchronized shared NOVA-7 timeline with host.', 'cyan');
      return;
    }
    const { event, payload } = msg;
    if (event === 'phoneRead') {
      this.state.phoneRead = true;
      this.missions.advanceTo(1);
    } else if (event === 'transitRead') {
      this.state.transitRead = true;
      this.missions.advanceTo(3);
    } else if (event === 'powerRestored') {
      this.state.powerRestored = true;
      this.state.relays = [...POWER_SOLUTION];
      this.audio.playPuzzleSuccess();
      this.ui.showToast('Teammate restored Sector-4 Power! Security Gate unlocked.', 'cyan');
      this.missions.advanceTo(4);
    } else if (event === 'shutterOpen') {
      this.state.shutterOpen = true;
      this.ui.showToast('Teammate opened the secret alley shutter!', 'cyan');
    } else if (event === 'memory' && payload?.id && !this.state.memories.includes(payload.id)) {
      this.state.memories.push(payload.id);
      this.ui.showToast(`Teammate recovered Memory ${this.state.memories.length}/3.`, 'cyan');
      if (this.state.memories.length >= 3) this.missions.advanceTo(5);
    } else if (event === 'pillarUpdate' && payload) {
      this.state.pillars[payload.idx] = payload.value;
      this._checkChronoSolved();
    } else if (event === 'echoPulse' && payload?.active) {
      this.ui.showToast('A teammate activated Echo Vision.', 'cyan');
    } else if (event === 'truthRevealed') {
      this.state.truthRevealed = true;
      this.mode = 'ending';
      this.ui.showEnding(this.state, this.puzzles.countSolved());
    }
  }

  _updateTouchVisibility() {
    const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    const show = this.settings.touchMode === 'on' || (this.settings.touchMode === 'auto' && isTouch);
    this.ui.el.mobileControls.classList.toggle('visible', show && this.mode === 'play');
  }

  _applySettingsUI() {
    document.querySelectorAll('[data-quality]').forEach((b) => {
      b.classList.toggle('active', b.dataset.quality === this.settings.quality);
    });
    document.getElementById('set-sfx').value = Math.round(this.settings.sfxVolume * 100);
    document.getElementById('val-sfx').textContent = `${Math.round(this.settings.sfxVolume * 100)}%`;
    document.getElementById('set-music').value = Math.round(this.settings.musicVolume * 100);
    document.getElementById('val-music').textContent = `${Math.round(this.settings.musicVolume * 100)}%`;
    document.getElementById('set-mouse').value = Math.round(this.settings.mouseSens * 100);
    document.getElementById('val-mouse').textContent = `${this.settings.mouseSens.toFixed(1)}x`;
    document.getElementById('set-cam').value = Math.round(this.settings.camSens * 100);
    document.getElementById('val-cam').textContent = `${this.settings.camSens.toFixed(1)}x`;
    document.getElementById('btn-mute').textContent = this.settings.muted ? 'Audio: Muted' : 'Audio: On';
    document.getElementById('btn-mobile-toggle').textContent = `Touch Controls: ${this.settings.touchMode.toUpperCase()}`;
  }

  _bindEvents() {
    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });

    // Keyboard controls
    window.addEventListener('keydown', (e) => {
      this.player.keys[e.code] = true;
      if (e.code === 'Space' && this.mode === 'play') {
        e.preventDefault();
        this.player.jumpQueued = true;
      }
      if (e.code === 'KeyE' && this.mode === 'play') this.tryInteract();
      if (e.code === 'KeyF' && this.mode === 'play') this.toggleEcho();
      if (e.code === 'KeyH' && this.mode === 'play') {
        this.ui.el.dock.classList.toggle('collapsed');
      }
      if (e.code === 'Escape') {
        if (!this.ui.el.puzzleModal.classList.contains('hidden')) return this._closePuzzle();
        if (!this.ui.el.settingsMenu.classList.contains('hidden')) return this.ui.el.settingsMenu.classList.add('hidden');
        if (!this.ui.el.mpMenu.classList.contains('hidden')) return this.ui.el.mpMenu.classList.add('hidden');
        if (!this.ui.el.creditsMenu.classList.contains('hidden')) return this.ui.el.creditsMenu.classList.add('hidden');
        if (this.mode === 'play') {
          this.mode = 'pause';
          this.ui.el.pauseMeta.textContent = `Mission ${this.state.missionIndex + 1} / ${MISSIONS.length}`;
          document.exitPointerLock?.();
          this.ui.showScreen('pause');
        } else if (this.mode === 'pause') {
          this.mode = 'play';
          this.ui.showScreen('play');
        }
      }
    });
    window.addEventListener('keyup', (e) => {
      this.player.keys[e.code] = false;
    });

    // Mouse look (supports both drag-look and PointerLock seamlessly)
    const canvas = this.renderer.domElement;
    canvas.addEventListener('mousedown', (e) => {
      if (this.mode !== 'play') return;
      this.audio.unlock();
      this.camCtrl.dragging = true;
      this.camCtrl.lastPointer = { x: e.clientX, y: e.clientY };
    });
    window.addEventListener('mouseup', () => { this.camCtrl.dragging = false; });
    window.addEventListener('mousemove', (e) => {
      if (this.mode !== 'play') return;
      if (document.pointerLockElement === canvas) {
        this.camCtrl.rotate(e.movementX, e.movementY, false);
      } else if (this.camCtrl.dragging) {
        const dx = e.clientX - this.camCtrl.lastPointer.x;
        const dy = e.clientY - this.camCtrl.lastPointer.y;
        this.camCtrl.lastPointer = { x: e.clientX, y: e.clientY };
        this.camCtrl.rotate(dx, dy, false);
      }
    });

    // Touch camera drag on canvas
    let camTouchId = null;
    let lastTouch = { x: 0, y: 0 };
    canvas.addEventListener('touchstart', (e) => {
      if (this.mode !== 'play') return;
      this.audio.unlock();
      const t = e.changedTouches[0];
      camTouchId = t.identifier;
      lastTouch = { x: t.clientX, y: t.clientY };
    }, { passive: true });
    canvas.addEventListener('touchmove', (e) => {
      if (this.mode !== 'play') return;
      for (const t of e.changedTouches) {
        if (t.identifier === camTouchId) {
          this.camCtrl.rotate(t.clientX - lastTouch.x, t.clientY - lastTouch.y, true);
          lastTouch = { x: t.clientX, y: t.clientY };
        }
      }
    }, { passive: true });
    canvas.addEventListener('touchend', () => { camTouchId = null; }, { passive: true });

    // Mobile virtual joystick
    const joyZone = document.getElementById('joy-zone');
    const joyKnob = document.getElementById('joy-knob');
    let joyId = null;
    const resetJoy = () => {
      joyId = null;
      this.player.joyInput.x = 0;
      this.player.joyInput.y = 0;
      joyKnob.style.transform = 'translate(0px,0px)';
    };
    joyZone.addEventListener('touchstart', (e) => {
      e.preventDefault();
      joyId = e.changedTouches[0].identifier;
    }, { passive: false });
    joyZone.addEventListener('touchmove', (e) => {
      e.preventDefault();
      const rect = joyZone.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      for (const t of e.changedTouches) {
        if (t.identifier === joyId) {
          const dx = t.clientX - cx;
          const dy = t.clientY - cy;
          const maxR = 46;
          const dist = Math.min(maxR, Math.hypot(dx, dy));
          const ang = Math.atan2(dy, dx);
          const ox = Math.cos(ang) * dist;
          const oy = Math.sin(ang) * dist;
          joyKnob.style.transform = `translate(${ox}px,${oy}px)`;
          this.player.joyInput.x = ox / maxR;
          this.player.joyInput.y = -oy / maxR;
        }
      }
    }, { passive: false });
    joyZone.addEventListener('touchend', resetJoy);
    joyZone.addEventListener('touchcancel', resetJoy);

    // Mobile buttons
    document.getElementById('m-jump').addEventListener('touchstart', (e) => { e.preventDefault(); this.player.jumpQueued = true; }, { passive: false });
    document.getElementById('m-interact').addEventListener('touchstart', (e) => { e.preventDefault(); this.tryInteract(); }, { passive: false });
    document.getElementById('m-echo').addEventListener('touchstart', (e) => { e.preventDefault(); this.toggleEcho(); }, { passive: false });
    const mSprint = document.getElementById('m-sprint');
    mSprint.addEventListener('touchstart', (e) => { e.preventDefault(); this.player.touchSprint = true; mSprint.classList.add('pressed'); }, { passive: false });
    mSprint.addEventListener('touchend', () => { this.player.touchSprint = false; mSprint.classList.remove('pressed'); });

    // Main Menu Buttons
    document.getElementById('btn-new-game').onclick = () => {
      if (this.save.hasSave()) {
        this.ui.el.confirmNew.classList.remove('hidden');
      } else {
        this.startNewGame();
      }
    };
    document.getElementById('btn-confirm-cancel').onclick = () => this.ui.el.confirmNew.classList.add('hidden');
    document.getElementById('btn-confirm-yes').onclick = () => {
      this.ui.el.confirmNew.classList.add('hidden');
      this.startNewGame();
    };
    document.getElementById('btn-continue').onclick = () => this.continueGame();
    document.getElementById('btn-multiplayer').onclick = () => this.ui.el.mpMenu.classList.remove('hidden');
    document.getElementById('btn-settings').onclick = () => this.ui.el.settingsMenu.classList.remove('hidden');
    document.getElementById('btn-credits').onclick = () => this.ui.el.creditsMenu.classList.remove('hidden');

    // HUD Buttons
    document.getElementById('btn-hud-echo').onclick = () => this.toggleEcho();
    document.getElementById('btn-hud-mp').onclick = () => this.ui.el.mpMenu.classList.remove('hidden');
    document.getElementById('btn-hud-pause').onclick = () => {
      this.mode = 'pause';
      this.ui.el.pauseMeta.textContent = `Mission ${this.state.missionIndex + 1} / ${MISSIONS.length}`;
      this.ui.showScreen('pause');
    };
    this.ui.el.interactPrompt.onclick = () => this.tryInteract();
    this.ui.el.dockToggle.onclick = () => {
      const collapsed = this.ui.el.dock.classList.toggle('collapsed');
      this.ui.el.dockToggle.textContent = collapsed ? 'Show Controls (H)' : 'Hide Controls (H)';
    };

    // Pause Buttons
    document.getElementById('btn-resume').onclick = () => {
      this.mode = 'play';
      this.ui.showScreen('play');
    };
    document.getElementById('btn-restart-checkpoint').onclick = () => {
      const cp = this.state.checkpoint || this.missions.getCurrent().checkpoint;
      this.player.teleport(cp.x, cp.y, cp.z, cp.yaw);
      this.mode = 'play';
      this.ui.showScreen('play');
      this.ui.showToast('Returned to last checkpoint.');
    };
    document.getElementById('btn-pause-mp').onclick = () => this.ui.el.mpMenu.classList.remove('hidden');
    document.getElementById('btn-pause-settings').onclick = () => this.ui.el.settingsMenu.classList.remove('hidden');
    document.getElementById('btn-main-menu').onclick = () => {
      this.save.writeSave(this.state);
      this.ui.updateContinueButton(this.state);
      this.mode = 'menu';
      this.ui.showScreen('menu');
    };

    // Puzzle Modal
    document.getElementById('btn-puzzle-close').onclick = () => this._closePuzzle();
    document.getElementById('btn-puzzle-apply').onclick = () => this._applyPuzzle();

    // Multiplayer Lobby
    document.getElementById('btn-mp-close').onclick = () => this.ui.el.mpMenu.classList.add('hidden');
    document.getElementById('btn-mp-play').onclick = () => {
      this.ui.el.mpMenu.classList.add('hidden');
      if (this.mode === 'menu') this.startNewGame();
    };
    document.getElementById('btn-mp-create').onclick = async () => {
      const name = document.getElementById('mp-name-input').value;
      try {
        await this.mp.createRoom(name, () => ({ ...this.state }), (t, tone) => this.ui.setMpStatus(t, tone));
      } catch (err) {
        this.ui.setMpStatus(err.message, 'error');
      }
    };
    document.getElementById('btn-mp-join').onclick = async () => {
      const name = document.getElementById('mp-name-input').value;
      const code = document.getElementById('mp-code-input').value;
      try {
        await this.mp.joinRoom(code, name, (t, tone) => this.ui.setMpStatus(t, tone));
      } catch (err) {
        this.ui.setMpStatus(err.message, 'error');
      }
    };
    document.getElementById('btn-mp-copy').onclick = () => {
      navigator.clipboard?.writeText(this.mp.roomCode).then(() => {
        this.ui.showToast(`Copied room code ${this.mp.roomCode}`, 'cyan');
      }).catch(() => {
        this.ui.showToast(`Room Code: ${this.mp.roomCode}`);
      });
    };
    document.getElementById('btn-mp-leave').onclick = () => {
      this.mp.leave();
      this.ui.setMpStatus('Left room. Single-player remains active.', '');
    };

    // Settings
    document.getElementById('btn-settings-close').onclick = () => this.ui.el.settingsMenu.classList.add('hidden');
    document.getElementById('btn-credits-close').onclick = () => this.ui.el.creditsMenu.classList.add('hidden');
    document.querySelectorAll('[data-quality]').forEach((btn) => {
      btn.onclick = () => {
        this.settings.quality = btn.dataset.quality;
        this._applyQuality();
        this.save.writeSettings(this.settings);
        this._applySettingsUI();
      };
    });
    const bindRange = (id, key, labelId, fmt, cb) => {
      document.getElementById(id).oninput = (e) => {
        this.settings[key] = Number(e.target.value) / 100;
        document.getElementById(labelId).textContent = fmt(this.settings[key]);
        if (cb) cb();
        this.save.writeSettings(this.settings);
      };
    };
    bindRange('set-sfx', 'sfxVolume', 'val-sfx', (v) => `${Math.round(v * 100)}%`, () => this.audio.applyVolumes());
    bindRange('set-music', 'musicVolume', 'val-music', (v) => `${Math.round(v * 100)}%`, () => this.audio.applyVolumes());
    bindRange('set-mouse', 'mouseSens', 'val-mouse', (v) => `${v.toFixed(1)}x`);
    bindRange('set-cam', 'camSens', 'val-cam', (v) => `${v.toFixed(1)}x`);

    document.getElementById('btn-mute').onclick = () => {
      this.settings.muted = !this.settings.muted;
      this.audio.applyVolumes();
      this.save.writeSettings(this.settings);
      this._applySettingsUI();
    };
    document.getElementById('btn-fullscreen').onclick = () => {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen?.().catch(() => {});
      } else {
        document.exitFullscreen?.().catch(() => {});
      }
    };
    document.getElementById('btn-mobile-toggle').onclick = () => {
      const order = ['auto', 'on', 'off'];
      this.settings.touchMode = order[(order.indexOf(this.settings.touchMode) + 1) % 3];
      this.save.writeSettings(this.settings);
      this._applySettingsUI();
      this._updateTouchVisibility();
    };

    // Ending buttons
    document.getElementById('btn-ending-explore').onclick = () => {
      this.mode = 'play';
      this.ui.showScreen('play');
    };
    document.getElementById('btn-ending-menu').onclick = () => {
      this.save.writeSave(this.state);
      this.ui.updateContinueButton(this.state);
      this.mode = 'menu';
      this.ui.showScreen('menu');
    };
  }

  _scheduleNext(cb) {
    if (isSoftwareGl) {
      const gl = this.renderer.getContext();
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      if (sync) {
        gl.flush();
        const poll = () => {
          const st = gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (st === gl.UNSIGNALED) {
            this.frameId = window.setTimeout(poll, 6);
          } else {
            gl.deleteSync(sync);
            this.frameId = window.setTimeout(cb, 80);
          }
        };
        this.frameId = window.setTimeout(poll, 6);
      } else {
        this.frameId = window.setTimeout(cb, 80);
      }
    } else {
      this.frameId = requestAnimationFrame(cb);
    }
  }

  _startLoop() {
    const tick = () => {
      const dt = Math.min(this.clock.getDelta(), 0.05);
      this.elapsed += dt;

      if (this.mode === 'menu') {
        this.camCtrl.updateMenuOrbit(this.elapsed, dt);
        this.world.syncState(this.state, false, dt, this.elapsed);
        this.world.updateWaypoint(null, false, this.elapsed);
      } else {
        const active = this.mode === 'play';
        if (active) {
          this.state.playTime += dt;
          this.state.timeOfDay = (this.state.timeOfDay + dt * 0.0028) % 1;
          this.player.update(dt, this.camCtrl.yaw, true);
          this.echo.update(dt, this.player.pos);
          this.mp.sendPlayerState(this.player, this.echo.active);

          // Autosave every 15s
          this.autosaveTimer += dt;
          if (this.autosaveTimer > 15) {
            this.autosaveTimer = 0;
            this.save.writeSave(this.state);
          }
        }

        this.mp.updateAvatars(dt);
        this.camCtrl.updateFollow(this.player, this.echo.active, dt);
        this.world.syncState(this.state, this.echo.active, dt, this.elapsed);

        const target = this.missions.getTargetPosition();
        this.world.updateWaypoint(target, active && !this.state.truthRevealed, this.elapsed);

        const closest = active ? this.interactions.findClosest(this.player.pos, this.echo.active) : null;
        if (closest && closest.id.startsWith('pillar_')) {
          const i = Number(closest.id.split('_')[1]);
          closest.label = `Cycle Pillar ${i + 1} Phase (${CHRONO_LABELS[this.state.pillars[i]]})`;
        }
        this.ui.setInteractPrompt(closest);
        this._updateTouchVisibility();

        const dist = Math.hypot(this.player.pos.x - target.x, this.player.pos.z - target.z);
        this.ui.updateHud(
          this.missions.getCurrent(),
          this.missions.getDynamicObjective(),
          dist,
          this.echo.energy,
          this.echo.active,
          this.timeline.computeFutureSnapshot(),
          this.state.playTime
        );
      }

      this.renderer.render(this.scene, this.camera);
      this._scheduleNext(tick);
    };
    this._scheduleNext(tick);
  }
}

/* Boot safely */
try {
  window.__ECHOES_GAME__ = new GameEngine();
} catch (err) {
  console.error('Failed to start ECHOES OF TOMORROW:', err);
  const banner = document.getElementById('error-banner');
  const msg = document.getElementById('error-message');
  if (banner && msg) {
    msg.textContent = err?.message || 'Unexpected error while initializing the 3D engine.';
    banner.classList.remove('hidden');
  }
}
