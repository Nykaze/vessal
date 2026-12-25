import { supabase } from '../lib/supabase';
import { Scene, SceneElement, SceneElementType, SceneFogExplored, SceneLayer } from '../types/domain';

export type SceneUpdatePatch = Partial<
  Pick<
    Scene,
    | 'name'
    | 'map_asset_id'
    | 'grid_enabled'
    | 'grid_snap'
    | 'grid_size'
    | 'grid_type'
    | 'grid_offset_x'
    | 'grid_offset_y'
    | 'grid_opacity'
    | 'grid_unit_label'
    | 'grid_unit_value'
    | 'ambient_darkness'
    | 'fog_enabled'
    | 'restrict_movement_through_walls'
    | 'gm_camera_json'
    | 'gm_only'
  >
>;

function normalizeScene(row: Record<string, unknown>): Scene {
  return {
    ...(row as unknown as Scene),
    grid_type: ((row.grid_type as Scene['grid_type']) ?? 'square'),
    grid_offset_x: Number(row.grid_offset_x ?? 0),
    grid_offset_y: Number(row.grid_offset_y ?? 0),
    grid_opacity: Number(row.grid_opacity ?? 0.18),
    grid_unit_value: Number(row.grid_unit_value ?? 1.5),
    ambient_darkness: Number(row.ambient_darkness ?? 0),
    fog_enabled: row.fog_enabled !== false,
    restrict_movement_through_walls: row.restrict_movement_through_walls !== false,
    gm_camera_json: (row.gm_camera_json as Scene['gm_camera_json']) ?? {},
  };
}

function normalizeElement(row: Record<string, unknown>): SceneElement {
  return {
    ...(row as unknown as SceneElement),
    asset_id: (row.asset_id as string | null) ?? null,
    x: Number(row.x ?? 0),
    y: Number(row.y ?? 0),
    width: Number(row.width ?? 64),
    height: Number(row.height ?? 64),
    rotation: Number(row.rotation ?? 0),
    z_index: Number(row.z_index ?? 0),
    version: Number(row.version ?? 1),
  };
}

export async function listCampaignScenes(campaignId: string): Promise<{ data: Scene[]; error: string | null }> {
  const { data, error } = await supabase
    .from('scenes')
    .select('*')
    .eq('campaign_id', campaignId)
    .order('created_at', { ascending: true });

  if (error) return { data: [], error: error.message };
  return { data: (data ?? []).map((r) => normalizeScene(r as Record<string, unknown>)), error: null };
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
  grid_type?: Scene['grid_type'];
  grid_offset_x?: number;
  grid_offset_y?: number;
  grid_opacity?: number;
  grid_unit_label?: string;
  grid_unit_value?: number;
  ambient_darkness?: number;
  fog_enabled?: boolean;
  restrict_movement_through_walls?: boolean;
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
  return { data: normalizeScene(data as Record<string, unknown>), error: null };
}

export async function updateScene(
  sceneId: string,
  patch: SceneUpdatePatch
): Promise<{ data: Scene | null; error: string | null }> {
  const { data, error } = await supabase
    .from('scenes')
    .update(patch)
    .eq('id', sceneId)
    .select('*')
    .single();

  if (error) return { data: null, error: error.message };
  return { data: normalizeScene(data as Record<string, unknown>), error: null };
}

export async function listSceneElements(sceneId: string): Promise<{ data: SceneElement[]; error: string | null }> {
  const { data, error } = await supabase
    .from('scene_elements')
    .select('*')
    .eq('scene_id', sceneId)
    .order('z_index', { ascending: true })
    .order('created_at', { ascending: true });

  if (error) return { data: [], error: error.message };
  return { data: (data ?? []).map((r) => normalizeElement(r as Record<string, unknown>)), error: null };
}

export async function createSceneElement(payload: {
  scene_id: string;
  campaign_id: string;
  type: SceneElementType;
  layer: SceneLayer;
  owner_id: string;
  character_id?: string | null;
  asset_id?: string | null;
  x: number;
  y: number;
  width?: number;
  height?: number;
  rotation?: number;
  z_index?: number;
  data_json?: Record<string, unknown>;
}): Promise<{ data: SceneElement | null; error: string | null }> {
  const { data, error } = await supabase
    .from('scene_elements')
    .insert({
      ...payload,
      width: payload.width ?? 64,
      height: payload.height ?? 64,
      rotation: payload.rotation ?? 0,
      z_index: payload.z_index ?? 1,
      data_json: payload.data_json ?? {},
    })
    .select('*')
    .single();

  if (error) return { data: null, error: error.message };
  return { data: normalizeElement(data as Record<string, unknown>), error: null };
}

export async function updateSceneElement(
  elementId: string,
  patch: Partial<
    Pick<
      SceneElement,
      'layer' | 'asset_id' | 'character_id' | 'x' | 'y' | 'width' | 'height' | 'rotation' | 'z_index' | 'data_json'
    >
  >,
  expectedVersion?: number
): Promise<{ data: SceneElement | null; conflict: boolean; error: string | null }> {
  let query = supabase
    .from('scene_elements')
    .update({
      ...patch,
      ...(expectedVersion !== undefined ? { version: expectedVersion + 1 } : {}),
    })
    .eq('id', elementId);

  if (expectedVersion !== undefined) {
    query = query.eq('version', expectedVersion);
  }

  const { data, error } = await query.select('*');
  if (error) return { data: null, conflict: false, error: error.message };
  if (!data || data.length === 0) {
    const { data: fresh } = await supabase
      .from('scene_elements')
      .select('*')
      .eq('id', elementId)
      .maybeSingle();
    return {
      data: fresh ? normalizeElement(fresh as Record<string, unknown>) : null,
      conflict: true,
      error: 'Elemento atualizado por outra pessoa.',
    };
  }
  return { data: normalizeElement(data[0] as Record<string, unknown>), conflict: false, error: null };
}

export async function moveSceneElement(
  elementId: string,
  expectedVersion: number,
  x: number,
  y: number
): Promise<{ data: SceneElement | null; conflict: boolean; error: string | null }> {
  return updateSceneElement(
    elementId,
    {
      x: Math.round(x * 100) / 100,
      y: Math.round(y * 100) / 100,
    },
    expectedVersion
  );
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

export function subscribeSceneElementsIncremental(
  sceneId: string,
  handlers: {
    onInsert: (el: SceneElement) => void;
    onUpdate: (el: SceneElement) => void;
    onDelete: (id: string) => void;
  }
) {
  const channel = supabase
    .channel(`scene_elements_inc:${sceneId}`)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'scene_elements',
        filter: `scene_id=eq.${sceneId}`,
      },
      (payload) => handlers.onInsert(normalizeElement(payload.new as Record<string, unknown>))
    )
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'scene_elements',
        filter: `scene_id=eq.${sceneId}`,
      },
      (payload) => handlers.onUpdate(normalizeElement(payload.new as Record<string, unknown>))
    )
    .on(
      'postgres_changes',
      {
        event: 'DELETE',
        schema: 'public',
        table: 'scene_elements',
        filter: `scene_id=eq.${sceneId}`,
      },
      (payload) => {
        const oldRow = payload.old as Record<string, unknown> | null;
        if (oldRow?.id) handlers.onDelete(String(oldRow.id));
      }
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}

export interface SceneLiveChannel {
  broadcastDrag: (elementId: string, x: number, y: number, senderId: string) => void;
  broadcastSyncPulse: (reason: string) => void;
  unsubscribe: () => void;
}

export function createSceneLiveChannel(
  sceneId: string,
  handlers: {
    onTokenDrag?: (payload: { elementId: string; x: number; y: number; senderId: string }) => void;
    onSyncPulse?: (reason: string) => void;
  }
): SceneLiveChannel {
  const channel = supabase
    .channel(`vessal-scene-live:${sceneId}`, {
      config: { broadcast: { self: false } },
    })
    .on('broadcast', { event: 'token_drag' }, ({ payload }) => {
      if (
        handlers.onTokenDrag &&
        payload?.elementId &&
        typeof payload.x === 'number' &&
        typeof payload.y === 'number'
      ) {
        handlers.onTokenDrag(payload as { elementId: string; x: number; y: number; senderId: string });
      }
    })
    .on('broadcast', { event: 'sync_pulse' }, ({ payload }) => {
      if (handlers.onSyncPulse) handlers.onSyncPulse(String(payload?.reason ?? 'update'));
    })
    .subscribe();

  return {
    broadcastDrag: (elementId, x, y, senderId) => {
      channel.send({
        type: 'broadcast',
        event: 'token_drag',
        payload: { elementId, x, y, senderId },
      });
    },
    broadcastSyncPulse: (reason) => {
      channel.send({
        type: 'broadcast',
        event: 'sync_pulse',
        payload: { reason, at: Date.now() },
      });
    },
    unsubscribe: () => {
      supabase.removeChannel(channel);
    },
  };
}

export async function listSceneFogExplored(
  sceneId: string
): Promise<{ data: SceneFogExplored[]; error: string | null }> {
  const { data, error } = await supabase
    .from('scene_fog_explored')
    .select('*')
    .eq('scene_id', sceneId)
    .order('created_at', { ascending: true });

  if (error) return { data: [], error: error.message };
  return { data: (data ?? []) as SceneFogExplored[], error: null };
}

export async function appendSceneFogExplored(payload: {
  scene_id: string;
  campaign_id: string;
  op: 'reveal' | 'hide';
  source: 'auto' | 'manual';
  points_json: { x: number; y: number }[];
  created_by: string;
}): Promise<{ data: SceneFogExplored | null; error: string | null }> {
  const { data, error } = await supabase
    .from('scene_fog_explored')
    .insert(payload)
    .select('*')
    .single();

  if (error) return { data: null, error: error.message };
  return { data: data as SceneFogExplored, error: null };
}

export async function clearSceneFogExplored(sceneId: string): Promise<{ error: string | null }> {
  const { error } = await supabase.from('scene_fog_explored').delete().eq('scene_id', sceneId);
  return { error: error?.message ?? null };
}

export function subscribeSceneFogExplored(sceneId: string, onChange: () => void) {
  const channel = supabase
    .channel(`scene_fog_explored:${sceneId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'scene_fog_explored',
        filter: `scene_id=eq.${sceneId}`,
      },
      () => onChange()
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}

export function subscribeSceneMeta(sceneId: string, onChange: (scene?: Scene) => void) {
  const channel = supabase
    .channel(`scenes:${sceneId}`)
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'scenes',
        filter: `id=eq.${sceneId}`,
      },
      (payload) => onChange(normalizeScene(payload.new as Record<string, unknown>))
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}
