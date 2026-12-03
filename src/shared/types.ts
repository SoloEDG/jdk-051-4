export type Kind =
  | 'sea'
  | 'sand'
  | 'dune'
  | 'rock'
  | 'channel'
  | 'silt'
  | 'masonry'
  | 'chamber'
  | 'camp';

export type Point = { x: number; y: number };

export type RelicPlace = Point | 'pack' | 'camp' | 'lost';
export type ToolPlace = Point | 'pack' | 'camp';

export interface Cell {
  x: number;
  y: number;
  elevation: number;
  trueKind: Kind;
  shownKind: Kind;
  revealed: boolean;
  target: boolean;
}

export interface Relic {
  id: string;
  name: string;
  weight: number;
  place: RelicPlace;
  clue: string;
  unlock: Point | null;
  correct: Point[];
}

export type ToolRole = 'probe' | 'pick' | 'crate' | 'sounding';

export interface Tool {
  id: string;
  name: string;
  role: ToolRole;
  durability: number;
  place: ToolPlace;
}

/** 流向：in = 海水经通道进入院内；out = 院内水经通道退回海；slack = 平流/无定向 */
export type FlowDirection = 'in' | 'out' | 'slack';

/** 通道（水口）标识：东口是门楣研判的主通道，西口同样登记在案 */
export type OutletId = 'east' | 'west';

/** 门楣处置决定：move = 提前搬走，stay = 留在原地 */
export type LintelChoice = 'move' | 'stay';

/** 一处通道的工程状态（东口收窄后壅高一格） */
export interface OutletState {
  narrowed: boolean;
}

/**
 * 一次测深写下的档案快照。
 * 判定只由这条记录自己的杆、流向、通道与读数算出；
 * 之后开坝改变流向/倾角，不会回改这条记录。
 */
export interface SoundingContext {
  id: string;
  seq: number;
  /** 写下记录时所处的潮时拍（doc.tick，从 0 起） */
  tick: number;
  /** 用的哪一根测深杆 */
  rodId: string;
  rodName: string;
  /** 杆在每一流强档下的倾角系数（度/档） */
  rodTiltCoeff: number;
  /** 测深所用通道 */
  channelId: OutletId;
  channelName: string;
  /** 杆尖落点（通道格）与操作站位 */
  rodPoint: Point;
  at: Point;
  /** 当时的流向与流强档（0-3） */
  flowDirection: FlowDirection;
  flowGrade: number;
  /** 杆相对竖直方向的倾角（度） */
  tiltDeg: number;
  /** 杆面读到的斜长（格），不是静水深度 */
  slantReading: number;
  /** 按倾角做几何校正后的竖直水深（格） */
  verticalDepth: number;
  /** 记录时的表定潮高与下一拍潮高 */
  tideHeightNow: number;
  tideHeightNext: number;
  tideDelta: number;
  /** 通道是否收窄及由此产生的壅高格数 */
  narrowed: boolean;
  backwater: number;
  /** 研判对象：门楣所在格（全图唯一坐标） */
  lintel: Point;
  lintelElevation: number;
  /** 推算的门楣格下一拍水位与结论 */
  forecastStage: number;
  willFloodNext: boolean;
  /** 可入档的完整依据文字 */
  basis: string;
}

/** 门楣处置决定，必须引用某一条测深记录并与其结论一致 */
export interface LintelDecision {
  recordId: string;
  choice: LintelChoice;
  tick: number;
  at: Point;
  consistent: boolean;
}

/** 杆还插在水里时的未归档测深会话；期间世界变化会改变实时流向与倾角 */
export interface ActiveSounding {
  rodId: string;
  channelId: OutletId;
  at: Point;
  rodPoint: Point;
  slantReading: number;
  startedTick: number;
}

export interface Find {
  id: string;
  relicId: string;
  name: string;
  tick: number;
  at: Point;
  clue: string;
}

export interface Expedition {
  version: 1;
  width: number;
  height: number;
  cells: Cell[];
  player: Point;
  tick: number;
  relics: Relic[];
  tools: Tool[];
  equipped: string | null;
  packLimit: number;
  weightLimit: number;
  finds: Find[];
  log: string[];
  /** 测深档案，最新一条在前；每条都是不可回改的上下文快照 */
  soundings: SoundingContext[];
  /** 门楣搬走/留下的决定，与所依据的测深记录绑定 */
  lintelDecision: LintelDecision | null;
  /** 各通道的工程状态（收窄/拓宽） */
  outletStates: Record<OutletId, OutletState>;
  /** 仍插在水里的测深杆会话 */
  activeSounding: ActiveSounding | null;
}

export const STORAGE_KEY = 'jdk051-saltgate';
