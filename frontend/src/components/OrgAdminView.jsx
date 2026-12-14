import React, { useState } from 'react';
import { api } from '../services/api';
import MapView from './MapView';

export default function OrgAdminView({ hubs = [], gates = [], analytics = null, currentUser, onRefresh, onNotify }) {
  const [modalVisible, setModalVisible] = useState(false);
  const [hubName, setHubName] = useState('');
  const [hubCode, setHubCode] = useState('');
  const [city, setCity] = useState('');
  const [areaName, setAreaName] = useState('');
  const [pincode, setPincode] = useState('');
  const [radiusKm, setRadiusKm] = useState('8');
  const [zoneTags, setZoneTags] = useState('');
  const [lat, setLat] = useState(28.6139);
  const [lng, setLng] = useState(77.209);
  const [submitting, setSubmitting] = useState(false);
  const [formErr, setFormErr] = useState('');

  const handleCreateHub = async () => {
    setFormErr('');
    if (!hubName.trim() || !hubCode.trim() || !city.trim() || !pincode.trim()) {
      setFormErr('Please enter Hub Name, Hub Code, City, and PIN code.');
      return;
    }
    setSubmitting(true);
    try {
      await api.createHub({
        name: hubName,
        code: hubCode,
        city,
        area_name: areaName || city,
        pincode,
        service_radius_km: parseFloat(radiusKm) || 8.0,
        zone_tags: zoneTags,
        latitude: lat,
        longitude: lng,
      });
      onNotify?.(`Hub "${hubName}" launched!`, 'success');
      setModalVisible(false);
      setHubName('');
      setHubCode('');
      setCity('');
      setAreaName('');
      setPincode('');
      setZoneTags('');
      onRefresh();
    } catch (err) {
      setFormErr(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="split-layout">
      {/* Left Interactive Network Map */}
      <div className="split-map-pane">
        <MapView
          hub={hubs[0] || null}
          extraHubs={hubs}
          gates={gates}
          showServiceRadius
          mapHeight={320}
          className="split-map-frame"
        />
        <div style={{ fontSize: 12, color: '#64748b', fontWeight: 600, marginTop: 6 }}>
          🗺️ Regional Fleet Footprint • Showing {hubs.length} Dispatch Hubs and {gates.filter((g) => g.status === 'VERIFIED').length} Verified 4m × 4m Gates
        </div>
      </div>

      {/* Right Org Metrics + Hubs Directory */}
      <div className="split-panel-pane">
        <div className="hero-banner">
          <div>
            <div className="hero-eyebrow">🏢 FLEET OPERATIONS ADMIN</div>
            <h2 className="hero-title">{currentUser?.organization_name || 'DropGrid Organization'}</h2>
            <div className="hero-sub">
              {currentUser?.full_name} • Operating {hubs.length} Regional Hubs
            </div>
          </div>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setModalVisible(true)}>
            + Add Hub
          </button>
        </div>

        {analytics && (
          <div className="kpi-grid">
            <div className="kpi-tile">
              <span className="kpi-val">{analytics.orders?.total ?? 0}</span>
              <span className="kpi-lbl">Total Orders</span>
            </div>
            <div className="kpi-tile">
              <span className="kpi-val" style={{ color: '#2563eb' }}>{analytics.orders?.delivered_verified ?? 0}</span>
              <span className="kpi-lbl">Delivered</span>
            </div>
            <div className="kpi-tile">
              <span className="kpi-val" style={{ color: '#10b981' }}>{analytics.cadastre?.verified_gates ?? 0}</span>
              <span className="kpi-lbl">Saved Gates</span>
            </div>
            <div className="kpi-tile">
              <span className="kpi-val" style={{ color: '#4f46e5' }}>{analytics.orders?.verified_rate_percent ?? 0}%</span>
              <span className="kpi-lbl">Success Rate</span>
            </div>
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3 style={{ margin: 0, fontSize: 15, fontWeight: 800 }}>Regional Hubs &amp; Delivery Geofences</h3>
          <button type="button" className="btn btn-soft btn-sm" onClick={onRefresh}>
            🔄 Refresh
          </button>
        </div>

        {hubs.map((hub) => {
          const hubGateCount = gates.filter((g) => g.hub_id === hub.id && g.status === 'VERIFIED').length;
          return (
            <div key={hub.id} className="delivery-card" style={{ borderLeftColor: '#4f46e5' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <div style={{ fontSize: 15.5, fontWeight: 800 }}>{hub.name}</div>
                <span className="status-badge badge-route">
                  {hub.code} • {hub.service_radius_km} km
                </span>
              </div>
              <div style={{ fontSize: 13, color: '#475569' }}>
                📍 {hub.city} ({hub.pincode}) — {hub.area_name}
              </div>
              {hub.zone_tags && (
                <div style={{ fontSize: 12, color: '#64748b' }}>🏷️ Zones: {hub.zone_tags}</div>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 700, color: '#059669' }}>
                <span className="mono">{hub.latitude.toFixed(4)}°N, {hub.longitude.toFixed(4)}°E</span>
                <span>✓ {hubGateCount} Verified Gates</span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Add Regional Hub Modal */}
      {modalVisible && (
        <div className="modal-backdrop">
          <div className="modal-sheet">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <h3 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>Launch Regional Dispatch Hub</h3>
              <button
                type="button"
                style={{ background: '#f1f5f9', border: 'none', borderRadius: 8, width: 32, height: 32, fontWeight: 800 }}
                onClick={() => setModalVisible(false)}
              >
                ✕
              </button>
            </div>

            {formErr && (
              <div style={{ background: '#fef2f2', border: '1px solid #fecaca', color: '#dc2626', padding: 10, borderRadius: 10, fontSize: 12.5, fontWeight: 700, marginBottom: 8 }}>
                ⚠️ {formErr}
              </div>
            )}

            <label className="field-label">Hub Name *</label>
            <input className="input" placeholder="e.g. Andheri West Dark Store" value={hubName} onChange={(e) => setHubName(e.target.value)} />

            <div className="form-grid-3">
              <div>
                <label className="field-label">Hub Code *</label>
                <input className="input" placeholder="BOM-AND" value={hubCode} onChange={(e) => setHubCode(e.target.value)} />
              </div>
              <div>
                <label className="field-label">City *</label>
                <input className="input" placeholder="Mumbai" value={city} onChange={(e) => setCity(e.target.value)} />
              </div>
              <div>
                <label className="field-label">PIN Code *</label>
                <input className="input" placeholder="400053" value={pincode} onChange={(e) => setPincode(e.target.value)} />
              </div>
            </div>

            <div className="form-grid-2">
              <div>
                <label className="field-label">Service Area</label>
                <input className="input" placeholder="Andheri West & Versova" value={areaName} onChange={(e) => setAreaName(e.target.value)} />
              </div>
              <div>
                <label className="field-label">Geofence Radius (km)</label>
                <input className="input" placeholder="8" value={radiusKm} onChange={(e) => setRadiusKm(e.target.value)} />
              </div>
            </div>

            <label className="field-label">Zone Keywords (comma-separated)</label>
            <input className="input" placeholder="andheri, lokhandwala, versova" value={zoneTags} onChange={(e) => setZoneTags(e.target.value)} />

            <label className="field-label">
              Pin Hub Coordinates (<span className="mono">{lat.toFixed(4)}, {lng.toFixed(4)}</span>)
            </label>
            <MapView
              draggablePoint={{ lat, lng }}
              onDragEnd={(nLat, nLng) => {
                setLat(nLat);
                setLng(nLng);
              }}
              mapHeight={185}
            />

            <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
              <button type="button" className="btn btn-outline" style={{ flex: 1 }} onClick={() => setModalVisible(false)}>
                Cancel
              </button>
              <button type="button" className="btn btn-primary" style={{ flex: 1.5 }} onClick={handleCreateHub} disabled={submitting}>
                {submitting ? 'Creating...' : 'Create Dispatch Hub'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
