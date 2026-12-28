import { useMemo } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  ArrowRight,
  Box,
  RefreshCw,
  Timer,
  TrendingUp,
} from 'lucide-react';
import '../style/Dashboard.css';
import { RecommendedAction } from '../types/freshtrack.js';
import { formatCurrency } from '../services/liveBridge.js';
import { getDaysRemainingLabel } from '../services/scoringEngine.js';
import { ProductThumb } from '../components/ProductThumb.jsx';
import {
  formatTime,
  getActionTextClass,
  getRiskScoreClass,
  getStageTextClass,
} from '../components/semanticStyles.js';

export function DashboardView({
  activeItems,
  wasteLogs,
  events,
  config,
  lastCheckAt,
  isLiveSession = false,
  liveAnalytics = null,
  liveRecommendations = [],
  onNavigate,
  onResolveRequest,
  onRunExpiryCheck,
  onSimulateBatch,
}) {
  const cppSummary = liveAnalytics?.summary || null;

  const stats = useMemo(() => {
    const expiringSoon = cppSummary
      ? Number(cppSummary.expiring_soon ?? 0)
      : activeItems.filter((i) => i.scoring.daysRemaining <= 3 && i.scoring.daysRemaining >= 0)
          .length;
    const overdue = cppSummary
      ? Number(cppSummary.expired ?? 0)
      : activeItems.filter((i) => i.scoring.daysRemaining < 0).length;
    const inventoryValue = activeItems.reduce((sum, i) => sum + i.estimatedValue, 0);
    const totalWasted = wasteLogs
      .filter((w) => w.outcome === 'Discarded')
      .reduce((sum, w) => sum + w.estimatedValue, 0);
    const totalSaved = wasteLogs
      .filter((w) => w.outcome === 'Consumed' || w.outcome === 'Donated')
      .reduce((sum, w) => sum + w.estimatedValue, 0);
    const totalResolved = totalWasted + totalSaved;
    const wasteRate = cppSummary
      ? Number(cppSummary.waste_rate_pct ?? 0)
      : totalResolved > 0
      ? (totalWasted / totalResolved) * 100
      : 0;

    return {
      totalActive: activeItems.length,
      expiringSoon,
      overdue,
      inventoryValue,
      totalWasted,
      totalSaved,
      wasteRate,
    };
  }, [activeItems, cppSummary, wasteLogs]);

  const usingLiveRecommendations = liveRecommendations.length > 0;

  const priorityQueue = useMemo(() => {
    if (liveRecommendations.length > 0) {
      const byBatchId = new Map(
        activeItems
          .filter((item) => item.member1BatchId != null)
          .map((item) => [Number(item.member1BatchId), item])
      );
      const ranked = liveRecommendations
        .map((rec) => byBatchId.get(Number(rec.batch_id ?? rec.id)))
        .filter(Boolean);
      if (ranked.length > 0) return ranked.slice(0, 5);
    }

    return [...activeItems]
      .sort(
        (a, b) =>
          b.scoring.riskScore - a.scoring.riskScore ||
          a.scoring.daysRemaining - b.scoring.daysRemaining
      )
      .slice(0, 6);
  }, [activeItems, liveRecommendations]);

  // 14-day consumption vs waste trend
  const trendData = useMemo(() => {
    const buckets = [];
    for (let i = 13; i >= 0; i -= 1) {
      const d = new Date();
      d.setHours(0, 0, 0, 0);
      d.setDate(d.getDate() - i);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
        d.getDate()
      ).padStart(2, '0')}`;
      const label = d.toLocaleDateString('en-MY', { day: 'numeric', month: 'short' });
      buckets.push({ key, label, saved: 0, wasted: 0 });
    }
    const map = new Map(buckets.map((b) => [b.key, b]));

    for (const log of wasteLogs) {
      const d = new Date(log.recordedAt);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
        d.getDate()
      ).padStart(2, '0')}`;
      const bucket = map.get(key);
      if (!bucket) continue;
      if (log.outcome === 'Discarded') {
        bucket.wasted = Number((bucket.wasted + log.estimatedValue).toFixed(2));
      } else {
        bucket.saved = Number((bucket.saved + log.estimatedValue).toFixed(2));
      }
    }

    return buckets;
  }, [wasteLogs]);

  return (
    <div className="page-stack">
      {/* Intro row */}
      <div className="page-header">
        <div>
          <h2 className="page-title page-title-ink">
            Inventory &amp; Expiry Overview
          </h2>
          <p className="page-subtitle">
            {isLiveSession ? 'Live session (real backend data only)' : 'Demo mode'} · Risk priorities scored at {config.ambientTempC.toFixed(1)}°C · Last check{' '}
            <span className="header-meta-mono">{formatTime(lastCheckAt)}</span>
          </p>
        </div>
        <button
          onClick={onRunExpiryCheck}
          className="btn btn-secondary-lavender btn-self-start"
        >
          <RefreshCw className="icon-sm text-violet" />
          <span>Run Expiry Check</span>
        </button>
      </div>

      {/* KPI Strip — 4 clean white cards with colored top accent rules */}
      <div className="kpi-grid">
        <div className="kpi-card kpi-card-violet">
          <div className="kpi-top">
            <p className="kpi-label">Active batches</p>
            <Box className="icon-md text-violet" aria-hidden="true" />
          </div>
          <p className="kpi-value">{stats.totalActive}</p>
          <p className="kpi-meta font-mono tabular-nums">
            {formatCurrency(stats.inventoryValue, config.currency)} in storage
          </p>
        </div>

        <div className="kpi-card kpi-card-amber">
          <div className="kpi-top">
            <p className="kpi-label">Expiring in 3 days</p>
            <Timer className="icon-md text-amber-bright" aria-hidden="true" />
          </div>
          <p className="kpi-value kpi-value-amber">{stats.expiringSoon}</p>
          <p className="kpi-meta">Prioritize consumption or donation</p>
        </div>

        <div className="kpi-card kpi-card-red">
          <div className="kpi-top">
            <p className="kpi-label">Overdue items</p>
            <AlertTriangle className="icon-md text-red-bright" aria-hidden="true" />
          </div>
          <p className="kpi-value kpi-value-red">{stats.overdue}</p>
          <p className="kpi-meta">Recommended for discard</p>
        </div>

        <div className="kpi-card kpi-card-indigo">
          <div className="kpi-top">
            <p className="kpi-label">
              {cppSummary ? 'Waste ratio (C++ kg)' : 'Waste ratio (by value)'}
            </p>
            <TrendingUp className="icon-md text-violet" aria-hidden="true" />
          </div>
          <p className="kpi-value">{stats.wasteRate.toFixed(1)}%</p>
          <p className="kpi-meta font-mono tabular-nums">
            {cppSummary
              ? `${Number(cppSummary.discarded_qty).toFixed(2)} kg wasted · ${Number(cppSummary.consumed_qty).toFixed(2)} kg consumed`
              : `${formatCurrency(stats.totalWasted, config.currency)} wasted · ${formatCurrency(stats.totalSaved, config.currency)} saved`}
          </p>
        </div>
      </div>

      {/* Main split: Priority queue + Trend chart */}
      <div className="grid-12 grid-12-xl grid-12-stretch">
        {/* Priority recommendations table */}
        <section className="card card-flex-col col-span-7">
          <div className="card-header">
            <div>
              <h3 className="card-title card-title-ink">
                Use First &amp; Risk Priority Queue
              </h3>
              <p className="card-subtitle">
                {usingLiveRecommendations
                  ? 'Top 5 ranked live by Member 2 C++ (/api/recommendations)'
                  : 'Ranked deterministically by risk score and days remaining'}
              </p>
            </div>
            <button onClick={() => onNavigate('alerts')} className="btn-link-violet">
              <span>All alerts</span>
              <ArrowRight className="icon-sm" />
            </button>
          </div>

          {priorityQueue.length === 0 ? (
            <div className="empty-state">
              <p className="empty-state-title">
                {isLiveSession ? 'No live batches loaded' : 'Your storage is empty'}
              </p>
              <p className="empty-state-text">
                {isLiveSession
                  ? 'Make sure Member 1 (:5000) is running, then click Sync Live APIs in Live Pipeline or add a new item.'
                  : 'Add a food batch or inject a simulated Node-RED event to see priority recommendations.'}
              </p>
              {isLiveSession ? (
                <button onClick={() => onNavigate('pipeline')} className="btn btn-primary mt-4">
                  Open Live Pipeline
                </button>
              ) : (
                <button onClick={onSimulateBatch} className="btn btn-primary mt-4">
                  Simulate Batch
                </button>
              )}
            </div>
          ) : (
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Item</th>
                    <th>Countdown</th>
                    <th className="text-right">Risk</th>
                    <th>Action</th>
                    <th className="text-right">Quick update</th>
                  </tr>
                </thead>
                <tbody>
                  {priorityQueue.map((item) => {
                    const countdownTone =
                      item.scoring.daysRemaining < 0
                        ? 'text-red font-semibold'
                        : item.scoring.daysRemaining <= 2
                        ? 'text-amber font-semibold'
                        : 'text-slate-700';

                    return (
                      <tr key={item.id}>
                        <td>
                          <div className="item-cell">
                            <ProductThumb name={item.name} category={item.category} />
                            <div>
                              <p className="item-name">{item.name}</p>
                              <p className="item-meta">
                                {item.category} · {item.storageZone} ·{' '}
                                <span className="font-mono tabular-nums">
                                  {item.quantity} {item.unit}
                                </span>
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className={`nowrap font-mono tabular-nums ${countdownTone}`} style={{ fontSize: '0.75rem' }}>
                          {getDaysRemainingLabel(item.scoring.daysRemaining)}
                        </td>
                        <td className="text-right nowrap font-mono font-semibold tabular-nums" style={{ fontSize: '0.75rem' }}>
                          <span className={getRiskScoreClass(item.scoring.riskScore)}>
                            {item.scoring.riskScore}
                          </span>
                        </td>
                        <td className="nowrap" style={{ fontSize: '0.75rem' }}>
                          <span className={getActionTextClass(item.scoring.action)}>
                            {item.scoring.actionLabel}
                          </span>
                        </td>
                        <td className="text-right nowrap">
                          {item.scoring.action === RecommendedAction.Discard ? (
                            <button
                              onClick={() => onResolveRequest(item, 'Discarded')}
                              className="btn-inline-action text-red"
                            >
                              Discard
                            </button>
                          ) : item.scoring.action === RecommendedAction.Donate ? (
                            <button
                              onClick={() => onResolveRequest(item, 'Donated')}
                              className="btn-inline-action text-sky"
                            >
                              Donate
                            </button>
                          ) : (
                            <button
                              onClick={() => onResolveRequest(item, 'Consumed')}
                              className="btn-inline-action text-violet"
                            >
                              Consume
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* 14-Day Value Saved vs Wasted chart */}
        <section className="card card-flex-col col-span-5">
          <div className="card-header">
            <div>
              <h3 className="card-title card-title-ink">
                14-Day Saved vs. Wasted ({config.currency})
              </h3>
              <p className="card-subtitle">
                Consumed &amp; donated value compared against discarded items
              </p>
            </div>
            <button onClick={() => onNavigate('analytics')} className="btn-link-violet">
              <span>Deep dive</span>
              <ArrowRight className="icon-sm" />
            </button>
          </div>
          <div className="chart-body">
            <ResponsiveContainer width="100%" height={250}>
              <AreaChart data={trendData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <defs>
                  <linearGradient id="dashSavedGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#7c3aed" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#7c3aed" stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="dashWasteGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#dc2626" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#dc2626" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#efeaf7" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  tickLine={false}
                  axisLine={{ stroke: '#e5dff2' }}
                  minTickGap={20}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip
                  contentStyle={{
                    borderRadius: 8,
                    border: '1px solid #e5dff2',
                    fontSize: 12,
                    boxShadow: '0 4px 12px rgba(54, 20, 104, 0.08)',
                  }}
                  formatter={(value) => [
                    formatCurrency(Number(value ?? 0), config.currency),
                    '',
                  ]}
                />
                <Area
                  type="monotone"
                  dataKey="saved"
                  name="Saved"
                  stroke="#7c3aed"
                  strokeWidth={2.2}
                  fill="url(#dashSavedGrad)"
                />
                <Area
                  type="monotone"
                  dataKey="wasted"
                  name="Wasted"
                  stroke="#dc2626"
                  strokeWidth={2.2}
                  fill="url(#dashWasteGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
            <div className="chart-legend">
              <span className="legend-item">
                <span className="legend-swatch swatch-violet" aria-hidden="true" />
                Saved (Consumed &amp; Donated)
              </span>
              <span className="legend-item">
                <span className="legend-swatch swatch-red" aria-hidden="true" />
                Wasted (Discarded)
              </span>
            </div>
          </div>
        </section>
      </div>

      {/* Reactive Event Stream */}
      <section className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title card-title-ink">Recent Pipeline Events</h3>
            <p className="card-subtitle">
              Events flowing through Node-RED, Python validation, C++ scoring, and Dashboard UI
            </p>
          </div>
          <button onClick={() => onNavigate('pipeline')} className="btn-link-violet">
            <span>Open pipeline</span>
            <ArrowRight className="icon-sm" />
          </button>
        </div>

        {events.length === 0 ? (
          <div className="pad-empty-event">
            {isLiveSession ? (
              <>
                No live events recorded yet. Click{' '}
                <button onClick={() => onNavigate('pipeline')} className="inline-link-btn">
                  Open pipeline
                </button>{' '}
                to sync live APIs or add a real item.
              </>
            ) : (
              <>
                No events recorded in this session yet. Click{' '}
                <button onClick={onSimulateBatch} className="inline-link-btn">
                  Simulate Batch
                </button>{' '}
                or add an item to watch the event-bound pipeline fire.
              </>
            )}
          </div>
        ) : (
          <ul className="divider-list">
            {events.slice(0, 6).map((evt) => (
              <li key={evt.id} className="event-row">
                <div className="event-row-inner">
                  <span className="font-mono tabular-nums text-slate-400 shrink-0">
                    {formatTime(evt.timestamp)}
                  </span>
                  <span className={`event-stage ${getStageTextClass(evt.stage)}`}>
                    {evt.stage}
                  </span>
                  <span className="text-slate-700 truncate">{evt.summary}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}