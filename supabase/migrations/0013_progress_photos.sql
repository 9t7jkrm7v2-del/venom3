-- VENOM 3.0 — progress photos in the cloud, only with the trainee's consent.
-- Adds one new PRIVATE storage folder (bucket) and its access rules. Changes no existing table, data or permission,
-- and deletes nothing.
--   * each trainee has their own sub-folder named by their user id: <user id>/<date>_<pose>_<photo id>.jpg
--   * only the trainee and their own coach (signed in with two-step verification) can view the photos;
--     there are no public links, and every view uses a temporary link that expires after a few minutes
--   * only the trainee can add or delete their own photos; the coach can only look
--   * JPEG/WebP only, up to 1 MB per photo (the app shrinks photos to about 300–500 KB before upload)

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('progress-photos', 'progress-photos', false, 1048576, array['image/jpeg', 'image/webp'])
on conflict (id) do nothing;

create policy "progress photos: trainee and own coach view" on storage.objects for select to authenticated
  using (bucket_id = 'progress-photos' and (
    (storage.foldername(name))[1] = auth.uid()::text
    or public.is_coach_of(((storage.foldername(name))[1])::uuid)));
create policy "progress photos: trainee adds own" on storage.objects for insert to authenticated
  with check (bucket_id = 'progress-photos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "progress photos: trainee replaces own" on storage.objects for update to authenticated
  using (bucket_id = 'progress-photos' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'progress-photos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "progress photos: trainee deletes own" on storage.objects for delete to authenticated
  using (bucket_id = 'progress-photos' and (storage.foldername(name))[1] = auth.uid()::text);
