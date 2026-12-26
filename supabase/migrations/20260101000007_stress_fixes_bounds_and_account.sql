-- Vessal — Migration 000007: limites numéricos no servidor, convites e gerenciamento de mesa/conta

-- 1. Normaliza nomes de perfil acima de 40 caracteres antes de aplicar CHECK
UPDATE public.profiles
SET display_name = left(trim(display_name), 40)
WHERE char_length(trim(display_name)) > 40;

UPDATE public.profiles
SET display_name = 'Aventureiro'
WHERE display_name IS NULL OR char_length(trim(display_name)) = 0;

ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_display_name_len;

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_display_name_len
  CHECK (char_length(trim(display_name)) BETWEEN 1 AND 40);

-- 2. Limites de itens (quantidade 0..9999, peso/espaços 0..1000)
UPDATE public.campaign_items
SET quantity = LEAST(9999, GREATEST(0, quantity)),
    weight = LEAST(1000, GREATEST(0, weight))
WHERE quantity < 0 OR quantity > 9999 OR weight < 0 OR weight > 1000;

ALTER TABLE public.campaign_items
  DROP CONSTRAINT IF EXISTS campaign_items_quantity_bounds;

ALTER TABLE public.campaign_items
  ADD CONSTRAINT campaign_items_quantity_bounds
  CHECK (quantity >= 0 AND quantity <= 9999);

ALTER TABLE public.campaign_items
  DROP CONSTRAINT IF EXISTS campaign_items_weight_bounds;

ALTER TABLE public.campaign_items
  ADD CONSTRAINT campaign_items_weight_bounds
  CHECK (weight >= 0 AND weight <= 1000);

-- 3. Limites de iniciativa (-50..200)
UPDATE public.initiative_entries
SET initiative_value = LEAST(200, GREATEST(-50, initiative_value))
WHERE initiative_value < -50 OR initiative_value > 200;

ALTER TABLE public.initiative_entries
  DROP CONSTRAINT IF EXISTS initiative_value_bounds;

ALTER TABLE public.initiative_entries
  ADD CONSTRAINT initiative_value_bounds
  CHECK (initiative_value >= -50 AND initiative_value <= 200);

-- 4. Validação no servidor de limites numéricos das fichas (characters.values_json)
CREATE OR REPLACE FUNCTION public.validate_character_numeric_bounds()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_schema jsonb;
  v_section jsonb;
  v_field jsonb;
  v_fid text;
  v_ftype text;
  v_flabel text;
  v_funit text;
  v_val jsonb;
  v_num numeric;
  v_cur numeric;
  v_max_val numeric;
  v_min numeric;
  v_max numeric;
  v_key text;
  v_entry jsonb;
BEGIN
  IF NEW.values_json IS NULL OR jsonb_typeof(NEW.values_json) <> 'object' THEN
    RETURN NEW;
  END IF;

  SELECT s.schema_json INTO v_schema
  FROM public.campaigns c
  JOIN public.systems s ON s.id = c.system_id
  WHERE c.id = NEW.campaign_id;

  IF v_schema IS NOT NULL AND jsonb_typeof(v_schema->'sections') = 'array' THEN
    FOR v_section IN SELECT value FROM jsonb_array_elements(v_schema->'sections')
    LOOP
      IF jsonb_typeof(v_section->'fields') <> 'array' THEN
        CONTINUE;
      END IF;
      FOR v_field IN SELECT value FROM jsonb_array_elements(v_section->'fields')
      LOOP
        v_fid := v_field->>'id';
        v_ftype := v_field->>'type';
        v_flabel := COALESCE(v_field->>'label', v_fid);
        v_funit := COALESCE(v_field->>'unit', '');

        IF v_fid IS NULL OR NOT (NEW.values_json ? v_fid) THEN
          CONTINUE;
        END IF;

        v_val := NEW.values_json->v_fid;

        IF v_ftype = 'number' AND jsonb_typeof(v_val) = 'number' THEN
          v_num := (v_val #>> '{}')::numeric;
          v_min := CASE
            WHEN v_field ? 'min' AND jsonb_typeof(v_field->'min') = 'number' THEN (v_field->>'min')::numeric
            WHEN v_funit = '%' THEN 0
            ELSE -9999
          END;
          v_max := CASE
            WHEN v_field ? 'max' AND jsonb_typeof(v_field->'max') = 'number' THEN (v_field->>'max')::numeric
            WHEN v_funit = '%' THEN 100
            ELSE 9999
          END;
          IF v_num < v_min OR v_num > v_max THEN
            RAISE EXCEPTION 'Valor fora do limite permitido para % (% a %)', v_flabel, v_min, v_max;
          END IF;
        ELSIF v_ftype = 'bar' AND jsonb_typeof(v_val) = 'object' THEN
          IF jsonb_typeof(v_val->'current') = 'number' THEN
            v_cur := (v_val->>'current')::numeric;
            IF v_cur < 0 OR v_cur > 9999 THEN
              RAISE EXCEPTION 'Valor atual fora do limite permitido para % (0 a 9999)', v_flabel;
            END IF;
          END IF;
          IF jsonb_typeof(v_val->'max') = 'number' THEN
            v_max_val := (v_val->>'max')::numeric;
            IF v_max_val < 0 OR v_max_val > 9999 THEN
              RAISE EXCEPTION 'Valor máximo fora do limite permitido para % (0 a 9999)', v_flabel;
            END IF;
          END IF;
        END IF;
      END LOOP;
    END LOOP;
  END IF;

  -- Fallback genérico para qualquer chave numérica ou barra solta em values_json
  FOR v_key, v_entry IN SELECT key, value FROM jsonb_each(NEW.values_json)
  LOOP
    IF jsonb_typeof(v_entry) = 'number' THEN
      v_num := (v_entry #>> '{}')::numeric;
      IF v_num < -99999 OR v_num > 99999 THEN
        RAISE EXCEPTION 'Valor fora do limite permitido para % (-99999 a 99999)', v_key;
      END IF;
    ELSIF jsonb_typeof(v_entry) = 'object' AND (v_entry ? 'current') AND (v_entry ? 'max') THEN
      IF jsonb_typeof(v_entry->'current') = 'number' THEN
        v_cur := (v_entry->>'current')::numeric;
        IF v_cur < 0 OR v_cur > 9999 THEN
          RAISE EXCEPTION 'Valor atual fora do limite permitido para % (0 a 9999)', v_key;
        END IF;
      END IF;
      IF jsonb_typeof(v_entry->'max') = 'number' THEN
        v_max_val := (v_entry->>'max')::numeric;
        IF v_max_val < 0 OR v_max_val > 9999 THEN
          RAISE EXCEPTION 'Valor máximo fora do limite permitido para % (0 a 9999)', v_key;
        END IF;
      END IF;
    END IF;
  END LOOP;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_validate_character_numeric_bounds ON public.characters;

CREATE TRIGGER trg_validate_character_numeric_bounds
  BEFORE INSERT OR UPDATE ON public.characters
  FOR EACH ROW EXECUTE FUNCTION public.validate_character_numeric_bounds();

-- 5. RPC join_campaign_by_code diferenciando formato inválido, inexistente e já membro
CREATE OR REPLACE FUNCTION public.join_campaign_by_code(p_code text)
RETURNS public.campaigns
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_clean text := upper(trim(COALESCE(p_code, '')));
  v_campaign public.campaigns;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória';
  END IF;

  IF v_clean !~ '^[A-Z0-9]{8}$' THEN
    RAISE EXCEPTION 'INVALID_FORMAT';
  END IF;

  SELECT * INTO v_campaign
  FROM public.campaigns
  WHERE upper(invite_code) = v_clean;

  IF v_campaign.id IS NULL THEN
    RAISE EXCEPTION 'INVALID_CODE';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.campaign_members
    WHERE campaign_id = v_campaign.id
      AND user_id = v_uid
  ) THEN
    RAISE EXCEPTION 'ALREADY_MEMBER';
  END IF;

  INSERT INTO public.campaign_members (campaign_id, user_id, role)
  VALUES (v_campaign.id, v_uid, 'player');

  RETURN v_campaign;
END;
$$;

-- 6. RPCs de gerenciamento da mesa (editar, sair, excluir)
CREATE OR REPLACE FUNCTION public.update_campaign_details(
  p_campaign_id uuid,
  p_name text,
  p_description text DEFAULT ''
)
RETURNS public.campaigns
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_name text := trim(COALESCE(p_name, ''));
  v_campaign public.campaigns;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória';
  END IF;

  IF NOT public.is_campaign_gm(p_campaign_id) THEN
    RAISE EXCEPTION 'Apenas o mestre pode editar esta mesa';
  END IF;

  IF char_length(v_name) < 1 OR char_length(v_name) > 80 THEN
    RAISE EXCEPTION 'O nome da mesa deve ter entre 1 e 80 caracteres';
  END IF;

  UPDATE public.campaigns
  SET name = v_name,
      description = COALESCE(trim(p_description), '')
  WHERE id = p_campaign_id
  RETURNING * INTO v_campaign;

  IF v_campaign.id IS NULL THEN
    RAISE EXCEPTION 'Mesa não encontrada';
  END IF;

  RETURN v_campaign;
END;
$$;

CREATE OR REPLACE FUNCTION public.leave_campaign(p_campaign_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_owner_id uuid;
  v_gm_count int;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória';
  END IF;

  SELECT owner_id INTO v_owner_id
  FROM public.campaigns
  WHERE id = p_campaign_id;

  IF v_owner_id IS NULL THEN
    RAISE EXCEPTION 'Mesa não encontrada';
  END IF;

  IF v_owner_id = v_uid THEN
    SELECT count(*) INTO v_gm_count
    FROM public.campaign_members
    WHERE campaign_id = p_campaign_id
      AND role = 'gm';
    IF v_gm_count <= 1 THEN
      RAISE EXCEPTION 'OWNER_MUST_DELETE_OR_PROMOTE';
    END IF;
  END IF;

  DELETE FROM public.campaign_members
  WHERE campaign_id = p_campaign_id
    AND user_id = v_uid;

  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.delete_campaign(p_campaign_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_owner_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória';
  END IF;

  SELECT owner_id INTO v_owner_id
  FROM public.campaigns
  WHERE id = p_campaign_id;

  IF v_owner_id IS NULL THEN
    RAISE EXCEPTION 'Mesa não encontrada';
  END IF;

  IF v_owner_id <> v_uid THEN
    RAISE EXCEPTION 'Apenas o dono pode excluir esta mesa';
  END IF;

  DELETE FROM public.campaigns
  WHERE id = p_campaign_id;

  RETURN true;
END;
$$;

-- 7. RPC para exclusão definitiva da própria conta (Google Play / App Store ready)
CREATE OR REPLACE FUNCTION public.delete_my_account()
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, storage
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória';
  END IF;

  DELETE FROM storage.objects
  WHERE owner = v_uid;

  DELETE FROM auth.users
  WHERE id = v_uid;

  RETURN true;
END;
$$;

GRANT EXECUTE ON FUNCTION public.update_campaign_details(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.leave_campaign(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_campaign(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_my_account() TO authenticated;
