-- Corrige delete_my_account: Supabase Storage bloqueia DELETE direto em storage.objects por trigger;
-- a limpeza dos arquivos deve ocorrer via Storage API no cliente antes de chamar a RPC.
CREATE OR REPLACE FUNCTION public.delete_my_account()
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória';
  END IF;

  DELETE FROM auth.users
  WHERE id = v_uid;

  RETURN true;
END;
$$;

GRANT EXECUTE ON FUNCTION public.delete_my_account() TO authenticated;
