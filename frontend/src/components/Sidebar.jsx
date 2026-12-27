import {
  Activity,
  BarChart3,
  Bell,
  ChevronLeft,
  ChevronRight,
  LayoutDashboard,
  Package,
  Trash2,
  X,
} from 'lucide-react';

const PRIMARY_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'inventory', label: 'My Inventory', icon: Package },
  { id: 'alerts', label: 'Expiry Alerts', icon: Bell },
  { id: 'waste', label: 'Waste Tracker', icon: Trash2 },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
];

export function Sidebar({
  activeSection,
  onSelect,
  unreadAlerts,
  config,
  bridgeState,
  mobileOpen,
  onCloseMobile,
  collapsed = false,
  onToggleCollapse,
}) {
  const handleSelect = (id) => {
    onSelect(id);
    onCloseMobile();
  };

  const modeLabel =
    config.mode === 'simulator'
      ? 'Demo pipeline'
      : bridgeState === 'connected'
      ? 'Node-RED connected'
      : bridgeState === 'connecting'
      ? 'Connecting...'
      : 'Disconnected';

  const renderContent = (isCollapsed) => (
    <div className="sidebar-inner">
      {/* Brand mark */}
      <div className="sidebar-brand-row">
        <button
          onClick={() => handleSelect('dashboard')}
          className="sidebar-brand-btn"
          title="FreshTrack"
        >
          <span className="sidebar-brand-icon">
            <svg
              viewBox="0 0 24 24"
              className="icon-brand"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z" />
              <path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12" />
            </svg>
          </span>
          {!isCollapsed && <span className="sidebar-brand-name">FreshTrack</span>}
        </button>

        {!isCollapsed && (
          <button
            onClick={onCloseMobile}
            className="sidebar-close-btn"
            aria-label="Close navigation menu"
          >
            <X className="icon-lg" />
          </button>
        )}
      </div>

      {/* Primary navigation */}
      <nav className="sidebar-nav" aria-label="Main navigation">
        {!isCollapsed && <p className="sidebar-group-label">Workspace</p>}
        {PRIMARY_ITEMS.map(({ id, label, icon: Icon }) => {
          const isActive = activeSection === id;
          return (
            <button
              key={id}
              onClick={() => handleSelect(id)}
              className={`nav-item ${isActive ? 'active' : ''}`}
              aria-current={isActive ? 'page' : undefined}
              title={isCollapsed ? label : undefined}
            >
              <span className="nav-item-label">
                <Icon className="icon-md nav-item-icon" />
                {!isCollapsed && <span>{label}</span>}
              </span>
              {id === 'alerts' && unreadAlerts > 0 && (
                isCollapsed ? (
                  <span
                    className="nav-badge-dot"
                    aria-label={`${unreadAlerts} unread alerts`}
                  />
                ) : (
                  <span className="nav-badge">{unreadAlerts}</span>
                )
              )}
            </button>
          );
        })}

        <div className="sidebar-divider-wrap">
          <div className="sidebar-divider" />
          {!isCollapsed && <p className="sidebar-group-label">System</p>}
          <button
            onClick={() => handleSelect('pipeline')}
            className={`nav-item ${activeSection === 'pipeline' ? 'active' : ''}`}
            aria-current={activeSection === 'pipeline' ? 'page' : undefined}
            title={isCollapsed ? 'Live Pipeline' : undefined}
          >
            <span className="nav-item-label">
              <Activity className="icon-md nav-item-icon" />
              {!isCollapsed && <span>Live Pipeline</span>}
            </span>
          </button>
        </div>
      </nav>

      {/* Quiet bottom environment summary */}
      <button
        onClick={() => handleSelect('pipeline')}
        className="sidebar-sensor-card"
        title={isCollapsed ? `Chiller sensor: ${config.ambientTempC.toFixed(1)}°C` : undefined}
      >
        {isCollapsed ? (
          <div
            className="sidebar-sensor-temp"
            style={{ textAlign: 'center', fontSize: '0.7rem' }}
          >
            {config.ambientTempC.toFixed(0)}°C
          </div>
        ) : (
          <>
            <div className="sidebar-sensor-top">
              <span>Chiller sensor</span>
              <span className="sidebar-sensor-temp">
                {config.ambientTempC.toFixed(1)}°C
              </span>
            </div>
            <div className="sidebar-sensor-mode">
              {modeLabel} · {config.currency}
            </div>
          </>
        )}
      </button>
    </div>
  );

  return (
    <>
      {/* Desktop sidebar with slide in/out arrow button */}
      <aside className={`sidebar-desktop ${collapsed ? 'is-collapsed' : ''}`}>
        {renderContent(collapsed)}
        {onToggleCollapse && (
          <button
            type="button"
            onClick={onToggleCollapse}
            className="sidebar-collapse-btn"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? (
              <ChevronRight className="icon-sm" />
            ) : (
              <ChevronLeft className="icon-sm" />
            )}
          </button>
        )}
      </aside>

      {/* Mobile drawer (always expanded) */}
      {mobileOpen && (
        <div className="sidebar-mobile-overlay">
          <div
            className="sidebar-backdrop"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="sidebar-mobile-drawer">{renderContent(false)}</aside>
        </div>
      )}
    </>
  );
}