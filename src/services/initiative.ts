import { supabase } from '../lib/supabase';
import { InitiativeEntry } from '../types/domain';

export async function listInitiativeEntries(
  campaignId: string
): Promise<{ data: InitiativeEntry[]; error: string | null }> {
  const { data, error } = await supabase
    .from('initiative_entries')
    .select('*')
    .eq('campaign_id', campaignId)
    .order('initiative_value', { ascending: false })
    .order('sort_order', { ascending: true });

  if (error) return { data: [], error: error.message };
  return { data: (data ?? []) as InitiativeEntry[], error: null };
}

export async function addInitiativeEntry(payload: {
  campaign_id: string;
  character_id?: string | null;
  label: string;
  initiative_value: number;
  gm_only?: boolean;
  round_number?: number;
}): Promise<{ data: InitiativeEntry | null; error: string | null }> {
  const { data, error } = await supabase
    .from('initiative_entries')
    .insert({
      ...payload,
      label: payload.label.trim() || 'Combatente',
      gm_only: Boolean(payload.gm_only),
      round_number: payload.round_number ?? 1,
    })
    .select('*')
    .single();

  if (error) return { data: null, error: error.message };
  return { data: data as InitiativeEntry, error: null };
}

export async function deleteInitiativeEntry(entryId: string): Promise<{ error: string | null }> {
  const { error } = await supabase.from('initiative_entries').delete().eq('id', entryId);
  return { error: error?.message ?? null };
}

export async function clearInitiative(campaignId: string): Promise<{ error: string | null }> {
  const { error } = await supabase
    .from('initiative_entries')
    .delete()
    .eq('campaign_id', campaignId);
  return { error: error?.message ?? null };
}

export async function advanceInitiativeTurn(entries: InitiativeEntry[]): Promise<void> {
  if (entries.length === 0) return;
  const activeIdx = entries.findIndex((e) => e.is_active_turn);
  const nextIdx = activeIdx === -1 ? 0 : (activeIdx + 1) % entries.length;
  const wrapped = activeIdx !== -1 && nextIdx === 0;
  const currentRound = entries[0]?.round_number ?? 1;
  const nextRound = wrapped ? currentRound + 1 : currentRound;

  if (activeIdx !== -1) {
    await supabase
      .from('initiative_entries')
      .update({ is_active_turn: false })
      .eq('id', entries[activeIdx].id);
  }

  await supabase
    .from('initiative_entries')
    .update({ is_active_turn: true, round_number: nextRound })
    .eq('id', entries[nextIdx].id);

  if (wrapped) {
    await supabase
      .from('initiative_entries')
      .update({ round_number: nextRound })
      .eq('campaign_id', entries[0].campaign_id);
  }
}

export function subscribeInitiative(campaignId: string, onChange: () => void) {
  const channel = supabase
    .channel(`initiative:${campaignId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'initiative_entries',
        filter: `campaign_id=eq.${campaignId}`,
      },
      () => onChange()
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}
