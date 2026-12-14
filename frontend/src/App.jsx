import React, { useCallback, useEffect, useState } from 'react';
import AuthModal from './components/AuthModal';
import CustomerPinShareView from './components/CustomerPinShareView';
import ManagerView from './components/ManagerView';
import OrgAdminView from './components/OrgAdminView';
import RiderView from './components/RiderView';
import { api, clearSession, getSavedUser, setSession } from './services/api';

export default function App() {
  const [shareToken, setShareToken] = useState(() => {
    if (typeof window !== 'undefined') {
      return new URLSearchParams(window.location.search).get('share');
    }
    return null;
  });

  const [currentUser, setCurrentUser] = useState(() => getSavedUser());
  const [dirOrgs, setDirOrgs] = useState([]);
  const [dirHubs, setDirHubs] = useState([]);

  const [hubs, setHubs] = useState([]);
  const [selectedHub, setSelectedHub] = useState(null);
  const [orders, setOrders] = useState([]);
  const [gates, setGates] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(false);

  const [toast, setToast] = useState(null);

  const notify = useCallback((message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3500);
  }, []);

  useEffect(() => {
    api
      .getOrgDirectory()
      .then((dir) => {
        setDirOrgs(dir.organizations || []);
        setDirHubs(dir.hubs || []);
      })
      .catch((err) => console.error('Directory fetch:', err));
  }, []);

  const loadWorkspaceData = async (hubOverride = null) => {
    if (!currentUser) return;
    setLoading(true);
    try {
      const orgHubs = await api.getHubs();
      setHubs(orgHubs || []);

      const activeHub =
        hubOverride ||
        orgHubs.find((h) => h.id === (selectedHub?.id || currentUser.hub_id)) ||
        orgHubs[0] ||
        null;
      setSelectedHub(activeHub);

      const hubIdFilter = currentUser.role === 'ORG_ADMIN' ? null : activeHub?.id || null;
      const [ordersData, gatesData, analyticsData] = await Promise.all([
        api.getOrders(hubIdFilter),
        api.getCadastre(hubIdFilter),
        api.getAnalytics(hubIdFilter),
      ]);

      setOrders(ordersData || []);
      setGates(gatesData || []);
      setAnalytics(analyticsData || null);
    } catch (err) {
      console.error('Sync failed:', err);
      if (String(err.message).includes('401') || String(err.message).includes('expired')) {
        handleLogout();
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (currentUser && !shareToken) {
      loadWorkspaceData();
    }
  }, [currentUser]);

  const handleLoginSuccess = (authRes) => {
    setSession(authRes.token, authRes.user);
    setSelectedHub(authRes.user?.hub || null);
    setCurrentUser(authRes.user);
  };

  const handleLogout = () => {
    clearSession();
    setCurrentUser(null);
    setOrders([]);
    setGates([]);
    setSelectedHub(null);
  };

  // Global floating notification toast
  const toastEl = toast && (
    <div className={`toast-float ${toast.type === 'error' ? 'toast-error' : 'toast-success'}`}>
      <span>{toast.type === 'error' ? '⚠️' : '✅'} {toast.message}</span>
      <button
        type="button"
        style={{ background: 'none', border: 'none', color: 'inherit', fontWeight: 800, fontSize: 15 }}
        onClick={() => setToast(null)}
      >
        ✕
      </button>
    </div>
  );

  // Public 1-Click Customer Pin Share Mode (No Login Required)
  if (shareToken) {
    return (
      <>
        {toastEl}
        <CustomerPinShareView
          shareToken={shareToken}
          onClose={currentUser ? () => setShareToken(null) : null}
          onNotify={notify}
        />
      </>
    );
  }

  // Dedicated Delivery App Landing + Sign-In Screen
  if (!currentUser) {
    return (
      <>
        {toastEl}
        <AuthModal
          orgs={dirOrgs}
          hubs={dirHubs}
          onLoginSuccess={handleLoginSuccess}
          onNotify={notify}
        />
      </>
    );
  }

  const roleBadgeText =
    currentUser.role === 'ORG_ADMIN'
      ? 'Fleet Admin'
      : currentUser.role === 'HUB_MANAGER'
      ? selectedHub?.code || 'Dispatcher'
      : 'Courier App';

  return (
    <div className="app-shell">
      {toastEl}

      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand-lockup">
            <div className="brand-icon">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12z" />
                <rect x="9.5" y="7.5" width="5" height="5" rx="1" />
              </svg>
            </div>
            <div style={{ minWidth: 0 }}>
              <div className="brand-title">
                <span>DropGrid</span>
                <span className="brand-pill">4m × 4m GeoPin</span>
              </div>
              <div className="brand-sub">
                {currentUser.organization_name} • {roleBadgeText}
              </div>
            </div>
          </div>

          <div className="topbar-actions">
            <button type="button" className="btn-ghost-dark" onClick={handleLogout}>
              <span>⇄</span>
              <span>Switch Account</span>
            </button>
          </div>
        </div>
      </header>

      <main className="main-wrap">
        {loading && orders.length === 0 && hubs.length === 0 ? (
          <div className="card" style={{ textAlign: 'center', padding: 48, color: '#64748b', marginTop: 20 }}>
            <div style={{ fontSize: 32, marginBottom: 8 }}>🚚</div>
            <div style={{ fontWeight: 700 }}>Syncing live dispatch workspace...</div>
          </div>
        ) : currentUser.role === 'ORG_ADMIN' ? (
          <OrgAdminView
            hubs={hubs}
            gates={gates}
            analytics={analytics}
            currentUser={currentUser}
            onRefresh={() => loadWorkspaceData()}
            onNotify={notify}
          />
        ) : currentUser.role === 'HUB_MANAGER' ? (
          <ManagerView
            orders={orders}
            hub={selectedHub}
            gates={gates}
            analytics={analytics}
            currentUser={currentUser}
            onRefresh={() => loadWorkspaceData(selectedHub)}
            onPreviewShareToken={(tok) => setShareToken(tok)}
            onNotify={notify}
          />
        ) : (
          <RiderView
            orders={orders}
            hub={selectedHub}
            gates={gates}
            currentUser={currentUser}
            onRefresh={() => loadWorkspaceData(selectedHub)}
            onNotify={notify}
          />
        )}
      </main>
    </div>
  );
}
