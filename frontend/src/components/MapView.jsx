import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';

import { getMediaUrl } from '../services/api';
import { decodeGridPin } from '../services/gridpin';

export default function MapView({
  hub,
  gates = [],
  orders = [],
  activeTarget = null,
  routeCoordinates = null,
  userLocation = null,
  draggablePoint = null,
  onDragEnd = null,
  onSelectGate = null,
  onRouteToPoint = null,
  showServiceRadius = false,
  mapHeight = 360,
  className = '',
  showNavigationHUD = false,
  remainingDistanceKm = null,
  extraHubs = [],
}) {
  const containerWrapRef = useRef(null);
  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const markersLayerRef = useRef(null);
  const routeLayerRef = useRef(null);
  const draggableMarkerRef = useRef(null);
  const tileLayerRef = useRef(null);

  const onDragEndRef = useRef(onDragEnd);
  const onSelectGateRef = useRef(onSelectGate);
  const onRouteRef = useRef(onRouteToPoint);
  onDragEndRef.current = onDragEnd;
  onSelectGateRef.current = onSelectGate;
  onRouteRef.current = onRouteToPoint;

  const [satelliteMode, setSatelliteMode] = useState(false);
  const [locating, setLocating] = useState(false);

  // Initialize Leaflet Map once + auto-invalidate on container resize
  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const defaultCenter = hub
      ? [hub.latitude, hub.longitude]
      : draggablePoint
      ? [draggablePoint.lat, draggablePoint.lng]
      : extraHubs[0]
      ? [extraHubs[0].latitude, extraHubs[0].longitude]
      : [28.4724, 77.0436];

    const map = L.map(mapContainerRef.current, {
      center: defaultCenter,
      zoom: extraHubs.length > 1 ? 5 : 14,
      zoomControl: false,
    });

    L.control.zoom({ position: 'bottomright' }).addTo(map);
    tileLayerRef.current = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 19,
    }).addTo(map);

    markersLayerRef.current = L.layerGroup().addTo(map);
    routeLayerRef.current = L.layerGroup().addTo(map);
    mapInstanceRef.current = map;

    let ro = null;
    if (typeof ResizeObserver !== 'undefined' && containerWrapRef.current) {
      ro = new ResizeObserver(() => {
        map.invalidateSize();
      });
      ro.observe(containerWrapRef.current);
    }

    return () => {
      if (ro) ro.disconnect();
      map.remove();
      mapInstanceRef.current = null;
    };
  }, []);

  const toggleSatellite = () => {
    const map = mapInstanceRef.current;
    if (!map || !tileLayerRef.current) return;
    map.removeLayer(tileLayerRef.current);

    if (!satelliteMode) {
      tileLayerRef.current = L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        { attribution: 'Esri Satellite', maxZoom: 19 }
      ).addTo(map);
    } else {
      tileLayerRef.current = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap',
        maxZoom: 19,
      }).addTo(map);
    }
    setSatelliteMode(!satelliteMode);
  };

  const handleLocateMe = () => {
    setLocating(true);
    if (navigator.geolocation && mapInstanceRef.current) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setLocating(false);
          mapInstanceRef.current.flyTo([pos.coords.latitude, pos.coords.longitude], 17, { duration: 0.7 });
        },
        () => setLocating(false),
        { enableHighAccuracy: true, timeout: 8000 }
      );
    } else {
      setLocating(false);
    }
  };

  // Render hubs, geofence circles, Verified Gates + 4m x 4m cells, Orders, Rider GPS & Routes
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !markersLayerRef.current || !routeLayerRef.current) return;

    markersLayerRef.current.clearLayers();
    routeLayerRef.current.clearLayers();

    const hubsToRender = hub ? [hub, ...extraHubs.filter((h) => h.id !== hub.id)] : extraHubs;
    hubsToRender.forEach((h) => {
      if (showServiceRadius && h.service_radius_km) {
        L.circle([h.latitude, h.longitude], {
          radius: h.service_radius_km * 1000,
          color: '#4f46e5',
          weight: 1.5,
          opacity: 0.55,
          fillColor: '#6366f1',
          fillOpacity: 0.06,
          dashArray: '5, 5',
        }).addTo(markersLayerRef.current);
      }

      const hubIcon = L.divIcon({
        className: 'hub-marker-icon',
        html: '🏬',
        iconSize: [36, 36],
        iconAnchor: [18, 18],
      });
      L.marker([h.latitude, h.longitude], { icon: hubIcon })
        .bindPopup(
          `<div style="font-family:inherit; padding:4px;">
            <strong style="color:#312e81; font-size:13px;">${h.name}</strong><br/>
            <span style="color:#64748b; font-size:11px;">${h.code} • ${h.service_radius_km || 8} km Radius • PIN ${h.pincode}</span>
          </div>`
        )
        .addTo(markersLayerRef.current);
    });

    // 2. Verified & Pending Gates + 4m x 4m GeoPin Polygon Highlight
    gates.forEach((gate) => {
      const isVerified = gate.status === 'VERIFIED';
      const markerClass = isVerified ? 'verified-marker-icon' : 'pending-marker-icon';
      const iconSymbol = isVerified ? '✓' : '⏳';

      if (isVerified && gate.gridpin) {
        const decoded = decodeGridPin(gate.gridpin);
        if (decoded?.bbox) {
          L.rectangle(
            [
              [decoded.bbox.min_lat, decoded.bbox.min_lon],
              [decoded.bbox.max_lat, decoded.bbox.max_lon],
            ],
            { color: '#10b981', weight: 1.5, fillColor: '#10b981', fillOpacity: 0.28 }
          ).addTo(markersLayerRef.current);
        }
      }

      const icon = L.divIcon({
        className: markerClass,
        html: `<b>${iconSymbol}</b>`,
        iconSize: [28, 28],
        iconAnchor: [14, 14],
      });

      const actionHint = onRouteRef.current
        ? `<div style="margin-top:6px; background:#ecfdf5; color:#047857; font-weight:700; padding:4px 6px; border-radius:4px; text-align:center;">🧭 Routing directly to this gate</div>`
        : onSelectGateRef.current && isVerified
        ? `<div style="margin-top:6px; background:#eef2ff; color:#4338ca; font-weight:700; padding:4px 6px; border-radius:4px; text-align:center;">✓ Selected for Order Reuse</div>`
        : '';

      const popupContent = `
        <div style="font-family:inherit; font-size:12px; line-height:1.45; padding:4px; max-width:230px;">
          <b style="color:${isVerified ? '#059669' : '#d97706'}">${isVerified ? 'VERIFIED GATE PIN' : gate.status}</b><br/>
          <strong>GeoPin:</strong> <code style="background:#f1f5f9; padding:2px 5px; border-radius:4px;">${gate.gridpin}</code><br/>
          <strong>Address:</strong> ${gate.address_text}<br/>
          ${gate.landmark_notes ? `<strong>Landmark:</strong> ${gate.landmark_notes}<br/>` : ''}
          ${gate.gate_photo_url ? `<img src="${getMediaUrl(gate.gate_photo_url)}" style="width:100%; max-height:95px; object-fit:cover; border-radius:6px; margin-top:6px;" />` : ''}
          ${actionHint}
        </div>
      `;

      const marker = L.marker([gate.latitude, gate.longitude], { icon })
        .bindPopup(popupContent)
        .addTo(markersLayerRef.current);

      marker.on('click', () => {
        if (onRouteRef.current) {
          onRouteRef.current({
            lat: gate.latitude,
            lng: gate.longitude,
            title: gate.address_text,
            gridpin: gate.gridpin,
            gate,
          });
        } else if (isVerified && onSelectGateRef.current) {
          onSelectGateRef.current(gate);
        }
      });
    });

    // 3. Assigned / Active Order Pins
    orders.forEach((order) => {
      if (!order.latitude || !order.longitude) return;
      if (order.status === 'DELIVERED_VERIFIED') return;
      const isActive = activeTarget && activeTarget.orderId === order.id;
      const orderIcon = L.divIcon({
        className: isActive ? 'target-marker-icon' : 'order-marker-icon',
        html: isActive ? '🎯' : '📦',
        iconSize: isActive ? [38, 38] : [30, 30],
        iconAnchor: isActive ? [19, 19] : [15, 15],
      });

      const marker = L.marker([order.latitude, order.longitude], { icon: orderIcon })
        .bindPopup(
          `<div style="font-family:inherit; font-size:12px; padding:4px; max-width:220px;">
            <strong style="color:#e11d48;">#${order.order_ref} • ${order.customer_name}</strong><br/>
            <span style="color:#475569; font-size:11px;">${order.delivery_address}</span><br/>
            <div style="margin-top:5px; color:#2563eb; font-weight:700;">🧭 Routing to this delivery</div>
          </div>`
        )
        .addTo(markersLayerRef.current);

      marker.on('click', () => {
        if (onRouteRef.current) {
          onRouteRef.current({
            lat: order.latitude,
            lng: order.longitude,
            title: `${order.customer_name} (#${order.order_ref})`,
            gridpin: order.gridpin,
            order,
          });
        }
      });
    });

    // 4. Standalone Active Target Pin
    if (activeTarget && activeTarget.latitude && activeTarget.longitude && !activeTarget.orderId) {
      const targetIcon = L.divIcon({
        className: 'target-marker-icon',
        html: '🎯',
        iconSize: [38, 38],
        iconAnchor: [19, 19],
      });
      L.marker([activeTarget.latitude, activeTarget.longitude], { icon: targetIcon })
        .bindPopup(
          `<div style="font-family:inherit; padding:4px;">
            <strong style="color:#2563eb;">${activeTarget.title || 'Selected Target'}</strong><br/>
            ${activeTarget.gridpin ? `<code>${activeTarget.gridpin}</code><br/>` : ''}
            <span style="color:#059669; font-weight:700; font-size:11px;">Active Navigation Target</span>
          </div>`
        )
        .addTo(markersLayerRef.current);
    }

    // 5. Live Rider GPS Marker
    if (userLocation && userLocation.lat && userLocation.lng) {
      const liveUserIcon = L.divIcon({
        className: 'user-live-icon',
        html: '<div class="user-pulse"></div><div class="user-dot">🛵</div>',
        iconSize: [36, 36],
        iconAnchor: [18, 18],
      });

      L.marker([userLocation.lat, userLocation.lng], { icon: liveUserIcon, zIndexOffset: 1000 })
        .bindPopup(`<b>Your Live GPS</b><br/>Accuracy: ±${userLocation.accuracy || 3}m`)
        .addTo(markersLayerRef.current);
    }

    // 6. Active Route Polyline
    if (routeCoordinates && routeCoordinates.length > 0) {
      const polyline = L.polyline(routeCoordinates, {
        color: '#2563eb',
        weight: 5,
        opacity: 0.92,
      }).addTo(routeLayerRef.current);
      map.fitBounds(polyline.getBounds(), { padding: [45, 45] });
    }

    // 7. Draggable / Click-to-Place Precision Pin
    if (draggablePoint && draggablePoint.lat != null && draggablePoint.lng != null) {
      const dragIcon = L.divIcon({
        className: 'precision-pin-wrapper',
        html: `
          <div class="precision-pin-wrapper">
            <div class="precision-pin-head">📍</div>
            <div class="precision-pin-point"></div>
            <div class="precision-pin-dot"></div>
          </div>
        `,
        iconSize: [36, 48],
        iconAnchor: [18, 48],
      });

      draggableMarkerRef.current = L.marker([draggablePoint.lat, draggablePoint.lng], {
        icon: dragIcon,
        draggable: true,
        zIndexOffset: 1500,
      }).addTo(markersLayerRef.current);

      draggableMarkerRef.current.on('dragend', (e) => {
        const pos = e.target.getLatLng();
        if (onDragEndRef.current) {
          onDragEndRef.current(Number(pos.lat.toFixed(6)), Number(pos.lng.toFixed(6)));
        }
      });

      map.off('click');
      map.on('click', (e) => {
        const lat = Number(e.latlng.lat.toFixed(6));
        const lng = Number(e.latlng.lng.toFixed(6));
        if (draggableMarkerRef.current) {
          draggableMarkerRef.current.setLatLng([lat, lng]);
        }
        if (onDragEndRef.current) {
          onDragEndRef.current(lat, lng);
        }
      });

      const distMeters = map.distance(map.getCenter(), [draggablePoint.lat, draggablePoint.lng]);
      if (distMeters > 500) {
        map.panTo([draggablePoint.lat, draggablePoint.lng]);
      }
    } else {
      map.off('click');
    }
  }, [hub, extraHubs, gates, orders, activeTarget, routeCoordinates, userLocation, draggablePoint, showServiceRadius]);

  // Smooth pan when switching Hubs
  useEffect(() => {
    if (mapInstanceRef.current && hub && !routeCoordinates && !draggablePoint && extraHubs.length <= 1) {
      mapInstanceRef.current.setView([hub.latitude, hub.longitude], 13);
    }
  }, [hub?.id]);

  // Recalibrate container size
  useEffect(() => {
    const timer = setTimeout(() => {
      if (mapInstanceRef.current) mapInstanceRef.current.invalidateSize();
    }, 180);
    return () => clearTimeout(timer);
  }, [mapHeight, className, draggablePoint]);

  return (
    <div ref={containerWrapRef} className={`map-box ${className}`} style={{ height: mapHeight }}>
      <div ref={mapContainerRef} style={{ width: '100%', height: '100%' }} />

      <div className="map-top-controls">
        <button type="button" className="map-ctrl-btn" onClick={toggleSatellite}>
          {satelliteMode ? '🗺️ Street' : '🛰️ Satellite'}
        </button>
        <button type="button" className="map-ctrl-btn gps" onClick={handleLocateMe}>
          {locating ? 'Locating...' : '🎯 My GPS'}
        </button>
      </div>

      {showNavigationHUD && remainingDistanceKm !== null && (
        <div className="map-hud">
          <div>
            <div className="mono" style={{ fontSize: 18, fontWeight: 800, lineHeight: 1.1 }}>
              {remainingDistanceKm < 1
                ? `${Math.round(remainingDistanceKm * 1000)} m`
                : `${remainingDistanceKm.toFixed(1)} km`}
            </div>
            <div style={{ fontSize: 9, fontWeight: 700, color: '#94a3b8', letterSpacing: '0.06em' }}>
              DISTANCE TO GATE
            </div>
          </div>
          <span
            style={{
              background: remainingDistanceKm < 0.05 ? 'rgba(16, 185, 129, 0.24)' : 'rgba(37, 99, 235, 0.3)',
              color: remainingDistanceKm < 0.05 ? '#6ee7b7' : '#93c5fd',
              padding: '4px 9px',
              borderRadius: 7,
              fontSize: 11,
              fontWeight: 800,
            }}
          >
            {remainingDistanceKm < 0.05 ? '🎯 AT GATE' : '🛵 EN ROUTE'}
          </span>
        </div>
      )}

      <div className="map-legend">
        <span><span className="legend-dot" style={{ background: '#4f46e5' }} />Hub</span>
        <span><span className="legend-dot" style={{ background: '#10b981' }} />Verified Gate</span>
        <span><span className="legend-dot" style={{ background: '#e11d48' }} />Order</span>
        <span><span className="legend-dot" style={{ background: '#2563eb' }} />You</span>
      </div>
    </div>
  );
}
