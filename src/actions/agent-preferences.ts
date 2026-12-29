'use server';

import { revalidatePath } from 'next/cache';
import { dbFail, fail, ok, withCreator } from '@/lib/action-helpers';
import { looksSecret, MEMORY_MAX, NOTE_MAX, NOTE_MIN } from '@/lib/agent/memory';
import { cleanPrefs } from '@/lib/agent/preferences';
import type { ActionResult } from '@/lib/types';
import { rules } from '@/lib/validation';

const touch = () => ['/agent', '/agent/settings', '/settings'].forEach((p) => revalidatePath(p));

export async function saveAgentPreferences(formData: FormData): Promise<ActionResult> {
  return withCreator(async ({ supabase, profile }) => {
    const field = (name: string) => formData.get(name);
    // Named one by one: nothing else from the form can reach the row.
    const prefs = cleanPrefs({
      name: field('name'), tone: field('tone'), length: field('length'), language: field('language'), initiative: field('initiative'),
      voice: field('voice'), rate: field('rate'), voiceInput: field('voiceInput') === 'on', voiceOutput: field('voiceOutput') === 'on',
    });
    const { error } = await supabase.from('agent_settings').upsert({ creator_id: profile.id, prefs, updated_at: new Date().toISOString() }, { onConflict: 'creator_id' });
    if (error) return dbFail('saveAgentPreferences', error);
    touch();
    return ok('Saved. Your agent uses this from the next message.');
  });
}

function checkNote(raw: FormDataEntryValue | null): string | null {
  const note = typeof raw === 'string' ? raw.trim() : '';
  return note.length >= NOTE_MIN && note.length <= NOTE_MAX && !looksSecret(note) ? note : null;
}
const BAD_NOTE = `Write ${NOTE_MIN} to ${NOTE_MAX} characters, with no passwords, keys or card numbers.`;

export async function addMemory(formData: FormData): Promise<ActionResult> {
  return withCreator(async ({ supabase, profile }) => {
    const note = checkNote(formData.get('note'));
    if (!note) return fail(BAD_NOTE, { note: BAD_NOTE });
    const { count, error: countError } = await supabase.from('agent_memories').select('id', { count: 'exact', head: true }).eq('creator_id', profile.id);
    if (countError) return dbFail('addMemory count', countError);
    if ((count ?? 0) >= MEMORY_MAX) return fail(`Your agent keeps at most ${MEMORY_MAX} notes. Delete one first.`);
    const { error } = await supabase.from('agent_memories').insert({ creator_id: profile.id, note });
    if (error) return dbFail('addMemory', error);
    touch();
    return ok('Remembered.');
  });
}

export async function updateMemory(formData: FormData): Promise<ActionResult> {
  return withCreator(async ({ supabase, profile }) => {
    const id = rules.uuid()(formData.get('id'), 'Note');
    if (!id.ok) return fail(id.error);
    const note = checkNote(formData.get('note'));
    if (!note) return fail(BAD_NOTE, { note: BAD_NOTE });
    const { error } = await supabase.from('agent_memories').update({ note }).eq('id', id.value).eq('creator_id', profile.id);
    if (error) return dbFail('updateMemory', error);
    touch();
    return ok('Note updated.');
  });
}
