import type { Expedition, LintelChoice } from '../../../shared/types';
import { campNames, lostNames } from '../model/records';
import { summary } from '../lib/storage';
import { directionShort } from '../../sounding/model/sounding';
import { LINTEL_SPOT } from '../../coast/model/grid';

interface Props {
  doc: Expedition;
  onReset: () => void;
  onDecideLintel: (choice: LintelChoice, recordId: string) => void;
}

export function ArchivePanel({ doc, onReset, onDecideLintel }: Props) {
  const camp = campNames(doc);
  const lost = lostNames(doc);
  const decision = doc.lintelDecision;
  const decisionRecord = decision
    ? doc.soundings.find(record => record.id === decision.recordId) ?? null
    : null;
  const lintelAt = LINTEL_SPOT;

  return (
    <section className="panel">
      <header>
        <h2>遗迹档案</h2>
        <p>{summary(doc)}</p>
      </header>

      <h3>门楣研判与处置</h3>
      <p className="coord">
        地图与档案共用门楣坐标：{lintelAt.x},{lintelAt.y}（石门楣）。
      </p>
      {decision && decisionRecord ? (
        <p className={`hint ${decision.consistent ? 'ok' : 'warn'}`}>
          处置决定：<b>{decision.choice === 'move' ? '提前搬走' : '留在原地'}</b>
          ，绑定测深 #{decisionRecord.seq}（{decisionRecord.channelName} · {decisionRecord.rodName} ·{' '}
          {directionShort(decisionRecord.flowDirection)}流）；该记录判定门楣
          {decisionRecord.willFloodNext ? '下一拍会上水' : '下一拍不会上水'}，决定与判断
          {decision.consistent ? '一致。' : '不一致！'}
        </p>
      ) : (
        <p className="hint">还没有门楣处置决定；测深归档后在「东口测深」面板按结论选择搬走或留下。</p>
      )}

      <h3>测深档案（杆 · 流向 · 通道快照）</h3>
      {doc.soundings.length === 0 ? (
        <ul className="notes">
          <li>还没有测深记录。在东口用测深杆读数归档后，这里会保留每一次判定与其上下文。</li>
        </ul>
      ) : (
        <ul className="sounding-records">
          {doc.soundings.map(record => (
            <li key={record.id} className={`sounding-record ${record.willFloodNext ? 'is-wet' : 'is-dry'}`}>
              <div className="record-head">
                <b>
                  #{record.seq} · 第 {record.tick + 1} 拍
                </b>
                <span className={`badge ${record.willFloodNext ? 'badge-wet' : 'badge-dry'}`}>
                  门楣 {record.lintel.x},{record.lintel.y}：{record.willFloodNext ? '下一拍会上水' : '下一拍不会上水'}
                </span>
              </div>
              <p className="record-context">
                杆：{record.rodName}（倾角系数 {record.rodTiltCoeff}°/档）· 通道：{record.channelName}（杆点{' '}
                {record.rodPoint.x},{record.rodPoint.y}，站位 {record.at.x},{record.at.y}）· 流向：
                {directionShort(record.flowDirection)} {record.flowGrade} 档 · 杆倾 {record.tiltDeg}°
                {record.narrowed ? ` · 通道收窄壅水 +${record.backwater}` : ''}
              </p>
              <p className="record-math">
                杆面斜读 {record.slantReading} 格 × cos {record.tiltDeg}° = 校正水深 {record.verticalDepth} 格；
                下一拍潮高 {record.tideHeightNext}（潮差 {record.tideDelta > 0 ? '+' : ''}
                {record.tideDelta}）；门楣高程 {record.lintelElevation}，推算水位 {record.forecastStage} 格。
              </p>
              <p className="record-basis">{record.basis}</p>
              <div className="record-actions">
                <button type="button" className="tiny" onClick={() => onDecideLintel('move', record.id)}>
                  按此判定搬走
                </button>
                <button type="button" className="tiny ghost" onClick={() => onDecideLintel('stay', record.id)}>
                  按此判定留下
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <h3>出土线索</h3>
      <ul className="notes">
        {doc.finds.length === 0 ? <li>还没有改图的线索。</li> : doc.finds.map(find => (
          <li key={find.id}>
            <b>{find.name}</b>
            潮时 {find.tick + 1} · {find.at.x},{find.at.y} · {find.clue}
          </li>
        ))}
      </ul>
      <p className="hint">
        营地：{camp.join('、') || '空'}。流失：{lost.join('、') || '无'}。
      </p>
      <button type="button" className="ghost" onClick={onReset}>
        重开探险
      </button>
    </section>
  );
}
