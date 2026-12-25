import { supabase } from '../lib/supabase';
import { DoorState, SceneWall, WallType } from '../types/domain';

export function defaultFlagsForWallType(
  wallType: WallType,
  doorState: DoorState = 'closed'
): { blocks_vision: boolean; blocks_light: boolean; blocks_movement: boolean; door_state: DoorState } {
  if (wallType === 'window') {
    return { blocks_vision: false, blocks_light: false, blocks_movement: true, door_state: 'closed' };
  }
  if (wallType === 'terrain') {
    return { blocks_vision: false, blocks_light: false, blocks_movement: true, door_state: 'closed' };
  }
  if (wallType === 'door') {
    const open = doorState === 'open';
    return {
      blocks_vision: !open,
      blocks_light: !open,
      blocks_movement: !open,
      door_state: open ? 'open' : doorState === 'locked' ? 'locked' : 'closed',
    };
  }
  if (wallType === 'secret_door') {
    const open = doorState === 'open';
    return {
      blocks_vision: !open,
      blocks_light: !open,
      blocks_movement: !open,
      door_state: doorState,
    };
  }
  return { blocks_vision: true, blocks_light: true, blocks_movement: true, door_state: 'closed' };
}

export async function listSceneWalls(
  sceneId: string,
  isGm: boolean
): Promise<{ data: SceneWall[]; error: string | null }> {
  const table = isGm ? 'scene_walls' : 'scene_walls_player';
  const { data, error } = await supabase
    .from(table)
    .select('*')
    .eq('scene_id', sceneId);

  if (error) return { data: [], error: error.message };
  const normalized = (data ?? []).map((row) => ({
    ...row,
    x1: Number(row.x1),
    y1: Number(row.y1),
    x2: Number(row.x2),
    y2: Number(row.y2),
  })) as SceneWall[];
  return { data: normalized, error: null };
}

export async function createSceneWall(payload: {
  scene_id: string;
  campaign_id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  wall_type?: WallType;
  door_state?: DoorState;
  blocks_vision?: boolean;
  blocks_light?: boolean;
  blocks_movement?: boolean;
}): Promise<{ data: SceneWall | null; error: string | null }> {
  const wallType: WallType = payload.wall_type ?? 'wall';
  const initialState: DoorState =
    wallType === 'secret_door' ? payload.door_state ?? 'secret' : payload.door_state ?? 'closed';
  const defaults = defaultFlagsForWallType(wallType, initialState);

  const { data, error } = await supabase
    .from('scene_walls')
    .insert({
      scene_id: payload.scene_id,
      campaign_id: payload.campaign_id,
      x1: Math.round(payload.x1 * 100) / 100,
      y1: Math.round(payload.y1 * 100) / 100,
      x2: Math.round(payload.x2 * 100) / 100,
      y2: Math.round(payload.y2 * 100) / 100,
      wall_type: wallType,
      door_state: defaults.door_state,
      blocks_vision: payload.blocks_vision ?? defaults.blocks_vision,
      blocks_light: payload.blocks_light ?? defaults.blocks_light,
      blocks_movement: payload.blocks_movement ?? defaults.blocks_movement,
    })
    .select('*')
    .single();

  if (error) return { data: null, error: error.message };
  return {
    data: {
      ...data,
      x1: Number(data.x1),
      y1: Number(data.y1),
      x2: Number(data.x2),
      y2: Number(data.y2),
    } as SceneWall,
    error: null,
  };
}

export async function updateSceneWall(
  wallId: string,
  patch: Partial<
    Pick<
      SceneWall,
      | 'x1'
      | 'y1'
      | 'x2'
      | 'y2'
      | 'wall_type'
      | 'door_state'
      | 'blocks_vision'
      | 'blocks_light'
      | 'blocks_movement'
    >
  >,
  expectedVersion?: number
): Promise<{ data: SceneWall | null; error: string | null }> {
  let query = supabase
    .from('scene_walls')
    .update({
      ...patch,
      ...(expectedVersion !== undefined ? { version: expectedVersion + 1 } : {}),
    })
    .eq('id', wallId);

  if (expectedVersion !== undefined) {
    query = query.eq('version', expectedVersion);
  }

  const { data, error } = await query.select('*').maybeSingle();
  if (error) return { data: null, error: error.message };
  if (!data) return { data: null, error: 'Segmento alterado por outro usuário.' };
  return {
    data: {
      ...data,
      x1: Number(data.x1),
      y1: Number(data.y1),
      x2: Number(data.x2),
      y2: Number(data.y2),
    } as SceneWall,
    error: null,
  };
}

export async function setDoorState(
  wall: SceneWall,
  nextState: DoorState
): Promise<{ data: SceneWall | null; error: string | null }> {
  const flags = defaultFlagsForWallType(wall.wall_type, nextState);
  return updateSceneWall(
    wall.id,
    {
      door_state: nextState,
      blocks_vision: flags.blocks_vision,
      blocks_light: flags.blocks_light,
      blocks_movement: flags.blocks_movement,
    },
    wall.version
  );
}

export async function deleteSceneWall(wallId: string): Promise<{ error: string | null }> {
  const { error } = await supabase.from('scene_walls').delete().eq('id', wallId);
  return { error: error?.message ?? null };
}

function normalizeWall(row: Record<string, unknown>): SceneWall {
  return {
    ...(row as unknown as SceneWall),
    x1: Number(row.x1),
    y1: Number(row.y1),
    x2: Number(row.x2),
    y2: Number(row.y2),
    version: Number(row.version ?? 1),
  };
}

export function subscribeSceneWalls(sceneId: string, isGm: boolean, onChange: () => void) {
  const table = isGm ? 'scene_walls' : 'scene_walls_player';
  const channel = supabase
    .channel(`${table}:${sceneId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table,
        filter: `scene_id=eq.${sceneId}`,
      },
      () => onChange()
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}

export function subscribeSceneWallsIncremental(
  sceneId: string,
  isGm: boolean,
  handlers: {
    onInsert: (wall: SceneWall) => void;
    onUpdate: (wall: SceneWall) => void;
    onDelete: (id: string) => void;
  }
) {
  const table = isGm ? 'scene_walls' : 'scene_walls_player';
  const channel = supabase
    .channel(`${table}_inc:${sceneId}`)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table,
        filter: `scene_id=eq.${sceneId}`,
      },
      (payload) => handlers.onInsert(normalizeWall(payload.new as Record<string, unknown>))
    )
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table,
        filter: `scene_id=eq.${sceneId}`,
      },
      (payload) => handlers.onUpdate(normalizeWall(payload.new as Record<string, unknown>))
    )
    .on(
      'postgres_changes',
      {
        event: 'DELETE',
        schema: 'public',
        table,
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
