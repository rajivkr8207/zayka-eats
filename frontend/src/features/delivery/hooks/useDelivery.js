import { useState, useEffect, useCallback, useRef } from 'react';
import { deliveryService } from '../services/delivery.service.js';
import { toast } from 'react-toastify';

export const useDelivery = () => {
  const [profile, setProfile] = useState(null);
  const [isOnline, setIsOnline] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const lastLocationPingRef = useRef({ time: 0, lat: null, lng: null });

  const fetchProfile = useCallback(async () => {
    try {
      setIsLoading(true);
      const res = await deliveryService.getProfile();
      const data = res.data?.data?.deliveryPartner || res.data?.data?.partner || res.data?.data;
      setProfile(data);
      setIsOnline(Boolean(data?.isOnline));
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load delivery profile');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchProfile();
  }, [fetchProfile]);

  // Throttled GPS location beacon when online (min 60s interval, skips hidden tabs & unchanged coords)
  useEffect(() => {
    if (!isOnline) return;

    const sendLocation = () => {
      if (document.visibilityState === 'hidden') return;
      const now = Date.now();
      if (now - lastLocationPingRef.current.time < 12000) return;

      if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
          async (pos) => {
            const { latitude, longitude } = pos.coords;
            const prev = lastLocationPingRef.current;
            const movedEnough =
              prev.lat === null ||
              Math.abs(latitude - prev.lat) > 0.0001 ||
              Math.abs(longitude - prev.lng) > 0.0001;
            const stale = Date.now() - prev.time > 45000;

            if (!movedEnough && !stale) return;

            lastLocationPingRef.current = { time: Date.now(), lat: latitude, lng: longitude };
            try {
              await deliveryService.updateLocation(latitude, longitude);
            } catch {
              // Location beacon error
            }
          },
          () => {},
          { enableHighAccuracy: true, timeout: 8000, maximumAge: 10000 },
        );
      }
    };

    sendLocation();
    const timer = setInterval(sendLocation, 15000);
    return () => clearInterval(timer);
  }, [isOnline]);

  const toggleDuty = async () => {
    try {
      const nextStatus = !isOnline;
      await deliveryService.toggleOnline(nextStatus);
      setIsOnline(nextStatus);
      toast.success(nextStatus ? 'You are now ONLINE 🟢 Ready for orders' : 'You are now OFFLINE ⚪');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update duty status');
    }
  };

  return {
    profile,
    isOnline,
    isLoading,
    error,
    toggleDuty,
    refetch: fetchProfile,
  };
};

export default useDelivery;
