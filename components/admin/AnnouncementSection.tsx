'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Switch from '@/components/admin/Switch';
import { BUTTON_PRIMARY, CARD_CLASS, INPUT_CLASS, SECTION_LABEL } from '@/lib/admin/ui';
import { supabase } from '@/lib/supabase';

/** Mededeling bovenaan elke pagina van de site, bv. bij verlof. */
export default function AnnouncementSection() {
  const [enabled, setEnabled] = useState(false);
  const [text, setText] = useState('');
  const [status, setStatus] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;

    supabase
      .from('site_settings')
      .select('*')
      .in('key', ['announcement_enabled', 'announcement_text'])
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) {
          setStatus('Instellingen laden mislukt.');
          return;
        }
        for (const row of data ?? []) {
          if (row.key === 'announcement_enabled') setEnabled(row.value === 'true');
          if (row.key === 'announcement_text') setText(row.value);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanText = text.trim();
    if (enabled && !cleanText) {
      setStatus('Vul een tekst in om de banner te tonen.');
      return;
    }

    setSaving(true);
    setStatus(null);
    const { error } = await supabase.from('site_settings').upsert(
      [
        { key: 'announcement_enabled', value: String(enabled) },
        { key: 'announcement_text', value: cleanText },
      ],
      { onConflict: 'key' },
    );
    setSaving(false);

    setStatus(error ? 'Opslaan mislukt. Probeer opnieuw.' : 'Banner opgeslagen. Binnen een minuut op de website.');
  }

  return (
    <section aria-labelledby="announcement-heading" className="space-y-4">
      <h2 id="announcement-heading" className={SECTION_LABEL}>
        Mededelingsbanner
      </h2>

      <form onSubmit={handleSave} className={`${CARD_CLASS} space-y-4`}>
        <div className="flex items-center justify-between gap-3">
          <span className="font-medium text-primary">Banner tonen op de website</span>
          <Switch
            checked={enabled}
            label="Banner tonen op de website"
            onChange={() => setEnabled((previous) => !previous)}
          />
        </div>

        <label className="block text-sm text-primary/80">
          Tekst (max. 160 tekens)
          <input
            type="text"
            maxLength={160}
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder="Bijvoorbeeld: Zomerverlof van 1 tot 15 augustus"
            className={`mt-2 ${INPUT_CLASS}`}
          />
        </label>

        {status && (
          <p role="status" className="text-sm text-primary/80">
            {status}
          </p>
        )}

        <button type="submit" disabled={saving} className={`${BUTTON_PRIMARY} w-full`}>
          {saving ? 'Opslaan…' : 'Banner opslaan'}
        </button>
      </form>
    </section>
  );
}
