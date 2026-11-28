import { useState, useMemo, useEffect } from 'react';
import { CalendarBlank } from '@phosphor-icons/react';
import { haptic } from '@/lib/telegram';
import { GoogleCalendarTimeDrawer } from '@/components/queue/GoogleCalendarTimeDrawer';
import {
  formatAutoDeleteTime,
  getDefaultMskDateTime,
  getMskMidnightIso,
  getNextDayMskMidnight,
  buildMskIsoString,
} from '@/lib/dateUtils';

export type AutoDeletePreset = 'never' | '3h' | 'midnight' | 'custom';

interface AutoDeleteSelectorProps {
  value: string | null;
  queueDate?: string;
  onChange: (isoString: string | null, isValid: boolean) => void;
}

export function AutoDeleteSelector({ queueDate, onChange }: AutoDeleteSelectorProps) {
  const [preset, setPreset] = useState<AutoDeletePreset>('never');
  const [hasManualSelection, setHasManualSelection] = useState(false);
  const [isCalendarDrawerOpen, setIsCalendarDrawerOpen] = useState(false);

  // Default custom MSK values
  const defaultMsk = useMemo(() => getDefaultMskDateTime(), []);
  const [customDate, setCustomDate] = useState<Date>(() => defaultMsk.date);
  const [customTime, setCustomTime] = useState<string>(() => defaultMsk.time);
  const [customIsoString, setCustomIsoString] = useState<string | null>(null);

  // Default auto-delete to "На след. день" (00:00 of the day after queueDate)
  useEffect(() => {
    if (hasManualSelection) return;

    if (!queueDate) {
      setPreset('never');
      return;
    }

    const nextDay = getNextDayMskMidnight(queueDate);
    if (!nextDay || new Date(nextDay.isoString).getTime() <= Date.now()) {
      setPreset('never');
      return;
    }

    setPreset('midnight');
  }, [queueDate, hasManualSelection]);

  // Compute ISO string according to current preset
  const { isoString, isValid, customTimeLabel } = useMemo(() => {
    const currentNow = new Date();

    if (preset === 'never') {
      return {
        isoString: null,
        isValid: true,
        customTimeLabel: null,
      };
    }

    if (preset === '3h') {
      const target = new Date(currentNow.getTime() + 3 * 60 * 60 * 1000);
      return {
        isoString: target.toISOString(),
        isValid: true,
        customTimeLabel: null,
      };
    }

    if (preset === 'midnight') {
      const nextDay = queueDate ? getNextDayMskMidnight(queueDate) : null;
      const nextDayValid =
        nextDay && new Date(nextDay.isoString).getTime() > currentNow.getTime();
      return {
        isoString: nextDayValid ? nextDay.isoString : getMskMidnightIso(),
        isValid: true,
        customTimeLabel: null,
      };
    }

    // Custom
    if (!customIsoString) {
      const [h, m] = customTime.split(':').map(Number);
      const iso = buildMskIsoString(customDate, isNaN(h) ? 0 : h, isNaN(m) ? 0 : m);
      const isPast = new Date(iso).getTime() <= currentNow.getTime();
      return {
        isoString: isPast ? null : iso,
        isValid: !isPast,
        customTimeLabel: formatAutoDeleteTime(iso),
      };
    }

    const target = new Date(customIsoString);
    const isPast = target.getTime() <= currentNow.getTime();
    const label = formatAutoDeleteTime(customIsoString);

    return {
      isoString: isPast ? null : customIsoString,
      isValid: !isPast,
      customTimeLabel: label,
    };
  }, [preset, queueDate, customDate, customTime, customIsoString]);

  // Propagate changes to parent
  useEffect(() => {
    onChange(isoString, isValid);
  }, [isoString, isValid, onChange]);

  const handleSelectPreset = (nextPreset: Exclude<AutoDeletePreset, 'custom'>) => {
    haptic.selection();
    setHasManualSelection(true);
    setPreset(nextPreset);
  };

  const handleCustomConfirm = (date: Date, time: string, iso: string) => {
    setHasManualSelection(true);
    setCustomDate(date);
    setCustomTime(time);
    setCustomIsoString(iso);
    setPreset('custom');
  };

  return (
    <>
      <div className="flex flex-col gap-2">
        {/* Section Header without any clock icon */}
        <div className="flex items-center justify-between">
          <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
            Удалится сама через
          </label>
        </div>

        {/* Presets: "Никогда", "Через 3 часа", "На след. день", "Другое" */}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => handleSelectPreset('never')}
            className={`px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-all ${
              preset === 'never'
                ? 'bg-foreground text-background shadow-sm'
                : 'bg-secondary text-foreground hover:bg-secondary/80'
            }`}
          >
            Никогда
          </button>

          <button
            type="button"
            onClick={() => handleSelectPreset('3h')}
            className={`px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-all ${
              preset === '3h'
                ? 'bg-foreground text-background shadow-sm'
                : 'bg-secondary text-foreground hover:bg-secondary/80'
            }`}
          >
            Через 3 часа
          </button>

          <button
            type="button"
            onClick={() => handleSelectPreset('midnight')}
            className={`px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-all ${
              preset === 'midnight'
                ? 'bg-foreground text-background shadow-sm'
                : 'bg-secondary text-foreground hover:bg-secondary/80'
            }`}
          >
            На след. день
          </button>

          <button
            type="button"
            onClick={() => {
              haptic.selection();
              setIsCalendarDrawerOpen(true);
            }}
            className={`px-3.5 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all ${
              preset === 'custom'
                ? 'bg-foreground text-background shadow-sm'
                : 'bg-secondary text-muted-foreground hover:text-foreground'
            }`}
          >
            <CalendarBlank size={14} weight="bold" />
            {preset === 'custom' && customTimeLabel ? customTimeLabel : 'Другое'}
          </button>
        </div>
      </div>

      {/* Google Calendar Date & Time Drawer */}
      <GoogleCalendarTimeDrawer
        isOpen={isCalendarDrawerOpen}
        onClose={() => setIsCalendarDrawerOpen(false)}
        initialDate={customDate}
        initialTime={customTime}
        onConfirm={handleCustomConfirm}
      />
    </>
  );
}
