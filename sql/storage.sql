-- Сховище для малюнків і написів на прикрасах.
-- Виконати ОДИН раз у Supabase → SQL Editor. Таблиці ornaments і admins не змінюються.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('textures', 'textures', true, 1048576, array['image/png', 'image/webp', 'image/jpeg'])
on conflict (id) do nothing;

-- Завантажувати можна лише у власну теку й лише поки своєї прикраси ще немає
create policy "textures upload own" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'textures'
    and (storage.foldername(name))[1] = auth.uid()::text
    and not exists (select 1 from public.ornaments o where o.user_id = auth.uid())
  );

-- Читання відкрите, бо сховище public. Зайві картинки видаляються вручну: Storage → textures.
