import { supabase } from '../lib/supabase';
import { Note, NoteScope } from '../types/domain';

export async function listCampaignNotes(campaignId: string): Promise<{ data: Note[]; error: string | null }> {
  const { data, error } = await supabase
    .from('notes')
    .select('*')
    .eq('campaign_id', campaignId)
    .order('updated_at', { ascending: false });

  if (error) return { data: [], error: error.message };
  return { data: (data ?? []) as Note[], error: null };
}

export async function getNoteById(noteId: string): Promise<Note | null> {
  const { data, error } = await supabase
    .from('notes')
    .select('*')
    .eq('id', noteId)
    .maybeSingle();

  if (error || !data) return null;
  return data as Note;
}

export async function createNote(payload: {
  campaign_id: string;
  author_id: string;
  scope: NoteScope;
  title: string;
  content: string;
}): Promise<{ data: Note | null; error: string | null }> {
  const { data, error } = await supabase
    .from('notes')
    .insert({
      ...payload,
      title: payload.title.trim() || 'Sem título',
    })
    .select('*')
    .single();

  if (error) return { data: null, error: error.message };
  return { data: data as Note, error: null };
}

export async function updateNoteOptimistic(
  noteId: string,
  expectedVersion: number,
  patch: { title: string; content: string }
): Promise<{ data: Note | null; conflict: boolean; error: string | null }> {
  const { data, error } = await supabase
    .from('notes')
    .update({
      title: patch.title.trim() || 'Sem título',
      content: patch.content,
      version: expectedVersion + 1,
    })
    .eq('id', noteId)
    .eq('version', expectedVersion)
    .select('*');

  if (error) return { data: null, conflict: false, error: error.message };
  if (!data || data.length === 0) {
    return {
      data: null,
      conflict: true,
      error: 'Esta anotação foi atualizada em outro aparelho. Seu rascunho foi preservado.',
    };
  }
  return { data: data[0] as Note, conflict: false, error: null };
}

export async function forceUpdateNote(
  noteId: string,
  patch: { title: string; content: string }
): Promise<{ data: Note | null; error: string | null }> {
  const fresh = await getNoteById(noteId);
  const nextVersion = (fresh?.version ?? 1) + 1;
  const { data, error } = await supabase
    .from('notes')
    .update({
      title: patch.title.trim() || 'Sem título',
      content: patch.content,
      version: nextVersion,
    })
    .eq('id', noteId)
    .select('*')
    .single();

  if (error) return { data: null, error: error.message };
  return { data: data as Note, error: null };
}

export async function deleteNote(noteId: string): Promise<{ error: string | null }> {
  const { error } = await supabase.from('notes').delete().eq('id', noteId);
  return { error: error?.message ?? null };
}

export function subscribeCampaignNotes(campaignId: string, onChange: () => void) {
  const channel = supabase
    .channel(`notes:${campaignId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'notes',
        filter: `campaign_id=eq.${campaignId}`,
      },
      () => onChange()
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}
