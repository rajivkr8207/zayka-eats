/**
 * LiveTrackingMap — Swiggy/Zomato-style real-time delivery tracking map.
 *
 * Props:
 *   restaurantCoords  { lat, lng } | null  — restaurant (pickup) location
 *   customerCoords    { lat, lng } | null  — customer (drop) location
 *   riderCoords       { latitude, longitude } | null — live rider GPS (Socket.IO or Geolocation)
 *   isRiderAssigned   boolean
 *   orderStatus       string  — current order status
 *   height            string  — CSS height (default '100%')
 *   restaurantAddress string  — fallback address string for geocoding
 *   customerAddress   string  — fallback address string for geocoding
 */

import { useEffect, useRef, useState, useCallback } from 'react';
import { MapContainer, TileLayer, Marker, Popup, Polyline, Circle, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { geocodeAddress, isValidLatLng } from '../utils/geo.js';

// ─── Fix Leaflet default icon issue in Vite ──────────────────────────────────
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl:
    'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon-2x.png',
  iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png',
});

// ─── Custom DivIcon makers ────────────────────────────────────────────────────
const makeIcon = (emoji, color, size = 36) =>
  L.divIcon({
    className: '',
    html: `<div style="
      width:${size}px;height:${size}px;border-radius:50% 50% 50% 0;
      background:${color};transform:rotate(-45deg);
      border:3px solid white;box-shadow:0 2px 8px rgba(0,0,0,.35);
      display:flex;align-items:center;justify-content:center;
    ">
      <span style="transform:rotate(45deg);font-size:${Math.round(size * 0.5)}px;line-height:1;">${emoji}</span>
    </div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size],
    popupAnchor: [0, -size],
  });

const restaurantIcon = makeIcon('🍴', '#FF8A26');
const customerIcon = makeIcon('🏠', '#22c55e');
const riderIcon = makeIcon('🛵', '#3b82f6', 40);

// ─── Animated Rider Marker (updates position smoothly) ───────────────────────
const AnimatedRiderMarker = ({ position }) => {
  const markerRef = useRef(null);

  useEffect(() => {
    if (markerRef.current && position) {
      markerRef.current.setLatLng([position.latitude, position.longitude]);
    }
  }, [position]);

  if (!position) return null;

  return (
    <Marker
      ref={markerRef}
      position={[position.latitude, position.longitude]}
      icon={riderIcon}
    >
      <Popup>
        <strong style={{ color: '#3b82f6' }}>🛵 Delivery Rider</strong>
        <br />
        <span style={{ fontSize: 11, color: '#666' }}>Live GPS location</span>
      </Popup>
    </Marker>
  );
};

// ─── Auto-fit bounds when markers change ─────────────────────────────────────
const FitBounds = ({ points }) => {
  const map = useMap();
  const prevPointsRef = useRef(null);

  useEffect(() => {
    if (!points || points.length === 0) return;
    const validPoints = points.filter(
      (p) => p && Number.isFinite(p[0]) && Number.isFinite(p[1])
    );
    if (validPoints.length === 0) return;

    const key = validPoints.map((p) => `${p[0].toFixed(4)},${p[1].toFixed(4)}`).join('|');
    if (prevPointsRef.current === key) return;
    prevPointsRef.current = key;

    if (validPoints.length === 1) {
      map.setView(validPoints[0], 15);
      return;
    }
    const bounds = L.latLngBounds(validPoints);
    map.fitBounds(bounds, { padding: [55, 55], maxZoom: 16 });
  }, [map, points]);
  return null;
};

// ─── ETA formatter ───────────────────────────────────────────────────────────
const formatEta = (seconds) => {
  if (!seconds || seconds <= 0) return null;
  const mins = Math.round(seconds / 60);
  if (mins < 1) return '< 1 min';
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
};

// ─── OSRM route fetcher ───────────────────────────────────────────────────────
const fetchOsrmRoute = async (waypoints) => {
  if (!waypoints || waypoints.length < 2) return null;
  const coords = waypoints.map((w) => `${w.lng},${w.lat}`).join(';');
  const url = `https://router.project-osrm.org/route/v1/driving/${coords}?overview=full&geometries=geojson`;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return null;
    const data = await res.json();
    if (data.routes?.[0]) {
      return {
        polyline: data.routes[0].geometry.coordinates.map(([lng, lat]) => [lat, lng]),
        duration: data.routes[0].duration,
        distance: data.routes[0].distance,
      };
    }
  } catch {
    /* network error or timeout */
  }
  return null;
};

// ─── Main component ───────────────────────────────────────────────────────────
const LiveTrackingMap = ({
  restaurantCoords,
  customerCoords,
  riderCoords,
  isRiderAssigned = false,
  orderStatus = '',
  height = '100%',
  restaurantAddress = '',
  customerAddress = '',
  showGateRadius = false,
}) => {
  const [resolvedRestaurant, setResolvedRestaurant] = useState(null);
  const [resolvedCustomer, setResolvedCustomer] = useState(null);
  const [geocodingRest, setGeocodingRest] = useState(false);
  const [geocodingCust, setGeocodingCust] = useState(false);
  const [routeData, setRouteData] = useState(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const routeFetchId = useRef(0);

  // ── Step 1: Resolve restaurant coords ────────────────────────────────────
  useEffect(() => {
    if (isValidLatLng(restaurantCoords)) {
      setResolvedRestaurant(restaurantCoords);
      setGeocodingRest(false);
      return;
    }
    if (!restaurantAddress) {
      setGeocodingRest(false);
      return;
    }
    let cancelled = false;
    setGeocodingRest(true);
    geocodeAddress(restaurantAddress)
      .then((c) => {
        if (!cancelled && c) setResolvedRestaurant(c);
      })
      .finally(() => {
        if (!cancelled) setGeocodingRest(false);
      });
    return () => { cancelled = true; };
  }, [restaurantCoords, restaurantAddress]);

  // ── Step 2: Resolve customer coords ──────────────────────────────────────
  useEffect(() => {
    if (isValidLatLng(customerCoords)) {
      setResolvedCustomer(customerCoords);
      setGeocodingCust(false);
      return;
    }
    if (!customerAddress) {
      setGeocodingCust(false);
      return;
    }
    let cancelled = false;
    setGeocodingCust(true);
    geocodeAddress(customerAddress)
      .then((c) => {
        if (!cancelled && c) setResolvedCustomer(c);
      })
      .finally(() => {
        if (!cancelled) setGeocodingCust(false);
      });
    return () => { cancelled = true; };
  }, [customerCoords, customerAddress]);

  // ── Step 3: Fetch OSRM route ──────────────────────────────────────────────
  const isInTransit = ['picked_up', 'out_for_delivery'].includes(orderStatus?.toLowerCase());

  const buildWaypoints = useCallback(() => {
    const rCoords = riderCoords
      ? { lat: riderCoords.latitude, lng: riderCoords.longitude }
      : null;
    const pts = [];
    if (rCoords && isValidLatLng(rCoords)) {
      pts.push(rCoords);
      if (!isInTransit && resolvedRestaurant) pts.push(resolvedRestaurant);
    } else if (resolvedRestaurant) {
      pts.push(resolvedRestaurant);
    }
    if (resolvedCustomer) pts.push(resolvedCustomer);
    return pts.length >= 2 ? pts : null;
  }, [riderCoords, isInTransit, resolvedRestaurant, resolvedCustomer]);

  const fetchRoute = useCallback(async () => {
    const waypoints = buildWaypoints();
    if (!waypoints) return;
    const id = ++routeFetchId.current;
    setRouteLoading(true);
    const result = await fetchOsrmRoute(waypoints);
    if (routeFetchId.current !== id) return;
    setRouteData(result);
    setRouteLoading(false);
  }, [buildWaypoints]);

  useEffect(() => {
    fetchRoute();
  }, [fetchRoute]);

  useEffect(() => {
    if (!isRiderAssigned || !riderCoords) return;
    const interval = setInterval(fetchRoute, 30_000);
    return () => clearInterval(interval);
  }, [isRiderAssigned, riderCoords, fetchRoute]);

  // ── Map points for auto-fit ───────────────────────────────────────────────
  const riderPos = riderCoords
    ? { lat: riderCoords.latitude, lng: riderCoords.longitude }
    : null;

  const allPoints = [
    resolvedRestaurant ? [resolvedRestaurant.lat, resolvedRestaurant.lng] : null,
    resolvedCustomer ? [resolvedCustomer.lat, resolvedCustomer.lng] : null,
    riderPos && isValidLatLng(riderPos) ? [riderPos.lat, riderPos.lng] : null,
  ].filter(Boolean);

  const defaultCenter =
    allPoints.length > 0 ? allPoints[0] : [20.5937, 78.9629];

  const etaLabel = formatEta(routeData?.duration);
  const distKm =
    routeData?.distance != null ? (routeData.distance / 1000).toFixed(1) : null;

  const isLive = Boolean(riderPos && isValidLatLng(riderPos)) && isRiderAssigned;
  const isLocating = geocodingRest || geocodingCust || routeLoading;

  return (
    <div style={{ position: 'relative', width: '100%', height }}>
      {/* ── Status pills ── */}
      <div
        style={{
          position: 'absolute', top: 10, left: '50%', transform: 'translateX(-50%)',
          zIndex: 1000, display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'center',
          width: 'max-content', maxWidth: '90%',
        }}
      >
        {isLive && (
          <span style={{
            background: '#3b82f6', color: 'white', padding: '4px 10px',
            borderRadius: 999, fontSize: 11, fontWeight: 700,
            display: 'flex', alignItems: 'center', gap: 5,
            boxShadow: '0 2px 8px rgba(0,0,0,.2)',
          }}>
            <span style={{
              width: 8, height: 8, borderRadius: '50%', background: 'white',
              display: 'inline-block', animation: 'ltm-ping 1.2s ease-in-out infinite',
            }} />
            Rider Live
          </span>
        )}
        {etaLabel && (
          <span style={{
            background: '#FF8A26', color: 'white', padding: '4px 10px',
            borderRadius: 999, fontSize: 11, fontWeight: 700,
            boxShadow: '0 2px 8px rgba(0,0,0,.2)',
          }}>
            🕐 ETA ~{etaLabel}{distKm ? ` · ${distKm} km` : ''}
          </span>
        )}
        {isLocating && !etaLabel && (
          <span style={{
            background: 'rgba(0,0,0,.6)', color: 'white', padding: '4px 10px',
            borderRadius: 999, fontSize: 11, fontWeight: 600,
          }}>
            Calculating route…
          </span>
        )}
      </div>

      <MapContainer
        center={defaultCenter}
        zoom={13}
        style={{ width: '100%', height: '100%' }}
        scrollWheelZoom={false}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />

        <FitBounds points={allPoints} />

        {/* Route polyline */}
        {routeData?.polyline?.length > 1 && (
          <Polyline
            positions={routeData.polyline}
            pathOptions={{ color: '#FF8A26', weight: 5, opacity: 0.85 }}
          />
        )}

        {/* 100m Gate Radius Circle around customer */}
        {showGateRadius && resolvedCustomer && (
          <Circle
            center={[resolvedCustomer.lat, resolvedCustomer.lng]}
            radius={100}
            pathOptions={{
              color: '#22c55e',
              fillColor: '#22c55e',
              fillOpacity: 0.15,
              weight: 2,
              dashArray: '4 4',
            }}
          />
        )}

        {/* Restaurant marker */}
        {resolvedRestaurant && (
          <Marker position={[resolvedRestaurant.lat, resolvedRestaurant.lng]} icon={restaurantIcon}>
            <Popup><strong style={{ color: '#FF8A26' }}>🍴 Restaurant (Pickup)</strong></Popup>
          </Marker>
        )}

        {/* Customer marker */}
        {resolvedCustomer && (
          <Marker position={[resolvedCustomer.lat, resolvedCustomer.lng]} icon={customerIcon}>
            <Popup><strong style={{ color: '#22c55e' }}>🏠 Customer (Drop)</strong></Popup>
          </Marker>
        )}

        {/* Animated rider marker */}
        {(isRiderAssigned || riderPos) && <AnimatedRiderMarker position={riderCoords} />}
      </MapContainer>

      {/* ── Legend ── */}
      <div style={{
        position: 'absolute', bottom: 10, left: 10, zIndex: 1000,
        background: 'rgba(255,255,255,0.92)', borderRadius: 10,
        padding: '6px 10px', fontSize: 11, fontWeight: 600, color: '#333',
        boxShadow: '0 2px 8px rgba(0,0,0,.18)',
        display: 'flex', flexDirection: 'column', gap: 3,
      }}>
        {resolvedRestaurant && <span>🍴 Restaurant</span>}
        {resolvedCustomer && <span>🏠 Customer</span>}
        {riderPos && isValidLatLng(riderPos) && <span>🛵 Rider</span>}
      </div>

      <style>{`
        @keyframes ltm-ping {
          0%, 100% { opacity: 1; transform: scale(1); }
          50% { opacity: 0.4; transform: scale(1.8); }
        }
      `}</style>
    </div>
  );
};

export default LiveTrackingMap;
