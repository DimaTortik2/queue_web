import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { SlotAvatar } from '@/components/ui/SlotAvatar';
import { api } from '@/services/api';

interface QueueFriendPopoverProps {
  anchor: HTMLButtonElement;
  position: number;
  mode: 'reserve' | 'cancel';
  currentUserId: number;
  occupiedUserIds: ReadonlySet<number>;
  pending: boolean;
  onSelect: (tgId: number) => void;
  onRemove: () => void;
  onDismiss: () => void;
}

function placePopover(anchor: DOMRect, container: DOMRect, compact: boolean): CSSProperties {
  const viewport = window.visualViewport;
  const leftEdge = Math.max(container.left, viewport?.offsetLeft ?? 0) + 8;
  const rightEdge = Math.min(container.right, (viewport?.offsetLeft ?? 0) + (viewport?.width ?? window.innerWidth)) - 8;
  const topEdge = Math.max(container.top, viewport?.offsetTop ?? 0) + 8;
  const bottomEdge = Math.min(container.bottom, (viewport?.offsetTop ?? 0) + (viewport?.height ?? window.innerHeight)) - 8;
  const width = Math.min(compact ? 152 : 232, rightEdge - leftEdge);
  const height = compact ? 64 : 256;
  const gap = 8;
  const below = bottomEdge - anchor.bottom - gap;
  const above = anchor.top - topEdge - gap;
  const right = rightEdge - anchor.right - gap;
  const left = anchor.left - leftEdge - gap;

  if (below < height && above < height && Math.max(left, right) >= width) {
    const top = Math.max(topEdge, Math.min(anchor.top, bottomEdge - height));
    return {
      left: (right >= width ? anchor.right + gap : anchor.left - gap - width) - container.left,
      top: top - container.top,
      width,
      maxHeight: Math.min(height, bottomEdge - top),
    };
  }

  const openAbove = below < height && above > below;
  const centered = anchor.left + (anchor.width - width) / 2;
  return {
    left: Math.max(leftEdge, Math.min(centered, rightEdge - width)) - container.left,
    top: (openAbove ? anchor.top - gap : anchor.bottom + gap) - container.top,
    width,
    maxHeight: Math.min(height, openAbove ? above : below),
    transform: openAbove ? 'translateY(-100%)' : undefined,
  };
}

const PAGE_SIZE = 100;
const rowClassName = 'flex min-h-10 w-full items-center gap-2 rounded-xl px-2.5 text-left text-xs font-medium hover:bg-card focus-visible:bg-card focus-visible:outline-none disabled:opacity-50';

export function QueueFriendPopover({
  anchor, position, mode, currentUserId, occupiedUserIds, pending, onSelect, onRemove, onDismiss,
}: QueueFriendPopoverProps) {
  const layer = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const pressedBackdrop = useRef(false);
  const moreButton = useRef<HTMLButtonElement>(null);
  const [style, setStyle] = useState<CSSProperties>();
  const { data, isPending, isError, refetch, hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage } = useInfiniteQuery({
    queryKey: ['users', 'friend-picker'],
    queryFn: ({ pageParam }) => api.getUsers({ skip: pageParam, limit: PAGE_SIZE }),
    initialPageParam: 0,
    getNextPageParam: (page, _, skip) => page.users.length === PAGE_SIZE ? skip + PAGE_SIZE : undefined,
    enabled: mode === 'reserve',
    staleTime: 30_000,
  });

  useLayoutEffect(() => {
    const update = () => {
      if (layer.current) {
        setStyle(placePopover(anchor.getBoundingClientRect(), layer.current.getBoundingClientRect(), mode === 'cancel'));
      }
    };
    update();
    const observer = new ResizeObserver(update);
    if (layer.current) observer.observe(layer.current);
    window.visualViewport?.addEventListener('resize', update);
    window.addEventListener('resize', update);
    return () => {
      observer.disconnect();
      window.visualViewport?.removeEventListener('resize', update);
      window.removeEventListener('resize', update);
    };
  }, [anchor, mode]);

  useEffect(() => {
    panel.current?.focus({ preventScroll: true });
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        event.preventDefault();
        onDismiss();
        anchor.focus({ preventScroll: true });
      }
    };
    window.addEventListener('keydown', handleEscape, true);
    return () => window.removeEventListener('keydown', handleEscape, true);
  }, [anchor, onDismiss]);

  useEffect(() => {
    if (!moreButton.current || !hasNextPage || isFetchingNextPage || isFetchNextPageError) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) void fetchNextPage();
    }, { root: panel.current });
    observer.observe(moreButton.current);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage]);

  const users = new Map(data?.pages.flatMap((page) => page.users).map((user) => [user.tg_id, user]));
  users.delete(currentUserId);
  const label = mode === 'reserve' ? `Занять место #${position} для друга` : `Действия для места #${position}`;

  return (
    <div
      ref={layer}
      className="absolute inset-0 z-20"
      data-vaul-no-drag
      onPointerDown={(event) => { pressedBackdrop.current = event.target === event.currentTarget; }}
      onPointerCancel={() => { pressedBackdrop.current = false; }}
      onClick={(event) => {
        if (pressedBackdrop.current && event.target === event.currentTarget) onDismiss();
        pressedBackdrop.current = false;
      }}
    >
      <div
        ref={panel}
        role="dialog"
        aria-label={label}
        tabIndex={-1}
        style={style}
        onClick={(event) => event.stopPropagation()}
        className="absolute touch-pan-y overflow-y-auto overscroll-contain rounded-2xl bg-background p-1.5 text-foreground focus:outline-none"
      >
        {mode === 'cancel' ? (
          <button type="button" disabled={pending} onClick={onRemove} className={`${rowClassName} text-destructive`}>
            Выкинуть
          </button>
        ) : (
          <>
            <p className="px-2.5 py-2 text-xs font-semibold">Место #{position} для друга</p>
            {isPending && <p role="status" className="px-2.5 py-2 text-xs text-muted-foreground">Загрузка</p>}
            {isError && !data && (
              <button type="button" className={rowClassName} onClick={() => void refetch()}>Повторить загрузку</button>
            )}
            {data && users.size === 0 && !hasNextPage && (
              <p className="px-2.5 py-2 text-xs text-muted-foreground">Список пользователей пуст</p>
            )}
            {Array.from(users.values(), (user) => {
              const occupied = occupiedUserIds.has(user.tg_id);
              return (
                <button
                  key={user.tg_id}
                  type="button"
                  className={rowClassName}
                  disabled={occupied || pending}
                  onClick={() => onSelect(user.tg_id)}
                >
                  <SlotAvatar photoUrl={user.photo_url} name={user.name} size={24} />
                  <span className="min-w-0">
                    <span className="block truncate">{user.name}</span>
                    {occupied && <span className="block text-[10px] text-muted-foreground">Уже в очереди</span>}
                  </span>
                </button>
              );
            })}
            {hasNextPage && (
              <button
                ref={moreButton}
                type="button"
                className={rowClassName}
                disabled={isFetchingNextPage}
                onClick={() => void fetchNextPage()}
              >
                {isFetchingNextPage ? 'Загрузка' : isFetchNextPageError ? 'Повторить загрузку' : 'Показать ещё'}
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
