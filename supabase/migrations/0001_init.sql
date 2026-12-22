-- IIBXNG fase 2: catalogus, klanten, ontwerpen, bestellingen en leveranciers.
-- Nog NIET uitgevoerd op een echt project. Bedragen in centen, incl. btw.
create type app_role as enum ('customer', 'staff', 'admin', 'supplier');
create type order_status as enum ('received', 'paid', 'design_checked', 'design_approved', 'in_production', 'quality_control', 'ready_to_ship', 'shipped', 'delivered', 'cancelled');
create type job_status as enum ('draft', 'validated', 'sent', 'accepted', 'in_production', 'quality_control', 'ready', 'shipped', 'rejected');

create table suppliers (id uuid primary key default gen_random_uuid(), name text not null, authorized boolean not null default false, created_at timestamptz not null default now());
create table profiles (id uuid primary key references auth.users on delete cascade, role app_role not null default 'customer', supplier_id uuid references suppliers, full_name text, created_at timestamptz not null default now(), check ((role = 'supplier') = (supplier_id is not null)));

create table products (id text primary key, name text not null, type jsonb not null, blurb jsonb not null, price_cents int not null check (price_cents >= 0), active boolean not null default true);
create table variants (id uuid primary key default gen_random_uuid(), product_id text not null references products on delete cascade, color_key text not null, size text not null, image text not null, sku text not null unique, stock int not null default 0 check (stock >= 0), unique (product_id, color_key, size));
create table materials (id uuid primary key default gen_random_uuid(), supplier_id uuid not null references suppliers on delete cascade, kind text not null check (kind in ('color', 'leather', 'finish', 'lace')), code text not null, name jsonb not null, hex text check (hex ~ '^#[0-9a-f]{6}$'), available boolean not null default true, cost_cents int check (cost_cents >= 0), unique (supplier_id, kind, code));

create table designs (id uuid primary key default gen_random_uuid(), owner uuid not null references auth.users on delete cascade, name text not null default '', product text not null default 'gloves' check (product in ('gloves', 'shorts', 'tracksuit', 'shirt', 'varsity')), data jsonb not null check (data ->> 'v' = '1' and pg_column_size(data) < 60000), share_id uuid unique, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table orders (id uuid primary key default gen_random_uuid(), number text not null unique, customer uuid references auth.users on delete set null, email text not null, ship_to jsonb not null, status order_status not null default 'received', subtotal_cents int not null check (subtotal_cents >= 0), shipping_cents int not null check (shipping_cents >= 0), total_cents int not null, payment_provider text, payment_id text unique, created_at timestamptz not null default now(), check (total_cents = subtotal_cents + shipping_cents));
-- Regels leggen vast wat er gekocht is: een latere wijziging van product of ontwerp verandert een bestelling niet.
create table order_lines (id uuid primary key default gen_random_uuid(), order_id uuid not null references orders on delete cascade, variant_id uuid references variants, design_snapshot jsonb, title text not null, detail text not null, image text, qty int not null check (qty between 1 and 500), unit_cents int not null check (unit_cents >= 0), check ((variant_id is null) <> (design_snapshot is null)));
create table production_jobs (id uuid primary key default gen_random_uuid(), line_id uuid not null unique references order_lines on delete cascade, supplier_id uuid references suppliers, status job_status not null default 'draft', sheet jsonb not null, due_on date, tracking jsonb, validated_by uuid references auth.users, created_at timestamptz not null default now());
create table job_events (id bigint generated always as identity primary key, job_id uuid not null references production_jobs on delete cascade, author uuid references auth.users, kind text not null check (kind in ('question', 'answer', 'status', 'photo')), body text, file text, created_at timestamptz not null default now());
create table audit_log (id bigint generated always as identity primary key, actor uuid, tbl text not null, row_id text not null, action text not null, before jsonb, after jsonb, at timestamptz not null default now());
create index on variants (product_id); create index on designs (owner); create index on orders (customer, created_at desc); create index on order_lines (order_id); create index on production_jobs (supplier_id, status); create index on job_events (job_id);

create schema if not exists private;
create function private.my_role() returns app_role language sql stable security definer set search_path = '' as $$ select role from public.profiles where id = auth.uid() $$;
create function private.my_supplier() returns uuid language sql stable security definer set search_path = '' as $$ select p.supplier_id from public.profiles p join public.suppliers s on s.id = p.supplier_id where p.id = auth.uid() and s.authorized $$;
create function private.is_staff() returns boolean language sql stable security definer set search_path = '' as $$ select coalesce((select role in ('staff', 'admin') from public.profiles where id = auth.uid()), false) $$;
grant usage on schema private to authenticated, anon;

create function private.new_user() returns trigger language plpgsql security definer set search_path = '' as $$ begin insert into public.profiles (id, full_name) values (new.id, new.raw_user_meta_data ->> 'full_name'); return new; end $$;
create trigger on_auth_user after insert on auth.users for each row execute function private.new_user();

-- Harde poort: een bon gaat alleen naar een geautoriseerde leverancier, na betaling en na controle.
create function private.guard_job() returns trigger language plpgsql security definer set search_path = '' as $$
declare st public.order_status;
begin
  if new.status not in ('draft', 'validated') then
    select o.status into st from public.orders o join public.order_lines l on l.order_id = o.id where l.id = new.line_id;
    if st in ('received', 'cancelled') then raise exception 'bestelling is niet betaald'; end if;
    if new.validated_by is null then raise exception 'productiebon is niet gevalideerd'; end if;
    if not exists (select 1 from public.suppliers s where s.id = new.supplier_id and s.authorized) then raise exception 'leverancier is niet geautoriseerd'; end if;
  end if;
  if tg_op = 'UPDATE' and not private.is_staff() and auth.uid() is not null and (new.sheet, new.line_id, new.supplier_id, new.validated_by) is distinct from (old.sheet, old.line_id, old.supplier_id, old.validated_by) then raise exception 'leverancier mag de bon niet wijzigen'; end if;
  return new;
end $$;
create trigger guard_job before insert or update on production_jobs for each row execute function private.guard_job();

create function private.audit() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.audit_log (actor, tbl, row_id, action, before, after) values (auth.uid(), tg_table_name, coalesce(to_jsonb(new), to_jsonb(old)) ->> 'id', tg_op, case when tg_op <> 'INSERT' then to_jsonb(old) end, case when tg_op <> 'DELETE' then to_jsonb(new) end);
  return coalesce(new, old);
end $$;
do $$ declare t text; begin
  foreach t in array array['products', 'variants', 'orders', 'production_jobs', 'suppliers', 'profiles', 'materials'] loop execute format('create trigger audit after insert or update or delete on %I for each row execute function private.audit()', t); end loop;
  foreach t in array array['suppliers', 'profiles', 'products', 'variants', 'materials', 'designs', 'orders', 'order_lines', 'production_jobs', 'job_events', 'audit_log'] loop execute format('alter table %I enable row level security', t); end loop;
  foreach t in array array['suppliers', 'products', 'variants', 'materials', 'orders', 'order_lines', 'production_jobs', 'job_events'] loop execute format('create policy staff_all on %I for all to authenticated using ((select private.is_staff())) with check ((select private.is_staff()))', t); end loop;
end $$;
create policy public_read on products for select to anon, authenticated using (active);
create policy public_read on variants for select to anon, authenticated using (exists (select 1 from products p where p.id = product_id and p.active));
create policy self_read on profiles for select to authenticated using (id = (select auth.uid()) or (select private.is_staff()));
create policy admin_write on profiles for update to authenticated using ((select private.my_role()) = 'admin') with check ((select private.my_role()) = 'admin');
create policy own on designs for all to authenticated using (owner = (select auth.uid())) with check (owner = (select auth.uid()));
-- Klanten lezen hun bestelling; aanmaken en betalen gebeurt alleen op de server, die de prijs opnieuw berekent.
create policy own_read on orders for select to authenticated using (customer = (select auth.uid()));
create policy own_read on order_lines for select to authenticated using (exists (select 1 from orders o where o.id = order_id and o.customer = (select auth.uid())));
create policy sup_self on suppliers for select to authenticated using (id = (select private.my_supplier()));
create policy sup_materials on materials for all to authenticated using (supplier_id = (select private.my_supplier())) with check (supplier_id = (select private.my_supplier()));
create policy sup_jobs_read on production_jobs for select to authenticated using (supplier_id = (select private.my_supplier()) and status not in ('draft', 'validated'));
create policy sup_jobs_update on production_jobs for update to authenticated using (supplier_id = (select private.my_supplier()) and status not in ('draft', 'validated')) with check (supplier_id = (select private.my_supplier()) and status in ('accepted', 'in_production', 'quality_control', 'ready', 'shipped', 'rejected'));
create policy sup_events_read on job_events for select to authenticated using (exists (select 1 from production_jobs j where j.id = job_id and j.supplier_id = (select private.my_supplier())));
create policy sup_events_add on job_events for insert to authenticated with check (author = (select auth.uid()) and kind in ('question', 'status', 'photo') and exists (select 1 from production_jobs j where j.id = job_id and j.supplier_id = (select private.my_supplier())));
create policy admin_read on audit_log for select to authenticated using ((select private.my_role()) = 'admin');
