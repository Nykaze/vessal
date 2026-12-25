import { supabase } from '../lib/supabase';
import { Character, CharacterType, CharacterVisibility } from '../types/domain';

export async function listCampaignCharacters(campaignId: string): Promise<{ data: Character[]; error: string | null }> {
  const { data, error } = await supabase
    .from('characters')
    .select('*')
    .eq('campaign_id', campaignId)
    .order('updated_at', { ascending: false });

  if (error) return { data: [], error: error.message };
  return { data: (data ?? []) as Character[], error: null };
}

export async function getCharacterById(characterId: string): Promise<Character | null> {
  const { data, error } = await supabase
    .from('characters')
    .select('*')
    .eq('id', characterId)
    .maybeSingle();

  if (error || !data) return null;
  return data as Character;
}

export async function createCharacter(payload: {
  campaign_id: string;
  owner_id: string;
  name: string;
  type: CharacterType;
  visibility: CharacterVisibility;
  values_json: Record<string, unknown>;
}): Promise<{ data: Character | null; error: string | null }> {
  const trimmed = payload.name.trim();
  if (!trimmed) return { data: null, error: 'Informe um nome para a ficha.' };

  const { data, error } = await supabase
    .from('characters')
    .insert({ ...payload, name: trimmed })
    .select('*')
    .single();

  if (error) return { data: null, error: error.message };
  return { data: data as Character, error: null };
}

export async function updateCharacterOptimistic(
  characterId: string,
  expectedVersion: number,
  patch: {
    name?: string;
    visibility?: CharacterVisibility;
    avatar_asset_id?: string | null;
    values_json?: Record<string, unknown>;
  }
): Promise<{ data: Character | null; conflict: boolean; error: string | null }> {
  const { data, error } = await supabase
    .from('characters')
    .update({
      ...patch,
      version: expectedVersion + 1,
    })
    .eq('id', characterId)
    .eq('version', expectedVersion)
    .select('*');

  if (error) return { data: null, conflict: false, error: error.message };
  if (!data || data.length === 0) {
    return {
      data: null,
      conflict: true,
      error: 'Esta ficha foi alterada por outro jogador ou pelo mestre. Seu rascunho foi preservado.',
    };
  }
  return { data: data[0] as Character, conflict: false, error: null };
}

export async function forceUpdateCharacter(
  characterId: string,
  patch: {
    name?: string;
    visibility?: CharacterVisibility;
    avatar_asset_id?: string | null;
    values_json?: Record<string, unknown>;
  }
): Promise<{ data: Character | null; error: string | null }> {
  const fresh = await getCharacterById(characterId);
  const nextVersion = (fresh?.version ?? 1) + 1;
  const { data, error } = await supabase
    .from('characters')
    .update({ ...patch, version: nextVersion })
    .eq('id', characterId)
    .select('*')
    .single();

  if (error) return { data: null, error: error.message };
  return { data: data as Character, error: null };
}

export async function deleteCharacter(characterId: string): Promise<{ error: string | null }> {
  const { error } = await supabase.from('characters').delete().eq('id', characterId);
  return { error: error?.message ?? null };
}

export function subscribeCampaignCharacters(
  campaignId: string,
  onChange: () => void
) {
  const channel = supabase
    .channel(`characters:${campaignId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'characters',
        filter: `campaign_id=eq.${campaignId}`,
      },
      () => onChange()
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}
