import { PassObjective, TerrainZone, Vec2 } from './types';

/**
 * Topographic battlefield layout echoing the three historic columns
 * and volcanic ridges of the Battle of Adwa (March 1, 1896).
 * Ethiopia deploys from the southwest/south highlands (Menelik's basin);
 * Italy advances from the northeast/north passes (Sauria heights).
 */
export const ROAD_PATHS: Vec2[][] = [
  // Main central highland road (Adwa -> Raio Pass -> Sauria)
  [
    { x: 180, y: 790 },
    { x: 420, y: 690 },
    { x: 640, y: 580 },
    { x: 800, y: 475 },
    { x: 980, y: 365 },
    { x: 1210, y: 245 },
    { x: 1430, y: 155 },
  ],
  // Western flank trail (to Mount Abba Garima)
  [
    { x: 200, y: 640 },
    { x: 340, y: 450 },
    { x: 420, y: 300 },
    { x: 610, y: 205 },
    { x: 960, y: 180 },
    { x: 1280, y: 195 },
  ],
  // Eastern saddle trail (to Kidane Meret)
  [
    { x: 380, y: 805 },
    { x: 750, y: 755 },
    { x: 1080, y: 675 },
    { x: 1210, y: 590 },
    { x: 1320, y: 410 },
    { x: 1405, y: 210 },
  ],
];

export const TERRAIN_ZONES: TerrainZone[] = [
  // High ground plateaus
  {
    id: 'hill_abba_garima',
    name: 'Abba Garima',
    type: 'high_ground',
    elevation: 2,
    center: { x: 430, y: 300 },
    points: [
      { x: 270, y: 255 },
      { x: 350, y: 170 },
      { x: 495, y: 155 },
      { x: 605, y: 235 },
      { x: 585, y: 365 },
      { x: 465, y: 435 },
      { x: 325, y: 405 },
      { x: 255, y: 335 },
    ],
  },
  {
    id: 'hill_raio',
    name: 'Mount Raio',
    type: 'high_ground',
    elevation: 2,
    center: { x: 805, y: 470 },
    points: [
      { x: 655, y: 425 },
      { x: 735, y: 330 },
      { x: 865, y: 325 },
      { x: 965, y: 410 },
      { x: 950, y: 545 },
      { x: 845, y: 615 },
      { x: 710, y: 590 },
      { x: 645, y: 515 },
    ],
  },
  {
    id: 'hill_kidane_meret',
    name: 'Kidane Meret',
    type: 'high_ground',
    elevation: 2,
    center: { x: 1185, y: 615 },
    points: [
      { x: 1030, y: 565 },
      { x: 1110, y: 475 },
      { x: 1265, y: 470 },
      { x: 1365, y: 550 },
      { x: 1350, y: 695 },
      { x: 1225, y: 760 },
      { x: 1080, y: 735 },
      { x: 1015, y: 655 },
    ],
  },
  // Lower flanking ridge shelves
  {
    id: 'shelf_ethiopia',
    name: 'Adwa Basin Ridge',
    type: 'high_ground',
    elevation: 1,
    center: { x: 270, y: 730 },
    points: [
      { x: 95, y: 685 },
      { x: 185, y: 610 },
      { x: 355, y: 625 },
      { x: 435, y: 735 },
      { x: 380, y: 845 },
      { x: 185, y: 860 },
      { x: 95, y: 780 },
    ],
  },
  {
    id: 'shelf_italy',
    name: 'Sauria Heights',
    type: 'high_ground',
    elevation: 1,
    center: { x: 1330, y: 215 },
    points: [
      { x: 1155, y: 150 },
      { x: 1280, y: 95 },
      { x: 1485, y: 115 },
      { x: 1515, y: 235 },
      { x: 1435, y: 315 },
      { x: 1260, y: 315 },
      { x: 1165, y: 245 },
    ],
  },
  // Acacia scrub / rocky cover patches
  {
    id: 'scrub_1',
    name: 'Acacia Hollow',
    type: 'scrub',
    elevation: 0,
    center: { x: 615, y: 675 },
    points: [
      { x: 525, y: 645 },
      { x: 620, y: 610 },
      { x: 705, y: 655 },
      { x: 690, y: 730 },
      { x: 580, y: 745 },
      { x: 515, y: 705 },
    ],
  },
  {
    id: 'scrub_2',
    name: 'Terrace Scrub',
    type: 'scrub',
    elevation: 0,
    center: { x: 995, y: 270 },
    points: [
      { x: 910, y: 240 },
      { x: 995, y: 205 },
      { x: 1085, y: 245 },
      { x: 1070, y: 325 },
      { x: 965, y: 340 },
      { x: 900, y: 295 },
    ],
  },
  {
    id: 'scrub_3',
    name: 'Valley Brush',
    type: 'scrub',
    elevation: 0,
    center: { x: 560, y: 455 },
    points: [
      { x: 500, y: 430 },
      { x: 565, y: 395 },
      { x: 620, y: 440 },
      { x: 605, y: 505 },
      { x: 525, y: 515 },
    ],
  },
  {
    id: 'scrub_4',
    name: 'Ravine Pines',
    type: 'scrub',
    elevation: 0,
    center: { x: 1045, y: 465 },
    points: [
      { x: 985, y: 440 },
      { x: 1055, y: 405 },
      { x: 1110, y: 450 },
      { x: 1090, y: 520 },
      { x: 1000, y: 525 },
    ],
  },
  {
    id: 'scrub_5',
    name: 'Southern Ravine',
    type: 'scrub',
    elevation: 0,
    center: { x: 845, y: 765 },
    points: [
      { x: 760, y: 735 },
      { x: 865, y: 710 },
      { x: 935, y: 755 },
      { x: 910, y: 825 },
      { x: 790, y: 830 },
    ],
  },
  // Impassable dramatic basalt rock outcrops creating natural chokepoints
  {
    id: 'rock_north_spire',
    name: 'Semayata Crag',
    type: 'ridge_block',
    elevation: 3,
    center: { x: 795, y: 205 },
    points: [
      { x: 735, y: 175 },
      { x: 810, y: 145 },
      { x: 865, y: 195 },
      { x: 835, y: 250 },
      { x: 755, y: 245 },
    ],
  },
  {
    id: 'rock_south_spire',
    name: 'Mariam Crag',
    type: 'ridge_block',
    elevation: 3,
    center: { x: 1410, y: 515 },
    points: [
      { x: 1365, y: 480 },
      { x: 1455, y: 465 },
      { x: 1480, y: 530 },
      { x: 1425, y: 575 },
      { x: 1360, y: 545 },
    ],
  },
];

export function createInitialPasses(): PassObjective[] {
  return [
    {
      id: 'abba_garima',
      name: 'Abba Garima',
      subtitle: 'Western Heights',
      x: 430,
      y: 300,
      radius: 96,
      control: 0,
      owner: 'neutral',
      contested: false,
    },
    {
      id: 'raio',
      name: 'Mount Raio',
      subtitle: 'Central Ridge',
      x: 805,
      y: 470,
      radius: 102,
      control: 0,
      owner: 'neutral',
      contested: false,
    },
    {
      id: 'kidane_meret',
      name: 'Kidane Meret',
      subtitle: 'Eastern Saddle',
      x: 1185,
      y: 615,
      radius: 96,
      control: 0,
      owner: 'neutral',
      contested: false,
    },
  ];
}

export function pointInPolygon(x: number, y: number, poly: Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect =
      yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function distanceToSegment(px: number, py: number, a: Vec2, b: Vec2): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return Math.hypot(px - a.x, py - a.y);
  let t = ((px - a.x) * dx + (py - a.y) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (a.x + t * dx), py - (a.y + t * dy));
}

export function sampleTerrain(x: number, y: number): {
  highGround: boolean;
  inCover: boolean;
  onRoad: boolean;
  blocked: boolean;
} {
  let highGround = false;
  let inCover = false;
  let blocked = false;
  let onRoad = false;

  for (const zone of TERRAIN_ZONES) {
    if (pointInPolygon(x, y, zone.points)) {
      if (zone.type === 'high_ground') highGround = true;
      else if (zone.type === 'scrub') inCover = true;
      else if (zone.type === 'ridge_block') blocked = true;
    }
  }

  for (const road of ROAD_PATHS) {
    for (let i = 0; i < road.length - 1; i++) {
      if (distanceToSegment(x, y, road[i], road[i + 1]) <= 26) {
        onRoad = true;
        break;
      }
    }
    if (onRoad) break;
  }

  return { highGround, inCover, onRoad, blocked };
}

export function pushOutOfBlockers(x: number, y: number, radius: number): Vec2 {
  let nx = Math.max(48, Math.min(1552, x));
  let ny = Math.max(66, Math.min(894, y));

  for (const zone of TERRAIN_ZONES) {
    if (zone.type !== 'ridge_block') continue;
    const dx = nx - zone.center.x;
    const dy = ny - zone.center.y;
    const dist = Math.hypot(dx, dy);
    const minDist = 66 + radius;
    if (dist < minDist) {
      const ang = dist > 0.1 ? Math.atan2(dy, dx) : 0;
      nx = zone.center.x + Math.cos(ang) * minDist;
      ny = zone.center.y + Math.sin(ang) * minDist;
    }
  }

  return { x: nx, y: ny };
}
