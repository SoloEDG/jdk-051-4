import type { Expedition, LintelChoice, OutletId } from '../../../shared/types';
import { tideHeight } from '../../tide/model/cycle';
import { LINTEL_SPOT } from '../../coast/model/grid';
import {
  BACKWATER_CELLS,
  OUTLETS,
  deriveFlow,
  directionLabel,
  directionShort,
  lintelPhysicalState,
  rodSpecOf,
  soundingEligibility,
  tiltAngleDeg,
} from '../model/sounding';

interface Props {
  doc: Expedition;
  channel: OutletId;
  onChannel: (channel: OutletId) => void;
  onSounding: () => void;
  onRetract: () => void;
  onNarrow: (narrowed: boolean) => void;
  onDecideLintel: (choice: LintelChoice) => void;
}

const CHANNEL_OPTIONS: OutletId[] = ['east', 'west'];

const PHYSICAL_LABEL: Record<string, string> = {
  spot: '仍在门楣格',
  pack: '已装入背囊',
  camp: '已入营地库房',
  lost: '已被潮水卷走',
};

export function SoundingPanel({
  doc,
  channel,
  onChannel,
  onSounding,
  onRetract,
  onNarrow,
  onDecideLintel,
}: Props) {
  const outlet = OUTLETS[channel];
  const flow = deriveFlow(doc, channel);
  const eligibility = soundingEligibility(doc, channel);
  const equippedRod = doc.tools.find(tool => tool.id === doc.equipped && tool.role === 'sounding') ?? null;
  const spec = rodSpecOf(equippedRod);
  const tiltDeg = spec ? tiltAngleDeg(spec, flow.grade) : null;
  const latest = doc.soundings[0] ?? null;
  const decision = doc.lintelDecision;
  const physical = lintelPhysicalState(doc);
  const hNow = tideHeight(doc.tick);
  const hNext = tideHeight(doc.tick + 1);

  const expectedChoice: LintelChoice | null = latest ? (latest.willFloodNext ? 'move' : 'stay') : null;

  return (
    <section className="panel sounding-panel">
      <header>
        <h2>东口测深 · 门楣水情</h2>
        <p>
          测深杆顺流倾斜，杆面读到的是斜长；先按倾角 cos 校正成竖直水深，再结合下一拍潮差与收窄壅水，
          判定门楣格下一拍上不上水。每次归档都记下当时的杆、流向与通道，之后开坝改流也不会改写旧档。
        </p>
      </header>

      <div className="seg" role="group" aria-label="选择测深通道">
        {CHANNEL_OPTIONS.map(id => (
          <button
            key={id}
            type="button"
            className={channel === id ? 'seg-on' : ''}
            aria-pressed={channel === id}
            onClick={() => onChannel(id)}
          >
            {OUTLETS[id].name}通道
          </button>
        ))}
      </div>

      <dl className="ctx-grid">
        <div>
          <dt>通道 / 杆点</dt>
          <dd>
            {outlet.channelName}（{outlet.rodPoint.x},{outlet.rodPoint.y}）· 岸侧站位 {outlet.station.x},
            {outlet.station.y}
          </dd>
        </div>
        <div>
          <dt>潮时</dt>
          <dd>
            第 {doc.tick + 1} 拍 · 现潮 {hNow} 格 → 下一拍 {hNext} 格
          </dd>
        </div>
        <div>
          <dt>当前流向</dt>
          <dd>
            {directionLabel(flow.direction)}（流强 {flow.grade} 档）
            {flow.openDams.length > 0 ? ` · 已开坝 ${flow.openDams.length} 处` : ''}
          </dd>
        </div>
        <div>
          <dt>用杆 / 倾角</dt>
          <dd>
            {equippedRod && spec
              ? `${equippedRod.name}（耐久 ${equippedRod.durability}）· 预计倾 ${tiltDeg}°`
              : '未装备测深杆'}
          </dd>
        </div>
        <div>
          <dt>东口收窄</dt>
          <dd>
            {flow.narrowed ? `已收窄 · 门楣侧壅水 +${BACKWATER_CELLS} 格` : '未收窄 · 无壅水'}
          </dd>
        </div>
        <div>
          <dt>门楣图位</dt>
          <dd>
            {latest ? `${latest.lintel.x},${latest.lintel.y}` : `${LINTEL_SPOT.x},${LINTEL_SPOT.y}`} · 高程{' '}
            {latest ? latest.lintelElevation : 1} 格 · 实物状态：{PHYSICAL_LABEL[physical]}
          </dd>
        </div>
      </dl>

      {!eligibility.ok && <p className="hint warn">{eligibility.reason}</p>}
      {eligibility.ok && (
        <p className="hint ok">
          站位、杆与流动水都就绪：按当前{directionShort(flow.direction)}流与 {tiltDeg}° 倾角读数归档。
        </p>
      )}

      <div className="row">
        <button type="button" onClick={onSounding}>
          {doc.activeSounding ? '按当前流向再读一次并归档' : '插杆读数并归档'}
        </button>
        {doc.activeSounding && (
          <button type="button" className="ghost" onClick={onRetract}>
            拔杆
          </button>
        )}
        <button type="button" className="ghost" onClick={() => onNarrow(!flow.narrowed)}>
          {flow.narrowed ? '拓宽通道（取消壅水）' : '收窄东口（壅高 +1 格）'}
        </button>
      </div>

      {doc.activeSounding && (
        <p className="session-note">
          测深杆仍插在{OUTLETS[doc.activeSounding.channelId].name}水中（第 {doc.activeSounding.startedTick + 1} 拍
          插入）。你可以先去开另一处坝或切换收窄状态；回到这里再读数时，会按新的流向与倾角另立一条档案，
          旧记录保持原样。
        </p>
      )}

      {latest && (
        <div className={`verdict ${latest.willFloodNext ? 'verdict-wet' : 'verdict-dry'}`}>
          <div className="verdict-head">
            <h3>
              最新测深 #{latest.seq} · 门楣（{latest.lintel.x},{latest.lintel.y}）下一拍
            </h3>
            <span className={`badge ${latest.willFloodNext ? 'badge-wet' : 'badge-dry'}`}>
              {latest.willFloodNext ? '会上水' : '不会上水'}
            </span>
          </div>
          <p className="verdict-math">
            {latest.rodName} · {latest.channelName} · {directionShort(latest.flowDirection)}流 {latest.flowGrade}
            档 · 倾角 {latest.tiltDeg}° · 斜读 {latest.slantReading} → 校正水深 {latest.verticalDepth} 格 ·
            推算水位 {latest.forecastStage} 格（门楣高程 {latest.lintelElevation}）
            {latest.narrowed ? ` · 收窄壅水 +${latest.backwater}` : ''}
          </p>
          <div className="decision-row">
            <button
              type="button"
              className={expectedChoice === 'move' ? 'decision-btn decision-yes' : 'decision-btn'}
              onClick={() => onDecideLintel('move')}
              aria-pressed={decision?.choice === 'move'}
            >
              决定提前搬走门楣
            </button>
            <button
              type="button"
              className={expectedChoice === 'stay' ? 'decision-btn decision-yes' : 'decision-btn'}
              onClick={() => onDecideLintel('stay')}
              aria-pressed={decision?.choice === 'stay'}
            >
              决定留门在原地
            </button>
          </div>
          {decision ? (
            <p className={`hint ${decision.consistent ? 'ok' : 'warn'}`}>
              当前决定：{decision.choice === 'move' ? '搬走' : '留下'}
              （依据测深 #{doc.soundings.find(item => item.id === decision.recordId)?.seq ?? '?'}）·
              与该次判定{decision.consistent ? '一致' : '不一致'}。
              {decision.choice === 'move' && physical === 'spot' && ' 请到门楣格把石门楣装入背囊并运回营地。'}
            </p>
          ) : (
            <p className="hint">决定必须与最新一条测深结论一致：判定上水选「搬走」，判定不上水选「留下」；选错会被档案驳回。</p>
          )}
        </div>
      )}
      {!latest && (
        <p className="hint">尚无测深档案。完成第一次读数后，这里会给出与该次杆、流向、通道绑定的上水判定和处置按钮。</p>
      )}
    </section>
  );
}
