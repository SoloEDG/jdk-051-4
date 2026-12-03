# 盐门修道院

潮间带遗迹勘探的纯前端工作区。

## 本地

```bash
npm install
npm run dev
```

浏览器打开终端提示的本地地址。`npm run typecheck` 做类型检查，`npm run build` 做生产构建。

## Docker

```bash
docker compose up --build
```

浏览器打开 http://127.0.0.1:8051

## 东口测深与门楣研判（一致性约定）

- **唯一门楣坐标**：石门楣在地图、遗物、青铜线索解锁点、测深档案与处置决定中统一使用
  `coast/model/grid.ts` 的 `LINTEL_SPOT`（由布局里的 `L` 标记扫描得到，当前为 `5,6`），
  任何模块不得另写坐标。
- **杆倾校正**：在东口水道（杆点 `10,4`，岸侧站位 `11,4`）用测深杆读数时，杆随流向倾斜；
  杆面斜长 `slantReading` 不是静水深度，竖直水深为 `verticalDepth = slantReading × cos(tiltDeg)`，
  倾角由杆的标定系数与当前流强档决定（竹杆 10°/档、铁杆 5°/档）。
- **下一拍判定**：`forecastStage = verticalDepth + (tideHeight(tick+1) - tideHeight(tick)) + backwater`；
  东口收窄时 `backwater = 1`（壅高一格）。`门楣高程 < forecastStage` 才算上水（齐平不算，与洪水模型一致）。
- **档案快照绑定**：每次「插杆读数并归档」写入一条 `SoundingContext`，把当时的杆（id/名称/倾角系数）、
  通道（id/名称/杆点）、流向与流强、倾角、斜读与校正水深、收窄/壅水、潮差和结论一起固化；
  档案只追加、不回改。杆仍插在水里时去开另一处坝或收窄通道，实时流向/倾角会变，
  再读数会另立一条新记录，旧记录保持原上下文与原结论。
- **处置一致**：门楣「搬走 / 留下」决定必须引用某条测深记录，且与该记录结论严格对应
  （判定上水→搬走；判定不上水→留下）；矛盾选择会被驳回并写入日志。档案面板可对任意一条记录
  直接按其结论做决定。
- 完整规则与纯函数见 `src/features/sounding/model/sounding.ts`，界面在 `src/features/sounding/ui/SoundingPanel.tsx`。
