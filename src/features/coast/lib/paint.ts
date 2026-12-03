import { isPoint, keyOf } from '../../../shared/geometry';
import type { Cell, Expedition, Kind, OutletId, Point } from '../../../shared/types';
import { isWet } from './flood';
import { LINTEL_RELIC_ID, LINTEL_SPOT } from '../model/grid';
import {
  OUTLETS,
  SOUNDING_RODS,
  deriveFlow,
  rodSpecOf,
  tiltAngleDeg,
} from '../../sounding/model/sounding';

export const TILE = 52;

const FILL: Record<Kind, string> = {
  sea: '#123848',
  sand: '#c9a27a',
  dune: '#b88958',
  rock: '#6d5b4f',
  channel: '#8a6a48',
  silt: '#7a5a3a',
  masonry: '#5c4a42',
  chamber: '#8d6f55',
  camp: '#d4b48a',
};

export function sizeOf(doc: Expedition): { width: number; height: number } {
  return { width: doc.width * TILE, height: doc.height * TILE };
}

function hatch(ctx: CanvasRenderingContext2D, cell: Cell, wet: boolean): void {
  if (cell.shownKind !== 'masonry' && cell.shownKind !== 'silt') return;
  ctx.strokeStyle = wet ? 'rgba(12,40,48,0.35)' : 'rgba(28,20,14,0.28)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  const x = cell.x * TILE;
  const y = cell.y * TILE;
  for (let i = 6; i < TILE; i += 8) {
    ctx.moveTo(x + i, y);
    ctx.lineTo(x, y + i);
  }
  ctx.stroke();
}

function relicMark(ctx: CanvasRenderingContext2D, at: Point, spark: number): void {
  const cx = at.x * TILE + TILE / 2;
  const cy = at.y * TILE + TILE / 2;
  ctx.fillStyle = `rgba(232,160,74,${0.55 + spark * 0.35})`;
  ctx.beginPath();
  ctx.arc(cx, cy - 4, 4.5, 0, Math.PI * 2);
  ctx.fill();
}

/** 通道焦点高亮：测深面板当前选择的通道杆点与岸侧站位 */
function drawFocusChannel(ctx: CanvasRenderingContext2D, focus: OutletId | undefined): void {
  if (!focus) return;
  const outlet = OUTLETS[focus];
  const mark = (point: Point, color: string, dash: number[]) => {
    ctx.strokeStyle = color;
    ctx.setLineDash(dash);
    ctx.lineWidth = 1.6;
    ctx.strokeRect(point.x * TILE + 4, point.y * TILE + 4, TILE - 8, TILE - 8);
    ctx.setLineDash([]);
  };
  mark(outlet.rodPoint, 'rgba(200,228,212,0.9)', [5, 3]);
  mark(outlet.station, 'rgba(232,160,74,0.75)', [2, 3]);
}

/**
 * 门楣的地图标记永远画在唯一坐标 LINTEL_SPOT，与档案/遗物/决定共用同一来源。
 * 实物仍在格上时画实心石门楣；已搬走/流失时画虚线定位框与状态角标。
 */
function drawLintelMarker(ctx: CanvasRenderingContext2D, doc: Expedition, spark: number): void {
  const spot = LINTEL_SPOT;
  const cell = doc.cells[spot.y * doc.width + spot.x];
  if (!cell || !cell.revealed) return;
  const cx = spot.x * TILE + TILE / 2;
  const cy = spot.y * TILE + TILE / 2;

  const relic = doc.relics.find(item => item.id === LINTEL_RELIC_ID);
  const physicallyHere = Boolean(relic && isPoint(relic.place) && relic.place.x === spot.x && relic.place.y === spot.y);
  const decision = doc.lintelDecision;
  const latestWet = doc.soundings[0]?.willFloodNext ?? false;

  // 上水预警脉冲环（来自最新一条绑定门楣的测深结论）
  if (latestWet) {
    ctx.strokeStyle = `rgba(217,108,63,${0.35 + spark * 0.4})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, 17 + spark * 3, 0, Math.PI * 2);
    ctx.stroke();
  }

  if (!physicallyHere) {
    ctx.strokeStyle = decision?.choice === 'move' ? 'rgba(232,160,74,0.95)' : 'rgba(200,228,212,0.8)';
    ctx.setLineDash([4, 3]);
    ctx.lineWidth = 1.6;
    ctx.strokeRect(cx - 16, cy - 14, 32, 28);
    ctx.setLineDash([]);
  }

  // 门形石楣：两根门柱 + 横楣
  const stone = physicallyHere ? '#e3cfaa' : 'rgba(227,207,170,0.55)';
  const edge = '#1c1710';
  ctx.lineWidth = 1.2;
  ctx.fillStyle = stone;
  ctx.strokeStyle = edge;
  // 门柱
  ctx.fillRect(cx - 13, cy - 2, 5, 15);
  ctx.strokeRect(cx - 13, cy - 2, 5, 15);
  ctx.fillRect(cx + 8, cy - 2, 5, 15);
  ctx.strokeRect(cx + 8, cy - 2, 5, 15);
  // 横楣
  ctx.beginPath();
  ctx.roundRect(cx - 17, cy - 9, 34, 7, 2);
  ctx.fill();
  ctx.stroke();

  // 状态角标：决定搬走=琥珀三角；决定留下=青绿圆点；实物已运走=灰点
  let badgeColor = '';
  if (decision?.choice === 'move') badgeColor = '#e8a04a';
  else if (decision?.choice === 'stay') badgeColor = '#7fc9a8';
  else if (relic?.place === 'camp' || relic?.place === 'pack') badgeColor = '#9fb3ac';
  if (badgeColor) {
    ctx.fillStyle = badgeColor;
    ctx.beginPath();
    ctx.arc(cx + 15, cy - 12, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = edge;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

/**
 * 杆还插在水里时，按当前流向与倾角画出杆在水面上的投影：
 * 顶杆相对杆尖沿流向偏移，倾角越大投影越长（顶视几何）。
 */
function drawSoundingRod(ctx: CanvasRenderingContext2D, doc: Expedition): void {
  const session = doc.activeSounding;
  if (!session) return;
  const outlet = OUTLETS[session.channelId];
  const point = outlet.rodPoint;
  const flow = deriveFlow(doc, session.channelId);
  const rodTool = doc.tools.find(tool => tool.id === session.rodId) ?? null;
  const spec = rodSpecOf(rodTool) ?? SOUNDING_RODS[session.rodId] ?? { id: session.rodId, name: session.rodId, tiltPerGrade: 8 };
  const tiltDeg = tiltAngleDeg(spec, flow.grade);

  const axis: Point =
    flow.direction === 'in'
      ? { ...outlet.incomingAxis }
      : flow.direction === 'out'
        ? { x: -outlet.incomingAxis.x, y: -outlet.incomingAxis.y }
        : { x: 0, y: 0 };
  const cx = point.x * TILE + TILE / 2;
  const cy = point.y * TILE + TILE / 2;
  const projection = 7 + Math.sin((tiltDeg * Math.PI) / 180) * 24;
  const tipX = cx;
  const tipY = cy;
  const topX = cx + axis.x * projection;
  const topY = cy + axis.y * projection;

  // 杆身（深色描边 + 竹色杆体）
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(28,23,16,0.85)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(tipX, tipY);
  ctx.lineTo(topX, topY);
  ctx.stroke();
  ctx.strokeStyle = '#d9b36c';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(tipX, tipY);
  ctx.lineTo(topX, topY);
  ctx.stroke();
  // 杆尖（着床点）与握柄端
  ctx.fillStyle = '#1c1710';
  ctx.beginPath();
  ctx.arc(tipX, tipY, 2.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#f0e2c4';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(topX, topY, 3, 0, Math.PI * 2);
  ctx.stroke();
}

export function paintCoast(
  ctx: CanvasRenderingContext2D,
  doc: Expedition,
  height: number,
  hover: Point | null,
  spark: number,
  focusChannel?: OutletId,
): void {
  const { width, height: pixelHeight } = sizeOf(doc);
  ctx.clearRect(0, 0, width, pixelHeight);
  const wetKeys = new Set<string>();
  for (const cell of doc.cells) {
    if (isWet(doc, cell.x, cell.y, height)) wetKeys.add(keyOf(cell.x, cell.y));
  }
  for (const cell of doc.cells) {
    const x = cell.x * TILE;
    const y = cell.y * TILE;
    const wet = wetKeys.has(keyOf(cell.x, cell.y));
    const kind = cell.revealed ? cell.shownKind : 'dune';
    ctx.fillStyle = cell.revealed ? FILL[kind] : '#24343c';
    ctx.fillRect(x + 1, y + 1, TILE - 2, TILE - 2);
    if (cell.revealed) hatch(ctx, cell, wet);
    if (wet && cell.trueKind !== 'sea') {
      ctx.fillStyle = 'rgba(26,107,122,0.46)';
      ctx.fillRect(x + 1, y + 1, TILE - 2, TILE - 2);
      ctx.fillStyle = 'rgba(200,228,212,0.55)';
      ctx.fillRect(x + 2, y + 2, TILE - 4, 3);
    }
    if (cell.target && cell.revealed) {
      ctx.strokeStyle = '#e8a04a';
      ctx.setLineDash([4, 3]);
      ctx.strokeRect(x + 6, y + 6, TILE - 12, TILE - 12);
      ctx.setLineDash([]);
    }
    if (hover && hover.x === cell.x && hover.y === cell.y) {
      ctx.strokeStyle = '#c8e4d4';
      ctx.strokeRect(x + 2, y + 2, TILE - 4, TILE - 4);
    }
  }
  drawFocusChannel(ctx, focusChannel);
  drawLintelMarker(ctx, doc, spark);
  for (const relic of doc.relics) {
    const place = relic.place;
    if (!isPoint(place)) continue;
    if (relic.id === LINTEL_RELIC_ID) continue; // 门楣用唯一坐标的专用标记
    const cell = doc.cells.find(item => item.x === place.x && item.y === place.y);
    if (!cell?.revealed) continue;
    relicMark(ctx, place, spark);
  }
  drawSoundingRod(ctx, doc);
  const px = doc.player.x * TILE + TILE / 2;
  const py = doc.player.y * TILE + TILE / 2;
  ctx.fillStyle = '#1c1710';
  ctx.beginPath();
  ctx.arc(px, py + 4, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#e8a04a';
  ctx.beginPath();
  ctx.moveTo(px - 9, py - 2);
  ctx.lineTo(px + 9, py - 2);
  ctx.lineTo(px, py - 14);
  ctx.closePath();
  ctx.fill();
}
