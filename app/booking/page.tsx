'use client';

import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, Check, Clock, Loader2, Plus, X } from 'lucide-react';
import BookingCalendar from '@/components/BookingCalendar';
import { StepIndicator, StepRecap, type BookingStep } from '@/components/BookingSteps';
import PageHeader from '@/components/PageHeader';
import PhotoConsentCheckbox from '@/components/PhotoConsentCheckbox';
import PhotoDropzone from '@/components/PhotoDropzone';
import TimeSlotPicker from '@/components/TimeSlotPicker';
import { describeDesign } from '@/lib/bookings/design';
import type { NailDesign } from '@/lib/bookings/types';
import {
  clearInspiration,
  fetchInspirationFile,
  loadInspiration,
} from '@/lib/inspirationHandoff';
import { clearNailDesign, loadNailDesign } from '@/lib/nailDesignHandoff';
import { clearPendingBooking, loadPendingBooking, savePendingBooking } from '@/lib/pendingBooking';
import { parseDateKey, toDateKey } from '@/lib/schedule';
import { supabase } from '@/lib/supabase';
import { removeBookingReferences, uploadBookingReference } from '@/lib/supabaseStorage';
import { useTreatmentCategories } from '@/lib/useTreatmentCategories';
import { conflictReason, rulesOf, sanitizeSelection, toggleWithRules } from '@/lib/treatmentRules';
import { loadOpenDays, NO_OPEN_DAYS, type OpenDays } from '@/lib/whitelist';
import {
  LENGTH_LABELS,
  LENGTH_OPTIONS,
  TREATMENT_CATEGORIES,
  formatDurationRange,
  formatPrice,
  formatPriceRange,
  getDurationRange,
  getPriceEuro,
  getPriceRange,
  getTotalDurationMin,
  hasLengthOptions,
  type LengthOption,
  type TreatmentCategory,
  type TreatmentCategoryId,
  type TreatmentItem,
  visibleCategories,
} from '@/lib/treatments';

type BookableTreatment = TreatmentItem & {
  categoryId: TreatmentCategoryId;
};

/** Een gekozen behandeling met de prijs en duur die bij de gekozen lengte horen. */
type PricedTreatment = {
  id: string;
  title: string;
  length: LengthOption | null;
  lengthRequired: boolean;
  priceEuro: number;
  durationMinutes: number;
};

function getTreatmentLabel(treatment: PricedTreatment): string {
  return treatment.length
    ? `${treatment.title} (${LENGTH_LABELS[treatment.length]})`
    : treatment.title;
}

// Zonder lengtekeuze tonen we het bereik, met lengtekeuze de exacte waarde.
function getRowPrice(treatment: TreatmentItem, length: LengthOption | null): string {
  if (hasLengthOptions(treatment) && length === null) {
    const { min, max } = getPriceRange(treatment);
    return formatPriceRange(min, max);
  }
  return formatPrice(getPriceEuro(treatment, length));
}

function getRowDuration(treatment: TreatmentItem, length: LengthOption | null): string {
  if (hasLengthOptions(treatment) && length === null) {
    const { min, max } = getDurationRange(treatment);
    return formatDurationRange(min, max);
  }
  return formatDurationRange(
    getTotalDurationMin(treatment, length),
    getTotalDurationMin(treatment, length),
  );
}

// Maximale lengte van de samengestelde behandelingsnaam.
const MAX_SERVICE_LABEL_LENGTH = 100;
const SERVICE_LABEL_SEPARATOR = ' + ';
const DEFAULT_CATEGORY_ID: TreatmentCategoryId = 'nails';

/** Index van alle boekbare behandelingen op id, voor de vaste of de geladen prijslijst. */
function buildBookableIndex(
  categories: readonly TreatmentCategory[],
): Map<string, BookableTreatment> {
  return new Map(
    categories.flatMap((category) =>
      category.treatments.map((treatment): [string, BookableTreatment] => [
        treatment.id,
        { ...treatment, categoryId: category.id },
      ]),
    ),
  );
}

// Enkel voor de beginkeuze uit de URL. De ids in de vaste lijst en in public.services zijn gelijk.
const STATIC_BOOKABLE_BY_ID = buildBookableIndex(TREATMENT_CATEGORIES);

type FormValues = {
  clientNotes: string;
  /** Toestemming om foto's van het resultaat te delen. Standaard uit; de database zet ze in het profiel. */
  photoSocialConsent: boolean;
  /** Uitdrukkelijk verzoek om uitvoering binnen de herroepingstermijn (art. VI.49 WER). */
  earlyPerformanceConsent: boolean;
};

const EMPTY_FORM: FormValues = { clientNotes: '', photoSocialConsent: false, earlyPerformanceConsent: false };
const FALLBACK_ERROR = 'Er ging iets mis. Probeer het later opnieuw.';

const SECTION_HEADING = 'outline-none font-serif text-2xl font-normal text-primary';
const INPUT_CLASS =
  'mt-2 w-full rounded-2xl border border-taupe/50 bg-canvas px-4 py-3 text-sm text-primary placeholder:text-primary/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';
const FOCUS_RING =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';

function isTreatmentCategoryId(value: string | null): value is TreatmentCategoryId {
  return TREATMENT_CATEGORIES.some((category) => category.id === value);
}

type InitialSelection = {
  categoryId: TreatmentCategoryId;
  treatmentIds: string[];
};

// Een item in de URL heeft voorrang en bepaalt ook de categorie. Onbekende waarden vallen terug op de standaard.
function getInitialSelection(
  categoryParam: string | null,
  itemParam: string | null,
): InitialSelection {
  // ?item=a of ?item=a,b,c (meerdere behandelingen gekozen op /behandelingen).
  const items = (itemParam ?? '')
    .split(',')
    .map((id) => STATIC_BOOKABLE_BY_ID.get(id.trim()))
    .filter((found): found is NonNullable<typeof found> => Boolean(found));
  const unique = items.filter((found, index) => items.findIndex((other) => other.id === found.id) === index);
  if (unique.length > 0) {
    return { categoryId: unique[0].categoryId, treatmentIds: unique.map((found) => found.id) };
  }
  if (isTreatmentCategoryId(categoryParam)) return { categoryId: categoryParam, treatmentIds: [] };
  return { categoryId: DEFAULT_CATEGORY_ID, treatmentIds: [] };
}

const MOMENT_FORMAT = new Intl.DateTimeFormat('nl-BE', { weekday: 'long', day: 'numeric', month: 'long' });

const SLOT_UNAVAILABLE_CODE = 'SLOT_UNAVAILABLE';
const SLOT_UNAVAILABLE_MESSAGE = 'Dit tijdslot is net bezet. Kies een andere tijd.';

/** Vertaalt een fout van de create_booking RPC naar een melding voor de klant. */
function readBookingError(error: { message: string; code?: string; hint?: string }): {
  message: string;
  slotLost: boolean;
} {
  if (error.message.includes('ONLINE_BOOKING_BLOCKED')) {
    return {
      message: 'Online boeken is voor jouw account niet mogelijk. Stuur de salon een bericht via WhatsApp of Instagram om een afspraak te maken.',
      slotLost: false,
    };
  }
  if (error.message.includes('MAX_OPEN_BOOKINGS')) {
    return {
      message: error.hint || 'Je hebt al 2 afspraken gepland. Na je volgende afspraak kun je opnieuw boeken.',
      slotLost: false,
    };
  }
  if (error.message.includes(SLOT_UNAVAILABLE_CODE)) {
    return { message: SLOT_UNAVAILABLE_MESSAGE, slotLost: true };
  }
  if (error.code === '42501') {
    return { message: 'Je sessie is verlopen. Log opnieuw in om te boeken.', slotLost: false };
  }
  // De functie gooit bij ongeldige invoer (22023) een Nederlandse melding.
  if ((error.code === '22023' || error.code === 'P0001') && error.message) {
    return { message: error.message, slotLost: false };
  }
  return { message: FALLBACK_ERROR, slotLost: false };
}

function isLengthOption(value: string): value is LengthOption {
  return Object.prototype.hasOwnProperty.call(LENGTH_LABELS, value);
}

/** Telt minuten op bij 'HH:MM'. Geeft null als de eindtijd niet meer op dezelfde dag valt. */
function addMinutesToTime(time: string, minutes: number): string | null {
  const match = /^(\d{1,2}):(\d{2})/.exec(time);
  if (!match) return null;
  const total = Number(match[1]) * 60 + Number(match[2]) + minutes;
  if (total >= 24 * 60) return null;
  const hours = String(Math.floor(total / 60)).padStart(2, '0');
  const mins = String(total % 60).padStart(2, '0');
  return `${hours}:${mins}`;
}

function scrollToSection(id: string) {
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  document
    .getElementById(id)
    ?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
}

/** Op een groot scherm (Tailwind lg) staan alle stappen onder elkaar. */
const isDesktop = () => window.matchMedia('(min-width: 1024px)').matches;

/** ?dag=JJJJ-MM-DD, vanaf de vrije dagen op de homepage. Een dag in het verleden telt niet. */
function getInitialDate(param: string | null): Date | null {
  const parsed = param ? parseDateKey(param) : null;
  return parsed && toDateKey(parsed) >= toDateKey(new Date()) ? parsed : null;
}

const toStep = (param: string | null): BookingStep | null =>
  param === '1' ? 1 : param === '2' ? 2 : param === '3' ? 3 : null;

type BookingSummaryProps = {
  /** Stap die op gsm in beeld is. */
  step: BookingStep;
  selected: readonly PricedTreatment[];
  totalDurationMinutes: number;
  totalPriceEuro: number;
  serviceTooLong: boolean;
  lengthMissing: boolean;
  /** Gekozen dag en uur, bv. 'dinsdag 29 december om 10:30'. */
  moment: string | null;
  hasDate: boolean;
  onRemove: (id: string) => void;
  onNext: () => void;
};

function BookingSummary({
  step,
  selected,
  totalDurationMinutes,
  totalPriceEuro,
  serviceTooLong,
  lengthMissing,
  moment,
  hasDate,
  onRemove,
  onNext,
}: BookingSummaryProps) {
  const hasSelection = selected.length > 0;
  const onMobile = hasSelection && step < 3;

  return (
    <aside
      aria-labelledby="booking-summary-heading"
      className={`fixed inset-x-0 bottom-0 z-40 border-t border-taupe/40 bg-card/95 px-6 py-3 shadow-[0_-12px_30px_-18px_rgba(28,25,23,0.35)] backdrop-blur lg:sticky lg:top-24 lg:z-auto lg:block lg:self-start lg:rounded-3xl lg:border lg:p-6 lg:shadow-luxe ${
        onMobile ? '' : 'hidden'
      }`}
    >
      <h2
        id="booking-summary-heading"
        className="sr-only font-serif text-xl text-stone-900 lg:not-sr-only"
      >
        Jouw afspraak
      </h2>

      {hasSelection ? (
        <ul className="mt-3 hidden flex-col gap-2 lg:flex">
          {selected.map((treatment) => (
            <li
              key={treatment.id}
              className="flex items-center justify-between gap-2 rounded-xl bg-canvas py-2 pl-3 pr-2 text-sm text-primary"
            >
              <span className="min-w-0 truncate">{getTreatmentLabel(treatment)}</span>
              <button
                type="button"
                onClick={() => onRemove(treatment.id)}
                aria-label={`${treatment.title} verwijderen`}
                className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-primary/70 transition-colors hover:bg-accent-soft hover:text-accent-dark ${FOCUS_RING}`}
              >
                <X size={14} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-sm text-primary/70">Nog geen behandeling gekozen.</p>
      )}

      <div className="flex items-center justify-between gap-4 lg:mt-5 lg:flex-col lg:items-stretch">
        {/* Op gsm één compacte regel; de details staan in de stap zelf. */}
        <p className="min-w-0 text-sm text-primary/75 lg:hidden">
          <span className="block font-medium text-primary">
            {step === 2 && moment
              ? moment
              : `${selected.length} behandeling${selected.length === 1 ? '' : 'en'}`}
          </span>
          {totalDurationMinutes} min, {formatPrice(totalPriceEuro)}
        </p>
        <dl className="hidden flex-col gap-2 text-sm lg:flex">
          <div className="flex items-baseline gap-2">
            <dt className="text-primary/70">Duur</dt>
            <dd className="whitespace-nowrap font-medium text-primary">{totalDurationMinutes} min</dd>
          </div>
          <div className="flex items-baseline gap-2">
            <dt className="text-primary/70">Totaal</dt>
            <dd className="font-serif text-lg text-primary">{formatPrice(totalPriceEuro)}</dd>
          </div>
          {moment && (
            <div className="flex items-baseline gap-2">
              <dt className="text-primary/70">Wanneer</dt>
              <dd className="font-medium text-primary">{moment}</dd>
            </div>
          )}
        </dl>

        <button
          type="button"
          onClick={onNext}
          disabled={!hasSelection || serviceTooLong || lengthMissing}
          className={`inline-flex shrink-0 items-center justify-center rounded-full bg-accent px-5 py-3 text-sm font-medium text-white shadow-sm transition-colors duration-200 hover:bg-accent-dark disabled:cursor-not-allowed disabled:bg-accent/40 motion-reduce:transition-none ${FOCUS_RING}`}
        >
          <span className="lg:hidden">{step === 1 ? 'Kies een moment' : moment ? 'Verder' : hasDate ? 'Kies een uur' : 'Kies een dag'}</span>
          <span className="hidden lg:inline">{moment ? 'Naar afronden' : 'Kies een moment'}</span>
        </button>
      </div>

      {serviceTooLong && (
        <p role="alert" className="mt-3 text-xs leading-relaxed text-red-700">
          Deze combinatie is te lang voor één afspraak. Verwijder een behandeling.
        </p>
      )}

      {lengthMissing && (
        <p role="alert" className="mt-3 text-xs leading-relaxed text-red-700">
          Kies een haarlengte (Kort, Midden of Lang) voor elke haarbehandeling.
        </p>
      )}
    </aside>
  );
}

function BookingFlow() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { categories: allCategories, loaded: categoriesLoaded } = useTreatmentCategories();
  const categories = useMemo(() => visibleCategories(allCategories), [allCategories]);
  const bookableById = useMemo(() => buildBookableIndex(categories), [categories]);
  const rules = useMemo(() => rulesOf(bookableById.values()), [bookableById]);
  const [initial] = useState(() =>
    getInitialSelection(searchParams.get('category'), searchParams.get('item')),
  );

  const [activeCategoryId, setActiveCategoryId] = useState<TreatmentCategoryId>(
    initial.categoryId,
  );
  const [selectedIds, setSelectedIds] = useState<string[]>(initial.treatmentIds);
  const [replacedNotice, setReplacedNotice] = useState<string | null>(null);
  const [lengthById, setLengthById] = useState<Partial<Record<string, LengthOption>>>({});
  const [date, setDate] = useState<Date | null>(() => getInitialDate(searchParams.get('dag')));
  const [time, setTime] = useState<string | null>(null);
  const [form, setForm] = useState<FormValues>(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [openDays, setOpenDays] = useState<OpenDays>(NO_OPEN_DAYS);
  const [openDaysError, setOpenDaysError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadOpenDays(toDateKey(new Date()))
      .then((days) => {
        if (!cancelled) setOpenDays(days);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setOpenDaysError(error instanceof Error ? error.message : FALLBACK_ERROR);
      });

    return () => {
      cancelled = true;
    };
  }, []);
  const [error, setError] = useState<string | null>(null);
  const [confirmationEmail, setConfirmationEmail] = useState<string | null>(null);
  const [mailSent, setMailSent] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [resumed, setResumed] = useState(false);

  // Ontwerp uit /designer, als de klant dat net gemaakt heeft.
  const [nailDesign, setNailDesign] = useState<NailDesign | null>(null);
  useEffect(() => {
    setNailDesign(loadNailDesign());
  }, []);

  function removeNailDesign() {
    clearNailDesign();
    setNailDesign(null);
  }
  const [nowPhoto, setNowPhoto] = useState<File | null>(null);
  const [inspirationPhoto, setInspirationPhoto] = useState<File | null>(null);
  /** Titel van de portfoliofoto die via "Boek iets als dit" meegaat. */
  const [inspirationTitle, setInspirationTitle] = useState<string | null>(null);
  useEffect(() => {
    const inspiration = loadInspiration();
    if (!inspiration) return;
    let cancelled = false;
    void fetchInspirationFile(inspiration).then((file) => {
      if (cancelled || !file) return;
      setInspirationPhoto((current) => current ?? file);
      setInspirationTitle(inspiration.title);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  function changeInspirationPhoto(file: File | null) {
    setInspirationPhoto(file);
    setInspirationTitle(null);
    clearInspiration();
  }

  // Een net bezet uur mag niet opnieuw aangeboden worden: haal de vrije uren dan opnieuw op.
  const [slotsVersion, setSlotsVersion] = useState(0);

  useEffect(() => {
    let cancelled = false;

    supabase.auth.getUser().then(({ data }) => {
      if (cancelled) return;
      setUserId(data.user?.id ?? null);
      setUserEmail(data.user?.email ?? null);
      setAuthChecked(true);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, authSession) => {
      setUserId(authSession?.user.id ?? null);
      setUserEmail(authSession?.user.email ?? null);
    });

    return () => {
      cancelled = true;
      listener.subscription.unsubscribe();
    };
  }, []);

  // Na de magic link komt de klant terug met ?resume=1. Dan zetten we de bewaarde keuze terug.
  const resumeRequested = searchParams.get('resume') === '1';
  const [resumeChecked, setResumeChecked] = useState(false);
  useEffect(() => {
    // Wacht op de actuele tarieven, zodat een bewaarde keuze niet wegvalt.
    if (!resumeRequested || !categoriesLoaded) return;
    setResumeChecked(true);
    const pending = loadPendingBooking();
    if (!pending) return;

    const ids = pending.selectedIds.filter((id) => bookableById.has(id));
    const lengths: Partial<Record<string, LengthOption>> = {};
    for (const [id, length] of Object.entries(pending.lengthById)) {
      if (bookableById.has(id) && isLengthOption(length)) lengths[id] = length;
    }
    const firstTreatment = ids[0] ? bookableById.get(ids[0]) : undefined;

    setSelectedIds(sanitizeSelection(ids, rules));
    setLengthById(lengths);
    if (firstTreatment) setActiveCategoryId(firstTreatment.categoryId);
    setDate(parseDateKey(pending.dateKey));
    setTime(pending.time);
    setForm({
      clientNotes: pending.clientNotes,
      photoSocialConsent: pending.photoSocialConsent,
      earlyPerformanceConsent: false,
    });
    setResumed(true);
  }, [resumeRequested, categoriesLoaded, bookableById, rules]);

  // Behandelingen die de salon zelf toevoegde, staan niet in de vaste lijst. Die uit de URL
  // kiezen we voor zodra de actuele tarieven geladen zijn.
  const itemParam = searchParams.get('item');
  const itemsApplied = useRef(false);
  useEffect(() => {
    if (!categoriesLoaded || itemsApplied.current) return;
    itemsApplied.current = true;
    if (resumeRequested) return;
    const added = (itemParam ?? '')
      .split(',')
      .map((id) => id.trim())
      .filter((id) => !STATIC_BOOKABLE_BY_ID.has(id) && bookableById.has(id));
    // Ook zonder nieuwe behandelingen: de combinatieregels van de salon kennen we nu pas.
    setSelectedIds((previous) => sanitizeSelection([...previous, ...added], rules));
    if (added.length === 0) return;
    setTime(null);
    if (initial.treatmentIds.length === 0) {
      setActiveCategoryId(bookableById.get(added[0])?.categoryId ?? DEFAULT_CATEGORY_ID);
    }
  }, [categoriesLoaded, bookableById, rules, itemParam, resumeRequested, initial]);

  const activeCategory = categories.find((category) => category.id === activeCategoryId);

  const selectedTreatments: PricedTreatment[] = selectedIds.flatMap((id) => {
    const treatment = bookableById.get(id);
    if (!treatment) return [];
    const lengthRequired = hasLengthOptions(treatment);
    const length = lengthRequired ? (lengthById[id] ?? null) : null;
    return [
      {
        id,
        title: treatment.title,
        length,
        lengthRequired,
        priceEuro: getPriceEuro(treatment, length),
        durationMinutes: getTotalDurationMin(treatment, length),
      },
    ];
  });
  const hasSelection = selectedTreatments.length > 0;
  const lengthMissing = selectedTreatments.some(
    (treatment) => treatment.lengthRequired && treatment.length === null,
  );
  const totalDurationMinutes = selectedTreatments.reduce(
    (sum, treatment) => sum + treatment.durationMinutes,
    0,
  );
  const totalPriceEuro = selectedTreatments.reduce((sum, treatment) => sum + treatment.priceEuro, 0);
  const serviceLabel = selectedTreatments.map(getTreatmentLabel).join(SERVICE_LABEL_SEPARATOR);
  const serviceTooLong = serviceLabel.length > MAX_SERVICE_LABEL_LENGTH;
  const canSubmit =
    hasSelection &&
    !lengthMissing &&
    !serviceTooLong &&
    date !== null &&
    time !== null &&
    authChecked &&
    !submitting;

  // Stappen op gsm. De stap staat in de URL, zodat de terugknop naar de vorige stap gaat.
  const reachableStep: BookingStep = !hasSelection || lengthMissing || serviceTooLong ? 1 : date && time ? 3 : 2;
  const stepParam = toStep(searchParams.get('stap'));
  // Wie van /behandelingen komt, koos al; wie net inlogde, was al klaar.
  const [startStep] = useState<BookingStep>(() =>
    initial.treatmentIds.length > 0 &&
    initial.treatmentIds.every((id) => {
      const treatment = STATIC_BOOKABLE_BY_ID.get(id);
      return treatment !== undefined && !hasLengthOptions(treatment);
    })
      ? 2
      : 1,
  );
  const wantedStep = stepParam ?? (resumed ? 3 : startStep);
  const step = Math.min(wantedStep, reachableStep) as BookingStep;

  const writeStep = (next: BookingStep, mode: 'push' | 'replace') => {
    const params = new URLSearchParams(window.location.search);
    params.set('stap', String(next));
    const url = `${window.location.pathname}?${params}`;
    if (mode === 'push') window.history.pushState(null, '', url);
    else window.history.replaceState(null, '', url);
  };

  // Klopt de stap niet (meer) met de keuzes, zet dan de URL recht. Anders springt het scherm
  // vanzelf verder zodra de klant iets kiest.
  const stepReady = !resumeRequested || resumeChecked;
  useEffect(() => {
    if (stepReady && wantedStep !== step) writeStep(step, 'replace');
  }, [stepReady, wantedStep, step]);

  // Nieuwe stap op gsm: begin bovenaan en geef schermlezers de titel van de stap.
  const shownStep = useRef(step);
  // Vooruit komt de stap van rechts, terug van links. Leeg bij het eerste laden en op desktop.
  const [stepMotion, setStepMotion] = useState('');
  useLayoutEffect(() => {
    if (shownStep.current === step) return;
    const forward = step > shownStep.current;
    shownStep.current = step;
    if (isDesktop()) return;
    setStepMotion(forward ? 'slide-next' : 'slide-prev');
    window.scrollTo({ top: 0, behavior: 'instant' });
    document.getElementById(`step-heading-${step}`)?.focus({ preventScroll: true });
  }, [step]);

  const goToStep = (next: BookingStep) => {
    if (isDesktop()) scrollToSection(`step-${next}`);
    else if (next !== step) writeStep(next, 'push');
  };
  const goNext = () => {
    const desktop = isDesktop();
    if (date && time && (desktop || step === 2)) goToStep(3);
    else if (desktop || step === 1) goToStep(2);
    else scrollToSection(date ? 'step-time' : 'step-2');
  };
  const stepClass = (own: BookingStep) => (step === own ? stepMotion : 'hidden lg:block');

  const moment = date && time ? `${MOMENT_FORMAT.format(date)} om ${time}` : null;
  // Zegt wat er nog ontbreekt, zodat een grijze knop nooit onverklaard blijft.
  const missingStep = !hasSelection
    ? 'Kies eerst een behandeling.'
    : lengthMissing
      ? 'Kies nog een haarlengte bij je behandeling.'
      : serviceTooLong
        ? 'Deze combinatie is te lang voor één afspraak. Verwijder een behandeling.'
        : !date
          ? 'Kies nog een dag.'
          : !time
            ? 'Kies nog een uur.'
            : null;

  // Elke wijziging in de selectie verandert de duur, dus het gekozen tijdslot vervalt.
  // Overlappende pakketten (bv. twee nagelsets) kunnen niet samen: de nieuwe keuze vervangt de oude.
  const toggleTreatment = (id: string) => {
    const result = toggleWithRules(selectedIds, id, rules);
    setSelectedIds(result.next);
    if (result.replaced.length > 0) {
      const names = result.replaced.map((other) => bookableById.get(other)?.title ?? other).join(' en ');
      setReplacedNotice(
        `${names} vervangen door ${bookableById.get(id)?.title ?? id}. ${conflictReason(id, result.replaced[0], rules) ?? ''}`.trim(),
      );
    } else {
      setReplacedNotice(null);
    }
    setTime(null);
  };

  // De lengte bepaalt prijs en duur, dus het gekozen tijdslot vervalt ook hier.
  const selectLength = (id: string, length: LengthOption) => {
    setLengthById((previous) => ({ ...previous, [id]: length }));
    setTime(null);
  };

  const selectDate = (next: Date) => {
    setDate(next);
    setTime(null);
    // Op gsm staan de uren onder de kalender, vaak net buiten beeld.
    if (!isDesktop()) window.setTimeout(() => scrollToSection('step-time'), 60);
  };

  const selectTime = (next: string) => {
    setTime(next);
    setError(null);
  };

  const updateField = <K extends keyof FormValues>(field: K, value: FormValues[K]) => {
    setForm((previous) => ({ ...previous, [field]: value }));
  };

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!date || !time || !hasSelection || lengthMissing || serviceTooLong) return;

    // Zonder sessie bewaren we de keuze en loggen we eerst in via een magic link.
    if (!userId) {
      const lengths: Record<string, string> = {};
      for (const [id, length] of Object.entries(lengthById)) {
        if (length) lengths[id] = length;
      }
      savePendingBooking({
        selectedIds,
        lengthById: lengths,
        dateKey: toDateKey(date),
        time,
        clientNotes: form.clientNotes,
        photoSocialConsent: form.photoSocialConsent,
      });
      router.push(`/account?next=${encodeURIComponent('/booking?resume=1')}`);
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (userError || !userData.user) {
        setUserId(null);
        setUserEmail(null);
        setError('Je sessie is verlopen. Log opnieuw in om te boeken.');
        return;
      }
      const user = userData.user;

      const endTime = addMinutesToTime(time, totalDurationMinutes);
      if (!endTime) {
        setError('Dit tijdslot past niet binnen één dag. Kies een andere tijd.');
        return;
      }

      // Elke poging krijgt een nieuw id, zodat een eerdere upload (upsert: false) niets blokkeert.
      const bookingId = crypto.randomUUID();

      let referenceNowPath: string | null;
      let inspirationPath: string | null;
      try {
        [referenceNowPath, inspirationPath] = await Promise.all([
          nowPhoto
            ? uploadBookingReference({ userId: user.id, bookingId, kind: 'now', file: nowPhoto })
            : Promise.resolve(null),
          inspirationPhoto
            ? uploadBookingReference({
                userId: user.id,
                bookingId,
                kind: 'inspiration',
                file: inspirationPhoto,
              })
            : Promise.resolve(null),
        ]);
      } catch (uploadError: unknown) {
        setError(
          uploadError instanceof Error
            ? uploadError.message
            : 'Upload mislukt. Probeer het opnieuw.',
        );
        return;
      }

      const { error: rpcError } = await supabase.rpc('create_booking', {
        p_booking_id: bookingId,
        p_booking_date: toDateKey(date),
        p_start_time: time,
        p_end_time: endTime,
        p_treatments: selectedTreatments.map((treatment) => ({
          id: treatment.id,
          title: treatment.title,
          label: getTreatmentLabel(treatment),
          length: treatment.length,
          price_euro: treatment.priceEuro,
          duration_min: treatment.durationMinutes,
        })),
        p_total_price: totalPriceEuro,
        p_client_notes: form.clientNotes.trim() || null,
        p_reference_now_path: referenceNowPath,
        p_inspiration_path: inspirationPath,
        p_photo_social_consent: form.photoSocialConsent,
        p_nail_design: nailDesign,
        p_early_performance_consent: form.earlyPerformanceConsent,
      });

      if (rpcError) {
        // Elke poging uploadt opnieuw onder een nieuw id; zonder opkuis blijven er foto's achter.
        void removeBookingReferences([referenceNowPath, inspirationPath]);
        const { message, slotLost } = readBookingError(rpcError);
        // Is het tijdslot weg, dan kiest de klant opnieuw een tijd.
        if (slotLost) {
          setTime(null);
          setSlotsVersion((version) => version + 1);
          if (isDesktop()) scrollToSection('step-time');
        }
        setError(message);
        return;
      }

      // Ontvangstmail + melding naar de salon. Lukt dat niet, dan blijft de aanvraag gewoon staan.
      const { error: mailError } = await supabase.functions.invoke('notify-booking', {
        body: { booking_id: bookingId, kind: 'requested' },
      });
      setMailSent(!mailError);

      clearPendingBooking();
      clearNailDesign();
      clearInspiration();
      setConfirmationEmail(user.email ?? 'je account');
    } catch {
      setError('Geen verbinding met de server. Probeer het opnieuw.');
    } finally {
      setSubmitting(false);
    }
  }

  // De bevestiging vervangt het lange formulier: begin bovenaan en geef schermlezers de titel.
  const confirmationRef = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    if (!confirmationEmail) return;
    window.scrollTo({ top: 0, behavior: 'instant' });
    confirmationRef.current?.focus({ preventScroll: true });
  }, [confirmationEmail]);

  if (confirmationEmail) {
    return (
      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col items-center px-6 py-20 text-center lg:py-28">
        <span className="confirm-badge flex h-16 w-16 items-center justify-center rounded-full bg-accent text-white">
          <svg viewBox="0 0 24 24" width={28} height={28} fill="none" aria-hidden="true">
            <path
              d="M20 6 9 17l-5-5"
              pathLength={1}
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
              className="confirm-check"
            />
          </svg>
        </span>
        <h1
          ref={confirmationRef}
          tabIndex={-1}
          className="mt-8 outline-none font-serif text-4xl font-normal leading-[1.08] tracking-[-0.015em] text-primary sm:text-5xl"
        >
          Afspraak aangevraagd
        </h1>
        <p className="mt-6 max-w-md text-base leading-relaxed text-primary/70">
          We hebben je aanvraag ontvangen{mailSent ? ` en een mail gestuurd naar ${confirmationEmail}` : ''}.
          Zodra Belise je afspraak bevestigt, krijg je daarvan een e-mail. Je volgt alles onder Mijn
          afspraken in je account.
        </p>
        <Link
          href="/"
          className={`mt-10 inline-flex items-center gap-2 rounded-full border border-primary/25 px-6 py-3 text-sm font-medium text-primary transition-colors hover:border-accent hover:bg-accent-soft hover:text-accent-dark ${FOCUS_RING}`}
        >
          <ArrowLeft size={16} aria-hidden="true" />
          Terug naar home
        </Link>
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-6 pb-36 pt-8 lg:pb-24 lg:pt-16">
      <div className={step === 1 ? '' : 'sr-only lg:not-sr-only'}>
        <PageHeader eyebrow="Afspraak maken" title="Boek je behandeling">
          <p>Kies een behandeling, een dag en een uur. Belise bevestigt je aanvraag via e-mail.</p>
        </PageHeader>
      </div>

      <div className={step === 1 ? 'mt-8 lg:hidden' : 'lg:hidden'}>
        <StepIndicator current={step} reachable={reachableStep} onSelect={goToStep} />
        {step > 1 && (
          <div className="mt-2">
            <StepRecap
              label="Behandeling"
              value={selectedTreatments.map(getTreatmentLabel).join(', ')}
              detail={`${totalDurationMinutes} min, ${formatPrice(totalPriceEuro)}`}
              onEdit={() => goToStep(1)}
            />
            {step === 3 && moment && (
              <StepRecap label="Moment" value={moment} onEdit={() => goToStep(2)} />
            )}
          </div>
        )}
      </div>

      <form
        onSubmit={handleSubmit}
        className="mt-8 grid gap-12 lg:mt-10 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-16"
      >
        <div className="min-w-0 lg:space-y-14">
          <section id="step-1" aria-labelledby="step-heading-1" className={`scroll-mt-28 ${stepClass(1)}`}>
            <h2 id="step-heading-1" tabIndex={-1} className={SECTION_HEADING}>
              <span className="hidden lg:inline">1. </span>Kies je behandeling
            </h2>

            <div
              role="tablist"
              aria-label="Categorieën"
              className="mt-4 flex gap-2 overflow-x-auto pb-1"
            >
              {categories.map((category) => {
                const active = category.id === activeCategoryId;
                return (
                  <button
                    key={category.id}
                    type="button"
                    role="tab"
                    id={`tab-${category.id}`}
                    aria-selected={active}
                    aria-controls="treatment-panel"
                    onClick={() => setActiveCategoryId(category.id)}
                    className={`shrink-0 whitespace-nowrap rounded-full border px-4 py-2 text-sm transition-colors duration-200 motion-reduce:transition-none ${FOCUS_RING} ${
                      active
                        ? 'border-accent bg-accent text-white'
                        : 'border-taupe/50 bg-card text-primary hover:border-accent hover:text-accent-dark'
                    }`}
                  >
                    {category.title}
                  </button>
                );
              })}
            </div>

            {replacedNotice && (
              <p
                role="status"
                className="drop-in mt-4 rounded-2xl border border-accent/30 bg-accent-soft px-4 py-3 text-sm text-accent-dark"
              >
                {replacedNotice}
              </p>
            )}

            <div
              role="tabpanel"
              id="treatment-panel"
              aria-labelledby={`tab-${activeCategoryId}`}
              className="mt-4 grid gap-3"
            >
              {activeCategory?.treatments.map((treatment) => {
                const selected = selectedIds.includes(treatment.id);
                const chosenLength = lengthById[treatment.id] ?? null;
                return (
                  <div key={treatment.id} className="grid gap-2">
                  <button
                    type="button"
                    aria-pressed={selected}
                    onClick={() => toggleTreatment(treatment.id)}
                    className={`flex items-center justify-between gap-4 rounded-2xl border px-5 py-4 text-left transition-colors duration-200 motion-reduce:transition-none active:scale-[0.99] ${FOCUS_RING} ${
                      selected
                        ? 'border-accent bg-accent text-white'
                        : 'border-taupe/50 bg-card text-primary hover:border-accent hover:bg-accent-soft'
                    }`}
                  >
                    <span className="min-w-0">
                      <span className="block text-sm font-medium">{treatment.title}</span>
                      <span
                        className={`mt-0.5 block text-xs ${
                          selected ? 'text-white/90' : 'text-primary/65'
                        }`}
                      >
                        {treatment.group}
                      </span>
                      <span
                        className={`mt-1 inline-flex items-center gap-1.5 text-xs ${
                          selected ? 'text-white/90' : 'text-primary/70'
                        }`}
                      >
                        <Clock size={12} aria-hidden="true" />
                        {getRowDuration(treatment, chosenLength)}
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-3">
                      <span className="font-serif text-lg">{getRowPrice(treatment, chosenLength)}</span>
                      <span
                        aria-hidden="true"
                        className={`flex h-6 w-6 items-center justify-center rounded-full border ${
                          selected
                            ? 'border-white bg-white text-accent'
                            : 'border-taupe/60 text-transparent'
                        }`}
                      >
                        <Check size={14} />
                      </span>
                    </span>
                  </button>
                  {selected && hasLengthOptions(treatment) && (
                    <div
                      role="radiogroup"
                      aria-label={`Haarlengte voor ${treatment.title}`}
                      className="drop-in grid grid-cols-3 gap-2 rounded-2xl border border-accent/40 bg-accent-soft p-2"
                    >
                      {LENGTH_OPTIONS.map((option) => {
                        const chosen = chosenLength === option;
                        return (
                          <button
                            key={option}
                            type="button"
                            role="radio"
                            aria-checked={chosen}
                            onClick={() => selectLength(treatment.id, option)}
                            className={`rounded-xl border px-3 py-2 text-center text-sm transition-colors duration-200 motion-reduce:transition-none active:scale-[0.98] ${FOCUS_RING} ${
                              chosen
                                ? 'border-accent bg-accent text-white'
                                : 'border-taupe/50 bg-card text-primary hover:border-accent'
                            }`}
                          >
                            <span className="block font-medium">{LENGTH_LABELS[option]}</span>
                            <span
                              className={`block text-xs ${chosen ? 'text-white/90' : 'text-primary/70'}`}
                            >
                              {formatPrice(getPriceEuro(treatment, option))}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                  </div>
                );
              })}
            </div>
          </section>

          <section id="step-2" aria-labelledby="step-heading-2" className={`scroll-mt-28 ${stepClass(2)}`}>
            <h2 id="step-heading-2" tabIndex={-1} className={SECTION_HEADING}>
              <span className="hidden lg:inline">2. </span>Kies een dag en uur
            </h2>
            {error && !time && (
              <p role="alert" className="mt-4 text-sm text-red-700">
                {error}
              </p>
            )}
            <div className="mt-4">
              <BookingCalendar
                // Na het inloggen opent de kalender op de maand van de bewaarde dag.
                key={resumed ? 'hervat' : 'nieuw'}
                selectedDate={date}
                onSelectDate={selectDate}
                openDays={openDays}
                loadError={openDaysError}
              />
            </div>

            <h3 id="step-time" className="mt-8 scroll-mt-28 text-base font-medium text-primary">
              {date ? `Vrije uren op ${MOMENT_FORMAT.format(date)}` : 'Vrije uren'}
            </h3>
            <div className="mt-4">
              {hasSelection ? (
                <TimeSlotPicker
                  key={slotsVersion}
                  date={date}
                  durationMinutes={totalDurationMinutes}
                  selectedTime={time}
                  onSelectTime={selectTime}
                />
              ) : (
                <p className="text-sm text-primary/70">Kies eerst een behandeling.</p>
              )}
            </div>
          </section>

          <section
            id="step-3"
            aria-labelledby="step-heading-3"
            className={`scroll-mt-28 space-y-6 ${stepClass(3)}`}
          >
            <h2 id="step-heading-3" tabIndex={-1} className={SECTION_HEADING}>
              <span className="hidden lg:inline">3. </span>Afronden
            </h2>

            {authChecked && !userId && (
              <p className="text-sm leading-relaxed text-primary/70">
                Om te boeken log je in met een code uit je mail, zonder wachtwoord. Je keuze blijft
                bewaard. Foto's voeg je toe nadat je bent ingelogd.
              </p>
            )}

            {resumed && userId && (
              <p role="status" className="text-sm leading-relaxed text-primary/70">
                Je keuze is teruggezet. Voeg eventueel je foto's toe en bevestig je afspraak.
              </p>
            )}

            {userId && userEmail && (
              <p className="text-sm text-primary/70">
                Je boekt als <span className="font-medium text-primary">{userEmail}</span>.
              </p>
            )}

            <label className="block text-sm font-medium text-primary">
              Opmerking (optioneel)
              <textarea
                name="clientNotes"
                rows={3}
                maxLength={500}
                value={form.clientNotes}
                onChange={(event) => updateField('clientNotes', event.target.value)}
                className={INPUT_CLASS}
              />
              <span className="mt-2 block text-xs font-normal leading-relaxed text-primary/70">
                Allergie of andere gezondheidsinformatie? Zet die niet hier, maar bij{' '}
                <Link
                  href="/account"
                  target="_blank"
                  className={`underline underline-offset-4 hover:text-accent-dark ${FOCUS_RING}`}
                >
                  Mijn gegevens
                </Link>{' '}
                in je account.
              </span>
            </label>

            {nailDesign && (
              <section
                aria-label="Je nagelontwerp"
                className="rounded-2xl bg-accent-soft/50 p-5 ring-1 ring-accent/20"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <span
                      aria-hidden="true"
                      className="h-8 w-8 shrink-0 rounded-full ring-1 ring-primary/10"
                      style={{ backgroundColor: nailDesign.baseColor }}
                    />
                    <p className="text-sm font-medium text-primary">Je ontwerp uit de designer gaat mee</p>
                  </div>
                  <button
                    type="button"
                    onClick={removeNailDesign}
                    disabled={submitting}
                    className={`shrink-0 text-xs text-primary/70 underline-offset-4 hover:text-accent-dark hover:underline ${FOCUS_RING}`}
                  >
                    Verwijderen
                  </button>
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                  {describeDesign(nailDesign).map(([label, value]) => (
                    <div key={label} className="contents">
                      <dt className="text-primary/65">{label}</dt>
                      <dd className="text-primary">{value}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            )}

            {!userId && inspirationTitle && (
              <p className="text-sm text-primary/70">
                Je voorbeeld uit het portfolio, <span className="font-medium text-primary">{inspirationTitle}</span>,
                gaat mee met je aanvraag.
              </p>
            )}

            {userId && (
              <details
                className="faq-item group rounded-2xl border border-taupe/50 bg-card"
                // Is er al een foto, dan staat het blok open zodat de klant ziet wat meegaat.
                open={Boolean(nowPhoto || inspirationPhoto) || undefined}
              >
                <summary
                  className={`flex cursor-pointer list-none items-center justify-between gap-4 rounded-2xl px-5 py-4 text-sm font-medium text-primary [&::-webkit-details-marker]:hidden ${FOCUS_RING}`}
                >
                  Foto's toevoegen (optioneel)
                  <Plus
                    size={18}
                    aria-hidden="true"
                    className="shrink-0 text-accent-dark transition-transform duration-300 group-open:rotate-45 motion-reduce:transition-none"
                  />
                </summary>
                <div className="space-y-6 px-5 pb-5 pt-1">
                <PhotoDropzone
                  label="Huidige situatie"
                  hint="Een foto van je huidige haar, nagels of huid. JPG, PNG of WebP, max. 15 MB."
                  file={nowPhoto}
                  onChange={setNowPhoto}
                  disabled={submitting}
                />
                <PhotoDropzone
                  label="Inspiratie"
                  hint={
                    inspirationTitle
                      ? `Uit het portfolio: ${inspirationTitle}. Je kunt ze vervangen door een eigen foto.`
                      : "Een voorbeeld van de look die je wilt. JPG, PNG of WebP, max. 15 MB."
                  }
                  file={inspirationPhoto}
                  onChange={changeInspirationPhoto}
                  disabled={submitting}
                />
                </div>
              </details>
            )}

            <PhotoConsentCheckbox
              userId={userId}
              checked={form.photoSocialConsent}
              onChange={(checked) => updateField('photoSocialConsent', checked)}
            />

            <label className="flex items-start gap-3 text-sm leading-relaxed text-primary/80">
              <input
                name="earlyPerformanceConsent"
                type="checkbox"
                required
                checked={form.earlyPerformanceConsent}
                onChange={(event) => updateField('earlyPerformanceConsent', event.target.checked)}
                className={`mt-0.5 h-4 w-4 shrink-0 rounded border-taupe/60 accent-accent ${FOCUS_RING}`}
              />
              <span>
                Ik vraag uitdrukkelijk dat mijn behandeling mag plaatsvinden binnen de
                herroepingstermijn van 14 dagen. Ik weet dat ik tot de afspraak kosteloos kan
                herroepen of annuleren, en dat ik mijn herroepingsrecht verlies zodra de behandeling
                volledig is uitgevoerd. Ik ga akkoord met de{' '}
                <Link href="/algemene-voorwaarden" target="_blank" className="underline underline-offset-4">
                  algemene voorwaarden
                </Link>
                .
              </span>
            </label>

            {error && (time || !hasSelection) && (
              <p role="alert" className="text-sm text-red-700">
                {error}
              </p>
            )}

            {moment && !missingStep && (
              <div className="flex items-end justify-between gap-6 border-t border-taupe/50 pt-5 text-sm text-primary/75">
                <p>
                  <span className="block font-medium text-primary">
                    {selectedTreatments.map(getTreatmentLabel).join(', ')}
                  </span>
                  <span className="mt-0.5 block">
                    {moment}, {totalDurationMinutes} min
                  </span>
                </p>
                <p className="shrink-0 font-serif text-2xl leading-none text-primary">{formatPrice(totalPriceEuro)}</p>
              </div>
            )}
            {missingStep && (
              <p id="booking-missing" className="text-sm text-accent-dark">
                {missingStep}
              </p>
            )}

            <button
              type="submit"
              aria-describedby={missingStep ? 'booking-missing' : undefined}
              disabled={!canSubmit}
              className={`inline-flex w-full items-center justify-center gap-2 rounded-full bg-accent px-6 py-3.5 text-sm font-medium text-white shadow-sm transition-colors hover:bg-accent-dark disabled:cursor-not-allowed disabled:bg-accent/40 ${FOCUS_RING}`}
            >
              {submitting && (
                <Loader2 size={16} aria-hidden="true" className="animate-spin motion-reduce:animate-none" />
              )}
              {submitting
                ? 'Bezig met reserveren...'
                : userId
                  ? 'Boeken met betalingsverplichting'
                  : 'Inloggen om te boeken'}
            </button>

            <p className="text-xs leading-relaxed text-primary/70">
              Je betaalt pas ter plaatse, na je behandeling. Tot dan kun je kosteloos annuleren. Na
              het boeken staat je afspraak op "in afwachting" tot Belise ze bevestigt. Je volgt ze
              onder Mijn afspraken in je account.
            </p>
          </section>
        </div>

        <BookingSummary
          step={step}
          selected={selectedTreatments}
          totalDurationMinutes={totalDurationMinutes}
          totalPriceEuro={totalPriceEuro}
          serviceTooLong={serviceTooLong}
          lengthMissing={lengthMissing}
          onRemove={toggleTreatment}
          moment={moment}
          hasDate={date !== null}
          onNext={goNext}
        />
      </form>
    </main>
  );
}

/** Houdt de voettekst buiten beeld tot het formulier er staat, zodat de pagina niet verspringt. */
function BookingPlaceholder() {
  return <main aria-busy="true" className="min-h-screen flex-1" />;
}

export default function BookingPage() {
  return (
    <Suspense fallback={<BookingPlaceholder />}>
      <BookingFlow />
    </Suspense>
  );
}