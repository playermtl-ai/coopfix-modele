begin;
-- Profiles outlive the Auth account so the coop retains the repair history.
alter table public.profiles drop constraint profiles_id_fkey;
alter table public.profiles add column archived_at timestamptz;
create function public.coopfix_active_member() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.profiles where id=auth.uid() and archived_at is null);
$$;
revoke all on function public.coopfix_active_member() from public,anon;
grant execute on function public.coopfix_active_member() to authenticated;
create or replace function public.coopfix_is_admin() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.profiles where id=auth.uid() and role='admin' and archived_at is null);
$$;
-- Restrictive policies also reject an already-issued JWT after removal.
create policy active_profiles on public.profiles as restrictive to authenticated using(public.coopfix_active_member()) with check(public.coopfix_active_member());
create policy active_tickets on public.tickets as restrictive to authenticated using(public.coopfix_active_member()) with check(public.coopfix_active_member());
create policy active_comments on public.ticket_comments as restrictive to authenticated using(public.coopfix_active_member()) with check(public.coopfix_active_member());
create policy active_reads on public.ticket_comment_reads as restrictive to authenticated using(public.coopfix_active_member()) with check(public.coopfix_active_member());
create function public.coopfix_archive_deleted_user() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from public.profiles where id=old.id and role='admin') then raise exception 'Retirez d’abord le rôle administrateur'; end if;
 update public.profiles set archived_at=now(),role='client',email=old.email where id=old.id;
 return old;
end $$;
revoke all on function public.coopfix_archive_deleted_user() from public,anon,authenticated;
create trigger coopfix_archive_deleted_user before delete on auth.users for each row execute function public.coopfix_archive_deleted_user();
create function public.coopfix_protect_archive() returns trigger language plpgsql set search_path='' as $$
begin
 if current_user in ('anon','authenticated') and new.archived_at is distinct from old.archived_at then raise exception 'Retrait réservé au service administrateur'; end if;
 return new;
end $$;
revoke all on function public.coopfix_protect_archive() from public,anon,authenticated;
create trigger coopfix_protect_archive before update on public.profiles for each row execute function public.coopfix_protect_archive();
create or replace function public.coopfix_ticket_address() returns trigger language plpgsql security definer set search_path='' as $$
declare resident public.profiles;
begin
 -- Internal ownership recovery preserves the original repair location.
 if tg_op='UPDATE' and new.address_id is not distinct from old.address_id and new.unit is not distinct from old.unit and new.created_by is distinct from old.created_by and auth.uid()=new.created_by then return new; end if;
 select * into resident from public.profiles where id=new.created_by;
 if not found then raise exception 'Profil introuvable'; end if;
 if resident.role<>'admin' and (new.address_id is distinct from resident.address_id or new.unit is distinct from resident.unit) then raise exception 'Utilisez votre adresse et votre logement enregistrés'; end if;
 return new;
end $$;
create function public.coopfix_recover_history() returns integer language plpgsql security definer set search_path='' as $$
declare verified_email text; previous uuid; recovered integer:=0; n integer;
begin
 if auth.uid() is null or not public.coopfix_active_member() then raise exception 'Connexion requise'; end if;
 select lower(trim(u.email)) into verified_email from auth.users u where u.id=auth.uid() and (to_jsonb(u)->>'email_confirmed_at') is not null;
 if verified_email is null then return 0; end if;
 perform pg_advisory_xact_lock(hashtextextended(verified_email,0));
 for previous in select id from public.profiles where archived_at is not null and lower(trim(email))=verified_email for update loop
  update public.tickets set created_by=auth.uid() where created_by=previous;
  get diagnostics n=row_count; recovered:=recovered+n;
  update public.tickets set completed_by=auth.uid() where completed_by=previous;
  update public.ticket_comments set author_id=auth.uid() where author_id=previous;
  -- No old role, address, phone or session is restored.
  delete from public.profiles where id=previous;
 end loop;
 return recovered;
end $$;
revoke all on function public.coopfix_recover_history() from public,anon;
grant execute on function public.coopfix_recover_history() to authenticated;
commit;
