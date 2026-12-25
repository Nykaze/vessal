-- Vessal — Migration Bloco 4 (Distribuição): Feedback dos testadores + lista de admins + Storage privado

-- 1. Lista fechada de administradores do painel (somente a conta do Gabriel)
CREATE TABLE IF NOT EXISTS public.app_admins (
  email text PRIMARY KEY CHECK (email = lower(trim(email))),
  label text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.app_admins ENABLE ROW LEVEL SECURITY;

-- Nenhum usuário lê ou modifica app_admins via API pública.
INSERT INTO public.app_admins (email, label)
VALUES
  ('faculgab58@gmail.com', 'Gabriel Fuzetti'),
  ('gfuzetti58@gmail.com', 'Gabriel Fuzetti')
ON CONFLICT (email) DO NOTHING;

-- 2. Função SECURITY DEFINER para verificar se o usuário logado está na lista de admins
CREATE OR REPLACE FUNCTION public.is_app_admin()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public, auth
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM auth.users u
    JOIN public.app_admins a ON lower(trim(u.email)) = a.email
    WHERE u.id = auth.uid()
      AND u.email IS NOT NULL
  );
$$;

REVOKE ALL ON FUNCTION public.is_app_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_app_admin() TO authenticated;

-- 3. Tabela de feedbacks dos testadores
CREATE TABLE IF NOT EXISTS public.app_feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  user_name text NOT NULL DEFAULT '',
  user_email text NOT NULL DEFAULT '',
  kind text NOT NULL CHECK (kind IN ('bug', 'suggestion', 'praise')),
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 2 AND 120),
  description text NOT NULL CHECK (char_length(trim(description)) BETWEEN 3 AND 4000),
  screenshot_path text,
  app_version text NOT NULL DEFAULT '',
  device_model text NOT NULL DEFAULT '',
  os_info text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'received'
    CHECK (status IN ('received', 'reviewing', 'resolved', 'declined')),
  admin_reply text,
  replied_at timestamptz,
  replied_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS app_feedback_user_idx
  ON public.app_feedback (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS app_feedback_status_idx
  ON public.app_feedback (status, created_at DESC);

DROP TRIGGER IF EXISTS app_feedback_updated_at ON public.app_feedback;
CREATE TRIGGER app_feedback_updated_at
  BEFORE UPDATE ON public.app_feedback
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.app_feedback ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "feedback_select_own_or_admin" ON public.app_feedback;
CREATE POLICY "feedback_select_own_or_admin" ON public.app_feedback
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_app_admin());

DROP POLICY IF EXISTS "feedback_insert_own" ON public.app_feedback;
CREATE POLICY "feedback_insert_own" ON public.app_feedback
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND status = 'received'
    AND admin_reply IS NULL
    AND replied_by IS NULL
  );

DROP POLICY IF EXISTS "feedback_update_admin_only" ON public.app_feedback;
CREATE POLICY "feedback_update_admin_only" ON public.app_feedback
  FOR UPDATE TO authenticated
  USING (public.is_app_admin())
  WITH CHECK (public.is_app_admin());

DROP POLICY IF EXISTS "feedback_delete_admin_only" ON public.app_feedback;
CREATE POLICY "feedback_delete_admin_only" ON public.app_feedback
  FOR DELETE TO authenticated
  USING (public.is_app_admin());

-- Realtime para a resposta do Gabriel aparecer ao vivo no app
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'app_feedback'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.app_feedback;
  END IF;
END $$;

-- 4. Bucket privado para capturas anexadas ao feedback
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'vessal-feedback',
  'vessal-feedback',
  false,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = 5242880,
  allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp'];

DROP POLICY IF EXISTS "vessal_feedback_insert_own" ON storage.objects;
CREATE POLICY "vessal_feedback_insert_own" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'vessal-feedback'
    AND (storage.foldername(storage.objects.name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "vessal_feedback_select_own_or_admin" ON storage.objects;
CREATE POLICY "vessal_feedback_select_own_or_admin" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'vessal-feedback'
    AND (
      (storage.foldername(storage.objects.name))[1] = auth.uid()::text
      OR public.is_app_admin()
    )
  );

DROP POLICY IF EXISTS "vessal_feedback_delete_own_or_admin" ON storage.objects;
CREATE POLICY "vessal_feedback_delete_own_or_admin" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'vessal-feedback'
    AND (
      (storage.foldername(storage.objects.name))[1] = auth.uid()::text
      OR public.is_app_admin()
    )
  );
