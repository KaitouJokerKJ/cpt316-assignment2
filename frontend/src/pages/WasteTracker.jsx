import { useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import '../style/WasteTracker.css';
import { FoodCategory, WasteReason } from '../types/freshtrack.js';
import { formatCurrency } from '../services/liveBridge.js';
import { formatShortDate } from '../components/semanticStyles.js';

export function WasteTrackerView({
  wasteLogs,
  currency,
  dataSource = 'demo',
  onLogManual,
  onDeleteLog,
}) {
  const [filter, setFilter] = useState('ALL');
  const [showForm, setShowForm] = useState(false);

  const [itemName, setItemName] = useState('');
  const [category, setCategory] = useState(FoodCategory.Produce);
  const [outcome, setOutcome] = useState('Discarded');
  const [quantity, setQuantity] = useState('1');
  const [unit, setUnit] = useState('pcs');
  const [value, setValue] = useState('5.00');
  const [reason, setReason] = useState(WasteReason.Expired);
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState('');

  const summary = useMemo(() => {
    const consumedVal = wasteLogs
      .filter((l) => l.outcome === 'Consumed')
      .reduce((s, l) => s + l.estimatedValue, 0);
    const donatedVal = wasteLogs
      .filter((l) => l.outcome === 'Donated')
      .reduce((s, l) => s + l.estimatedValue, 0);
    const discardedVal = wasteLogs
      .filter((l) => l.outcome === 'Discarded')
      .reduce((s, l) => s + l.estimatedValue, 0);

    const consumedCount = wasteLogs.filter((l) => l.outcome === 'Consumed').length;
    const donatedCount = wasteLogs.filter((l) => l.outcome === 'Donated').length;
    const discardedCount = wasteLogs.filter((l) => l.outcome === 'Discarded').length;

    return { consumedVal, donatedVal, discardedVal, consumedCount, donatedCount, discardedCount };
  }, [wasteLogs]);

  const visibleLogs = useMemo(() => {
    return wasteLogs
      .filter((l) => filter === 'ALL' || l.outcome === filter)
      .sort((a, b) => new Date(b.recordedAt).getTime() - new Date(a.recordedAt).getTime());
  }, [wasteLogs, filter]);

  const handleSubmit = (e) => {
    e.preventDefault();
    const parsedQty = parseFloat(quantity);
    const parsedVal = parseFloat(value);
    if (itemName.trim().length < 2) {
      setFormError('Enter an item name (at least 2 characters).');
      return;
    }
    if (Number.isNaN(parsedQty) || parsedQty <= 0) {
      setFormError('Quantity must be greater than zero.');
      return;
    }
    if (Number.isNaN(parsedVal) || parsedVal < 0) {
      setFormError('Value cannot be negative.');
      return;
    }

    onLogManual({
      itemName: itemName.trim(),
      category,
      outcome,
      quantity: parsedQty,
      unit: unit.trim() || 'pcs',
      estimatedValue: parsedVal,
      reason: outcome === 'Discarded' ? reason : undefined,
      notes: notes.trim() || undefined,
    });

    setItemName('');
    setQuantity('1');
    setValue('5.00');
    setNotes('');
    setFormError('');
    setShowForm(false);
  };

  return (
    <div className="page-stack">
      <div className="page-header">
        <div>
          <h2 className="page-title">Waste Tracker</h2>
          <p className="page-subtitle">
            {dataSource === 'live'
              ? 'Showing live consumed and discarded records synced from Member 1 database.'
              : 'Historical ledger of consumed, donated, and discarded food batches (demo mode).'}
          </p>
        </div>

        <button
          onClick={() => setShowForm(!showForm)}
          className="btn btn-primary btn-self-start"
        >
          <Plus className="icon-md" />
          <span>{showForm ? 'Hide Entry Form' : 'Log Entry'}</span>
        </button>
      </div>

      {/* Totals strip */}
      <div className="summary-strip-3">
        <div className="summary-cell">
          <p className="summary-cell-label">Consumed value</p>
          <p className="summary-cell-value text-violet">
            {formatCurrency(summary.consumedVal, currency)}
          </p>
          <p className="summary-cell-meta font-mono tabular-nums">
            {summary.consumedCount} recorded entries
          </p>
        </div>
        <div className="summary-cell">
          <p className="summary-cell-label">Donated value</p>
          <p className="summary-cell-value text-sky">
            {formatCurrency(summary.donatedVal, currency)}
          </p>
          <p className="summary-cell-meta font-mono tabular-nums">
            {summary.donatedCount} redistributed batches
          </p>
        </div>
        <div className="summary-cell">
          <p className="summary-cell-label">Discarded value</p>
          <p className="summary-cell-value text-red">
            {formatCurrency(summary.discardedVal, currency)}
          </p>
          <p className="summary-cell-meta font-mono tabular-nums">
            {summary.discardedCount} wasted entries
          </p>
        </div>
      </div>

      {/* Inline manual log form */}
      {showForm && (
        <form onSubmit={handleSubmit} className="card card-padded form-stack form-stack-sm">
          <h3 className="card-title">Record Consumption or Waste Entry</h3>
          {formError && <p className="form-error">{formError}</p>}
          <div className="form-grid-4">
            <div className="span-2">
              <label className="form-label form-label-tight">Item name</label>
              <input
                type="text"
                value={itemName}
                onChange={(e) => setItemName(e.target.value)}
                placeholder="e.g., Half Loaf Bread"
                className="form-input"
              />
            </div>

            <div>
              <label className="form-label form-label-tight">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="form-select"
              >
                {Object.values(FoodCategory).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="form-label form-label-tight">Outcome</label>
              <select
                value={outcome}
                onChange={(e) => setOutcome(e.target.value)}
                className="form-select"
              >
                <option value="Consumed">Consumed</option>
                <option value="Donated">Donated</option>
                <option value="Discarded">Discarded</option>
              </select>
            </div>

            <div>
              <label className="form-label form-label-tight">Quantity</label>
              <input
                type="number"
                step="any"
                min="0.01"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="form-input font-mono tabular-nums"
              />
            </div>

            <div>
              <label className="form-label form-label-tight">Unit</label>
              <input
                type="text"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                className="form-input"
              />
            </div>

            <div>
              <label className="form-label form-label-tight">Value ({currency})</label>
              <input
                type="number"
                step="0.1"
                min="0"
                value={value}
                onChange={(e) => setValue(e.target.value)}
                className="form-input font-mono tabular-nums"
              />
            </div>

            {outcome === 'Discarded' ? (
              <div>
                <label className="form-label form-label-tight">Reason</label>
                <select
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="form-select"
                >
                  {Object.values(WasteReason).map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div>
                <label className="form-label form-label-tight">Notes</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional note"
                  className="form-input"
                />
              </div>
            )}
          </div>

          <div className="form-actions form-actions-compact">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="btn btn-secondary"
            >
              Cancel
            </button>
            <button type="submit" className="btn btn-primary">
              Save Record
            </button>
          </div>
        </form>
      )}

      {/* Filter Tabs */}
      <div className="segmented-tabs">
        {['ALL', 'Consumed', 'Donated', 'Discarded'].map((tab) => (
          <button
            key={tab}
            onClick={() => setFilter(tab)}
            className={`tab-btn ${filter === tab ? 'active' : ''}`}
          >
            {tab === 'ALL' ? 'All Entries' : tab}
          </button>
        ))}
      </div>

      {/* Ledger Table */}
      <div className="card">
        {visibleLogs.length === 0 ? (
          <div className="pad-empty-waste">No records in this filter yet.</div>
        ) : (
          <div className="table-scroll">
            <table className="data-table data-table-shaded">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Item</th>
                  <th>Outcome</th>
                  <th>Reason / Note</th>
                  <th className="nowrap">Quantity</th>
                  <th className="text-right nowrap">Value</th>
                  <th className="text-right">Remove</th>
                </tr>
              </thead>
              <tbody>
                {visibleLogs.map((entry) => (
                  <tr key={entry.id}>
                    <td className="nowrap font-mono tabular-nums text-slate-600" style={{ fontSize: '0.75rem' }}>
                      {formatShortDate(entry.recordedAt)}
                    </td>
                    <td>
                      <p className="item-name item-name-slate">{entry.itemName}</p>
                      <p className="item-meta">{entry.category}</p>
                    </td>
                    <td className="nowrap font-semibold" style={{ fontSize: '0.75rem' }}>
                      <span
                        className={
                          entry.outcome === 'Discarded'
                            ? 'text-red'
                            : entry.outcome === 'Donated'
                            ? 'text-sky'
                            : 'text-violet'
                        }
                      >
                        {entry.outcome}
                      </span>
                    </td>
                    <td className="text-slate-600" style={{ fontSize: '0.75rem' }}>
                      {entry.reason ? (
                        <span>
                          {entry.reason}
                          {entry.notes ? ` · ${entry.notes}` : ''}
                        </span>
                      ) : (
                        entry.notes || '—'
                      )}
                    </td>
                    <td className="nowrap font-mono tabular-nums text-slate-700" style={{ fontSize: '0.75rem' }}>
                      {entry.quantity} {entry.unit}
                    </td>
                    <td className="text-right nowrap font-mono tabular-nums text-slate-800" style={{ fontSize: '0.75rem' }}>
                      {formatCurrency(entry.estimatedValue, currency)}
                    </td>
                    <td className="text-right">
                      <button
                        onClick={() => onDeleteLog(entry.id)}
                        className="btn-icon btn-icon-danger"
                        aria-label={`Delete ${entry.itemName} record`}
                      >
                        <Trash2 className="icon-sm" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}