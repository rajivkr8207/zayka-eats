import { useState, useEffect, useMemo } from 'react';
import { FiMapPin, FiPhone, FiTruck, FiNavigation, FiCheckCircle, FiAlertTriangle } from 'react-icons/fi';
import { toast } from 'react-toastify';
import DeliveryRouteMap from './DeliveryRouteMap.jsx';
import SwipeToDeliver from './SwipeToDeliver.jsx';
import { geocodeAddress, haversineMeters, formatDistance, isValidLatLng } from '../utils/geo.js';

const GATE_RADIUS_METERS = 100;

const TaskCard = ({
  task,
  onAccept,
  onComplete,
  onStatusUpdate,
  isUpdating,
  isAvailable = false,
  riderCoords = null,
}) => {
  const [customerCoords, setCustomerCoords] = useState(null);
  const [hasReachedGate, setHasReachedGate] = useState(() => {
    if (!task?._id) return false;
    try {
      return sessionStorage.getItem(`gate_reached_${task._id}`) === '1';
    } catch {
      return false;
    }
  });

  const {
    _id,
    orderNumber,
    restaurant,
    deliveryAddress,
    customer,
    user,
    totalAmount,
    status,
    orderStatus,
    deliveryPartner,
  } = task || {};

  const currentStatus = orderStatus || status || 'pending';
  const customerInfo = user || customer || {};
  const isAssignedToMe = Boolean(deliveryPartner);
  const isOutForDelivery = ['out_for_delivery', 'picked_up'].includes(currentStatus);

  // Resolve customer coordinates (DB GeoJSON [lng, lat] or Nominatim geocoding fallback)
  const customerAddressStr = useMemo(() => {
    if (!deliveryAddress) return '';
    return [
      deliveryAddress.addressLine1 || deliveryAddress.street,
      deliveryAddress.landmark,
      deliveryAddress.city,
      deliveryAddress.state,
      deliveryAddress.pincode || deliveryAddress.pinCode,
    ]
      .filter(Boolean)
      .join(', ');
  }, [deliveryAddress]);

  useEffect(() => {
    const dbCoords = deliveryAddress?.location?.coordinates;
    if (
      Array.isArray(dbCoords) &&
      dbCoords.length === 2 &&
      Number.isFinite(dbCoords[0]) &&
      Number.isFinite(dbCoords[1]) &&
      (dbCoords[0] !== 0 || dbCoords[1] !== 0)
    ) {
      setCustomerCoords({ lat: dbCoords[1], lng: dbCoords[0] });
      return;
    }
    if (!customerAddressStr) return;
    let cancelled = false;
    geocodeAddress(customerAddressStr).then((c) => {
      if (!cancelled && c) setCustomerCoords(c);
    });
    return () => {
      cancelled = true;
    };
  }, [deliveryAddress, customerAddressStr]);

  // Compute live distance in meters from rider GPS to customer gate
  const riderLatLng = useMemo(
    () =>
      riderCoords
        ? { lat: riderCoords.latitude, lng: riderCoords.longitude }
        : null,
    [riderCoords]
  );

  const distanceMeters = useMemo(() => {
    if (!isValidLatLng(riderLatLng) || !isValidLatLng(customerCoords)) return null;
    return haversineMeters(riderLatLng, customerCoords);
  }, [riderLatLng, customerCoords]);

  const isWithinGateRadius = distanceMeters !== null && distanceMeters <= GATE_RADIUS_METERS;

  const handleConfirmGateArrival = () => {
    if (!isWithinGateRadius) {
      toast.error(`You must be within ${GATE_RADIUS_METERS}m of the customer gate first!`);
      return;
    }
    setHasReachedGate(true);
    try {
      sessionStorage.setItem(`gate_reached_${_id}`, '1');
    } catch {
      // ignore storage errors
    }
    toast.success('Reached customer gate! Now swipe right to complete delivery.');
  };

  const handleSwipeCompleteDelivery = () => {
    if (!isWithinGateRadius) {
      toast.error(`You must be within ${GATE_RADIUS_METERS}m of the customer gate to deliver!`);
      return;
    }
    if (onComplete) {
      try {
        sessionStorage.removeItem(`gate_reached_${_id}`);
      } catch {
        // ignore
      }
      return onComplete(_id);
    }
  };

  if (!task) return null;

  return (
    <div className="p-6 rounded-3xl bg-surface border border-brand/50 hover:border-brand shadow-xl space-y-4 transition-all">
      <div className="flex items-center justify-between pb-3 border-b border-border-subtle">
        <div className="flex items-center gap-2">
          <div className="p-2.5 rounded-xl bg-brand/10 text-brand">
            <FiTruck className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-black text-text-primary">
              Delivery #{orderNumber || _id?.slice(-8)?.toUpperCase()}
            </h3>
            <span className="text-[11px] text-brand font-bold uppercase tracking-wider">
              {currentStatus.replace(/_/g, ' ')}
            </span>
          </div>
        </div>

        <span className="text-base font-black text-text-primary">₹{totalAmount}</span>
      </div>

      {/* Pickup from Restaurant */}
      <div className="p-3.5 rounded-2xl bg-surface-elevated border border-border-subtle space-y-1">
        <span className="text-[10px] font-black uppercase text-brand tracking-wider">
          Pickup Location
        </span>
        <h4 className="text-xs font-bold text-text-primary">{restaurant?.name || 'Restaurant'}</h4>
        <p className="text-[11px] text-text-muted flex items-center gap-1">
          <FiMapPin className="w-3 h-3 text-brand shrink-0" />
          <span>
            {typeof restaurant?.address === 'string'
              ? restaurant.address
              : restaurant?.address?.addressLine1 || restaurant?.address?.city || restaurant?.city || 'Address'}
          </span>
        </p>
      </div>

      {/* Drop to Customer */}
      <div className="p-3.5 rounded-2xl bg-surface-elevated border border-border-subtle space-y-1">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-black uppercase text-emerald-500 tracking-wider">
            Customer Drop
          </span>
          {customerInfo.mobile && (
            <a
              href={`tel:${customerInfo.mobile}`}
              className="text-[11px] text-brand font-bold flex items-center gap-1 hover:underline"
            >
              <FiPhone className="w-3 h-3" /> Call {customerInfo.mobile}
            </a>
          )}
        </div>
        <h4 className="text-xs font-bold text-text-primary">{customerInfo.fullName || 'Customer'}</h4>
        <p className="text-[11px] text-text-muted flex items-center gap-1">
          <FiMapPin className="w-3 h-3 text-emerald-500 shrink-0" />
          <span>
            {deliveryAddress?.addressLine1 || ''}
            {deliveryAddress?.city ? `, ${deliveryAddress.city}` : ''}
            {deliveryAddress?.pincode || deliveryAddress?.pinCode
              ? ` - ${deliveryAddress.pincode || deliveryAddress.pinCode}`
              : ''}
          </span>
        </p>
      </div>

      {/* Route & Turn-by-turn Map */}
      <DeliveryRouteMap
        restaurant={restaurant}
        deliveryAddress={deliveryAddress}
        riderCoords={riderCoords}
        orderStatus={currentStatus}
        defaultExpanded={!isAvailable}
      />

      {/* Gate Proximity Status (when out for delivery) */}
      {!isAvailable && isAssignedToMe && isOutForDelivery && (
        <div
          className={`p-3 rounded-2xl border text-xs flex items-center justify-between gap-2 ${
            isWithinGateRadius
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-500'
              : 'bg-amber-500/10 border-amber-500/30 text-amber-500'
          }`}
        >
          <div className="flex items-center gap-2 font-bold">
            {isWithinGateRadius ? (
              <FiCheckCircle className="w-4 h-4 shrink-0" />
            ) : (
              <FiAlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span>
              {distanceMeters === null
                ? 'Checking GPS distance to customer gate...'
                : isWithinGateRadius
                  ? `At Customer Gate (${formatDistance(distanceMeters)} away)`
                  : `Reach within 100m of gate (${formatDistance(distanceMeters)} away)`}
            </span>
          </div>
          {hasReachedGate && (
            <span className="px-2 py-0.5 rounded-full bg-emerald-500 text-white text-[10px] font-black">
              GATE REACHED
            </span>
          )}
        </div>
      )}

      {/* Action button / Swipe-to-Deliver */}
      <div className="pt-2">
        {isAvailable || !isAssignedToMe ? (
          <button
            onClick={() => onAccept && onAccept(_id)}
            disabled={isUpdating}
            className="w-full py-3 rounded-xl bg-brand hover:bg-brand-hover text-white text-xs font-bold shadow-md transition-all disabled:opacity-50 cursor-pointer flex items-center justify-center gap-1.5"
          >
            <FiNavigation className="w-4 h-4" />
            {isUpdating ? 'Accepting...' : 'Accept Delivery Task'}
          </button>
        ) : !isOutForDelivery ? (
          <SwipeToDeliver
            label="Swipe right: Pick Up & Start Delivery"
            onSwipeComplete={() =>
              onStatusUpdate ? onStatusUpdate(_id, 'out_for_delivery') : onComplete(_id)
            }
            isLoading={isUpdating}
            variant="brand"
          />
        ) : !hasReachedGate ? (
          <SwipeToDeliver
            label="Swipe right: Reached Customer Gate"
            onSwipeComplete={handleConfirmGateArrival}
            disabled={!isWithinGateRadius}
            disabledReason={
              distanceMeters === null
                ? 'Enable GPS to unlock gate arrival'
                : `Reach within 100m of gate (${formatDistance(distanceMeters)} away)`
            }
            variant="brand"
          />
        ) : (
          <SwipeToDeliver
            label="Swipe right to Give Delivery"
            onSwipeComplete={handleSwipeCompleteDelivery}
            disabled={!isWithinGateRadius}
            disabledReason={
              distanceMeters === null
                ? 'Enable GPS to complete delivery'
                : `Move within 100m of gate (${formatDistance(distanceMeters)} away)`
            }
            isLoading={isUpdating}
            variant="emerald"
          />
        )}
      </div>
    </div>
  );
};

export default TaskCard;
