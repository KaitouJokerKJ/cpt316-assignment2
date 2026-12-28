import { Menu, Plus, Zap } from 'lucide-react';

const SECTION_TITLES = {
  dashboard: 'Dashboard',
  inventory: 'My Inventory',
  alerts: 'Expiry Alerts',
  waste: 'Waste Tracker',
  analytics: 'Analytics',
  pipeline: 'Live Pipeline',
};

export function TopBar({
  activeSection,
  onOpenMobile,
  onAddItem,
  onSimulateBatch,
  isLiveSession = false,
}) {
  return (
    <header className="topbar">
      <div className="topbar-left">
        <button
          onClick={onOpenMobile}
          className="topbar-menu-btn"
          aria-label="Open navigation menu"
        >
          <Menu className="icon-lg" />
        </button>
        <div className="topbar-breadcrumb">
          <span className="topbar-crumb-root">FreshTrack</span>
          <span className="topbar-crumb-sep" aria-hidden="true">/</span>
          <h1 className="topbar-title">{SECTION_TITLES[activeSection]}</h1>
        </div>
      </div>

      <div className="topbar-actions">
        {!isLiveSession && (
          <button
            onClick={onSimulateBatch}
            className="topbar-simulate-btn"
            title="Inject a simulated batch through Node-RED → Python → C++"
          >
            <Zap className="icon-sm text-amber-badge" />
            <span>Simulate Batch</span>
          </button>
        )}
        <button onClick={onAddItem} className="topbar-add-btn">
          <Plus className="icon-md" />
          <span>Add Item</span>
        </button>
      </div>
    </header>
  );
}