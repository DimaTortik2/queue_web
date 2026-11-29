import { useMemo, useCallback } from 'react';
import { CaretLeft, CaretRight } from '@phosphor-icons/react';
import { haptic } from '@/lib/telegram';
import { cn } from '@/lib/utils';
import { formatAutoDeleteTime } from '@/lib/dateUtils';
import { Badge } from '@/components/ui/badge';
import { QueuePinButton } from '@/components/queue/QueuePinButton';
import { CheckCircle, CrownSimple, LockSimple, Trash } from '@phosphor-icons/react';
import type { QueueMetaInfo } from '@/types';

// ─── Formatters ──────────────────────────────────────────────────────────────

const monthFormatter = new Intl.DateTimeFormat('ru-RU', { month: 'long', year: 'numeric' });

const dayHeadingFormatter = new Intl.DateTimeFormat('ru-RU', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

const weekdays = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

// ─── Helpers ─────────────────────────────────────────────────────────────────

function calendarDay(year: number, month: number, day: number) {
  const date = new Date(0);
  date.setFullYear(year, month, day);
  date.setHours(0, 0, 0, 0);
  return date;
}

/** "2026-11-26" → local Date's toDateString() key, ignoring timezone */
function toLocalDateKey(dateStr: string): string {
  const [year, month, day] = dateStr.split('-').map(Number);
  if (!year || !month || !day) return dateStr;
  return new Date(year, month - 1, day).toDateString();
}

// ─── Props ───────────────────────────────────────────────────────────────────

interface QueueCalendarViewProps {
  queues: QueueMetaInfo[];
  currentUserTgId?: number;
  calMonth: Date;
  selectedDate: Date | null;
  onMonthChange: (month: Date) => void;
  onSelectDate: (date: Date | null) => void;
  onOpenQueue: (subject: string) => void;
}

// ─── Main component ──────────────────────────────────────────────────────────

export function QueueCalendarView({
  queues,
  currentUserTgId,
  calMonth,
  selectedDate,
  onMonthChange,
  onSelectDate,
  onOpenQueue,
}: QueueCalendarViewProps) {
  const today = useMemo(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  }, []);

  // Split queues into dated and undated
  const { queuesByDate, undatedQueues } = useMemo(() => {
    const map = new Map<string, QueueMetaInfo[]>();
    const undated: QueueMetaInfo[] = [];
    for (const q of queues) {
      if (!q.queue_date) {
        undated.push(q);
        continue;
      }
      const key = toLocalDateKey(q.queue_date);
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(q);
    }
    return { queuesByDate: map, undatedQueues: undated };
  }, [queues]);

  const year = calMonth.getFullYear();
  const monthIndex = calMonth.getMonth();
  const offset = (calendarDay(year, monthIndex, 1).getDay() + 6) % 7;
  const daysInMonth = calendarDay(year, monthIndex + 1, 0).getDate();
  const previousMonth = calendarDay(year, monthIndex - 1, 1);
  const nextMonth = calendarDay(year, monthIndex + 1, 1);

  const moveToMonth = (date: Date) => {
    haptic.selection();
    onMonthChange(date);
  };

  const handleSelectDate = useCallback((date: Date) => {
    const key = date.toDateString();
    if (queuesByDate.has(key)) {
      haptic.selection();
      onSelectDate(date);
    } else {
      haptic.light();
    }
  }, [queuesByDate, onSelectDate]);

  const monthButtonClass =
    'flex h-9 w-9 items-center justify-center rounded-full text-foreground transition-colors hover:bg-secondary focus-visible:bg-secondary focus-visible:outline-none disabled:opacity-25 disabled:cursor-not-allowed';

  // ── Day detail view ──
  if (selectedDate != null) {
    const key = selectedDate.toDateString();
    const dayQueues = queuesByDate.get(key) ?? [];
    const headingStr = dayHeadingFormatter.format(selectedDate);
    // Capitalize first letter
    const heading = headingStr.charAt(0).toUpperCase() + headingStr.slice(1);

    return (
      <div className="flex flex-col gap-4">
        {/* Fully-tappable day header with back action */}
        <button
          type="button"
          onClick={() => {
            haptic.selection();
            onSelectDate(null);
          }}
          className="flex items-center gap-1.5 -mx-1 px-1 py-1 rounded-xl active:scale-[0.98] transition-transform tap-press text-left"
          aria-label="Назад к календарю"
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-foreground">
            <CaretLeft size={16} weight="bold" />
          </span>
          <span className="text-sm font-semibold text-foreground">
            {heading}
          </span>
        </button>

        {/* Queue cards for the selected day */}
        <div className="flex flex-col gap-4">
          {dayQueues.map((q) => (
            <CalendarQueueCard
              key={q.subject}
              queue={q}
              isCreator={currentUserTgId ? q.created_by_tg_id === currentUserTgId : false}
              onOpen={onOpenQueue}
            />
          ))}
        </div>
      </div>
    );
  }

  // ── Calendar grid view ──
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        {/* Month header */}
        <div className="flex items-center justify-between mb-1">
          <span aria-live="polite" className="text-sm font-semibold text-foreground first-letter:uppercase">
            {monthFormatter.format(calMonth)}
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              className={monthButtonClass}
              disabled={previousMonth.getFullYear() < 1}
              onClick={() => moveToMonth(previousMonth)}
              aria-label="Предыдущий месяц"
            >
              <CaretLeft size={16} weight="bold" />
            </button>
            <button
              type="button"
              className={monthButtonClass}
              disabled={nextMonth.getFullYear() > 9999}
              onClick={() => moveToMonth(nextMonth)}
              aria-label="Следующий месяц"
            >
              <CaretRight size={16} weight="bold" />
            </button>
          </div>
        </div>

        {/* Grid */}
        <div className="grid grid-cols-7 justify-items-center gap-x-1 gap-y-2">
          {weekdays.map((day) => (
            <span key={day} className="py-1 text-xs font-semibold text-muted-foreground">
              {day}
            </span>
          ))}

          {Array.from({ length: offset }, (_, i) => (
            <div key={`empty-${i}`} aria-hidden="true" />
          ))}

          {Array.from({ length: daysInMonth }, (_, i) => {
            const date = calendarDay(year, monthIndex, i + 1);
            const isToday = date.toDateString() === today.toDateString();
            const isPast = date < today;
            const dateQueues = queuesByDate.get(date.toDateString());
            const count = dateQueues?.length ?? 0;
            const hasQueues = count > 0;
            const isSelected = false; // selectedDate is always null in this branch

            return (
              <CalendarDayCell
                key={i + 1}
                day={i + 1}
                date={date}
                isToday={isToday}
                isPast={isPast}
                isSelected={isSelected}
                queueCount={count}
                hasQueues={hasQueues}
                onSelect={handleSelectDate}
              />
            );
          })}
        </div>
      </div>

      {/* Undated queues section */}
      {undatedQueues.length > 0 && (
        <div className="flex flex-col gap-3">
          <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
            Без даты
          </span>
          <div className="flex flex-col gap-4">
            {undatedQueues.map((q) => (
              <CalendarQueueCard
                key={q.subject}
                queue={q}
                isCreator={currentUserTgId ? q.created_by_tg_id === currentUserTgId : false}
                onOpen={onOpenQueue}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Individual calendar day cell ─────────────────────────────────────────────

interface CalendarDayCellProps {
  day: number;
  date: Date;
  isToday: boolean;
  isPast: boolean;
  isSelected: boolean;
  queueCount: number;
  hasQueues: boolean;
  onSelect: (date: Date) => void;
}

function CalendarDayCell({
  day,
  date,
  isToday,
  isPast,
  isSelected,
  queueCount,
  hasQueues,
  onSelect,
}: CalendarDayCellProps) {
  const plural =
    queueCount === 1 ? 'очередь' : queueCount < 5 ? 'очереди' : 'очередей';

  return (
    <button
      type="button"
      aria-label={`${day}${hasQueues ? `, ${queueCount} ${plural}` : ''}`}
      aria-pressed={isSelected}
      aria-current={isToday ? 'date' : undefined}
      onClick={() => onSelect(date)}
      className={cn(
        'relative flex aspect-square w-full max-w-11 items-center justify-center rounded-full text-sm font-semibold transition-colors focus-visible:outline-none',
        isSelected
          ? 'bg-primary text-primary-foreground focus-visible:bg-primary/70'
          : hasQueues
          ? cn(
              'hover:bg-secondary focus-visible:bg-secondary',
              isPast ? 'text-foreground/45' : 'text-foreground',
            )
          : cn(
              'cursor-default',
              isPast ? 'text-foreground/30' : 'text-foreground/50',
            ),
        isToday && !isSelected && 'bg-primary/15 text-accent-foreground',
      )}
    >
      {day}
      {hasQueues && (
        <span
          aria-hidden="true"
          className={cn(
            'absolute top-0 right-0 inline-flex h-4 items-center justify-center rounded-full text-[0.625rem] font-bold leading-[0] tabular-nums',
            queueCount >= 10 ? 'min-w-4 px-1' : 'w-4',
            isSelected
              ? 'bg-primary-foreground text-primary'
              : isPast
              ? 'bg-muted-foreground/55 text-background'
              : 'bg-primary text-primary-foreground',
          )}
        >
          {queueCount}
        </span>
      )}
    </button>
  );
}

// ─── Queue card — identical visuals to QueueCard, just without the date row ──

interface CalendarQueueCardProps {
  queue: QueueMetaInfo;
  isCreator?: boolean;
  onOpen: (subject: string) => void;
}

function CalendarQueueCard({ queue, isCreator, onOpen }: CalendarQueueCardProps) {
  const occupancyPercent =
    queue.total_positions > 0
      ? Math.round((queue.taken_positions / queue.total_positions) * 100)
      : 0;

  const autoDeleteLabel = formatAutoDeleteTime(queue.auto_delete_at, {
    hideMidnightTime: true,
  });
  const myPosition = queue.my_position;
  const isJoined = myPosition != null;

  return (
    <div
      onClick={() => {
        haptic.selection();
        onOpen(queue.subject);
      }}
      className="group relative flex flex-col gap-4 rounded-2xl bg-card p-5 transition-all duration-150 cursor-pointer select-none tap-press animate-list-item hover:bg-secondary/60 active:scale-[0.975]"
    >
      {/* Top Header — same layout as QueueCard */}
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-2">
        <div className="flex items-start gap-3 min-w-0">
          <QueuePinButton subject={queue.subject} className="p-1 -ml-1 mt-0.5" />

          <div className="flex flex-col min-w-0">
            <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider truncate">
              {queue.subject_name}
            </span>
            <h3 className="text-base font-semibold text-foreground tracking-tight truncate mt-0.5">
              {queue.queue_type}
            </h3>
          </div>
        </div>

        <div className="flex items-start gap-1.5 shrink-0">
          {isCreator && (
            <CrownSimple size={18} weight="fill" role="img" alt="Создатель очереди" className="mt-0.5 shrink-0 text-primary" />
          )}
          <div className="flex flex-col items-end gap-1.5">
            {queue.is_paused && (
              <Badge variant="warning" className="flex items-center gap-1">
                <LockSimple size={12} weight="bold" />
                Пауза
              </Badge>
            )}
            {isJoined && (
              <Badge className="whitespace-nowrap bg-primary text-primary-foreground py-1.5 leading-none">
                <CheckCircle size={13} weight="fill" className="shrink-0" />
                <span className="leading-none tabular-nums translate-y-[0.5px]">{myPosition}</span>
              </Badge>
            )}
            {!queue.is_paused && !isJoined && (
              <Badge variant="success">
                Свободно {queue.total_positions - queue.taken_positions} мест
              </Badge>
            )}
          </div>
        </div>
        {/* date row intentionally omitted */}
      </div>

      {/* Progress & Occupancy Info — identical to QueueCard */}
      <div className="flex flex-col gap-2">
        <div className="h-2 w-full bg-secondary rounded-full overflow-hidden">
          <div
            className="h-full bg-primary rounded-full transition-all duration-300 ease-out"
            style={{ width: `${occupancyPercent}%` }}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between text-xs text-muted-foreground font-medium gap-x-2 gap-y-1">
          <span>
            Занято {queue.taken_positions} из {queue.total_positions} мест
          </span>
          {autoDeleteLabel && (
            <span className="flex items-center gap-1 shrink-0 text-[0.6875rem] text-muted-foreground/65">
              <Trash size={12} weight="bold" />
              {autoDeleteLabel}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
