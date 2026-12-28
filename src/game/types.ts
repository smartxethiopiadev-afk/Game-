export type Faction = 'ethiopia' | 'italy';

export type Difficulty = 'skirmish' | 'historical' | 'veteran';

export type WarEra = 'adwa_1896' | 'mechanized' | 'modern';

export type GameScreen = 'TITLE_MENU' | 'PLAYING' | 'PAUSED' | 'VICTORY' | 'DEFEAT';

export type UnitKind =
  | 'rifle'
  | 'spear'
  | 'cavalry'
  | 'artillery'
  | 'scout'
  | 'guard'
  | 'tank'
  | 'ifv'
  | 'mlrs'
  | 'drone'
  | 'atgm';

export type TechUpgradeId = 'armor' | 'munitions' | 'logistics';

export interface Vec2 {
  x: number;
  y: number;
}

export interface TerrainZone {
  id: string;
  name: string;
  type: 'high_ground' | 'scrub' | 'ridge_block';
  points: Vec2[];
  center: Vec2;
  elevation: number; // 1 = hill, 2 = peak
}

export interface PassObjective {
  id: string;
  name: string;
  subtitle: string;
  x: number;
  y: number;
  radius: number;
  /** -100 = Italy fully controls, +100 = Ethiopia fully controls */
  control: number;
  owner: Faction | 'neutral';
  contested: boolean;
}

export interface RegimentBlueprint {
  id: string;
  hotkey: number;
  faction: Faction;
  kind: UnitKind;
  name: string;
  shortName: string;
  commander: string;
  maxHp: number;
  speed: number;
  range: number;
  minRange?: number;
  damage: number;
  attackCooldown: number;
  meleeDamage: number;
  meleeRange: number;
  armor: number; // 0..0.55 damage reduction
  figureCount: number;
  spawn: Vec2;
  isReinforcement?: boolean;
  isAirborne?: boolean;
  flavor: string;
}

export interface UnitEntity {
  id: string;
  hotkey: number;
  faction: Faction;
  kind: UnitKind;
  name: string;
  shortName: string;
  commander: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: number;
  turretFacing: number;
  hp: number;
  maxHp: number;
  morale: number; // 0..100
  maxMorale: number;
  speed: number;
  range: number;
  minRange: number;
  damage: number;
  attackCooldown: number;
  attackTimer: number;
  meleeDamage: number;
  meleeRange: number;
  armor: number;
  figureCount: number;
  radius: number;
  selected: boolean;
  targetPos: Vec2 | null;
  targetUnitId: string | null;
  state: 'idle' | 'marching' | 'firing' | 'charging' | 'melee' | 'routing' | 'destroyed';
  hitFlash: number;
  muzzleFlash: number;
  animPhase: number;
  onHighGround: boolean;
  inCover: boolean;
  onRoad: boolean;
  isAirborne: boolean;
  flankedTimer: number;
  chargeBuffTimer: number;
  ewBuffTimer: number;
  jammedTimer: number;
  rallyCooldown: number;
  recoilOffset: number;
  squash: number;
  aiRole: 'capture' | 'flank' | 'support' | 'hold' | 'artillery';
  assignedPassId: string | null;
  killedCount: number;
}

export interface Projectile {
  id: number;
  faction: Faction;
  kind: 'bullet' | 'shell' | 'missile' | 'rocket' | 'laser';
  x: number;
  y: number;
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  progress: number;
  duration: number;
  arcHeight: number;
  damage: number;
  splashRadius: number;
  sourceUnitId: string;
  targetUnitId: string | null;
}

export interface AirStrikeFlyby {
  id: number;
  faction: Faction;
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  dropX: number;
  dropY: number;
  progress: number;
  duration: number;
  dropped: boolean;
}

export interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  maxSize: number;
  life: number;
  maxLife: number;
  color: string;
  alpha: number;
  kind: 'smoke' | 'spark' | 'dust' | 'crater' | 'ring';
}

export interface Callout {
  id: number;
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  scale: number;
}

export interface OrderPing {
  x: number;
  y: number;
  color: string;
  life: number;
  maxLife: number;
  isAttack: boolean;
}

export interface UnitHudItem {
  id: string;
  hotkey: number;
  name: string;
  shortName: string;
  kind: UnitKind;
  hpPct: number;
  hp: number;
  maxHp: number;
  moralePct: number;
  selected: boolean;
  state: UnitEntity['state'];
  onHighGround: boolean;
  inCover: boolean;
  flanked: boolean;
  isAirborne: boolean;
}

export interface PassHudItem {
  id: string;
  name: string;
  owner: Faction | 'neutral';
  control: number;
  contested: boolean;
}

export interface TechUpgradeState {
  armorLevel: number;
  munitionsLevel: number;
  logisticsLevel: number;
}

export interface HudSnapshot {
  screen: GameScreen;
  playerFaction: Faction;
  era: WarEra;
  elapsedSec: number;
  ethiopiaStrengthPct: number;
  italyStrengthPct: number;
  ethiopiaScore: number; // 0..100 objective gauge
  italyScore: number; // 0..100 objective gauge
  ethiopiaUnitsAlive: number;
  italyUnitsAlive: number;
  passes: PassHudItem[];
  playerUnits: UnitHudItem[];
  selectedCount: number;
  chargeCooldownPct: number; // 0 = ready, 1 = full cooldown
  chargeReady: boolean;
  chargeTimeLeft: number;
  airstrikeReady: boolean;
  airstrikeTimeLeft: number;
  airstrikeTargeting: boolean;
  ewReady: boolean;
  ewTimeLeft: number;
  reinforceReady: boolean;
  reinforceDeployed: boolean;
  reinforceCountdown: number;
  techCredits: number;
  techUpgrades: TechUpgradeState;
  flanksExecuted: number;
  playerCasualties: number;
  enemyCasualties: number;
  passesCapturedCount: number;
  outcomeReason: string;
  muted: boolean;
}

export interface SavedStats {
  ethiopiaWins: number;
  italyWins: number;
  fastestWinSec: number | null;
  totalBattles: number;
}

export const WORLD_WIDTH = 1600;
export const WORLD_HEIGHT = 960;

export const ASSETS = {
  backdrop: '/src/assets/images/adwa_title_backdrop_1798417372593.jpg',
  ethiopiaEmblem: '/src/assets/images/ethiopian_commander_emblem_1798417372542.jpg',
  italyEmblem: '/src/assets/images/italian_commander_emblem_1798417373825.jpg',
} as const;
