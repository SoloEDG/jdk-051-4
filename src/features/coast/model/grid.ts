import type { Cell, Expedition, Kind, Point } from '../../../shared/types';

const LAYOUT = [
  '^^CC^^^^^^^^',
  '^..........^',
  '^.##....##.^',
  '^.sRR..RRs.^',
  '^.=.......=^',
  '^..........^',
  '.....L......',
  '..~~~~~~~~..',
  '~~~~~~~~~~~~',
];

const SHOWN: Record<string, Kind | undefined> = {
  '5,2': 'sand',
  '6,2': 'sand',
};

function kindOf(glyph: string): Kind {
  if (glyph === '~') return 'sea';
  if (glyph === 'C') return 'camp';
  if (glyph === '^') return 'dune';
  if (glyph === '#') return 'masonry';
  if (glyph === 'R') return 'chamber';
  if (glyph === 's') return 'silt';
  if (glyph === '=') return 'channel';
  return 'sand';
}

function elevationOf(kind: Kind, y: number): number {
  if (kind === 'camp') return 4;
  if (kind === 'dune') return 3;
  if (kind === 'masonry' || kind === 'chamber') return 2;
  if (kind === 'silt') return 1;
  if (kind === 'channel' || kind === 'sea') return 0;
  return y >= 6 ? 1 : 2;
}

export function createGrid(): { width: number; height: number; cells: Cell[] } {
  const height = LAYOUT.length;
  const width = LAYOUT[0].length;
  const cells: Cell[] = [];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const trueKind = kindOf(LAYOUT[y][x]);
      const shownKind = SHOWN[`${x},${y}`] ?? trueKind;
      const nearCamp = y <= 1 || trueKind === 'sea' || y >= 6;
      cells.push({
        x,
        y,
        elevation: elevationOf(trueKind, y),
        trueKind,
        shownKind,
        revealed: nearCamp,
        target: x === 3 && y === 3,
      });
    }
  }
  return { width, height, cells };
}

export function glyphSpots(glyph: string): Point[] {
  const spots: Point[] = [];
  for (let y = 0; y < LAYOUT.length; y += 1) {
    for (let x = 0; x < LAYOUT[y].length; x += 1) {
      if (LAYOUT[y][x] === glyph) spots.push({ x, y });
    }
  }
  return spots;
}

/**
 * 门楣在全档案、地图、研判与处置中的唯一坐标来源。
 * 地图上的 'L' 标记、石门楣遗物、青铜线索解锁点都从这里取，
 * 不允许任何模块另写一份坐标。
 */
export const LINTEL_RELIC_ID = 'lintel';
const LINTEL_FALLBACK: Point = { x: 5, y: 6 };
export const LINTEL_SPOT: Point = glyphSpots('L')[0] ?? LINTEL_FALLBACK;

export function lintelSpot(): Point {
  return { ...LINTEL_SPOT };
}

/** 两道淤塞坝（地图上的 's'）：(2,3) 西坝、(9,3) 东坝 */
export function siltSpots(): Point[] {
  return glyphSpots('s');
}

/** 两条旧水道（地图上的 '='）：(2,4) 西口、(10,4) 东口 */
export function channelSpots(): Point[] {
  return glyphSpots('=');
}

export function walkableKind(kind: Kind): boolean {
  return kind !== 'sea' && kind !== 'masonry';
}

export function markTarget(doc: Expedition, x: number, y: number): Expedition {
  return {
    ...doc,
    cells: doc.cells.map(cell => ({ ...cell, target: cell.x === x && cell.y === y })),
  };
}

export function revealAround(doc: Expedition, x: number, y: number): Expedition {
  return {
    ...doc,
    cells: doc.cells.map(cell => {
      const near = Math.abs(cell.x - x) + Math.abs(cell.y - y) <= 1;
      return near ? { ...cell, revealed: true } : cell;
    }),
  };
}

export function paintShown(doc: Expedition, x: number, y: number, kind: Kind): Expedition {
  return {
    ...doc,
    cells: doc.cells.map(cell => (cell.x === x && cell.y === y ? { ...cell, shownKind: kind, revealed: true } : cell)),
  };
}
