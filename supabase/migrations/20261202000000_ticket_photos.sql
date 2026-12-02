begin;
-- Photos jointes aux billets : 2 à la création (par l'auteur du billet),
-- puis 1 par commentaire pour les 3 premiers commentaires de chaque personne.
-- Les photos restent dans l'historique : aucune suppression une fois le fichier envoyé.
create table public.ticket_photos (
 id uuid primary key default gen_random_uuid(),
 ticket_id uuid not null references public.tickets(id) on delete cascade,
 comment_id uuid references public.ticket_comments(id) on delete cascade,
 uploaded_by uuid not null default auth.uid() references public.profiles(id),
 path text not null unique check (path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|webp)$'),
 created_at timestamptz not null default now(),
 constraint ticket_photo_path_ticket check (split_part(path,'/',1)=ticket_id::text)
);
create index on public.ticket_photos(ticket_id);
create unique index ticket_photos_one_per_comment on public.ticket_photos(comment_id) where comment_id is not null;
alter table public.ticket_photos enable row level security;
revoke all on public.ticket_photos from public,anon,authenticated;
grant select,insert,delete on public.ticket_photos to authenticated;

create function public.coopfix_validate_ticket_photo() returns trigger language plpgsql security definer set search_path='' as $$
declare t public.tickets; c public.ticket_comments; rank_in_author integer;
begin
 select * into t from public.tickets where id=new.ticket_id;
 if not found then raise exception 'Billet introuvable'; end if;
 if new.comment_id is null then
  if new.uploaded_by<>t.created_by then raise exception 'Seul l''auteur du billet ajoute les photos de départ'; end if;
  if t.created_at < now()-interval '30 minutes' then raise exception 'Les photos de départ s''ajoutent à la création du billet'; end if;
  if (select count(*) from public.ticket_photos where ticket_id=new.ticket_id and comment_id is null)>=2 then raise exception 'Maximum de 2 photos à la création du billet'; end if;
 else
  select * into c from public.ticket_comments where id=new.comment_id;
  if not found or c.ticket_id<>new.ticket_id then raise exception 'Commentaire introuvable'; end if;
  if c.author_id<>new.uploaded_by then raise exception 'Seul l''auteur du commentaire y joint une photo'; end if;
  if c.created_at < now()-interval '30 minutes' then raise exception 'La photo s''ajoute en publiant le commentaire'; end if;
  select count(*) into rank_in_author from public.ticket_comments
   where ticket_id=c.ticket_id and author_id=c.author_id and (created_at,id)<=(c.created_at,c.id);
  if rank_in_author>3 then raise exception 'Les photos sont permises dans vos 3 premiers commentaires seulement'; end if;
 end if;
 return new;
end $$;
revoke all on function public.coopfix_validate_ticket_photo() from public,anon,authenticated;
create trigger coopfix_validate_ticket_photo before insert on public.ticket_photos for each row execute function public.coopfix_validate_ticket_photo();

-- Fichier déjà envoyé ? (sert à n'autoriser que le nettoyage d'un envoi échoué)
create function public.coopfix_photo_file_exists(p_path text) returns boolean language plpgsql stable security definer set search_path='' as $$
begin
 if to_regclass('storage.objects') is null then return false; end if;
 return exists(select 1 from storage.objects where bucket_id='ticket-photos' and name=p_path);
end $$;
revoke all on function public.coopfix_photo_file_exists(text) from public,anon;
grant execute on function public.coopfix_photo_file_exists(text) to authenticated;

create policy photos_read on public.ticket_photos for select to authenticated
 using (exists(select 1 from public.tickets t where t.id=ticket_id and (t.created_by=auth.uid() or public.coopfix_is_admin())));
create policy photos_insert on public.ticket_photos for insert to authenticated
 with check (uploaded_by=auth.uid() and exists(select 1 from public.tickets t where t.id=ticket_id and (t.created_by=auth.uid() or public.coopfix_is_admin())));
-- Retrait permis seulement si le fichier n'a jamais été envoyé (envoi échoué).
create policy photos_cleanup on public.ticket_photos for delete to authenticated
 using (uploaded_by=auth.uid() and not public.coopfix_photo_file_exists(path));
create policy active_photos on public.ticket_photos as restrictive to authenticated
 using (public.coopfix_active_member()) with check (public.coopfix_active_member());

create function public.coopfix_can_view_photo(p_path text) returns boolean language sql stable security definer set search_path='' as $$
 select public.coopfix_active_member() and exists(select 1 from public.ticket_photos p join public.tickets t on t.id=p.ticket_id
  where p.path=p_path and (t.created_by=auth.uid() or public.coopfix_is_admin()));
$$;
create function public.coopfix_can_upload_photo(p_path text) returns boolean language sql stable security definer set search_path='' as $$
 select public.coopfix_active_member() and exists(select 1 from public.ticket_photos p where p.path=p_path and p.uploaded_by=auth.uid());
$$;
revoke all on function public.coopfix_can_view_photo(text),public.coopfix_can_upload_photo(text) from public,anon;
grant execute on function public.coopfix_can_view_photo(text),public.coopfix_can_upload_photo(text) to authenticated;

-- Espace de stockage privé (Supabase seulement) : images de 2 Mo au maximum, sans modification ni suppression.
do $$ begin
 if to_regclass('storage.buckets') is not null then
  insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
  values('ticket-photos','ticket-photos',false,2097152,array['image/jpeg','image/png','image/webp'])
  on conflict(id) do nothing;
  execute $p$create policy coopfix_photos_read on storage.objects for select to authenticated using (bucket_id='ticket-photos' and public.coopfix_can_view_photo(name))$p$;
  execute $p$create policy coopfix_photos_upload on storage.objects for insert to authenticated with check (bucket_id='ticket-photos' and public.coopfix_can_upload_photo(name))$p$;
 end if;
end $$;
commit;
