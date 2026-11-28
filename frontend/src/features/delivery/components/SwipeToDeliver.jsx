import { useState, useRef, useEffect, useCallback } from 'react';
import { FiChevronsRight, FiLock, FiCheck } from 'react-icons/fi';

/**
 * SwipeToDeliver — Left-to-right swipe slider for rider gate arrival & delivery confirmation.
 */
const SwipeToDeliver = ({
  label = 'Swipe right to confirm',
  onSwipeComplete,
  disabled = false,
  disabledReason = 'Locked',
  isLoading = false,
  variant = 'brand', // 'brand' | 'emerald'
}) => {
  const trackRef = useRef(null);
  const [dragX, setDragX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [completed, setCompleted] = useState(false);
  const startXRef = useRef(0);
  const maxDragRef = useRef(0);

  const THUMB_SIZE = 44;

  const getMaxDrag = useCallback(() => {
    if (!trackRef.current) return 200;
    return Math.max(trackRef.current.clientWidth - THUMB_SIZE - 8, 40);
  }, []);

  const handleStart = (clientX) => {
    if (disabled || isLoading || completed) return;
    maxDragRef.current = getMaxDrag();
    startXRef.current = clientX - dragX;
    setIsDragging(true);
  };

  const handleMove = useCallback(
    (clientX) => {
      if (!isDragging || disabled || isLoading) return;
      const next = Math.max(0, Math.min(clientX - startXRef.current, maxDragRef.current));
      setDragX(next);
    },
    [isDragging, disabled, isLoading]
  );

  const handleEnd = useCallback(() => {
    if (!isDragging) return;
    setIsDragging(false);
    const max = maxDragRef.current || getMaxDrag();
    if (dragX >= max * 0.82) {
      setDragX(max);
      setCompleted(true);
      if (onSwipeComplete) {
        Promise.resolve(onSwipeComplete()).finally(() => {
          setCompleted(false);
          setDragX(0);
        });
      }
    } else {
      setDragX(0);
    }
  }, [isDragging, dragX, getMaxDrag, onSwipeComplete]);

  useEffect(() => {
    if (!isDragging) return;
    const onMouseMove = (e) => handleMove(e.clientX);
    const onTouchMove = (e) => {
      if (e.touches[0]) handleMove(e.touches[0].clientX);
    };
    const onUp = () => handleEnd();

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onUp);
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('touchend', onUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onUp);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onUp);
    };
  }, [isDragging, handleMove, handleEnd]);

  const isEmerald = variant === 'emerald';
  const trackBg = disabled
    ? 'bg-surface-elevated border-border-subtle opacity-75 cursor-not-allowed'
    : isEmerald
      ? 'bg-emerald-500/15 border-emerald-500/40'
      : 'bg-brand/15 border-brand/40';

  const thumbBg = disabled
    ? 'bg-text-muted/40 text-text-muted'
    : isEmerald
      ? 'bg-emerald-600 text-white shadow-emerald-600/30'
      : 'bg-brand text-white shadow-brand/30';

  const fillBg = isEmerald ? 'bg-emerald-500/25' : 'bg-brand/25';

  return (
    <div
      ref={trackRef}
      className={`relative h-13 rounded-2xl border p-1 flex items-center select-none overflow-hidden transition-colors ${trackBg}`}
    >
      {/* Progress fill */}
      {!disabled && (
        <div
          className={`absolute inset-y-0 left-0 ${fillBg} transition-all ${isDragging ? 'duration-0' : 'duration-200'}`}
          style={{ width: dragX + THUMB_SIZE + 4 }}
        />
      )}

      {/* Label */}
      <span className="w-full text-center text-xs font-bold text-text-primary pointer-events-none px-12 truncate">
        {isLoading
          ? 'Updating...'
          : disabled
            ? disabledReason
            : completed
              ? 'Confirmed!'
              : label}
      </span>

      {/* Draggable Thumb */}
      <div
        onMouseDown={(e) => handleStart(e.clientX)}
        onTouchStart={(e) => e.touches[0] && handleStart(e.touches[0].clientX)}
        style={{
          width: THUMB_SIZE,
          height: THUMB_SIZE,
          transform: `translateX(${dragX}px)`,
        }}
        className={`absolute left-1 rounded-xl flex items-center justify-center shadow-md z-10 ${
          disabled ? 'cursor-not-allowed' : 'cursor-grab active:cursor-grabbing'
        } ${isDragging ? 'transition-none' : 'transition-transform duration-200'} ${thumbBg}`}
      >
        {disabled ? (
          <FiLock className="w-4 h-4" />
        ) : completed ? (
          <FiCheck className="w-5 h-5" />
        ) : (
          <FiChevronsRight className="w-5 h-5" />
        )}
      </div>
    </div>
  );
};

export default SwipeToDeliver;
