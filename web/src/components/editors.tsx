import { Plus, Trash2 } from 'lucide-react';
import { DAYS, DEFAULT_HOURS } from '../lib/format';
import type { Button, DayHours } from '../types';
import { Button as UiButton, Input } from './ui';

export function hoursForTenant(
  stored: Record<string, DayHours> | null | undefined
): Record<string, DayHours> {
  const result: Record<string, DayHours> = {};
  for (const day of DAYS) {
    const fallback = DEFAULT_HOURS[day.key as keyof typeof DEFAULT_HOURS];
    const existing = stored?.[day.key];
    result[day.key] = existing
      ? { open: existing.open || '09:00', close: existing.close || '17:00', closed: Boolean(existing.closed) }
      : { ...fallback };
  }
  return result;
}

export function HoursEditor({
  value,
  onChange,
}: {
  value: Record<string, DayHours>;
  onChange: (next: Record<string, DayHours>) => void;
}) {
  const update = (key: string, patch: Partial<DayHours>) => {
    onChange({ ...value, [key]: { ...value[key], ...patch } });
  };

  return (
    <div className="overflow-hidden rounded-xl border border-line bg-white">
      {DAYS.map((day, index) => {
        const hours = value[day.key] || DEFAULT_HOURS[day.key as keyof typeof DEFAULT_HOURS];
        return (
          <div
            key={day.key}
            className={`flex flex-col gap-2 px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between ${
              index > 0 ? 'border-t border-line-soft' : ''
            }`}
          >
            <div className="flex items-center gap-3">
              <button
                type="button"
                role="switch"
                aria-checked={!hours.closed}
                aria-label={`${day.label} open`}
                onClick={() => update(day.key, { closed: !hours.closed })}
                className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                  hours.closed ? 'bg-[#d8d2c8]' : 'bg-brand-dark'
                }`}
              >
                <span
                  className="inline-block rounded-full bg-white shadow transition-transform"
                  style={{
                    width: 14,
                    height: 14,
                    transform: hours.closed ? 'translateX(3px)' : 'translateX(19px)',
                  }}
                />
              </button>
              <span className="w-24 text-sm font-medium text-ink">{day.label}</span>
            </div>
            {hours.closed ? (
              <span className="pl-12 text-xs font-medium uppercase tracking-wide text-muted sm:pl-0">
                Closed
              </span>
            ) : (
              <div className="flex items-center gap-2 pl-12 sm:pl-0">
                <Input
                  type="time"
                  aria-label={`${day.label} opening time`}
                  value={hours.open}
                  onChange={(event) => update(day.key, { open: event.target.value })}
                  className="w-[118px] px-2.5 py-1.5 text-[13px]"
                />
                <span className="text-xs text-muted">to</span>
                <Input
                  type="time"
                  aria-label={`${day.label} closing time`}
                  value={hours.close}
                  onChange={(event) => update(day.key, { close: event.target.value })}
                  className="w-[118px] px-2.5 py-1.5 text-[13px]"
                />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function WelcomeButtonsEditor({
  value,
  onChange,
}: {
  value: Button[];
  onChange: (next: Button[]) => void;
}) {
  const rows = value.length > 0 ? value : [];

  const updateRow = (index: number, text: string) => {
    onChange(
      rows.map((row, i) =>
        i === index ? { id: row.id || `btn_${i + 1}`, text } : row
      )
    );
  };

  const removeRow = (index: number) => {
    onChange(rows.filter((_, i) => i !== index).map((row, i) => ({ ...row, id: row.id || `btn_${i + 1}` })));
  };

  const addRow = () => {
    if (rows.length >= 3) return;
    onChange([...rows, { id: `btn_${rows.length + 1}`, text: '' }]);
  };

  return (
    <div className="space-y-2.5">
      {rows.map((row, index) => (
        <div key={index} className="flex items-center gap-2">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-paper text-xs font-semibold text-muted">
            {index + 1}
          </span>
          <Input
            value={row.text}
            maxLength={20}
            placeholder={
              index === 0 ? 'Book an appointment' : index === 1 ? 'See prices' : 'Talk to a human'
            }
            onChange={(event) => updateRow(index, event.target.value)}
          />
          <button
            type="button"
            onClick={() => removeRow(index)}
            aria-label="Remove button"
            className="rounded-lg p-2 text-muted transition hover:bg-[#fbeaea] hover:text-danger"
          >
            <Trash2 size={16} />
          </button>
        </div>
      ))}
      {rows.length === 0 && (
        <p className="rounded-lg border border-dashed border-line bg-paper/60 px-3.5 py-3 text-xs leading-relaxed text-muted">
          No quick-reply buttons yet. Add up to three short options customers can tap in WhatsApp.
        </p>
      )}
      <UiButton
        type="button"
        variant="secondary"
        size="sm"
        icon={<Plus size={15} />}
        disabled={rows.length >= 3}
        onClick={addRow}
      >
        Add button ({rows.length}/3)
      </UiButton>
    </div>
  );
}
