import { useMemo, useState } from 'react';
import { CheckCheck, RefreshCw } from 'lucide-react';
import '../style/Alert.css';
import { RecommendedAction } from '../types/freshtrack.js';
import { getDaysRemainingLabel } from '../services/scoringEngine.js';
import { ProductThumb } from '../components/ProductThumb.jsx';
import { formatTime, getActionTextClass, getRiskScoreClass } from '../components/semanticStyles.js';

export function AlertsView({
  alerts,
  inventory,
  lastCheckAt,
  onAcknowledge,
  onAcknowledgeAll,
  onRunExpiryCheck,
  onResolveRequest,
}) {
  const [filter, setFilter] = useState('ALL');
  const [hideAcknowledged, setHideAcknowledged] = useState(false);

  const batchMap = useMemo(() => new Map(inventory.map((i) => [i.id, i])), [inventory]);

  const counts = useMemo(() => {
    return {
      all: alerts.length,
      unread: alerts.filter((a) => !a.acknowledged).length,
      discard: alerts.filter((a) => a.action === RecommendedAction.Discard).length,
      useFirst: alerts.filter((a) => a.action === RecommendedAction.UseFirst).length,
      markdown: alerts.filter((a) => a.action === RecommendedAction.Markdown).length,
      donate: alerts.filter((a) => a.action === RecommendedAction.Donate).length,
    };
  }, [alerts]);

  const visibleAlerts = useMemo(() => {
    return alerts.filter((a) => {
      if (hideAcknowledged && a.acknowledged) return false;
      if (filter !== 'ALL' && a.action !== filter) return false;
      return true;
    });
  }, [alerts, filter, hideAcknowledged]);

  return (
    <div className="page-stack">
      <div className="page-header">
        <div>
          <h2 className="page-title">Expiry Alerts</h2>
          <p className="page-subtitle">
            {counts.unread} unread alert{counts.unread === 1 ? '' : 's'} · Scheduled check ran at{' '}
            <span className="header-meta-mono">{formatTime(lastCheckAt)}</span>
          </p>
        </div>

        <div className="page-header-actions">
          <button
            onClick={onAcknowledgeAll}
            disabled={counts.unread === 0}
            className="btn btn-secondary"
          >
            <CheckCheck className="icon-sm" />
            <span>Mark all read</span>
          </button>
          <button onClick={onRunExpiryCheck} className="btn btn-primary">
            <RefreshCw className="icon-sm" />
            <span>Run Expiry Check</span>
          </button>
        </div>
      </div>

      {/* Summary strip */}
      <div className="summary-strip-4">
        <div className="summary-cell summary-cell-compact">
          <p className="summary-cell-label">Discard</p>
          <p className="summary-cell-value summary-cell-value-tight text-red">
            {counts.discard}
          </p>
        </div>
        <div className="summary-cell summary-cell-compact">
          <p className="summary-cell-label">Use First</p>
          <p className="summary-cell-value summary-cell-value-tight text-amber">
            {counts.useFirst}
          </p>
        </div>
        <div className="summary-cell summary-cell-compact">
          <p className="summary-cell-label">Markdown</p>
          <p className="summary-cell-value summary-cell-value-tight text-orange">
            {counts.markdown}
          </p>
        </div>
        <div className="summary-cell summary-cell-compact">
          <p className="summary-cell-label">Donate</p>
          <p className="summary-cell-value summary-cell-value-tight text-sky">
            {counts.donate}
          </p>
        </div>
      </div>

      {/* Filter bar */}
      <div className="filter-row-between">
        <div className="segmented-tabs">
          {[
            { key: 'ALL', label: `All (${counts.all})` },
            { key: RecommendedAction.Discard, label: 'Discard' },
            { key: RecommendedAction.UseFirst, label: 'Use First' },
            { key: RecommendedAction.Markdown, label: 'Markdown' },
            { key: RecommendedAction.Donate, label: 'Donate' },
          ].map((tab) => (
            <button
              key={tab.key}
              onClick={() => setFilter(tab.key)}
              className={`tab-btn ${filter === tab.key ? 'active' : ''}`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <label className="checkbox-label">
          <input
            type="checkbox"
            checked={hideAcknowledged}
            onChange={(e) => setHideAcknowledged(e.target.checked)}
            className="checkbox-input"
          />
          <span>Hide acknowledged</span>
        </label>
      </div>

      {/* Alert list */}
      <div className="card">
        {visibleAlerts.length === 0 ? (
          <div className="empty-state empty-state-lg">
            <p className="empty-state-title">No active alerts match this view</p>
            <p className="empty-state-text">
              All monitored items in this filter are either resolved or within safe shelf life.
            </p>
          </div>
        ) : (
          <ul className="divider-list-slate">
            {visibleAlerts.map((alert) => {
              const batch = batchMap.get(alert.batchId);
              return (
                <li
                  key={alert.id}
                  className={`alert-row ${alert.acknowledged ? 'acknowledged' : ''}`}
                >
                  <div className="alert-main">
                    <ProductThumb name={alert.itemName} category={alert.category} />
                    <div className="min-w-0" style={{ flex: 1 }}>
                      <div className="alert-meta-row">
                        <span className={getActionTextClass(alert.action)}>
                          {alert.action === RecommendedAction.UseFirst
                            ? 'Use First'
                            : alert.action === RecommendedAction.Markdown
                            ? 'Markdown'
                            : alert.action === RecommendedAction.Donate
                            ? 'Donate'
                            : 'Discard'}
                        </span>
                        <span className="text-slate-300" aria-hidden="true">·</span>
                        <span className={`font-mono font-semibold tabular-nums ${getRiskScoreClass(alert.riskScore)}`}>
                          Risk {alert.riskScore}/100
                        </span>
                        <span className="text-slate-300" aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums text-slate-600">
                          {getDaysRemainingLabel(alert.daysRemaining)}
                        </span>
                        <span className="text-slate-300" aria-hidden="true">·</span>
                        <span className="font-mono text-slate-500">{alert.batchCode}</span>
                        {alert.acknowledged && (
                          <>
                            <span className="text-slate-300" aria-hidden="true">·</span>
                            <span className="text-slate-500">Acknowledged</span>
                          </>
                        )}
                      </div>
                      <h3 className="alert-title">{alert.itemName}</h3>
                      <p className="alert-msg">
                        {alert.category} · {alert.storageZone} — {alert.message}
                      </p>
                    </div>
                  </div>

                  <div className="alert-actions">
                    {batch && (
                      <>
                        {alert.action === RecommendedAction.Discard ? (
                          <button
                            onClick={() => onResolveRequest(batch, 'Discarded')}
                            className="btn btn-sm btn-danger"
                          >
                            Discard Batch
                          </button>
                        ) : (
                          <>
                            <button
                              onClick={() => onResolveRequest(batch, 'Consumed')}
                              className="btn btn-sm btn-primary"
                            >
                              Mark Consumed
                            </button>
                            <button
                              onClick={() => onResolveRequest(batch, 'Donated')}
                              className="btn btn-sm btn-secondary-sky"
                            >
                              Donate
                            </button>
                          </>
                        )}
                      </>
                    )}
                    {!alert.acknowledged && (
                      <button
                        onClick={() => onAcknowledge(alert.id)}
                        className="btn btn-sm btn-secondary-muted"
                      >
                        Acknowledge
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}