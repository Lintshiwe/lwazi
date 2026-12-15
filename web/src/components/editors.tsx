import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { DAYS, DEFAULT_HOURS, INDUSTRIES } from '../lib/format';
import type { Button, DayHours } from '../types';
import { Button as UiButton, Input, Select } from './ui';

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

export const MAX_MENU_OPTIONS = 12;

export function WelcomeButtonsEditor({
  value,
  onChange,
}: {
  value: Button[];
  onChange: (next: Button[]) => void;
}) {
  const rows = value.length > 0 ? value : [];

  const updateRow = (index: number, patch: Partial<Button>) => {
    onChange(
      rows.map((row, i) =>
        i === index ? { ...row, ...patch, id: row.id || `btn_${i + 1}` } : row
      )
    );
  };

  const removeRow = (index: number) => {
    onChange(rows.filter((_, i) => i !== index).map((row, i) => ({ ...row, id: row.id || `btn_${i + 1}` })));
  };

  const addRow = () => {
    if (rows.length >= MAX_MENU_OPTIONS) return;
    onChange([...rows, { id: `btn_${rows.length + 1}`, text: '' }]);
  };

  return (
    <div className="space-y-2.5">
      {rows.map((row, index) => (
        <div key={index} className="grid grid-cols-[28px_64px_1fr_28px] items-center gap-2 sm:grid-cols-[28px_72px_minmax(0,1fr)_minmax(0,1.15fr)_32px]">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-paper text-xs font-semibold text-muted">
            {index + 1}
          </span>
          <Input
            value={row.icon || ''}
            maxLength={8}
            aria-label={`Menu option ${index + 1} icon`}
            placeholder="Icon"
            title="Optional decorative emoji or symbol, for example a star, leaf, phone or clock"
            onChange={(event) => updateRow(index, { icon: event.target.value })}
            className="px-2 text-center text-sm"
          />
          <Input
            value={row.text}
            maxLength={40}
            aria-label={`Menu option ${index + 1} label`}
            placeholder={
              index === 0 ? 'Book an appointment' : index === 1 ? 'See prices' : 'Menu option'
            }
            onChange={(event) => updateRow(index, { text: event.target.value })}
          />
          <Input
            value={row.url || ''}
            maxLength={400}
            aria-label={`Menu option ${index + 1} website link`}
            placeholder="Optional link: https://..."
            onChange={(event) => updateRow(index, { url: event.target.value })}
            className="col-span-2 col-start-2 sm:col-span-1 sm:col-start-auto"
          />
          <button
            type="button"
            onClick={() => removeRow(index)}
            aria-label="Remove menu option"
            className="col-start-4 row-start-1 rounded-lg p-2 text-muted transition hover:bg-[#fbeaea] hover:text-danger sm:col-start-auto sm:row-start-auto"
          >
            <Trash2 size={16} />
          </button>
        </div>
      ))}
      {rows.length === 0 && (
        <p className="rounded-lg border border-dashed border-line bg-paper/60 px-3.5 py-3 text-xs leading-relaxed text-muted">
          No menu options yet. Add up to 12 options with an optional decorative icon and website link.
          Up to 3 plain options become tappable WhatsApp buttons on supported engines; more options,
          or options with links, fall back to a poll or a numbered text menu with clickable links.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <UiButton
          type="button"
          variant="secondary"
          size="sm"
          icon={<Plus size={15} />}
          disabled={rows.length >= MAX_MENU_OPTIONS}
          onClick={addRow}
        >
          Add menu option ({rows.length}/{MAX_MENU_OPTIONS})
        </UiButton>
        <span className="text-[11px] text-muted">
          Each option can have an icon and an optional link to your website or booking page.
        </span>
      </div>
    </div>
  );
}

const PRESET_INDUSTRIES = INDUSTRIES.filter((item) => item.value !== 'other');

/** Business type picker with presets plus a free-text option for any other industry. */
export function IndustrySelect({
  value,
  onChange,
}: {
  value: string;
  onChange: (next: string) => void;
}) {
  const isPreset = value === '' || PRESET_INDUSTRIES.some((item) => item.value === value);
  const [custom, setCustom] = useState(!isPreset);

  return (
    <div className="space-y-2">
      <Select
        value={!isPreset || value === 'other' ? '__custom__' : value}
        onChange={(event) => {
          const next = event.target.value;
          if (next === '__custom__') {
            setCustom(true);
            if (isPreset) onChange('');
            return;
          }
          setCustom(false);
          onChange(next);
        }}
      >
        <option value="">Not set</option>
        {PRESET_INDUSTRIES.map((item) => (
          <option key={item.value} value={item.value}>
            {item.label}
          </option>
        ))}
        <option value="__custom__">Other / custom business type</option>
      </Select>
      {custom && (
        <Input
          value={!isPreset && value !== 'other' ? value : ''}
          maxLength={80}
          placeholder="e.g. Law firm, pet grooming, photographer"
          aria-label="Custom business type"
          onChange={(event) => onChange(event.target.value)}
        />
      )}
    </div>
  );
}
