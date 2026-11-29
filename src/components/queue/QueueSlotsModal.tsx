import { useState, useEffect, useRef, useMemo, useCallback, memo, type PointerEvent } from 'react';
import { toast } from 'sonner';
import { QueueMetaInfo, QueueUserInfo } from '@/types';
import {
  Trash,
  X,
  ShareNetwork,
  CalendarBlank,
  ArrowsLeftRight,
  UserPlus,
  PencilSimple,
  ArrowRight,
  Check,
} from '@phosphor-icons/react';
import {
  Drawer,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
  DrawerDescription,
  DrawerFooter,
  DrawerClose,
} from '@/components/ui/drawer';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { RetryBanner } from '@/components/ui/retry-banner';
import { haptic } from '@/lib/telegram';
import { triggerActionSprite } from '@/lib/actionSprites';
import type { QueueShareDetails } from '@/lib/deepLink';
import { useUserStore } from '@/store/userStore';
import { DEFAULT_ACCENT_HEX, hexToHsl, normalizeAccentHex, usePreferencesStore } from '@/store/preferencesStore';
import {
  useQueuesList,
  useQueueDetail,
  useIsTelegramAdmin,
  useMyPosition,
  useJoinQueueMutation,
  useFriendReservationMutation,
  useSetSelfCheckMutation,
  useLeaveQueueMutation,
  useMoveQueuePositionMutation,
  useCuratorDeleteQueueMutation,
  useCuratorKickMutation,
  useUpdateAutoDeleteMutation,
} from '@/hooks/useQueueApi';
import { useRoomSubscription } from '@/providers/WebSocketProvider';
import { DirectSwapDrawer } from '@/components/queue/DirectSwapDrawer';
import { SlotAvatar } from '@/components/ui/SlotAvatar';
import { formatAutoDeleteTime, formatQueueDate, parseMskIso } from '@/lib/dateUtils';
import { GoogleCalendarTimeDrawer } from '@/components/queue/GoogleCalendarTimeDrawer';
import { QueuePinButton } from '@/components/queue/QueuePinButton';
import { EditQueueDetailsDrawer } from '@/components/queue/EditQueueDetailsDrawer';
import { QueueFriendPopover } from '@/components/queue/QueueFriendPopover';

const headerActionClassName = 'h-8 w-8 shrink-0 rounded-xl p-0 text-muted-foreground hover:bg-transparent [@media(hover:hover)]:hover:text-foreground focus-visible:text-foreground';
const SELF_DOUBLE_TAP_MS = 450;

// ── Memoized Slot Button to avoid re-rendering all 30 on every state change ──
interface SlotButtonProps {
  pos: number;
  isFree: boolean;
  isMe: boolean;
  isHighlighted: boolean;
  name: string | null;
  tgId: number | null;
  photoUrl: string | null;
  checkColor: string | null;
  canAnimateCheck: boolean;
  userName: string | undefined;
  selected: boolean;
  onLongPress?: (pos: number, anchor: HTMLButtonElement) => void;
  onSlotClick: (pos: number, isFree: boolean, tgId: number | null, name: string | null) => void;
}

const SlotButton = memo(function SlotButton({
  pos,
  isFree,
  isMe,
  isHighlighted,
  name,
  tgId,
  photoUrl,
  checkColor,
  canAnimateCheck,
  userName,
  selected,
  onLongPress,
  onSlotClick,
}: SlotButtonProps) {
  const timer = useRef<number>();
  const start = useRef<{ x: number; y: number }>();
  const suppressClick = useRef(false);
  const checkRef = useRef<HTMLSpanElement>(null);
  const prevCheckColorRef = useRef<string | null>(checkColor);
  const exitTimerRef = useRef<number>();
  const [checkAnim, setCheckAnim] = useState<'idle' | 'enter' | 'exit'>('idle');
  const [renderedCheckColor, setRenderedCheckColor] = useState<string | null>(checkColor);

  useEffect(() => {
    return () => window.clearTimeout(exitTimerRef.current);
  }, []);

  useEffect(() => {
    const prevColor = prevCheckColorRef.current;
    prevCheckColorRef.current = checkColor;
    window.clearTimeout(exitTimerRef.current);

    if (checkColor) {
      setRenderedCheckColor(checkColor);
      if (canAnimateCheck && !prevColor) {
        setCheckAnim('enter');
        if (isMe && checkRef.current) {
          triggerActionSprite('self-check', checkRef.current, { color: checkColor });
        }
      } else {
        setCheckAnim('idle');
      }
      return;
    }

    if (canAnimateCheck && prevColor) {
      setRenderedCheckColor(prevColor);
      setCheckAnim('exit');
      if (isMe && checkRef.current) {
        triggerActionSprite('self-uncheck', checkRef.current, { color: prevColor });
      }
      exitTimerRef.current = window.setTimeout(() => {
        setRenderedCheckColor(null);
        setCheckAnim('idle');
      }, 240);
    } else {
      setRenderedCheckColor(null);
      setCheckAnim('idle');
    }
  }, [checkColor, canAnimateCheck, isMe]);
  const stopPress = useCallback(() => {
    window.clearTimeout(timer.current);
    start.current = undefined;
  }, []);
  useEffect(() => stopPress, [stopPress, onLongPress]);

  const startPress = (event: PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0 || !event.isPrimary) return;
    stopPress();
    suppressClick.current = false;
    if (!onLongPress) return;
    const anchor = event.currentTarget;
    start.current = { x: event.clientX, y: event.clientY };
    timer.current = window.setTimeout(() => {
      suppressClick.current = true;
      onLongPress(pos, anchor);
    }, 450);
  };

  let bgClass = 'bg-secondary text-muted-foreground';
  if (isMe || selected) {
    bgClass = 'bg-primary text-primary-foreground font-semibold';
  } else if (!isFree) {
    bgClass = 'bg-card text-foreground font-medium';
  }
  const highlightClass = isHighlighted && isMe ? 'duration-300 animate-slot-me-highlight' : 'duration-100';
  const tapClass = isMe ? 'touch-manipulation' : 'touch-pan-y active:scale-95';

  return (
    <button
      type="button"
      data-vaul-no-drag
      aria-haspopup={onLongPress ? 'dialog' : undefined}
      aria-expanded={onLongPress ? selected : undefined}
      onPointerDown={startPress}
      onPointerMove={(event) => {
        const origin = start.current;
        if (origin && Math.hypot(event.clientX - origin.x, event.clientY - origin.y) > 9) stopPress();
      }}
      onPointerUp={stopPress}
      onPointerCancel={stopPress}
      onPointerLeave={stopPress}
      onContextMenu={(event) => {
        event.preventDefault();
      }}
      onKeyDown={(event) => {
        if (onLongPress && (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10'))) {
          event.preventDefault();
          onLongPress(pos, event.currentTarget);
        }
      }}
      onClick={(event) => {
        if (event.detail > 0 && suppressClick.current) {
          suppressClick.current = false;
          return;
        }
        onSlotClick(pos, isFree, tgId, name);
      }}
      className={`flex flex-col items-center justify-between p-2 rounded-2xl h-[66px] text-center select-none [-webkit-touch-callout:none] transition-colors ${tapClass} ${highlightClass} ${bgClass} ${selected ? 'motion-safe:animate-[friend-slot-wiggle_0.95s_ease-in-out_infinite]' : ''}`}
    >
      <span className="text-xs font-bold leading-none">
        {pos}
      </span>

      {!isFree ? (
        <div className="relative">
          <SlotAvatar
            photoUrl={photoUrl}
            name={isMe ? userName : name}
            isMe={isMe}
            className={isMe || selected ? '!bg-white/20 !text-white' : ''}
          />
          {renderedCheckColor && (
            <span
              ref={checkRef}
              role="img"
              aria-label="Галочка участника"
              style={{ color: renderedCheckColor }}
              className={`pointer-events-none absolute -bottom-0.5 -right-2 flex size-3.5 items-center justify-center rounded-full ${hexToHsl(renderedCheckColor).isLight ? 'bg-neutral-900' : 'bg-white'} ${checkAnim === 'enter' ? 'animate-self-check-pop' : checkAnim === 'exit' ? 'animate-self-check-pop-out' : ''}`}
            >
              <Check
                size={10}
                weight="bold"
                aria-hidden="true"
                className={checkAnim === 'enter' ? 'animate-self-check-icon' : undefined}
              />
            </span>
          )}
        </div>
      ) : (
        <div className="w-5 h-5 shrink-0" />
      )}

      <span className="text-[10px] truncate max-w-full opacity-85 font-medium leading-tight">
        {isMe
          ? 'Вы'
          : isFree
            ? 'Свободно'
            : name?.split(' ')[0]}
      </span>
    </button>
  );
});

interface FriendMenu {
  subject: string;
  position: number;
  anchor: HTMLButtonElement;
  reservation?: { tgId: number; id: string };
}

interface QueueSlotsModalProps {
  subject: string | null;
  isOpen: boolean;
  onClose: () => void;
  onRequestSwap: (targetPos: number, candidateName: string) => void;
  onShare: (queue: QueueShareDetails) => void;
  initialMeta?: QueueMetaInfo;
}

export function QueueSlotsModal({
  subject,
  isOpen,
  onClose,
  onRequestSwap,
  onShare,
  initialMeta,
}: QueueSlotsModalProps) {
  const { user } = useUserStore();
  const [selectedSlotForKick, setSelectedSlotForKick] = useState<{
    pos: number;
    tgId: number;
    name: string;
  } | null>(null);

  const [deleteQueueSubject, setDeleteQueueSubject] = useState<string | null>(null);
  const [deleteInputText, setDeleteInputText] = useState('');
  const [isDirectSwapOpen, setIsDirectSwapOpen] = useState(false);
  const [targetMovePosition, setTargetMovePosition] = useState<number | null>(null);
  const [isMoveDrawerOpen, setIsMoveDrawerOpen] = useState(false);
  const [friendMenu, setFriendMenu] = useState<FriendMenu | null>(null);
  const lastSelfTap = useRef<{ position: number; at: number } | null>(null);
  const dismissFriendMenu = useCallback(() => setFriendMenu(null), []);

  useRoomSubscription(isOpen && subject ? subject : null);

  const { data: queuesData } = useQueuesList();
  const foundQueue = queuesData?.queues?.find((q) => q.subject === subject);
  const userKnownPos =
    foundQueue?.my_position !== undefined && foundQueue?.my_position !== null
      ? foundQueue.my_position
      : (initialMeta?.my_position ?? null);

  const currentMeta = foundQueue
    ? {
        ...initialMeta,
        ...foundQueue,
        my_position: userKnownPos,
      }
    : initialMeta;

  const {
    data: queueData,
    isError: isErrorQueue,
    refetch: refetchQueue,
  } = useQueueDetail(isOpen ? subject : null);
  const { data: myPosData } = useMyPosition(isOpen ? subject : null, user?.tg_id);

  // Immediately refetch freshest queue details on open
  useEffect(() => {
    if (isOpen && subject) {
      refetchQueue();
    }
  }, [isOpen, subject, refetchQueue]);

  // Auto-close modal ONLY if queue existed while open and was subsequently deleted
  const hasLoadedInitialMeta = useRef(false);
  const [highlightedSlots, setHighlightedSlots] = useState<Set<number>>(() => new Set());
  const highlightTimersRef = useRef<Map<number, number>>(new Map());
  const pendingHighlightPosRef = useRef<number | null>(null);

  const clearAllHighlights = useCallback(() => {
    for (const timerId of highlightTimersRef.current.values()) {
      window.clearTimeout(timerId);
    }
    highlightTimersRef.current.clear();
    setHighlightedSlots(new Set());
  }, []);

  const triggerSlotHighlight = useCallback((pos: number) => {
    const existingTimer = highlightTimersRef.current.get(pos);
    if (existingTimer !== undefined) {
      window.clearTimeout(existingTimer);
    }
    setHighlightedSlots((prev) => {
      if (prev.has(pos)) return prev;
      const next = new Set(prev);
      next.add(pos);
      return next;
    });
    const timerId = window.setTimeout(() => {
      highlightTimersRef.current.delete(pos);
      setHighlightedSlots((prev) => {
        if (!prev.has(pos)) return prev;
        const next = new Set(prev);
        next.delete(pos);
        return next;
      });
    }, 900);
    highlightTimersRef.current.set(pos, timerId);
  }, []);

  useEffect(() => {
    return () => {
      for (const timerId of highlightTimersRef.current.values()) {
        window.clearTimeout(timerId);
      }
      highlightTimersRef.current.clear();
    };
  }, []);

  useEffect(() => {
    if (isOpen && currentMeta) {
      hasLoadedInitialMeta.current = true;
    }
  }, [isOpen, currentMeta]);

  useEffect(() => {
    if (!isOpen) {
      hasLoadedInitialMeta.current = false;
      lastSelfTap.current = null;
      setDeleteQueueSubject(null);
      setDeleteInputText('');
      setIsMoveDrawerOpen(false);
      setTargetMovePosition(null);
      pendingHighlightPosRef.current = null;
      clearAllHighlights();
    }
  }, [isOpen, clearAllHighlights]);

  useEffect(() => {
    lastSelfTap.current = null;
    pendingHighlightPosRef.current = null;
    clearAllHighlights();
  }, [subject, clearAllHighlights]);

  useEffect(() => {
    if (
      isOpen &&
      subject &&
      hasLoadedInitialMeta.current &&
      queuesData?.queues &&
      !currentMeta
    ) {
      toast.info('Очередь удалена', { id: 'queue_deleted' });
      onClose();
    }
  }, [isOpen, subject, queuesData, currentMeta, onClose]);

  const joinMutation = useJoinQueueMutation();
  const { mutate: joinQueue } = joinMutation;
  const friendMutation = useFriendReservationMutation();
  const { mutate: setSelfCheck, isPending: isSelfCheckPending } = useSetSelfCheckMutation();
  const leaveMutation = useLeaveQueueMutation();
  const moveMutation = useMoveQueuePositionMutation();
  const deleteMutation = useCuratorDeleteQueueMutation();
  const kickMutation = useCuratorKickMutation();
  const updateAutoDeleteMutation = useUpdateAutoDeleteMutation();

  const [isAutoDeleteDrawerOpen, setIsAutoDeleteDrawerOpen] = useState(false);
  const [isDetailsDrawerOpen, setIsDetailsDrawerOpen] = useState(false);
  const [settledSubject, setSettledSubject] = useState<string | null>(null);

  const queueDetails = queueData?.subject === subject ? queueData : undefined;
  const canAnimateCheck = Boolean(isOpen && subject && queueDetails && settledSubject === subject);

  useEffect(() => {
    if (!isOpen || !subject) {
      setSettledSubject(null);
      return;
    }
    if (queueDetails && settledSubject !== subject) {
      setSettledSubject(subject);
    }
  }, [isOpen, subject, queueDetails, settledSubject]);

  const isCreator = user?.tg_id
    ? currentMeta?.created_by_tg_id === user.tg_id
    : false;
  const isAdmin = useIsTelegramAdmin(isOpen && !isCreator ? user?.tg_id : undefined);
  const canManageQueue = isCreator || (isAdmin && Boolean(currentMeta || queueDetails));
  const isDeleteDrawerOpen = isOpen && canManageQueue && subject !== null && deleteQueueSubject === subject;

  const mySlotInQueue = useMemo(() => {
    if (!queueDetails?.queue || !user?.tg_id) return null;
    return (
      queueDetails.queue.find(
        (s) => !s.is_free && Number(s.tg_id) === Number(user.tg_id)
      ) ?? null
    );
  }, [queueDetails?.queue, user?.tg_id]);

  const myPosition = queueDetails
    ? (mySlotInQueue ? mySlotInQueue.position : null)
    : (myPosData?.position ?? (foundQueue?.my_position ?? initialMeta?.my_position ?? null));
  const totalPositions =
    queueData?.total_positions || currentMeta?.total_positions || 30;

  const friendQueue = queueData?.subject === subject ? queueData : undefined;
  const activeFriend = user && friendQueue?.queue.find((slot) => slot.reserved_by_tg_id === user.tg_id);
  const canReserve = Boolean(myPosition && friendQueue && !friendQueue.is_paused && !activeFriend);
  const occupiedUserIds = useMemo(() => {
    const ids = new Set<number>();
    for (const slot of friendQueue?.queue ?? []) {
      if (!slot.is_free && slot.tg_id) ids.add(slot.tg_id);
    }
    return ids;
  }, [friendQueue]);

  const openFriendMenu = useCallback((position: number, anchor: HTMLButtonElement) => {
    if (!subject || friendMutation.isPending) return;
    if (activeFriend?.position === position && activeFriend.tg_id && activeFriend.friend_reservation_id) {
      haptic.light();
      setFriendMenu({ subject, position, anchor, reservation: { tgId: activeFriend.tg_id, id: activeFriend.friend_reservation_id } });
    } else if (canReserve && friendQueue?.queue.some((slot) => slot.position === position && slot.is_free)) {
      haptic.light();
      setFriendMenu({ subject, position, anchor });
    }
  }, [subject, activeFriend, canReserve, friendQueue, friendMutation.isPending]);

  const friendMenuSlot = friendQueue?.queue.find((slot) => slot.position === friendMenu?.position);
  const showFriendMenu = Boolean(isOpen && friendMenu && friendMenu.subject === subject && (
    friendMenu.reservation
      ? activeFriend?.friend_reservation_id === friendMenu.reservation.id && activeFriend.position === friendMenu.position
      : canReserve && friendMenuSlot?.is_free
  ));
  useEffect(() => {
    if (friendMenu && !showFriendMenu) dismissFriendMenu();
  }, [friendMenu, showFriendMenu, dismissFriendMenu]);

  // First available free slot
  const firstFreeSlot = queueDetails?.queue?.find((s) => s.is_free)?.position || 1;

  const handleSlotClick = useCallback(
    (
      slotPos: number,
      isFree: boolean,
      slotUserId?: number | null,
      name?: string | null,
    ) => {
      if (subject && slotPos === myPosition) {
        const now = performance.now();
        const previous = lastSelfTap.current;
        if (previous?.position === slotPos && now - previous.at <= SELF_DOUBLE_TAP_MS) {
          lastSelfTap.current = null;
          if (!isSelfCheckPending && mySlotInQueue) {
            haptic.light();
            const { accentMode, customColor } = usePreferencesStore.getState();
            const color = accentMode === 'custom' ? normalizeAccentHex(customColor) ?? DEFAULT_ACCENT_HEX : DEFAULT_ACCENT_HEX;
            setSelfCheck({ subject, color: mySlotInQueue.self_check_color ? null : color });
          }
        } else {
          lastSelfTap.current = { position: slotPos, at: now };
        }
        return;
      }

      lastSelfTap.current = null;
      haptic.selection();

      // 1. Join free slot
      if (isFree && !myPosition && user?.tg_id && subject) {
        pendingHighlightPosRef.current = slotPos;
        joinQueue(
          {
            subject,
            data: { tg_id: user.tg_id, position: slotPos },
          },
          {
            onError: () => {
              if (pendingHighlightPosRef.current === slotPos) {
                pendingHighlightPosRef.current = null;
              }
            },
          },
        );
        return;
      }

      // 2. Click on free slot while enrolled -> open Move confirmation drawer
      if (isFree && myPosition) {
        haptic.selection();
        setTargetMovePosition(slotPos);
        setIsMoveDrawerOpen(true);
        return;
      }

      // 3. Creator kick
      if (isCreator && !isFree && slotUserId && Number(slotUserId) !== Number(user?.tg_id)) {
        setSelectedSlotForKick({
          pos: slotPos,
          tgId: slotUserId,
          name: name || `ID ${slotUserId}`,
        });
        return;
      }

      // 4. Swap request
      if (!isFree && myPosition && slotUserId && Number(slotUserId) !== Number(user?.tg_id)) {
        onRequestSwap(slotPos, name || `Участник ${slotPos}`);
        return;
      }

      // 5. Not enrolled
      if (!isFree && !myPosition && !isCreator) {
        haptic.warning();
        toast.info('Займите свободное место, чтобы предлагать обмен');
        return;
      }
    },
    [myPosition, user?.tg_id, subject, isCreator, joinQueue, onRequestSwap, isSelfCheckPending, mySlotInQueue, setSelfCheck],
  );

  const handleMoveConfirm = useCallback(() => {
    if (!subject || !user?.tg_id || targetMovePosition === null) return;
    const targetPos = targetMovePosition;
    haptic.selection();
    pendingHighlightPosRef.current = targetPos;
    moveMutation.mutate(
      {
        subject,
        data: { tg_id: user.tg_id, position: targetPos },
      },
      {
        onSuccess: () => {
          setIsMoveDrawerOpen(false);
          setTargetMovePosition(null);
        },
        onError: () => {
          if (pendingHighlightPosRef.current === targetPos) {
            pendingHighlightPosRef.current = null;
          }
        },
      }
    );
  }, [subject, user?.tg_id, targetMovePosition, moveMutation]);

  const handleQuickJoinFirst = useCallback(() => {
    if (!subject || !user?.tg_id || myPosition) return;
    const targetPos = firstFreeSlot;
    haptic.selection();
    pendingHighlightPosRef.current = targetPos;
    joinQueue(
      {
        subject,
        data: { tg_id: user.tg_id, position: targetPos },
      },
      {
        onError: () => {
          if (pendingHighlightPosRef.current === targetPos) {
            pendingHighlightPosRef.current = null;
          }
        },
      },
    );
  }, [subject, user?.tg_id, myPosition, joinQueue, firstFreeSlot]);

  const handleLeave = useCallback(() => {
    if (!subject || !user?.tg_id || !myPosition) return;
    leaveMutation.mutate({
      subject,
      data: { tg_id: user.tg_id, position: myPosition },
    });
  }, [subject, user?.tg_id, myPosition, leaveMutation]);

  const handleDeleteConfirm = useCallback(() => {
    if (!isDeleteDrawerOpen || !subject || !user?.tg_id || deleteInputText.trim().toLowerCase() !== 'удалить') return;
    deleteMutation.mutate(
      { subject, curatorTgId: user.tg_id },
      {
        onSuccess: () => {
          setDeleteQueueSubject(null);
          setDeleteInputText('');
          onClose();
        },
      },
    );
  }, [isDeleteDrawerOpen, subject, user?.tg_id, deleteInputText, deleteMutation, onClose]);

  const handleKickConfirm = useCallback(() => {
    if (!subject || !user?.tg_id || !selectedSlotForKick) return;
    kickMutation.mutate({
      subject,
      data: {
        curator_tg_id: user.tg_id,
        target_tg_id: selectedSlotForKick.tgId,
      },
    });
    setSelectedSlotForKick(null);
  }, [subject, user?.tg_id, selectedSlotForKick, kickMutation]);

  const colonIdx = subject ? subject.indexOf(':') : -1;
  const subjectName =
    currentMeta?.subject_name ||
    queueDetails?.subject_name ||
    (subject && colonIdx !== -1 ? subject.slice(0, colonIdx).trim() : 'Очередь');
  const autoDeleteLabel = formatAutoDeleteTime(currentMeta?.auto_delete_at);
  const parsedAutoDelete = currentMeta?.auto_delete_at
    ? parseMskIso(currentMeta.auto_delete_at)
    : null;
  const queueType =
    currentMeta?.queue_type ||
    queueDetails?.queue_type ||
    (subject && colonIdx !== -1 ? subject.slice(colonIdx + 1).trim() : null);
  const queueDate = currentMeta ? currentMeta.queue_date : queueDetails?.queue_date;
  const queueDateLabel = formatQueueDate(queueDate);

  // Build a lookup Map once, then generate slots in O(n) instead of O(n×m)
  const slots = useMemo(() => {
    const queueMap = new Map<number, QueueUserInfo>();
    if (queueDetails?.queue) {
      for (const s of queueDetails.queue) {
        queueMap.set(s.position, s);
      }
    }

    return Array.from({ length: totalPositions }, (_, i) => {
      const pos = i + 1;
      const existing = queueMap.get(pos);
      const isFree = existing ? existing.is_free : (myPosition !== pos);
      const isMe = queueDetails
        ? Boolean(!isFree && user?.tg_id && Number(existing?.tg_id) === Number(user.tg_id))
        : (myPosition === pos);
      return {
        pos,
        isFree: isMe ? false : isFree,
        isMe,
        name: isMe ? user?.name || existing?.name || null : existing?.name || null,
        tgId: isMe ? user?.tg_id || existing?.tg_id || null : existing?.tg_id || null,
        checkColor: existing?.self_check_color ?? null,
        photoUrl: isMe
          ? user?.photo_url || existing?.photo_url || null
          : existing?.photo_url || null,
      };
    });
  }, [totalPositions, queueDetails, user?.tg_id, user?.name, user?.photo_url, myPosition]);

  // Only highlight a slot explicitly requested by a user join or move action
  useEffect(() => {
    if (!isOpen || !subject || !queueDetails) return;
    const targetPos = pendingHighlightPosRef.current;
    if (targetPos === null) return;

    const targetSlot = slots.find((s) => s.pos === targetPos);
    if (targetSlot?.isMe) {
      pendingHighlightPosRef.current = null;
      triggerSlotHighlight(targetPos);
    }
  }, [isOpen, subject, queueDetails, slots, triggerSlotHighlight]);

  return (
    <>
      <Drawer open={isOpen} onOpenChange={(open) => {
        if (!open) {
          setIsDetailsDrawerOpen(false);
          onClose();
        }
      }}>
        <DrawerContent
          className="max-w-lg mx-auto rounded-t-3xl border-0 p-0 overflow-hidden w-full select-none [-webkit-touch-callout:none]"
          onContextMenu={(event) => {
            const target =
              event.target instanceof Element
                ? event.target
                : event.target instanceof Node
                  ? event.target.parentElement
                  : null;
            if (!target?.closest('input, textarea, [contenteditable="true"]')) {
              event.preventDefault();
            }
          }}
        >
          <DrawerHeader className="px-6 pt-6 pb-2 w-full min-w-0 max-w-full overflow-hidden !flex !flex-col">
            <div className="flex items-center justify-between gap-3 w-full min-w-0">
              <DrawerTitle className="text-xl font-bold tracking-tight text-foreground truncate text-left flex-1 min-w-0">
                {subjectName}
              </DrawerTitle>
              <div className="flex items-center gap-1.5 shrink-0 ml-auto">
                {isCreator && <Badge variant="subtle">Создатель</Badge>}
                {subject && <QueuePinButton subject={subject} appearance="drawer" className={headerActionClassName} />}
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className={headerActionClassName}
                  onClick={() => {
                    if (!subject) return;
                    haptic.selection();
                    onShare({ subject, subjectName, queueType, queueDate });
                  }}
                  title="Поделиться очередью"
                  aria-label="Поделиться очередью"
                >
                  <ShareNetwork size={16} />
                </Button>
              </div>
            </div>

            {/* Row with Queue Type subtitle and Occupancy Counter */}
            <div className="flex items-center justify-between gap-3 mt-1.5 w-full min-w-0">
              <div className="flex items-center gap-1.5 min-w-0 text-left">
                <span className="text-sm font-medium text-muted-foreground truncate">
                  {queueType}
                </span>
                {canManageQueue && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className={headerActionClassName}
                    title="Изменить название и дату очереди"
                    aria-label="Изменить название и дату очереди"
                    onClick={() => {
                      haptic.selection();
                      setIsDetailsDrawerOpen(true);
                    }}
                  >
                    <PencilSimple size={15} weight="bold" />
                  </Button>
                )}
              </div>
              <span className="text-xs text-muted-foreground font-medium shrink-0 whitespace-nowrap ml-auto">
                Занято {queueData?.taken_positions ?? currentMeta?.taken_positions ?? 0} из {totalPositions}
              </span>
            </div>
            {queueDateLabel && (
              <time dateTime={queueDate ?? undefined} className="mt-1 flex w-full items-center gap-1.5 whitespace-nowrap text-xs font-medium text-muted-foreground">
                <CalendarBlank size={14} className="shrink-0" />
                {queueDateLabel}
              </time>
            )}
            {/* Auto Delete Badge / Button */}
            {isCreator ? (
              autoDeleteLabel ? (
                <button
                  type="button"
                  onClick={() => {
                    haptic.selection();
                    setIsAutoDeleteDrawerOpen(true);
                  }}
                  className="flex items-center gap-1.5 mt-2 text-xs font-medium text-primary bg-primary/10 hover:bg-primary/20 active:scale-95 transition-colors rounded-xl px-3 py-1.5 w-fit select-none"
                  title="Нажмите, чтобы изменить или отключить автоудаление"
                >
                  <Trash size={13} weight="bold" />
                  <span>{autoDeleteLabel}</span>
                  <PencilSimple size={12} weight="bold" className="opacity-70 ml-0.5" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    haptic.selection();
                    setIsAutoDeleteDrawerOpen(true);
                  }}
                  className="flex items-center gap-1.5 mt-2 text-xs font-medium text-muted-foreground hover:text-foreground bg-secondary hover:bg-secondary/80 active:scale-95 transition-colors rounded-xl px-3 py-1.5 w-fit select-none"
                  title="Указать время автоудаления очереди"
                >
                  <Trash size={13} weight="bold" />
                  <span>Указать автоудаление</span>
                </button>
              )
            ) : (
              autoDeleteLabel && (
                <div className="flex items-center gap-1.5 mt-2 text-xs font-medium text-primary bg-primary/10 rounded-xl px-3 py-1.5 w-fit select-none">
                  <Trash size={13} weight="bold" />
                  <span>{autoDeleteLabel}</span>
                </div>
              )
            )}
          </DrawerHeader>

          {/* Kick Confirmation Bar */}
          {selectedSlotForKick && isCreator && (
            <div className="mx-6 mb-3 bg-destructive/10 rounded-2xl p-3.5 flex items-center justify-between text-xs animate-in fade-in">
              <span className="font-semibold text-destructive">
                Исключить {selectedSlotForKick.name} (место{' '}
                {selectedSlotForKick.pos})?
              </span>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="destructive"
                  className="h-8 rounded-xl px-3"
                  onClick={handleKickConfirm}
                >
                  Исключить
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-8 w-8 p-0 rounded-xl"
                  onClick={() => setSelectedSlotForKick(null)}
                >
                  <X size={16} />
                </Button>
              </div>
            </div>
          )}

          {/* Slots Container */}
          <div onScroll={dismissFriendMenu} className="flex flex-col gap-4 px-6 py-2 max-h-[50vh] min-h-[260px] overflow-y-auto no-scrollbar">
            {isErrorQueue ? (
              <RetryBanner
                message="Ошибка загрузки слотов"
                onRetry={() => refetchQueue()}
              />
            ) : (
              <div className="grid grid-cols-5 gap-2.5 pb-2 pt-1">
                {slots.map((slot) => (
                  <SlotButton
                    key={slot.pos}
                    pos={slot.pos}
                    isFree={slot.isFree}
                    isMe={slot.isMe}
                    isHighlighted={highlightedSlots.has(slot.pos)}
                    name={slot.name}
                    tgId={slot.tgId}
                    photoUrl={slot.photoUrl}
                    checkColor={slot.checkColor}
                    canAnimateCheck={canAnimateCheck}
                    userName={user?.name}
                    selected={showFriendMenu && friendMenu?.position === slot.pos}
                    onLongPress={
                      (slot.isFree && canReserve) || (activeFriend?.position === slot.pos && activeFriend.friend_reservation_id)
                        ? openFriendMenu : undefined
                    }
                    onSlotClick={handleSlotClick}
                  />
                ))}
              </div>
            )}
          </div>

          {showFriendMenu && friendMenu && user && (
            <QueueFriendPopover
              anchor={friendMenu.anchor}
              position={friendMenu.position}
              mode={friendMenu.reservation ? 'cancel' : 'reserve'}
              currentUserId={user.tg_id}
              occupiedUserIds={occupiedUserIds}
              pending={friendMutation.isPending}
              onDismiss={dismissFriendMenu}
              onSelect={(tgId) => friendMutation.mutate({
                action: 'reserve', subject: friendMenu.subject,
                data: { target_tg_id: tgId, position: friendMenu.position },
              }, { onSuccess: dismissFriendMenu })}
              onRemove={() => {
                const reservation = friendMenu.reservation;
                if (reservation) friendMutation.mutate({
                  action: 'cancel', subject: friendMenu.subject,
                  data: { target_tg_id: reservation.tgId, position: friendMenu.position, reservation_id: reservation.id },
                }, { onSuccess: dismissFriendMenu });
              }}
            />
          )}

          <DrawerFooter className="px-6 pt-5 pb-12 mb-3 flex flex-col gap-3">
            {canManageQueue && (
              <div className={`grid gap-2 w-full ${isCreator ? 'grid-cols-2' : 'grid-cols-1'}`}>
                {isCreator && (
                  <Button
                    size="sm"
                    variant="secondary"
                    className="rounded-2xl h-11 text-xs font-semibold gap-1.5"
                    onClick={() => setIsDirectSwapOpen(true)}
                    disabled={
                      (queueData?.taken_positions ?? currentMeta?.taken_positions ?? 0) < 2
                    }
                    disabledReason={
                      (queueData?.taken_positions ?? currentMeta?.taken_positions ?? 0) < 2
                        ? 'Нужно минимум 2 участника для прямого обмена'
                        : undefined
                    }
                  >
                    <ArrowsLeftRight size={16} weight="bold" />
                    Обмен мест
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="destructive"
                  className="rounded-2xl h-11 text-xs font-semibold gap-1.5"
                  onClick={() => {
                    setDeleteInputText('');
                    setDeleteQueueSubject(subject);
                  }}
                  disabled={deleteMutation.isPending}
                >
                  <Trash size={16} weight="bold" />
                  Удалить очередь
                </Button>
              </div>
            )}

            {/* Student actions: Quick join or leave */}
            <div className="flex items-center gap-2.5 w-full">
              {!myPosition ? (
                <Button
                  variant="default"
                  className="flex-1 rounded-2xl h-12 text-sm font-semibold gap-2"
                  onClick={handleQuickJoinFirst}
                  disabled={
                    joinMutation.isPending ||
                    queueData?.taken_positions === totalPositions
                  }
                  disabledReason={
                    queueData?.taken_positions === totalPositions
                      ? 'Все места в этой очереди уже заняты'
                      : undefined
                  }
                >
                  <UserPlus size={18} weight="bold" />
                  Занять свободное
                </Button>
              ) : (
                <Button
                  variant="destructive"
                  className="flex-1 rounded-2xl h-12 text-sm font-semibold"
                  onClick={handleLeave}
                  disabled={leaveMutation.isPending}
                >
                  Покинуть место {myPosition}
                </Button>
              )}

              <DrawerClose asChild>
                <Button
                  variant="secondary"
                  className="px-5 rounded-2xl h-12 text-sm font-medium"
                >
                  Закрыть
                </Button>
              </DrawerClose>
            </div>

            {/* Auto-Delete Time Editor for Creator */}
            {isCreator && isAutoDeleteDrawerOpen && (
              <GoogleCalendarTimeDrawer
                isOpen={isAutoDeleteDrawerOpen}
                onClose={() => setIsAutoDeleteDrawerOpen(false)}
                initialDate={parsedAutoDelete?.date}
                initialTime={parsedAutoDelete?.time}
                onConfirm={(_date, _time, isoString) => {
                  if (!subject || !user?.tg_id) return;
                  updateAutoDeleteMutation.mutate({
                    subject,
                    data: {
                      curator_tg_id: user.tg_id,
                      auto_delete_at: isoString,
                    },
                  });
                }}
                onClear={
                  currentMeta?.auto_delete_at
                    ? () => {
                        if (!subject || !user?.tg_id) return;
                        updateAutoDeleteMutation.mutate({
                          subject,
                          data: {
                            curator_tg_id: user.tg_id,
                            auto_delete_at: null,
                          },
                        });
                      }
                    : undefined
                }
              />
            )}
          </DrawerFooter>
          {isOpen && canManageQueue && isDetailsDrawerOpen && subject && (
            <EditQueueDetailsDrawer
              key={subject}
              subject={subject}
              initialTitle={queueType ?? ''}
              initialDate={queueDate}
              onClose={() => setIsDetailsDrawerOpen(false)}
            />
          )}
        </DrawerContent>
      </Drawer>

      {/* Separate Dedicated Delete Confirmation Drawer */}
      {isDeleteDrawerOpen && (
        <Drawer
          open={isDeleteDrawerOpen}
          onOpenChange={(open) => {
            if (!open) {
              setDeleteQueueSubject(null);
              setDeleteInputText('');
            }
          }}
        >
          <DrawerContent className="max-w-lg mx-auto rounded-t-3xl border-0 p-0">
            <DrawerHeader className="px-6 pt-6 pb-2 text-center sm:text-left">
              <DrawerTitle className="text-xl font-bold tracking-tight text-destructive">
                Удаление очереди
              </DrawerTitle>
              <DrawerDescription className="text-xs text-muted-foreground font-medium mt-1 text-left">
                Очередь «{[subjectName, queueType].filter(Boolean).join(' • ')}» будет безвозвратно удалена, а все участники
                потеряют свои места.
              </DrawerDescription>
            </DrawerHeader>

            <div className="px-6 py-4 flex flex-col gap-3">
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                Для подтверждения введите слово «удалить»
              </label>
              <input
                type="text"
                placeholder="удалить"
                value={deleteInputText}
                onChange={(e) => setDeleteInputText(e.target.value)}
                className="w-full bg-secondary rounded-2xl px-4 py-3.5 text-sm font-medium text-foreground focus:ring-2 focus:ring-destructive/30 border-0 outline-none"
                autoFocus
              />
            </div>

            <DrawerFooter className="px-6 pt-4 pb-12 mb-3 flex flex-col gap-3">
              <Button
                variant="destructive"
                className="w-full rounded-2xl h-12 text-sm font-semibold"
                onClick={handleDeleteConfirm}
                disabled={
                  deleteInputText.trim().toLowerCase() !== 'удалить' ||
                  deleteMutation.isPending
                }
                disabledReason="Введите слово «удалить»"
              >
                {deleteMutation.isPending
                  ? 'Удаление...'
                  : 'Подтвердить удаление'}
              </Button>
              <DrawerClose asChild>
                <Button
                  variant="secondary"
                  className="w-full rounded-2xl h-12 text-sm font-medium"
                >
                  Отмена
                </Button>
              </DrawerClose>
            </DrawerFooter>
          </DrawerContent>
        </Drawer>
      )}

      {/* Move / Switch Slot Confirmation Drawer */}
      {isMoveDrawerOpen && targetMovePosition !== null && (
        <Drawer
          open={isMoveDrawerOpen}
          onOpenChange={(open) => {
            if (!open) {
              setIsMoveDrawerOpen(false);
              setTargetMovePosition(null);
            }
          }}
        >
          <DrawerContent className="max-w-lg mx-auto rounded-t-3xl border-0 p-0">
            <DrawerHeader className="px-6 pt-6 pb-2 text-center sm:text-left">
              <DrawerTitle className="text-xl font-bold tracking-tight text-foreground flex items-center gap-2">
                <ArrowsLeftRight size={22} className="text-primary" weight="bold" />
                Смена места в очереди
              </DrawerTitle>
              <DrawerDescription className="text-sm text-muted-foreground font-medium mt-1.5 text-left">
                Вы действительно хотите перейти на место{' '}
                <span className="font-bold text-foreground">#{targetMovePosition}</span>?
              </DrawerDescription>
            </DrawerHeader>

            <div className="px-6 py-3 flex flex-col gap-3">
              <div className="bg-secondary/40 border border-border/40 rounded-2xl p-4 flex items-center justify-between">
                <div className="flex flex-col items-center flex-1">
                  <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                    Текущее место
                  </span>
                  <span className="text-lg font-bold text-foreground mt-0.5">
                    #{myPosition}
                  </span>
                </div>
                <div className="text-muted-foreground px-2">
                  <ArrowRight size={20} weight="bold" />
                </div>
                <div className="flex flex-col items-center flex-1">
                  <span className="text-[11px] font-semibold text-primary uppercase tracking-wider">
                    Новое место
                  </span>
                  <span className="text-lg font-bold text-primary mt-0.5">
                    #{targetMovePosition}
                  </span>
                </div>
              </div>
              <p className="text-xs text-muted-foreground/90 px-1">
                Ваше текущее место <strong className="text-foreground">#{myPosition}</strong> будет освобождено и станет доступно другим участникам.
              </p>
            </div>

            <DrawerFooter className="px-6 pt-2 flex flex-col gap-2.5">
              <Button
                variant="default"
                className="w-full rounded-2xl h-12 text-sm font-semibold gap-2"
                onClick={handleMoveConfirm}
                disabled={moveMutation.isPending}
              >
                {moveMutation.isPending
                  ? 'Переход...'
                  : `Перейти на место #${targetMovePosition}`}
              </Button>
              <DrawerClose asChild>
                <Button
                  variant="secondary"
                  className="w-full rounded-2xl h-12 text-sm font-medium"
                >
                  Отмена
                </Button>
              </DrawerClose>
            </DrawerFooter>
          </DrawerContent>
        </Drawer>
      )}

      {/* Direct Curator Swap Drawer */}
      {isDirectSwapOpen && (
        <DirectSwapDrawer
          subject={subject}
          queueData={queueData}
          isOpen={isDirectSwapOpen}
          onClose={() => setIsDirectSwapOpen(false)}
        />
      )}
    </>
  );
}
