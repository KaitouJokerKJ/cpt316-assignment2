import { useMemo, useState } from 'react';
import {
  ArrowUpDown,
  Download,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import '../style/Inventory.css';
import { FoodCategory, FoodStatus, StorageZone } from '../types/freshtrack.js';
import { formatCurrency } from '../services/liveBridge.js';
import { getDaysRemainingLabel } from '../services/scoringEngine.js';
import { ProductThumb } from '../components/ProductThumb.jsx';
import {
  formatShortDate,
  getActionTextClass,
  getRiskScoreClass,
} from '../components/semanticStyles.js';

export function InventoryView({
  inventory,
  currency,
  onAddItem,
  onEditItem,
  onDeleteItem,
  onResolveRequest,
}) {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [zoneFilter, setZoneFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('Active');
  const [sortBy, setSortBy] = useState('risk');
  const [sortAsc, setSortAsc] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const rows = inventory.filter((item) => {
      if (statusFilter === 'Active' && item.status !== FoodStatus.Active) return false;
      if (statusFilter === 'Resolved' && item.status === FoodStatus.Active) return false;
      if (categoryFilter !== 'ALL' && item.category !== categoryFilter) return false;
      if (zoneFilter !== 'ALL' && item.storageZone !== zoneFilter) return false;
      if (
        q &&
        !item.name.toLowerCase().includes(q) &&
        !item.batchCode.toLowerCase().includes(q) &&
        !(item.notes || '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });

    rows.sort((a, b) => {
      let cmp = 0;
      switch (sortBy) {
        case 'expiry':
          cmp = a.scoring.daysRemaining - b.scoring.daysRemaining;
          break;
        case 'risk':
          cmp = a.scoring.riskScore - b.scoring.riskScore;
          break;
        case 'name':
          cmp = a.name.localeCompare(b.name);
          break;
        case 'value':
          cmp = a.estimatedValue - b.estimatedValue;
          break;
        default:
          cmp = 0;
      }
      return sortAsc ? cmp : -cmp;
    });

    return rows;
  }, [inventory, search, categoryFilter, zoneFilter, statusFilter, sortBy, sortAsc]);

  const toggleSort = (key) => {
    if (sortBy === key) {
      setSortAsc(!sortAsc);
    } else {
      setSortBy(key);
      setSortAsc(key === 'expiry' || key === 'name');
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'Batch Code',
      'Name',
      'Category',
      'Storage Zone',
      'Quantity',
      'Unit',
      'Purchase Date',
      'Expiry Date',
      'Days Remaining',
      'Risk Score',
      'Recommended Action',
      'Status',
      `Estimated Value (${currency})`,
      'Source',
    ];
    const escape = (v) => `"${String(v).replace(/"/g, '""')}"`;
    const lines = [
      headers.map(escape).join(','),
      ...filtered.map((item) =>
        [
          item.batchCode,
          item.name,
          item.category,
          item.storageZone,
          item.quantity,
          item.unit,
          item.purchaseDate,
          item.expiryDate,
          item.scoring.daysRemaining,
          item.scoring.riskScore,
          item.scoring.actionLabel,
          item.status,
          item.estimatedValue.toFixed(2),
          item.source,
        ]
          .map(escape)
          .join(',')
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `freshtrack-inventory-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="page-stack">
      <div className="page-header">
        <div>
          <h2 className="page-title">My Inventory</h2>
          <p className="page-subtitle">
            Manage refrigerated, frozen, and pantry batches with real-time expiry scoring.
          </p>
        </div>

        <button
          onClick={handleExportCsv}
          className="btn btn-secondary btn-self-start"
        >
          <Download className="icon-sm text-slate-500" />
          <span>Export CSV</span>
        </button>
      </div>

      {/* Filter Toolbar */}
      <div className="card card-padded-sm">
        <div className="filter-toolbar">
          <div className="search-wrap">
            <Search className="icon-md search-icon" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search item name, batch code, or notes..."
              className="form-input form-input-search"
              aria-label="Search inventory"
            />
          </div>

          <div className="filter-controls">
            <div className="segmented-tabs">
              {['Active', 'Resolved', 'All'].map((tab) => (
                <button
                  key={tab}
                  onClick={() => setStatusFilter(tab)}
                  className={`tab-btn ${statusFilter === tab ? 'active' : ''}`}
                >
                  {tab}
                </button>
              ))}
            </div>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="form-select form-select-inline"
              aria-label="Filter by category"
            >
              <option value="ALL">All categories</option>
              {Object.values(FoodCategory).map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <select
              value={zoneFilter}
              onChange={(e) => setZoneFilter(e.target.value)}
              className="form-select form-select-inline"
              aria-label="Filter by storage zone"
            >
              <option value="ALL">All zones</option>
              {Object.values(StorageZone).map((z) => (
                <option key={z} value={z}>
                  {z}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Inventory Table */}
      <div className="card">
        {filtered.length === 0 ? (
          <div className="empty-state empty-state-lg">
            <p className="empty-state-title">No matching food batches</p>
            <p className="empty-state-text">
              Try adjusting your search or filter criteria, or add a new item.
            </p>
            <button onClick={onAddItem} className="btn btn-primary mt-4">
              <Plus className="icon-md" />
              <span>Add Item</span>
            </button>
          </div>
        ) : (
          <div className="table-scroll">
            <table className="data-table data-table-shaded">
              <thead>
                <tr>
                  <th>
                    <button onClick={() => toggleSort('name')} className="sort-btn">
                      <span>Item</span>
                      <ArrowUpDown className="icon-xs" />
                    </button>
                  </th>
                  <th className="nowrap">Quantity</th>
                  <th className="nowrap">
                    <button onClick={() => toggleSort('expiry')} className="sort-btn">
                      <span>Expiry</span>
                      <ArrowUpDown className="icon-xs" />
                    </button>
                  </th>
                  <th className="text-right nowrap">
                    <button onClick={() => toggleSort('risk')} className="sort-btn">
                      <span>Risk</span>
                      <ArrowUpDown className="icon-xs" />
                    </button>
                  </th>
                  <th className="nowrap">Recommendation</th>
                  <th className="text-right nowrap">
                    <button onClick={() => toggleSort('value')} className="sort-btn">
                      <span>Value</span>
                      <ArrowUpDown className="icon-xs" />
                    </button>
                  </th>
                  <th className="text-right nowrap">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((item) => {
                  const isActive = item.status === FoodStatus.Active;
                  return (
                    <tr key={item.id}>
                      <td>
                        <div className="item-cell">
                          <ProductThumb name={item.name} category={item.category} />
                          <div>
                            <p className="item-name item-name-slate">{item.name}</p>
                            <p className="item-meta">
                              <span className="font-mono">{item.batchCode}</span> · {item.category} ·{' '}
                              {item.storageZone}
                              {item.source === 'nodered' ? ' · Node-RED' : ''}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="nowrap font-mono tabular-nums text-slate-700" style={{ fontSize: '0.75rem' }}>
                        {item.quantity} {item.unit}
                      </td>
                      <td className="nowrap">
                        <p className="font-mono tabular-nums text-slate-800" style={{ fontSize: '0.75rem' }}>
                          {formatShortDate(item.expiryDate)}
                        </p>
                        <p className="font-mono tabular-nums text-slate-500" style={{ fontSize: '0.75rem' }}>
                          {isActive ? getDaysRemainingLabel(item.scoring.daysRemaining) : item.status}
                        </p>
                      </td>
                      <td className="text-right nowrap">
                        {isActive ? (
                          <span
                            className={`font-mono font-semibold tabular-nums ${getRiskScoreClass(
                              item.scoring.riskScore
                            )}`}
                            style={{ fontSize: '0.75rem' }}
                          >
                            {item.scoring.riskScore}/100
                          </span>
                        ) : (
                          <span className="text-slate-400" style={{ fontSize: '0.75rem' }}>—</span>
                        )}
                      </td>
                      <td className="nowrap" style={{ fontSize: '0.75rem' }}>
                        {isActive ? (
                          <span className={getActionTextClass(item.scoring.action)}>
                            {item.scoring.actionLabel}
                          </span>
                        ) : (
                          <span className="text-slate-500">{item.status}</span>
                        )}
                      </td>
                      <td className="text-right nowrap font-mono tabular-nums text-slate-700" style={{ fontSize: '0.75rem' }}>
                        {formatCurrency(item.estimatedValue, currency)}
                      </td>
                      <td className="text-right nowrap">
                        <div className="row-actions">
                          {isActive && (
                            <>
                              <button
                                onClick={() => onResolveRequest(item, 'Consumed')}
                                className="btn-inline-action text-violet"
                              >
                                Consume
                              </button>
                              <button
                                onClick={() => onResolveRequest(item, 'Discarded')}
                                className="btn-inline-action text-red"
                              >
                                Discard
                              </button>
                            </>
                          )}
                          <button
                            onClick={() => onEditItem(item)}
                            className="btn-icon"
                            aria-label={`Edit ${item.name}`}
                            title="Edit item"
                          >
                            <Pencil className="icon-sm" />
                          </button>

                          {confirmDeleteId === item.id ? (
                            <span className="confirm-delete-group">
                              <button
                                onClick={() => {
                                  onDeleteItem(item.id);
                                  setConfirmDeleteId(null);
                                }}
                                className="btn-inline-action font-semibold text-red"
                              >
                                Remove
                              </button>
                              <button
                                onClick={() => setConfirmDeleteId(null)}
                                className="btn-inline-action text-slate-500"
                              >
                                Cancel
                              </button>
                            </span>
                          ) : (
                            <button
                              onClick={() => setConfirmDeleteId(item.id)}
                              className="btn-icon btn-icon-danger"
                              aria-label={`Delete ${item.name}`}
                              title="Delete item"
                            >
                              <Trash2 className="icon-sm" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <div className="card-footer">
          <span className="font-mono tabular-nums">
            Showing {filtered.length} of {inventory.length} batches
          </span>
          <span>
            Sorted by {sortBy} ({sortAsc ? 'ascending' : 'descending'})
          </span>
        </div>
      </div>
    </div>
  );
}