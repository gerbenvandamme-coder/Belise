'use client';

import { Check } from 'lucide-react';

export type BookingStep = 1 | 2 | 3;

const LABELS: Record<BookingStep, string> = { 1: 'Behandeling', 2: 'Moment', 3: 'Afronden' };
const STEPS: readonly BookingStep[] = [1, 2, 3];

const FOCUS_RING =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';

/** Voortgang op gsm en tablet. Op een groot scherm staan de drie stappen gewoon onder elkaar. */
export function StepIndicator({
  current,
  reachable,
  onSelect,
}: {
  current: BookingStep;
  /** Verste stap die al kan met de huidige keuzes. */
  reachable: BookingStep;
  onSelect: (step: BookingStep) => void;
}) {
  return (
    <nav aria-label="Stappen" className="lg:hidden">
      <ol className="grid grid-cols-3 gap-2">
        {STEPS.map((step) => {
          const active = step === current;
          const done = step < current;
          return (
            <li key={step} className="relative">
              {/* De lijn wordt getrokken zodra je aan de stap begint, en trekt terug als je teruggaat. */}
              <span
                aria-hidden="true"
                className={`pointer-events-none absolute inset-x-0 top-0 h-0.5 origin-left bg-accent transition-transform duration-500 ease-luxe motion-reduce:transition-none ${
                  active || done ? 'scale-x-100' : 'scale-x-0'
                }`}
              />
              <button
                type="button"
                aria-current={active ? 'step' : undefined}
                disabled={step > reachable}
                onClick={() => onSelect(step)}
                className={`flex w-full items-center gap-1.5 border-t-2 border-taupe/50 pb-2 pt-3 text-left text-[13px] font-medium transition-colors motion-reduce:transition-none ${FOCUS_RING} ${active ? 'text-primary' : done ? 'text-accent-dark' : 'text-primary/65'}`}
              >
                {done ? <Check size={14} aria-hidden="true" /> : <span className="tabular-nums">{step}.</span>}
                {LABELS[step]}
                {done && <span className="sr-only"> (klaar)</span>}
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/** Een afgeronde stap, dichtgeklapt tot één regel die je kunt wijzigen. */
export function StepRecap({
  label,
  value,
  detail,
  onEdit,
}: {
  label: string;
  value: string;
  detail?: string;
  onEdit: () => void;
}) {
  return (
    <div className="drop-in flex items-start justify-between gap-4 border-b border-taupe/40 py-3.5">
      <p className="min-w-0 text-sm text-primary">
        <span className="sr-only">{label}: </span>
        <span className="block font-medium">{value}</span>
        {detail && <span className="mt-0.5 block text-primary/70">{detail}</span>}
      </p>
      <button
        type="button"
        onClick={onEdit}
        aria-label={`Wijzig ${label.toLowerCase()}`}
        className={`-my-2 shrink-0 py-2 text-sm font-medium text-accent-dark underline underline-offset-4 ${FOCUS_RING}`}
      >
        Wijzig
      </button>
    </div>
  );
}
