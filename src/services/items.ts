import { supabase } from '../lib/supabase';
import { Campaign, CampaignItem, CharacterVisibility } from '../types/domain';
import { createSceneElement, listCampaignScenes, listSceneElements } from './scenes';
import { findNextTokenSpawnPosition } from '../engine/tokenSpawn';

function normalizeItem(row: Record<string, unknown>): CampaignItem {
  return {
    ...(row as unknown as CampaignItem),
    quantity: Number(row.quantity ?? 1),
    weight: Number(row.weight ?? 0),
    extra_json: (row.extra_json as Record<string, unknown>) ?? {},
    transfer_log_json: Array.isArray(row.transfer_log_json)
      ? (row.transfer_log_json as CampaignItem['transfer_log_json'])
      : [],
    version: Number(row.version ?? 1),
  };
}

export async function listCampaignItems(
  campaignId: string
): Promise<{ data: CampaignItem[]; error: string | null }> {
  const { data, error } = await supabase
    .from('campaign_items')
    .select('*')
    .eq('campaign_id', campaignId)
    .order('updated_at', { ascending: false });

  if (error) return { data: [], error: error.message };
  return {
    data: (data ?? []).map((r) => normalizeItem(r as Record<string, unknown>)),
    error: null,
  };
}

export async function createCampaignItem(payload: {
  campaign_id: string;
  created_by: string;
  owner_character_id?: string | null;
  name: string;
  category?: string;
  quantity?: number;
  weight?: number;
  description?: string;
  image_asset_id?: string | null;
  visibility?: CharacterVisibility;
  extra_json?: Record<string, unknown>;
}): Promise<{ data: CampaignItem | null; error: string | null }> {
  const { data, error } = await supabase
    .from('campaign_items')
    .insert({
      campaign_id: payload.campaign_id,
      created_by: payload.created_by,
      owner_character_id: payload.owner_character_id ?? null,
      name: payload.name.trim(),
      category: (payload.category ?? '').trim(),
      quantity: payload.quantity ?? 1,
      weight: payload.weight ?? 0,
      description: payload.description ?? '',
      image_asset_id: payload.image_asset_id ?? null,
      visibility: payload.visibility ?? 'campaign',
      extra_json: payload.extra_json ?? {},
    })
    .select('*')
    .single();

  if (error) return { data: null, error: error.message };
  return { data: normalizeItem(data as Record<string, unknown>), error: null };
}

export async function updateCampaignItem(
  itemId: string,
  patch: Partial<
    Pick<
      CampaignItem,
      | 'name'
      | 'category'
      | 'quantity'
      | 'weight'
      | 'description'
      | 'image_asset_id'
      | 'visibility'
      | 'owner_character_id'
      | 'extra_json'
    >
  >
): Promise<{ data: CampaignItem | null; error: string | null }> {
  const { data, error } = await supabase
    .from('campaign_items')
    .update({
      ...patch,
      ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
    })
    .eq('id', itemId)
    .select('*')
    .single();

  if (error) return { data: null, error: error.message };
  return { data: normalizeItem(data as Record<string, unknown>), error: null };
}

export async function deleteCampaignItem(itemId: string): Promise<{ error: string | null }> {
  const { error } = await supabase.from('campaign_items').delete().eq('id', itemId);
  return { error: error?.message ?? null };
}

export async function transferCampaignItem(
  itemId: string,
  toCharacterId: string | null
): Promise<{ data: CampaignItem | null; error: string | null }> {
  const { data, error } = await supabase.rpc('transfer_campaign_item', {
    p_item_id: itemId,
    p_to_character_id: toCharacterId,
  });

  if (error) return { data: null, error: error.message };
  return { data: normalizeItem(data as Record<string, unknown>), error: null };
}

export function subscribeCampaignItems(campaignId: string, onChange: () => void) {
  const channel = supabase
    .channel(`campaign_items:${campaignId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'campaign_items',
        filter: `campaign_id=eq.${campaignId}`,
      },
      () => onChange()
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}

/**
 * Transforma um item em token no quadro ativo da campanha com 1 toque,
 * preservando exatamente a visibilidade do item (gm_only -> camada GM).
 */
export async function spawnItemTokenOnBoard(
  item: CampaignItem,
  campaign: Campaign,
  currentUserId: string
): Promise<{ sceneName: string | null; error: string | null }> {
  const scenesRes = await listCampaignScenes(campaign.id);
  if (scenesRes.error || scenesRes.data.length === 0) {
    return { sceneName: null, error: 'Crie uma cena na aba Quadro antes de enviar um item.' };
  }
  const target =
    scenesRes.data.find((s) => s.id === campaign.active_scene_id) ??
    scenesRes.data.find((s) => !s.gm_only) ??
    scenesRes.data[0];

  const layer = item.visibility === 'gm_only' ? 'gm' : 'shared';
  const cell = Math.max(32, Math.min(80, Number(target.grid_size) || 64));
  const existingRes = await listSceneElements(target.id);
  const existingTokens = (existingRes.data ?? [])
    .filter((el) => el.type === 'token')
    .map((el) => ({ x: Number(el.x) || 0, y: Number(el.y) || 0 }));
  const spawn = findNextTokenSpawnPosition({
    sceneWidth: Number(target.width) || 1600,
    sceneHeight: Number(target.height) || 1200,
    cellSize: cell,
    existingTokens,
  });
  const res = await createSceneElement({
    scene_id: target.id,
    campaign_id: campaign.id,
    type: 'token',
    layer,
    owner_id: currentUserId,
    asset_id: item.image_asset_id,
    x: spawn.x,
    y: spawn.y,
    width: cell,
    height: cell,
    z_index: 18,
    data_json: {
      label: item.name,
      color: '#C99A45',
      sizeCells: 1,
      isPlayerVision: false,
      itemId: item.id,
      vision: { enabled: false, rangeCells: 0, darkvisionCells: 0 },
    },
  });

  if (res.error) return { sceneName: null, error: res.error };
  return { sceneName: target.name, error: null };
}
