/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { useFreshTrack } from './hooks/useFreshTrack.js';
import { Sidebar } from './components/Sidebar.jsx';
import { TopBar } from './components/TopBar.jsx';
import { DashboardView } from './pages/Dashboard.jsx';
import { InventoryView } from './pages/Inventory.jsx';
import { AlertsView } from './pages/Alert.jsx';
import { WasteTrackerView } from './pages/WasteTracker.jsx';
import { AnalyticsView } from './pages/Analytics.jsx';
import { PipelineView } from './pages/Pipeline.jsx';
import { BatchFormModal } from './components/BatchFormModal.jsx';
import { ResolveBatchModal } from './components/ResolveBatchModal.jsx';

export default function App() {
  const ft = useFreshTrack();
  const [activeSection, setActiveSection] = useState('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  const [batchModalOpen, setBatchModalOpen] = useState(false);
  const [editingBatch, setEditingBatch] = useState(null);

  const [resolvingBatch, setResolvingBatch] = useState(null);
  const [resolveOutcome, setResolveOutcome] = useState('Consumed');

  const [toast, setToast] = useState(null);
  const toastTimerRef = useRef(null);

  const showToast = useCallback((message) => {
    setToast(message);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 3200);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const handleOpenAdd = () => {
    setEditingBatch(null);
    setBatchModalOpen(true);
  };

  const handleOpenEdit = (batch) => {
    setEditingBatch(batch);
    setBatchModalOpen(true);
  };

  const handleSaveBatch = (input, editingId) => {
    if (editingId) {
      const res = ft.updateBatch(editingId, input);
      if (res.ok) showToast(`Updated "${input.name}"`);
      return res;
    }
    const res = ft.addBatch(input, 'manual');
    if (res.ok && res.batch) {
      showToast(
        `Added "${res.batch.name}" · Risk ${res.batch.scoring.riskScore} (${res.batch.scoring.actionLabel})`
      );
    }
    return res;
  };

  const handleSimulateBatch = () => {
    const res = ft.simulateNodeRedBatch();
    if (res.ok && res.batch) {
      showToast(
        `Node-RED injected "${res.batch.name}" → ${res.batch.scoring.actionLabel}`
      );
    } else if (res.blocked) {
      showToast(res.message);
    }
  };

  const handleResolveRequest = (batch, outcome) => {
    setResolvingBatch(batch);
    setResolveOutcome(outcome);
  };

  const handleConfirmResolve = (batchId, outcome, reason, notes) => {
    ft.resolveBatch(batchId, outcome, reason, notes);
    showToast(`Batch recorded as ${outcome}`);
  };

  const handleRunExpiryCheck = () => {
    ft.runExpiryCheck();
    showToast('Scheduled expiry check completed');
  };

  return (
    <div className={`app-shell ${sidebarCollapsed ? 'sidebar-collapsed' : ''}`}>
      <Sidebar
        activeSection={activeSection}
        onSelect={setActiveSection}
        unreadAlerts={ft.unreadAlertCount}
        config={ft.config}
        bridgeState={ft.bridgeState}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
      />

      <div className="app-body">
        <TopBar
          activeSection={activeSection}
          onOpenMobile={() => setMobileMenuOpen(true)}
          onAddItem={handleOpenAdd}
          onSimulateBatch={handleSimulateBatch}
          isLiveSession={ft.isLiveSession}
        />

        <main className="app-main">
          {activeSection === 'dashboard' && (
            <DashboardView
              activeItems={ft.activeItems}
              wasteLogs={ft.wasteLogs}
              events={ft.events}
              config={ft.config}
              lastCheckAt={ft.lastCheckAt}
              isLiveSession={ft.isLiveSession}
              liveAnalytics={ft.liveAnalytics}
              liveRecommendations={ft.liveRecommendations}
              onNavigate={setActiveSection}
              onResolveRequest={handleResolveRequest}
              onRunExpiryCheck={handleRunExpiryCheck}
              onSimulateBatch={handleSimulateBatch}
            />
          )}

          {activeSection === 'inventory' && (
            <InventoryView
              inventory={ft.inventory}
              currency={ft.config.currency}
              onAddItem={handleOpenAdd}
              onEditItem={handleOpenEdit}
              onDeleteItem={(id) => {
                ft.deleteBatch(id);
                showToast('Batch removed from inventory');
              }}
              onResolveRequest={handleResolveRequest}
            />
          )}

          {activeSection === 'alerts' && (
            <AlertsView
              alerts={ft.alerts}
              inventory={ft.inventory}
              lastCheckAt={ft.lastCheckAt}
              onAcknowledge={ft.acknowledgeAlert}
              onAcknowledgeAll={() => {
                ft.acknowledgeAllAlerts();
                showToast('All alerts acknowledged');
              }}
              onRunExpiryCheck={handleRunExpiryCheck}
              onResolveRequest={handleResolveRequest}
            />
          )}

          {activeSection === 'waste' && (
            <WasteTrackerView
              wasteLogs={ft.wasteLogs}
              currency={ft.config.currency}
              dataSource={ft.dataSource}
              onLogManual={(entry) => {
                ft.logManualWaste(entry);
                showToast(`Logged ${entry.outcome.toLowerCase()} entry`);
              }}
              onDeleteLog={(id) => {
                ft.deleteWasteLog(id);
                showToast('Entry deleted');
              }}
            />
          )}

          {activeSection === 'analytics' && (
            <AnalyticsView
              activeItems={ft.activeItems}
              wasteLogs={ft.wasteLogs}
              currency={ft.config.currency}
              dataSource={ft.dataSource}
              liveAnalytics={ft.liveAnalytics}
            />
          )}

          {activeSection === 'pipeline' && (
            <PipelineView
              config={ft.config}
              bridgeState={ft.bridgeState}
              bridgeMessage={ft.bridgeMessage}
              events={ft.events}
              activeItems={ft.activeItems}
              alertsCount={ft.alerts.length}
              isLiveSession={ft.isLiveSession}
              onUpdateConfig={ft.updateConfig}
              onSetAmbientTemp={ft.setAmbientTemp}
              onSimulateBatch={handleSimulateBatch}
              onRunExpiryCheck={handleRunExpiryCheck}
              onSyncLiveApis={async () => {
                const res = await ft.syncWithLiveApis();
                if (res.ok) {
                  showToast(
                    res.scored
                      ? `Synced ${res.count} batches (${res.wasteCount ?? 0} resolved) from Member 1 + Member 2`
                      : `Loaded ${res.count} batches (${res.wasteCount ?? 0} resolved) from Member 1 (local scorer)`
                  );
                } else {
                  showToast(`Sync failed: ${res.message}`);
                }
              }}
              onResetDemoData={() => {
                ft.resetDemoData();
                showToast('Demo data restored');
              }}
            />
          )}
        </main>
      </div>

      {/* Add / Edit Modal */}
      <BatchFormModal
        open={batchModalOpen}
        editingBatch={editingBatch}
        ambientTempC={ft.config.ambientTempC}
        currency={ft.config.currency}
        onClose={() => setBatchModalOpen(false)}
        onSave={handleSaveBatch}
      />

      {/* Consume / Donate / Discard Modal */}
      <ResolveBatchModal
        batch={resolvingBatch}
        defaultOutcome={resolveOutcome}
        currency={ft.config.currency}
        onClose={() => setResolvingBatch(null)}
        onConfirm={handleConfirmResolve}
      />

      {/* Reactive Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="toast"
        >
          {toast}
        </div>
      )}
    </div>
  );
}