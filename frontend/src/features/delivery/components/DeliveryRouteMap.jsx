/**
 * DeliveryRouteMap — Rider's route map (restaurant → customer drop).
 * Uses Leaflet (OpenStreetMap + OSRM). Shows:
 *   🛵 Rider (current GPS)
 *   🍴 Restaurant (pickup)
 *   🏠 Customer (drop)
 *
 * Falls back to Nominatim geocoding when DB coordinates are [0,0]/missing.
 */

import { useState, useMemo, Suspense, lazy } from 'react';
import { FiMap, FiNavigation, FiExternalLink, FiChevronDown, FiChevronUp } from 'react-icons/fi';

const LiveTrackingMap = lazy(() => import('./LiveTrackingMap.jsx'));

const isValidCoords = (coords) =>
  Array.isArray(coords) &&
  coords.length === 2 &&
  Number.isFinite(coords[0]) &&
  Number.isFinite(coords[1]) &&
  (coords[0] !== 0 || coords[1] !== 0);

const buildAddressString = (addr, name = '', city = '') => {
  if (!addr && !name && !city) return '';
  if (typeof addr === 'string') return [name, addr].filter(Boolean).join(', ');
  const parts = [
    name,
    addr?.addressLine1 || addr?.street,
    addr?.landmark,
    addr?.city || city,
    addr?.state,
    addr?.pincode || addr?.pinCode,
  ].filter(Boolean);
  return parts.join(', ');
};

const haversineKm = (a, b) => {
  if (!isValidCoords(a) || !isValidCoords(b)) return null;
  const toRad = (d) => (d * Math.PI) / 180;
  const [lng1, lat1] = a;
  const [lng2, lat2] = b;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const x =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x)) * 10) / 10;
};

/**
 * Props:
 *  restaurant       — full restaurant object from API
 *  deliveryAddress  — delivery address object from order
 *  riderCoords      — { latitude, longitude } | null  (rider's live GPS)
 *  orderStatus      — string
 *  defaultExpanded  — boolean
 */
const DeliveryRouteMap = ({
  restaurant,
  deliveryAddress,
  riderCoords = null,
  orderStatus = 'confirmed',
  defaultExpanded = true,
}) => {
  const [isExpanded, setIsExpanded] = useState(defaultExpanded);

  const pickupCoords = restaurant?.location?.coordinates; // [lng, lat] GeoJSON
  const dropCoords = deliveryAddress?.location?.coordinates;

  // Convert GeoJSON [lng,lat] → { lat, lng } for LiveTrackingMap
  const restCoords = useMemo(
    () => (isValidCoords(pickupCoords) ? { lat: pickupCoords[1], lng: pickupCoords[0] } : null),
    [pickupCoords]
  );
  const custCoords = useMemo(
    () => (isValidCoords(dropCoords) ? { lat: dropCoords[1], lng: dropCoords[0] } : null),
    [dropCoords]
  );

  // Fallback address strings for Nominatim geocoding
  const restaurantAddress = useMemo(
    () => buildAddressString(restaurant?.address, restaurant?.name, restaurant?.city),
    [restaurant]
  );
  const customerAddress = useMemo(
    () => buildAddressString(deliveryAddress, '', deliveryAddress?.city),
    [deliveryAddress]
  );

  const distanceKm = useMemo(
    () => haversineKm(pickupCoords, dropCoords),
    [pickupCoords, dropCoords]
  );

  // Google Maps navigate deep-links (open in phone's maps app)
  const pickupNavUrl = restaurantAddress
    ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(restaurantAddress)}&travelmode=driving`
    : null;

  const dropNavUrl = customerAddress
    ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(customerAddress)}&travelmode=driving`
    : null;

  if (!restaurantAddress && !customerAddress && !restCoords && !custCoords) return null;

  return (
    <div className="rounded-2xl bg-surface-elevated border border-border-subtle overflow-hidden">
      {/* Header toggle */}
      <button
        type="button"
        onClick={() => setIsExpanded((p) => !p)}
        className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-bold text-text-primary hover:bg-surface/60 transition-colors cursor-pointer"
      >
        <span className="flex items-center gap-2">
          <FiMap className="w-4 h-4 text-brand" />
          <span>Route &amp; Navigation Map</span>
          {distanceKm !== null && (
            <span className="px-2 py-0.5 rounded-full bg-brand/10 text-brand text-[10px] font-black">
              ~{distanceKm} km
            </span>
          )}
          {riderCoords && (
            <span className="px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-500 text-[10px] font-black flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-blue-500 inline-block animate-pulse" />
              GPS Active
            </span>
          )}
        </span>
        {isExpanded ? (
          <FiChevronUp className="w-4 h-4 text-text-muted" />
        ) : (
          <FiChevronDown className="w-4 h-4 text-text-muted" />
        )}
      </button>

      {isExpanded && (
        <div className="p-3 pt-0 space-y-3">
          {/* Leaflet Map with Nominatim geocoding fallback */}
          <div
            className="rounded-xl overflow-hidden border border-border-subtle"
            style={{ height: 260 }}
          >
            <Suspense
              fallback={
                <div className="flex items-center justify-center h-full bg-surface text-text-muted text-xs">
                  Loading map…
                </div>
              }
            >
              <LiveTrackingMap
                restaurantCoords={restCoords}
                customerCoords={custCoords}
                riderCoords={riderCoords}
                isRiderAssigned={true}
                orderStatus={orderStatus}
                height="260px"
                restaurantAddress={restaurantAddress}
                customerAddress={customerAddress}
                showGateRadius={true}
              />
            </Suspense>
          </div>

          {/* Navigate buttons */}
          <div className="flex gap-2">
            {pickupNavUrl && (
              <a
                href={pickupNavUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 py-2.5 rounded-xl bg-brand/10 text-brand border border-brand/20 text-[11px] font-bold flex items-center justify-center gap-1.5 hover:bg-brand/20 transition-colors"
              >
                <FiNavigation className="w-3.5 h-3.5" />
                Go to Pickup
              </a>
            )}
            {dropNavUrl && (
              <a
                href={dropNavUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 py-2.5 rounded-xl bg-emerald-500/10 text-emerald-500 border border-emerald-500/20 text-[11px] font-bold flex items-center justify-center gap-1.5 hover:bg-emerald-500/20 transition-colors"
              >
                <FiExternalLink className="w-3.5 h-3.5" />
                Go to Customer
              </a>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default DeliveryRouteMap;
