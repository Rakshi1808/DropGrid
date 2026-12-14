import React, { useEffect, useState } from 'react';
import { api, getMediaUrl } from '../services/api';
import { calculateDistanceKm } from '../services/geo';
import MapView from './MapView';

const REJECT_PRESETS = ['Pin placed on wrong street', 'Entrance photo is blurred', 'Landmark notes unclear'];

export default function ManagerView({
  orders = [],
  hub,
  gates = [],
  analytics = null,
  currentUser,
  onRefresh,
  onPreviewShareToken = null,
  onNotify,
}) {
  const [activeTab, setActiveTab] = useState('dispatches'); // dispatches | intake | approvals | map (mobile only)
  const [agents, setAgents] = useState([]);
  const [pendingApprovals, setPendingApprovals] = useState([]);
  const [selectedAgentForOrder, setSelectedAgentForOrder] = useState({});

  // Order Creation State
  const [newCustomer, setNewCustomer] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newAddress, setNewAddress] = useState('');
  const [newPincode, setNewPincode] = useState(hub?.pincode || '');
  const [newLat, setNewLat] = useState(hub?.latitude || 28.4724);
  const [newLng, setNewLng] = useState(hub?.longitude || 77.0436);
  const [selectedVerifiedGate, setSelectedVerifiedGate] = useState(null);
  const [selectedDirectAgent, setSelectedDirectAgent] = useState('');
  const [submittingOrder, setSubmittingOrder] = useState(false);
  const [intakeError, setIntakeError] = useState('');

  // Reject Proof Modal State (replaces browser prompt)
  const [rejectItem, setRejectItem] = useState(null);
  const [rejectReason, setRejectReason] = useState('Pin inaccurate — please re-tag at exact gate');

  useEffect(() => {
    if (hub) {
      setNewLat(hub.latitude);
      setNewLng(hub.longitude);
      setNewPincode(hub.pincode || '');
    }
  }, [hub?.id]);

  const loadHubOperationalData = async () => {
    if (!hub?.id) return;
    try {
      const [agentList, approvalList] = await Promise.all([
        api.getHubAgents(hub.id),
        api.getPendingApprovals(hub.id),
      ]);
      setAgents(agentList || []);
      setPendingApprovals(approvalList || []);
    } catch (err) {
      console.error('Error loading hub data:', err);
    }
  };

  useEffect(() => {
    loadHubOperationalData();
  }, [hub?.id, orders.length]);

  const handleSelectVerifiedGate = (gate) => {
    setSelectedVerifiedGate(gate);
    setNewLat(gate.latitude);
    setNewLng(gate.longitude);
    setNewAddress((prev) => (prev.trim() ? prev : gate.address_text));
    onNotify?.(`Selected Saved Gate ${gate.gridpin}`, 'success');
  };

  const handleCreateOrder = async () => {
    setIntakeError('');
    if (!newCustomer.trim() || !newPhone.trim() || !newAddress.trim()) {
      setIntakeError('Customer name, phone number, and delivery address are required.');
      return;
    }

    setSubmittingOrder(true);
    try {
      const created = await api.createOrder({
        customer_name: newCustomer,
        customer_phone: newPhone,
        delivery_address: newAddress,
        pincode: newPincode || hub?.pincode,
        hub_id: hub?.id,
        gate_id: selectedVerifiedGate ? selectedVerifiedGate.id : null,
        latitude: newLat,
        longitude: newLng,
        assigned_agent_id: selectedDirectAgent ? Number(selectedDirectAgent) : null,
      });

      const reuseLabel = created.is_doorstep_verified
        ? `reusing SAVED GATE (${created.gridpin})`
        : 'queued for rider geotagging';
      onNotify?.(`Order #${created.order_ref} created (${reuseLabel})`, 'success');

      setNewCustomer('');
      setNewPhone('');
      setNewAddress('');
      setSelectedVerifiedGate(null);
      setSelectedDirectAgent('');
      setNewLat(hub?.latitude || 28.4724);
      setNewLng(hub?.longitude || 77.0436);
      setActiveTab('dispatches');
      onRefresh();
    } catch (err) {
      setIntakeError(err.message);
    } finally {
      setSubmittingOrder(false);
    }
  };

  const handleAssignOrder = async (orderId) => {
    const agentId = selectedAgentForOrder[orderId];
    if (!agentId) {
      onNotify?.('Select a Field Rider from the dropdown first.', 'error');
      return;
    }
    try {
      const res = await api.assignOrder(orderId, Number(agentId));
      onNotify?.(res.message || 'Rider assigned!', 'success');
      onRefresh();
    } catch (err) {
      onNotify?.(`Assignment failed: ${err.message}`, 'error');
    }
  };

  const handleCopyShareLink = (token) => {
    const url = `${window.location.origin}/?share=${token}`;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(url).then(
        () => onNotify?.('Customer doorstep link copied to clipboard!', 'success'),
        () => onPreviewShareToken?.(token)
      );
    } else {
      onPreviewShareToken?.(token);
    }
  };

  const handleApprove = async (item) => {
    try {
      await api.approveOrder(item.order_id);
      onNotify?.(`Order #${item.order_ref} approved & saved to Verified Gates!`, 'success');
      onRefresh();
      loadHubOperationalData();
    } catch (err) {
      onNotify?.(`Approval failed: ${err.message}`, 'error');
    }
  };

  const handleConfirmReject = async () => {
    if (!rejectItem) return;
    try {
      await api.rejectOrder(rejectItem.order_id, rejectReason);
      onNotify?.(`Proof rejected — order returned to rider beat.`, 'success');
      setRejectItem(null);
      onRefresh();
      loadHubOperationalData();
    } catch (err) {
      onNotify?.(`Rejection failed: ${err.message}`, 'error');
    }
  };

  const unassignedOrders = orders.filter((o) => o.status === 'PENDING_ASSIGNMENT' || !o.assigned_agent_id);
  const outOrders = orders.filter((o) => o.status === 'OUT_FOR_DELIVERY');
  const verifiedGates = gates.filter((g) => g.status === 'VERIFIED');

  const matchingVerifiedGates = (() => {
    const q = newAddress.trim().toLowerCase();
    if (!q) return verifiedGates.slice(0, 4);
    const cleanPin = q.replace(/-/g, '');
    const tokens = q.replace(/,/g, ' ').split(/\s+/).filter((t) => t.length >= 2);
    const ranked = verifiedGates
      .map((g) => {
        const gp = (g.gridpin || '').toLowerCase().replace(/-/g, '');
        const txt = `${g.address_text} ${g.landmark_notes || ''}`.toLowerCase();
        let score = cleanPin && gp.includes(cleanPin) ? 100 : 0;
        tokens.forEach((tok) => {
          if (txt.includes(tok)) score += 10;
        });
        return { g, score };
      })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((x) => x.g);
    return ranked.length > 0 ? ranked.slice(0, 4) : verifiedGates.slice(0, 3);
  })();

  const distFromHub = hub ? calculateDistanceKm(hub.latitude, hub.longitude, newLat, newLng) : 0;
  const outsideRadius = hub && distFromHub > (hub.service_radius_km || 8.0);

  return (
    <div>
      <div className="split-layout">
        {/* LEFT PANE: Persistent Desktop Fleet & Cadastre Map (Mobile dedicated in 'map' tab + inline picker in 'intake') */}
        <div className={`split-map-pane ${activeTab === 'map' ? '' : 'mobile-hidden'}`}>
          <MapView
            hub={hub}
            gates={gates}
            orders={orders}
            showServiceRadius
            draggablePoint={activeTab === 'intake' ? { lat: newLat, lng: newLng } : null}
            onSelectGate={handleSelectVerifiedGate}
            onDragEnd={(nLat, nLng) => {
              setSelectedVerifiedGate(null);
              setNewLat(nLat);
              setNewLng(nLng);
            }}
            mapHeight={460}
            className="split-map-frame"
          />
          <div style={{ fontSize: 12, color: '#64748b', fontWeight: 600, marginTop: 6 }}>
            {activeTab === 'intake'
              ? '📍 Click/drag map pin to place drop point, or click any green ✓ gate pin to reuse verified entrance.'
              : `📡 Live Hub Geofence: ${hub?.service_radius_km || 8} km radius • ${verifiedGates.length} Verified Gates • ${outOrders.length} Out for Delivery`}
          </div>
        </div>

        {/* RIGHT PANE: Hub Operations Console */}
        <div className={`split-panel-pane ${activeTab === 'map' ? 'mobile-hidden' : ''}`}>
          {/* Hub Header */}
          <div className="hero-banner">
            <div style={{ minWidth: 0 }}>
              <div className="hero-eyebrow">🏬 {currentUser?.organization_name || 'DROPGRID'} DISPATCH HUB</div>
              <h2 className="hero-title">
                {hub?.name} ({hub?.code})
              </h2>
              <div className="hero-sub">
                📍 {hub?.city} • PIN {hub?.pincode} • Service Radius {hub?.service_radius_km || 8} km
              </div>
            </div>
            <button type="button" className="btn btn-soft btn-sm" onClick={onRefresh} style={{ flexShrink: 0 }}>
              🔄 Refresh
            </button>
          </div>

          {/* 4 Live Analytics KPIs */}
          <div className="kpi-grid">
            <div className="kpi-tile">
              <span className="kpi-val" style={{ color: '#0f172a' }}>{unassignedOrders.length}</span>
              <span className="kpi-lbl">Unassigned</span>
            </div>
            <div className="kpi-tile">
              <span className="kpi-val" style={{ color: '#2563eb' }}>{outOrders.length}</span>
              <span className="kpi-lbl">Out Now</span>
            </div>
            <div className="kpi-tile">
              <span className="kpi-val" style={{ color: '#d97706' }}>{pendingApprovals.length}</span>
              <span className="kpi-lbl">Proof Queue</span>
            </div>
            <div className="kpi-tile">
              <span className="kpi-val" style={{ color: '#10b981' }}>{analytics?.orders?.verified_rate_percent ?? 0}%</span>
              <span className="kpi-lbl">Verified</span>
            </div>
          </div>

          {/* Desktop 3-Tab Strip */}
          <div className="desktop-only">
            <div className="tab-strip">
              {[
                { key: 'dispatches', label: `📦 Dispatch Queue (${unassignedOrders.length})` },
                { key: 'intake', label: '➕ New Order' },
                { key: 'approvals', label: `🛡️ Proof Review (${pendingApprovals.length})` },
              ].map((t) => (
                <button
                  key={t.key}
                  type="button"
                  className={`tab-btn ${activeTab === t.key || (activeTab === 'map' && t.key === 'dispatches') ? 'active' : ''}`}
                  onClick={() => setActiveTab(t.key)}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {/* TAB 1: DISPATCH QUEUE */}
          {(activeTab === 'dispatches' || activeTab === 'map') && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h3 style={{ margin: 0, fontSize: 15, fontWeight: 800 }}>Awaiting Rider Assignment</h3>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => setActiveTab('intake')}>
                  + New Order
                </button>
              </div>

              {unassignedOrders.length === 0 ? (
                <div className="card" style={{ textAlign: 'center', padding: 26, color: '#64748b' }}>
                  All orders in queue are dispatched! Click <strong>+ New Order</strong> to schedule another drop.
                </div>
              ) : (
                unassignedOrders.map((o) => (
                  <div key={o.id} className={`delivery-card ${o.is_doorstep_verified ? 'verified' : 'unmapped'}`}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                        <span className="mono" style={{ fontSize: 12, fontWeight: 800, color: '#64748b' }}>#{o.order_ref}</span>
                        {o.customer_pinned && <span className="status-badge badge-route">📌 Customer Pinned</span>}
                      </div>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button type="button" className="btn btn-outline btn-sm" onClick={() => handleCopyShareLink(o.share_token)}>
                          📋 Copy Gate Link
                        </button>
                        <button
                          type="button"
                          className="btn btn-soft btn-sm"
                          onClick={() => onPreviewShareToken && onPreviewShareToken(o.share_token)}
                        >
                          🔗 Preview
                        </button>
                      </div>
                    </div>

                    <div>
                      <div style={{ fontSize: 15.5, fontWeight: 800 }}>{o.customer_name}</div>
                      <div style={{ fontSize: 13, color: '#475569', marginTop: 2 }}>{o.delivery_address}</div>
                    </div>

                    {o.is_doorstep_verified ? (
                      <div className="geopin-chip" style={{ alignSelf: 'flex-start' }}>
                        ✅ Reusing Verified Gate <span className="mono">{o.gridpin}</span> ({o.distance_km} km)
                      </div>
                    ) : (
                      <div className="status-badge badge-unmapped" style={{ alignSelf: 'flex-start' }}>
                        📍 Approximate Area (~{o.distance_km || 1.2} km from Hub) — Rider will lock exact gate
                      </div>
                    )}

                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 2 }}>
                      <select
                        className="select"
                        style={{ flex: 1 }}
                        value={selectedAgentForOrder[o.id] || ''}
                        onChange={(e) => setSelectedAgentForOrder({ ...selectedAgentForOrder, [o.id]: e.target.value })}
                      >
                        <option value="">-- Select Field Rider --</option>
                        {agents.map((a) => (
                          <option key={a.id} value={a.id}>🛵 {a.full_name}</option>
                        ))}
                      </select>
                      <button type="button" className="btn btn-dark" onClick={() => handleAssignOrder(o.id)}>
                        Dispatch →
                      </button>
                    </div>
                  </div>
                ))
              )}

              {outOrders.length > 0 && (
                <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <h3 style={{ margin: '4px 0', fontSize: 14, fontWeight: 800, color: '#475569' }}>
                    En Route With Riders ({outOrders.length})
                  </h3>
                  {outOrders.map((o) => (
                    <div key={o.id} className="delivery-card" style={{ background: '#f8fafc', borderLeftColor: '#2563eb' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span className="mono" style={{ fontSize: 12, fontWeight: 800, color: '#64748b' }}>#{o.order_ref}</span>
                        <span className="status-badge badge-route">🛵 {o.assigned_agent_name}</span>
                      </div>
                      <div style={{ fontSize: 14.5, fontWeight: 800 }}>{o.customer_name}</div>
                      <div style={{ fontSize: 12.5, color: '#64748b' }}>{o.delivery_address}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: CREATE NEW DELIVERY ORDER + SAVED GATE REUSE */}
          {activeTab === 'intake' && (
            <div className="card">
              <h3 style={{ margin: '0 0 4px', fontSize: 17, fontWeight: 800 }}>Create New Delivery Order</h3>
              <div style={{ fontSize: 12.5, color: '#64748b', marginBottom: 8 }}>
                Type address details or pick an existing <strong>Verified Gate</strong> below to skip street searching.
              </div>

              {intakeError && (
                <div style={{ background: '#fef2f2', border: '1px solid #fecaca', color: '#dc2626', padding: 10, borderRadius: 10, fontSize: 12.5, fontWeight: 700, marginBottom: 8 }}>
                  ⚠️ {intakeError}
                </div>
              )}

              <div className="form-grid-3">
                <div>
                  <label className="field-label">Customer Name *</label>
                  <input className="input" placeholder="e.g. Rohan Sharma" value={newCustomer} onChange={(e) => setNewCustomer(e.target.value)} />
                </div>
                <div>
                  <label className="field-label">Phone Number *</label>
                  <input className="input" placeholder="+91-98..." value={newPhone} onChange={(e) => setNewPhone(e.target.value)} />
                </div>
                <div>
                  <label className="field-label">PIN Code *</label>
                  <input className="input" placeholder="122001" value={newPincode} onChange={(e) => setNewPincode(e.target.value)} />
                </div>
              </div>

              <label className="field-label">Delivery Address *</label>
              <textarea
                className="textarea"
                rows={2}
                placeholder="House / Society / Apartment, Landmark, Area"
                value={newAddress}
                onChange={(e) => {
                  setNewAddress(e.target.value);
                  if (selectedVerifiedGate && !e.target.value.trim()) setSelectedVerifiedGate(null);
                }}
              />

              {verifiedGates.length > 0 && (
                <div style={{ background: '#ecfdf5', border: '1px solid #6ee7b7', borderRadius: 12, padding: 10, marginTop: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                    <span style={{ fontSize: 12, fontWeight: 800, color: '#065f46' }}>
                      ✅ Verified Gates Ready to Reuse ({verifiedGates.length})
                    </span>
                    {selectedVerifiedGate && (
                      <button
                        type="button"
                        style={{ background: 'none', border: 'none', color: '#dc2626', fontSize: 11.5, fontWeight: 800 }}
                        onClick={() => setSelectedVerifiedGate(null)}
                      >
                        ✕ Clear Gate
                      </button>
                    )}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {matchingVerifiedGates.map((g) => {
                      const picked = selectedVerifiedGate?.id === g.id;
                      return (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => handleSelectVerifiedGate(g)}
                          style={{
                            textAlign: 'left',
                            background: picked ? '#059669' : '#fff',
                            color: picked ? '#fff' : '#0f172a',
                            border: `1px solid ${picked ? '#047857' : '#a7f3d0'}`,
                            borderRadius: 9,
                            padding: '8px 10px',
                            display: 'flex',
                            gap: 10,
                            alignItems: 'center',
                          }}
                        >
                          <span className="mono" style={{ fontSize: 12, fontWeight: 800, color: picked ? '#fff' : '#059669', flexShrink: 0 }}>
                            ✓ {g.gridpin}
                          </span>
                          <span style={{ fontSize: 12.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {g.address_text}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 12, marginBottom: 6 }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: '#334155' }}>Drop Location Pin</span>
                <span style={{ fontSize: 12, fontWeight: 800, color: outsideRadius ? '#dc2626' : '#2563eb' }}>
                  {distFromHub.toFixed(2)} km {outsideRadius ? '(⚠️ Outside Hub Radius!)' : `(Within ${hub?.service_radius_km || 8} km)`}
                </span>
              </div>

              {/* Mobile inline map picker (hidden on desktop because desktop already has sticky split map on left) */}
              <div className="mobile-only" style={{ marginBottom: 8 }}>
                <MapView
                  hub={hub}
                  gates={gates}
                  showServiceRadius
                  draggablePoint={{ lat: newLat, lng: newLng }}
                  onSelectGate={handleSelectVerifiedGate}
                  onDragEnd={(nLat, nLng) => {
                    setSelectedVerifiedGate(null);
                    setNewLat(nLat);
                    setNewLng(nLng);
                  }}
                  mapHeight={220}
                />
              </div>

              <label className="field-label">Assign Field Rider Immediately (Optional)</label>
              <select className="select" value={selectedDirectAgent} onChange={(e) => setSelectedDirectAgent(e.target.value)}>
                <option value="">-- Leave in Dispatch Queue --</option>
                {agents.map((a) => (
                  <option key={a.id} value={a.id}>🛵 {a.full_name}</option>
                ))}
              </select>

              <button type="button" className="btn btn-primary" style={{ width: '100%', marginTop: 14 }} onClick={handleCreateOrder} disabled={submittingOrder}>
                {submittingOrder ? 'Creating Order...' : '+ Create Delivery Order'}
              </button>
            </div>
          )}

          {/* TAB 3: DOORSTEP GATE PROOF APPROVALS */}
          {activeTab === 'approvals' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {pendingApprovals.length === 0 ? (
                <div className="card" style={{ textAlign: 'center', padding: 28, color: '#64748b' }}>
                  🛡️ No doorstep proofs waiting for review. New rider gate tags will appear here automatically.
                </div>
              ) : (
                pendingApprovals.map((item) => (
                  <div key={item.order_id} className="delivery-card" style={{ background: '#fffbeb', borderColor: '#fde68a', borderLeftColor: '#f59e0b' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span className="mono" style={{ fontSize: 13.5, fontWeight: 800, color: '#92400e' }}>
                        GeoPin: {item.gridpin}
                      </span>
                      <span className="status-badge badge-pending">PENDING REVIEW</span>
                    </div>
                    <div style={{ fontSize: 15, fontWeight: 800 }}>
                      #{item.order_ref} • {item.customer_name}
                    </div>
                    <div style={{ fontSize: 13, color: '#475569' }}>📍 {item.address_text}</div>
                    <div style={{ fontSize: 12, color: '#64748b', fontWeight: 600 }}>
                      Rider: {item.tagged_by_agent_name} • GPS Precision: ±{item.gps_accuracy_meters}m
                    </div>
                    {item.landmark_notes && (
                      <div style={{ fontSize: 12.5, color: '#0f172a', background: 'rgba(255,255,255,0.6)', padding: 8, borderRadius: 8 }}>
                        💡 {item.landmark_notes}
                      </div>
                    )}
                    {item.gate_photo_url && (
                      <img src={getMediaUrl(item.gate_photo_url)} alt="Gate proof" style={{ width: '100%', height: 150, objectFit: 'cover', borderRadius: 10 }} />
                    )}
                    <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
                      <button
                        type="button"
                        className="btn btn-danger-soft"
                        style={{ flex: 1 }}
                        onClick={() => {
                          setRejectItem(item);
                          setRejectReason('Pin inaccurate — please re-tag at exact gate');
                        }}
                      >
                        ✕ Reject
                      </button>
                      <button type="button" className="btn btn-emerald" style={{ flex: 1.5 }} onClick={() => handleApprove(item)}>
                        ✓ Verify &amp; Save Gate
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>

      {/* Mobile Bottom Nav */}
      <div className="mobile-bottom-nav">
        <button type="button" className={`mobile-nav-item ${activeTab === 'dispatches' ? 'active' : ''}`} onClick={() => setActiveTab('dispatches')}>
          <span style={{ fontSize: 18 }}>📦</span>
          <span>Queue</span>
          {unassignedOrders.length > 0 && <span className="mobile-nav-badge">{unassignedOrders.length}</span>}
        </button>
        <button type="button" className={`mobile-nav-item ${activeTab === 'intake' ? 'active' : ''}`} onClick={() => setActiveTab('intake')}>
          <span style={{ fontSize: 18 }}>➕</span>
          <span>New Order</span>
        </button>
        <button type="button" className={`mobile-nav-item ${activeTab === 'approvals' ? 'active' : ''}`} onClick={() => setActiveTab('approvals')}>
          <span style={{ fontSize: 18 }}>🛡️</span>
          <span>Proofs</span>
          {pendingApprovals.length > 0 && <span className="mobile-nav-badge">{pendingApprovals.length}</span>}
        </button>
        <button type="button" className={`mobile-nav-item ${activeTab === 'map' ? 'active' : ''}`} onClick={() => setActiveTab('map')}>
          <span style={{ fontSize: 18 }}>🗺️</span>
          <span>Live Map</span>
        </button>
      </div>

      {/* In-App Reject Reason Modal */}
      {rejectItem && (
        <div className="modal-backdrop">
          <div className="modal-sheet">
            <h3 style={{ margin: '0 0 6px', fontSize: 17, fontWeight: 800 }}>Reject Gate Proof (#{rejectItem.order_ref})</h3>
            <div style={{ fontSize: 13, color: '#64748b', marginBottom: 10 }}>
              Tell rider <strong>{rejectItem.tagged_by_agent_name}</strong> what needs fixing:
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
              {REJECT_PRESETS.map((preset) => (
                <button key={preset} type="button" className="demo-chip" onClick={() => setRejectReason(preset)}>
                  {preset}
                </button>
              ))}
            </div>
            <textarea className="textarea" rows={2} value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} />
            <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
              <button type="button" className="btn btn-outline" style={{ flex: 1 }} onClick={() => setRejectItem(null)}>
                Cancel
              </button>
              <button type="button" className="btn btn-rose" style={{ flex: 1.5 }} onClick={handleConfirmReject}>
                Confirm Rejection
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
