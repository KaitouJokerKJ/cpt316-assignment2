import { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { FoodCategory, StorageZone } from '../types/freshtrack.js';
import {
  addDaysFromToday,
  getDaysRemainingLabel,
  scoreFoodBatch,
  validateBatchInput,
} from '../services/scoringEngine.js';
import { getActionTextClass, getRiskScoreClass } from './semanticStyles.js';

const DEFAULT_FORM = {
  name: '',
  category: FoodCategory.Produce,
  storageZone: StorageZone.Chiller,
  quantity: 1,
  unit: 'pcs',
  purchaseDate: addDaysFromToday(0),
  expiryDate: addDaysFromToday(4),
  estimatedValue: 8.5,
  notes: '',
};

const UNIT_SUGGESTIONS = ['pcs', 'kg', 'g', 'L', 'mL', 'pack', 'loaf', 'btl', 'box'];

export function BatchFormModal({
  open,
  editingBatch,
  ambientTempC,
  currency,
  onClose,
  onSave,
}) {
  const [form, setForm] = useState(DEFAULT_FORM);
  const [errors, setErrors] = useState({});

  useEffect(() => {
    if (!open) return;
    if (editingBatch) {
      setForm({
        name: editingBatch.name,
        category: editingBatch.category,
        storageZone: editingBatch.storageZone,
        quantity: editingBatch.quantity,
        unit: editingBatch.unit,
        purchaseDate: editingBatch.purchaseDate,
        expiryDate: editingBatch.expiryDate,
        estimatedValue: editingBatch.estimatedValue,
        notes: editingBatch.notes || '',
      });
    } else {
      setForm({
        ...DEFAULT_FORM,
        purchaseDate: addDaysFromToday(0),
        expiryDate: addDaysFromToday(4),
      });
    }
    setErrors({});
  }, [open, editingBatch]);

  const previewScoring = useMemo(() => {
    if (!form.expiryDate) return null;
    const expiryUnchanged = editingBatch && editingBatch.expiryDate === form.expiryDate;
    return scoreFoodBatch(
      {
        name: form.name || 'Preview item',
        category: form.category,
        storageZone: form.storageZone,
        expiryDate: form.expiryDate,
        hoursToExpiry: expiryUnchanged ? editingBatch.hoursToExpiry : undefined,
        ambientTempC: expiryUnchanged ? editingBatch.ambientTempC : undefined,
      },
      ambientTempC
    );
  }, [form.name, form.category, form.storageZone, form.expiryDate, ambientTempC, editingBatch]);

  if (!open) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    const check = validateBatchInput(form);
    if (!check.valid) {
      setErrors(check.errors);
      return;
    }
    const expiryUnchanged = editingBatch && editingBatch.expiryDate === form.expiryDate;
    const result = onSave(
      {
        ...form,
        name: form.name.trim(),
        unit: form.unit.trim(),
        notes: form.notes?.trim(),
        hoursToExpiry: expiryUnchanged ? editingBatch.hoursToExpiry : undefined,
        ambientTempC: expiryUnchanged ? editingBatch.ambientTempC : undefined,
      },
      editingBatch?.id
    );
    if (!result.ok && result.errors) {
      setErrors(result.errors);
      return;
    }
    onClose();
  };

  return (
    <div className="modal-overlay">
      <div
        className="modal-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="batch-modal-title"
      >
        <div className="modal-header">
          <h2 id="batch-modal-title" className="modal-title">
            {editingBatch ? 'Edit Food Batch' : 'Add Food Batch'}
          </h2>
          <button
            onClick={onClose}
            className="modal-close-btn"
            aria-label="Close modal"
          >
            <X className="icon-lg" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="modal-body form-stack">
          <div>
            <label htmlFor="item-name" className="form-label">
              Item name
            </label>
            <input
              id="item-name"
              type="text"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="e.g., Fresh Full-Cream Milk"
              className="form-input"
            />
            {errors.name && <p className="form-error">{errors.name}</p>}
          </div>

          <div className="form-grid-2">
            <div>
              <label htmlFor="item-category" className="form-label">
                Category
              </label>
              <select
                id="item-category"
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className="form-select"
              >
                {Object.values(FoodCategory).map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="item-zone" className="form-label">
                Storage zone
              </label>
              <select
                id="item-zone"
                value={form.storageZone}
                onChange={(e) => setForm({ ...form, storageZone: e.target.value })}
                className="form-select"
              >
                {Object.values(StorageZone).map((zone) => (
                  <option key={zone} value={zone}>
                    {zone}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="form-grid-3">
            <div>
              <label htmlFor="item-qty" className="form-label">
                Quantity
              </label>
              <input
                id="item-qty"
                type="number"
                step="any"
                min="0.01"
                value={form.quantity}
                onChange={(e) => setForm({ ...form, quantity: parseFloat(e.target.value) })}
                className="form-input font-mono tabular-nums"
              />
              {errors.quantity && <p className="form-error">{errors.quantity}</p>}
            </div>

            <div>
              <label htmlFor="item-unit" className="form-label">
                Unit
              </label>
              <input
                id="item-unit"
                list="unit-suggestions"
                value={form.unit}
                onChange={(e) => setForm({ ...form, unit: e.target.value })}
                className="form-input"
              />
              <datalist id="unit-suggestions">
                {UNIT_SUGGESTIONS.map((u) => (
                  <option key={u} value={u} />
                ))}
              </datalist>
              {errors.unit && <p className="form-error">{errors.unit}</p>}
            </div>

            <div>
              <label htmlFor="item-value" className="form-label">
                Est. value ({currency})
              </label>
              <input
                id="item-value"
                type="number"
                step="0.1"
                min="0"
                value={form.estimatedValue}
                onChange={(e) => setForm({ ...form, estimatedValue: parseFloat(e.target.value) || 0 })}
                className="form-input font-mono tabular-nums"
              />
              {errors.estimatedValue && (
                <p className="form-error">{errors.estimatedValue}</p>
              )}
            </div>
          </div>

          <div className="form-grid-2">
            <div>
              <label htmlFor="purchase-date" className="form-label">
                Purchase date
              </label>
              <input
                id="purchase-date"
                type="date"
                value={form.purchaseDate}
                onChange={(e) => setForm({ ...form, purchaseDate: e.target.value })}
                className="form-input font-mono tabular-nums"
              />
              {errors.purchaseDate && (
                <p className="form-error">{errors.purchaseDate}</p>
              )}
            </div>

            <div>
              <label htmlFor="expiry-date" className="form-label">
                Expiry date
              </label>
              <input
                id="expiry-date"
                type="date"
                value={form.expiryDate}
                onChange={(e) => setForm({ ...form, expiryDate: e.target.value })}
                className="form-input font-mono tabular-nums"
              />
              {errors.expiryDate && (
                <p className="form-error">{errors.expiryDate}</p>
              )}
            </div>
          </div>

          <div>
            <label htmlFor="item-notes" className="form-label">
              Notes (optional)
            </label>
            <input
              id="item-notes"
              type="text"
              value={form.notes || ''}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder="Shelf location, packaging state, or meal plan hint"
              className="form-input"
            />
          </div>

          {/* Live C++ scoring preview */}
          {previewScoring && (
            <div className="scoring-preview-box">
              <div className="scoring-preview-row">
                <span className="text-slate-600">
                  Live risk preview · {previewScoring.engineClass} at {ambientTempC}°C
                </span>
                <span className="font-mono tabular-nums">
                  <span className={`font-semibold ${getRiskScoreClass(previewScoring.riskScore)}`}>
                    {previewScoring.riskScore}/100
                  </span>
                  <span className="dot-sep">·</span>
                  <span className={getActionTextClass(previewScoring.action)}>
                    {previewScoring.actionLabel}
                  </span>
                  <span className="dot-sep">·</span>
                  <span className="text-slate-600">
                    {getDaysRemainingLabel(previewScoring.daysRemaining)}
                  </span>
                </span>
              </div>
              <p className="scoring-preview-rationale">{previewScoring.rationale}</p>
            </div>
          )}

          <div className="form-actions">
            <button
              type="button"
              onClick={onClose}
              className="btn btn-md btn-secondary-slate"
            >
              Cancel
            </button>
            <button type="submit" className="btn btn-md btn-primary">
              {editingBatch ? 'Save Changes' : 'Save Batch'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}