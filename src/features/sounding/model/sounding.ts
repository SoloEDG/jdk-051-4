import { adjacent, same } from '../../../shared/geometry';
import type {
  ActiveSounding,
  Expedition,
  FlowDirection,
  LintelChoice,
  LintelDecision,
  OutletId,
  Point,
  SoundingContext,
  Tool,
} from '../../../shared/types';
import { tideHeight } from '../../tide/model/cycle';
import { isWet } from '../../coast/lib/flood';
import { channelSpots, LINTEL_RELIC_ID, LINTEL_SPOT, siltSpots } from '../../coast/model/grid';

/** 东口收窄后，门楣一侧水面的壅高量（格） */
export const BACKWATER_CELLS = 1;
/** 杆相对竖直方向的最大倾角（度） */
export const MAX_TILT_DEG = 45;

export interface OutletDef {
  id: OutletId;
  /** 档案与界面使用的通道名，如「东口」 */
  name: string;
  channelName: string;
  /** 测深杆杆尖落点：地图上的 '=' 水道格（床面高程 0） */
  rodPoint: Point;
  /** 岸侧操作站位（与杆点相邻） */
  station: Point;
  /** 涨潮进水时水流沿通道的方向（格坐标增量） */
  incomingAxis: Point;
  /** 与该通道配套的淤塞坝 */
  damPoints: Point[];
}

function buildOutlets(): Record<OutletId, OutletDef> {
  const channels = channelSpots();
  const eastRod = channels.reduce((a, b) => (b.x > a.x ? b : a), channels[0] ?? { x: 10, y: 4 });
  const westRod = channels.reduce((a, b) => (b.x < a.x ? b : a), channels[0] ?? { x: 2, y: 4 });
  const dams = siltSpots();
  return {
    east: {
      id: 'east',
      name: '东口',
      channelName: '东口水道',
      rodPoint: { ...eastRod },
      station: { x: eastRod.x + 1, y: eastRod.y },
      incomingAxis: { x: 0, y: -1 },
      damPoints: dams.filter(p => p.x > 5).map(p => ({ ...p })),
    },
    west: {
      id: 'west',
      name: '西口',
      channelName: '西口水道',
      rodPoint: { ...westRod },
      station: { x: westRod.x - 1, y: westRod.y },
      incomingAxis: { x: 0, y: -1 },
      damPoints: dams.filter(p => p.x < 5).map(p => ({ ...p })),
    },
  };
}

export const OUTLETS: Record<OutletId, OutletDef> = buildOutlets();
export const OUTLET_LIST: OutletDef[] = [OUTLETS.east, OUTLETS.west];

/**
 * 测深杆标定：不同杆的轻重/刚性不同，同一流强下倾角不同。
 * tiltPerGrade = 每一流强档对应的倾角（度）。
 */
export interface SoundingRodSpec {
  id: string;
  name: string;
  tiltPerGrade: number;
}

export const SOUNDING_RODS: Record<string, SoundingRodSpec> = {
  'rod-bamboo': { id: 'rod-bamboo', name: '竹测深杆', tiltPerGrade: 10 },
  'rod-iron': { id: 'rod-iron', name: '铁测深杆', tiltPerGrade: 5 },
};

export function rodSpecOf(tool: Tool | undefined | null): SoundingRodSpec | null {
  if (!tool || tool.role !== 'sounding') return null;
  return SOUNDING_RODS[tool.id] ?? { id: tool.id, name: tool.name, tiltPerGrade: 8 };
}

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/** 杆在当前流强下相对竖直的倾角（度），流越强、杆越轻，倾得越厉害 */
export function tiltAngleDeg(spec: SoundingRodSpec, flowGrade: number): number {
  return round2(Math.min(MAX_TILT_DEG, spec.tiltPerGrade * Math.max(0, flowGrade)));
}

/** 倾斜杆的几何校正：竖直水深 = 沿杆读到的斜长 × cos(倾角) */
export function correctRodReading(slantReading: number, tiltDeg: number): number {
  return slantReading * Math.cos((tiltDeg * Math.PI) / 180);
}

/** 已知竖直水深与倾角，反推杆面会读到的斜长 */
export function slantReadingForDepth(verticalDepth: number, tiltDeg: number): number {
  const factor = Math.cos((tiltDeg * Math.PI) / 180);
  return factor === 0 ? verticalDepth : verticalDepth / factor;
}

export function directionLabel(direction: FlowDirection): string {
  if (direction === 'in') return '向内（海经通道进院）';
  if (direction === 'out') return '向外（院水经通道出海）';
  return '平流（无定向）';
}

export function directionShort(direction: FlowDirection): string {
  if (direction === 'in') return '进水';
  if (direction === 'out') return '出水';
  return '平流';
}

export interface FlowSnapshot {
  direction: FlowDirection;
  trend: 'rising' | 'falling' | 'slack';
  /** 流强档 0-3 */
  grade: number;
  /** 下一拍潮高 - 当前潮高 */
  delta: number;
  /** 已经切开成水道的坝（含另一处坝） */
  openDams: Point[];
  narrowed: boolean;
  /** 收窄壅高格数 */
  backwater: number;
}

export function outletNarrowed(doc: Expedition, channelId: OutletId): boolean {
  return doc.outletStates?.[channelId]?.narrowed ?? false;
}

/** 已被切开（silt -> channel）的全部淤塞坝 */
export function openedDams(doc: Expedition): Point[] {
  return siltSpots().filter(p => {
    const cell = doc.cells[p.y * doc.width + p.x];
    return cell?.trueKind === 'channel';
  });
}

/**
 * 由潮时趋势、坝的开闭与通道收窄状态推导当前流向/流强。
 * 杆还插在水里时，开另一处坝或收窄东口都会让这里的结果变化；
 * 已归档记录保存的是写下当时的快照，不会随这里重算。
 */
export function deriveFlow(doc: Expedition, channelId: OutletId): FlowSnapshot {
  const hNow = tideHeight(doc.tick);
  const hNext = tideHeight(doc.tick + 1);
  const delta = hNext - hNow;
  const trend: FlowSnapshot['trend'] = delta > 0 ? 'rising' : delta < 0 ? 'falling' : 'slack';
  const openDams = openedDams(doc);
  const narrowed = outletNarrowed(doc, channelId);

  let direction: FlowDirection;
  if (trend === 'rising') direction = 'in';
  else if (trend === 'falling') direction = 'out';
  else direction = openDams.length > 0 ? 'in' : 'slack';

  const grade = Math.max(0, Math.min(3, Math.abs(delta) + (openDams.length > 0 ? 1 : 0) + (narrowed ? 1 : 0)));

  return {
    direction,
    trend,
    grade,
    delta,
    openDams,
    narrowed,
    backwater: narrowed ? BACKWATER_CELLS : 0,
  };
}

export interface LintelForecast {
  spot: Point;
  elevation: number;
  /** 用校正水深 + 下一拍潮差 + 收窄壅水推算的门楣格水位 */
  stage: number;
  willFlood: boolean;
}

/**
 * 门楣下一拍上水判定。与 coast/lib/flood 的严格语义一致：
 * 只有推算水位严格高于门楣格高程才算上水（齐平不算）。
 */
export function forecastLintel(
  doc: Expedition,
  input: { verticalDepth: number; tideDelta: number; backwater: number },
): LintelForecast {
  const spot = { ...LINTEL_SPOT };
  const cell = doc.cells[spot.y * doc.width + spot.x];
  const elevation = cell?.elevation ?? 1;
  const stage = round3(input.verticalDepth + input.tideDelta + input.backwater);
  return { spot, elevation, stage, willFlood: elevation < stage };
}

export interface SoundingEligibility {
  ok: boolean;
  reason: string;
  rod: Tool | null;
  spec: SoundingRodSpec | null;
  outlet: OutletDef;
  flow: FlowSnapshot;
  tiltDeg: number | null;
  nearOutlet: boolean;
  rodWet: boolean;
}

function rodAccessible(tool: Tool, player: Point): boolean {
  if (tool.place === 'pack') return true;
  return typeof tool.place === 'object' && tool.place.x === player.x && tool.place.y === player.y;
}

/** 一次测深动作的前置条件与实时上下文（面板预览与执行共用） */
export function soundingEligibility(doc: Expedition, channelId: OutletId): SoundingEligibility {
  const outlet = OUTLETS[channelId];
  const flow = deriveFlow(doc, channelId);
  const rod = doc.tools.find(tool => tool.id === doc.equipped) ?? null;
  const spec = rodSpecOf(rod);
  const tiltDeg = spec ? tiltAngleDeg(spec, flow.grade) : null;
  const nearOutlet = adjacent(doc.player, outlet.rodPoint) || same(doc.player, outlet.rodPoint);
  const rodWet = isWet(doc, outlet.rodPoint.x, outlet.rodPoint.y, tideHeight(doc.tick));

  let reason = '';
  if (!rod || rod.role !== 'sounding') {
    reason = '细探用的探针不能测水深：先在「工具与背囊」里装备一根测深杆（竹杆在背囊，铁杆在营地）。';
  } else if (rod.durability <= 0) {
    reason = `${rod.name}的刻度已经磨坏，换一根测深杆。`;
  } else if (!rodAccessible(rod, doc.player)) {
    reason = `${rod.name}不在背囊或脚下，先把它取到身边并装备。`;
  } else if (!nearOutlet) {
    reason = `请走到${outlet.name}岸侧 ${outlet.station.x},${outlet.station.y}（杆点 ${outlet.rodPoint.x},${outlet.rodPoint.y}），把杆点进流动的通道。`;
  } else if (!rodWet) {
    reason = `${outlet.channelName}此刻没有过水（当前潮高 ${tideHeight(doc.tick)} 格）：等涨潮到水面推进通道，或先推进潮时。`;
  }

  return { ok: reason === '', reason, rod, spec, outlet, flow, tiltDeg, nearOutlet, rodWet };
}

export function buildBasis(record: Omit<SoundingContext, 'basis'>): string {
  const dir = directionShort(record.flowDirection);
  const tidePart = `下一拍潮高 ${record.tideHeightNext} 格（潮差 ${record.tideDelta > 0 ? '+' : ''}${record.tideDelta}）`;
  const backwaterPart = record.narrowed ? `；${record.channelName}收窄，水面壅高 +${record.backwater} 格` : '';
  const verdictPart = record.willFloodNext
    ? `推算水位 ${record.forecastStage} 格高于门楣高程 ${record.lintelElevation}，下一拍门楣格会上水`
    : `推算水位 ${record.forecastStage} 格不高于门楣高程 ${record.lintelElevation}，下一拍门楣格不会上水`;
  return [
    `杆面斜读 ${record.slantReading} 格是沿杆长度，不是静水深度。`,
    `${record.rodName}在${record.channelName}（杆点 ${record.rodPoint.x},${record.rodPoint.y}）顺${dir}流倾斜 ${record.tiltDeg}°（流强 ${record.flowGrade} 档），cos 校正后竖直水深 ${record.verticalDepth} 格。`,
    `${tidePart}${backwaterPart}；门楣位于 ${record.lintel.x},${record.lintel.y}（高程 ${record.lintelElevation}），${verdictPart}。`,
  ].join('');
}

export interface TakeSoundingResult {
  doc: Expedition;
  record: SoundingContext | null;
  error: string;
  message: string;
}

/** 执行一次测深：按当前杆/流向/通道生成不可变档案快照，并让杆保持在水中 */
export function takeSounding(doc: Expedition, channelId: OutletId): TakeSoundingResult {
  const eligibility = soundingEligibility(doc, channelId);
  if (!eligibility.ok || !eligibility.rod || !eligibility.spec || eligibility.tiltDeg === null) {
    return { doc, record: null, error: eligibility.reason, message: '' };
  }

  const { outlet, flow, rod, spec, tiltDeg } = eligibility;
  const hNow = tideHeight(doc.tick);
  const hNext = tideHeight(doc.tick + 1);
  // 通道床面高程为 0，校正后的竖直水深对应当前表定潮高。
  const trueDepth = hNow;
  const slantReading = round2(slantReadingForDepth(trueDepth, tiltDeg));
  const verticalDepth = round3(correctRodReading(slantReading, tiltDeg));
  const forecast = forecastLintel(doc, { verticalDepth, tideDelta: flow.delta, backwater: flow.backwater });

  const seq = doc.soundings.length + 1;
  const base: Omit<SoundingContext, 'basis'> = {
    id: `sounding-${seq}`,
    seq,
    tick: doc.tick,
    rodId: spec.id,
    rodName: spec.name,
    rodTiltCoeff: spec.tiltPerGrade,
    channelId: outlet.id,
    channelName: outlet.channelName,
    rodPoint: { ...outlet.rodPoint },
    at: { ...doc.player },
    flowDirection: flow.direction,
    flowGrade: flow.grade,
    tiltDeg,
    slantReading,
    verticalDepth,
    tideHeightNow: hNow,
    tideHeightNext: hNext,
    tideDelta: flow.delta,
    narrowed: flow.narrowed,
    backwater: flow.backwater,
    lintel: { ...forecast.spot },
    lintelElevation: forecast.elevation,
    forecastStage: forecast.stage,
    willFloodNext: forecast.willFlood,
  };
  const record: SoundingContext = { ...base, basis: buildBasis(base) };

  const worn: Expedition = {
    ...doc,
    tools: doc.tools.map(tool =>
      tool.id === rod.id ? { ...tool, durability: Math.max(0, tool.durability - 1) } : tool,
    ),
  };
  const session: ActiveSounding = {
    rodId: rod.id,
    channelId: outlet.id,
    at: { ...doc.player },
    rodPoint: { ...outlet.rodPoint },
    slantReading,
    startedTick: doc.tick,
  };
  const next: Expedition = {
    ...worn,
    soundings: [record, ...worn.soundings],
    activeSounding: session,
  };

  const verdictText = record.willFloodNext ? '门楣格下一拍会上水，应提前搬走' : '门楣格下一拍不会上水，可留在原地';
  const message = `测深档案 #${seq} 已归档：${record.rodName} · ${record.channelName} · ${directionShort(record.flowDirection)}流 ${record.flowGrade}档 · 杆倾 ${record.tiltDeg}°；斜读 ${record.slantReading} → 校正水深 ${record.verticalDepth} 格；${verdictText}（门楣 ${record.lintel.x},${record.lintel.y}）。`;

  return { doc: next, record, error: '', message };
}

export function retractSounding(doc: Expedition): Expedition {
  return { ...doc, activeSounding: null };
}

export function setOutletNarrowed(doc: Expedition, channelId: OutletId, narrowed: boolean): Expedition {
  return {
    ...doc,
    outletStates: {
      ...doc.outletStates,
      [channelId]: { narrowed },
    },
  };
}

export interface DecideLintelResult {
  doc: Expedition;
  decision: LintelDecision | null;
  error: string;
  message: string;
}

/**
 * 门楣处置必须与所依据的那条测深结论严格一致：
 * 判定上水 → 只能「搬走」；判定不上水 → 只能「留下」。
 * 不传 recordId 时以最新一条测深为准。
 */
export function decideLintel(
  doc: Expedition,
  choice: LintelChoice,
  recordId?: string,
): DecideLintelResult {
  const record = recordId ? doc.soundings.find(item => item.id === recordId) : doc.soundings[0];
  if (!record) {
    return {
      doc,
      decision: null,
      error: '档案里还没有测深记录：先在东口用测深杆测一次并归档，再决定门楣搬走还是留下。',
      message: '',
    };
  }

  const expected: LintelChoice = record.willFloodNext ? 'move' : 'stay';
  const choiceLabel = choice === 'move' ? '搬走' : '留下';
  const expectedLabel = expected === 'move' ? '搬走' : '留下';
  if (choice !== expected) {
    const verdictText = record.willFloodNext ? '下一拍会上水' : '下一拍不会上水';
    return {
      doc,
      decision: null,
      error: `测深 #${record.seq}（${record.channelName}·${record.rodName}·${directionShort(record.flowDirection)}流）判定门楣${verdictText}，与「${choiceLabel}门楣」不一致：这条判断要求「${expectedLabel}」。请按该次测深的结论处置，或重新测深后再决定。`,
      message: '',
    };
  }

  const decision: LintelDecision = {
    recordId: record.id,
    choice,
    tick: doc.tick,
    at: { ...doc.player },
    consistent: true,
  };
  const message =
    choice === 'move'
      ? `已绑定测深 #${record.seq} 决定：提前搬走石门楣（地图唯一位置 ${record.lintel.x},${record.lintel.y}）。判定依据为下一拍上水；请到门楣格把它装入背囊，回营地卸货才算搬迁完成。`
      : `已绑定测深 #${record.seq} 决定：石门楣留在 ${record.lintel.x},${record.lintel.y} 原地。该次测深判定下一拍不上水，处置与判断一致。`;

  return { doc: { ...doc, lintelDecision: decision }, decision, error: '', message };
}

/** 门楣遗物当前的物理位置状态（供地图与面板核对） */
export function lintelRelic(doc: Expedition) {
  return doc.relics.find(relic => relic.id === LINTEL_RELIC_ID) ?? null;
}

export type LintelPhysicalState = 'spot' | 'pack' | 'camp' | 'lost';

export function lintelPhysicalState(doc: Expedition): LintelPhysicalState {
  const relic = lintelRelic(doc);
  if (!relic) return 'spot';
  if (relic.place === 'lost') return 'lost';
  if (relic.place === 'pack') return 'pack';
  if (relic.place === 'camp') return 'camp';
  return 'spot';
}

/** 检查现有决定与它引用的记录是否仍然一致（记录不可变，理论上恒一致） */
export function decisionIsConsistent(doc: Expedition): boolean {
  const decision = doc.lintelDecision;
  if (!decision) return true;
  const record = doc.soundings.find(item => item.id === decision.recordId);
  if (!record) return false;
  return decision.choice === (record.willFloodNext ? 'move' : 'stay');
}
