import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import '../style/Analytics.css';
import { FoodCategory, WasteReason } from '../types/freshtrack.js';
import { formatCurrency } from '../services/liveBridge.js';

const REASON_COLORS = {
  [WasteReason.Expired]: '#b91c1c',
  [WasteReason.Spoiled]: '#d97706',
  [WasteReason.Overbought]: '#0369a1',
  [WasteReason.Damaged]: '#64748b',
  [WasteReason.Leftover]: '#0f766e',
};

const RISK_BUCKET_COLORS = ['#7c3aed', '#8b5cf6', '#0284c7', '#d97706', '#dc2626'];

export function AnalyticsView({
  activeItems,
  wasteLogs,
  currency,
  dataSource = 'demo',
  liveAnalytics = null,
}) {
  const [metric, setMetric] = useState('value');
  const cppSummary = liveAnalytics?.summary || null;

  const kpis = useMemo(() => {
    const discarded = wasteLogs.filter((l) => l.outcome === 'Discarded');
    const saved = wasteLogs.filter((l) => l.outcome === 'Consumed' || l.outcome === 'Donated');
    const discardedVal = discarded.reduce((s, l) => s + l.estimatedValue, 0);
    const savedVal = saved.reduce((s, l) => s + l.estimatedValue, 0);
    const totalVal = discardedVal + savedVal;
    const avgRisk =
      activeItems.length > 0
        ? activeItems.reduce((s, i) => s + i.scoring.riskScore, 0) / activeItems.length
        : 0;
    const diversionRate = cppSummary
      ? Math.max(0, 100 - Number(cppSummary.waste_rate_pct ?? 0))
      : totalVal > 0
      ? (savedVal / totalVal) * 100
      : 100;

    return {
      savedVal,
      discardedVal,
      diversionRate,
      avgRisk,
      totalEntries: wasteLogs.length,
    };
  }, [activeItems, cppSummary, wasteLogs]);

  // 4-week stacked outcome breakdown
  const weeklyData = useMemo(() => {
    const weeks = [
      { label: 'Week -3', minDays: 21, maxDays: 28, consumed: 0, donated: 0, discarded: 0 },
      { label: 'Week -2', minDays: 14, maxDays: 20, consumed: 0, donated: 0, discarded: 0 },
      { label: 'Last Week', minDays: 7, maxDays: 13, consumed: 0, donated: 0, discarded: 0 },
      { label: 'This Week', minDays: 0, maxDays: 6, consumed: 0, donated: 0, discarded: 0 },
    ];
    const now = new Date();
    now.setHours(0, 0, 0, 0);

    for (const log of wasteLogs) {
      const logDate = new Date(log.recordedAt);
      logDate.setHours(0, 0, 0, 0);
      const diffDays = Math.floor((now.getTime() - logDate.getTime()) / (1000 * 60 * 60 * 24));
      const target = weeks.find((w) => diffDays >= w.minDays && diffDays <= w.maxDays);
      if (!target) continue;
      const amt = metric === 'value' ? log.estimatedValue : 1;
      if (log.outcome === 'Consumed') target.consumed = Number((target.consumed + amt).toFixed(2));
      else if (log.outcome === 'Donated') target.donated = Number((target.donated + amt).toFixed(2));
      else target.discarded = Number((target.discarded + amt).toFixed(2));
    }

    return weeks;
  }, [wasteLogs, metric]);

  // Category breakdown (Saved vs Wasted)
  const categoryData = useMemo(() => {
    const categories = Object.values(FoodCategory).map((cat) => ({
      category: cat.replace('Meat & Seafood', 'Meat/Fish'),
      saved: 0,
      wasted: 0,
    }));
    const map = new Map(Object.values(FoodCategory).map((cat, idx) => [cat, categories[idx]]));

    for (const log of wasteLogs) {
      const row = map.get(log.category);
      if (!row) continue;
      const amt = metric === 'value' ? log.estimatedValue : 1;
      if (log.outcome === 'Discarded') row.wasted = Number((row.wasted + amt).toFixed(2));
      else row.saved = Number((row.saved + amt).toFixed(2));
    }

    return categories;
  }, [wasteLogs, metric]);

  // Waste reasons donut (or Member 2 discarded_by_category when C++ summary is live)
  const reasonData = useMemo(() => {
    if (cppSummary && liveAnalytics?.discarded_by_category) {
      const entries = Object.entries(liveAnalytics.discarded_by_category)
        .filter(([, val]) => Number(val) > 0)
        .map(([name, val]) => ({ name, value: Number(val) }))
        .sort((a, b) => b.value - a.value);
      if (entries.length > 0) return entries;
    }
    const totals = new Map();
    for (const log of wasteLogs) {
      if (log.outcome !== 'Discarded') continue;
      const key = log.reason || WasteReason.Expired;
      const amt = metric === 'value' ? log.estimatedValue : 1;
      totals.set(key, Number(((totals.get(key) || 0) + amt).toFixed(2)));
    }
    return Array.from(totals.entries())
      .map(([name, val]) => ({ name, value: val }))
      .sort((a, b) => b.value - a.value);
  }, [cppSummary, liveAnalytics, wasteLogs, metric]);

  // Risk distribution histogram (active inventory)
  const riskBuckets = useMemo(() => {
    const buckets = [
      { range: '0–29', count: 0 },
      { range: '30–49', count: 0 },
      { range: '50–69', count: 0 },
      { range: '70–84', count: 0 },
      { range: '85–100', count: 0 },
    ];
    for (const item of activeItems) {
      const s = item.scoring.riskScore;
      if (s < 30) buckets[0].count += 1;
      else if (s < 50) buckets[1].count += 1;
      else if (s < 70) buckets[2].count += 1;
      else if (s < 85) buckets[3].count += 1;
      else buckets[4].count += 1;
    }
    return buckets;
  }, [activeItems]);

  const formatTooltip = (val) => {
    const raw = Array.isArray(val) ? val[0] : val;
    const num = Number(raw ?? 0);
    return metric === 'value' ? formatCurrency(num, currency) : `${num} entries`;
  };

  return (
    <div className="page-stack">
      <div className="page-header">
        <div>
          <h2 className="page-title">Waste &amp; Consumption Analytics</h2>
          <p className="page-subtitle">
            {cppSummary
              ? `Live Member 2 C++ results (/api/analytics/summary) · Waste rate ${cppSummary.waste_rate_pct}% · ${cppSummary.total_items} active items`
              : dataSource === 'live'
              ? 'Showing live Member 1 database records (Member 2 /api/analytics/summary offline — local calculation).'
              : 'Track food diversion performance, category hotspots, and risk distributions (demo mode).'}
          </p>
        </div>

        <div className="segmented-tabs shrink-0">
          <button
            onClick={() => setMetric('value')}
            className={`tab-btn ${metric === 'value' ? 'active' : ''}`}
          >
            By Value ({currency})
          </button>
          <button
            onClick={() => setMetric('count')}
            className={`tab-btn ${metric === 'count' ? 'active' : ''}`}
          >
            By Entry Count
          </button>
        </div>
      </div>

      {/* Summary KPI Row */}
      <div className="summary-strip-4">
        <div className="summary-cell">
          <p className="summary-cell-label">
            {cppSummary ? 'C++ diversion rate' : 'Waste diversion rate'}
          </p>
          <p className="summary-cell-value text-violet">
            {kpis.diversionRate.toFixed(1)}%
          </p>
          <p className="summary-cell-meta">
            {cppSummary
              ? `C++ waste rate: ${cppSummary.waste_rate_pct}%`
              : 'Consumed + donated share'}
          </p>
        </div>
        <div className="summary-cell">
          <p className="summary-cell-label">
            {cppSummary ? 'Consumed qty (C++)' : 'Total value saved'}
          </p>
          <p className="summary-cell-value">
            {cppSummary
              ? `${Number(cppSummary.consumed_qty).toFixed(2)} kg`
              : formatCurrency(kpis.savedVal, currency)}
          </p>
          <p className="summary-cell-meta">
            {cppSummary
              ? `Est. ${formatCurrency(kpis.savedVal, currency)} saved`
              : 'Kept out of landfill'}
          </p>
        </div>
        <div className="summary-cell">
          <p className="summary-cell-label">
            {cppSummary ? 'Discarded qty (C++)' : 'Total value wasted'}
          </p>
          <p className="summary-cell-value text-red">
            {cppSummary
              ? `${Number(cppSummary.discarded_qty).toFixed(2)} kg`
              : formatCurrency(kpis.discardedVal, currency)}
          </p>
          <p className="summary-cell-meta font-mono tabular-nums">
            {kpis.totalEntries} {dataSource === 'live' ? 'live DB' : 'logged'} events
          </p>
        </div>
        <div className="summary-cell">
          <p className="summary-cell-label">Avg. active risk score</p>
          <p className="summary-cell-value">{kpis.avgRisk.toFixed(0)}/100</p>
          <p className="summary-cell-meta font-mono tabular-nums">
            {cppSummary
              ? `${cppSummary.expired} exp · ${cppSummary.expiring_soon} soon · ${cppSummary.fresh} fresh`
              : `Across ${activeItems.length} active batches`}
          </p>
        </div>
      </div>

      {/* Charts Grid Row 1 */}
      <div className="grid-12 grid-12-xl">
        <section className="card card-padded col-span-7">
          <div className="chart-head">
            <h3 className="card-title">Weekly Food Outcomes</h3>
            <p className="card-subtitle">
              Consumed, donated, and discarded {metric === 'value' ? `value (${currency})` : 'entries'} across the past 4 weeks
            </p>
          </div>
          <ResponsiveContainer width="100%" height={270}>
            <BarChart data={weeklyData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 12, fill: '#475569' }}
                tickLine={false}
                axisLine={{ stroke: '#e2e8f0' }}
              />
              <YAxis
                tick={{ fontSize: 11, fill: '#64748b' }}
                tickLine={false}
                axisLine={false}
              />
              <Tooltip
                contentStyle={{
                  borderRadius: 8,
                  border: '1px solid #e2e8f0',
                  fontSize: 12,
                }}
                formatter={(v) => [formatTooltip(v), '']}
              />
              <Bar dataKey="consumed" name="Consumed" stackId="a" fill="#7c3aed" radius={[0, 0, 0, 0]} />
              <Bar dataKey="donated" name="Donated" stackId="a" fill="#0369a1" radius={[0, 0, 0, 0]} />
              <Bar dataKey="discarded" name="Discarded" stackId="a" fill="#dc2626" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
          <div className="chart-legend">
            <span className="legend-item">
              <span className="legend-swatch swatch-violet" aria-hidden="true" />
              Consumed
            </span>
            <span className="legend-item">
              <span className="legend-swatch swatch-sky" aria-hidden="true" />
              Donated
            </span>
            <span className="legend-item">
              <span className="legend-swatch swatch-red-dark" aria-hidden="true" />
              Discarded
            </span>
          </div>
        </section>

        <section className="card card-padded col-span-5">
          {(() => {
            const usingCppCategories = Boolean(
              cppSummary &&
                liveAnalytics?.discarded_by_category &&
                Object.values(liveAnalytics.discarded_by_category).some((val) => Number(val) > 0)
            );
            const fmtDonut = (v) => {
              const raw = Array.isArray(v) ? v[0] : v;
              const num = Number(raw ?? 0);
              return usingCppCategories ? `${num.toFixed(2)} kg` : formatTooltip(num);
            };
            return (
              <>
                <div className="chart-head">
                  <h3 className="card-title">
                    {usingCppCategories ? 'Discarded by Category (C++)' : 'Waste Reasons Breakdown'}
                  </h3>
                  <p className="card-subtitle">
                    {usingCppCategories
                      ? 'Quantities computed by Member 2 /api/analytics/summary'
                      : 'Root causes behind discarded food records'}
                  </p>
                </div>
                {reasonData.length === 0 ? (
                  <div className="chart-empty">No discarded items recorded yet.</div>
                ) : (
                  <div className="donut-wrap">
                    <ResponsiveContainer width="100%" height={220}>
                      <PieChart>
                        <Pie
                          data={reasonData}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          innerRadius={56}
                          outerRadius={86}
                          paddingAngle={2}
                        >
                          {reasonData.map((entry, idx) => (
                            <Cell
                              key={entry.name}
                              fill={
                                REASON_COLORS[entry.name] ||
                                RISK_BUCKET_COLORS[idx % RISK_BUCKET_COLORS.length]
                              }
                            />
                          ))}
                        </Pie>
                        <Tooltip
                          contentStyle={{
                            borderRadius: 8,
                            border: '1px solid #e2e8f0',
                            fontSize: 12,
                          }}
                          formatter={(v) => [fmtDonut(v), '']}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="donut-legend-grid">
                      {reasonData.map((entry, idx) => (
                        <div key={entry.name} className="donut-legend-row">
                          <span className="donut-legend-label">
                            <span
                              className="legend-swatch"
                              style={{
                                backgroundColor:
                                  REASON_COLORS[entry.name] ||
                                  RISK_BUCKET_COLORS[idx % RISK_BUCKET_COLORS.length],
                              }}
                              aria-hidden="true"
                            />
                            <span className="truncate">{entry.name}</span>
                          </span>
                          <span className="font-mono tabular-nums text-slate-500 shrink-0">
                            {usingCppCategories
                              ? `${entry.value.toFixed(2)} kg`
                              : metric === 'value'
                              ? formatCurrency(entry.value, currency)
                              : entry.value}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            );
          })()}
        </section>
      </div>

      {/* Charts Grid Row 2 */}
      <div className="grid-12 grid-12-xl">
        <section className="card card-padded col-span-7">
          <div className="chart-head">
            <h3 className="card-title">Saved vs. Wasted by Category</h3>
            <p className="card-subtitle">Identify which food groups drive the largest loss</p>
          </div>
          <ResponsiveContainer width="100%" height={260}>
            <BarChart
              data={categoryData}
              layout="vertical"
              margin={{ top: 4, right: 16, left: 12, bottom: 0 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
              <XAxis type="number" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
              <YAxis
                type="category"
                dataKey="category"
                width={80}
                tick={{ fontSize: 12, fill: '#334155' }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                contentStyle={{
                  borderRadius: 8,
                  border: '1px solid #e2e8f0',
                  fontSize: 12,
                }}
                formatter={(v) => [formatTooltip(v), '']}
              />
              <Bar dataKey="saved" name="Saved" fill="#7c3aed" radius={[0, 3, 3, 0]} />
              <Bar dataKey="wasted" name="Wasted" fill="#dc2626" radius={[0, 3, 3, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </section>

        <section className="card card-padded col-span-5">
          <div className="chart-head">
            <h3 className="card-title">Active Inventory Risk Distribution</h3>
            <p className="card-subtitle">Current batch counts grouped by expiry risk score</p>
          </div>
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={riskBuckets} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis
                dataKey="range"
                tick={{ fontSize: 12, fill: '#475569' }}
                tickLine={false}
                axisLine={{ stroke: '#e2e8f0' }}
              />
              <YAxis
                allowDecimals={false}
                tick={{ fontSize: 11, fill: '#64748b' }}
                tickLine={false}
                axisLine={false}
              />
              <Tooltip
                contentStyle={{
                  borderRadius: 8,
                  border: '1px solid #e2e8f0',
                  fontSize: 12,
                }}
                formatter={(v) => [`${v ?? 0} batches`, 'Active']}
              />
              <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                {riskBuckets.map((b, idx) => (
                  <Cell key={b.range} fill={RISK_BUCKET_COLORS[idx]} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </section>
      </div>
    </div>
  );
}