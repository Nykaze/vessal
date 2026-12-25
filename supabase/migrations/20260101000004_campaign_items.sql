-- Vessal — Migration Bloco 2: Aba de Itens genérica + RLS + transferência auditada
-- Compatível com qualquer sistema de RPG (campos extras em extra_json).

-- 1. Permite kind = 'item' na tabela assets
ALTER TABLE public.assets
  DROP CONSTRAINT IF EXISTS assets_kind_check;

ALTER TABLE public.assets
  ADD CONSTRAINT assets_kind_check
    CHECK (kind IN ('avatar', 'character', 'map', 'token', 'item'));

-- 2. Helper SECURITY DEFINER: verifica se o usuário autenticado é dono da ficha
CREATE OR REPLACE FUNCTION public.owns_character(p_character_id uuid)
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
      AND c.owner_id = auth.uid()
  );
$$;

-- 3. Tabela genérica de itens da campanha
CREATE TABLE IF NOT EXISTS public.campaign_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  owner_character_id uuid REFERENCES public.characters(id) ON DELETE SET NULL,
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 120),
  category text NOT NULL DEFAULT '' CHECK (char_length(category) <= 60),
  quantity numeric(10,2) NOT NULL DEFAULT 1 CHECK (quantity >= 0),
  weight numeric(10,2) NOT NULL DEFAULT 0 CHECK (weight >= 0),
  description text NOT NULL DEFAULT '',
  image_asset_id uuid REFERENCES public.assets(id) ON DELETE SET NULL,
  visibility text NOT NULL DEFAULT 'campaign'
    CHECK (visibility IN ('campaign', 'owner', 'gm_only')),
  extra_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  last_transferred_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  last_transferred_by_name text,
  last_transferred_at timestamptz,
  transfer_log_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  version int NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS campaign_items_campaign_idx
  ON public.campaign_items (campaign_id);
CREATE INDEX IF NOT EXISTS campaign_items_owner_char_idx
  ON public.campaign_items (owner_character_id);

DROP TRIGGER IF EXISTS campaign_items_updated_at ON public.campaign_items;
CREATE TRIGGER campaign_items_updated_at
  BEFORE UPDATE ON public.campaign_items
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.campaign_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "items_select_allowed" ON public.campaign_items;
CREATE POLICY "items_select_allowed" ON public.campaign_items
  FOR SELECT TO authenticated
  USING (
    public.is_campaign_member(campaign_id)
    AND (
      public.is_campaign_gm(campaign_id)
      OR visibility = 'campaign'
      OR (
        visibility = 'owner'
        AND (
          created_by = auth.uid()
          OR (owner_character_id IS NOT NULL AND public.owns_character(owner_character_id))
        )
      )
    )
  );

DROP POLICY IF EXISTS "items_insert_allowed" ON public.campaign_items;
CREATE POLICY "items_insert_allowed" ON public.campaign_items
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_campaign_member(campaign_id)
    AND (
      public.is_campaign_gm(campaign_id)
      OR (
        created_by = auth.uid()
        AND visibility IN ('campaign', 'owner')
        AND (owner_character_id IS NULL OR public.owns_character(owner_character_id))
      )
    )
  );

DROP POLICY IF EXISTS "items_update_allowed" ON public.campaign_items;
CREATE POLICY "items_update_allowed" ON public.campaign_items
  FOR UPDATE TO authenticated
  USING (
    public.is_campaign_member(campaign_id)
    AND (
      public.is_campaign_gm(campaign_id)
      OR (
        visibility <> 'gm_only'
        AND (
          created_by = auth.uid()
          OR (owner_character_id IS NOT NULL AND public.owns_character(owner_character_id))
        )
      )
    )
  )
  WITH CHECK (
    public.is_campaign_member(campaign_id)
    AND (
      public.is_campaign_gm(campaign_id)
      OR (
        visibility IN ('campaign', 'owner')
        AND (owner_character_id IS NULL OR public.owns_character(owner_character_id))
      )
    )
  );

DROP POLICY IF EXISTS "items_delete_allowed" ON public.campaign_items;
CREATE POLICY "items_delete_allowed" ON public.campaign_items
  FOR DELETE TO authenticated
  USING (
    public.is_campaign_member(campaign_id)
    AND (
      public.is_campaign_gm(campaign_id)
      OR (visibility <> 'gm_only' AND created_by = auth.uid())
    )
  );

-- 4. RPC segura de transferência de item com trilha de auditoria
CREATE OR REPLACE FUNCTION public.transfer_campaign_item(
  p_item_id uuid,
  p_to_character_id uuid DEFAULT NULL
)
RETURNS public.campaign_items
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_item public.campaign_items;
  v_is_gm boolean;
  v_actor_name text;
  v_target_char public.characters;
  v_entry jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória';
  END IF;

  SELECT * INTO v_item FROM public.campaign_items WHERE id = p_item_id;
  IF v_item.id IS NULL THEN
    RAISE EXCEPTION 'Item não encontrado';
  END IF;

  IF NOT public.is_campaign_member(v_item.campaign_id) THEN
    RAISE EXCEPTION 'Sem permissão nesta campanha';
  END IF;

  v_is_gm := public.is_campaign_gm(v_item.campaign_id);

  IF NOT v_is_gm THEN
    IF v_item.visibility = 'gm_only' THEN
      RAISE EXCEPTION 'Item exclusivo do mestre';
    END IF;
    IF v_item.created_by <> v_uid AND (v_item.owner_character_id IS NULL OR NOT public.owns_character(v_item.owner_character_id)) THEN
      RAISE EXCEPTION 'Apenas o dono ou o mestre pode transferir este item';
    END IF;
  END IF;

  IF p_to_character_id IS NOT NULL THEN
    SELECT * INTO v_target_char
    FROM public.characters
    WHERE id = p_to_character_id
      AND campaign_id = v_item.campaign_id;
    IF v_target_char.id IS NULL THEN
      RAISE EXCEPTION 'Personagem de destino inválido nesta campanha';
    END IF;
    IF NOT v_is_gm AND v_target_char.visibility = 'gm_only' THEN
      RAISE EXCEPTION 'Sem permissão para transferir para esta ficha';
    END IF;
  END IF;

  SELECT COALESCE(NULLIF(trim(display_name), ''), 'Membro') INTO v_actor_name
  FROM public.profiles
  WHERE id = v_uid;

  v_entry := jsonb_build_object(
    'from_character_id', v_item.owner_character_id,
    'to_character_id', p_to_character_id,
    'transferred_by', v_uid,
    'transferred_by_name', COALESCE(v_actor_name, 'Membro'),
    'at', now()
  );

  UPDATE public.campaign_items
  SET
    owner_character_id = p_to_character_id,
    last_transferred_by = v_uid,
    last_transferred_by_name = COALESCE(v_actor_name, 'Membro'),
    last_transferred_at = now(),
    transfer_log_json = COALESCE(transfer_log_json, '[]'::jsonb) || jsonb_build_array(v_entry),
    version = version + 1
  WHERE id = p_item_id
  RETURNING * INTO v_item;

  RETURN v_item;
END;
$$;

GRANT EXECUTE ON FUNCTION public.transfer_campaign_item(uuid, uuid) TO authenticated;

-- 5. Realtime
ALTER TABLE public.campaign_items REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'campaign_items'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.campaign_items;
  END IF;
END;
$$;

NOTIFY pgrst, 'reload schema';
