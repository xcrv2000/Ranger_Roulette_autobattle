import type { AnalyticsReport } from './db.js';

function esc(str: string): string {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function renderAdminDashboardHtml(report: AnalyticsReport, tokenQuery = ''): string {
  const o = report.overview;
  const qSuffix = tokenQuery ? `&token=${encodeURIComponent(tokenQuery)}` : '';
  const windowLinks = [
    { label: '近24小时', days: '1' },
    { label: '近7天', days: '7' },
    { label: '近14天', days: '14' },
    { label: '近30天', days: '30' },
    { label: '全部', days: 'all' },
  ]
    .map((w) => {
      const active =
        (w.days === 'all' && report.windowDays === null) ||
        String(report.windowDays) === w.days;
      return `<a href="/api/admin/dashboard?days=${w.days}${qSuffix}" class="pill ${
        active ? 'active' : ''
      }">${w.label}</a>`;
    })
    .join('');

  // 构建 12(wins 0..11) x 6(hearts 6..1) 快照池热力表
  const poolMap = new Map<string, number>();
  for (const row of report.snapshotPoolMatrix) {
    poolMap.set(`${row.wins}_${row.hearts}`, row.count);
  }
  const poolRowsHtml = Array.from({ length: 12 }, (_, wins) => {
    const cells = [6, 5, 4, 3, 2, 1]
      .map((hearts) => {
        const cnt = poolMap.get(`${wins}_${hearts}`) ?? 0;
        const cls = cnt === 0 ? 'zero' : cnt < 5 ? 'low' : 'ok';
        return `<td class="num ${cls}">${cnt}</td>`;
      })
      .join('');
    return `<tr><td class="mono">🏆 ${wins}胜</td>${cells}</tr>`;
  }).join('');

  const winsCurveHtml =
    report.winsCurve.length === 0
      ? `<tr><td colspan="5" class="muted">暂无战斗记录</td></tr>`
      : report.winsCurve
          .map(
            (w) => `<tr>
              <td class="mono">🏆 ${w.wins}胜</td>
              <td class="num">${w.battles}</td>
              <td class="num ${w.playerWinRate >= 60 ? 'hi' : w.playerWinRate <= 40 ? 'lo' : ''}">${w.playerWinRate}%</td>
              <td class="num">${w.realPvpRate}%</td>
              <td class="num">${w.avgRounds}</td>
            </tr>`,
          )
          .join('');

  const gunRowsHtml =
    report.gunRelicBalance.length === 0
      ? `<tr><td colspan="5" class="muted">暂无数据</td></tr>`
      : report.gunRelicBalance
          .map(
            (g) => `<tr>
              <td>${esc(g.name)}</td>
              <td class="num">${g.battles}</td>
              <td class="num">${g.pickRate}%</td>
              <td class="num ${g.winRate >= 58 ? 'hi' : g.winRate <= 42 ? 'lo' : ''}">${g.winRate}%</td>
              <td class="num">${g.avgRounds}</td>
            </tr>`,
          )
          .join('');

  const accRowsHtml =
    report.accessoryBalance.length === 0
      ? `<tr><td colspan="4" class="muted">暂无数据</td></tr>`
      : report.accessoryBalance
          .map(
            (a) => `<tr>
              <td>${esc(a.name)}</td>
              <td class="num">${a.battles}</td>
              <td class="num">${a.pickRate}%</td>
              <td class="num ${a.winRate >= 58 ? 'hi' : a.winRate <= 42 ? 'lo' : ''}">${a.winRate}%</td>
            </tr>`,
          )
          .join('');

  const cardRowsHtml =
    report.cardBalance.length === 0
      ? `<tr><td colspan="6" class="muted">暂无数据</td></tr>`
      : report.cardBalance
          .map(
            (c) => `<tr>
              <td>${esc(c.name)} <span class="sub">${esc(c.cardId)}</span></td>
              <td class="mono">${esc(c.rarity)}</td>
              <td class="num">${c.battles}</td>
              <td class="num">${c.pickRate}%</td>
              <td class="num ${c.winRate >= 58 ? 'hi' : c.winRate <= 42 ? 'lo' : ''}">${c.winRate}%</td>
              <td class="num">${c.avgStar}★</td>
            </tr>`,
          )
          .join('');

  const tagRowsHtml =
    report.labTelemetry.topInspirationTags.length === 0
      ? `<span class="muted">暂无灵感选择记录</span>`
      : report.labTelemetry.topInspirationTags
          .map((t) => `<span class="tag-chip">${esc(t.tag)} <b>${t.picks}</b></span>`)
          .join('');

  const eventRowsHtml = Object.entries(report.labTelemetry.eventCounts)
    .map(([k, v]) => `<span class="tag-chip">${esc(k)} <b>${v}</b></span>`)
    .join('') || `<span class="muted">暂无行为埋点记录</span>`;

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>漫游轮盘 · 运营与平衡数据后台</title>
  <style>
    :root { color-scheme: dark; }
    * { box-sizing: border-box; }
    body {
      margin: 0; padding: 20px; background: #0f0d0c; color: #f2e8da;
      font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif;
      font-size: 13px; line-height: 1.5;
    }
    .wrap { max-width: 1180px; margin: 0 auto; display: flex; flex-direction: column; gap: 18px; }
    header { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 12px; border-bottom: 1px solid #3d322a; padding-bottom: 12px; }
    h1 { margin: 0; font-size: 20px; color: #fcd34d; }
    .meta { color: #a69787; font-size: 12px; }
    .pills { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
    .pill { text-decoration: none; color: #d6c7b6; background: #1d1815; border: 1px solid #3d322a; padding: 5px 10px; border-radius: 6px; font-size: 12px; }
    .pill.active { background: #f59e0b; color: #0f0d0c; border-color: #fcd34d; font-weight: 700; }
    .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(155px, 1fr)); gap: 10px; }
    .kpi { background: #1a1512; border: 1px solid #3d322a; border-radius: 8px; padding: 12px; }
    .kpi .lbl { color: #a69787; font-size: 11px; }
    .kpi .val { font-size: 22px; font-weight: 800; color: #f2e8da; margin-top: 2px; font-variant-numeric: tabular-nums; }
    .kpi .sub { color: #a69787; font-size: 11px; margin-top: 2px; }
    .grid2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(420px, 1fr)); gap: 16px; }
    .card { background: #1a1512; border: 1px solid #3d322a; border-radius: 8px; padding: 14px; overflow-x: auto; }
    .card h2 { margin: 0 0 10px; font-size: 14px; color: #67e8f9; display: flex; justify-content: space-between; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th, td { padding: 6px 8px; border-bottom: 1px solid #2b231d; text-align: left; }
    th { color: #a69787; font-weight: 600; background: #14100d; }
    .num { text-align: right; font-variant-numeric: tabular-nums; font-family: ui-monospace, monospace; }
    .mono { font-family: ui-monospace, monospace; }
    .sub { color: #786b5e; font-size: 11px; }
    .muted { color: #786b5e; text-align: center; padding: 14px; }
    .hi { color: #34d399; font-weight: 700; }
    .lo { color: #fb7185; font-weight: 700; }
    .zero { color: #5b4a3e; }
    .low { color: #fcd34d; }
    .ok { color: #34d399; font-weight: 700; }
    .chips { display: flex; flex-wrap: wrap; gap: 6px; }
    .tag-chip { background: #27201c; border: 1px solid #4a3d33; padding: 3px 8px; border-radius: 999px; font-size: 12px; }
    .tag-chip b { color: #fcd34d; margin-left: 4px; }
  </style>
</head>
<body>
  <div class="wrap">
    <header>
      <div>
        <h1>漫游轮盘 · 后台运营与平衡数据看板</h1>
        <div class="meta">版本 v${esc(report.version)} · 生成时间 ${esc(report.generatedAt)}</div>
      </div>
      <div class="pills">
        ${windowLinks}
        <a href="/api/admin/stats?days=${report.windowDays ?? 'all'}${qSuffix}" class="pill" target="_blank">导出 JSON</a>
      </div>
    </header>

    <section class="kpis">
      <div class="kpi"><div class="lbl">独立玩家 (总 / 24h / 7d)</div><div class="val">${o.totalUniquePlayers}</div><div class="sub">DAU ${o.dau24h} · WAU ${o.wau7d}</div></div>
      <div class="kpi"><div class="lbl">对局总数 (24h)</div><div class="val">${o.totalBattles}</div><div class="sub">近24h: ${o.battles24h} 场</div></div>
      <div class="kpi"><div class="lbl">真人快照匹配率</div><div class="val">${o.realPvpRate}%</div><div class="sub">同血 ${o.exactMatchCount} · 高血 ${o.higherHpMatchCount} · AI ${o.botMatchCount}</div></div>
      <div class="kpi"><div class="lbl">整体玩家胜率 / 平局率</div><div class="val">${o.overallPlayerWinRate}%</div><div class="sub">平局 ${o.drawRate}% · 均 ${o.avgRounds} 回合</div></div>
      <div class="kpi"><div class="lbl">完赛场次 / 12胜通关率</div><div class="val">${o.championRate}%</div><div class="sub">12胜 ${o.champions12Win}/${o.totalRunsFinished} · 均胜 ${o.avgFinalWins}</div></div>
      <div class="kpi"><div class="lbl">当前版本快照池总量</div><div class="val">${o.snapshotPoolTotal}</div><div class="sub">同胜场且血量≥己方匹配</div></div>
    </section>

    <section class="grid2">
      <div class="card">
        <h2>快照池储量矩阵（胜场 × 剩余血量 ❤️）</h2>
        <table>
          <thead><tr><th>胜场</th><th class="num">❤️6</th><th class="num">❤️5</th><th class="num">❤️4</th><th class="num">❤️3</th><th class="num">❤️2</th><th class="num">❤️1</th></tr></thead>
          <tbody>${poolRowsHtml}</tbody>
        </table>
      </div>

      <div class="card">
        <h2>各胜场段难度曲线</h2>
        <table>
          <thead><tr><th>胜场</th><th class="num">对局数</th><th class="num">玩家胜率</th><th class="num">真人率</th><th class="num">均回合</th></tr></thead>
          <tbody>${winsCurveHtml}</tbody>
        </table>
      </div>
    </section>

    <section class="grid2">
      <div class="card">
        <h2>新弹匣平衡统计（5把枪）</h2>
        <table>
          <thead><tr><th>新弹匣</th><th class="num">场次</th><th class="num">携带率</th><th class="num">胜率</th><th class="num">均回合</th></tr></thead>
          <tbody>${gunRowsHtml}</tbody>
        </table>
      </div>

      <div class="card">
        <h2>研发室行为与灵感标签热度</h2>
        <div style="margin-bottom:10px;">
          <div class="meta" style="margin-bottom:6px;">行为埋点计数</div>
          <div class="chips">${eventRowsHtml}</div>
        </div>
        <div>
          <div class="meta" style="margin-bottom:6px;">灵感标签勾选排行</div>
          <div class="chips">${tagRowsHtml}</div>
        </div>
      </div>
    </section>

    <section class="grid2">
      <div class="card">
        <h2>普通饰品平衡统计（16件）</h2>
        <table>
          <thead><tr><th>饰品</th><th class="num">出场</th><th class="num">携带率</th><th class="num">胜率</th></tr></thead>
          <tbody>${accRowsHtml}</tbody>
        </table>
      </div>

      <div class="card">
        <h2>子弹平衡统计（活跃弹匣携带）</h2>
        <table>
          <thead><tr><th>子弹</th><th>稀有</th><th class="num">出场</th><th class="num">携带率</th><th class="num">胜率</th><th class="num">均星</th></tr></thead>
          <tbody>${cardRowsHtml}</tbody>
        </table>
      </div>
    </section>
  </div>
</body>
</html>`;
}
