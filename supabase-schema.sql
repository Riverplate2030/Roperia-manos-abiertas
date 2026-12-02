-- ============================================================================
-- Esquema gratuito en Supabase — Obra Bañadores — Salta
-- - Usuarios con notificaciones al Admin y autorización exclusiva para Fichas
-- - Padrón / Entregas con DNI, Edad y Foto (cruce estricto Nombre+Apellido+DNI)
-- - Fichas confidenciales con documentación adjunta
-- ============================================================================

create extension if not exists "pgcrypto";

create table if not exists public.user_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  full_name text not null default '',
  role text not null default 'volunteer',
  account_status text not null default 'pending',
  active boolean not null default false,
  can_edit_roperia boolean not null default false,
  can_edit_almacen boolean not null default false,
  pwa_installed boolean not null default false,
  admin_seen boolean not null default false,
  ficha_access_status text not null default 'none',
  ficha_pass_hash text default '',
  ficha_pass_salt text default '',
  ficha_requested_at timestamptz,
  last_login_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table if not exists public.beneficiaries (
  id uuid primary key default gen_random_uuid(),
  last_name text not null default '',
  first_name text not null default '',
  full_name text not null,
  dni text default '',
  gender text not null default 'Hombre',
  age integer,
  size_top text default '',
  size_pants text default '',
  photo_url text default '',
  notes text default '',
  active boolean not null default true,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create table if not exists public.deliveries (
  id uuid primary key default gen_random_uuid(),
  beneficiary_id uuid not null references public.beneficiaries(id) on delete cascade,
  delivery_date date not null,
  remeras integer not null default 0 check (remeras >= 0),
  pantalones integer not null default 0 check (pantalones >= 0),
  abrigo integer not null default 0 check (abrigo >= 0),
  medias integer not null default 0 check (medias >= 0),
  ropa_interior integer not null default 0 check (ropa_interior >= 0),
  zapatillas integer not null default 0 check (zapatillas >= 0),
  sizes_delivered jsonb not null default '{}'::jsonb,
  notes text default '',
  volunteer_name text not null default '',
  volunteer_id uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (beneficiary_id, delivery_date)
);

create table if not exists public.fichas (
  id uuid primary key default gen_random_uuid(),
  last_name text not null default '',
  first_name text not null default '',
  full_name text not null,
  gender text not null default 'Hombre',
  age integer,
  dni text default '',
  dni_status text default '',
  cuil text default '',
  phone text default '',
  birth_date text default '',
  birth_place text default '',
  current_location text default '',
  reference_address text default '',
  family_group text default '',
  family_phone text default '',
  health text default '',
  education text default '',
  trade text default '',
  jobs text default '',
  institutions text default '',
  observations text default '',
  photo_url text default '',
  attachments jsonb not null default '[]'::jsonb,
  created_by_name text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_deliveries_date on public.deliveries (delivery_date);
create index if not exists idx_deliveries_beneficiary on public.deliveries (beneficiary_id);
create index if not exists idx_beneficiaries_dni on public.beneficiaries (dni);
create index if not exists idx_fichas_dni on public.fichas (dni);

alter table public.user_profiles enable row level security;
alter table public.beneficiaries enable row level security;
alter table public.deliveries enable row level security;
alter table public.fichas enable row level security;

drop policy if exists "Usuarios ven perfiles" on public.user_profiles;
create policy "Usuarios ven perfiles"
  on public.user_profiles for all to authenticated using (true) with check (true);

drop policy if exists "Usuarios gestionan beneficiarios" on public.beneficiaries;
create policy "Usuarios gestionan beneficiarios"
  on public.beneficiaries for all to authenticated using (true) with check (true);

drop policy if exists "Usuarios gestionan entregas" on public.deliveries;
create policy "Usuarios gestionan entregas"
  on public.deliveries for all to authenticated using (true) with check (true);

drop policy if exists "Usuarios gestionan fichas" on public.fichas;
create policy "Usuarios gestionan fichas"
  on public.fichas for all to authenticated using (true) with check (true);

create table if not exists public.almacen_items (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  unit text not null default 'paquetes',
  quantity integer not null default 0 check (quantity >= 0),
  notes text default '',
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table if not exists public.almacen_movements (
  id uuid primary key default gen_random_uuid(),
  item_name text not null,
  unit text not null default 'unidades',
  action text not null,
  qty integer not null default 1,
  location text not null default 'Almacén',
  note text default '',
  volunteer_name text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.almacen_freezers (
  id text primary key,
  label text not null,
  has_bread boolean not null default false,
  bags integer not null default 0 check (bags >= 0),
  note text default '',
  updated_by text default '',
  updated_at timestamptz not null default now()
);

alter table public.almacen_items enable row level security;
alter table public.almacen_movements enable row level security;
alter table public.almacen_freezers enable row level security;

drop policy if exists "Usuarios gestionan almacen_items" on public.almacen_items;
create policy "Usuarios gestionan almacen_items"
  on public.almacen_items for all to authenticated using (true) with check (true);

drop policy if exists "Usuarios gestionan almacen_movements" on public.almacen_movements;
create policy "Usuarios gestionan almacen_movements"
  on public.almacen_movements for all to authenticated using (true) with check (true);

drop policy if exists "Usuarios gestionan almacen_freezers" on public.almacen_freezers;
create policy "Usuarios gestionan almacen_freezers"
  on public.almacen_freezers for all to authenticated using (true) with check (true);

create table if not exists public.foundation_videos (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  link_url text not null,
  thumb_url text default '',
  created_by text default '',
  created_at timestamptz not null default now()
);

alter table public.foundation_videos enable row level security;

drop policy if exists "Usuarios ven videos" on public.foundation_videos;
create policy "Usuarios ven videos"
  on public.foundation_videos for all to authenticated using (true) with check (true);

-- Permisos de esquema y tablas para la API de Supabase (evita "permission denied for table ...")
grant usage on schema public to anon, authenticated;
grant all on all tables in schema public to authenticated;
grant all on all sequences in schema public to authenticated;
alter default privileges in schema public grant all on tables to authenticated;
notify pgrst, 'reload schema';
