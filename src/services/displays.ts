import { supabase } from '../lib/supabase';
import { Scene, SceneElement, TableDisplay } from '../types/domain';
import { getAssetMeta } from './media';

const MEDIA_BUCKET = 'vessal-media';
const DISPLAY_URL_TTL_SECONDS = 12 * 3600;

export async function listCampaignDisplays(
  campaignId: string
): Promise<{ data: TableDisplay[]; error: string | null }> {
  const { data, error } = await supabase
    .from('table_displays')
    .select('id, campaign_id, device_label, status, channel_secret, approved_by, approved_at, last_seen_at, created_at, updated_at')
    .eq('campaign_id', campaignId)
    .order('created_at', { ascending: false });

  if (error) return { data: [], error: error.message };
  return { data: (data ?? []) as TableDisplay[], error: null };
}

export async function approveTableDisplay(
  displayId: string
): Promise<{ data: TableDisplay | null; error: string | null }> {
  const { data, error } = await supabase.rpc('approve_table_display', {
    p_display_id: displayId,
  });
  if (error) return { data: null, error: error.message };
  return { data: data as TableDisplay, error: null };
}

export async function revokeTableDisplay(
  displayId: string
): Promise<{ data: TableDisplay | null; error: string | null }> {
  const { data, error } = await supabase.rpc('revoke_table_display', {
    p_display_id: displayId,
  });
  if (error) return { data: null, error: error.message };
  return { data: data as TableDisplay, error: null };
}

/**
 * Gera URLs assinadas de 12h e grava em table_display_media APENAS para assets
 * visibility = 'campaign' (mapa e tokens compartilhados da cena ativa).
 */
export async function syncDisplayMediaSignedUrls(
  campaignId: string,
  scene: Scene | null,
  elements: SceneElement[],
  characterAvatarAssetIds: Record<string, string | null | undefined> = {}
): Promise<void> {
  if (!scene || scene.gm_only) return;

  const assetIds = new Set<string>();
  if (scene.map_asset_id) assetIds.add(scene.map_asset_id);
  for (const el of elements) {
    if (el.layer !== 'shared') continue;
    if (el.asset_id) assetIds.add(el.asset_id);
    if (el.character_id && characterAvatarAssetIds[el.character_id]) {
      assetIds.add(characterAvatarAssetIds[el.character_id]!);
    }
  }

  const expiresAt = new Date(Date.now() + DISPLAY_URL_TTL_SECONDS * 1000).toISOString();

  for (const assetId of assetIds) {
    const meta = await getAssetMeta(assetId);
    if (!meta || meta.campaign_id !== campaignId || meta.visibility !== 'campaign') {
      continue;
    }
    const { data, error } = await supabase.storage
      .from(MEDIA_BUCKET)
      .createSignedUrl(meta.storage_path, DISPLAY_URL_TTL_SECONDS);
    if (error || !data?.signedUrl) continue;

    await supabase.from('table_display_media').upsert(
      {
        campaign_id: campaignId,
        asset_id: assetId,
        signed_url: data.signedUrl,
        expires_at: expiresAt,
      },
      { onConflict: 'campaign_id,asset_id' }
    );
  }
}

export function subscribeCampaignDisplays(campaignId: string, onChange: () => void) {
  const channel = supabase
    .channel(`table_displays:${campaignId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'table_displays',
        filter: `campaign_id=eq.${campaignId}`,
      },
      () => onChange()
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}

export interface DisplayBroadcastSender {
  sendCamera: (centerX: number, centerY: number, scale: number) => void;
  sendTokenDrag: (elementId: string, x: number, y: number) => void;
  sendSync: (reason: string) => void;
  sendRevoked: () => void;
  close: () => void;
}

export function createDisplayBroadcastSender(channelSecret: string): DisplayBroadcastSender {
  const channel = supabase.channel(`vessal-display:${channelSecret}`, {
    config: { broadcast: { self: false } },
  });
  channel.subscribe();

  return {
    sendCamera: (centerX, centerY, scale) => {
      channel.send({
        type: 'broadcast',
        event: 'camera',
        payload: { centerX, centerY, scale },
      });
    },
    sendTokenDrag: (elementId, x, y) => {
      channel.send({
        type: 'broadcast',
        event: 'token_drag',
        payload: { elementId, x, y },
      });
    },
    sendSync: (reason) => {
      channel.send({
        type: 'broadcast',
        event: 'sync',
        payload: { reason, at: Date.now() },
      });
    },
    sendRevoked: () => {
      channel.send({
        type: 'broadcast',
        event: 'revoked',
        payload: { at: Date.now() },
      });
    },
    close: () => {
      supabase.removeChannel(channel);
    },
  };
}
