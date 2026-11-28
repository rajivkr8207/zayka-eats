import { useEffect, useState, useCallback, useRef } from 'react';
import { Link, useLocation } from 'react-router';
import { useSelector } from 'react-redux';
import { FiArrowRight, FiPackage, FiTruck } from 'react-icons/fi';
import { orderService } from '../services/order.service.js';
import { getSocket } from '../../../lib/socket.js';

const TERMINAL_STATUSES = new Set(['delivered', 'cancelled']);

const STATUS_LABELS = {
  pending: 'Order Pending',
  confirmed: 'Order Confirmed',
  preparing: 'Cooking Your Food',
  ready_for_pickup: 'Ready for Pickup',
  picked_up: 'Picked Up by Rider',
  out_for_delivery: 'Out for Delivery',
};

const ActiveOrderBar = () => {
  const { isAuthenticated, user } = useSelector((state) => state.auth);
  const location = useLocation();
  const [activeOrder, setActiveOrder] = useState(null);
  const lastFetchedRef = useRef(0);

  const isCustomer = user?.role === 'customer' || !user?.role;
  const isOrderDetailRoute = location.pathname.startsWith('/orders/');
  const isDashboardRoute =
    location.pathname.startsWith('/admin') ||
    location.pathname.startsWith('/owner') ||
    location.pathname.startsWith('/rider');

  const fetchLatestActiveOrder = useCallback(
    async ({ force = false } = {}) => {
      if (!isAuthenticated || !isCustomer) {
        setActiveOrder(null);
        return;
      }
      const now = Date.now();
      if (!force && now - lastFetchedRef.current < 10000) return;
      lastFetchedRef.current = now;

      try {
        const res = await orderService.getMyOrders({ limit: 5 });
        const orders = res.data?.data?.orders || [];
        const current = orders.find(
          (o) => !TERMINAL_STATUSES.has((o.orderStatus || o.status || '').toLowerCase()),
        );
        setActiveOrder(current || null);
      } catch {
        // silent
      }
    },
    [isAuthenticated, isCustomer],
  );

  useEffect(() => {
    fetchLatestActiveOrder();
  }, [fetchLatestActiveOrder, location.pathname]);

  useEffect(() => {
    if (!isAuthenticated || !isCustomer) return;

    const socket = getSocket();
    const handleOrderUpdate = () => fetchLatestActiveOrder({ force: true });

    if (socket) {
      socket.on('order:status_updated', handleOrderUpdate);
      socket.on('notification:new', handleOrderUpdate);
    }

    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        fetchLatestActiveOrder({ force: true });
      }
    }, 60000);
    return () => {
      clearInterval(timer);
      if (socket) {
        socket.off('order:status_updated', handleOrderUpdate);
        socket.off('notification:new', handleOrderUpdate);
      }
    };
  }, [isAuthenticated, isCustomer, fetchLatestActiveOrder]);

  if (!isAuthenticated || !isCustomer || !activeOrder || isOrderDetailRoute || isDashboardRoute) {
    return null;
  }

  const currentStatus = (activeOrder.orderStatus || activeOrder.status || 'pending').toLowerCase();
  const statusLabel = STATUS_LABELS[currentStatus] || currentStatus.replace(/_/g, ' ');
  const isRiderOnWay = currentStatus === 'out_for_delivery' || currentStatus === 'picked_up';

  return (
    <div className="fixed bottom-16 sm:bottom-5 left-3 right-3 sm:left-auto sm:right-6 sm:max-w-md z-40">
      <Link
        to={`/orders/${activeOrder._id}`}
        className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-surface/95 backdrop-blur-md border border-brand/50 shadow-2xl hover:border-brand transition-all group"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="relative w-10 h-10 rounded-xl bg-brand/15 text-brand flex items-center justify-center shrink-0">
            {isRiderOnWay ? <FiTruck className="w-5 h-5" /> : <FiPackage className="w-5 h-5" />}
            <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-emerald-500 animate-ping" />
            <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-emerald-500" />
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-xs font-black text-text-primary truncate">{statusLabel}</span>
              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-brand/10 text-brand shrink-0">
                #{activeOrder.orderNumber || activeOrder._id?.slice(-6)?.toUpperCase()}
              </span>
            </div>
            <p className="text-[11px] text-text-muted truncate">
              {activeOrder.restaurant?.name || 'Zayka Eats'} • ₹{activeOrder.totalAmount}
            </p>
          </div>
        </div>

        <span className="px-3 py-2 rounded-xl bg-brand group-hover:bg-brand-hover text-white text-xs font-bold flex items-center gap-1 shrink-0 shadow-sm transition-colors">
          View Order <FiArrowRight className="w-3.5 h-3.5" />
        </span>
      </Link>
    </div>
  );
};

export default ActiveOrderBar;
