-- Vessal — Migration Bloco 2 (Distribuição): Atualização silenciosa OTA self-hosted (Expo Updates v1)
-- O manifesto fica no Postgres do home lab; bundle e assets ficam no GitHub Pages estático (/vessal/ota/...).

CREATE TABLE IF NOT EXISTS public.app_ota_updates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  runtime_version text NOT NULL,
  platform text NOT NULL CHECK (platform IN ('android', 'ios')),
  release_notes text NOT NULL DEFAULT '',
  manifest_json jsonb NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS app_ota_updates_lookup_idx
  ON public.app_ota_updates (platform, runtime_version, is_active, created_at DESC);

ALTER TABLE public.app_ota_updates ENABLE ROW LEVEL SECURITY;

-- Ninguém lê/escreve diretamente na tabela pela API pública; o app consulta só a RPC SECURITY DEFINER.
-- Publicação é feita exclusivamente por script local com supabase_admin via SSH.

CREATE OR REPLACE FUNCTION public.expo_updates_manifest()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
DECLARE
  v_headers jsonb;
  v_platform text;
  v_runtime text;
  v_manifest jsonb;
  v_base_headers text;
BEGIN
  BEGIN
    v_headers := COALESCE(current_setting('request.headers', true), '{}')::jsonb;
  EXCEPTION WHEN OTHERS THEN
    v_headers := '{}'::jsonb;
  END;

  v_platform := lower(COALESCE(NULLIF(trim(v_headers->>'expo-platform'), ''), 'android'));
  v_runtime := trim(COALESCE(v_headers->>'expo-runtime-version', ''));

  v_base_headers := '[{"expo-protocol-version": "1"}, {"expo-sfv-version": "0"}, {"expo-manifest-filters": ""}, {"expo-server-defined-headers": ""}, {"cache-control": "private, max-age=0"}';

  IF v_runtime <> '' THEN
    SELECT u.manifest_json
      INTO v_manifest
      FROM public.app_ota_updates u
     WHERE u.platform = v_platform
       AND u.runtime_version = v_runtime
       AND u.is_active = true
     ORDER BY u.created_at DESC
     LIMIT 1;
  END IF;

  IF v_manifest IS NULL THEN
    -- HTTP 204 sem Content-Type (compatível com HTTP/2 e OkHttp/expo-updates).
    PERFORM set_config('response.headers', v_base_headers || ']', true);
    PERFORM set_config('response.status', '204', true);
    RETURN NULL;
  END IF;

  PERFORM set_config(
    'response.headers',
    v_base_headers || ', {"content-type": "application/json; charset=utf-8"}]',
    true
  );
  RETURN v_manifest;
END;
$$;

REVOKE ALL ON FUNCTION public.expo_updates_manifest() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.expo_updates_manifest() TO anon, authenticated;
