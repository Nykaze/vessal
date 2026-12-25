import { supabase } from '../lib/supabase';
import { RpgSystem, SystemSchema } from '../types/domain';
import sampleSystemsData from '../data/sampleSystems.json';

export interface SampleSystemTemplate {
  name: string;
  description: string;
  visibility: 'private' | 'campaign' | 'public';
  schema_json: SystemSchema;
}

export const SAMPLE_SYSTEMS: SampleSystemTemplate[] = sampleSystemsData as SampleSystemTemplate[];

export async function listAvailableSystems(): Promise<{ data: RpgSystem[]; error: string | null }> {
  const { data, error } = await supabase
    .from('systems')
    .select('*')
    .order('updated_at', { ascending: false });

  if (error) return { data: [], error: error.message };
  return { data: (data ?? []) as RpgSystem[], error: null };
}

export async function getSystemById(systemId: string): Promise<RpgSystem | null> {
  const { data, error } = await supabase
    .from('systems')
    .select('*')
    .eq('id', systemId)
    .maybeSingle();

  if (error || !data) return null;
  return data as RpgSystem;
}

export async function createSystem(
  ownerId: string,
  payload: {
    name: string;
    description: string;
    visibility?: 'private' | 'campaign' | 'public';
    schema_json: SystemSchema;
  }
): Promise<{ data: RpgSystem | null; error: string | null }> {
  const trimmed = payload.name.trim();
  if (!trimmed) return { data: null, error: 'Informe um nome para o sistema.' };

  const { data, error } = await supabase
    .from('systems')
    .insert({
      owner_id: ownerId,
      name: trimmed,
      description: payload.description.trim(),
      visibility: payload.visibility ?? 'campaign',
      schema_json: payload.schema_json,
    })
    .select('*')
    .single();

  if (error) return { data: null, error: error.message };
  return { data: data as RpgSystem, error: null };
}

export async function updateSystemOptimistic(
  systemId: string,
  expectedVersion: number,
  payload: {
    name: string;
    description: string;
    schema_json: SystemSchema;
  }
): Promise<{ data: RpgSystem | null; conflict: boolean; error: string | null }> {
  const { data, error } = await supabase
    .from('systems')
    .update({
      name: payload.name.trim(),
      description: payload.description.trim(),
      schema_json: payload.schema_json,
      version: expectedVersion + 1,
    })
    .eq('id', systemId)
    .eq('version', expectedVersion)
    .select('*');

  if (error) return { data: null, conflict: false, error: error.message };
  if (!data || data.length === 0) {
    return {
      data: null,
      conflict: true,
      error: 'Este sistema foi atualizado por outra pessoa. Seu rascunho foi mantido.',
    };
  }
  return { data: data[0] as RpgSystem, conflict: false, error: null };
}

export async function forceUpdateSystem(
  systemId: string,
  payload: { name: string; description: string; schema_json: SystemSchema }
): Promise<{ data: RpgSystem | null; error: string | null }> {
  const current = await getSystemById(systemId);
  const nextVersion = (current?.version ?? 1) + 1;
  const { data, error } = await supabase
    .from('systems')
    .update({
      name: payload.name.trim(),
      description: payload.description.trim(),
      schema_json: payload.schema_json,
      version: nextVersion,
    })
    .eq('id', systemId)
    .select('*')
    .single();

  if (error) return { data: null, error: error.message };
  return { data: data as RpgSystem, error: null };
}
