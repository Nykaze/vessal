-- Vessal — Migration inicial completa
-- Todas as tabelas nascem com RLS habilitado desde o primeiro dia.
-- Backend 100% Supabase: Postgres + Auth social + Realtime + Storage.

-- ============================================================
-- 1. EXTENSÕES E UTILITÁRIOS
-- ============================================================
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.generate_invite_code()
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
  FOR i IN 1..8 LOOP
    idx := 1 + (get_byte(extensions.gen_random_bytes(1), 0) % length(alphabet));
    code := code || substr(alphabet, idx, 1);
  END LOOP;
  RETURN code;
END;
$$;

-- ============================================================
-- 2. TABELAS PRINCIPAIS
-- ============================================================

-- Perfis de usuário (nascem do provedor OAuth, editáveis depois)
CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text,
  display_name text NOT NULL DEFAULT 'Aventureiro',
  avatar_url text,
  avatar_asset_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Impede dois perfis separados com o mesmo e-mail (defesa adicional ao vínculo do Auth)
CREATE UNIQUE INDEX profiles_email_unique_idx
  ON public.profiles (lower(email))
  WHERE email IS NOT NULL AND email <> '';

CREATE TRIGGER profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Sistemas de RPG modulares (moldes definidos 100% por dados)
CREATE TABLE public.systems (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 80),
  description text NOT NULL DEFAULT '',
  visibility text NOT NULL DEFAULT 'private' CHECK (visibility IN ('private', 'campaign', 'public')),
  schema_json jsonb NOT NULL DEFAULT '{"sections":[],"rollPresets":[]}'::jsonb,
  version int NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER systems_updated_at
  BEFORE UPDATE ON public.systems
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Campanhas (centro do app)
CREATE TABLE public.campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  system_id uuid REFERENCES public.systems(id) ON DELETE SET NULL,
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 80),
  description text NOT NULL DEFAULT '',
  invite_code text NOT NULL UNIQUE DEFAULT public.generate_invite_code(),
  modules jsonb NOT NULL DEFAULT '{"dice_roller":true,"initiative":true}'::jsonb,
  active_scene_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER campaigns_updated_at
  BEFORE UPDATE ON public.campaigns
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Membros e papéis por campanha
CREATE TABLE public.campaign_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'player' CHECK (role IN ('gm', 'player')),
  joined_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (campaign_id, user_id)
);

CREATE INDEX campaign_members_user_idx ON public.campaign_members (user_id);
CREATE INDEX campaign_members_campaign_idx ON public.campaign_members (campaign_id);

-- Metadados de imagens armazenadas no bucket privado (vessal-media)
CREATE TABLE public.assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid REFERENCES public.campaigns(id) ON DELETE CASCADE,
  owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('avatar', 'character', 'map', 'token')),
  visibility text NOT NULL DEFAULT 'campaign' CHECK (visibility IN ('gm_only', 'owner', 'campaign')),
  storage_bucket text NOT NULL DEFAULT 'vessal-media',
  storage_path text NOT NULL UNIQUE,
  thumb_path text,
  mime_type text NOT NULL CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/webp')),
  size_bytes int NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 5242880),
  width int,
  height int,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX assets_campaign_idx ON public.assets (campaign_id);
CREATE INDEX assets_owner_idx ON public.assets (owner_id);

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_avatar_asset_fk
  FOREIGN KEY (avatar_asset_id) REFERENCES public.assets(id) ON DELETE SET NULL;

-- Fichas (PC, NPC e Monstro usam o mesmo molde de sistema)
CREATE TABLE public.characters (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 80),
  type text NOT NULL DEFAULT 'pc' CHECK (type IN ('pc', 'npc', 'monster')),
  visibility text NOT NULL DEFAULT 'owner' CHECK (visibility IN ('gm_only', 'owner', 'campaign')),
  avatar_asset_id uuid REFERENCES public.assets(id) ON DELETE SET NULL,
  values_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  version int NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX characters_campaign_idx ON public.characters (campaign_id);
CREATE INDEX characters_owner_idx ON public.characters (owner_id);

CREATE TRIGGER characters_updated_at
  BEFORE UPDATE ON public.characters
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Anotações (campanha / privada do GM / pessoal do usuário)
CREATE TABLE public.notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  scope text NOT NULL CHECK (scope IN ('campaign', 'gm', 'personal')),
  title text NOT NULL DEFAULT 'Sem título' CHECK (char_length(title) <= 120),
  content text NOT NULL DEFAULT '',
  version int NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX notes_campaign_scope_idx ON public.notes (campaign_id, scope);
CREATE INDEX notes_author_idx ON public.notes (author_id);

CREATE TRIGGER notes_updated_at
  BEFORE UPDATE ON public.notes
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Cenas do quadro visual
CREATE TABLE public.scenes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 80),
  map_asset_id uuid REFERENCES public.assets(id) ON DELETE SET NULL,
  width int NOT NULL DEFAULT 1600 CHECK (width BETWEEN 200 AND 8000),
  height int NOT NULL DEFAULT 1200 CHECK (height BETWEEN 200 AND 8000),
  grid_enabled boolean NOT NULL DEFAULT true,
  grid_snap boolean NOT NULL DEFAULT true,
  grid_size int NOT NULL DEFAULT 64 CHECK (grid_size BETWEEN 16 AND 256),
  grid_unit_label text NOT NULL DEFAULT 'm',
  grid_unit_value numeric(6,2) NOT NULL DEFAULT 1.5 CHECK (grid_unit_value > 0),
  gm_only boolean NOT NULL DEFAULT false,
  version int NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX scenes_campaign_idx ON public.scenes (campaign_id);

CREATE TRIGGER scenes_updated_at
  BEFORE UPDATE ON public.scenes
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.campaigns
  ADD CONSTRAINT campaigns_active_scene_fk
  FOREIGN KEY (active_scene_id) REFERENCES public.scenes(id) ON DELETE SET NULL;

-- Elementos do quadro visual (tokens, névoa, desenhos, textos)
CREATE TABLE public.scene_elements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scene_id uuid NOT NULL REFERENCES public.scenes(id) ON DELETE CASCADE,
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('token', 'fog_add', 'fog_cut', 'stroke', 'text')),
  layer text NOT NULL DEFAULT 'shared' CHECK (layer IN ('shared', 'gm')),
  owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  character_id uuid REFERENCES public.characters(id) ON DELETE SET NULL,
  x numeric(10,2) NOT NULL DEFAULT 0,
  y numeric(10,2) NOT NULL DEFAULT 0,
  width numeric(10,2) NOT NULL DEFAULT 64,
  height numeric(10,2) NOT NULL DEFAULT 64,
  rotation numeric(7,2) NOT NULL DEFAULT 0,
  z_index int NOT NULL DEFAULT 0,
  data_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  version int NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX scene_elements_scene_idx ON public.scene_elements (scene_id, layer, z_index);
CREATE INDEX scene_elements_campaign_idx ON public.scene_elements (campaign_id);

CREATE TRIGGER scene_elements_updated_at
  BEFORE UPDATE ON public.scene_elements
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Módulo: Rolagens de dados compartilhadas (histórico curto)
CREATE TABLE public.dice_rolls (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  character_id uuid REFERENCES public.characters(id) ON DELETE SET NULL,
  character_name text,
  expression text NOT NULL CHECK (char_length(expression) <= 120),
  resolved_expression text NOT NULL,
  rolls_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  total numeric(12,2) NOT NULL,
  gm_only boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX dice_rolls_campaign_idx ON public.dice_rolls (campaign_id, created_at DESC);

-- Módulo: Iniciativa ligada aos personagens
CREATE TABLE public.initiative_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  character_id uuid REFERENCES public.characters(id) ON DELETE SET NULL,
  label text NOT NULL CHECK (char_length(trim(label)) BETWEEN 1 AND 80),
  initiative_value numeric(8,2) NOT NULL DEFAULT 0,
  sort_order int NOT NULL DEFAULT 0,
  is_active_turn boolean NOT NULL DEFAULT false,
  gm_only boolean NOT NULL DEFAULT false,
  round_number int NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX initiative_campaign_idx ON public.initiative_entries (campaign_id, initiative_value DESC);

CREATE TRIGGER initiative_entries_updated_at
  BEFORE UPDATE ON public.initiative_entries
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================
-- 3. FUNÇÕES AUXILIARES SECURITY DEFINER (evitam recursão de RLS)
-- ============================================================

CREATE OR REPLACE FUNCTION public.is_campaign_member(p_campaign_id uuid)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.campaign_members
    WHERE campaign_id = p_campaign_id
      AND user_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.is_campaign_gm(p_campaign_id uuid)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.campaign_members
    WHERE campaign_id = p_campaign_id
      AND user_id = auth.uid()
      AND role = 'gm'
  );
$$;

CREATE OR REPLACE FUNCTION public.can_read_character(p_character_id uuid)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.characters c
    WHERE c.id = p_character_id
      AND public.is_campaign_member(c.campaign_id)
      AND (
        public.is_campaign_gm(c.campaign_id)
        OR c.visibility = 'campaign'
        OR (c.visibility = 'owner' AND c.owner_id = auth.uid())
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.can_read_asset(p_storage_path text)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.assets a
    WHERE (a.storage_path = p_storage_path OR a.thumb_path = p_storage_path)
      AND (
        a.owner_id = auth.uid()
        OR (
          a.campaign_id IS NOT NULL
          AND public.is_campaign_member(a.campaign_id)
          AND (
            public.is_campaign_gm(a.campaign_id)
            OR a.visibility = 'campaign'
            OR (a.visibility = 'owner' AND a.owner_id = auth.uid())
          )
        )
      )
  );
$$;

-- Trigger: cria perfil automaticamente ao autenticar via provedor social
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_name text;
  v_avatar text;
BEGIN
  v_name := COALESCE(
    NULLIF(trim(NEW.raw_user_meta_data->>'full_name'), ''),
    NULLIF(trim(NEW.raw_user_meta_data->>'name'), ''),
    NULLIF(trim(NEW.raw_user_meta_data->>'preferred_username'), ''),
    split_part(COALESCE(NEW.email, ''), '@', 1),
    'Aventureiro'
  );
  v_avatar := COALESCE(
    NULLIF(trim(NEW.raw_user_meta_data->>'avatar_url'), ''),
    NULLIF(trim(NEW.raw_user_meta_data->>'picture'), '')
  );

  INSERT INTO public.profiles (id, email, display_name, avatar_url)
  VALUES (NEW.id, lower(NEW.email), left(v_name, 80), v_avatar)
  ON CONFLICT (id) DO UPDATE SET
    email = COALESCE(public.profiles.email, EXCLUDED.email),
    avatar_url = COALESCE(public.profiles.avatar_url, EXCLUDED.avatar_url);

  RETURN NEW;
END;
$$;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Trigger: ao vincular nova identidade social, preenche foto/e-mail apenas se estiverem vazios
CREATE OR REPLACE FUNCTION public.handle_user_identity_sync()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_avatar text;
  v_name text;
  v_email text;
BEGIN
  v_avatar := COALESCE(
    NULLIF(trim(NEW.identity_data->>'avatar_url'), ''),
    NULLIF(trim(NEW.identity_data->>'picture'), '')
  );
  v_name := COALESCE(
    NULLIF(trim(NEW.identity_data->>'full_name'), ''),
    NULLIF(trim(NEW.identity_data->>'name'), '')
  );
  v_email := lower(NULLIF(trim(NEW.identity_data->>'email'), ''));

  UPDATE public.profiles
  SET
    email = COALESCE(email, v_email),
    avatar_url = COALESCE(avatar_url, v_avatar),
    display_name = CASE
      WHEN display_name IS NULL OR display_name = '' OR display_name = 'Aventureiro'
        THEN COALESCE(left(v_name, 80), display_name)
      ELSE display_name
    END
  WHERE id = NEW.user_id;

  RETURN NEW;
END;
$$;

CREATE TRIGGER on_auth_identity_created
  AFTER INSERT ON auth.identities
  FOR EACH ROW EXECUTE FUNCTION public.handle_user_identity_sync();

-- RPC: criar campanha já adicionando criador como GM
CREATE OR REPLACE FUNCTION public.create_campaign(
  p_name text,
  p_description text DEFAULT '',
  p_system_id uuid DEFAULT NULL
)
RETURNS public.campaigns
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_campaign public.campaigns;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória';
  END IF;

  IF p_system_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.systems s
      WHERE s.id = p_system_id
        AND (s.owner_id = v_uid OR s.visibility IN ('public', 'campaign'))
    ) THEN
      RAISE EXCEPTION 'Sistema inválido ou sem permissão';
    END IF;
  END IF;

  INSERT INTO public.campaigns (owner_id, system_id, name, description)
  VALUES (v_uid, p_system_id, trim(p_name), COALESCE(p_description, ''))
  RETURNING * INTO v_campaign;

  INSERT INTO public.campaign_members (campaign_id, user_id, role)
  VALUES (v_campaign.id, v_uid, 'gm');

  RETURN v_campaign;
END;
$$;

-- RPC: entrar na campanha por código de convite (sempre entra como player)
CREATE OR REPLACE FUNCTION public.join_campaign_by_code(p_code text)
RETURNS public.campaigns
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_campaign public.campaigns;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória';
  END IF;

  SELECT * INTO v_campaign
  FROM public.campaigns
  WHERE upper(invite_code) = upper(trim(p_code));

  IF v_campaign.id IS NULL THEN
    RAISE EXCEPTION 'Código de convite inválido';
  END IF;

  INSERT INTO public.campaign_members (campaign_id, user_id, role)
  VALUES (v_campaign.id, v_uid, 'player')
  ON CONFLICT (campaign_id, user_id) DO NOTHING;

  RETURN v_campaign;
END;
$$;

-- RPC: regenerar código de convite (apenas GM)
CREATE OR REPLACE FUNCTION public.regenerate_invite_code(p_campaign_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_new_code text;
BEGIN
  IF NOT public.is_campaign_gm(p_campaign_id) THEN
    RAISE EXCEPTION 'Apenas o mestre pode gerar novo código';
  END IF;

  v_new_code := public.generate_invite_code();

  UPDATE public.campaigns
  SET invite_code = v_new_code
  WHERE id = p_campaign_id;

  RETURN v_new_code;
END;
$$;

-- ============================================================
-- 4. ROW LEVEL SECURITY (RLS) EM TODAS AS TABELAS
-- ============================================================

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.systems ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campaign_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.characters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scenes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scene_elements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dice_rolls ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.initiative_entries ENABLE ROW LEVEL SECURITY;

-- PROFILES
CREATE POLICY "profiles_select_self_or_shared_campaign" ON public.profiles
  FOR SELECT TO authenticated
  USING (
    id = auth.uid()
    OR EXISTS (
      SELECT 1
      FROM public.campaign_members m1
      JOIN public.campaign_members m2 ON m1.campaign_id = m2.campaign_id
      WHERE m1.user_id = auth.uid() AND m2.user_id = profiles.id
    )
  );

CREATE POLICY "profiles_update_self" ON public.profiles
  FOR UPDATE TO authenticated
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid());

-- SYSTEMS
CREATE POLICY "systems_select_allowed" ON public.systems
  FOR SELECT TO authenticated
  USING (
    owner_id = auth.uid()
    OR visibility = 'public'
    OR (
      visibility = 'campaign'
      AND EXISTS (
        SELECT 1
        FROM public.campaigns c
        WHERE c.system_id = systems.id
          AND public.is_campaign_member(c.id)
      )
    )
    OR EXISTS (
      SELECT 1
      FROM public.campaigns c
      WHERE c.system_id = systems.id
        AND public.is_campaign_member(c.id)
    )
  );

CREATE POLICY "systems_insert_owner" ON public.systems
  FOR INSERT TO authenticated
  WITH CHECK (owner_id = auth.uid());

CREATE POLICY "systems_update_owner" ON public.systems
  FOR UPDATE TO authenticated
  USING (owner_id = auth.uid())
  WITH CHECK (owner_id = auth.uid());

CREATE POLICY "systems_delete_owner" ON public.systems
  FOR DELETE TO authenticated
  USING (owner_id = auth.uid());

-- CAMPAIGNS
CREATE POLICY "campaigns_select_member" ON public.campaigns
  FOR SELECT TO authenticated
  USING (public.is_campaign_member(id));

CREATE POLICY "campaigns_insert_owner" ON public.campaigns
  FOR INSERT TO authenticated
  WITH CHECK (owner_id = auth.uid());

CREATE POLICY "campaigns_update_gm" ON public.campaigns
  FOR UPDATE TO authenticated
  USING (public.is_campaign_gm(id))
  WITH CHECK (public.is_campaign_gm(id));

CREATE POLICY "campaigns_delete_gm" ON public.campaigns
  FOR DELETE TO authenticated
  USING (public.is_campaign_gm(id));

-- CAMPAIGN_MEMBERS
CREATE POLICY "members_select_same_campaign" ON public.campaign_members
  FOR SELECT TO authenticated
  USING (public.is_campaign_member(campaign_id));

CREATE POLICY "members_insert_gm" ON public.campaign_members
  FOR INSERT TO authenticated
  WITH CHECK (public.is_campaign_gm(campaign_id));

CREATE POLICY "members_update_gm" ON public.campaign_members
  FOR UPDATE TO authenticated
  USING (public.is_campaign_gm(campaign_id))
  WITH CHECK (public.is_campaign_gm(campaign_id));

CREATE POLICY "members_delete_gm_or_self" ON public.campaign_members
  FOR DELETE TO authenticated
  USING (public.is_campaign_gm(campaign_id) OR user_id = auth.uid());

-- ASSETS (metadados privados/campanha)
CREATE POLICY "assets_select_allowed" ON public.assets
  FOR SELECT TO authenticated
  USING (
    owner_id = auth.uid()
    OR (
      campaign_id IS NOT NULL
      AND public.is_campaign_member(campaign_id)
      AND (
        public.is_campaign_gm(campaign_id)
        OR visibility = 'campaign'
        OR (visibility = 'owner' AND owner_id = auth.uid())
      )
    )
  );

CREATE POLICY "assets_insert_allowed" ON public.assets
  FOR INSERT TO authenticated
  WITH CHECK (
    owner_id = auth.uid()
    AND (
      campaign_id IS NULL
      OR (
        public.is_campaign_member(campaign_id)
        AND (visibility <> 'gm_only' OR public.is_campaign_gm(campaign_id))
      )
    )
  );

CREATE POLICY "assets_update_owner_or_gm" ON public.assets
  FOR UPDATE TO authenticated
  USING (
    owner_id = auth.uid()
    OR (campaign_id IS NOT NULL AND public.is_campaign_gm(campaign_id))
  )
  WITH CHECK (
    owner_id = auth.uid()
    OR (campaign_id IS NOT NULL AND public.is_campaign_gm(campaign_id))
  );

CREATE POLICY "assets_delete_owner_or_gm" ON public.assets
  FOR DELETE TO authenticated
  USING (
    owner_id = auth.uid()
    OR (campaign_id IS NOT NULL AND public.is_campaign_gm(campaign_id))
  );

-- CHARACTERS (jogador NUNCA lê monster/npc gm_only nem ficha privada de outro jogador)
CREATE POLICY "characters_select_allowed" ON public.characters
  FOR SELECT TO authenticated
  USING (
    public.is_campaign_member(campaign_id)
    AND (
      public.is_campaign_gm(campaign_id)
      OR visibility = 'campaign'
      OR (visibility = 'owner' AND owner_id = auth.uid())
    )
  );

CREATE POLICY "characters_insert_allowed" ON public.characters
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_campaign_member(campaign_id)
    AND (
      public.is_campaign_gm(campaign_id)
      OR (
        owner_id = auth.uid()
        AND type = 'pc'
        AND visibility IN ('owner', 'campaign')
      )
    )
  );

CREATE POLICY "characters_update_allowed" ON public.characters
  FOR UPDATE TO authenticated
  USING (
    public.is_campaign_member(campaign_id)
    AND (
      public.is_campaign_gm(campaign_id)
      OR (owner_id = auth.uid() AND type = 'pc')
    )
  )
  WITH CHECK (
    public.is_campaign_member(campaign_id)
    AND (
      public.is_campaign_gm(campaign_id)
      OR (owner_id = auth.uid() AND type = 'pc' AND visibility IN ('owner', 'campaign'))
    )
  );

CREATE POLICY "characters_delete_gm_or_owner" ON public.characters
  FOR DELETE TO authenticated
  USING (
    public.is_campaign_gm(campaign_id)
    OR (owner_id = auth.uid() AND type = 'pc')
  );

-- NOTES (campaign: todos leem, só GM edita; gm: só GM lê/edita; personal: só autor lê/edita)
CREATE POLICY "notes_select_allowed" ON public.notes
  FOR SELECT TO authenticated
  USING (
    public.is_campaign_member(campaign_id)
    AND (
      (scope = 'campaign')
      OR (scope = 'gm' AND public.is_campaign_gm(campaign_id))
      OR (scope = 'personal' AND author_id = auth.uid())
    )
  );

CREATE POLICY "notes_insert_allowed" ON public.notes
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_campaign_member(campaign_id)
    AND author_id = auth.uid()
    AND (
      (scope = 'personal')
      OR (scope IN ('campaign', 'gm') AND public.is_campaign_gm(campaign_id))
    )
  );

CREATE POLICY "notes_update_allowed" ON public.notes
  FOR UPDATE TO authenticated
  USING (
    public.is_campaign_member(campaign_id)
    AND (
      (scope = 'personal' AND author_id = auth.uid())
      OR (scope IN ('campaign', 'gm') AND public.is_campaign_gm(campaign_id))
    )
  )
  WITH CHECK (
    public.is_campaign_member(campaign_id)
    AND (
      (scope = 'personal' AND author_id = auth.uid())
      OR (scope IN ('campaign', 'gm') AND public.is_campaign_gm(campaign_id))
    )
  );

CREATE POLICY "notes_delete_allowed" ON public.notes
  FOR DELETE TO authenticated
  USING (
    public.is_campaign_member(campaign_id)
    AND (
      (scope = 'personal' AND author_id = auth.uid())
      OR (scope IN ('campaign', 'gm') AND public.is_campaign_gm(campaign_id))
    )
  );

-- SCENES
CREATE POLICY "scenes_select_allowed" ON public.scenes
  FOR SELECT TO authenticated
  USING (
    public.is_campaign_member(campaign_id)
    AND (NOT gm_only OR public.is_campaign_gm(campaign_id))
  );

CREATE POLICY "scenes_insert_gm" ON public.scenes
  FOR INSERT TO authenticated
  WITH CHECK (public.is_campaign_gm(campaign_id));

CREATE POLICY "scenes_update_gm" ON public.scenes
  FOR UPDATE TO authenticated
  USING (public.is_campaign_gm(campaign_id))
  WITH CHECK (public.is_campaign_gm(campaign_id));

CREATE POLICY "scenes_delete_gm" ON public.scenes
  FOR DELETE TO authenticated
  USING (public.is_campaign_gm(campaign_id));

-- SCENE_ELEMENTS (camada gm NUNCA é retornada para jogador)
CREATE POLICY "elements_select_allowed" ON public.scene_elements
  FOR SELECT TO authenticated
  USING (
    public.is_campaign_member(campaign_id)
    AND (layer = 'shared' OR public.is_campaign_gm(campaign_id))
  );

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
      )
    )
  );

CREATE POLICY "elements_update_allowed" ON public.scene_elements
  FOR UPDATE TO authenticated
  USING (
    public.is_campaign_member(campaign_id)
    AND (
      public.is_campaign_gm(campaign_id)
      OR (
        layer = 'shared'
        AND (
          owner_id = auth.uid()
          OR (
            character_id IS NOT NULL
            AND EXISTS (
              SELECT 1 FROM public.characters c
              WHERE c.id = scene_elements.character_id
                AND c.owner_id = auth.uid()
            )
          )
        )
      )
    )
  )
  WITH CHECK (
    public.is_campaign_member(campaign_id)
    AND (
      public.is_campaign_gm(campaign_id)
      OR layer = 'shared'
    )
  );

CREATE POLICY "elements_delete_allowed" ON public.scene_elements
  FOR DELETE TO authenticated
  USING (
    public.is_campaign_member(campaign_id)
    AND (
      public.is_campaign_gm(campaign_id)
      OR (layer = 'shared' AND owner_id = auth.uid())
    )
  );

-- DICE_ROLLS
CREATE POLICY "dice_rolls_select_allowed" ON public.dice_rolls
  FOR SELECT TO authenticated
  USING (
    public.is_campaign_member(campaign_id)
    AND (NOT gm_only OR public.is_campaign_gm(campaign_id) OR user_id = auth.uid())
  );

CREATE POLICY "dice_rolls_insert_member" ON public.dice_rolls
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_campaign_member(campaign_id)
    AND user_id = auth.uid()
    AND (NOT gm_only OR public.is_campaign_gm(campaign_id))
  );

CREATE POLICY "dice_rolls_delete_gm_or_owner" ON public.dice_rolls
  FOR DELETE TO authenticated
  USING (public.is_campaign_gm(campaign_id) OR user_id = auth.uid());

-- INITIATIVE_ENTRIES
CREATE POLICY "initiative_select_allowed" ON public.initiative_entries
  FOR SELECT TO authenticated
  USING (
    public.is_campaign_member(campaign_id)
    AND (NOT gm_only OR public.is_campaign_gm(campaign_id))
  );

CREATE POLICY "initiative_insert_gm" ON public.initiative_entries
  FOR INSERT TO authenticated
  WITH CHECK (public.is_campaign_gm(campaign_id));

CREATE POLICY "initiative_update_gm" ON public.initiative_entries
  FOR UPDATE TO authenticated
  USING (public.is_campaign_gm(campaign_id))
  WITH CHECK (public.is_campaign_gm(campaign_id));

CREATE POLICY "initiative_delete_gm" ON public.initiative_entries
  FOR DELETE TO authenticated
  USING (public.is_campaign_gm(campaign_id));

-- ============================================================
-- 5. STORAGE BUCKET PRIVADO + POLÍTICAS
-- ============================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'vessal-media',
  'vessal-media',
  false,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = 5242880,
  allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp'];

CREATE POLICY "vessal_media_select_allowed" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'vessal-media'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.can_read_asset(name)
    )
  );

CREATE POLICY "vessal_media_insert_authenticated" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'vessal-media'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR (
        (storage.foldername(name))[1] = 'campaigns'
        AND EXISTS (
          SELECT 1
          FROM public.campaigns c
          WHERE c.id::text = (storage.foldername(name))[2]
            AND public.is_campaign_member(c.id)
        )
      )
    )
  );

CREATE POLICY "vessal_media_delete_owner_or_gm" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'vessal-media'
    AND (
      owner = auth.uid()
      OR (
        (storage.foldername(name))[1] = 'campaigns'
        AND EXISTS (
          SELECT 1
          FROM public.campaigns c
          WHERE c.id::text = (storage.foldername(name))[2]
            AND public.is_campaign_gm(c.id)
        )
      )
    )
  );

-- ============================================================
-- 6. REALTIME (PUBLICAÇÃO + REPLICA IDENTITY)
-- ============================================================

ALTER TABLE public.campaign_members REPLICA IDENTITY FULL;
ALTER TABLE public.characters REPLICA IDENTITY FULL;
ALTER TABLE public.notes REPLICA IDENTITY FULL;
ALTER TABLE public.scenes REPLICA IDENTITY FULL;
ALTER TABLE public.scene_elements REPLICA IDENTITY FULL;
ALTER TABLE public.dice_rolls REPLICA IDENTITY FULL;
ALTER TABLE public.initiative_entries REPLICA IDENTITY FULL;

ALTER PUBLICATION supabase_realtime ADD TABLE
  public.campaign_members,
  public.characters,
  public.notes,
  public.scenes,
  public.scene_elements,
  public.dice_rolls,
  public.initiative_entries;
