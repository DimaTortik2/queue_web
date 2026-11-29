import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { SlotAvatar } from '@/components/ui/SlotAvatar';
import { Skeleton } from '@/components/ui/skeleton';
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
  const availableUsers = Array.from(users.values()).filter((user) => !occupiedUserIds.has(user.tg_id));
  const label = mode === 'reserve' ? `Занять место #${position} для друга` : `Действия для места #${position}`;

  return (
    <div
      ref={layer}
      className="absolute inset-0 z-20 select-none [-webkit-touch-callout:none]"
      data-vaul-no-drag
      onPointerDown={(event) => { pressedBackdrop.current = event.target === event.currentTarget; }}
      onPointerCancel={() => { pressedBackdrop.current = false; }}
      onContextMenu={(event) => event.preventDefault()}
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
        className={`absolute touch-pan-y overscroll-contain rounded-2xl bg-background p-1.5 text-foreground focus:outline-none ${mode === 'reserve' && isPending ? 'overflow-hidden' : 'overflow-y-auto'}`}
      >
        {mode === 'cancel' ? (
          <button type="button" disabled={pending} onClick={onRemove} className={`${rowClassName} text-destructive`}>
            Выкинуть
          </button>
        ) : (
          <>
            <p className="px-2.5 py-2 text-xs font-semibold">Место #{position} для друга</p>
            {isPending ? (
              <div role="status" aria-label="Загрузка" className="flex flex-col">
                {[72, 56, 80, 62, 74, 66].map((widthPct, index) => (
                  <div key={index} className="flex min-h-10 w-full items-center gap-2 rounded-xl px-2.5">
                    <Skeleton className="h-6 w-6 shrink-0 rounded-full" />
                    <Skeleton className="h-3 rounded-lg" style={{ width: `${widthPct}%` }} />
                  </div>
                ))}
              </div>
            ) : (
              <div className="animate-friend-list-enter">
                {isError && !data && (
                  <button type="button" className={rowClassName} onClick={() => void refetch()}>Повторить загрузку</button>
                )}
                {data && availableUsers.length === 0 && !hasNextPage && (
                  <p className="px-2.5 py-2 text-xs text-muted-foreground">
                    {users.size > 0 ? 'Все уже в очереди' : 'Список пользователей пуст'}
                  </p>
                )}
                {availableUsers.map((user) => (
                  <button
                    key={user.tg_id}
                    type="button"
                    className={rowClassName}
                    disabled={pending}
                    onClick={() => onSelect(user.tg_id)}
                  >
                    <SlotAvatar photoUrl={user.photo_url} name={user.name} size={24} />
                    <span className="min-w-0 truncate">{user.name}</span>
                  </button>
                ))}
                {hasNextPage && (
                  isFetchingNextPage ? (
                    <div role="status" aria-label="Загрузка" className="flex flex-col">
                      {[66, 54].map((widthPct, index) => (
                        <div key={index} className="flex min-h-10 w-full items-center gap-2 rounded-xl px-2.5">
                          <Skeleton className="h-6 w-6 shrink-0 rounded-full" />
                          <Skeleton className="h-3 rounded-lg" style={{ width: `${widthPct}%` }} />
                        </div>
                      ))}
                    </div>
                  ) : (
                    <button
                      ref={moreButton}
                      type="button"
                      className={rowClassName}
                      onClick={() => void fetchNextPage()}
                    >
                      {isFetchNextPageError ? 'Повторить загрузку' : 'Показать ещё'}
                    </button>
                  )
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
