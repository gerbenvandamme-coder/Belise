'use client';

import { useState, type FormEvent } from 'react';
import { useToast } from '@/components/admin/Toast';
import { useUnsavedGuard } from '@/lib/admin/nav';
import { BUTTON_PRIMARY, BUTTON_SECONDARY, CARD_CLASS, INPUT_CLASS } from '@/lib/admin/ui';
import type { ServiceGroupRow } from '@/lib/database.types';
import { supabase } from '@/lib/supabase';

const MAX_TIPS = 10;

type GroupEditorProps = {
  categoryId: ServiceGroupRow['category_id'];
  /** Leeg = de categorie zelf, voor behandelingen zonder groep. */
  name: string;
  info: ServiceGroupRow | undefined;
  onSaved: () => void;
  onCancel: () => void;
};

/** Naam, uitleg en tips van een groep. Klanten zien ze in het infovenster van elke behandeling. */
export default function GroupEditor({ categoryId, name, info, onSaved, onCancel }: GroupEditorProps) {
  const toast = useToast();
  const [newName, setNewName] = useState(name);
  const [description, setDescription] = useState(info?.description ?? '');
  const [tips, setTips] = useState((info?.tips ?? []).join('\n'));
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useUnsavedGuard(dirty);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const tipLines = tips
      .split('\n')
      .map((tip) => tip.trim())
      .filter(Boolean);
    if (name && !newName.trim()) {
      setError('Geef de groep een naam.');
      return;
    }
    if (tipLines.length > MAX_TIPS) {
      setError(`Hou het bij hoogstens ${MAX_TIPS} tips.`);
      return;
    }
    setError(null);
    setSaving(true);
    const { error: saveError } = await supabase.rpc('admin_save_service_group', {
      p_category_id: categoryId,
      p_name: name,
      p_new_name: newName.trim(),
      p_description: description,
      p_tips: tipLines,
    });
    setSaving(false);
    if (saveError) {
      setError(
        saveError.message.includes('GROUP_EXISTS')
          ? 'Er bestaat al een groep met die naam.'
          : 'Opslaan mislukt. Probeer opnieuw.',
      );
      return;
    }
    setDirty(false);
    toast('Uitleg opgeslagen. Binnen een minuut op de website.');
    onSaved();
  }

  return (
    <form
      onSubmit={save}
      onChange={() => setDirty(true)}
      className={`${CARD_CLASS} space-y-4`}
    >
      {name && (
        <label className="block text-sm text-primary/80">
          Naam van de groep
          <input
            type="text"
            maxLength={60}
            value={newName}
            onChange={(event) => setNewName(event.target.value)}
            className={`mt-2 ${INPUT_CLASS}`}
          />
        </label>
      )}
      <label className="block text-sm text-primary/80">
        Uitleg
        <textarea
          rows={3}
          maxLength={600}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          className={`mt-2 ${INPUT_CLASS}`}
        />
      </label>
      <label className="block text-sm text-primary/80">
        Tips, één per regel
        <textarea
          rows={6}
          value={tips}
          onChange={(event) => setTips(event.target.value)}
          className={`mt-2 ${INPUT_CLASS}`}
        />
      </label>
      {error && (
        <p role="alert" className="text-sm font-medium text-red-700">
          {error}
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <button type="submit" disabled={saving} className={BUTTON_PRIMARY}>
          {saving ? 'Opslaan…' : 'Uitleg opslaan'}
        </button>
        <button type="button" disabled={saving} onClick={onCancel} className={BUTTON_SECONDARY}>
          Annuleren
        </button>
      </div>
    </form>
  );
}
