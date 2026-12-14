import React, { useEffect, useState } from 'react';
import { api, getBackendHost, setBackendHost } from '../services/api';

export default function AuthModal({ orgs = [], hubs = [], onLoginSuccess, onNotify }) {
  const [selectedRole, setSelectedRole] = useState('FIELD_AGENT');
  const [isRegister, setIsRegister] = useState(false);
  const [createNewOrg, setCreateNewOrg] = useState(false);

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [selectedOrgId, setSelectedOrgId] = useState(orgs[0]?.id || 1);
  const [selectedHubId, setSelectedHubId] = useState(hubs[0]?.id || 1);

  const [newOrgName, setNewOrgName] = useState('');
  const [newOrgIndustry, setNewOrgIndustry] = useState('E-Commerce & Last-Mile Delivery');
  const [newHubName, setNewHubName] = useState('');
  const [newHubCity, setNewHubCity] = useState('Mumbai');
  const [newHubPincode, setNewHubPincode] = useState('400001');

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const [serverUrl, setServerUrl] = useState(getBackendHost() || '');
  const [showServerConfig, setShowServerConfig] = useState(false);
  const [serverStatus, setServerStatus] = useState('');

  useEffect(() => {
    if (orgs.length > 0 && !selectedOrgId) setSelectedOrgId(orgs[0].id);
    if (hubs.length > 0 && !selectedHubId) setSelectedHubId(hubs[0].id);
  }, [orgs, hubs]);

  const filteredHubs = hubs.filter((h) => Number(h.org_id) === Number(selectedOrgId));

  const handleQuickLogin = async (user, pass) => {
    setUsername(user);
    setPassword(pass);
    setLoading(true);
    setErrorMsg('');
    try {
      const data = await api.login(user, pass);
      onNotify?.(`Welcome back, ${data.user.full_name}`, 'success');
      onLoginSuccess(data);
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    if (!username.trim() || !password) {
      setErrorMsg('Please enter username and password.');
      return;
    }

    setLoading(true);
    try {
      if (isRegister) {
        if (!fullName.trim() || !phone.trim()) {
          setErrorMsg('Full name and mobile number are required.');
          setLoading(false);
          return;
        }
        if (createNewOrg && !newOrgName.trim()) {
          setErrorMsg('Company / delivery fleet name is required.');
          setLoading(false);
          return;
        }

        const data = await api.register({
          username,
          password,
          full_name: fullName,
          phone,
          role: createNewOrg ? 'ORG_ADMIN' : selectedRole,
          org_id: createNewOrg ? null : Number(selectedOrgId),
          hub_id: createNewOrg ? null : Number(selectedHubId),
          new_org_name: createNewOrg ? newOrgName : null,
          new_org_industry: createNewOrg ? newOrgIndustry : null,
          new_hub_name: createNewOrg ? newHubName : null,
          new_hub_city: createNewOrg ? newHubCity : null,
          new_hub_pincode: createNewOrg ? newHubPincode : null,
        });
        onNotify?.(
          createNewOrg ? `Workspace "${newOrgName}" created!` : `Signed up as ${data.user.full_name}`,
          'success'
        );
        onLoginSuccess(data);
      } else {
        const data = await api.login(username, password);
        onNotify?.(`Signed in as ${data.user.full_name}`, 'success');
        onLoginSuccess(data);
      }
    } catch (err) {
      setErrorMsg(err.message || 'Authentication failed');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveAndTestServer = async () => {
    setServerStatus('testing');
    try {
      const clean = serverUrl.trim().replace(/\/+$/, '');
      setBackendHost(clean);
      const target = clean ? `${clean}/api/hubs/directory` : '/api/hubs/directory';
      const res = await fetch(target);
      setServerStatus(res.ok ? 'success' : 'failed');
    } catch {
      setServerStatus('failed');
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-grid">
        {/* Left Brand Showcase — Explains What DropGrid Does */}
        <div>
          <div className="auth-hero-badge">
            <span>🚚</span>
            <span>DOORSTEP-EXACT LAST-MILE DELIVERY</span>
          </div>
          <h1 className="auth-hero-title">
            Deliver to the exact front gate — never guess vague addresses again.
          </h1>
          <p className="auth-hero-desc">
            DropGrid anchors every building entrance to a <strong style={{ color: '#fff' }}>4m × 4m GeoPin</strong>.
            Riders tap any map pin to navigate, lock unmapped entrances once with GPS + photo proof, and reuse verified gates forever.
          </p>

          <div className="feature-list">
            <div className="feature-item">
              <div className="feature-icon">📍</div>
              <div>
                <div style={{ fontWeight: 800, fontSize: 14, color: '#fff' }}>4m × 4m Verified Gate Memory</div>
                <div style={{ fontSize: 12.5, color: '#94a3b8', marginTop: 2 }}>
                  Future parcels to the same society or shop auto-link to the exact saved entrance pin for 1-tap confirmation.
                </div>
              </div>
            </div>

            <div className="feature-item">
              <div className="feature-icon" style={{ background: 'rgba(59, 130, 246, 0.2)', color: '#60a5fa' }}>🧭</div>
              <div>
                <div style={{ fontWeight: 800, fontSize: 14, color: '#fff' }}>Tap-Any-Pin Rider Routing</div>
                <div style={{ fontSize: 12.5, color: '#94a3b8', marginTop: 2 }}>
                  Field couriers tap any parcel or green gate right on the live map to start road routing from their current GPS.
                </div>
              </div>
            </div>

            <div className="feature-item">
              <div className="feature-icon" style={{ background: 'rgba(245, 158, 11, 0.18)', color: '#fbbf24' }}>🔗</div>
              <div>
                <div style={{ fontWeight: 800, fontSize: 14, color: '#fff' }}>1-Click Customer Doorstep Link</div>
                <div style={{ fontSize: 12.5, color: '#94a3b8', marginTop: 2 }}>
                  Recipients confirm their gate location in 10 seconds with zero login required before the rider dispatches.
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right Interactive Auth Card */}
        <div className="auth-card">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
            <div className="brand-icon" style={{ width: 42, height: 42 }}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12z" />
                <rect x="9.5" y="7.5" width="5" height="5" rx="1" />
              </svg>
            </div>
            <div>
              <div style={{ fontSize: 21, fontWeight: 800, letterSpacing: '-0.02em', lineHeight: 1.1 }}>DropGrid</div>
              <div style={{ fontSize: 12, color: '#64748b', fontWeight: 600 }}>Sign in to your delivery fleet workspace</div>
            </div>
          </div>

          {!createNewOrg && (
            <>
              <div style={{ fontSize: 11, fontWeight: 800, color: '#64748b', letterSpacing: '0.05em', marginBottom: 7 }}>
                CHOOSE PORTAL
              </div>
              <div className="role-grid">
                {[
                  { id: 'FIELD_AGENT', icon: '🛵', title: 'Field Rider', sub: 'Route & Deliver' },
                  { id: 'HUB_MANAGER', icon: '🏬', title: 'Hub Dispatcher', sub: 'Orders & Proofs' },
                  { id: 'ORG_ADMIN', icon: '🏢', title: 'Fleet Admin', sub: 'Hubs & KPIs' },
                ].map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    className={`role-tile ${selectedRole === r.id ? 'active' : ''}`}
                    onClick={() => {
                      setSelectedRole(r.id);
                      setErrorMsg('');
                    }}
                  >
                    <span style={{ fontSize: 20 }}>{r.icon}</span>
                    <span style={{ fontSize: 12, fontWeight: 800 }}>{r.title}</span>
                    <span style={{ fontSize: 10, color: '#64748b', fontWeight: 600 }}>{r.sub}</span>
                  </button>
                ))}
              </div>

              {!isRegister && (
                <div className="demo-strip">
                  <div style={{ fontSize: 11, fontWeight: 800, color: '#475569' }}>⚡ ONE-TAP DEMO LOGIN:</div>
                  <div className="demo-chip-row">
                    {selectedRole === 'FIELD_AGENT' && (
                      <>
                        <button type="button" className="demo-chip" onClick={() => handleQuickLogin('rider_arjun', 'rider123')}>
                          🛵 Arjun (Gurugram)
                        </button>
                        <button type="button" className="demo-chip" onClick={() => handleQuickLogin('rider_kiran', 'rider123')}>
                          🛵 Kiran (Bengaluru)
                        </button>
                        <button type="button" className="demo-chip" onClick={() => handleQuickLogin('rider_neha', 'rider123')}>
                          🩺 Neha (PulseMed)
                        </button>
                      </>
                    )}
                    {selectedRole === 'HUB_MANAGER' && (
                      <>
                        <button type="button" className="demo-chip" onClick={() => handleQuickLogin('manager_ggn', 'hub123')}>
                          🏬 QuickBox GGN-14
                        </button>
                        <button type="button" className="demo-chip" onClick={() => handleQuickLogin('manager_blr', 'hub123')}>
                          🏬 QuickBox BLR
                        </button>
                        <button type="button" className="demo-chip" onClick={() => handleQuickLogin('manager_pulsemed', 'hub123')}>
                          🩺 PulseMed Noida
                        </button>
                      </>
                    )}
                    {selectedRole === 'ORG_ADMIN' && (
                      <button type="button" className="demo-chip" onClick={() => handleQuickLogin('admin_quickbox', 'org123')}>
                        🏢 QuickBox Express Admin
                      </button>
                    )}
                  </div>
                </div>
              )}
            </>
          )}

          {errorMsg && (
            <div style={{ background: '#fef2f2', border: '1px solid #fecaca', color: '#dc2626', padding: '10px 12px', borderRadius: 10, fontSize: 12.5, fontWeight: 700, marginBottom: 10 }}>
              ⚠️ {errorMsg}
            </div>
          )}

          <form onSubmit={handleSubmit}>
            {isRegister && (
              <>
                <button
                  type="button"
                  className="btn btn-soft"
                  style={{ width: '100%', marginBottom: 8 }}
                  onClick={() => setCreateNewOrg(!createNewOrg)}
                >
                  {createNewOrg ? '← Join an existing delivery company' : '🚀 Register a New Delivery Company'}
                </button>

                <label className="field-label">Full Name *</label>
                <input className="input" placeholder="e.g. Kabir Sharma" value={fullName} onChange={(e) => setFullName(e.target.value)} />

                <label className="field-label">Mobile Number *</label>
                <input className="input" placeholder="+91-9811223344" value={phone} onChange={(e) => setPhone(e.target.value)} />

                {createNewOrg ? (
                  <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 12, padding: 12, marginTop: 8 }}>
                    <label className="field-label" style={{ marginTop: 0 }}>Company / Fleet Name *</label>
                    <input className="input" placeholder="e.g. FreshKart Express" value={newOrgName} onChange={(e) => setNewOrgName(e.target.value)} />
                    <label className="field-label">Delivery Sector</label>
                    <input className="input" placeholder="Quick-Commerce / 3PL / Pharma" value={newOrgIndustry} onChange={(e) => setNewOrgIndustry(e.target.value)} />
                    <label className="field-label">Primary Dispatch Hub, City &amp; PIN</label>
                    <div className="form-grid-3">
                      <input className="input" placeholder="Hub Name" value={newHubName} onChange={(e) => setNewHubName(e.target.value)} />
                      <input className="input" placeholder="City" value={newHubCity} onChange={(e) => setNewHubCity(e.target.value)} />
                      <input className="input" placeholder="PIN" value={newHubPincode} onChange={(e) => setNewHubPincode(e.target.value)} />
                    </div>
                  </div>
                ) : (
                  <>
                    <label className="field-label">Delivery Organization</label>
                    <select
                      className="select"
                      value={selectedOrgId}
                      onChange={(e) => {
                        const oid = Number(e.target.value);
                        setSelectedOrgId(oid);
                        const firstHub = hubs.find((h) => Number(h.org_id) === oid);
                        if (firstHub) setSelectedHubId(firstHub.id);
                      }}
                    >
                      {orgs.map((o) => (
                        <option key={o.id} value={o.id}>{o.name} ({o.industry})</option>
                      ))}
                    </select>

                    {selectedRole !== 'ORG_ADMIN' && (
                      <>
                        <label className="field-label">Assigned Dispatch Hub</label>
                        <select className="select" value={selectedHubId} onChange={(e) => setSelectedHubId(e.target.value)}>
                          {filteredHubs.map((h) => (
                            <option key={h.id} value={h.id}>{h.name} ({h.city} - {h.pincode})</option>
                          ))}
                        </select>
                      </>
                    )}
                  </>
                )}
              </>
            )}

            <label className="field-label">Username</label>
            <input
              className="input"
              placeholder="e.g. rider_arjun or manager_ggn"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoCapitalize="none"
            />

            <label className="field-label">Password</label>
            <input
              className="input"
              type="password"
              placeholder="Enter password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />

            <button type="submit" className="btn btn-primary" style={{ width: '100%', marginTop: 14 }} disabled={loading}>
              {loading
                ? 'Connecting...'
                : isRegister
                ? createNewOrg
                  ? 'Create Workspace & Sign In'
                  : 'Register & Sign In'
                : 'Sign In to DropGrid →'}
            </button>
          </form>

          <button
            type="button"
            style={{ width: '100%', background: 'none', border: 'none', color: '#2563eb', fontWeight: 700, fontSize: 13, marginTop: 12, padding: 6 }}
            onClick={() => {
              setIsRegister(!isRegister);
              setCreateNewOrg(false);
              setErrorMsg('');
            }}
          >
            {isRegister ? 'Already have an account? Sign In' : 'New staff or delivery company? Create Account'}
          </button>

          <div style={{ marginTop: 12, borderTop: '1px solid #e2e8f0', paddingTop: 10 }}>
            <button
              type="button"
              style={{ width: '100%', background: 'none', border: 'none', color: '#64748b', fontSize: 12, fontWeight: 600 }}
              onClick={() => setShowServerConfig(!showServerConfig)}
            >
              ⚙️ {showServerConfig ? 'Hide Mobile APK Server Config' : 'Mobile APK Backend IP Settings'}
            </button>
            {showServerConfig && (
              <div style={{ background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: 10, padding: 10, marginTop: 8 }}>
                <div style={{ fontSize: 11.5, color: '#475569', marginBottom: 6 }}>
                  Leave blank on PC browser. On Android APK, set host URL (e.g. <code className="mono">http://192.168.137.1:8000</code>):
                </div>
                <input
                  className="input"
                  value={serverUrl}
                  onChange={(e) => setServerUrl(e.target.value)}
                  placeholder="http://192.168.1.x:8000"
                  autoCapitalize="none"
                />
                <button type="button" className="btn btn-dark btn-sm" style={{ width: '100%', marginTop: 8 }} onClick={handleSaveAndTestServer}>
                  {serverStatus === 'testing' ? 'Testing...' : 'Save & Test Connection'}
                </button>
                {serverStatus === 'success' && <div style={{ color: '#059669', fontSize: 12, fontWeight: 700, textAlign: 'center', marginTop: 6 }}>✅ Backend Connected</div>}
                {serverStatus === 'failed' && <div style={{ color: '#dc2626', fontSize: 12, fontWeight: 700, textAlign: 'center', marginTop: 6 }}>❌ Cannot reach backend IP</div>}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
