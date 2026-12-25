import { supabase } from '../lib/supabase';
import { Scene, SceneElement, SceneElementType, SceneLayer } from '../types/domain';

export async function listCampaignScenes(campaignId: string): Promise<{ data: Scene[]; error: string | null }> {
  const { data, error } = await supabase
    .from('scenes')
    .select('*')
    .eq('campaign_id', campaignId)
    .order('created_at', { ascending: true });

  if (error) return { data: [], error: error.message };
  return { data: (data ?? []) as Scene[], error: null };
}

export async function createScene(payload: {
  campaign_id: string;
  name: string;
  map_asset_id?: string | null;
  width?: number;
  height?: number;
  grid_enabled?: boolean;
  grid_snap?: boolean;
  grid_size?: number;
  grid_unit_label?: string;
  grid_unit_value?: number;
  gm_only?: boolean;
}): Promise<{ data: Scene | null; error: string | null }> {
  const { data, error } = await supabase
    .from('scenes')
    .insert({
      ...payload,
      name: payload.name.trim() || 'Nova Cena',
    })
    .select('*')
    .single();

  if (error) return { data: null, error: error.message };
  return { data: data as Scene, error: null };
}

export async function updateScene(
  sceneId: string,
  patch: Partial<Pick<Scene, 'name' | 'map_asset_id' | 'grid_enabled' | 'grid_snap' | 'grid_size' | 'grid_unit_label' | 'grid_unit_value' | 'gm_only'>>
): Promise<{ data: Scene | null; error: string | null }> {
  const { data, error } = await supabase
    .from('scenes')
    .update(patch)
    .eq('id', sceneId)
    .select('*')
    .single();

  if (error) return { data: null, error: error.message };
  return { data: data as Scene, error: null };
}

export async function listSceneElements(sceneId: string): Promise<{ data: SceneElement[]; error: string | null }> {
  const { data, error } = await supabase
    .from('scene_elements')
    .select('*')
    .eq('scene_id', sceneId)
    .order('z_index', { ascending: true })
    .order('created_at', { ascending: true });

  if (error) return { data: [], error: error.message };
  return { data: (data ?? []) as SceneElement[], error: null };
}

export async function createSceneElement(payload: {
  scene_id: string;
  campaign_id: string;
  type: SceneElementType;
  layer: SceneLayer;
  owner_id: string;
  character_id?: string | null;
  x: number;
  y: number;
  width?: number;
  height?: number;
  z_index?: number;
  data_json?: Record<string, unknown>;
}): Promise<{ data: SceneElement | null; error: string | null }> {
  const { data, error } = await supabase
    .from('scene_elements')
    .insert({
      ...payload,
      width: payload.width ?? 64,
      height: payload.height ?? 64,
      z_index: payload.z_index ?? 1,
      data_json: payload.data_json ?? {},
    })
    .select('*')
    .single();

  if (error) return { data: null, error: error.message };
  return { data: data as SceneElement, error: null };
}

export async function moveSceneElement(
  elementId: string,
  expectedVersion: number,
  x: number,
  y: number
): Promise<{ data: SceneElement | null; conflict: boolean; error: string | null }> {
  const { data, error } = await supabase
    .from('scene_elements')
    .update({
      x: Math.round(x * 100) / 100,
      y: Math.round(y * 100) / 100,
      version: expectedVersion + 1,
    })
    .eq('id', elementId)
    .eq('version', expectedVersion)
    .select('*');

  if (error) return { data: null, conflict: false, error: error.message };
  if (!data || data.length === 0) {
    // Recarrega versão atual e mantém UX fluida sem travar arraste
    const { data: fresh } = await supabase
      .from('scene_elements')
      .select('*')
      .eq('id', elementId)
      .maybeSingle();
    return {
      data: (fresh as SceneElement | null) ?? null,
      conflict: true,
      error: 'Elemento movido por outra pessoa.',
    };
  }
  return { data: data[0] as SceneElement, conflict: false, error: null };
}

export async function deleteSceneElement(elementId: string): Promise<{ error: string | null }> {
  const { error } = await supabase.from('scene_elements').delete().eq('id', elementId);
  return { error: error?.message ?? null };
}

export function subscribeSceneElements(sceneId: string, onChange: () => void) {
  const channel = supabase
    .channel(`scene_elements:${sceneId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'scene_elements',
        filter: `scene_id=eq.${sceneId}`,
      },
      () => onChange()
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}
