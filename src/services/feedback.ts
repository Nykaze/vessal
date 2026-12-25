import { Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import { supabase } from '../lib/supabase';
import { APP_VERSION, APP_VERSION_CODE } from '../config/appVersion';
import { MAX_IMAGE_BYTES, ALLOWED_MIME_TYPES } from './media';

export const FEEDBACK_BUCKET = 'vessal-feedback';

export type FeedbackKind = 'bug' | 'suggestion' | 'praise';
export type FeedbackStatus = 'received' | 'reviewing' | 'resolved' | 'declined';

export interface FeedbackEntry {
  id: string;
  user_id: string;
  user_name: string;
  user_email: string;
  kind: FeedbackKind;
  title: string;
  description: string;
  screenshot_path: string | null;
  app_version: string;
  device_model: string;
  os_info: string;
  status: FeedbackStatus;
  admin_reply: string | null;
  replied_at: string | null;
  replied_by: string | null;
  created_at: string;
  updated_at: string;
}

export function getAutoDeviceMetadata(): {
  appVersion: string;
  deviceModel: string;
  osInfo: string;
} {
  const constants = (Platform.constants ?? {}) as Record<string, unknown>;
  const brand = typeof constants.Brand === 'string' ? constants.Brand : '';
  const model =
    typeof constants.Model === 'string'
      ? constants.Model
      : typeof constants.model === 'string'
        ? constants.model
        : '';
  const deviceModel = [brand, model].filter(Boolean).join(' ').trim() || Platform.OS;

  const osRelease =
    typeof constants.Release === 'string'
      ? constants.Release
      : String(Platform.Version ?? '');
  const osInfo = `${Platform.OS === 'android' ? 'Android' : Platform.OS === 'ios' ? 'iOS' : Platform.OS} ${osRelease}`.trim();

  return {
    appVersion: `${APP_VERSION} (build ${APP_VERSION_CODE})`,
    deviceModel,
    osInfo,
  };
}

export async function pickFeedbackScreenshot(): Promise<{
  uri: string | null;
  error: string | null;
}> {
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) {
    return { uri: null, error: 'Permissão de acesso à galeria negada.' };
  }

  const picked = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    quality: 1,
    allowsEditing: false,
  });

  if (picked.canceled || !picked.assets?.[0]) {
    return { uri: null, error: null };
  }

  const source = picked.assets[0];
  const rawMime = (source.mimeType ?? 'image/jpeg').toLowerCase();
  if (
    !rawMime.startsWith('image/') ||
    (source.mimeType && !ALLOWED_MIME_TYPES.includes(rawMime as (typeof ALLOWED_MIME_TYPES)[number]))
  ) {
    return { uri: null, error: 'Formato não permitido. Use JPEG, PNG ou WebP.' };
  }

  const resized = await ImageManipulator.manipulateAsync(
    source.uri,
    [{ resize: { width: Math.min(source.width || 1280, 1280) } }],
    { compress: 0.78, format: ImageManipulator.SaveFormat.JPEG }
  );
  return { uri: resized.uri, error: null };
}

async function uploadFeedbackScreenshot(
  userId: string,
  localUri: string
): Promise<{ path: string | null; error: string | null }> {
  const res = await fetch(localUri);
  const bytes = await res.arrayBuffer();
  if (bytes.byteLength > MAX_IMAGE_BYTES) {
    return { path: null, error: 'Captura acima do limite de 5 MB.' };
  }
  const fileName = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}.jpg`;
  const path = `${userId}/${fileName}`;
  const up = await supabase.storage.from(FEEDBACK_BUCKET).upload(path, bytes, {
    contentType: 'image/jpeg',
    upsert: false,
  });
  if (up.error) return { path: null, error: up.error.message };
  return { path, error: null };
}

export async function submitFeedback(payload: {
  userId: string;
  userName: string;
  userEmail: string;
  kind: FeedbackKind;
  title: string;
  description: string;
  screenshotLocalUri?: string | null;
}): Promise<{ data: FeedbackEntry | null; error: string | null }> {
  const title = payload.title.trim();
  const description = payload.description.trim();
  if (title.length < 2) return { data: null, error: 'Informe um título curto (mín. 2 caracteres).' };
  if (description.length < 3) return { data: null, error: 'Descreva o retorno com mais detalhes.' };

  let screenshotPath: string | null = null;
  if (payload.screenshotLocalUri) {
    const up = await uploadFeedbackScreenshot(payload.userId, payload.screenshotLocalUri);
    if (up.error) return { data: null, error: up.error };
    screenshotPath = up.path;
  }

  const meta = getAutoDeviceMetadata();
  const { data, error } = await supabase
    .from('app_feedback')
    .insert({
      user_id: payload.userId,
      user_name: payload.userName,
      user_email: payload.userEmail,
      kind: payload.kind,
      title,
      description,
      screenshot_path: screenshotPath,
      app_version: meta.appVersion,
      device_model: meta.deviceModel,
      os_info: meta.osInfo,
    })
    .select('*')
    .single();

  if (error) return { data: null, error: error.message };
  return { data: data as FeedbackEntry, error: null };
}

export async function listMyFeedback(
  userId: string
): Promise<{ data: FeedbackEntry[]; error: string | null }> {
  const { data, error } = await supabase
    .from('app_feedback')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });

  if (error) return { data: [], error: error.message };
  return { data: (data ?? []) as FeedbackEntry[], error: null };
}

export async function getFeedbackScreenshotUrl(
  path: string | null | undefined
): Promise<string | null> {
  if (!path) return null;
  const { data, error } = await supabase.storage
    .from(FEEDBACK_BUCKET)
    .createSignedUrl(path, 3600);
  if (error || !data?.signedUrl) return null;
  return data.signedUrl;
}

export function subscribeMyFeedback(userId: string, onChange: () => void) {
  const channel = supabase
    .channel(`app_feedback:${userId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'app_feedback',
        filter: `user_id=eq.${userId}`,
      },
      () => onChange()
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}
