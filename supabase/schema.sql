-- =====================================================================
--  Arcade — base de données Supabase
--  À coller une seule fois dans Supabase : SQL Editor > New query > Run
--
--  3 tables :
--    profiles : le pseudo de chaque joueur
--    scores   : chaque partie terminée (pour les classements)
--    saves    : la sauvegarde de chaque joueur, par jeu
--
--  Sécurité : la RLS (Row Level Security) est activée partout.
--  La clé "publishable" est publique (elle est dans le code du site),
--  donc ce sont ces règles qui décident qui peut lire / écrire quoi.
-- =====================================================================

-- ---------- Profils (pseudos) ----------
create table public.profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  pseudo     text not null unique
             check (pseudo ~ '^[A-Za-z0-9_-]{3,20}$'),
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

-- Tout le monde peut lire les pseudos (pour afficher les classements)
create policy "pseudos lisibles par tous"
  on public.profiles for select
  to anon, authenticated
  using (true);

-- Un joueur ne peut modifier que SON pseudo
create policy "modifier son propre pseudo"
  on public.profiles for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- Crée le profil automatiquement à l'inscription, avec le pseudo choisi
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, pseudo)
  values (new.id, new.raw_user_meta_data ->> 'pseudo');
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();


-- ---------- Scores ----------
create table public.scores (
  id         bigint generated always as identity primary key,
  user_id    uuid not null default auth.uid()
             references public.profiles (id) on delete cascade,
  board      text not null                       -- ex : derive:drift:zone
             check (board ~ '^[a-z0-9-]+(:[a-z0-9-]+){0,3}$' and length(board) <= 64),
  score      double precision not null
             check (score >= 0 and score < 1e9),
  created_at timestamptz not null default now()
);

create index scores_board_idx on public.scores (board, score);

alter table public.scores enable row level security;

-- Tout le monde peut voir les scores
create policy "scores lisibles par tous"
  on public.scores for select
  to anon, authenticated
  using (true);

-- Un joueur connecté ne peut ajouter des scores qu'à SON nom
-- (pas de règle update/delete : un score envoyé ne peut pas être modifié)
create policy "ajouter ses propres scores"
  on public.scores for insert
  to authenticated
  with check ((select auth.uid()) = user_id);


-- ---------- Sauvegardes ----------
create table public.saves (
  user_id    uuid not null default auth.uid()
             references public.profiles (id) on delete cascade,
  game       text not null check (game ~ '^[a-z0-9-]{1,32}$'),
  data       jsonb not null check (pg_column_size(data) < 100000),  -- max ~100 Ko
  updated_at timestamptz not null default now(),
  primary key (user_id, game)
);

alter table public.saves enable row level security;

-- Chaque joueur ne voit et ne modifie QUE ses propres sauvegardes
create policy "lire ses sauvegardes"
  on public.saves for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "créer ses sauvegardes"
  on public.saves for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "modifier ses sauvegardes"
  on public.saves for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);


-- ---------- Classement ----------
-- Meilleur score de chaque joueur sur un tableau, trié.
-- asc = true pour les chronos (plus petit = meilleur).
create function public.top_scores(p_board text, p_asc boolean default false, p_limit int default 10)
returns table (pseudo text, best double precision, achieved_at timestamptz)
language sql
stable
security invoker
set search_path = ''
as $$
  select p.pseudo, b.best, b.achieved_at
  from (
    select user_id,
           case when p_asc then min(score) else max(score) end as best,
           max(created_at) as achieved_at
    from public.scores
    where board = p_board
    group by user_id
  ) b
  join public.profiles p on p.id = b.user_id
  order by case when p_asc then b.best end asc,
           case when not p_asc then b.best end desc
  limit least(greatest(p_limit, 1), 50);
$$;


-- ---------- Droits (en plus de la RLS) ----------
-- On retire les droits par défaut et on ne donne que le strict nécessaire.
revoke all on public.profiles, public.scores, public.saves from anon, authenticated;

grant select on public.profiles to anon, authenticated;
grant update (pseudo) on public.profiles to authenticated;

grant select on public.scores to anon, authenticated;
grant insert (board, score) on public.scores to authenticated;  -- impossible de choisir user_id ou la date

grant select, insert, update on public.saves to authenticated;

grant execute on function public.top_scores(text, boolean, int) to anon, authenticated;
