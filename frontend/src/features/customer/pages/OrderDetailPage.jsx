import { useEffect, useState, Suspense, lazy } from 'react';
import { useParams, Link } from 'react-router';
import {
  FiArrowLeft,
  FiMapPin,
  FiPhone,
  FiXCircle,
  FiTruck,
} from 'react-icons/fi';
import { useOrder } from '../../order/hooks/useOrder.js';
import OrderTimeline from '../../order/components/OrderTimeline.jsx';
import OrderStatusBadge from '../../order/components/OrderStatusBadge.jsx';
import { toast } from 'react-toastify';
import { getSocket } from '../../../lib/socket.js';

// Lazy-load map (Leaflet is heavy — keep initial bundle lean)
const LiveTrackingMap = lazy(
  () => import('../../delivery/components/LiveTrackingMap.jsx')
);

const OrderDetailPage = () => {
  const { orderId } = useParams();
  const { currentOrder, fetchOrderById, cancel, isLoading, error } = useOrder();
  const [isCancelling, setIsCancelling] = useState(false);
  const [riderLocation, setRiderLocation] = useState(null);

  useEffect(() => {
    if (orderId) {
      fetchOrderById(orderId).catch(() => {});
    }
  }, [orderId, fetchOrderById]);

  useEffect(() => {
    if (!orderId) return;
    const socket = getSocket();
    const handleStatusUpdate = (payload) => {
      if (!payload?.orderId || payload.orderId === orderId) {
        fetchOrderById(orderId).catch(() => {});
      }
    };
    const handleRiderLocation = (payload) => {
      if (payload?.orderId === orderId && payload.latitude && payload.longitude) {
        setRiderLocation({
          latitude: payload.latitude,
          longitude: payload.longitude,
          updatedAt: payload.updatedAt,
        });
      }
    };
    if (socket) {
      socket.on('order:status_updated', handleStatusUpdate);
      socket.on('rider:location_updated', handleRiderLocation);
    }
    return () => {
      if (socket) {
        socket.off('order:status_updated', handleStatusUpdate);
        socket.off('rider:location_updated', handleRiderLocation);
      }
    };
  }, [orderId, fetchOrderById]);

  if (isLoading) {
    return (
      <div className="max-w-2xl mx-auto space-y-6 animate-pulse">
        <div className="h-40 bg-surface rounded-3xl" />
        <div className="h-64 bg-surface rounded-3xl" />
      </div>
    );
  }

  if (!currentOrder) {
    return (
      <div className="max-w-md mx-auto my-12 p-8 rounded-3xl bg-surface border border-border-strong text-center space-y-3">
        <h2 className="text-lg font-bold text-text-primary">
          {error ? 'Unable to Load Order' : 'Order Not Found'}
        </h2>
        {error && <p className="text-xs text-text-muted">{error}</p>}
        <Link to="/orders" className="text-xs text-brand font-bold hover:underline inline-block">
          Back to My Orders
        </Link>
      </div>
    );
  }

  const {
    _id,
    orderNumber,
    restaurant,
    items = [],
    deliveryAddress,
    deliveryPartner,
    orderStatus,
    status: _status,
    totalAmount,
    subtotal,
    deliveryFee = 30,
    tax: _tax = 0,
    discount = 0,
    createdAt,
  } = currentOrder;

  const status = orderStatus || _status;
  const canCancel = ['pending', 'confirmed'].includes(status?.toLowerCase());
  const effectiveRiderLocation = riderLocation || currentOrder?.riderLocation || null;

  const handleCancel = async () => {
    const reason = window.prompt('Please provide a reason for cancelling:');
    if (!reason) return;
    try {
      setIsCancelling(true);
      await cancel(_id, reason);
      toast.success('Order cancelled successfully');
      fetchOrderById(_id);
    } catch {
      toast.error('Failed to cancel order');
    } finally {
      setIsCancelling(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <Link
          to="/orders"
          className="inline-flex items-center gap-1.5 text-xs text-text-muted hover:text-text-primary font-medium"
        >
          <FiArrowLeft className="w-4 h-4" /> Back to Orders
        </Link>
        <OrderStatusBadge status={status} />
      </div>

      {/* Main Order Card */}
      <div className="p-6 sm:p-8 rounded-3xl bg-surface border border-border-strong shadow-xl space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-border-subtle">
          <div>
            <h1 className="text-xl font-black text-text-primary">
              Order #{orderNumber || _id?.slice(-8)?.toUpperCase()}
            </h1>
            <p className="text-xs text-text-muted mt-0.5">
              From <strong className="text-text-primary">{restaurant?.name || 'Restaurant'}</strong>
            </p>
          </div>
          <div className="text-xs text-text-muted sm:text-right">
            {createdAt ? new Date(createdAt).toLocaleString('en-IN') : ''}
          </div>
        </div>

        {/* Live Timeline */}
        <div className="space-y-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-text-secondary">
            Live Delivery Status
          </h3>
          <OrderTimeline status={status} />
        </div>

        {/* Delivery Partner Details (if assigned) */}
        {deliveryPartner && (
          <div className="p-4 rounded-2xl bg-surface-elevated border border-border-subtle space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-purple-500/10 text-purple-500">
                  <FiTruck className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-xs font-bold text-text-primary">
                    {deliveryPartner.fullName || 'Delivery Partner'}
                  </p>
                  <p className="text-[11px] text-text-muted">Assigned Delivery Hero 🛵</p>
                </div>
              </div>
              {deliveryPartner.mobile && (
                <a
                  href={`tel:${deliveryPartner.mobile}`}
                  className="p-2 rounded-xl bg-brand text-white text-xs font-bold flex items-center gap-1 shadow-sm"
                >
                  <FiPhone className="w-3.5 h-3.5" /> Call
                </a>
              )}
            </div>
            {effectiveRiderLocation && (
              <p className="text-[11px] text-emerald-500 font-semibold flex items-center gap-1.5 pt-1 border-t border-border-subtle">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping inline-block" />
                Rider GPS active — live route &amp; ETA on map below
              </p>
            )}
          </div>
        )}

        {/* ── Live Tracking Map ── */}
        {(() => {
          const isTrackable = !['pending', 'cancelled'].includes(status?.toLowerCase());
          const restCoords = restaurant?.location?.coordinates?.length === 2
            ? { lat: restaurant.location.coordinates[1], lng: restaurant.location.coordinates[0] }
            : null;
          const custCoords = deliveryAddress?.location?.coordinates?.length === 2
            ? { lat: deliveryAddress.location.coordinates[1], lng: deliveryAddress.location.coordinates[0] }
            : null;
          if (!isTrackable || (!restCoords && !custCoords && !restaurant && !deliveryAddress)) return null;
          const restAddr = [
            restaurant?.name,
            typeof restaurant?.address === 'string' ? restaurant.address : restaurant?.address?.addressLine1,
            restaurant?.city,
            restaurant?.state,
            restaurant?.pincode,
          ].filter(Boolean).join(', ');
          const custAddr = [
            deliveryAddress?.addressLine1 || deliveryAddress?.street,
            deliveryAddress?.city,
            deliveryAddress?.state,
            deliveryAddress?.pincode || deliveryAddress?.pinCode,
          ].filter(Boolean).join(', ');
          return (
            <div className="rounded-2xl overflow-hidden border border-border-subtle" style={{ height: 300 }}>
              <Suspense
                fallback={
                  <div className="flex items-center justify-center h-full bg-surface-elevated text-text-muted text-xs">
                    Loading map…
                  </div>
                }
              >
                <LiveTrackingMap
                  restaurantCoords={restCoords}
                  customerCoords={custCoords}
                  riderCoords={effectiveRiderLocation}
                  isRiderAssigned={Boolean(deliveryPartner)}
                  orderStatus={status}
                  height="300px"
                  restaurantAddress={restAddr}
                  customerAddress={custAddr}
                />
              </Suspense>
            </div>
          );
        })()}

        {/* Ordered Items List */}
        <div className="space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-text-secondary">
            Ordered Items
          </h3>
          <div className="divide-y divide-border-subtle">
            {items.map((item, idx) => (
              <div key={idx} className="py-2.5 flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <span className="w-6 h-6 rounded-lg bg-surface-elevated flex items-center justify-center font-bold text-text-muted text-[11px]">
                    {item.quantity}x
                  </span>
                  <span className="font-semibold text-text-primary">{item.name}</span>
                </div>
                <span className="font-bold text-text-primary">
                  ₹{Number(item.price) * Number(item.quantity)}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Delivery Address */}
        {deliveryAddress && (
          <div className="p-4 rounded-2xl bg-surface-elevated border border-border-subtle space-y-1">
            <div className="flex items-center gap-1.5 text-xs font-bold text-text-primary">
              <FiMapPin className="text-brand w-3.5 h-3.5" /> Delivery Address
            </div>
            <p className="text-xs text-text-secondary">
              {deliveryAddress.addressLine1 || deliveryAddress.street}, {deliveryAddress.city} -{' '}
              {deliveryAddress.pincode || deliveryAddress.pinCode}
            </p>
          </div>
        )}

        {/* Bill Breakdown */}
        <div className="space-y-2 pt-3 border-t border-border-subtle text-xs">
          <div className="flex justify-between text-text-secondary">
            <span>Item Subtotal</span>
            <span>₹{subtotal || totalAmount - deliveryFee}</span>
          </div>
          <div className="flex justify-between text-text-secondary">
            <span>Delivery Fee</span>
            <span>₹{deliveryFee}</span>
          </div>
          {discount > 0 && (
            <div className="flex justify-between text-emerald-500 font-semibold">
              <span>Coupon Discount</span>
              <span>-₹{discount}</span>
            </div>
          )}
          <div className="flex justify-between text-sm font-extrabold text-text-primary pt-2 border-t border-border-subtle">
            <span>Total Paid</span>
            <span>₹{totalAmount}</span>
          </div>
        </div>

        {/* Cancel Action (if eligible) */}
        {canCancel && (
          <div className="pt-2">
            <button
              onClick={handleCancel}
              disabled={isCancelling}
              className="w-full py-2.5 rounded-xl border border-rose-500/40 text-rose-500 hover:bg-rose-500/10 text-xs font-bold transition-all disabled:opacity-50 cursor-pointer flex items-center justify-center gap-1.5"
            >
              <FiXCircle className="w-4 h-4" />
              {isCancelling ? 'Cancelling...' : 'Cancel Order'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default OrderDetailPage;
