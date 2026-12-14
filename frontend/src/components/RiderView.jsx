import React, { useEffect, useRef, useState } from 'react';
import { api } from '../services/api';
import { calculateDistanceKm } from '../services/geo';
import { encodeGridPin } from '../services/gridpin';
import MapView from './MapView';

const GATE_CLUE_CHIPS = ['Main Security Gate', 'Watchman Cabin', 'Service / Back Gate', 'Call on Arrival'];

export default function RiderView({ orders = [], hub, gates = [], currentUser, onRefresh, onNotify }) {
  const [mobileView, setMobileView] = useState('stops'); // stops | map
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [activeTarget, setActiveTarget] = useState(null);
  const [routeInfo, setRouteInfo] = useState(null);
  const [loadingRoute, setLoadingRoute] = useState(false);

  const [userLocation, setUserLocation] = useState(null);
  const [remainingDistKm, setRemainingDistKm] = useState(null);
  const watchIdRef = useRef(null);

  // Doorstep Save Proof Sheet State
  const [tagModalVisible, setTagModalVisible] = useState(false);
  const [tagLat, setTagLat] = useState(hub?.latitude || 28.4724);
  const [tagLng, setTagLng] = useState(hub?.longitude || 77.0436);
  const [gpsAccuracy, setGpsAccuracy] = useState(null);
  const [fetchingGps, setFetchingGps] = useState(false);
  const [tagGridpin, setTagGridpin] = useState('');
  const [landmarkNotes, setLandmarkNotes] = useState('');
  const [gatePhoto, setGatePhoto] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [modalNotice, setModalNotice] = useState('');
  const [confirmingId, setConfirmingId] = useState(null);

  const myOrders = orders.filter((o) => o.assigned_agent_id === currentUser?.id);

  useEffect(() => {
    if (typeof window !== 'undefined' && 'geolocation' in navigator) {
      watchIdRef.current = navigator.geolocation.watchPosition(
        (pos) => {
          setUserLocation({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracy: Math.round(pos.coords.accuracy),
          });
        },
        () => {},
        { enableHighAccuracy: true, maximumAge: 3000, timeout: 10000 }
      );
    }
    return () => {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (userLocation && activeTarget) {
      setRemainingDistKm(
        calculateDistanceKm(userLocation.lat, userLocation.lng, activeTarget.latitude, activeTarget.longitude)
      );
    }
  }, [userLocation, activeTarget]);

  const handleStartNavigationOrder = async (order) => {
    setSelectedOrder(order);
    setActiveTarget({
      orderId: order.id,
      latitude: order.latitude,
      longitude: order.longitude,
      title: `${order.customer_name} (#${order.order_ref})`,
      gridpin: order.gridpin,
      phone: order.customer_phone,
      address: order.delivery_address,
    });
    setLoadingRoute(true);
    try {
      const detail = await api.getOrderDetail(order.id, userLocation?.lat ?? null, userLocation?.lng ?? null);
      if (detail.route?.coordinates) {
        setRouteInfo(detail.route);
        setRemainingDistKm(detail.route.distance_km);
      }
    } catch {
      const start = userLocation ? [userLocation.lat, userLocation.lng] : [hub.latitude, hub.longitude];
      setRouteInfo({ coordinates: [start, [order.latitude, order.longitude]] });
      setRemainingDistKm(order.distance_km || 1.2);
    } finally {
      setLoadingRoute(false);
    }
  };

  // Click any order or verified gate pin directly on map to route immediately
  const handleRouteToMapPin = async ({ lat, lng, title, gridpin, order }) => {
    if (order) {
      await handleStartNavigationOrder(order);
      return;
    }
    const matchingOrder = myOrders.find(
      (o) =>
        o.status !== 'DELIVERED_VERIFIED' &&
        (o.gridpin === gridpin ||
          (Math.abs((o.latitude || 0) - lat) < 0.0001 && Math.abs((o.longitude || 0) - lng) < 0.0001))
    );
    if (matchingOrder) {
      await handleStartNavigationOrder(matchingOrder);
      return;
    }

    setSelectedOrder(null);
    setActiveTarget({ orderId: null, latitude: lat, longitude: lng, title, gridpin });
    setLoadingRoute(true);
    const startLat = userLocation?.lat ?? hub?.latitude ?? lat;
    const startLon = userLocation?.lng ?? hub?.longitude ?? lng;
    try {
      const res = await api.getStandaloneRoute(startLat, startLon, lat, lng);
      if (res.route?.coordinates) {
        setRouteInfo(res.route);
        setRemainingDistKm(res.route.distance_km);
      }
    } catch {
      setRouteInfo({ coordinates: [[startLat, startLon], [lat, lng]] });
      setRemainingDistKm(calculateDistanceKm(startLat, startLon, lat, lng));
    } finally {
      setLoadingRoute(false);
    }
  };

  const handleOpenTagModal = (order) => {
    setSelectedOrder(order);
    const iLat = userLocation?.lat || order.latitude || hub?.latitude || 28.4724;
    const iLng = userLocation?.lng || order.longitude || hub?.longitude || 77.0436;
    setTagLat(iLat);
    setTagLng(iLng);
    setGpsAccuracy(userLocation?.accuracy || 2.5);
    setTagGridpin(encodeGridPin(iLat, iLng));
    setLandmarkNotes('');
    setGatePhoto(null);
    setModalNotice('');
    setTagModalVisible(true);
  };

  const handleFetchCurrentGps = () => {
    setFetchingGps(true);
    setModalNotice('');
    const isSecure =
      typeof window !== 'undefined' &&
      (window.isSecureContext || window.location.hostname === 'localhost' || window.location.protocol === 'https:');

    if (!isSecure || !navigator.geolocation) {
      setFetchingGps(false);
      setModalNotice('GPS requires HTTPS/APK permission — drag the blue pin directly onto the gate in Satellite view.');
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        setTagLat(lat);
        setTagLng(lng);
        setGpsAccuracy(Math.round(pos.coords.accuracy));
        setTagGridpin(encodeGridPin(lat, lng));
        setFetchingGps(false);
      },
      (err) => {
        setFetchingGps(false);
        setModalNotice(`GPS unavailable (${err.message}). Drag the pin manually onto the entrance.`);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  };

  const handleConfirmDelivery = async () => {
    if (!selectedOrder) return;
    setSubmitting(true);
    setModalNotice('');
    try {
      const res = await api.deliverOrder(selectedOrder.id, {
        latitude: tagLat,
        longitude: tagLng,
        gps_accuracy_meters: gpsAccuracy || 2.5,
        landmark_notes: landmarkNotes,
        gate_photo_base64: gatePhoto,
      });
      onNotify?.(res.message, 'success');
      setTagModalVisible(false);
      onRefresh();
    } catch (err) {
      setModalNotice('Submission failed: ' + err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickConfirmVerified = async (order) => {
    setConfirmingId(order.id);
    try {
      const res = await api.deliverOrder(order.id, {
        latitude: order.latitude,
        longitude: order.longitude,
        gps_accuracy_meters: order.gate?.gps_accuracy_meters || 2.5,
        landmark_notes: order.gate?.landmark_notes || 'Delivered at verified gate',
        confirm_existing_verified: true,
      });
      onNotify?.(res.message, 'success');
      onRefresh();
    } catch (err) {
      onNotify?.('Failed to confirm: ' + err.message, 'error');
    } finally {
      setConfirmingId(null);
    }
  };

  const activeCount = myOrders.filter((o) => o.status !== 'DELIVERED_VERIFIED').length;
  const completedCount = myOrders.filter((o) => o.status === 'DELIVERED_VERIFIED').length;

  return (
    <div style={{ paddingBottom: 12 }}>
      <div className="split-layout">
        {/* LEFT PANE (Desktop Sticky Full-Height Map; Mobile visible always at top of Stops or Fullscreen in Map Tab) */}
        <div className="split-map-pane">
          {activeTarget && (
            <div className="nav-hud-card" style={{ marginBottom: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 10, fontWeight: 800, color: '#60a5fa', letterSpacing: '0.06em' }}>
                    ACTIVE NAVIGATION ROUTE {loadingRoute ? '• COMPUTING...' : ''}
                  </div>
                  <div style={{ fontSize: 15, fontWeight: 800, marginTop: 2 }}>{activeTarget.title}</div>
                  {activeTarget.gridpin && (
                    <span className="mono" style={{ fontSize: 11.5, color: '#6ee7b7', fontWeight: 700 }}>
                      ✓ Saved Gate GeoPin: {activeTarget.gridpin}
                    </span>
                  )}
                </div>
                {remainingDistKm !== null && (
                  <div style={{ textAlign: 'right', flexShrink: 0 }}>
                    <div className="mono" style={{ fontSize: 19, fontWeight: 800, color: '#34d399' }}>
                      {remainingDistKm < 1 ? `${Math.round(remainingDistKm * 1000)}m` : `${remainingDistKm.toFixed(1)}km`}
                    </div>
                    <div style={{ fontSize: 10, color: '#94a3b8' }}>to gate</div>
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {activeTarget.phone && (
                  <a href={`tel:${activeTarget.phone}`} className="btn btn-sm" style={{ background: 'rgba(255,255,255,0.12)', color: '#fff' }}>
                    📞 Call Customer
                  </a>
                )}
                <a
                  href={`https://www.google.com/maps/dir/?api=1&destination=${activeTarget.latitude},${activeTarget.longitude}`}
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn-sm"
                  style={{ background: '#2563eb', color: '#fff' }}
                >
                  🗺️ Open Google Maps ↗
                </a>
                {selectedOrder && selectedOrder.status !== 'DELIVERED_VERIFIED' && selectedOrder.status !== 'PROOF_SUBMITTED' && (
                  <button
                    type="button"
                    className="btn btn-emerald btn-sm"
                    onClick={() =>
                      selectedOrder.is_doorstep_verified
                        ? handleQuickConfirmVerified(selectedOrder)
                        : handleOpenTagModal(selectedOrder)
                    }
                  >
                    {selectedOrder.is_doorstep_verified ? '⚡ 1-Tap Deliver' : '📍 Tag & Deliver'}
                  </button>
                )}
              </div>
            </div>
          )}

          <div style={{ position: 'relative' }}>
            <MapView
              hub={hub}
              gates={gates}
              orders={myOrders}
              activeTarget={activeTarget}
              routeCoordinates={routeInfo?.coordinates}
              userLocation={userLocation}
              onRouteToPoint={handleRouteToMapPin}
              mapHeight={mobileView === 'map' ? 480 : 265}
              className="split-map-frame"
              showNavigationHUD={Boolean(activeTarget)}
              remainingDistanceKm={remainingDistKm}
            />
          </div>
          <div style={{ fontSize: 11.5, color: '#475569', fontWeight: 600, marginTop: 6, paddingLeft: 2 }}>
            💡 Tap any red <strong style={{ color: '#e11d48' }}>📦 Order</strong> or green <strong style={{ color: '#059669' }}>✓ Gate</strong> marker on the map to route immediately.
          </div>
        </div>

        {/* RIGHT PANE: Rider Header + Assigned Delivery Stops */}
        <div className={`split-panel-pane ${mobileView === 'map' ? 'mobile-hidden' : ''}`}>
          <div className="hero-banner">
            <div style={{ minWidth: 0 }}>
              <div className="hero-eyebrow">🛵 COURIER BEAT DASHBOARD</div>
              <h2 className="hero-title">{currentUser?.full_name}</h2>
              <div className="hero-sub">
                {currentUser?.organization_name} • {hub?.name}
              </div>
            </div>
            <div style={{ display: 'flex', gap: 10, flexShrink: 0 }}>
              <div style={{ background: 'rgba(255,255,255,0.08)', borderRadius: 12, padding: '8px 12px', textAlign: 'center' }}>
                <div className="mono" style={{ fontSize: 20, fontWeight: 800, color: '#fbbf24' }}>{activeCount}</div>
                <div style={{ fontSize: 10, color: '#cbd5e1', fontWeight: 700 }}>Active</div>
              </div>
              <div style={{ background: 'rgba(16,185,129,0.16)', borderRadius: 12, padding: '8px 12px', textAlign: 'center' }}>
                <div className="mono" style={{ fontSize: 20, fontWeight: 800, color: '#34d399' }}>{completedCount}</div>
                <div style={{ fontSize: 10, color: '#a7f3d0', fontWeight: 700 }}>Done</div>
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h3 style={{ margin: 0, fontSize: 15, fontWeight: 800 }}>My Assigned Deliveries ({myOrders.length})</h3>
            <button type="button" className="btn btn-soft btn-sm" onClick={onRefresh}>
              🔄 Sync Stops
            </button>
          </div>

          {myOrders.length === 0 ? (
            <div className="card" style={{ textAlign: 'center', padding: 28, color: '#64748b' }}>
              No parcels assigned to your beat yet. Ask Hub Dispatcher to assign deliveries.
            </div>
          ) : (
            myOrders.map((o) => {
              const isVerifiedDone = o.status === 'DELIVERED_VERIFIED';
              const isProofSent = o.status === 'PROOF_SUBMITTED';
              const isSavedGate = Boolean(o.is_doorstep_verified || o.gate?.status === 'VERIFIED');
              const isNav = activeTarget?.orderId === o.id;

              return (
                <div
                  key={o.id}
                  className={`delivery-card ${isNav ? 'active-route' : isVerifiedDone ? 'done' : isSavedGate ? 'verified' : 'unmapped'}`}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <span className="mono" style={{ fontSize: 12, fontWeight: 800, color: '#64748b' }}>#{o.order_ref}</span>
                    <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                      <span className="status-badge" style={{ background: '#f1f5f9', color: '#334155' }}>
                        📏 {o.distance_km ? `${o.distance_km} km` : '~1.2 km'}
                      </span>
                      {o.customer_pinned && (
                        <span className="status-badge badge-route">📌 Customer Pinned</span>
                      )}
                    </div>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                    <div>
                      <div style={{ fontSize: 16, fontWeight: 800, color: '#0f172a' }}>{o.customer_name}</div>
                      <div style={{ fontSize: 13, color: '#475569', marginTop: 2, lineHeight: 1.4 }}>{o.delivery_address}</div>
                    </div>
                    <a href={`tel:${o.customer_phone}`} className="btn btn-outline btn-sm" title="Call recipient">
                      📞 Call
                    </a>
                  </div>

                  {isSavedGate && o.gridpin ? (
                    <div className="geopin-chip" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 2 }}>
                      <div>✅ Saved Front Gate: <span className="mono">{o.gridpin}</span></div>
                      {o.gate?.landmark_notes && (
                        <div style={{ fontSize: 11.5, fontWeight: 600, color: '#047857' }}>💡 {o.gate.landmark_notes}</div>
                      )}
                    </div>
                  ) : o.gridpin ? (
                    <div className="status-badge badge-pending">
                      ⏳ Gate Tag Submitted (<span className="mono">{o.gridpin}</span>) • Pending Manager Review
                    </div>
                  ) : (
                    <div className="status-badge badge-unmapped">
                      📍 Unmapped Address — Navigate to street, then lock exact doorstep GPS
                    </div>
                  )}

                  <div style={{ display: 'flex', gap: 8, marginTop: 2 }}>
                    {isVerifiedDone ? (
                      <div className="status-badge badge-verified" style={{ width: '100%', justifyContent: 'center', padding: 9 }}>
                        ✓ Delivered &amp; Gate Verified (<span className="mono">{o.gridpin}</span>)
                      </div>
                    ) : isProofSent ? (
                      <div className="status-badge badge-pending" style={{ width: '100%', justifyContent: 'center', padding: 9 }}>
                        ⏳ Gate Proof Sent — Waiting for Dispatcher Approval
                      </div>
                    ) : isSavedGate ? (
                      <>
                        <button
                          type="button"
                          className={`btn ${isNav ? 'btn-primary' : 'btn-soft'}`}
                          style={{ flex: 1 }}
                          onClick={() => handleStartNavigationOrder(o)}
                        >
                          {isNav ? '🧭 Routing Now' : '🧭 Go to Gate'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-emerald"
                          style={{ flex: 1.3 }}
                          disabled={confirmingId === o.id}
                          onClick={() => handleQuickConfirmVerified(o)}
                        >
                          {confirmingId === o.id ? 'Saving...' : '⚡ Confirm Delivered'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-outline"
                          title="Update gate pin"
                          onClick={() => handleOpenTagModal(o)}
                        >
                          📍
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          className={`btn ${isNav ? 'btn-primary' : 'btn-soft'}`}
                          style={{ flex: 1 }}
                          onClick={() => handleStartNavigationOrder(o)}
                        >
                          {isNav ? '🧭 Routing...' : '🧭 Navigate'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-rose"
                          style={{ flex: 1.4 }}
                          onClick={() => handleOpenTagModal(o)}
                        >
                          📍 Deliver &amp; Save Gate
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Mobile Sticky Bottom Navigation */}
      <div className="mobile-bottom-nav">
        <button
          type="button"
          className={`mobile-nav-item ${mobileView === 'stops' ? 'active' : ''}`}
          onClick={() => setMobileView('stops')}
        >
          <span style={{ fontSize: 18 }}>📦</span>
          <span>My Stops</span>
          {activeCount > 0 && <span className="mobile-nav-badge">{activeCount}</span>}
        </button>
        <button
          type="button"
          className={`mobile-nav-item ${mobileView === 'map' ? 'active' : ''}`}
          onClick={() => setMobileView('map')}
        >
          <span style={{ fontSize: 18 }}>🗺️</span>
          <span>Full Nav Map</span>
        </button>
      </div>

      {/* Doorstep Tag & Proof Capture Sheet Modal */}
      {tagModalVisible && (
        <div className="modal-backdrop">
          <div className="modal-sheet">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
              <h3 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>📍 Save Exact Doorstep Gate</h3>
              <button
                type="button"
                style={{ background: '#f1f5f9', border: 'none', borderRadius: 8, width: 32, height: 32, fontWeight: 800 }}
                onClick={() => setTagModalVisible(false)}
              >
                ✕
              </button>
            </div>
            <div style={{ fontSize: 13, color: '#64748b', marginBottom: 12 }}>
              Order #{selectedOrder?.order_ref} • <strong>{selectedOrder?.customer_name}</strong>
            </div>

            {modalNotice && (
              <div style={{ background: '#fffbeb', border: '1px solid #fde68a', color: '#92400e', padding: 10, borderRadius: 10, fontSize: 12, fontWeight: 700, marginBottom: 10 }}>
                ⚠️ {modalNotice}
              </div>
            )}

            <button
              type="button"
              className="btn btn-primary"
              style={{ width: '100%', marginBottom: 10 }}
              onClick={handleFetchCurrentGps}
              disabled={fetchingGps}
            >
              {fetchingGps ? 'Acquiring High-Accuracy GPS...' : '🎯 Lock My Current Gate GPS'}
            </button>

            <MapView
              hub={hub}
              draggablePoint={{ lat: tagLat, lng: tagLng }}
              onDragEnd={(lat, lng) => {
                setTagLat(lat);
                setTagLng(lng);
                setTagGridpin(encodeGridPin(lat, lng));
              }}
              mapHeight={190}
            />

            <div className="geopin-chip" style={{ width: '100%', justifyContent: 'space-between', padding: '10px 14px', margin: '10px 0' }}>
              <div>
                <div style={{ fontSize: 10, fontWeight: 800, color: '#059669' }}>4m × 4m GEOPIN ADDRESS</div>
                <div className="mono" style={{ fontSize: 19, fontWeight: 800, color: '#065f46', letterSpacing: '0.06em' }}>
                  {tagGridpin}
                </div>
              </div>
              <span style={{ fontSize: 12, fontWeight: 800 }}>±{gpsAccuracy || 2.5}m GPS</span>
            </div>

            <div style={{ fontSize: 11.5, fontWeight: 700, color: '#475569', marginBottom: 6 }}>Quick Entrance Clues:</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
              {GATE_CLUE_CHIPS.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  className="demo-chip"
                  onClick={() => setLandmarkNotes((prev) => (prev ? `${prev}, ${chip}` : chip))}
                >
                  + {chip}
                </button>
              ))}
            </div>

            <input
              className="input"
              placeholder="Gate clue (e.g. Black gate beside pharmacy)"
              value={landmarkNotes}
              onChange={(e) => setLandmarkNotes(e.target.value)}
            />

            <label
              className="btn btn-outline"
              style={{ width: '100%', marginTop: 10, cursor: 'pointer', borderStyle: 'dashed' }}
            >
              📸 {gatePhoto ? 'Replace Entrance Photo' : 'Capture / Upload Front Gate Photo'}
              <input
                type="file"
                accept="image/*"
                capture="environment"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    const r = new FileReader();
                    r.onloadend = () => setGatePhoto(r.result);
                    r.readAsDataURL(file);
                  }
                }}
              />
            </label>
            {gatePhoto && (
              <img src={gatePhoto} alt="Gate preview" style={{ width: '100%', height: 100, objectFit: 'cover', borderRadius: 10, marginTop: 8 }} />
            )}

            <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
              <button type="button" className="btn btn-outline" style={{ flex: 1 }} onClick={() => setTagModalVisible(false)}>
                Cancel
              </button>
              <button type="button" className="btn btn-emerald" style={{ flex: 2 }} onClick={handleConfirmDelivery} disabled={submitting}>
                {submitting ? 'Submitting...' : '✓ Submit Gate & Complete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
