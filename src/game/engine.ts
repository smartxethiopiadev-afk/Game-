import { gameAudio } from './audio';
import {
  ROAD_PATHS,
  TERRAIN_ZONES,
  createInitialPasses,
  pushOutOfBlockers,
  sampleTerrain,
} from './mapData';
import {
  AirStrikeFlyby,
  Callout,
  Difficulty,
  Faction,
  GameScreen,
  HudSnapshot,
  OrderPing,
  Particle,
  PassObjective,
  Projectile,
  RegimentBlueprint,
  TechUpgradeId,
  TechUpgradeState,
  UnitEntity,
  Vec2,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  WarEra,
} from './types';
import { getReinforcementForFaction, getRosterForFaction } from './units';

const MAX_PARTICLES = 420;
const CHARGE_COOLDOWN = 18;
const AIRSTRIKE_COOLDOWN = 24;
const EW_COOLDOWN = 20;
const REINFORCE_UNLOCK_TIME = 45;
const HUD_TOP_SAFE = 62;
const HUD_BOTTOM_SAFE = 92;

interface ViewTransform {
  scale: number;
  offsetX: number;
  offsetY: number;
  width: number;
  height: number;
}

export class AdwaGameEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private terrainCanvas: HTMLCanvasElement;
  private onHudUpdate: (snapshot: HudSnapshot) => void;
  private onEndState: (victory: boolean, snapshot: HudSnapshot) => void;

  private rafId: number | null = null;
  private lastTime = 0;
  private hudTimer = 0;
  private hitstopTimer = 0;
  private shakeIntensity = 0;
  private elapsedSec = 0;

  private screen: GameScreen = 'TITLE_MENU';
  private playerFaction: Faction = 'ethiopia';
  private difficulty: Difficulty = 'historical';
  private era: WarEra = 'adwa_1896';

  private units: UnitEntity[] = [];
  private passes: PassObjective[] = [];
  private projectiles: Projectile[] = [];
  private airstrikes: AirStrikeFlyby[] = [];
  private particles: Particle[] = [];
  private callouts: Callout[] = [];
  private orderPings: OrderPing[] = [];
  private craters: { x: number; y: number; r: number }[] = [];

  private nextProjectileId = 1;
  private nextCalloutId = 1;
  private nextFlybyId = 1;

  private ethiopiaScore = 0;
  private italyScore = 0;
  private chargeCooldownLeft = 0;
  private airstrikeCooldownLeft = 0;
  private ewCooldownLeft = 0;
  private airstrikeTargeting = false;

  private techCredits = 40;
  private techUpgrades: TechUpgradeState = {
    armorLevel: 0,
    munitionsLevel: 0,
    logisticsLevel: 0,
  };

  private reinforceDeployed = false;
  private aiReinforceDeployed = false;
  private aiTickTimer = 0;
  private flanksExecuted = 0;
  private passesCapturedCount = 0;
  private outcomeReason = '';

  private view: ViewTransform = { scale: 1, offsetX: 0, offsetY: 0, width: 1280, height: 720 };
  private dragStart: Vec2 | null = null;
  private dragCurrent: Vec2 | null = null;
  private hoverWorld: Vec2 | null = null;
  private isDraggingBox = false;
  private pointerDownPos: Vec2 | null = null;
  private animTime = 0;

  constructor(
    canvas: HTMLCanvasElement,
    onHudUpdate: (snapshot: HudSnapshot) => void,
    onEndState: (victory: boolean, snapshot: HudSnapshot) => void
  ) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Could not initialize 2D canvas context');
    }
    this.ctx = context;
    this.onHudUpdate = onHudUpdate;
    this.onEndState = onEndState;

    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        size: 0,
        maxSize: 0,
        life: 0,
        maxLife: 1,
        color: '#ffffff',
        alpha: 1,
        kind: 'smoke',
      });
    }

    this.terrainCanvas = document.createElement('canvas');
    this.terrainCanvas.width = WORLD_WIDTH;
    this.terrainCanvas.height = WORLD_HEIGHT;
    this.bakeTerrain();

    this.resize();
    this.bindEvents();
    this.setupBattle(this.playerFaction, this.difficulty, this.era, true);
    this.startLoop();
  }

  public destroy(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('blur', this.handleBlur);
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    this.canvas.removeEventListener('contextmenu', this.handleContextMenu);
  }

  public startBattle(faction: Faction, difficulty: Difficulty, era: WarEra): void {
    gameAudio.unlock();
    this.playerFaction = faction;
    this.difficulty = difficulty;
    this.era = era;
    this.setupBattle(faction, difficulty, era, false);
    this.screen = 'PLAYING';
    gameAudio.playChargeHorn(faction === 'ethiopia');
    this.emitHudSnapshot();
  }

  public setScreen(screen: GameScreen): void {
    this.screen = screen;
    this.airstrikeTargeting = false;
    this.emitHudSnapshot();
  }

  public togglePause(): void {
    if (this.screen === 'PLAYING') {
      this.screen = 'PAUSED';
      this.airstrikeTargeting = false;
      this.emitHudSnapshot();
    } else if (this.screen === 'PAUSED') {
      this.screen = 'PLAYING';
      this.lastTime = performance.now();
      this.emitHudSnapshot();
    }
  }

  public restartBattle(): void {
    this.startBattle(this.playerFaction, this.difficulty, this.era);
  }

  public selectUnitById(id: string, additive = false): void {
    if (this.screen !== 'PLAYING') return;
    gameAudio.unlock();
    this.airstrikeTargeting = false;
    const target = this.units.find(
      (u) => u.id === id && u.faction === this.playerFaction && u.state !== 'destroyed'
    );
    if (!target) return;

    if (!additive) {
      this.units.forEach((u) => {
        if (u.faction === this.playerFaction) u.selected = false;
      });
    }
    target.selected = additive ? !target.selected : true;
    gameAudio.playSelect();
    this.emitHudSnapshot();
  }

  public selectUnitByHotkey(hotkey: number): void {
    if (this.screen !== 'PLAYING') return;
    const unit = this.units.find(
      (u) =>
        u.faction === this.playerFaction &&
        u.hotkey === hotkey &&
        u.state !== 'destroyed'
    );
    if (unit) {
      this.selectUnitById(unit.id, false);
    }
  }

  public selectAllPlayerUnits(): void {
    if (this.screen !== 'PLAYING') return;
    gameAudio.unlock();
    this.airstrikeTargeting = false;
    let count = 0;
    for (const u of this.units) {
      if (u.faction === this.playerFaction && u.state !== 'destroyed' && u.state !== 'routing') {
        u.selected = true;
        count++;
      }
    }
    if (count > 0) gameAudio.playSelect();
    this.emitHudSnapshot();
  }

  public triggerChargeOrder(): void {
    if (this.screen !== 'PLAYING' || this.chargeCooldownLeft > 0) return;
    gameAudio.unlock();

    let targets = this.units.filter(
      (u) => u.faction === this.playerFaction && u.selected && u.state !== 'destroyed'
    );
    if (targets.length === 0) {
      targets = this.units.filter(
        (u) => u.faction === this.playerFaction && u.state !== 'destroyed'
      );
    }
    if (targets.length === 0) return;

    this.chargeCooldownLeft = CHARGE_COOLDOWN;
    gameAudio.playChargeHorn(this.playerFaction === 'ethiopia');
    this.shakeIntensity = Math.max(this.shakeIntensity, 4.5);

    for (const u of targets) {
      u.chargeBuffTimer = 5.5;
      u.morale = Math.min(u.maxMorale, u.morale + 28);
      if (u.state === 'routing') {
        u.state = 'idle';
      }
      u.squash = 1.18;
      this.spawnRing(u.x, u.y, this.playerFaction === 'ethiopia' ? '#e5b54a' : '#7ea8cc', 44);
    }

    const avgX = targets.reduce((s, u) => s + u.x, 0) / targets.length;
    const avgY = targets.reduce((s, u) => s + u.y, 0) / targets.length;
    this.addCallout(
      avgX,
      avgY - 34,
      this.era === 'modern'
        ? 'OVERDRIVE SURGE!'
        : this.playerFaction === 'ethiopia'
          ? 'HIGHLAND CHARGE!'
          : 'AVANTI! CHARGE!',
      '#f5d073',
      1.15
    );
    this.emitHudSnapshot();
  }

  public toggleAirstrikeTargeting(immediateAtHover = false): void {
    if (this.screen !== 'PLAYING' || this.airstrikeCooldownLeft > 0) return;
    gameAudio.unlock();

    if (immediateAtHover && this.hoverWorld) {
      this.dispatchAirstrike(this.hoverWorld.x, this.hoverWorld.y);
      return;
    }

    this.airstrikeTargeting = !this.airstrikeTargeting;
    gameAudio.playSelect();
    this.emitHudSnapshot();
  }

  private dispatchAirstrike(targetX: number, targetY: number): void {
    if (this.airstrikeCooldownLeft > 0) return;
    this.airstrikeTargeting = false;
    this.airstrikeCooldownLeft = AIRSTRIKE_COOLDOWN;

    const clampedX = Math.max(90, Math.min(WORLD_WIDTH - 90, targetX));
    const clampedY = Math.max(90, Math.min(WORLD_HEIGHT - 90, targetY));

    const fromLeft = this.playerFaction === 'ethiopia';
    const startX = fromLeft ? -120 : WORLD_WIDTH + 120;
    const endX = fromLeft ? WORLD_WIDTH + 140 : -140;
    const slope = (clampedY - (fromLeft ? WORLD_HEIGHT * 0.72 : WORLD_HEIGHT * 0.28)) * 0.35;

    this.airstrikes.push({
      id: this.nextFlybyId++,
      faction: this.playerFaction,
      startX,
      startY: clampedY - slope,
      endX,
      endY: clampedY + slope,
      dropX: clampedX,
      dropY: clampedY,
      progress: 0,
      duration: 1.35,
      dropped: false,
    });

    this.orderPings.push({
      x: clampedX,
      y: clampedY,
      color: '#ff7b54',
      life: 1.2,
      maxLife: 1.2,
      isAttack: true,
    });
    gameAudio.playJetFlyby();
    this.addCallout(
      clampedX,
      clampedY - 36,
      this.era === 'adwa_1896' ? 'BARRAGE INBOUND' : 'AIR STRIKE INBOUND',
      '#ffaa64',
      1.15
    );
    this.emitHudSnapshot();
  }

  public triggerElectronicWarfare(): void {
    if (this.screen !== 'PLAYING' || this.ewCooldownLeft > 0) return;
    gameAudio.unlock();
    this.ewCooldownLeft = EW_COOLDOWN;
    gameAudio.playRadarPulse();

    const alive = this.units.filter((u) => u.state !== 'destroyed');
    const friendlies = alive.filter((u) => u.faction === this.playerFaction);
    const enemies = alive.filter((u) => u.faction !== this.playerFaction);

    for (const f of friendlies) {
      f.ewBuffTimer = 7.5;
      f.morale = Math.min(f.maxMorale, f.morale + 18);
      this.spawnRing(f.x, f.y, '#64d8f5', 68);
    }

    for (const e of enemies) {
      const nearFriendly = friendlies.some((f) => Math.hypot(f.x - e.x, f.y - e.y) < 340);
      if (nearFriendly) {
        e.jammedTimer = 6.5;
        this.spawnSparks(e.x, e.y, 4, '#64d8f5');
      }
    }

    const anchor = friendlies[0];
    if (anchor) {
      this.addCallout(
        anchor.x,
        anchor.y - 40,
        this.era === 'adwa_1896' ? 'TACTICAL FORTIFY' : 'EW RADAR JAMMING',
        '#7ae2ff',
        1.15
      );
    }
    this.emitHudSnapshot();
  }

  public purchaseTechUpgrade(id: TechUpgradeId): void {
    if (this.screen !== 'PLAYING') return;
    const currentLevel =
      id === 'armor'
        ? this.techUpgrades.armorLevel
        : id === 'munitions'
          ? this.techUpgrades.munitionsLevel
          : this.techUpgrades.logisticsLevel;
    if (currentLevel >= 3) return;
    const cost = 50 + currentLevel * 35;
    if (this.techCredits < cost) return;

    gameAudio.unlock();
    this.techCredits -= cost;
    gameAudio.playTechUpgrade();

    const friendlies = this.units.filter(
      (u) => u.faction === this.playerFaction && u.state !== 'destroyed'
    );

    if (id === 'armor') {
      this.techUpgrades.armorLevel++;
      for (const u of friendlies) {
        u.armor = Math.min(0.6, u.armor + 0.08);
        u.maxHp = Math.round(u.maxHp * 1.12);
        u.hp = Math.min(u.maxHp, Math.round(u.hp + u.maxHp * 0.18));
        this.spawnRing(u.x, u.y, '#6cd498', 42);
      }
      if (friendlies[0]) {
        this.addCallout(friendlies[0].x, friendlies[0].y - 34, 'ARMOR UPGRADED', '#7be0a0', 1.1);
      }
    } else if (id === 'munitions') {
      this.techUpgrades.munitionsLevel++;
      for (const u of friendlies) {
        u.damage = Math.round(u.damage * 1.16);
        u.meleeDamage = Math.round(u.meleeDamage * 1.14);
        u.range = Math.round(u.range * 1.07);
        this.spawnRing(u.x, u.y, '#f2b75b', 42);
      }
      if (friendlies[0]) {
        this.addCallout(friendlies[0].x, friendlies[0].y - 34, 'MUNITIONS UPGRADED', '#f6cd72', 1.1);
      }
    } else {
      this.techUpgrades.logisticsLevel++;
      for (const u of friendlies) {
        u.speed = Math.round(u.speed * 1.12);
        u.attackCooldown = Math.max(0.45, u.attackCooldown * 0.9);
        this.spawnRing(u.x, u.y, '#6bc6f2', 42);
      }
      if (friendlies[0]) {
        this.addCallout(friendlies[0].x, friendlies[0].y - 34, 'MOBILITY UPGRADED', '#81d4ff', 1.1);
      }
    }

    this.emitHudSnapshot();
  }

  public callReinforcements(): void {
    if (
      this.screen !== 'PLAYING' ||
      this.reinforceDeployed ||
      this.elapsedSec < REINFORCE_UNLOCK_TIME
    ) {
      return;
    }
    gameAudio.unlock();
    this.reinforceDeployed = true;
    const bp = getReinforcementForFaction(this.playerFaction, this.era);
    const unit = this.createUnit(bp, false);

    // Inherit purchased tech upgrades
    unit.armor = Math.min(0.6, unit.armor + this.techUpgrades.armorLevel * 0.08);
    unit.damage = Math.round(unit.damage * Math.pow(1.16, this.techUpgrades.munitionsLevel));
    unit.speed = Math.round(unit.speed * Math.pow(1.12, this.techUpgrades.logisticsLevel));

    unit.selected = true;
    unit.chargeBuffTimer = 4.0;
    this.units.push(unit);
    gameAudio.playChargeHorn(this.playerFaction === 'ethiopia');
    this.spawnRing(unit.x, unit.y, '#e5b54a', 60);
    this.addCallout(unit.x, unit.y - 36, 'REINFORCEMENTS ARRIVED', '#f5d073', 1.15);
    this.emitHudSnapshot();
  }

  public toggleMute(): boolean {
    const muted = gameAudio.toggleMute();
    this.emitHudSnapshot();
    return muted;
  }

  private setupBattle(
    faction: Faction,
    difficulty: Difficulty,
    era: WarEra,
    isTitlePreview: boolean
  ): void {
    this.elapsedSec = 0;
    this.hudTimer = 0;
    this.hitstopTimer = 0;
    this.shakeIntensity = 0;
    this.ethiopiaScore = 0;
    this.italyScore = 0;
    this.chargeCooldownLeft = 0;
    this.airstrikeCooldownLeft = era === 'modern' ? 4 : 8;
    this.ewCooldownLeft = 0;
    this.airstrikeTargeting = false;
    this.techCredits = era === 'modern' ? 55 : 40;
    this.techUpgrades = { armorLevel: 0, munitionsLevel: 0, logisticsLevel: 0 };

    this.reinforceDeployed = false;
    this.aiReinforceDeployed = false;
    this.aiTickTimer = 0.25;
    this.flanksExecuted = 0;
    this.passesCapturedCount = 0;
    this.outcomeReason = '';
    this.projectiles = [];
    this.airstrikes = [];
    this.callouts = [];
    this.orderPings = [];
    this.craters = [];
    this.passes = createInitialPasses();
    this.dragStart = null;
    this.dragCurrent = null;
    this.isDraggingBox = false;

    for (const p of this.particles) p.active = false;

    const enemyFaction: Faction = faction === 'ethiopia' ? 'italy' : 'ethiopia';
    const ethUnits = getRosterForFaction('ethiopia', era).map((bp) =>
      this.createUnit(bp, enemyFaction === 'ethiopia')
    );
    const itaUnits = getRosterForFaction('italy', era).map((bp) =>
      this.createUnit(bp, enemyFaction === 'italy')
    );

    const aiHpMult = difficulty === 'skirmish' ? 0.82 : difficulty === 'veteran' ? 1.16 : 1.0;
    const aiDmgMult = difficulty === 'skirmish' ? 0.8 : difficulty === 'veteran' ? 1.15 : 1.0;

    this.units = [...ethUnits, ...itaUnits];
    for (const u of this.units) {
      if (u.faction === enemyFaction && !isTitlePreview) {
        u.maxHp = Math.round(u.maxHp * aiHpMult);
        u.hp = u.maxHp;
        u.damage = Math.round(u.damage * aiDmgMult);
        u.meleeDamage = Math.round(u.meleeDamage * aiDmgMult);
      }
      if (!isTitlePreview && u.faction === faction && (u.hotkey === 1 || u.hotkey === 2)) {
        u.selected = true;
      }
    }

    this.assignAiOrders();
  }

  private createUnit(bp: RegimentBlueprint, _isAi: boolean): UnitEntity {
    const facing = bp.faction === 'ethiopia' ? -Math.PI * 0.18 : Math.PI * 0.82;
    let aiRole: UnitEntity['aiRole'] = 'capture';
    if (bp.kind === 'cavalry' || bp.kind === 'drone') aiRole = 'flank';
    else if (bp.kind === 'artillery' || bp.kind === 'mlrs') aiRole = 'artillery';
    else if (bp.kind === 'guard') aiRole = 'support';

    return {
      id: bp.id,
      hotkey: bp.hotkey,
      faction: bp.faction,
      kind: bp.kind,
      name: bp.name,
      shortName: bp.shortName,
      commander: bp.commander,
      x: bp.spawn.x,
      y: bp.spawn.y,
      vx: 0,
      vy: 0,
      facing,
      turretFacing: facing,
      hp: bp.maxHp,
      maxHp: bp.maxHp,
      morale: 100,
      maxMorale: 100,
      speed: bp.speed,
      range: bp.range,
      minRange: bp.minRange ?? 0,
      damage: bp.damage,
      attackCooldown: bp.attackCooldown,
      attackTimer: Math.random() * 0.45,
      meleeDamage: bp.meleeDamage,
      meleeRange: bp.meleeRange,
      armor: bp.armor,
      figureCount: bp.figureCount,
      radius: bp.kind === 'artillery' || bp.kind === 'mlrs' ? 28 : bp.kind === 'tank' ? 34 : 30,
      selected: false,
      targetPos: null,
      targetUnitId: null,
      state: 'idle',
      hitFlash: 0,
      muzzleFlash: 0,
      animPhase: Math.random() * Math.PI * 2,
      onHighGround: false,
      inCover: false,
      onRoad: false,
      isAirborne: Boolean(bp.isAirborne || bp.kind === 'drone'),
      flankedTimer: 0,
      chargeBuffTimer: 0,
      ewBuffTimer: 0,
      jammedTimer: 0,
      rallyCooldown: 0,
      recoilOffset: 0,
      squash: 1,
      aiRole,
      assignedPassId: null,
      killedCount: 0,
    };
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('blur', this.handleBlur);
    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    this.canvas.addEventListener('contextmenu', this.handleContextMenu);
  }

  private handleContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private handleBlur = (): void => {
    this.dragStart = null;
    this.dragCurrent = null;
    this.isDraggingBox = false;
  };

  private handleResize = (): void => {
    this.resize();
  };

  private resize(): void {
    const parent = this.canvas.parentElement;
    const width = parent ? parent.clientWidth : window.innerWidth;
    const height = parent ? parent.clientHeight : window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.canvas.width = Math.max(1, Math.floor(width * dpr));
    this.canvas.height = Math.max(1, Math.floor(height * dpr));
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const usableW = Math.max(320, width - 20);
    const usableH = Math.max(240, height - HUD_TOP_SAFE - HUD_BOTTOM_SAFE);
    const scale = Math.min(usableW / WORLD_WIDTH, usableH / WORLD_HEIGHT);
    const offsetX = (width - WORLD_WIDTH * scale) * 0.5;
    const offsetY = HUD_TOP_SAFE + (usableH - WORLD_HEIGHT * scale) * 0.5;

    this.view = { scale, offsetX, offsetY, width, height };
  }

  private screenToWorld(clientX: number, clientY: number): Vec2 {
    const rect = this.canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    return {
      x: (sx - this.view.offsetX) / this.view.scale,
      y: (sy - this.view.offsetY) / this.view.scale,
    };
  }

  private handlePointerDown = (e: PointerEvent): void => {
    if (this.screen !== 'PLAYING') return;
    gameAudio.unlock();
    const world = this.screenToWorld(e.clientX, e.clientY);

    if (this.airstrikeTargeting) {
      if (e.button === 2) {
        this.airstrikeTargeting = false;
        this.emitHudSnapshot();
        return;
      }
      this.dispatchAirstrike(world.x, world.y);
      return;
    }

    if (e.button === 2) {
      this.issueContextualOrder(world);
      return;
    }

    this.pointerDownPos = { x: e.clientX, y: e.clientY };
    this.dragStart = world;
    this.dragCurrent = world;
    this.isDraggingBox = false;
  };

  private handlePointerMove = (e: PointerEvent): void => {
    const world = this.screenToWorld(e.clientX, e.clientY);
    this.hoverWorld = world;

    if (!this.pointerDownPos || !this.dragStart) return;
    const moveDist = Math.hypot(
      e.clientX - this.pointerDownPos.x,
      e.clientY - this.pointerDownPos.y
    );
    if (moveDist > 12) {
      this.isDraggingBox = true;
    }
    this.dragCurrent = world;
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (this.screen !== 'PLAYING') {
      this.pointerDownPos = null;
      this.dragStart = null;
      this.dragCurrent = null;
      this.isDraggingBox = false;
      return;
    }

    if (e.button === 2) return;
    const world = this.screenToWorld(e.clientX, e.clientY);

    if (this.isDraggingBox && this.dragStart && this.dragCurrent) {
      const minX = Math.min(this.dragStart.x, this.dragCurrent.x);
      const maxX = Math.max(this.dragStart.x, this.dragCurrent.x);
      const minY = Math.min(this.dragStart.y, this.dragCurrent.y);
      const maxY = Math.max(this.dragStart.y, this.dragCurrent.y);

      let found = 0;
      for (const u of this.units) {
        if (u.faction !== this.playerFaction || u.state === 'destroyed') continue;
        const inBox = u.x >= minX && u.x <= maxX && u.y >= minY && u.y <= maxY;
        if (inBox) {
          u.selected = true;
          found++;
        } else if (!e.shiftKey) {
          u.selected = false;
        }
      }
      if (found > 0) gameAudio.playSelect();
      this.emitHudSnapshot();
    } else if (this.pointerDownPos) {
      const clickedFriendly = this.findUnitAt(world.x, world.y, this.playerFaction, 42);
      if (clickedFriendly) {
        if (e.shiftKey) {
          clickedFriendly.selected = !clickedFriendly.selected;
        } else {
          this.units.forEach((u) => {
            if (u.faction === this.playerFaction) u.selected = false;
          });
          clickedFriendly.selected = true;
        }
        gameAudio.playSelect();
        this.emitHudSnapshot();
      } else {
        const hasSelected = this.units.some(
          (u) => u.faction === this.playerFaction && u.selected && u.state !== 'destroyed'
        );
        if (hasSelected) {
          this.issueContextualOrder(world);
        }
      }
    }

    this.pointerDownPos = null;
    this.dragStart = null;
    this.dragCurrent = null;
    this.isDraggingBox = false;
  };

  private findUnitAt(x: number, y: number, faction: Faction | 'any', padding = 38): UnitEntity | null {
    let best: UnitEntity | null = null;
    let bestDist = Infinity;
    for (const u of this.units) {
      if (u.state === 'destroyed') continue;
      if (faction !== 'any' && u.faction !== faction) continue;
      const d = Math.hypot(u.x - x, u.y - y);
      if (d <= u.radius + padding * 0.55 && d < bestDist) {
        best = u;
        bestDist = d;
      }
    }
    return best;
  }

  private issueContextualOrder(world: Vec2): void {
    const selected = this.units.filter(
      (u) => u.faction === this.playerFaction && u.selected && u.state !== 'destroyed'
    );
    if (selected.length === 0) return;

    const enemyFaction: Faction = this.playerFaction === 'ethiopia' ? 'italy' : 'ethiopia';
    const enemyTarget = this.findUnitAt(world.x, world.y, enemyFaction, 44);

    if (enemyTarget) {
      for (const u of selected) {
        if (u.state === 'routing') continue;
        u.targetUnitId = enemyTarget.id;
        u.targetPos = null;
      }
      this.orderPings.push({
        x: enemyTarget.x,
        y: enemyTarget.y,
        color: '#e65a47',
        life: 0.65,
        maxLife: 0.65,
        isAttack: true,
      });
      gameAudio.playOrderClick(true);
      return;
    }

    const clamped = pushOutOfBlockers(world.x, world.y, 18);
    const avgX = selected.reduce((s, u) => s + u.x, 0) / selected.length;
    const avgY = selected.reduce((s, u) => s + u.y, 0) / selected.length;
    const dirAng = Math.atan2(clamped.y - avgY, clamped.x - avgX);
    const perpX = -Math.sin(dirAng);
    const perpY = Math.cos(dirAng);
    const spacing = 68;

    selected.forEach((u, idx) => {
      if (u.state === 'routing') return;
      const offset = (idx - (selected.length - 1) / 2) * spacing;
      const rawX = clamped.x + perpX * offset;
      const rawY = clamped.y + perpY * offset;
      const dest = u.isAirborne
        ? {
            x: Math.max(55, Math.min(WORLD_WIDTH - 55, rawX)),
            y: Math.max(65, Math.min(WORLD_HEIGHT - 65, rawY)),
          }
        : pushOutOfBlockers(rawX, rawY, u.radius * 0.6);
      u.targetPos = dest;
      u.targetUnitId = null;
    });

    this.orderPings.push({
      x: clamped.x,
      y: clamped.y,
      color: '#e9c05c',
      life: 0.55,
      maxLife: 0.55,
      isAttack: false,
    });
    gameAudio.playOrderClick(false);
  }

  private startLoop(): void {
    this.lastTime = performance.now();
    const tick = (now: number) => {
      const rawDt = (now - this.lastTime) / 1000;
      this.lastTime = now;
      const dt = Math.min(rawDt, 0.05);

      this.animTime += dt;
      if (this.screen === 'PLAYING') {
        this.update(dt);
      } else if (this.screen === 'TITLE_MENU') {
        this.updateParticles(dt * 0.5);
      }

      this.render();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private update(dt: number): void {
    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
      this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 14);
      this.updateParticles(dt * 0.3);
      return;
    }

    this.elapsedSec += dt;
    this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 18);
    if (this.chargeCooldownLeft > 0) {
      this.chargeCooldownLeft = Math.max(0, this.chargeCooldownLeft - dt);
    }
    if (this.airstrikeCooldownLeft > 0) {
      this.airstrikeCooldownLeft = Math.max(0, this.airstrikeCooldownLeft - dt);
    }
    if (this.ewCooldownLeft > 0) {
      this.ewCooldownLeft = Math.max(0, this.ewCooldownLeft - dt);
    }

    // Passive command tech credits accumulation
    this.techCredits = Math.min(999, this.techCredits + (this.era === 'modern' ? 3.2 : 2.3) * dt);

    const enemyFaction: Faction = this.playerFaction === 'ethiopia' ? 'italy' : 'ethiopia';
    const aiReinfTime = this.difficulty === 'skirmish' ? 72 : this.difficulty === 'veteran' ? 46 : 56;
    if (!this.aiReinforceDeployed && this.elapsedSec >= aiReinfTime) {
      this.aiReinforceDeployed = true;
      const bp = getReinforcementForFaction(enemyFaction, this.era);
      const reinf = this.createUnit(bp, true);
      this.units.push(reinf);
      this.addCallout(reinf.x, reinf.y - 34, 'ENEMY REINFORCEMENTS', '#f08b72', 1.1);
    }

    this.aiTickTimer -= dt;
    if (this.aiTickTimer <= 0) {
      this.aiTickTimer = this.difficulty === 'veteran' ? 1.1 : 1.5;
      this.assignAiOrders();
    }

    this.updateUnits(dt);
    this.updateAirstrikes(dt);
    this.updateProjectiles(dt);
    this.updatePasses(dt);
    this.updateParticles(dt);
    this.updateCallouts(dt);
    this.checkVictoryConditions();

    this.hudTimer += dt;
    if (this.hudTimer >= 0.1) {
      this.hudTimer = 0;
      this.emitHudSnapshot();
    }
  }

  private assignAiOrders(): void {
    const enemyFaction: Faction = this.playerFaction === 'ethiopia' ? 'italy' : 'ethiopia';
    const aiUnits = this.units.filter(
      (u) => u.faction === enemyFaction && u.state !== 'destroyed' && u.state !== 'routing'
    );
    const playerUnits = this.units.filter(
      (u) => u.faction === this.playerFaction && u.state !== 'destroyed'
    );
    if (aiUnits.length === 0 || playerUnits.length === 0) return;

    const passList = [...this.passes].sort((a, b) => {
      const scoreA = a.owner === enemyFaction ? 2 : a.owner === 'neutral' ? 0 : 1;
      const scoreB = b.owner === enemyFaction ? 2 : b.owner === 'neutral' ? 0 : 1;
      return scoreA - scoreB;
    });

    aiUnits.forEach((u, idx) => {
      if (u.kind === 'artillery' || u.kind === 'mlrs') {
        const nearestEnemy = this.findNearestEnemy(u, playerUnits);
        if (nearestEnemy) {
          const dist = Math.hypot(nearestEnemy.x - u.x, nearestEnemy.y - u.y);
          if (dist < 175) {
            const home = enemyFaction === 'italy' ? { x: 1410, y: 180 } : { x: 195, y: 765 };
            u.targetPos = home;
            u.targetUnitId = null;
            return;
          }
          u.targetUnitId = nearestEnemy.id;
          u.targetPos = null;
        }
        return;
      }

      if (u.kind === 'cavalry' || u.kind === 'drone') {
        const artillery = playerUnits.find(
          (p) => p.kind === 'artillery' || p.kind === 'mlrs'
        );
        const target =
          artillery && u.hp > u.maxHp * 0.45
            ? artillery
            : this.findNearestEnemy(u, playerUnits);
        if (target) {
          u.targetUnitId = target.id;
          u.targetPos = null;
        }
        return;
      }

      const pass = passList[idx % passList.length];
      if (!pass) return;
      const distToPass = Math.hypot(pass.x - u.x, pass.y - u.y);

      const nearbyThreat = playerUnits
        .filter((p) => Math.hypot(p.x - u.x, p.y - u.y) < (u.kind === 'spear' ? 180 : 220))
        .sort((a, b) => Math.hypot(a.x - u.x, a.y - u.y) - Math.hypot(b.x - u.x, b.y - u.y))[0];

      if (nearbyThreat && (distToPass < 155 || u.hp > u.maxHp * 0.3)) {
        u.targetUnitId = nearbyThreat.id;
        u.targetPos = null;
      } else if (distToPass > 55) {
        const jitterX = ((idx % 3) - 1) * 34;
        const jitterY = (Math.floor(idx / 3) - 0.5) * 30;
        u.targetPos = pushOutOfBlockers(pass.x + jitterX, pass.y + jitterY, u.radius * 0.5);
        u.targetUnitId = null;
      } else {
        u.targetPos = null;
      }
    });
  }

  private findNearestEnemy(unit: UnitEntity, enemies: UnitEntity[]): UnitEntity | null {
    let best: UnitEntity | null = null;
    let bestDist = Infinity;
    for (const e of enemies) {
      if (e.state === 'destroyed') continue;
      const d = Math.hypot(e.x - unit.x, e.y - unit.y);
      if (d < bestDist) {
        best = e;
        bestDist = d;
      }
    }
    return best;
  }

  private updateUnits(dt: number): void {
    const aliveUnits = this.units.filter((u) => u.state !== 'destroyed');

    for (const u of aliveUnits) {
      if (u.hitFlash > 0) u.hitFlash = Math.max(0, u.hitFlash - dt * 5);
      if (u.muzzleFlash > 0) u.muzzleFlash = Math.max(0, u.muzzleFlash - dt * 8);
      if (u.flankedTimer > 0) u.flankedTimer = Math.max(0, u.flankedTimer - dt);
      if (u.chargeBuffTimer > 0) u.chargeBuffTimer = Math.max(0, u.chargeBuffTimer - dt);
      if (u.ewBuffTimer > 0) u.ewBuffTimer = Math.max(0, u.ewBuffTimer - dt);
      if (u.jammedTimer > 0) u.jammedTimer = Math.max(0, u.jammedTimer - dt);
      if (u.recoilOffset > 0) u.recoilOffset = Math.max(0, u.recoilOffset - dt * 28);
      u.squash += (1 - u.squash) * Math.min(1, dt * 12);

      const jamMult = u.jammedTimer > 0 ? 0.65 : 1.0;
      u.attackTimer = Math.max(0, u.attackTimer - dt * jamMult);

      const terrain = sampleTerrain(u.x, u.y);
      u.onHighGround = !u.isAirborne && terrain.highGround;
      u.inCover = !u.isAirborne && terrain.inCover;
      u.onRoad = !u.isAirborne && terrain.onRoad;

      const nearbyGuard = aliveUnits.some(
        (a) =>
          a.faction === u.faction &&
          a.kind === 'guard' &&
          a.id !== u.id &&
          a.state !== 'routing' &&
          Math.hypot(a.x - u.x, a.y - u.y) < 165
      );
      if (u.state !== 'routing') {
        const recoverRate =
          (nearbyGuard ? 4.2 : 2.1) + (u.onHighGround ? 0.8 : 0) + (u.ewBuffTimer > 0 ? 2.0 : 0);
        u.morale = Math.min(u.maxMorale, u.morale + recoverRate * dt);
      } else {
        const retreatX = u.faction === 'ethiopia' ? 75 : WORLD_WIDTH - 75;
        const retreatY = u.faction === 'ethiopia' ? WORLD_HEIGHT - 85 : 85;
        const ang = Math.atan2(retreatY - u.y, retreatX - u.x);
        const speed = u.speed * 1.15;
        u.vx = Math.cos(ang) * speed;
        u.vy = Math.sin(ang) * speed;
        u.facing = ang;
        u.turretFacing = ang;
        u.x += u.vx * dt;
        u.y += u.vy * dt;
        if (!u.isAirborne) {
          const safe = pushOutOfBlockers(u.x, u.y, u.radius * 0.5);
          u.x = safe.x;
          u.y = safe.y;
        }
        u.morale = Math.min(u.maxMorale, u.morale + 6.5 * dt);
        if (u.morale >= 48) {
          u.state = 'idle';
          this.addCallout(u.x, u.y - 28, 'RALLIED', '#d8d0b8', 0.9);
        }
        u.animPhase += dt * 11;
        continue;
      }

      const enemies = aliveUnits.filter((e) => e.faction !== u.faction);
      let target: UnitEntity | null = u.targetUnitId
        ? enemies.find((e) => e.id === u.targetUnitId) ?? null
        : null;
      if (u.targetUnitId && !target) {
        u.targetUnitId = null;
      }

      const effRange = u.range * (u.onHighGround ? 1.2 : 1.0);
      if (!target && !u.targetPos) {
        const auto = this.findNearestEnemy(u, enemies);
        if (auto && Math.hypot(auto.x - u.x, auto.y - u.y) <= effRange * 1.08) {
          target = auto;
        }
      }

      let firingTarget: UnitEntity | null = target;
      if (!firingTarget && u.range > u.meleeRange + 15) {
        const nearest = this.findNearestEnemy(u, enemies);
        if (nearest) {
          const d = Math.hypot(nearest.x - u.x, nearest.y - u.y);
          if (d <= effRange && d >= u.minRange) {
            firingTarget = nearest;
          }
        }
      }

      let desiredMove: Vec2 | null = null;
      const chargeSpeedMult = u.chargeBuffTimer > 0 ? 1.38 : 1.0;
      const roadSpeedMult = u.onRoad ? 1.18 : 1.0;
      const coverSlowMult = u.inCover && u.kind === 'cavalry' ? 0.84 : 1.0;
      const moveSpeed = u.speed * chargeSpeedMult * roadSpeedMult * coverSlowMult;

      if (target) {
        const dist = Math.hypot(target.x - u.x, target.y - u.y);
        const stopDist =
          u.kind === 'spear' || u.kind === 'cavalry' ? u.meleeRange * 0.72 : effRange * 0.84;
        if (dist > stopDist) {
          desiredMove = { x: target.x, y: target.y };
        }
      } else if (u.targetPos) {
        const dist = Math.hypot(u.targetPos.x - u.x, u.targetPos.y - u.y);
        if (dist > 14) {
          desiredMove = u.targetPos;
        } else {
          u.targetPos = null;
        }
      }

      if (desiredMove) {
        const ang = Math.atan2(desiredMove.y - u.y, desiredMove.x - u.x);
        u.vx = Math.cos(ang) * moveSpeed;
        u.vy = Math.sin(ang) * moveSpeed;
        u.facing = this.lerpAngle(u.facing, ang, Math.min(1, dt * 7));
        if (!firingTarget) {
          u.turretFacing = this.lerpAngle(u.turretFacing, u.facing, Math.min(1, dt * 6));
        }
        u.state = u.chargeBuffTimer > 0 ? 'charging' : 'marching';
        u.animPhase += dt * (u.kind === 'cavalry' || u.isAirborne ? 14 : 9);

        if (!u.isAirborne && Math.random() < (u.kind === 'cavalry' || u.kind === 'tank' ? 0.28 : 0.1)) {
          this.spawnParticle({
            x: u.x + (Math.random() - 0.5) * 24,
            y: u.y + 8 + (Math.random() - 0.5) * 14,
            vx: -u.vx * 0.15 + (Math.random() - 0.5) * 12,
            vy: -6 + (Math.random() - 0.5) * 8,
            size: 4 + Math.random() * 4,
            maxSize: 12,
            life: 0.45 + Math.random() * 0.25,
            color: '#c8ab7c',
            alpha: 0.36,
            kind: 'dust',
          });
        }
      } else {
        u.vx *= 0.65;
        u.vy *= 0.65;
        u.state = 'idle';
        u.animPhase += dt * (u.isAirborne ? 10 : 2.4);
      }

      let sepX = 0;
      let sepY = 0;
      for (const other of aliveUnits) {
        if (other.id === u.id || other.isAirborne !== u.isAirborne) continue;
        const dx = u.x - other.x;
        const dy = u.y - other.y;
        const dist = Math.hypot(dx, dy);
        const minDist = u.faction === other.faction ? 44 : 34;
        if (dist > 0.1 && dist < minDist) {
          const push = ((minDist - dist) / minDist) * 70;
          sepX += (dx / dist) * push;
          sepY += (dy / dist) * push;
        }
      }

      u.x += (u.vx + sepX) * dt;
      u.y += (u.vy + sepY) * dt;
      if (u.isAirborne) {
        u.x = Math.max(48, Math.min(WORLD_WIDTH - 48, u.x));
        u.y = Math.max(66, Math.min(WORLD_HEIGHT - 66, u.y));
      } else {
        const clamped = pushOutOfBlockers(u.x, u.y, u.radius * 0.5);
        u.x = clamped.x;
        u.y = clamped.y;
      }

      if (firingTarget) {
        const angToEnemy = Math.atan2(firingTarget.y - u.y, firingTarget.x - u.x);
        u.turretFacing = this.lerpAngle(u.turretFacing, angToEnemy, Math.min(1, dt * 9));
      }

      if (firingTarget && u.attackTimer <= 0) {
        const dist = Math.hypot(firingTarget.x - u.x, firingTarget.y - u.y);
        const angToEnemy = Math.atan2(firingTarget.y - u.y, firingTarget.x - u.x);

        if (dist <= u.meleeRange + firingTarget.radius * 0.35 && !u.isAirborne) {
          u.facing = this.lerpAngle(u.facing, angToEnemy, 0.45);
          u.state = 'melee';
          u.attackTimer = u.attackCooldown;
          u.squash = 1.14;
          const bonusMult =
            (u.chargeBuffTimer > 0 ? 1.32 : 1.0) *
            (u.onHighGround && !firingTarget.onHighGround ? 1.18 : 1.0);
          this.applyDamage(u, firingTarget, u.meleeDamage * bonusMult, true);
          gameAudio.playMeleeClash();
          this.spawnSparks(
            (u.x + firingTarget.x) * 0.5,
            (u.y + firingTarget.y) * 0.5,
            5,
            '#f4d68c'
          );
        } else if (dist <= effRange && dist >= u.minRange && u.range > u.meleeRange + 15) {
          if (u.kind !== 'tank' && u.kind !== 'ifv' && u.kind !== 'mlrs') {
            u.facing = this.lerpAngle(u.facing, angToEnemy, 0.35);
          }
          u.turretFacing = angToEnemy;
          u.state = 'firing';
          u.attackTimer = u.attackCooldown;
          u.muzzleFlash = 1;

          if (u.kind === 'artillery') {
            u.recoilOffset = 7;
            this.fireArtillery(u, firingTarget);
          } else if (u.kind === 'mlrs') {
            u.recoilOffset = 5;
            this.fireMlrsSalvo(u, firingTarget);
          } else if (u.kind === 'tank') {
            u.recoilOffset = 6;
            this.fireTankCannon(u, firingTarget);
          } else if (u.kind === 'atgm') {
            this.fireMissile(u, firingTarget);
          } else if (u.kind === 'drone') {
            this.fireDroneStrike(u, firingTarget);
          } else {
            this.fireVolley(u, firingTarget);
          }
        }
      }
    }
  }

  private updateAirstrikes(dt: number): void {
    const aliveUnits = this.units.filter((u) => u.state !== 'destroyed');

    for (let i = this.airstrikes.length - 1; i >= 0; i--) {
      const s = this.airstrikes[i];
      s.progress += dt / s.duration;

      const x = s.startX + (s.endX - s.startX) * s.progress;
      const y = s.startY + (s.endY - s.startY) * s.progress;

      if (Math.random() < 0.75) {
        this.spawnParticle({
          x,
          y: y - 48,
          vx: 0,
          vy: 0,
          size: 4,
          maxSize: 11,
          life: 0.45,
          color: '#efeae0',
          alpha: 0.45,
          kind: 'smoke',
        });
      }

      if (!s.dropped && s.progress >= 0.48) {
        s.dropped = true;
        gameAudio.playArtilleryImpact();
        this.shakeIntensity = Math.max(this.shakeIntensity, 9.5);
        this.hitstopTimer = Math.max(this.hitstopTimer, 0.052);

        const offsets = [
          { dx: 0, dy: 0 },
          { dx: -36, dy: -18 },
          { dx: 38, dy: 20 },
        ];
        for (const off of offsets) {
          const bx = s.dropX + off.dx;
          const by = s.dropY + off.dy;
          if (this.craters.length < 34) {
            this.craters.push({ x: bx, y: by, r: 14 });
          }
          this.spawnRing(bx, by, '#ff9d47', 88);
          for (let k = 0; k < 14; k++) {
            const ang = Math.random() * Math.PI * 2;
            const spd = 35 + Math.random() * 115;
            this.spawnParticle({
              x: bx,
              y: by,
              vx: Math.cos(ang) * spd,
              vy: Math.sin(ang) * spd - 14,
              size: k < 5 ? 10 : 7,
              maxSize: 30,
              life: 0.7 + Math.random() * 0.45,
              color: k < 5 ? '#ff9f43' : '#d6cab8',
              alpha: k < 5 ? 0.92 : 0.65,
              kind: k < 5 ? 'spark' : 'smoke',
            });
          }
        }

        for (const u of aliveUnits) {
          if (u.faction === s.faction) continue;
          const d = Math.hypot(u.x - s.dropX, u.y - s.dropY);
          if (d <= 125) {
            const falloff = 1 - Math.min(0.55, d / 145);
            this.applyDamage(null, u, 86 * falloff, false, true);
          }
        }
      }

      if (s.progress >= 1) {
        this.airstrikes.splice(i, 1);
      }
    }
  }

  private fireVolley(attacker: UnitEntity, target: UnitEntity): void {
    gameAudio.playRifleVolley(attacker.kind === 'guard' || attacker.kind === 'ifv' ? 1.2 : 0.95);
    const dmg = attacker.damage * (attacker.chargeBuffTimer > 0 ? 1.2 : 1.0);
    const ang = Math.atan2(target.y - attacker.y, target.x - attacker.x);
    const muzzleX = attacker.x + Math.cos(ang) * 20;
    const muzzleY = attacker.y + Math.sin(ang) * 20;

    for (let i = 0; i < 2; i++) {
      this.projectiles.push({
        id: this.nextProjectileId++,
        faction: attacker.faction,
        kind: 'bullet',
        x: muzzleX,
        y: muzzleY,
        startX: muzzleX + (Math.random() - 0.5) * 14,
        startY: muzzleY + (Math.random() - 0.5) * 14,
        targetX: target.x + (Math.random() - 0.5) * 22,
        targetY: target.y + (Math.random() - 0.5) * 22,
        progress: 0,
        duration: 0.16 + Math.random() * 0.06,
        arcHeight: 8,
        damage: dmg * 0.5,
        splashRadius: 0,
        sourceUnitId: attacker.id,
        targetUnitId: target.id,
      });
    }

    for (let i = 0; i < 3; i++) {
      this.spawnParticle({
        x: muzzleX + (Math.random() - 0.5) * 16,
        y: muzzleY + (Math.random() - 0.5) * 12,
        vx: Math.cos(ang) * (18 + Math.random() * 22) + (Math.random() - 0.5) * 16,
        vy: Math.sin(ang) * (18 + Math.random() * 22) - 8,
        size: 5 + Math.random() * 4,
        maxSize: 16,
        life: 0.7 + Math.random() * 0.35,
        color: '#e5dfd1',
        alpha: 0.52,
        kind: 'smoke',
      });
    }
  }

  private fireTankCannon(attacker: UnitEntity, target: UnitEntity): void {
    gameAudio.playCannonFire();
    const ang = Math.atan2(target.y - attacker.y, target.x - attacker.x);
    const muzzleX = attacker.x + Math.cos(ang) * 24;
    const muzzleY = attacker.y + Math.sin(ang) * 24;
    const dmg = attacker.damage * (attacker.chargeBuffTimer > 0 ? 1.2 : 1.0);

    this.projectiles.push({
      id: this.nextProjectileId++,
      faction: attacker.faction,
      kind: 'shell',
      x: muzzleX,
      y: muzzleY,
      startX: muzzleX,
      startY: muzzleY,
      targetX: target.x + (Math.random() - 0.5) * 12,
      targetY: target.y + (Math.random() - 0.5) * 12,
      progress: 0,
      duration: 0.25,
      arcHeight: 14,
      damage: dmg,
      splashRadius: 34,
      sourceUnitId: attacker.id,
      targetUnitId: target.id,
    });

    for (let i = 0; i < 6; i++) {
      this.spawnParticle({
        x: muzzleX,
        y: muzzleY,
        vx: Math.cos(ang) * (32 + Math.random() * 28),
        vy: Math.sin(ang) * (32 + Math.random() * 28) - 6,
        size: 7,
        maxSize: 20,
        life: 0.55,
        color: i < 2 ? '#ffd26b' : '#ddd5c5',
        alpha: i < 2 ? 0.9 : 0.55,
        kind: 'smoke',
      });
    }
  }

  private fireMissile(attacker: UnitEntity, target: UnitEntity): void {
    gameAudio.playMissileLaunch();
    const ang = Math.atan2(target.y - attacker.y, target.x - attacker.x);
    const muzzleX = attacker.x + Math.cos(ang) * 16;
    const muzzleY = attacker.y + Math.sin(ang) * 16;
    const bonusVsArmor = target.kind === 'tank' || target.kind === 'ifv' ? 1.38 : 1.0;
    const dmg = attacker.damage * bonusVsArmor * (attacker.chargeBuffTimer > 0 ? 1.2 : 1.0);

    this.projectiles.push({
      id: this.nextProjectileId++,
      faction: attacker.faction,
      kind: 'missile',
      x: muzzleX,
      y: muzzleY,
      startX: muzzleX,
      startY: muzzleY,
      targetX: target.x,
      targetY: target.y,
      progress: 0,
      duration: 0.34,
      arcHeight: 28,
      damage: dmg,
      splashRadius: 26,
      sourceUnitId: attacker.id,
      targetUnitId: target.id,
    });
  }

  private fireDroneStrike(attacker: UnitEntity, target: UnitEntity): void {
    gameAudio.playMissileLaunch();
    const dmg = attacker.damage * (attacker.chargeBuffTimer > 0 ? 1.2 : 1.0);
    this.projectiles.push({
      id: this.nextProjectileId++,
      faction: attacker.faction,
      kind: 'laser',
      x: attacker.x,
      y: attacker.y - 26,
      startX: attacker.x,
      startY: attacker.y - 26,
      targetX: target.x,
      targetY: target.y,
      progress: 0,
      duration: 0.22,
      arcHeight: 0,
      damage: dmg,
      splashRadius: 22,
      sourceUnitId: attacker.id,
      targetUnitId: target.id,
    });
  }

  private fireMlrsSalvo(attacker: UnitEntity, target: UnitEntity): void {
    gameAudio.playMissileLaunch();
    const ang = Math.atan2(target.y - attacker.y, target.x - attacker.x);
    const muzzleX = attacker.x + Math.cos(ang) * 20;
    const muzzleY = attacker.y + Math.sin(ang) * 20;
    const dist = Math.hypot(target.x - attacker.x, target.y - attacker.y);
    const dmg = (attacker.damage * (attacker.chargeBuffTimer > 0 ? 1.2 : 1.0)) / 3;

    for (let i = 0; i < 3; i++) {
      this.projectiles.push({
        id: this.nextProjectileId++,
        faction: attacker.faction,
        kind: 'rocket',
        x: muzzleX,
        y: muzzleY,
        startX: muzzleX + (Math.random() - 0.5) * 14,
        startY: muzzleY + (Math.random() - 0.5) * 14,
        targetX: target.x + (Math.random() - 0.5) * 58,
        targetY: target.y + (Math.random() - 0.5) * 58,
        progress: -i * 0.14,
        duration: Math.max(0.55, Math.min(1.05, dist / 390)),
        arcHeight: Math.min(135, 65 + dist * 0.17),
        damage: dmg,
        splashRadius: 56,
        sourceUnitId: attacker.id,
        targetUnitId: target.id,
      });
    }
    this.shakeIntensity = Math.max(this.shakeIntensity, 2.8);
  }

  private fireArtillery(attacker: UnitEntity, target: UnitEntity): void {
    gameAudio.playCannonFire();
    const ang = Math.atan2(target.y - attacker.y, target.x - attacker.x);
    const muzzleX = attacker.x + Math.cos(ang) * 22;
    const muzzleY = attacker.y + Math.sin(ang) * 22;
    const dist = Math.hypot(target.x - attacker.x, target.y - attacker.y);

    this.projectiles.push({
      id: this.nextProjectileId++,
      faction: attacker.faction,
      kind: 'shell',
      x: muzzleX,
      y: muzzleY,
      startX: muzzleX,
      startY: muzzleY,
      targetX: target.x + (Math.random() - 0.5) * 28,
      targetY: target.y + (Math.random() - 0.5) * 28,
      progress: 0,
      duration: Math.max(0.55, Math.min(1.15, dist / 350)),
      arcHeight: Math.min(130, 58 + dist * 0.16),
      damage: attacker.damage * (attacker.chargeBuffTimer > 0 ? 1.2 : 1.0),
      splashRadius: 68,
      sourceUnitId: attacker.id,
      targetUnitId: target.id,
    });

    for (let i = 0; i < 9; i++) {
      this.spawnParticle({
        x: muzzleX + (Math.random() - 0.5) * 14,
        y: muzzleY + (Math.random() - 0.5) * 10,
        vx: Math.cos(ang) * (25 + Math.random() * 35) + (Math.random() - 0.5) * 24,
        vy: Math.sin(ang) * (25 + Math.random() * 35) - 10,
        size: 8 + Math.random() * 6,
        maxSize: 28,
        life: 1.0 + Math.random() * 0.55,
        color: i < 2 ? '#f5b75a' : '#d8d0c0',
        alpha: i < 2 ? 0.85 : 0.58,
        kind: 'smoke',
      });
    }
    this.shakeIntensity = Math.max(this.shakeIntensity, 3.2);
  }

  private updateProjectiles(dt: number): void {
    const aliveUnits = this.units.filter((u) => u.state !== 'destroyed');

    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.progress += dt / p.duration;
      if (p.progress < 0) continue;

      const t = Math.min(1, p.progress);
      p.x = p.startX + (p.targetX - p.startX) * t;
      p.y = p.startY + (p.targetY - p.startY) * t;

      if ((p.kind === 'shell' || p.kind === 'rocket' || p.kind === 'missile') && Math.random() < 0.72) {
        const z = Math.sin(t * Math.PI) * p.arcHeight;
        this.spawnParticle({
          x: p.x,
          y: p.y - z,
          vx: (Math.random() - 0.5) * 8,
          vy: -4,
          size: p.kind === 'rocket' ? 4.5 : 3.2,
          maxSize: 10,
          life: 0.35,
          color: p.kind === 'rocket' || p.kind === 'missile' ? '#efe5d2' : '#dad2c2',
          alpha: 0.45,
          kind: 'smoke',
        });
      }

      if (p.progress >= 1) {
        const source = this.units.find((u) => u.id === p.sourceUnitId) ?? null;
        if (p.splashRadius > 0) {
          this.detonateSplash(p, source, aliveUnits);
        } else if (p.targetUnitId) {
          const victim = aliveUnits.find((u) => u.id === p.targetUnitId);
          if (victim) {
            this.applyDamage(source, victim, p.damage, false);
          }
        }
        this.projectiles.splice(i, 1);
      }
    }
  }

  private detonateSplash(p: Projectile, source: UnitEntity | null, aliveUnits: UnitEntity[]): void {
    const heavy = p.splashRadius >= 48;
    if (heavy) {
      gameAudio.playArtilleryImpact();
      this.shakeIntensity = Math.max(this.shakeIntensity, 5.5);
      this.hitstopTimer = Math.max(this.hitstopTimer, 0.032);
      if (this.craters.length < 34) {
        this.craters.push({ x: p.targetX, y: p.targetY, r: 9 + Math.random() * 6 });
      }
    } else {
      gameAudio.playRifleVolley(1.1);
    }

    this.spawnRing(p.targetX, p.targetY, '#f0a64c', p.splashRadius * 0.85);
    const count = heavy ? 14 : 7;
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 25 + Math.random() * (heavy ? 85 : 50);
      this.spawnParticle({
        x: p.targetX,
        y: p.targetY,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 14,
        size: i < 4 ? 8 : 5,
        maxSize: heavy ? 24 : 15,
        life: 0.45 + Math.random() * 0.45,
        color: i < 4 ? '#f08c3a' : '#c9bca8',
        alpha: i < 4 ? 0.9 : 0.62,
        kind: i < 4 ? 'spark' : 'smoke',
      });
    }

    for (const u of aliveUnits) {
      if (u.faction === p.faction) continue;
      const d = Math.hypot(u.x - p.targetX, u.y - p.targetY);
      if (d <= p.splashRadius + u.radius * 0.6) {
        const falloff = 1 - Math.min(0.65, d / (p.splashRadius + 30));
        this.applyDamage(source, u, p.damage * falloff, false, heavy);
      }
    }
  }

  private applyDamage(
    attacker: UnitEntity | null,
    victim: UnitEntity,
    rawDmg: number,
    isMelee: boolean,
    isArtillery = false
  ): void {
    if (victim.state === 'destroyed') return;

    const ewBonus = victim.ewBuffTimer > 0 ? 0.22 : 0;
    const effArmor = Math.min(0.7, victim.armor + ewBonus);
    let dmg = rawDmg * (1 - effArmor);

    if (!isArtillery) {
      if (victim.onHighGround) dmg *= 0.78;
      if (victim.inCover && !isMelee) dmg *= 0.72;
    }

    let isFlank = false;
    if (attacker && !isArtillery) {
      const incomingAng = Math.atan2(attacker.y - victim.y, attacker.x - victim.x);
      const diff = Math.abs(this.normalizeAngle(incomingAng - victim.facing));
      if (diff > 1.15) {
        isFlank = true;
        dmg *= attacker.kind === 'cavalry' || attacker.kind === 'drone' ? 1.48 : 1.3;
        if (victim.flankedTimer <= 0) {
          victim.flankedTimer = 2.6;
          if (attacker.faction === this.playerFaction) {
            this.flanksExecuted++;
          }
          this.addCallout(victim.x, victim.y - 34, 'FLANKED!', '#f59f45', 1.08);
        }
      }
    }

    victim.hp = Math.max(0, victim.hp - dmg);
    victim.hitFlash = 1;
    victim.squash = 0.88;

    const moraleDrop =
      (isArtillery ? dmg * 0.5 : dmg * 0.34) * (isFlank ? 1.85 : 1.0);
    victim.morale = Math.max(0, victim.morale - moraleDrop);

    if (victim.hp <= 0) {
      victim.state = 'destroyed';
      victim.selected = false;
      if (attacker) attacker.killedCount++;
      if (victim.faction !== this.playerFaction) {
        this.techCredits = Math.min(999, this.techCredits + 20);
      }
      this.spawnRing(victim.x, victim.y, '#d65a44', 52);
      this.addCallout(victim.x, victim.y - 26, 'UNIT DESTROYED', '#ff8e70', 1.12);
      this.shakeIntensity = Math.max(this.shakeIntensity, 5.5);
      this.hitstopTimer = Math.max(this.hitstopTimer, 0.045);
      return;
    }

    if (victim.morale <= 10 && victim.state !== 'routing') {
      victim.state = 'routing';
      victim.selected = false;
      victim.targetPos = null;
      victim.targetUnitId = null;
      this.addCallout(victim.x, victim.y - 28, 'BROKEN!', '#f2785c', 1.08);
    }
  }

  private updatePasses(dt: number): void {
    const aliveUnits = this.units.filter((u) => u.state !== 'destroyed' && u.state !== 'routing');
    let ethPasses = 0;
    let itaPasses = 0;

    for (const pass of this.passes) {
      let ethWeight = 0;
      let itaWeight = 0;

      for (const u of aliveUnits) {
        const d = Math.hypot(u.x - pass.x, u.y - pass.y);
        if (d <= pass.radius) {
          const w = u.kind === 'scout' || u.kind === 'ifv' ? 1.5 : u.kind === 'guard' ? 1.3 : 1.0;
          if (u.faction === 'ethiopia') ethWeight += w;
          else itaWeight += w;
        }
      }

      pass.contested = ethWeight > 0 && itaWeight > 0;
      const diff = ethWeight - itaWeight;

      if (Math.abs(diff) > 0.05) {
        const prevOwner = pass.owner;
        pass.control = Math.max(-100, Math.min(100, pass.control + diff * 14 * dt));
        if (pass.control >= 70) pass.owner = 'ethiopia';
        else if (pass.control <= -70) pass.owner = 'italy';
        else if (Math.abs(pass.control) < 25) pass.owner = 'neutral';

        if (prevOwner !== pass.owner && pass.owner !== 'neutral') {
          const isPlayer = pass.owner === this.playerFaction;
          if (isPlayer) {
            this.passesCapturedCount++;
            this.techCredits = Math.min(999, this.techCredits + 25);
          }
          gameAudio.playPassCaptured(isPlayer);
          this.spawnRing(pass.x, pass.y, isPlayer ? '#e8b949' : '#e05d4a', pass.radius);
          this.addCallout(
            pass.x,
            pass.y - 44,
            isPlayer ? `${pass.name.toUpperCase()} SECURED` : `${pass.name.toUpperCase()} LOST`,
            isPlayer ? '#f6d26d' : '#f2826c',
            1.15
          );
        }
      }

      if (pass.owner === 'ethiopia') ethPasses++;
      else if (pass.owner === 'italy') itaPasses++;
    }

    const rate = 2.65;
    if (ethPasses > itaPasses) {
      this.ethiopiaScore = Math.min(100, this.ethiopiaScore + (ethPasses - itaPasses) * rate * dt);
    } else if (itaPasses > ethPasses) {
      this.italyScore = Math.min(100, this.italyScore + (itaPasses - ethPasses) * rate * dt);
    }
  }

  private checkVictoryConditions(): void {
    const ethActive = this.units.filter((u) => u.faction === 'ethiopia' && u.state !== 'destroyed');
    const itaActive = this.units.filter((u) => u.faction === 'italy' && u.state !== 'destroyed');

    let winner: Faction | null = null;
    if (this.ethiopiaScore >= 100) {
      winner = 'ethiopia';
      this.outcomeReason = 'Secured command of the Adwa mountain passes.';
    } else if (this.italyScore >= 100) {
      winner = 'italy';
      this.outcomeReason = 'Held the majority of mountain passes across Sauria.';
    } else if (itaActive.length === 0 || itaActive.every((u) => u.state === 'routing')) {
      winner = 'ethiopia';
      this.outcomeReason = 'Broke and routed the opposing columns.';
    } else if (ethActive.length === 0 || ethActive.every((u) => u.state === 'routing')) {
      winner = 'italy';
      this.outcomeReason = 'Broke and routed the opposing forces.';
    }

    if (winner) {
      const victory = winner === this.playerFaction;
      this.screen = victory ? 'VICTORY' : 'DEFEAT';
      this.airstrikeTargeting = false;
      gameAudio.playBattleEnd(victory);
      const snap = this.buildSnapshot();
      this.onHudUpdate(snap);
      this.onEndState(victory, snap);
    }
  }

  private spawnParticle(cfg: Omit<Particle, 'active' | 'maxLife'>): void {
    for (const p of this.particles) {
      if (!p.active) {
        p.active = true;
        p.x = cfg.x;
        p.y = cfg.y;
        p.vx = cfg.vx;
        p.vy = cfg.vy;
        p.size = cfg.size;
        p.maxSize = cfg.maxSize;
        p.life = cfg.life;
        p.maxLife = cfg.life;
        p.color = cfg.color;
        p.alpha = cfg.alpha;
        p.kind = cfg.kind;
        return;
      }
    }
  }

  private spawnSparks(x: number, y: number, count: number, color: string): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 30 + Math.random() * 65;
      this.spawnParticle({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: 3,
        maxSize: 1,
        life: 0.25 + Math.random() * 0.15,
        color,
        alpha: 0.95,
        kind: 'spark',
      });
    }
  }

  private spawnRing(x: number, y: number, color: string, maxRadius: number): void {
    this.spawnParticle({
      x,
      y,
      vx: 0,
      vy: 0,
      size: 12,
      maxSize: maxRadius,
      life: 0.48,
      color,
      alpha: 0.85,
      kind: 'ring',
    });
  }

  private addCallout(x: number, y: number, text: string, color: string, scale = 1): void {
    this.callouts.push({
      id: this.nextCalloutId++,
      x,
      y,
      vy: -26,
      text,
      color,
      life: 1.55,
      maxLife: 1.55,
      scale,
    });
  }

  private updateParticles(dt: number): void {
    for (const p of this.particles) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === 'smoke' || p.kind === 'dust') {
        p.vx *= 0.95;
        p.vy *= 0.95;
      }
    }
  }

  private updateCallouts(dt: number): void {
    for (let i = this.callouts.length - 1; i >= 0; i--) {
      const c = this.callouts[i];
      c.life -= dt;
      c.y += c.vy * dt;
      c.vy *= 0.92;
      if (c.life <= 0) this.callouts.splice(i, 1);
    }

    for (let i = this.orderPings.length - 1; i >= 0; i--) {
      const p = this.orderPings[i];
      p.life -= dt;
      if (p.life <= 0) this.orderPings.splice(i, 1);
    }
  }

  private lerpAngle(a: number, b: number, t: number): number {
    return a + this.normalizeAngle(b - a) * t;
  }

  private normalizeAngle(ang: number): number {
    let a = ang;
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  // ==================== TERRAIN BAKING ====================

  private bakeTerrain(): void {
    const c = this.terrainCanvas.getContext('2d');
    if (!c) return;

    const bg = c.createLinearGradient(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
    bg.addColorStop(0, '#c9ab7a');
    bg.addColorStop(0.5, '#ba9966');
    bg.addColorStop(1, '#a98554');
    c.fillStyle = bg;
    c.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

    let seed = 42;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };

    for (let i = 0; i < 120; i++) {
      const x = rand() * WORLD_WIDTH;
      const y = rand() * WORLD_HEIGHT;
      const r = 45 + rand() * 140;
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      const warm = rand() > 0.5;
      g.addColorStop(0, warm ? 'rgba(220, 192, 138, 0.16)' : 'rgba(116, 86, 52, 0.14)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = g;
      c.beginPath();
      c.arc(x, y, r, 0, Math.PI * 2);
      c.fill();
    }

    c.strokeStyle = 'rgba(72, 52, 34, 0.08)';
    c.lineWidth = 1;
    for (let x = 0; x <= WORLD_WIDTH; x += 160) {
      c.beginPath();
      c.moveTo(x, 0);
      c.lineTo(x, WORLD_HEIGHT);
      c.stroke();
    }
    for (let y = 0; y <= WORLD_HEIGHT; y += 160) {
      c.beginPath();
      c.moveTo(0, y);
      c.lineTo(WORLD_WIDTH, y);
      c.stroke();
    }

    for (const zone of TERRAIN_ZONES) {
      if (zone.type !== 'high_ground') continue;
      this.drawTopographicHill(c, zone.points, zone.center, zone.elevation);
    }

    for (const road of ROAD_PATHS) {
      c.save();
      c.lineCap = 'round';
      c.lineJoin = 'round';
      c.strokeStyle = 'rgba(84, 58, 34, 0.28)';
      c.lineWidth = 30;
      c.beginPath();
      c.moveTo(road[0].x, road[0].y);
      for (let i = 1; i < road.length; i++) {
        c.lineTo(road[i].x, road[i].y);
      }
      c.stroke();

      c.strokeStyle = 'rgba(222, 198, 152, 0.65)';
      c.lineWidth = 22;
      c.stroke();

      c.strokeStyle = 'rgba(98, 70, 42, 0.26)';
      c.lineWidth = 2;
      c.setLineDash([10, 12]);
      c.stroke();
      c.restore();
    }

    for (const zone of TERRAIN_ZONES) {
      if (zone.type !== 'scrub') continue;
      this.drawScrubZone(c, zone.points, rand);
    }

    for (const zone of TERRAIN_ZONES) {
      if (zone.type !== 'ridge_block') continue;
      this.drawBasaltCrag(c, zone.points, zone.center);
    }

    for (let i = 0; i < 240; i++) {
      const x = rand() * WORLD_WIDTH;
      const y = rand() * WORLD_HEIGHT;
      c.fillStyle = rand() > 0.45 ? 'rgba(92, 68, 42, 0.24)' : 'rgba(116, 114, 58, 0.25)';
      c.beginPath();
      c.arc(x, y, 1.3 + rand() * 2.2, 0, Math.PI * 2);
      c.fill();
    }

    c.font = '600 13px Cinzel, Georgia, serif';
    c.fillStyle = 'rgba(68, 48, 30, 0.48)';
    c.textAlign = 'center';
    c.fillText('ADWA BASIN · ETHIOPIAN SECTOR', 265, 905);
    c.fillText('SAURIA HEIGHTS · ITALIAN SECTOR', 1335, 62);

    this.drawCompassRose(c, WORLD_WIDTH - 92, WORLD_HEIGHT - 88, 38);

    const vig = c.createRadialGradient(
      WORLD_WIDTH / 2,
      WORLD_HEIGHT / 2,
      WORLD_WIDTH * 0.34,
      WORLD_WIDTH / 2,
      WORLD_HEIGHT / 2,
      WORLD_WIDTH * 0.65
    );
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(42, 29, 17, 0.42)');
    c.fillStyle = vig;
    c.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
  }

  private drawTopographicHill(
    c: CanvasRenderingContext2D,
    pts: Vec2[],
    center: Vec2,
    elevation: number
  ): void {
    const layers = elevation === 2 ? 3 : 2;
    for (let l = 0; l < layers; l++) {
      const s = 1 - l * 0.26;
      c.save();
      c.beginPath();
      pts.forEach((p, idx) => {
        const px = center.x + (p.x - center.x) * s;
        const py = center.y + (p.y - center.y) * s;
        if (idx === 0) c.moveTo(px, py);
        else c.lineTo(px, py);
      });
      c.closePath();

      c.shadowColor = 'rgba(46, 31, 18, 0.26)';
      c.shadowBlur = 12;
      c.shadowOffsetX = 6;
      c.shadowOffsetY = 8;

      const colors = ['#b48e58', '#c6a26c', '#d5b782'];
      c.fillStyle = colors[l] ?? '#d5b782';
      c.fill();

      c.shadowColor = 'transparent';
      c.strokeStyle = l === 0 ? 'rgba(84, 58, 34, 0.45)' : 'rgba(92, 64, 38, 0.32)';
      c.lineWidth = l === 0 ? 2 : 1.4;
      c.stroke();
      c.restore();
    }
  }

  private drawScrubZone(c: CanvasRenderingContext2D, pts: Vec2[], rand: () => number): void {
    c.save();
    c.beginPath();
    pts.forEach((p, i) => (i === 0 ? c.moveTo(p.x, p.y) : c.lineTo(p.x, p.y)));
    c.closePath();
    c.fillStyle = 'rgba(95, 108, 62, 0.26)';
    c.fill();
    c.strokeStyle = 'rgba(72, 84, 46, 0.32)';
    c.lineWidth = 1.2;
    c.setLineDash([5, 5]);
    c.stroke();
    c.setLineDash([]);

    const minX = Math.min(...pts.map((p) => p.x));
    const maxX = Math.max(...pts.map((p) => p.x));
    const minY = Math.min(...pts.map((p) => p.y));
    const maxY = Math.max(...pts.map((p) => p.y));

    for (let i = 0; i < 16; i++) {
      const tx = minX + 12 + rand() * (maxX - minX - 24);
      const ty = minY + 12 + rand() * (maxY - minY - 24);
      const r = 7 + rand() * 8;
      c.fillStyle = 'rgba(42, 34, 22, 0.22)';
      c.beginPath();
      c.ellipse(tx + 3, ty + 4, r, r * 0.72, 0, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = rand() > 0.5 ? '#5c6b3a' : '#6c7944';
      c.beginPath();
      c.arc(tx, ty, r, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = 'rgba(156, 168, 98, 0.35)';
      c.beginPath();
      c.arc(tx - r * 0.25, ty - r * 0.25, r * 0.55, 0, Math.PI * 2);
      c.fill();
    }
    c.restore();
  }

  private drawBasaltCrag(c: CanvasRenderingContext2D, pts: Vec2[], center: Vec2): void {
    c.save();
    c.beginPath();
    pts.forEach((p, i) => (i === 0 ? c.moveTo(p.x + 8, p.y + 10) : c.lineTo(p.x + 8, p.y + 10)));
    c.closePath();
    c.fillStyle = 'rgba(34, 24, 16, 0.38)';
    c.fill();

    c.beginPath();
    pts.forEach((p, i) => (i === 0 ? c.moveTo(p.x, p.y) : c.lineTo(p.x, p.y)));
    c.closePath();
    const grad = c.createLinearGradient(center.x - 45, center.y - 45, center.x + 50, center.y + 50);
    grad.addColorStop(0, '#6e6051');
    grad.addColorStop(0.5, '#4b4036');
    grad.addColorStop(1, '#312821');
    c.fillStyle = grad;
    c.fill();
    c.strokeStyle = 'rgba(26, 20, 15, 0.65)';
    c.lineWidth = 2;
    c.stroke();

    c.beginPath();
    pts.forEach((p, i) => {
      const px = center.x + (p.x - center.x) * 0.45 - 6;
      const py = center.y + (p.y - center.y) * 0.45 - 6;
      if (i === 0) c.moveTo(px, py);
      else c.lineTo(px, py);
    });
    c.closePath();
    c.fillStyle = '#8b7a65';
    c.fill();
    c.restore();
  }

  private drawCompassRose(c: CanvasRenderingContext2D, x: number, y: number, r: number): void {
    c.save();
    c.translate(x, y);
    c.strokeStyle = 'rgba(66, 48, 30, 0.38)';
    c.fillStyle = 'rgba(66, 48, 30, 0.42)';
    c.lineWidth = 1.2;
    c.beginPath();
    c.arc(0, 0, r * 0.72, 0, Math.PI * 2);
    c.stroke();

    for (let i = 0; i < 4; i++) {
      c.save();
      c.rotate((i * Math.PI) / 2);
      c.beginPath();
      c.moveTo(0, -r);
      c.lineTo(5, -6);
      c.lineTo(0, 0);
      c.closePath();
      c.fill();
      c.beginPath();
      c.moveTo(0, -r);
      c.lineTo(-5, -6);
      c.lineTo(0, 0);
      c.closePath();
      c.stroke();
      c.restore();
    }
    c.font = '700 10px Cinzel, serif';
    c.textAlign = 'center';
    c.fillText('N', 0, -r - 6);
    c.restore();
  }

  // ==================== MAIN RENDER ====================

  private render(): void {
    const c = this.ctx;
    const { width, height, scale, offsetX, offsetY } = this.view;

    c.fillStyle = '#1c1611';
    c.fillRect(0, 0, width, height);

    const shakeX = this.shakeIntensity > 0 ? (Math.random() - 0.5) * this.shakeIntensity * 2 : 0;
    const shakeY = this.shakeIntensity > 0 ? (Math.random() - 0.5) * this.shakeIntensity * 2 : 0;

    c.save();
    c.translate(offsetX + shakeX, offsetY + shakeY);
    c.scale(scale, scale);

    c.shadowColor = 'rgba(0,0,0,0.55)';
    c.shadowBlur = 24;
    c.drawImage(this.terrainCanvas, 0, 0);
    c.shadowColor = 'transparent';

    c.strokeStyle = 'rgba(218, 185, 118, 0.32)';
    c.lineWidth = 2;
    c.strokeRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

    for (const cr of this.craters) {
      c.fillStyle = 'rgba(54, 40, 26, 0.42)';
      c.beginPath();
      c.ellipse(cr.x, cr.y, cr.r, cr.r * 0.72, 0, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = 'rgba(138, 108, 72, 0.38)';
      c.lineWidth = 1.2;
      c.stroke();
    }

    this.renderPasses(c);
    this.renderOrderLines(c);

    for (const ping of this.orderPings) {
      const t = 1 - ping.life / ping.maxLife;
      const r = 10 + t * 34;
      c.save();
      c.strokeStyle = ping.color;
      c.globalAlpha = (1 - t) * 0.9;
      c.lineWidth = ping.isAttack ? 3 : 2.2;
      c.beginPath();
      c.arc(ping.x, ping.y, r, 0, Math.PI * 2);
      c.stroke();
      c.restore();
    }

    // Ground units depth-sorted first, then airborne drones on top
    const groundUnits = this.units
      .filter((u) => u.state !== 'destroyed' && !u.isAirborne)
      .sort((a, b) => a.y - b.y);
    const airUnits = this.units
      .filter((u) => u.state !== 'destroyed' && u.isAirborne)
      .sort((a, b) => a.y - b.y);

    for (const u of groundUnits) this.renderUnit(c, u);
    this.renderProjectiles(c);
    for (const u of airUnits) this.renderUnit(c, u);

    this.renderAirstrikes(c);
    this.renderParticles(c);
    this.renderCallouts(c);

    // Air strike targeting reticle
    if (this.airstrikeTargeting && this.hoverWorld && this.screen === 'PLAYING') {
      const hx = this.hoverWorld.x;
      const hy = this.hoverWorld.y;
      const pulse = 1 + Math.sin(this.animTime * 9) * 0.06;
      c.save();
      c.strokeStyle = '#ff7b4a';
      c.lineWidth = 2.5;
      c.setLineDash([8, 6]);
      c.beginPath();
      c.arc(hx, hy, 115 * pulse, 0, Math.PI * 2);
      c.stroke();
      c.setLineDash([]);
      c.beginPath();
      c.moveTo(hx - 20, hy);
      c.lineTo(hx + 20, hy);
      c.moveTo(hx, hy - 20);
      c.lineTo(hx, hy + 20);
      c.stroke();
      c.restore();
    }

    if (this.isDraggingBox && this.dragStart && this.dragCurrent) {
      const rx = Math.min(this.dragStart.x, this.dragCurrent.x);
      const ry = Math.min(this.dragStart.y, this.dragCurrent.y);
      const rw = Math.abs(this.dragCurrent.x - this.dragStart.x);
      const rh = Math.abs(this.dragCurrent.y - this.dragStart.y);
      c.fillStyle = 'rgba(232, 189, 86, 0.16)';
      c.strokeStyle = '#e8bd56';
      c.lineWidth = 2;
      c.fillRect(rx, ry, rw, rh);
      c.strokeRect(rx, ry, rw, rh);
    }

    c.restore();
  }

  private renderPasses(c: CanvasRenderingContext2D): void {
    for (const pass of this.passes) {
      const ownerColor =
        pass.owner === 'ethiopia'
          ? '#d6a43c'
          : pass.owner === 'italy'
            ? '#5287b8'
            : '#e8dcc0';

      c.save();
      c.beginPath();
      c.arc(pass.x, pass.y, pass.radius, 0, Math.PI * 2);
      c.fillStyle =
        pass.owner === 'ethiopia'
          ? 'rgba(46, 125, 79, 0.14)'
          : pass.owner === 'italy'
            ? 'rgba(43, 91, 132, 0.16)'
            : 'rgba(255, 244, 214, 0.08)';
      c.fill();
      c.strokeStyle = pass.contested ? '#e8764a' : ownerColor;
      c.globalAlpha = 0.55;
      c.lineWidth = 2.4;
      c.setLineDash([10, 7]);
      c.stroke();
      c.setLineDash([]);
      c.restore();

      const absCtrl = Math.abs(pass.control) / 100;
      if (absCtrl > 0.02) {
        c.save();
        c.beginPath();
        c.arc(
          pass.x,
          pass.y,
          pass.radius - 4,
          -Math.PI / 2,
          -Math.PI / 2 + Math.PI * 2 * absCtrl
        );
        c.strokeStyle = pass.control >= 0 ? '#3f9c60' : '#4a85b8';
        c.lineWidth = 4.5;
        c.stroke();
        c.restore();
      }

      c.save();
      c.translate(pass.x, pass.y);
      c.fillStyle = 'rgba(28, 19, 12, 0.35)';
      c.beginPath();
      c.ellipse(3, 5, 11, 5, 0, 0, Math.PI * 2);
      c.fill();

      c.strokeStyle = '#3c2d1f';
      c.lineWidth = 3;
      c.beginPath();
      c.moveTo(0, 4);
      c.lineTo(0, -40);
      c.stroke();

      const wave = Math.sin(this.animTime * 4.5 + pass.x * 0.02) * 3;
      if (pass.owner === 'ethiopia') {
        const bands = ['#2d8a4e', '#eab840', '#c8342a'];
        bands.forEach((col, i) => {
          c.fillStyle = col;
          c.beginPath();
          c.moveTo(0, -40 + i * 7);
          c.quadraticCurveTo(14, -40 + i * 7 + wave, 28, -38 + i * 7 - wave * 0.6);
          c.lineTo(28, -31 + i * 7 - wave * 0.6);
          c.quadraticCurveTo(14, -33 + i * 7 + wave, 0, -33 + i * 7);
          c.closePath();
          c.fill();
        });
      } else if (pass.owner === 'italy') {
        const cols = ['#2c7d4b', '#f2ece1', '#c1382e'];
        cols.forEach((col, i) => {
          c.fillStyle = col;
          c.fillRect(1 + i * 9, -40 + (i === 1 ? wave * 0.3 : 0), 9, 20);
        });
        c.fillStyle = '#2d5c8a';
        c.fillRect(11, -33, 7, 7);
      } else {
        c.fillStyle = '#e4d5b7';
        c.beginPath();
        c.moveTo(0, -40);
        c.lineTo(24, -32 + wave * 0.5);
        c.lineTo(0, -24);
        c.closePath();
        c.fill();
      }

      c.font = '700 12px Cinzel, Georgia, serif';
      c.textAlign = 'center';
      const label = pass.name;
      const lw = c.measureText(label).width + 16;
      c.fillStyle = 'rgba(29, 22, 16, 0.78)';
      this.roundRect(c, -lw / 2, 12, lw, 21, 4);
      c.fill();
      c.strokeStyle = ownerColor;
      c.lineWidth = 1;
      c.stroke();
      c.fillStyle = '#f5ead3';
      c.fillText(label, 0, 27);
      c.restore();
    }
  }

  private renderOrderLines(c: CanvasRenderingContext2D): void {
    for (const u of this.units) {
      if (!u.selected || u.faction !== this.playerFaction || u.state === 'destroyed') continue;

      if (u.targetUnitId) {
        const enemy = this.units.find((e) => e.id === u.targetUnitId && e.state !== 'destroyed');
        if (enemy) {
          c.save();
          c.strokeStyle = 'rgba(224, 86, 65, 0.78)';
          c.lineWidth = 2.2;
          c.setLineDash([7, 6]);
          c.beginPath();
          c.moveTo(u.x, u.y);
          c.lineTo(enemy.x, enemy.y);
          c.stroke();
          c.restore();
        }
      } else if (u.targetPos) {
        c.save();
        c.strokeStyle = 'rgba(235, 194, 92, 0.75)';
        c.lineWidth = 2;
        c.setLineDash([6, 6]);
        c.beginPath();
        c.moveTo(u.x, u.y);
        c.lineTo(u.targetPos.x, u.targetPos.y);
        c.stroke();
        c.fillStyle = '#ebc25c';
        c.beginPath();
        c.arc(u.targetPos.x, u.targetPos.y, 4, 0, Math.PI * 2);
        c.fill();
        c.restore();
      }

      if (u.range > u.meleeRange + 25) {
        const effRange = u.range * (u.onHighGround ? 1.2 : 1.0);
        c.save();
        c.strokeStyle = 'rgba(245, 224, 168, 0.22)';
        c.lineWidth = 1.4;
        c.setLineDash([5, 8]);
        c.beginPath();
        c.arc(u.x, u.y, effRange, 0, Math.PI * 2);
        c.stroke();
        c.restore();
      }
    }
  }

  private renderUnit(c: CanvasRenderingContext2D, u: UnitEntity): void {
    c.save();
    c.translate(u.x, u.y);

    const isEth = u.faction === 'ethiopia';
    const isSelected = u.selected && u.faction === this.playerFaction;
    const isHover =
      this.hoverWorld !== null &&
      Math.hypot(this.hoverWorld.x - u.x, this.hoverWorld.y - u.y) <= u.radius + 10;

    if (isSelected) {
      c.strokeStyle = '#f2c85b';
      c.lineWidth = 2.8;
      c.beginPath();
      c.ellipse(0, 4, u.radius + 7, (u.radius + 7) * 0.72, 0, 0, Math.PI * 2);
      c.stroke();
    } else if (isHover && this.screen === 'PLAYING') {
      c.strokeStyle = isEth ? 'rgba(232,190,82,0.55)' : 'rgba(130,178,224,0.55)';
      c.lineWidth = 2;
      c.beginPath();
      c.ellipse(0, 4, u.radius + 5, (u.radius + 5) * 0.72, 0, 0, Math.PI * 2);
      c.stroke();
    }

    if (u.chargeBuffTimer > 0) {
      const pulse = 1 + Math.sin(this.animTime * 12) * 0.08;
      c.strokeStyle = 'rgba(246, 200, 76, 0.85)';
      c.lineWidth = 2.4;
      c.beginPath();
      c.ellipse(0, 4, (u.radius + 11) * pulse, (u.radius + 11) * 0.72 * pulse, 0, 0, Math.PI * 2);
      c.stroke();
    }

    if (u.ewBuffTimer > 0) {
      c.strokeStyle = 'rgba(100, 216, 245, 0.75)';
      c.lineWidth = 2;
      c.beginPath();
      c.ellipse(0, 4, u.radius + 14, (u.radius + 14) * 0.72, 0, 0, Math.PI * 2);
      c.stroke();
    }

    if (u.jammedTimer > 0) {
      c.strokeStyle = 'rgba(122, 226, 255, 0.5)';
      c.setLineDash([4, 4]);
      c.lineWidth = 1.6;
      c.beginPath();
      c.arc(0, 0, u.radius + 6, 0, Math.PI * 2);
      c.stroke();
      c.setLineDash([]);
    }

    // Ground shadow (drones cast elevated offset shadow!)
    c.fillStyle = u.isAirborne ? 'rgba(24, 16, 10, 0.22)' : 'rgba(34, 24, 15, 0.25)';
    c.beginPath();
    c.ellipse(
      u.isAirborne ? 10 : 0,
      u.isAirborne ? 18 : 6,
      u.radius * (u.isAirborne ? 0.78 : 1),
      u.radius * 0.58,
      0,
      0,
      Math.PI * 2
    );
    c.fill();

    const hpRatio = Math.max(0.15, u.hp / u.maxHp);
    const liveFigs = Math.max(1, Math.ceil(u.figureCount * hpRatio));

    c.save();
    if (u.isAirborne) {
      c.translate(0, -18 + Math.sin(u.animPhase) * 2.5);
    }
    c.scale(1 / Math.sqrt(u.squash), u.squash);
    this.renderFormationFigures(c, u, liveFigs, isEth);
    c.restore();

    if (!u.isAirborne) {
      this.renderUnitBanner(c, u, isEth);
    }

    const barW = 48;
    const barY = u.radius * 0.68 + 6;
    c.fillStyle = 'rgba(20, 15, 11, 0.78)';
    c.fillRect(-barW / 2 - 1, barY - 1, barW + 2, 10);

    c.fillStyle = isEth ? '#3ea05f' : '#4a85bf';
    c.fillRect(-barW / 2, barY, barW * (u.hp / u.maxHp), 4.5);

    const morPct = u.morale / u.maxMorale;
    c.fillStyle = u.state === 'routing' ? '#e05742' : morPct < 0.35 ? '#e69f42' : '#e6c86c';
    c.fillRect(-barW / 2, barY + 5, barW * morPct, 3);

    if (u.faction === this.playerFaction && u.hotkey <= 7) {
      c.fillStyle = isSelected ? '#e8bc4a' : '#261d15';
      c.strokeStyle = '#d4aa52';
      c.lineWidth = 1;
      c.beginPath();
      c.arc(-barW / 2 - 8, barY + 4, 7.5, 0, Math.PI * 2);
      c.fill();
      c.stroke();
      c.fillStyle = isSelected ? '#1a140f' : '#f2e4c6';
      c.font = '700 9px "JetBrains Mono", monospace';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(String(u.hotkey), -barW / 2 - 8, barY + 4.3);
    }

    if (u.onHighGround) {
      c.fillStyle = '#f5d273';
      c.beginPath();
      c.moveTo(barW / 2 + 8, barY + 1);
      c.lineTo(barW / 2 + 13, barY + 8);
      c.lineTo(barW / 2 + 3, barY + 8);
      c.closePath();
      c.fill();
    }

    c.restore();
  }

  private renderFormationFigures(
    c: CanvasRenderingContext2D,
    u: UnitEntity,
    count: number,
    isEth: boolean
  ): void {
    const flash = u.hitFlash > 0.35;
    const bobAmp =
      u.state === 'marching' || u.state === 'charging' || u.state === 'routing' ? 2.2 : 0.7;

    // 1. Main Battle Tanks & Medium Tanks
    if (u.kind === 'tank') {
      const slots = [
        { x: -13, y: -7 },
        { x: 13, y: 2 },
        { x: -2, y: 12 },
      ];
      for (let i = 0; i < Math.min(count, slots.length); i++) {
        const s = slots[i];
        c.save();
        c.translate(s.x, s.y);

        // Hull
        c.save();
        c.rotate(u.facing);
        c.fillStyle = '#25211c';
        c.fillRect(-10, -8, 20, 3);
        c.fillRect(-10, 5, 20, 3);
        c.fillStyle = flash ? '#ffffff' : isEth ? '#58623d' : '#5e6b73';
        c.fillRect(-9, -6, 18, 12);
        c.strokeStyle = '#1e1a16';
        c.lineWidth = 1.2;
        c.strokeRect(-9, -6, 18, 12);
        c.restore();

        // Rotating Turret + Barrel
        c.save();
        c.rotate(u.turretFacing);
        c.translate(-u.recoilOffset * 0.65, 0);
        c.fillStyle = flash ? '#ffffff' : isEth ? '#6c774b' : '#73828b';
        c.beginPath();
        c.arc(0, 0, 5, 0, Math.PI * 2);
        c.fill();
        c.strokeStyle = '#1b1713';
        c.lineWidth = 1;
        c.stroke();
        c.fillStyle = '#33302b';
        c.fillRect(3, -1.5, 13, 3);
        if (u.muzzleFlash > 0.25) {
          c.fillStyle = '#ffe07d';
          c.beginPath();
          c.arc(17, 0, 6 * u.muzzleFlash, 0, Math.PI * 2);
          c.fill();
        }
        c.restore();

        c.restore();
      }
      return;
    }

    // 2. IFVs / Scout Halftracks
    if (u.kind === 'ifv') {
      const slots = [
        { x: -12, y: -7 },
        { x: 11, y: -5 },
        { x: -10, y: 9 },
        { x: 12, y: 8 },
      ];
      for (let i = 0; i < Math.min(count, slots.length); i++) {
        const s = slots[i];
        c.save();
        c.translate(s.x, s.y);
        c.rotate(u.facing);
        c.fillStyle = flash ? '#ffffff' : isEth ? '#646f48' : '#657580';
        c.fillRect(-8, -5, 16, 10);
        c.strokeStyle = '#1d1915';
        c.lineWidth = 1;
        c.strokeRect(-8, -5, 16, 10);
        c.fillStyle = '#2d2b28';
        c.fillRect(2, -1, 9, 2);
        if (u.muzzleFlash > 0.3) {
          c.fillStyle = '#ffd978';
          c.beginPath();
          c.arc(12, 0, 3.5 * u.muzzleFlash, 0, Math.PI * 2);
          c.fill();
        }
        c.restore();
      }
      return;
    }

    // 3. MLRS Rocket Artillery
    if (u.kind === 'mlrs') {
      const slots = [
        { x: -12, y: -6 },
        { x: 11, y: 3 },
        { x: -2, y: 12 },
      ];
      for (let i = 0; i < Math.min(count, slots.length); i++) {
        const s = slots[i];
        c.save();
        c.translate(s.x, s.y);
        c.rotate(u.facing);
        c.fillStyle = flash ? '#ffffff' : isEth ? '#5a6342' : '#586772';
        c.fillRect(-9, -6, 18, 12);
        c.strokeStyle = '#1c1814';
        c.lineWidth = 1.2;
        c.strokeRect(-9, -6, 18, 12);
        // Rocket pod tubes
        c.fillStyle = '#2d2924';
        c.fillRect(-4, -4.5, 11, 9);
        c.fillStyle = '#e06748';
        c.fillRect(6, -3.5, 2, 2);
        c.fillRect(6, 0.5, 2, 2);
        c.restore();
      }
      return;
    }

    // 4. Flying Strike UAV Drones
    if (u.kind === 'drone') {
      const slots = [
        { x: -14, y: -8 },
        { x: 13, y: -7 },
        { x: -11, y: 10 },
        { x: 14, y: 9 },
        { x: 0, y: 0 },
      ];
      for (let i = 0; i < Math.min(count, slots.length); i++) {
        const s = slots[i];
        c.save();
        c.translate(s.x, s.y + Math.sin(u.animPhase + i) * 2);
        c.rotate(u.facing);

        // Swept UAV wings
        c.fillStyle = flash ? '#ffffff' : isEth ? '#3e5446' : '#3a4c5e';
        c.beginPath();
        c.moveTo(9, 0);
        c.lineTo(-4, -10);
        c.lineTo(-6, -3);
        c.lineTo(-10, 0);
        c.lineTo(-6, 3);
        c.lineTo(-4, 10);
        c.closePath();
        c.fill();
        c.strokeStyle = '#14191e';
        c.lineWidth = 1;
        c.stroke();

        // Optical sensor glow dot
        c.fillStyle = isEth ? '#6df2a7' : '#6dc5ff';
        c.beginPath();
        c.arc(5, 0, 1.8, 0, Math.PI * 2);
        c.fill();
        c.restore();
      }
      return;
    }

    // 5. Classical / Howitzer Artillery
    if (u.kind === 'artillery') {
      const slots = [
        { x: -12, y: -6 },
        { x: 10, y: 4 },
        { x: -2, y: 12 },
      ];
      for (let i = 0; i < Math.min(count, slots.length); i++) {
        const s = slots[i];
        c.save();
        c.translate(s.x, s.y);
        c.rotate(u.facing);
        c.translate(-u.recoilOffset, 0);
        c.fillStyle = '#3b2817';
        c.fillRect(-5, -8, 10, 3);
        c.fillRect(-5, 5, 10, 3);
        c.fillStyle = flash ? '#ffffff' : isEth ? '#c99b42' : '#96a5ad';
        c.fillRect(-6, -2.5, 19, 5);
        c.strokeStyle = '#241a11';
        c.lineWidth = 1;
        c.strokeRect(-6, -2.5, 19, 5);
        if (u.muzzleFlash > 0.25) {
          c.fillStyle = '#ffda78';
          c.beginPath();
          c.arc(15, 0, 7 * u.muzzleFlash, 0, Math.PI * 2);
          c.fill();
        }
        c.restore();
      }
      return;
    }

    // 6. Infantry, Cavalry & ATGM Squads
    const cols = 4;
    const rows = Math.ceil(u.figureCount / cols);
    const sx = u.kind === 'cavalry' ? 13 : 11;
    const sy = u.kind === 'cavalry' ? 11 : 8.5;

    for (let i = 0; i < count; i++) {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const lx = (col - (cols - 1) / 2) * sx;
      const ly = (row - (rows - 1) / 2) * sy + Math.sin(u.animPhase + i * 1.1) * bobAmp;

      if (u.kind === 'cavalry') {
        c.save();
        c.translate(lx, ly);
        c.fillStyle = flash ? '#ffffff' : i % 2 === 0 ? '#5c3c24' : '#3a281a';
        c.beginPath();
        c.ellipse(0, 2, 6.2, 3.6, 0, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = flash ? '#ffffff' : isEth ? '#c93c2e' : '#345e85';
        c.beginPath();
        c.arc(0, -2.5, 3.2, 0, Math.PI * 2);
        c.fill();
        c.strokeStyle = '#dfd3b5';
        c.lineWidth = 1.2;
        c.beginPath();
        c.moveTo(0, -2);
        c.lineTo(Math.cos(u.facing) * 10, Math.sin(u.facing) * 10 - 2);
        c.stroke();
        c.restore();
      } else {
        c.save();
        c.translate(lx, ly);
        const bodyCol = flash
          ? '#ffffff'
          : u.kind === 'atgm'
            ? isEth
              ? '#5b6b41'
              : '#4f6270'
            : isEth
              ? u.kind === 'guard'
                ? '#b82e24'
                : u.kind === 'spear'
                  ? '#d8c5a0'
                  : '#ece0c4'
              : u.kind === 'guard'
                ? '#244769'
                : '#4a6478';
        c.fillStyle = bodyCol;
        c.beginPath();
        c.arc(0, 0, u.kind === 'guard' ? 4.3 : 3.8, 0, Math.PI * 2);
        c.fill();
        c.strokeStyle = 'rgba(24, 18, 12, 0.72)';
        c.lineWidth = 1;
        c.stroke();

        if (u.kind === 'atgm') {
          c.strokeStyle = '#d49d46';
          c.lineWidth = 2.1;
          c.beginPath();
          c.moveTo(-Math.cos(u.facing) * 3, -Math.sin(u.facing) * 3);
          c.lineTo(Math.cos(u.facing) * 8, Math.sin(u.facing) * 8);
          c.stroke();
        } else if (isEth && u.kind === 'spear') {
          c.fillStyle = '#754422';
          c.beginPath();
          c.arc(Math.cos(u.facing) * 3.5, Math.sin(u.facing) * 3.5, 2.7, 0, Math.PI * 2);
          c.fill();
        } else if (!isEth && u.kind === 'rifle') {
          c.fillStyle = '#23282e';
          c.beginPath();
          c.arc(0, -1, 2.4, 0, Math.PI * 2);
          c.fill();
        } else if (isEth) {
          c.fillStyle = '#c93a2b';
          c.fillRect(-2.5, -0.5, 5, 1.8);
        }

        if (u.kind !== 'atgm' && (u.kind !== 'spear' || isEth)) {
          c.strokeStyle = u.kind === 'spear' ? '#d4b882' : '#2e2b27';
          c.lineWidth = 1.25;
          c.beginPath();
          c.moveTo(0, 0);
          c.lineTo(Math.cos(u.facing) * 8.5, Math.sin(u.facing) * 8.5);
          c.stroke();
        }

        if (u.muzzleFlash > 0.35 && i % 3 === 0) {
          c.fillStyle = '#ffdb78';
          c.beginPath();
          c.arc(Math.cos(u.facing) * 9, Math.sin(u.facing) * 9, 2.8, 0, Math.PI * 2);
          c.fill();
        }
        c.restore();
      }
    }
  }

  private renderUnitBanner(c: CanvasRenderingContext2D, u: UnitEntity, isEth: boolean): void {
    const bx = 0;
    const by = -u.radius * 0.72 - 4;
    const wave = Math.sin(this.animTime * 5 + u.x * 0.05) * 2;

    c.strokeStyle = '#332418';
    c.lineWidth = 1.8;
    c.beginPath();
    c.moveTo(bx, by + 12);
    c.lineTo(bx, by - 14);
    c.stroke();

    if (isEth) {
      const stripes = ['#2d8a4e', '#eab840', '#c8342a'];
      stripes.forEach((col, i) => {
        c.fillStyle = col;
        c.fillRect(bx + 1, by - 14 + i * 4, 14, 4);
      });
      c.fillStyle = 'rgba(0,0,0,0.12)';
      c.fillRect(bx + 9, by - 14 + wave * 0.25, 6, 12);
    } else {
      const cols = ['#2c7d4b', '#f2ece1', '#c1382e'];
      cols.forEach((col, i) => {
        c.fillStyle = col;
        c.fillRect(bx + 1 + i * 4.8, by - 14, 4.8, 12);
      });
      c.fillStyle = '#2d5c8a';
      c.fillRect(bx + 6.3, by - 10, 4, 4);
    }
    if (u.state === 'routing') {
      c.fillStyle = '#f5f2ea';
      c.fillRect(bx + 1, by - 14, 14, 12);
    }
  }

  private renderProjectiles(c: CanvasRenderingContext2D): void {
    for (const p of this.projectiles) {
      if (p.progress < 0) continue;
      const t = Math.min(1, p.progress);
      const z = Math.sin(t * Math.PI) * p.arcHeight;

      if (p.kind === 'bullet') {
        c.save();
        c.strokeStyle = '#fff0b8';
        c.lineWidth = 2;
        const px = p.startX + (p.targetX - p.startX) * Math.max(0, t - 0.16);
        const py = p.startY + (p.targetY - p.startY) * Math.max(0, t - 0.16);
        c.beginPath();
        c.moveTo(px, py - z * 0.4);
        c.lineTo(p.x, p.y - z * 0.4);
        c.stroke();
        c.restore();
      } else if (p.kind === 'laser') {
        c.save();
        c.strokeStyle = p.faction === 'ethiopia' ? '#70ffad' : '#70c8ff';
        c.lineWidth = 2.4;
        const px = p.startX + (p.targetX - p.startX) * Math.max(0, t - 0.25);
        const py = p.startY + (p.targetY - p.startY) * Math.max(0, t - 0.25);
        c.beginPath();
        c.moveTo(px, py);
        c.lineTo(p.x, p.y);
        c.stroke();
        c.restore();
      } else if (p.kind === 'missile' || p.kind === 'rocket') {
        c.fillStyle = 'rgba(28, 18, 10, 0.25)';
        c.beginPath();
        c.ellipse(p.x, p.y, 4, 2.6, 0, 0, Math.PI * 2);
        c.fill();

        const px = p.startX + (p.targetX - p.startX) * Math.max(0, t - 0.1);
        const py = p.startY + (p.targetY - p.startY) * Math.max(0, t - 0.1);
        const pz = Math.sin(Math.max(0, t - 0.1) * Math.PI) * p.arcHeight;
        c.strokeStyle = '#ffb852';
        c.lineWidth = 2.5;
        c.beginPath();
        c.moveTo(px, py - pz);
        c.lineTo(p.x, p.y - z);
        c.stroke();
        c.fillStyle = '#ffffff';
        c.beginPath();
        c.arc(p.x, p.y - z, 2.5, 0, Math.PI * 2);
        c.fill();
      } else {
        c.fillStyle = 'rgba(28, 18, 10, 0.3)';
        c.beginPath();
        c.ellipse(p.x, p.y, 5, 3.2, 0, 0, Math.PI * 2);
        c.fill();

        c.fillStyle = '#2b241d';
        c.beginPath();
        c.arc(p.x, p.y - z, 5, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = '#ffb84d';
        c.beginPath();
        c.arc(p.x - 1, p.y - z - 1, 2.2, 0, Math.PI * 2);
        c.fill();
      }
    }
  }

  private renderAirstrikes(c: CanvasRenderingContext2D): void {
    for (const s of this.airstrikes) {
      const t = Math.min(1, s.progress);
      const x = s.startX + (s.endX - s.startX) * t;
      const y = s.startY + (s.endY - s.startY) * t;
      const ang = Math.atan2(s.endY - s.startY, s.endX - s.startX);

      // Ground jet shadow
      c.save();
      c.translate(x + 28, y + 48);
      c.rotate(ang);
      c.fillStyle = 'rgba(18, 12, 8, 0.32)';
      c.beginPath();
      c.moveTo(22, 0);
      c.lineTo(-14, -20);
      c.lineTo(-9, 0);
      c.lineTo(-14, 20);
      c.closePath();
      c.fill();
      c.restore();

      // Supersonic fighter jet silhouette
      c.save();
      c.translate(x, y - 48);
      c.rotate(ang);
      c.fillStyle = s.faction === 'ethiopia' ? '#3d4f3d' : '#4a5a68';
      c.beginPath();
      c.moveTo(26, 0);
      c.lineTo(-14, -22);
      c.lineTo(-10, -4);
      c.lineTo(-18, -8);
      c.lineTo(-18, 8);
      c.lineTo(-10, 4);
      c.lineTo(-14, 22);
      c.closePath();
      c.fill();
      c.strokeStyle = '#d4cbb8';
      c.lineWidth = 1.2;
      c.stroke();

      // Afterburner glow
      c.fillStyle = '#ffbb4d';
      c.beginPath();
      c.arc(-19, 0, 4, 0, Math.PI * 2);
      c.fill();
      c.restore();
    }
  }

  private renderParticles(c: CanvasRenderingContext2D): void {
    for (const p of this.particles) {
      if (!p.active) continue;
      const ratio = 1 - p.life / p.maxLife;
      const size = p.size + (p.maxSize - p.size) * ratio;
      c.save();
      c.globalAlpha = Math.max(0, p.alpha * (1 - ratio));
      if (p.kind === 'ring') {
        c.strokeStyle = p.color;
        c.lineWidth = 3 * (1 - ratio) + 1;
        c.beginPath();
        c.arc(p.x, p.y, size, 0, Math.PI * 2);
        c.stroke();
      } else {
        c.fillStyle = p.color;
        c.beginPath();
        c.arc(p.x, p.y, Math.max(0.5, size), 0, Math.PI * 2);
        c.fill();
      }
      c.restore();
    }
  }

  private renderCallouts(c: CanvasRenderingContext2D): void {
    for (const co of this.callouts) {
      const alpha = Math.min(1, co.life / 0.45);
      c.save();
      c.globalAlpha = alpha;
      c.font = `700 ${Math.round(13 * co.scale)}px Cinzel, Georgia, serif`;
      c.textAlign = 'center';
      c.lineWidth = 3.5;
      c.strokeStyle = 'rgba(20, 14, 10, 0.85)';
      c.strokeText(co.text, co.x, co.y);
      c.fillStyle = co.color;
      c.fillText(co.text, co.x, co.y);
      c.restore();
    }
  }

  private roundRect(
    c: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number
  ): void {
    c.beginPath();
    c.moveTo(x + r, y);
    c.lineTo(x + w - r, y);
    c.quadraticCurveTo(x + w, y, x + w, y + r);
    c.lineTo(x + w, y + h - r);
    c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    c.lineTo(x + r, y + h);
    c.quadraticCurveTo(x, y + h, x, y + h - r);
    c.lineTo(x, y + r);
    c.quadraticCurveTo(x, y, x + r, y);
    c.closePath();
  }

  private buildSnapshot(): HudSnapshot {
    const ethUnits = this.units.filter((u) => u.faction === 'ethiopia');
    const itaUnits = this.units.filter((u) => u.faction === 'italy');
    const ethHp = ethUnits.reduce((s, u) => s + u.hp, 0);
    const ethMax = ethUnits.reduce((s, u) => s + u.maxHp, 0) || 1;
    const itaHp = itaUnits.reduce((s, u) => s + u.hp, 0);
    const itaMax = itaUnits.reduce((s, u) => s + u.maxHp, 0) || 1;

    const playerUnits = this.units
      .filter((u) => u.faction === this.playerFaction)
      .sort((a, b) => a.hotkey - b.hotkey);
    const enemyUnits = this.units.filter((u) => u.faction !== this.playerFaction);

    const playerCasualties = Math.round(
      playerUnits.reduce((s, u) => s + (u.maxHp - u.hp), 0)
    );
    const enemyCasualties = Math.round(
      enemyUnits.reduce((s, u) => s + (u.maxHp - u.hp), 0)
    );

    const reinforceCountdown = Math.max(0, Math.ceil(REINFORCE_UNLOCK_TIME - this.elapsedSec));

    return {
      screen: this.screen,
      playerFaction: this.playerFaction,
      era: this.era,
      elapsedSec: Math.floor(this.elapsedSec),
      ethiopiaStrengthPct: Math.round((ethHp / ethMax) * 100),
      italyStrengthPct: Math.round((itaHp / itaMax) * 100),
      ethiopiaScore: Math.round(this.ethiopiaScore),
      italyScore: Math.round(this.italyScore),
      ethiopiaUnitsAlive: ethUnits.filter((u) => u.state !== 'destroyed').length,
      italyUnitsAlive: itaUnits.filter((u) => u.state !== 'destroyed').length,
      passes: this.passes.map((p) => ({
        id: p.id,
        name: p.name,
        owner: p.owner,
        control: p.control,
        contested: p.contested,
      })),
      playerUnits: playerUnits.map((u) => ({
        id: u.id,
        hotkey: u.hotkey,
        name: u.name,
        shortName: u.shortName,
        kind: u.kind,
        hpPct: Math.round((u.hp / u.maxHp) * 100),
        hp: Math.round(u.hp),
        maxHp: Math.round(u.maxHp),
        moralePct: Math.round((u.morale / u.maxMorale) * 100),
        selected: u.selected,
        state: u.state,
        onHighGround: u.onHighGround,
        inCover: u.inCover,
        flanked: u.flankedTimer > 0,
        isAirborne: u.isAirborne,
      })),
      selectedCount: playerUnits.filter((u) => u.selected && u.state !== 'destroyed').length,
      chargeCooldownPct: this.chargeCooldownLeft / CHARGE_COOLDOWN,
      chargeReady: this.chargeCooldownLeft <= 0,
      chargeTimeLeft: Math.ceil(this.chargeCooldownLeft),
      airstrikeReady: this.airstrikeCooldownLeft <= 0,
      airstrikeTimeLeft: Math.ceil(this.airstrikeCooldownLeft),
      airstrikeTargeting: this.airstrikeTargeting,
      ewReady: this.ewCooldownLeft <= 0,
      ewTimeLeft: Math.ceil(this.ewCooldownLeft),
      reinforceReady: !this.reinforceDeployed && this.elapsedSec >= REINFORCE_UNLOCK_TIME,
      reinforceDeployed: this.reinforceDeployed,
      reinforceCountdown,
      techCredits: Math.floor(this.techCredits),
      techUpgrades: { ...this.techUpgrades },
      flanksExecuted: this.flanksExecuted,
      playerCasualties,
      enemyCasualties,
      passesCapturedCount: this.passesCapturedCount,
      outcomeReason: this.outcomeReason,
      muted: gameAudio.isMuted(),
    };
  }

  private emitHudSnapshot(): void {
    this.onHudUpdate(this.buildSnapshot());
  }
}
