import { supabase } from '../lib/supabase';
import { DiceRollRecord } from '../types/domain';
import { DiceRollResult } from '../engine/dice';

export async function recordDiceRoll(payload: {
  campaignId: string;
  userId: string;
  characterId?: string | null;
  characterName?: string | null;
  result: DiceRollResult;
  displayLabel?: string;
  displayDetail?: string;
  gmOnly?: boolean;
}): Promise<{ data: DiceRollRecord | null; error: string | null }> {
  const { data, error } = await supabase
    .from('dice_rolls')
    .insert({
      campaign_id: payload.campaignId,
      user_id: payload.userId,
      character_id: payload.characterId ?? null,
      character_name: payload.characterName ?? null,
      expression: payload.displayLabel || payload.result.expression,
      resolved_expression: payload.displayDetail || payload.result.resolvedExpression,
      rolls_json: payload.result.rolls,
      total: payload.result.total,
      gm_only: Boolean(payload.gmOnly),
    })
    .select('*')
    .single();

  if (error) return { data: null, error: error.message };
  return { data: data as DiceRollRecord, error: null };
}

export async function listRecentDiceRolls(
  campaignId: string,
  limit = 20
): Promise<{ data: DiceRollRecord[]; error: string | null }> {
  const { data, error } = await supabase
    .from('dice_rolls')
    .select('*')
    .eq('campaign_id', campaignId)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) return { data: [], error: error.message };
  return { data: (data ?? []) as DiceRollRecord[], error: null };
}

export function subscribeDiceRolls(campaignId: string, onChange: () => void) {
  const channel = supabase
    .channel(`dice_rolls:${campaignId}`)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'dice_rolls',
        filter: `campaign_id=eq.${campaignId}`,
      },
      () => onChange()
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}
