-- 11. Boekingsmails (22/12/2026)
--
-- Houdt bij welke mail per afspraak al verstuurd is, zodat herladen, dubbelklikken of misbruik
-- geen dubbele mails geeft. De Edge Function notify-booking gebruikt deze twee functies met de
-- sessie van de klant of de beheerder. De tabel zelf is voor niemand rechtstreeks toegankelijk.
-- Herhaalbaar: opnieuw uitvoeren kan geen kwaad.

create table if not exists public.booking_mails (
  booking_id uuid not null references public.bookings (id) on delete cascade,
  kind text not null check (kind in ('requested', 'confirmed', 'salon_cancelled')),
  attempts int not null default 0,
  sent_at timestamptz,
  primary key (booking_id, kind)
);

alter table public.booking_mails enable row level security;
revoke all on public.booking_mails from anon, authenticated;

-- Mag deze gebruiker deze mail nu laten versturen? Zo ja, dan telt dit als poging (max. 3).
create or replace function public.claim_booking_mail(p_booking_id uuid, p_kind text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking public.bookings;
  v_now timestamp := now() at time zone 'Europe/Brussels';
  v_attempts int;
begin
  if auth.uid() is null then
    return false;
  end if;

  select * into v_booking from public.bookings b where b.id = p_booking_id;
  if not found or (v_booking.booking_date + v_booking.start_time) <= v_now then
    return false;
  end if;

  if p_kind = 'requested' then
    -- Enkel de klant zelf, voor een verse aanvraag.
    if v_booking.client_id is distinct from auth.uid()
       or v_booking.status <> 'pending'
       or v_booking.created_at < now() - interval '15 minutes' then
      return false;
    end if;
  elsif p_kind = 'confirmed' then
    if not public.is_admin() or v_booking.status <> 'confirmed' then
      return false;
    end if;
    -- Na een nieuwe bevestiging mag een latere annulering opnieuw gemeld worden.
    delete from public.booking_mails m where m.booking_id = p_booking_id and m.kind = 'salon_cancelled';
  elsif p_kind = 'salon_cancelled' then
    if not public.is_admin() or v_booking.status <> 'cancelled'
       or v_booking.cancelled_by is distinct from 'salon' then
      return false;
    end if;
    delete from public.booking_mails m where m.booking_id = p_booking_id and m.kind = 'confirmed';
  else
    return false;
  end if;

  insert into public.booking_mails as m (booking_id, kind, attempts)
  values (p_booking_id, p_kind, 1)
  on conflict (booking_id, kind) do update
    set attempts = m.attempts + 1
    where m.sent_at is null and m.attempts < 3
  returning m.attempts into v_attempts;

  return v_attempts is not null;
end;
$$;

-- Wordt opgeroepen nadat Resend de mail aanvaard heeft.
create or replace function public.mark_booking_mail_sent(p_booking_id uuid, p_kind text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.booking_mails m
  set sent_at = now()
  where m.booking_id = p_booking_id
    and m.kind = p_kind
    and m.sent_at is null
    and (
      public.is_admin()
      or exists (select 1 from public.bookings b where b.id = p_booking_id and b.client_id = auth.uid())
    );
$$;

revoke execute on function public.claim_booking_mail(uuid, text) from public, anon;
revoke execute on function public.mark_booking_mail_sent(uuid, text) from public, anon;
grant execute on function public.claim_booking_mail(uuid, text) to authenticated;
grant execute on function public.mark_booking_mail_sent(uuid, text) to authenticated;
