import { cx } from './ui';

export function LogoMark({ size = 34, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={cx('shrink-0', className)}
    >
      <rect width="64" height="64" rx="17" fill="#0b141a" />
      <path
        d="M16 18.5C16 16.57 17.57 15 19.5 15h25C46.43 15 48 16.57 48 18.5v17c0 1.93-1.57 3.5-3.5 3.5H31.8L20 48v-9h-.5A3.5 3.5 0 0 1 16 35.5v-17Z"
        fill="#25d366"
      />
      <path
        d="M24 26.5h16M24 32.5h10"
        stroke="#0b141a"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <circle cx="43" cy="45" r="6.5" fill="#faf9f5" />
      <path d="M43 41.5v7M39.5 45h7" stroke="#128c4a" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}

export function Logo({ light = false, compact = false }: { light?: boolean; compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <LogoMark size={compact ? 30 : 34} />
      <span className="flex flex-col leading-none">
        <span
          className={cx(
            'font-display font-semibold tracking-[-0.02em]',
            compact ? 'text-[19px]' : 'text-[22px]',
            light ? 'text-canvas' : 'text-ink'
          )}
        >
          Lwazi
        </span>
        {!compact && (
          <span
            className={cx(
              'mt-0.5 text-[9.5px] font-semibold uppercase tracking-[0.18em]',
              light ? 'text-[#8fa0a8]' : 'text-muted'
            )}
          >
            WhatsApp AI
          </span>
        )}
      </span>
    </span>
  );
}
