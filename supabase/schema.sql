-- =====================================================================
-- Familia Pop — schema Supabase pentru sincronizare
-- Rulează O SINGURĂ DATĂ în Supabase: SQL Editor → New query → lipește tot → Run.
-- Poate fi rulat din nou fără să strice datele (folosește IF NOT EXISTS / OR REPLACE).
-- =====================================================================

-- Familie (gospodărie) și membri
create table if not exists public.households (
  id          uuid primary key default gen_random_uuid(),
  name        text not null default 'Familia Pop',
  invite_code text not null unique default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
  created_by  uuid not null default auth.uid() references auth.users on delete cascade,
  created_at  timestamptz not null default now()
);

create table if not exists public.members (
  household_id uuid not null references public.households on delete cascade,
  user_id      uuid not null references auth.users on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 40),
  color        text not null default '#f28c38' check (color ~ '^#[0-9a-fA-F]{6}$'),
  joined_at    timestamptz not null default now(),
  primary key (household_id, user_id)
);
create unique index if not exists members_one_household_per_user on public.members (user_id);

-- Datele personale ale fiecărui membru (obiective, obiceiuri, ture, priorități, revizuiri, setări)
create table if not exists public.spaces (
  user_id      uuid primary key default auth.uid() references auth.users on delete cascade,
  household_id uuid not null references public.households on delete cascade,
  data         jsonb not null,
  version      bigint not null default 1,
  updated_at   timestamptz not null default now()
);

-- Sarcinile comune: un rând pe sarcină, ca două persoane să poată lucra simultan
create sequence if not exists public.shared_rev;
create table if not exists public.shared_tasks (
  id           text primary key check (char_length(id) between 1 and 80),
  household_id uuid not null references public.households on delete cascade,
  data         jsonb not null,
  deleted      boolean not null default false,
  rev          bigint not null default nextval('public.shared_rev'),
  updated_by   uuid default auth.uid(),
  updated_at   timestamptz not null default now()
);
create index if not exists shared_tasks_hh_rev on public.shared_tasks (household_id, rev);

-- Versiune / revizie setate de server (nu de telefon), ca ordinea să fie sigură
create or replace function public.fp_bump_space() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' then new.version := old.version + 1; end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists fp_spaces_bump on public.spaces;
create trigger fp_spaces_bump before insert or update on public.spaces for each row execute function public.fp_bump_space();

create or replace function public.fp_bump_shared() returns trigger language plpgsql as $$
begin
  new.rev := nextval('public.shared_rev');
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end $$;
drop trigger if exists fp_shared_bump on public.shared_tasks;
create trigger fp_shared_bump before insert or update on public.shared_tasks for each row execute function public.fp_bump_shared();

-- Ajutor pentru reguli: este utilizatorul curent membru al familiei?
create or replace function public.fp_is_member(hh uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.members m where m.household_id = hh and m.user_id = auth.uid());
$$;

-- Creează familia și te adaugă ca prim membru
create or replace function public.fp_create_household(p_name text, p_display_name text, p_color text default '#f28c38')
returns public.households language plpgsql security definer set search_path = public as $$
declare h public.households;
begin
  if auth.uid() is null then raise exception 'Trebuie să fii autentificat.'; end if;
  if exists (select 1 from public.members where user_id = auth.uid()) then raise exception 'Contul face deja parte dintr-o familie.'; end if;
  insert into public.households (name, created_by) values (coalesce(nullif(trim(p_name), ''), 'Familia Pop'), auth.uid()) returning * into h;
  insert into public.members (household_id, user_id, display_name, color) values (h.id, auth.uid(), trim(p_display_name), p_color);
  return h;
end $$;

-- Intră în familie cu codul de invitație
create or replace function public.fp_join_household(p_code text, p_display_name text, p_color text default '#ec4899')
returns public.households language plpgsql security definer set search_path = public as $$
declare h public.households;
begin
  if auth.uid() is null then raise exception 'Trebuie să fii autentificat.'; end if;
  if exists (select 1 from public.members where user_id = auth.uid()) then raise exception 'Contul face deja parte dintr-o familie.'; end if;
  select * into h from public.households where invite_code = upper(trim(p_code));
  if h.id is null then raise exception 'Cod de invitație greșit.'; end if;
  insert into public.members (household_id, user_id, display_name, color) values (h.id, auth.uid(), trim(p_display_name), p_color);
  return h;
end $$;

-- Reguli de acces (Row Level Security): fiecare vede doar familia lui
alter table public.households   enable row level security;
alter table public.members      enable row level security;
alter table public.spaces       enable row level security;
alter table public.shared_tasks enable row level security;

drop policy if exists hh_select on public.households;
create policy hh_select on public.households for select using (public.fp_is_member(id));

drop policy if exists mem_select on public.members;
create policy mem_select on public.members for select using (public.fp_is_member(household_id));
drop policy if exists mem_update_self on public.members;
create policy mem_update_self on public.members for update using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Datele personale: membrii familiei le pot citi (ex. turele celuilalt); doar proprietarul le scrie
drop policy if exists sp_select on public.spaces;
create policy sp_select on public.spaces for select using (public.fp_is_member(household_id));
drop policy if exists sp_insert on public.spaces;
create policy sp_insert on public.spaces for insert with check (user_id = auth.uid() and public.fp_is_member(household_id));
drop policy if exists sp_update on public.spaces;
create policy sp_update on public.spaces for update using (user_id = auth.uid()) with check (user_id = auth.uid() and public.fp_is_member(household_id));

-- Sarcinile comune: orice membru al familiei le citește și le modifică
drop policy if exists st_select on public.shared_tasks;
create policy st_select on public.shared_tasks for select using (public.fp_is_member(household_id));
drop policy if exists st_insert on public.shared_tasks;
create policy st_insert on public.shared_tasks for insert with check (public.fp_is_member(household_id));
drop policy if exists st_update on public.shared_tasks;
create policy st_update on public.shared_tasks for update using (public.fp_is_member(household_id)) with check (public.fp_is_member(household_id));

grant usage on schema public to authenticated;
grant select on public.households to authenticated;
grant select, update on public.members to authenticated;
grant select, insert, update on public.spaces to authenticated;
grant select, insert, update on public.shared_tasks to authenticated;
grant usage on sequence public.shared_rev to authenticated;
grant execute on function public.fp_create_household(text, text, text) to authenticated;
grant execute on function public.fp_join_household(text, text, text) to authenticated;
revoke all on function public.fp_create_household(text, text, text) from anon;
revoke all on function public.fp_join_household(text, text, text) from anon;
