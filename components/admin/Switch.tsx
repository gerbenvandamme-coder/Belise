'use client';

import { FOCUS_RING } from '@/lib/admin/ui';

type SwitchProps = {
  checked: boolean;
  label: string;
  onChange: () => void;
  disabled?: boolean;
  /** Rood wanneer 'aan' iets beperkt, zoals een blokkade. */
  tone?: 'accent' | 'danger';
};

/** Eén schakelaar voor het hele beheerpaneel. Het tikvlak is 48px hoog, de schakelaar zelf kleiner. */
export default function Switch({ checked, label, onChange, disabled, tone = 'accent' }: SwitchProps) {
  const on = tone === 'danger' ? 'bg-red-700' : 'bg-accent';
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={onChange}
      className={`inline-flex min-h-12 shrink-0 items-center rounded-full disabled:opacity-50 ${FOCUS_RING}`}
    >
      <span
        aria-hidden="true"
        className={`relative h-8 w-14 rounded-full transition-colors motion-reduce:transition-none ${
          checked ? on : 'bg-stone-400'
        }`}
      >
        <span
          className={`absolute left-1 top-1 h-6 w-6 rounded-full bg-white shadow transition-transform motion-reduce:transition-none ${
            checked ? 'translate-x-6' : ''
          }`}
        />
      </span>
    </button>
  );
}
