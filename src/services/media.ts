import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import { supabase } from '../lib/supabase';
import { AssetKind, CharacterVisibility, MediaAsset } from '../types/domain';

export const MEDIA_BUCKET = 'vessal-media';
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;

const assetMetaCache = new Map<string, MediaAsset>();

export async function getAssetMeta(assetId: string | null | undefined): Promise<MediaAsset | null> {
  if (!assetId) return null;
  const cached = assetMetaCache.get(assetId);
  if (cached) return cached;

  const { data, error } = await supabase
    .from('assets')
    .select('*')
    .eq('id', assetId)
    .maybeSingle();

  if (error || !data) return null;
  const meta = data as MediaAsset;
  assetMetaCache.set(assetId, meta);
  return meta;
}

function buildPaths(ownerId: string, campaignId: string | null, kind: AssetKind, ext: string) {
  const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const folder = campaignId ? `campaigns/${campaignId}/${kind}` : `${ownerId}/${kind}`;
  return {
    storagePath: `${folder}/${id}.${ext}`,
    thumbPath: `${folder}/${id}_thumb.${ext}`,
  };
}

async function uriToBytes(uri: string): Promise<ArrayBuffer> {
  const res = await fetch(uri);
  return res.arrayBuffer();
}

export async function pickAndUploadImage(params: {
  ownerId: string;
  campaignId: string | null;
  kind: AssetKind;
  visibility: CharacterVisibility;
}): Promise<{ asset: MediaAsset | null; error: string | null }> {
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) {
    return { asset: null, error: 'Permissão de acesso à galeria negada.' };
  }

  const picked = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    quality: 1,
    allowsEditing: params.kind !== 'map',
    aspect: params.kind === 'map' ? undefined : [1, 1],
  });

  if (picked.canceled || !picked.assets?.[0]) {
    return { asset: null, error: null };
  }

  const source = picked.assets[0];
  const rawMime = (source.mimeType ?? 'image/jpeg').toLowerCase();
  if (
    !rawMime.startsWith('image/') ||
    (source.mimeType && !ALLOWED_MIME_TYPES.includes(rawMime as (typeof ALLOWED_MIME_TYPES)[number]))
  ) {
    return {
      asset: null,
      error: 'Formato não permitido. Use JPEG, PNG ou WebP.',
    };
  }

  // Compressão no aparelho antes do upload (economiza banda e memória em aparelhos fracos)
  const mainMaxWidth = params.kind === 'map' ? 1600 : 800;
  const thumbMaxWidth = params.kind === 'map' ? 320 : 128;

  const mainManip = await ImageManipulator.manipulateAsync(
    source.uri,
    [{ resize: { width: Math.min(source.width || mainMaxWidth, mainMaxWidth) } }],
    { compress: 0.78, format: ImageManipulator.SaveFormat.JPEG }
  );

  const thumbManip = await ImageManipulator.manipulateAsync(
    source.uri,
    [{ resize: { width: Math.min(source.width || thumbMaxWidth, thumbMaxWidth) } }],
    { compress: 0.65, format: ImageManipulator.SaveFormat.JPEG }
  );

  const mainBytes = await uriToBytes(mainManip.uri);
  if (mainBytes.byteLength > MAX_IMAGE_BYTES) {
    return {
      asset: null,
      error: 'Imagem acima do limite de 5 MB mesmo após compressão.',
    };
  }
  const thumbBytes = await uriToBytes(thumbManip.uri);

  const { storagePath, thumbPath } = buildPaths(params.ownerId, params.campaignId, params.kind, 'jpg');

  const upMain = await supabase.storage
    .from(MEDIA_BUCKET)
    .upload(storagePath, mainBytes, {
      contentType: 'image/jpeg',
      upsert: false,
    });

  if (upMain.error) {
    return { asset: null, error: upMain.error.message };
  }

  const upThumb = await supabase.storage
    .from(MEDIA_BUCKET)
    .upload(thumbPath, thumbBytes, {
      contentType: 'image/jpeg',
      upsert: false,
    });

  const { data, error } = await supabase
    .from('assets')
    .insert({
      campaign_id: params.campaignId,
      owner_id: params.ownerId,
      kind: params.kind,
      visibility: params.visibility,
      storage_bucket: MEDIA_BUCKET,
      storage_path: storagePath,
      thumb_path: upThumb.error ? null : thumbPath,
      mime_type: 'image/jpeg',
      size_bytes: mainBytes.byteLength,
      width: mainManip.width,
      height: mainManip.height,
    })
    .select('*')
    .single();

  if (error || !data) {
    await supabase.storage.from(MEDIA_BUCKET).remove([storagePath, thumbPath]);
    return { asset: null, error: error?.message ?? 'Erro ao salvar metadados da imagem.' };
  }

  const meta = data as MediaAsset;
  assetMetaCache.set(meta.id, meta);
  return { asset: meta, error: null };
}
