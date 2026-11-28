/**
 * Shared geospatial & Nominatim geocoding helpers for delivery tracking.
 */

const geocodeCache = new Map();

export const isValidLatLng = (c) =>
  c && Number.isFinite(c.lat) && Number.isFinite(c.lng) && (c.lat !== 0 || c.lng !== 0);

/**
 * Haversine distance in meters between two { lat, lng } points.
 */
export const haversineMeters = (a, b) => {
  if (!isValidLatLng(a) || !isValidLatLng(b)) return null;
  const toRad = (d) => (d * Math.PI) / 180;
  const R = 6371000; // Earth radius in meters
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const x =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x)));
};

export const formatDistance = (meters) => {
  if (meters === null || meters === undefined) return null;
  if (meters < 1000) return `${meters} m`;
  return `${(meters / 1000).toFixed(1)} km`;
};

const queryNominatim = async (q) => {
  try {
    const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(q)}&format=json&limit=1&countrycodes=in`;
    const res = await fetch(url, {
      headers: { 'Accept-Language': 'en' },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (data?.[0]?.lat && data?.[0]?.lon) {
      return { lat: parseFloat(data[0].lat), lng: parseFloat(data[0].lon) };
    }
  } catch {
    // timeout or network error
  }
  return null;
};

/**
 * Geocode an address string via Nominatim with automatic progressive fallback
 * (strips business name / street if full query returns no hits).
 */
export const geocodeAddress = async (addressStr) => {
  if (!addressStr || addressStr.trim().length < 2) return null;
  const key = addressStr.trim().toLowerCase();
  if (geocodeCache.has(key)) return geocodeCache.get(key);

  let coords = await queryNominatim(addressStr);

  // Progressive fallback: drop leading parts (like restaurant name or flat no.)
  if (!coords) {
    const parts = addressStr
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean);
    for (let i = 1; i < parts.length; i++) {
      const subQuery = parts.slice(i).join(', ');
      if (subQuery.length < 3) break;
      coords = await queryNominatim(subQuery);
      if (coords) break;
    }
  }

  geocodeCache.set(key, coords);
  return coords;
};
