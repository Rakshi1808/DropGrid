import React, { useEffect, useState } from 'react';
import { api } from '../services/api';
import { encodeGridPin } from '../services/gridpin';
import MapView from './MapView';

const CUSTOMER_CHIPS = ['Main Security Gate', 'Side / Back Entrance', 'Ring Intercom #', 'Leave with Watchman'];

export default function CustomerPinShareView({ shareToken, onClose = null, onNotify }) {
  const [info, setInfo] = useState(null);
  const [lat, setLat] = useState(28.4724);
  const [lng, setLng] = useState(77.0436);
  const [gridpin, setGridpin] = useState('');
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [doneMsg, setDoneMsg] = useState('');

  useEffect(() => {
    api
      .getPublicPinShare(shareToken)
      .then((res) => {
        setInfo(res);
        setLat(res.latitude);
        setLng(res.longitude);
        setGridpin(res.gridpin || encodeGridPin(res.latitude, res.longitude));
      })
      .catch((err) => setErrorMsg(err.message))
      .finally(() => setLoading(false));
  }, [shareToken]);

  const handleLockMyGps = () => {
    if (!navigator.geolocation) {
      onNotify?.('Geolocation unavailable — slide the blue pin onto your front gate.', 'error');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const nLat = Number(pos.coords.latitude.toFixed(6));
        const nLng = Number(pos.coords.longitude.toFixed(6));
        setLat(nLat);
        setLng(nLng);
        setGridpin(encodeGridPin(nLat, nLng));
        onNotify?.('Current GPS locked to GeoPin!', 'success');
      },
      (err) => onNotify?.(`GPS unavailable (${err.message}) — drag pin onto your gate.`, 'error'),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleSubmit = async () => {
    setSubmitting(true);
    try {
      const res = await api.submitPublicPinShare(shareToken, {
        latitude: lat,
        longitude: lng,
        landmark_notes: notes,
      });
      setDoneMsg(res.message);
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10, color: '#64748b' }}>
        <div style={{ fontSize: 28 }}>📦</div>
        <div style={{ fontWeight: 700 }}>Loading your delivery pin page...</div>
      </div>
    );
  }

  return (
    <div style={{ minHeight: '100vh', background: '#f3f6fb', padding: '20px 14px 40px', display: 'flex', justifyContent: 'center', alignItems: 'flex-start' }}>
      <div className="card" style={{ width: '100%', maxWidth: 560, padding: 20 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 14 }}>
          <div>
            <div style={{ fontSize: 11, fontWeight: 800, color: '#2563eb', letterSpacing: '0.06em' }}>
              🚚 INCOMING DELIVERY PIN DROP
            </div>
            <h2 style={{ margin: '2px 0 0', fontSize: 21, fontWeight: 800 }}>
              {info?.organization_name || 'Delivery Partner'}
            </h2>
          </div>
          {onClose && (
            <button type="button" className="btn btn-outline btn-sm" onClick={onClose}>
              ✕ Exit Preview
            </button>
          )}
        </div>

        {errorMsg ? (
          <div style={{ background: '#fef2f2', border: '1px solid #fecaca', color: '#dc2626', padding: 14, borderRadius: 12, fontWeight: 700 }}>
            ⚠️ {errorMsg}
          </div>
        ) : (
          <>
            <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 12, padding: 12, marginBottom: 14 }}>
              <div style={{ fontSize: 13, fontWeight: 800 }}>
                Order <span className="mono">#{info?.order_ref}</span> • {info?.customer_name}
              </div>
              <div style={{ fontSize: 13, color: '#475569', marginTop: 3 }}>📍 {info?.delivery_address}</div>
            </div>

            <button type="button" className="btn btn-primary" style={{ width: '100%', marginBottom: 10 }} onClick={handleLockMyGps}>
              🎯 Use My Phone GPS Right Now
            </button>

            <div style={{ fontSize: 12, color: '#64748b', marginBottom: 8 }}>
              Or switch to <strong>🛰️ Satellite</strong> &amp; tap/drag the pin directly onto your front gate:
            </div>

            <MapView
              hub={info?.hub_center ? { ...info.hub_center, code: 'HUB', pincode: '' } : null}
              draggablePoint={{ lat, lng }}
              onDragEnd={(nLat, nLng) => {
                setLat(nLat);
                setLng(nLng);
                setGridpin(encodeGridPin(nLat, nLng));
              }}
              mapHeight={260}
            />

            <div className="geopin-chip" style={{ width: '100%', flexDirection: 'column', alignItems: 'center', padding: 12, margin: '12px 0' }}>
              <span style={{ fontSize: 10, fontWeight: 800, color: '#059669' }}>YOUR 4m × 4m ENTRANCE GEOPIN</span>
              <span className="mono" style={{ fontSize: 22, fontWeight: 800, color: '#065f46', letterSpacing: '0.08em' }}>
                {gridpin}
              </span>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
              {CUSTOMER_CHIPS.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  className="demo-chip"
                  onClick={() => setNotes((prev) => (prev ? `${prev}, ${chip}` : chip))}
                >
                  + {chip}
                </button>
              ))}
            </div>

            <input
              className="input"
              placeholder="Gate instructions (e.g. Black gate next to ATM, ring 2nd bell)"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />

            {doneMsg ? (
              <div className="status-badge badge-verified" style={{ width: '100%', justifyContent: 'center', padding: 14, marginTop: 12, fontSize: 13 }}>
                ✅ {doneMsg}
              </div>
            ) : (
              <button
                type="button"
                className="btn btn-emerald"
                style={{ width: '100%', marginTop: 12 }}
                onClick={handleSubmit}
                disabled={submitting}
              >
                {submitting ? 'Saving Location...' : '✓ Confirm Exact Gate Pin'}
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
