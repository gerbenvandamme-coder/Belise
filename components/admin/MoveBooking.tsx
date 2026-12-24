'use client';

import { useState } from 'react';
import MomentPicker from '@/components/admin/MomentPicker';
import { useToast } from '@/components/admin/Toast';
import { mailClient, toMinutes } from '@/lib/admin/bookings';
import { formatDate, formatTime } from '@/lib/admin/format';
import { BUTTON_PRIMARY, BUTTON_SECONDARY } from '@/lib/admin/ui';
import { getSalonNow } from '@/lib/bookings/availability';
import type { BookingRow } from '@/lib/database.types';
import { supabase } from '@/lib/supabase';

type MoveBookingProps = {
  booking: BookingRow;
  email: string | null;
  onClose: () => void;
  onMoved: () => void;
};

/** Zet een afspraak op een ander moment. De duur blijft gelijk. */
export default function MoveBooking({ booking, email, onClose, onMoved }: MoveBookingProps) {
  const toast = useToast();
  const today = getSalonNow().dateKey;
  const duration = toMinutes(booking.end_time) - toMinutes(booking.start_time);
  const [moment, setMoment] = useState({
    date: booking.booking_date < today ? today : booking.booking_date,
    time: '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshToken, setRefreshToken] = useState(0);
  const same =
    moment.date === booking.booking_date && moment.time === formatTime(booking.start_time);

  async function move() {
    setSaving(true);
    setError(null);
    const { error: moveError } = await supabase.rpc('admin_move_booking', {
      p_booking_id: booking.id,
      p_date: moment.date,
      p_start_time: moment.time,
      p_duration_min: duration,
    });
    if (moveError) {
      setSaving(false);
      setError(
        moveError.message.includes('SLOT_TAKEN')
          ? 'Op dit uur staat een andere afspraak. Kies een ander uur.'
          : moveError.message.includes('BOOKING_CHANGED')
            ? 'Deze afspraak is intussen geannuleerd of afgerond. Herlaad de agenda.'
            : 'Verplaatsen mislukt. Probeer opnieuw.',
      );
      setRefreshToken((token) => token + 1);
      return;
    }
    const mail = await mailClient(booking.id, 'moved', email);
    toast(
      `Verplaatst naar ${formatDate(moment.date)} om ${moment.time}. ${mail.text}`.trim(),
      { tone: mail.failed ? 'error' : 'info' },
    );
    onMoved();
  }

  return (
    <div className="space-y-4 rounded-2xl bg-canvas p-4">
      <p className="text-sm text-primary/85">
        Spreek het nieuwe moment eerst af met de klant.{' '}
        {email
          ? 'De klant krijgt één mail met het nieuwe moment, en de afspraak staat dan vast.'
          : 'Er is geen mailadres, dus de klant krijgt geen mail.'}
      </p>
      <MomentPicker
        date={moment.date}
        time={moment.time}
        durationMin={duration}
        ignoreBookingId={booking.id}
        onChange={setMoment}
        refreshToken={refreshToken}
      />
      {error && (
        <p role="alert" className="text-sm font-medium text-red-700">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={saving || !moment.time || same}
          onClick={() => void move()}
          className={`${BUTTON_PRIMARY} flex-1`}
        >
          {saving ? 'Verplaatsen…' : 'Verplaatsen'}
        </button>
        <button type="button" disabled={saving} onClick={onClose} className={`${BUTTON_SECONDARY} flex-1`}>
          Niet verplaatsen
        </button>
      </div>
    </div>
  );
}
