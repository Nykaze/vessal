-- Corrige referência ambígua de `name` (campaigns.name vs storage.objects.name) nas políticas do bucket vessal-media.

DROP POLICY IF EXISTS "vessal_media_select_allowed" ON storage.objects;
DROP POLICY IF EXISTS "vessal_media_insert_authenticated" ON storage.objects;
DROP POLICY IF EXISTS "vessal_media_delete_owner_or_gm" ON storage.objects;

CREATE POLICY "vessal_media_select_allowed" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'vessal-media'
    AND (
      (storage.foldername(storage.objects.name))[1] = auth.uid()::text
      OR public.can_read_asset(storage.objects.name)
    )
  );

CREATE POLICY "vessal_media_insert_authenticated" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'vessal-media'
    AND (
      (storage.foldername(storage.objects.name))[1] = auth.uid()::text
      OR (
        (storage.foldername(storage.objects.name))[1] = 'campaigns'
        AND EXISTS (
          SELECT 1
          FROM public.campaigns c
          WHERE c.id::text = (storage.foldername(storage.objects.name))[2]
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
        (storage.foldername(storage.objects.name))[1] = 'campaigns'
        AND EXISTS (
          SELECT 1
          FROM public.campaigns c
          WHERE c.id::text = (storage.foldername(storage.objects.name))[2]
            AND public.is_campaign_gm(c.id)
        )
      )
    )
  );
