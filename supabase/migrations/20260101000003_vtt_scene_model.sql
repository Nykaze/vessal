-- Vessal — Migration VTT completa (Bloco 1)
-- Adiciona grade avançada, escuridão ambiente, névoa explorada, paredes/portas/janelas
-- (com espelho sanitizado para jogadores), luzes, assets de token e pareamento seguro de telão.
-- Totalmente aditiva: preserva cenas, tokens e campanhas existentes.

-- ============================================================
-- 1. EVOLUÇÃO DE SCENES (grade, escuridão, névoa, colisão, câmera GM)
-- ============================================================
ALTER TABLE public.scenes
  ADD COLUMN IF NOT EXISTS grid_type text NOT NULL DEFAULT 'square'
    CHECK (grid_type IN ('square', 'hex_pointy', 'hex_flat')),
  ADD COLUMN IF NOT EXISTS grid_offset_x numeric(8,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS grid_offset_y numeric(8,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS grid_opacity numeric(3,2) NOT NULL DEFAULT 0.18
    CHECK (grid_opacity >= 0 AND grid_opacity <= 1),
  ADD COLUMN IF NOT EXISTS ambient_darkness numeric(3,2) NOT NULL DEFAULT 0.0
    CHECK (ambient_darkness >= 0 AND ambient_darkness <= 1),
  ADD COLUMN IF NOT EXISTS fog_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS restrict_movement_through_walls boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS gm_camera_json jsonb NOT NULL DEFAULT '{}'::jsonb;

-- ============================================================
-- 2. EVOLUÇÃO DE SCENE_ELEMENTS (asset_id + tipo 'light' + RLS reforçada)
-- ============================================================
ALTER TABLE public.scene_elements
  ADD COLUMN IF NOT EXISTS asset_id uuid REFERENCES public.assets(id) ON DELETE SET NULL;

ALTER TABLE public.scene_elements
  DROP CONSTRAINT IF EXISTS scene_elements_type_check;

ALTER TABLE public.scene_elements
  ADD CONSTRAINT scene_elements_type_check
    CHECK (type IN ('token', 'light', 'fog_add', 'fog_cut', 'stroke', 'text'));

DROP POLICY IF EXISTS "elements_select_allowed" ON public.scene_elements;
CREATE POLICY "elements_select_allowed" ON public.scene_elements
  FOR SELECT TO authenticated
  USING (
    public.is_campaign_member(campaign_id)
    AND (
      public.is_campaign_gm(campaign_id)
      OR (
        layer = 'shared'
        AND EXISTS (
          SELECT 1 FROM public.scenes s
          WHERE s.id = scene_elements.scene_id
            AND NOT s.gm_only
        )
      )
    )
  );

DROP POLICY IF EXISTS "elements_insert_allowed" ON public.scene_elements;
CREATE POLICY "elements_insert_allowed" ON public.scene_elements
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_campaign_member(campaign_id)
    AND owner_id = auth.uid()
    AND (
      public.is_campaign_gm(campaign_id)
      OR (
        layer = 'shared'
        AND type IN ('stroke', 'text', 'token')
        AND EXISTS (
          SELECT 1 FROM public.scenes s
          WHERE s.id = scene_elements.scene_id
            AND NOT s.gm_only
        )
      )
    )
  );

-- ============================================================
-- 3. PAREDES, PORTAS, JANELAS, PORTAS SECRETAS E TERRENO
-- ============================================================
-- Tabela real: 100% GM-only via RLS (jogador NUNCA vê se é porta secreta)
CREATE TABLE IF NOT EXISTS public.scene_walls (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scene_id uuid NOT NULL REFERENCES public.scenes(id) ON DELETE CASCADE,
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  x1 numeric(10,2) NOT NULL,
  y1 numeric(10,2) NOT NULL,
  x2 numeric(10,2) NOT NULL,
  y2 numeric(10,2) NOT NULL,
  wall_type text NOT NULL DEFAULT 'wall'
    CHECK (wall_type IN ('wall', 'door', 'window', 'secret_door', 'terrain')),
  door_state text NOT NULL DEFAULT 'closed'
    CHECK (door_state IN ('closed', 'open', 'locked', 'secret')),
  blocks_vision boolean NOT NULL DEFAULT true,
  blocks_light boolean NOT NULL DEFAULT true,
  blocks_movement boolean NOT NULL DEFAULT true,
  version int NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS scene_walls_scene_idx ON public.scene_walls (scene_id);
CREATE INDEX IF NOT EXISTS scene_walls_campaign_idx ON public.scene_walls (campaign_id);

DROP TRIGGER IF EXISTS scene_walls_updated_at ON public.scene_walls;
CREATE TRIGGER scene_walls_updated_at
  BEFORE UPDATE ON public.scene_walls
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.scene_walls ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "scene_walls_select_gm" ON public.scene_walls;
CREATE POLICY "scene_walls_select_gm" ON public.scene_walls
  FOR SELECT TO authenticated
  USING (public.is_campaign_gm(campaign_id));

DROP POLICY IF EXISTS "scene_walls_insert_gm" ON public.scene_walls;
CREATE POLICY "scene_walls_insert_gm" ON public.scene_walls
  FOR INSERT TO authenticated
  WITH CHECK (public.is_campaign_gm(campaign_id));

DROP POLICY IF EXISTS "scene_walls_update_gm" ON public.scene_walls;
CREATE POLICY "scene_walls_update_gm" ON public.scene_walls
  FOR UPDATE TO authenticated
  USING (public.is_campaign_gm(campaign_id))
  WITH CHECK (public.is_campaign_gm(campaign_id));

DROP POLICY IF EXISTS "scene_walls_delete_gm" ON public.scene_walls;
CREATE POLICY "scene_walls_delete_gm" ON public.scene_walls
  FOR DELETE TO authenticated
  USING (public.is_campaign_gm(campaign_id));

-- Espelho sanitizado para jogadores e telão (porta secreta vira 'wall' comum)
CREATE TABLE IF NOT EXISTS public.scene_walls_player (
  id uuid PRIMARY KEY REFERENCES public.scene_walls(id) ON DELETE CASCADE,
  scene_id uuid NOT NULL REFERENCES public.scenes(id) ON DELETE CASCADE,
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  x1 numeric(10,2) NOT NULL,
  y1 numeric(10,2) NOT NULL,
  x2 numeric(10,2) NOT NULL,
  y2 numeric(10,2) NOT NULL,
  wall_type text NOT NULL
    CHECK (wall_type IN ('wall', 'door', 'window', 'terrain')),
  door_state text NOT NULL
    CHECK (door_state IN ('closed', 'open', 'locked')),
  blocks_vision boolean NOT NULL,
  blocks_light boolean NOT NULL,
  blocks_movement boolean NOT NULL,
  version int NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS scene_walls_player_scene_idx ON public.scene_walls_player (scene_id);
CREATE INDEX IF NOT EXISTS scene_walls_player_campaign_idx ON public.scene_walls_player (campaign_id);

ALTER TABLE public.scene_walls_player ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "scene_walls_player_select_member" ON public.scene_walls_player;
CREATE POLICY "scene_walls_player_select_member" ON public.scene_walls_player
  FOR SELECT TO authenticated
  USING (
    public.is_campaign_member(campaign_id)
    AND (
      public.is_campaign_gm(campaign_id)
      OR EXISTS (
        SELECT 1 FROM public.scenes s
        WHERE s.id = scene_walls_player.scene_id
          AND NOT s.gm_only
      )
    )
  );

-- Função trigger: projeta scene_walls -> scene_walls_player mascarando portas secretas
CREATE OR REPLACE FUNCTION public.sync_scene_wall_to_player()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_type text;
  v_state text;
  v_vis boolean;
  v_light boolean;
  v_move boolean;
BEGIN
  IF NEW.wall_type = 'secret_door' AND NEW.door_state = 'secret' THEN
    v_type := 'wall';
    v_state := 'closed';
    v_vis := true;
    v_light := true;
    v_move := true;
  ELSIF NEW.wall_type IN ('door', 'secret_door') AND NEW.door_state = 'open' THEN
    v_type := 'door';
    v_state := 'open';
    v_vis := false;
    v_light := false;
    v_move := false;
  ELSE
    v_type := CASE WHEN NEW.wall_type = 'secret_door' THEN 'door' ELSE NEW.wall_type END;
    v_state := CASE WHEN NEW.door_state = 'secret' THEN 'closed' ELSE NEW.door_state END;
    v_vis := NEW.blocks_vision;
    v_light := NEW.blocks_light;
    v_move := NEW.blocks_movement;
  END IF;

  INSERT INTO public.scene_walls_player (
    id, scene_id, campaign_id, x1, y1, x2, y2,
    wall_type, door_state, blocks_vision, blocks_light, blocks_movement,
    version, updated_at
  )
  VALUES (
    NEW.id, NEW.scene_id, NEW.campaign_id, NEW.x1, NEW.y1, NEW.x2, NEW.y2,
    v_type, v_state, v_vis, v_light, v_move,
    NEW.version, NEW.updated_at
  )
  ON CONFLICT (id) DO UPDATE SET
    scene_id = EXCLUDED.scene_id,
    campaign_id = EXCLUDED.campaign_id,
    x1 = EXCLUDED.x1,
    y1 = EXCLUDED.y1,
    x2 = EXCLUDED.x2,
    y2 = EXCLUDED.y2,
    wall_type = EXCLUDED.wall_type,
    door_state = EXCLUDED.door_state,
    blocks_vision = EXCLUDED.blocks_vision,
    blocks_light = EXCLUDED.blocks_light,
    blocks_movement = EXCLUDED.blocks_movement,
    version = EXCLUDED.version,
    updated_at = EXCLUDED.updated_at;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS scene_walls_sync_player_trg ON public.scene_walls;
CREATE TRIGGER scene_walls_sync_player_trg
  AFTER INSERT OR UPDATE ON public.scene_walls
  FOR EACH ROW EXECUTE FUNCTION public.sync_scene_wall_to_player();

-- ============================================================
-- 4. MEMÓRIA DE NÉVOA EXPLORADA
-- ============================================================
CREATE TABLE IF NOT EXISTS public.scene_fog_explored (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scene_id uuid NOT NULL REFERENCES public.scenes(id) ON DELETE CASCADE,
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  op text NOT NULL DEFAULT 'reveal' CHECK (op IN ('reveal', 'hide')),
  source text NOT NULL DEFAULT 'auto' CHECK (source IN ('auto', 'manual')),
  points_json jsonb NOT NULL,
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS scene_fog_explored_scene_idx
  ON public.scene_fog_explored (scene_id, created_at);

ALTER TABLE public.scene_fog_explored ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "fog_explored_select_member" ON public.scene_fog_explored;
CREATE POLICY "fog_explored_select_member" ON public.scene_fog_explored
  FOR SELECT TO authenticated
  USING (
    public.is_campaign_member(campaign_id)
    AND (
      public.is_campaign_gm(campaign_id)
      OR EXISTS (
        SELECT 1 FROM public.scenes s
        WHERE s.id = scene_fog_explored.scene_id
          AND NOT s.gm_only
      )
    )
  );

DROP POLICY IF EXISTS "fog_explored_insert_allowed" ON public.scene_fog_explored;
CREATE POLICY "fog_explored_insert_allowed" ON public.scene_fog_explored
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_campaign_member(campaign_id)
    AND created_by = auth.uid()
    AND (
      public.is_campaign_gm(campaign_id)
      OR (
        op = 'reveal'
        AND source = 'auto'
        AND EXISTS (
          SELECT 1 FROM public.scenes s
          WHERE s.id = scene_fog_explored.scene_id
            AND NOT s.gm_only
        )
      )
    )
  );

DROP POLICY IF EXISTS "fog_explored_delete_gm" ON public.scene_fog_explored;
CREATE POLICY "fog_explored_delete_gm" ON public.scene_fog_explored
  FOR DELETE TO authenticated
  USING (public.is_campaign_gm(campaign_id));

-- ============================================================
-- 5. PAREAMENTO SEGURO DO TELÃO (GitHub Pages)
-- ============================================================
CREATE OR REPLACE FUNCTION public.generate_display_code()
RETURNS text
LANGUAGE plpgsql
SET search_path = public, extensions
AS $$
DECLARE
  alphabet CONSTANT text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  code text := '';
  i int;
  idx int;
BEGIN
  FOR i IN 1..6 LOOP
    idx := 1 + (get_byte(extensions.gen_random_bytes(1), 0) % length(alphabet));
    code := code || substr(alphabet, idx, 1);
  END LOOP;
  RETURN code;
END;
$$;

ALTER TABLE public.campaigns
  ADD COLUMN IF NOT EXISTS display_code text;

DO $$
DECLARE
  r RECORD;
  v_code text;
BEGIN
  FOR r IN SELECT id FROM public.campaigns WHERE display_code IS NULL OR trim(display_code) = '' LOOP
    LOOP
      v_code := public.generate_display_code();
      EXIT WHEN NOT EXISTS (SELECT 1 FROM public.campaigns WHERE display_code = v_code);
    END LOOP;
    UPDATE public.campaigns SET display_code = v_code WHERE id = r.id;
  END LOOP;
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'campaigns_display_code_key'
  ) THEN
    ALTER TABLE public.campaigns ADD CONSTRAINT campaigns_display_code_key UNIQUE (display_code);
  END IF;
END;
$$;

ALTER TABLE public.campaigns
  ALTER COLUMN display_code SET DEFAULT public.generate_display_code(),
  ALTER COLUMN display_code SET NOT NULL;

CREATE TABLE IF NOT EXISTS public.table_displays (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  device_token_hash text NOT NULL CHECK (char_length(device_token_hash) >= 32),
  device_label text NOT NULL DEFAULT 'Telão' CHECK (char_length(trim(device_label)) BETWEEN 1 AND 80),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'revoked')),
  channel_secret uuid NOT NULL DEFAULT gen_random_uuid(),
  approved_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  approved_at timestamptz,
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (campaign_id, device_token_hash)
);

CREATE INDEX IF NOT EXISTS table_displays_campaign_idx ON public.table_displays (campaign_id);

DROP TRIGGER IF EXISTS table_displays_updated_at ON public.table_displays;
CREATE TRIGGER table_displays_updated_at
  BEFORE UPDATE ON public.table_displays
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.table_displays ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "table_displays_select_gm" ON public.table_displays;
CREATE POLICY "table_displays_select_gm" ON public.table_displays
  FOR SELECT TO authenticated
  USING (public.is_campaign_gm(campaign_id));

DROP POLICY IF EXISTS "table_displays_insert_gm" ON public.table_displays;
CREATE POLICY "table_displays_insert_gm" ON public.table_displays
  FOR INSERT TO authenticated
  WITH CHECK (public.is_campaign_gm(campaign_id));

DROP POLICY IF EXISTS "table_displays_update_gm" ON public.table_displays;
CREATE POLICY "table_displays_update_gm" ON public.table_displays
  FOR UPDATE TO authenticated
  USING (public.is_campaign_gm(campaign_id))
  WITH CHECK (public.is_campaign_gm(campaign_id));

DROP POLICY IF EXISTS "table_displays_delete_gm" ON public.table_displays;
CREATE POLICY "table_displays_delete_gm" ON public.table_displays
  FOR DELETE TO authenticated
  USING (public.is_campaign_gm(campaign_id));

-- URLs assinadas de assets públicos da campanha liberados para telões aprovados
CREATE TABLE IF NOT EXISTS public.table_display_media (
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  asset_id uuid NOT NULL REFERENCES public.assets(id) ON DELETE CASCADE,
  signed_url text NOT NULL,
  expires_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (campaign_id, asset_id)
);

DROP TRIGGER IF EXISTS table_display_media_updated_at ON public.table_display_media;
CREATE TRIGGER table_display_media_updated_at
  BEFORE UPDATE ON public.table_display_media
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.table_display_media ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "table_display_media_select_gm" ON public.table_display_media;
CREATE POLICY "table_display_media_select_gm" ON public.table_display_media
  FOR SELECT TO authenticated
  USING (public.is_campaign_gm(campaign_id));

DROP POLICY IF EXISTS "table_display_media_insert_gm" ON public.table_display_media;
CREATE POLICY "table_display_media_insert_gm" ON public.table_display_media
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_campaign_gm(campaign_id)
    AND EXISTS (
      SELECT 1 FROM public.assets a
      WHERE a.id = table_display_media.asset_id
        AND a.campaign_id = table_display_media.campaign_id
        AND a.visibility = 'campaign'
    )
  );

DROP POLICY IF EXISTS "table_display_media_update_gm" ON public.table_display_media;
CREATE POLICY "table_display_media_update_gm" ON public.table_display_media
  FOR UPDATE TO authenticated
  USING (public.is_campaign_gm(campaign_id))
  WITH CHECK (
    public.is_campaign_gm(campaign_id)
    AND EXISTS (
      SELECT 1 FROM public.assets a
      WHERE a.id = table_display_media.asset_id
        AND a.campaign_id = table_display_media.campaign_id
        AND a.visibility = 'campaign'
    )
  );

DROP POLICY IF EXISTS "table_display_media_delete_gm" ON public.table_display_media;
CREATE POLICY "table_display_media_delete_gm" ON public.table_display_media
  FOR DELETE TO authenticated
  USING (public.is_campaign_gm(campaign_id));

-- RPC pública: solicita pareamento pelo código curto (NÃO retorna nenhum dado da campanha)
CREATE OR REPLACE FUNCTION public.request_display_pairing(
  p_display_code text,
  p_device_token_hash text,
  p_device_label text DEFAULT 'Telão'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_campaign_id uuid;
  v_row public.table_displays;
  v_label text := left(COALESCE(NULLIF(trim(p_device_label), ''), 'Telão'), 80);
BEGIN
  IF p_device_token_hash IS NULL OR char_length(trim(p_device_token_hash)) < 32 THEN
    RAISE EXCEPTION 'Token do dispositivo inválido';
  END IF;

  SELECT id INTO v_campaign_id
  FROM public.campaigns
  WHERE upper(display_code) = upper(trim(COALESCE(p_display_code, '')));

  IF v_campaign_id IS NULL THEN
    RAISE EXCEPTION 'Código da mesa inválido';
  END IF;

  SELECT * INTO v_row
  FROM public.table_displays
  WHERE campaign_id = v_campaign_id
    AND device_token_hash = trim(p_device_token_hash);

  IF v_row.id IS NULL THEN
    INSERT INTO public.table_displays (campaign_id, device_token_hash, device_label, status)
    VALUES (v_campaign_id, trim(p_device_token_hash), v_label, 'pending')
    RETURNING * INTO v_row;
  ELSIF v_row.status = 'revoked' THEN
    UPDATE public.table_displays
    SET
      status = 'pending',
      device_label = v_label,
      channel_secret = gen_random_uuid(),
      approved_by = NULL,
      approved_at = NULL,
      last_seen_at = now()
    WHERE id = v_row.id
    RETURNING * INTO v_row;
  ELSE
    UPDATE public.table_displays
    SET device_label = v_label, last_seen_at = now()
    WHERE id = v_row.id
    RETURNING * INTO v_row;
  END IF;

  RETURN jsonb_build_object(
    'display_id', v_row.id,
    'status', v_row.status
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.request_display_pairing(text, text, text) TO anon, authenticated;

-- RPC pública: entrega snapshot SOMENTE para telão aprovado (zero camada GM, zero segredos)
CREATE OR REPLACE FUNCTION public.get_display_snapshot(
  p_display_id uuid,
  p_device_token_hash text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_display public.table_displays;
  v_campaign public.campaigns;
  v_scene public.scenes;
  v_elements jsonb := '[]'::jsonb;
  v_walls jsonb := '[]'::jsonb;
  v_fog jsonb := '[]'::jsonb;
  v_initiative jsonb := '[]'::jsonb;
  v_rolls jsonb := '[]'::jsonb;
  v_urls jsonb := '{}'::jsonb;
BEGIN
  SELECT * INTO v_display
  FROM public.table_displays
  WHERE id = p_display_id
    AND device_token_hash = trim(COALESCE(p_device_token_hash, ''));

  IF v_display.id IS NULL THEN
    RETURN jsonb_build_object('authorized', false, 'status', 'not_found');
  END IF;

  IF v_display.status <> 'approved' THEN
    RETURN jsonb_build_object('authorized', false, 'status', v_display.status);
  END IF;

  UPDATE public.table_displays
  SET last_seen_at = now()
  WHERE id = v_display.id;

  SELECT * INTO v_campaign
  FROM public.campaigns
  WHERE id = v_display.campaign_id;

  IF v_campaign.active_scene_id IS NOT NULL THEN
    SELECT * INTO v_scene
    FROM public.scenes
    WHERE id = v_campaign.active_scene_id
      AND campaign_id = v_campaign.id
      AND NOT gm_only;
  END IF;

  IF v_scene.id IS NULL THEN
    SELECT * INTO v_scene
    FROM public.scenes
    WHERE campaign_id = v_campaign.id
      AND NOT gm_only
    ORDER BY created_at ASC
    LIMIT 1;
  END IF;

  IF v_scene.id IS NOT NULL THEN
    SELECT COALESCE(jsonb_agg(to_jsonb(e) ORDER BY e.z_index ASC, e.created_at ASC), '[]'::jsonb)
      INTO v_elements
    FROM public.scene_elements e
    WHERE e.scene_id = v_scene.id
      AND e.layer = 'shared';

    SELECT COALESCE(jsonb_agg(to_jsonb(w)), '[]'::jsonb)
      INTO v_walls
    FROM public.scene_walls_player w
    WHERE w.scene_id = v_scene.id;

    SELECT COALESCE(jsonb_agg(to_jsonb(f) ORDER BY f.created_at ASC), '[]'::jsonb)
      INTO v_fog
    FROM public.scene_fog_explored f
    WHERE f.scene_id = v_scene.id;
  END IF;

  SELECT COALESCE(jsonb_agg(to_jsonb(i) ORDER BY i.initiative_value DESC, i.sort_order ASC), '[]'::jsonb)
    INTO v_initiative
  FROM public.initiative_entries i
  WHERE i.campaign_id = v_campaign.id
    AND NOT i.gm_only;

  SELECT COALESCE(jsonb_agg(to_jsonb(r) ORDER BY r.created_at DESC), '[]'::jsonb)
    INTO v_rolls
  FROM (
    SELECT id, campaign_id, user_id, character_id, character_name,
           expression, resolved_expression, rolls_json, total, gm_only, created_at
    FROM public.dice_rolls
    WHERE campaign_id = v_campaign.id
      AND NOT gm_only
    ORDER BY created_at DESC
    LIMIT 10
  ) r;

  SELECT COALESCE(jsonb_object_agg(m.asset_id::text, m.signed_url), '{}'::jsonb)
    INTO v_urls
  FROM public.table_display_media m
  JOIN public.assets a ON a.id = m.asset_id
  WHERE m.campaign_id = v_campaign.id
    AND m.expires_at > now()
    AND a.visibility = 'campaign';

  RETURN jsonb_build_object(
    'authorized', true,
    'status', 'approved',
    'channel_secret', v_display.channel_secret,
    'campaign', jsonb_build_object(
      'id', v_campaign.id,
      'name', v_campaign.name,
      'active_scene_id', v_campaign.active_scene_id,
      'modules', v_campaign.modules
    ),
    'scene', CASE WHEN v_scene.id IS NOT NULL THEN to_jsonb(v_scene) ELSE NULL END,
    'elements', v_elements,
    'walls', v_walls,
    'explored_fog', v_fog,
    'initiative', v_initiative,
    'recent_public_rolls', v_rolls,
    'signed_urls', v_urls
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_display_snapshot(uuid, text) TO anon, authenticated;

-- RPCs do GM para aprovar e revogar telões
CREATE OR REPLACE FUNCTION public.approve_table_display(p_display_id uuid)
RETURNS public.table_displays
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.table_displays;
BEGIN
  SELECT * INTO v_row FROM public.table_displays WHERE id = p_display_id;
  IF v_row.id IS NULL THEN
    RAISE EXCEPTION 'Telão não encontrado';
  END IF;
  IF NOT public.is_campaign_gm(v_row.campaign_id) THEN
    RAISE EXCEPTION 'Apenas o mestre pode aprovar telões';
  END IF;

  UPDATE public.table_displays
  SET status = 'approved',
      approved_by = auth.uid(),
      approved_at = now()
  WHERE id = p_display_id
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

GRANT EXECUTE ON FUNCTION public.approve_table_display(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.revoke_table_display(p_display_id uuid)
RETURNS public.table_displays
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.table_displays;
BEGIN
  SELECT * INTO v_row FROM public.table_displays WHERE id = p_display_id;
  IF v_row.id IS NULL THEN
    RAISE EXCEPTION 'Telão não encontrado';
  END IF;
  IF NOT public.is_campaign_gm(v_row.campaign_id) THEN
    RAISE EXCEPTION 'Apenas o mestre pode revogar telões';
  END IF;

  UPDATE public.table_displays
  SET status = 'revoked',
      channel_secret = gen_random_uuid()
  WHERE id = p_display_id
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

GRANT EXECUTE ON FUNCTION public.revoke_table_display(uuid) TO authenticated;

-- ============================================================
-- 6. REALTIME (idempotente)
-- ============================================================
ALTER TABLE public.scene_walls REPLICA IDENTITY FULL;
ALTER TABLE public.scene_walls_player REPLICA IDENTITY FULL;
ALTER TABLE public.scene_fog_explored REPLICA IDENTITY FULL;
ALTER TABLE public.table_displays REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'scene_walls') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.scene_walls;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'scene_walls_player') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.scene_walls_player;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'scene_fog_explored') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.scene_fog_explored;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'table_displays') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.table_displays;
  END IF;
END;
$$;

NOTIFY pgrst, 'reload schema';
