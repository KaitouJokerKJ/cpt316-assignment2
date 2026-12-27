import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { WasteReason } from '../types/freshtrack.js';
import { formatCurrency } from '../services/liveBridge.js';

export function ResolveBatchModal({
  batch,
  defaultOutcome,
  currency,
  onClose,
  onConfirm,
}) {
  const [outcome, setOutcome] = useState(defaultOutcome);
  const [reason, setReason] = useState(WasteReason.Expired);
  const [notes, setNotes] = useState('');

  useEffect(() => {
    setOutcome(defaultOutcome);
    setReason(WasteReason.Expired);
    setNotes('');
  }, [batch, defaultOutcome]);

  if (!batch) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    onConfirm(
      batch.id,
      outcome,
      outcome === 'Discarded' ? reason : undefined,
      notes.trim() || undefined
    );
    onClose();
  };

  const confirmBtnClass =
    outcome === 'Discarded'
      ? 'btn-danger'
      : outcome === 'Donated'
      ? 'btn-sky'
      : 'btn-primary';

  return (
    <div className="modal-overlay">
      <div
        className="modal-panel modal-panel-sm"
        role="dialog"
        aria-modal="true"
        aria-labelledby="resolve-modal-title"
      >
        <div className="modal-header">
          <h2 id="resolve-modal-title" className="modal-title modal-title-sm">
            Update Batch Status
          </h2>
          <button
            onClick={onClose}
            className="modal-close-btn"
            aria-label="Close modal"
          >
            <X className="icon-lg" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="modal-body form-stack form-stack-sm">
          <div className="resolve-batch-info">
            <p className="font-semibold text-slate-900">{batch.name}</p>
            <p className="resolve-batch-meta">
              {batch.batchCode} · {batch.quantity} {batch.unit} ·{' '}
              {formatCurrency(batch.estimatedValue, currency)}
            </p>
          </div>

          <div>
            <p className="form-label">Outcome</p>
            <div className="segmented-tabs-slate">
              {['Consumed', 'Donated', 'Discarded'].map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setOutcome(opt)}
                  className={`tab-btn tab-btn-block ${outcome === opt ? 'active' : ''}`}
                >
                  {opt}
                </button>
              ))}
            </div>
          </div>

          {outcome === 'Discarded' && (
            <div>
              <label htmlFor="waste-reason" className="form-label">
                Waste reason
              </label>
              <select
                id="waste-reason"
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
          )}

          <div>
            <label htmlFor="resolve-notes" className="form-label">
              Notes (optional)
            </label>
            <input
              id="resolve-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={
                outcome === 'Donated'
                  ? 'e.g., Shared with campus food bank'
                  : outcome === 'Discarded'
                  ? 'e.g., Noticeable odor upon opening'
                  : 'e.g., Used in stir-fry dinner'
              }
              className="form-input"
            />
          </div>

          <div className="form-actions">
            <button
              type="button"
              onClick={onClose}
              className="btn btn-md btn-secondary-slate"
            >
              Cancel
            </button>
            <button type="submit" className={`btn btn-md ${confirmBtnClass}`}>
              Confirm {outcome}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}