-- Store admin role + per-salesman stock custody.
--
-- Stock location model: every inventory_transactions row sits in one place.
--   holder_id IS NULL      -> the warehouse (store)
--   holder_id = <salesman> -> that salesman's custody
-- Issuing stock is a pair of 'Transfer' rows (warehouse -qty, salesman +qty), a
-- custody sale is a normal 'Sale' row with the salesman as holder, and a confirmed
-- return is the pair reversed. Totals per product are unchanged by transfers, so
-- every existing report that sums the ledger stays correct.

-- 1. Role and stock mode ------------------------------------------------------
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role = any (array['super_admin','accountant','salesperson','store_admin']));

alter table public.profiles add column if not exists stock_mode text not null default 'central';
alter table public.profiles drop constraint if exists profiles_stock_mode_check;
alter table public.profiles add constraint profiles_stock_mode_check
  check (stock_mode in ('central','custody'));

-- 2. Ledger columns -----------------------------------------------------------
alter table public.inventory_transactions
  add column if not exists holder_id uuid references public.profiles(id) on delete restrict,
  add column if not exists batch_id uuid references public.product_batches(id) on delete restrict;
create index if not exists inventory_transactions_holder_idx on public.inventory_transactions (country, holder_id, product_id);
create index if not exists inventory_transactions_batch_idx on public.inventory_transactions (batch_id) where batch_id is not null;

-- 3. Documents ----------------------------------------------------------------
create sequence if not exists public.store_issue_seq;
create sequence if not exists public.store_return_seq;
create sequence if not exists public.store_receipt_seq;

create table if not exists public.stock_receipts (
  id uuid primary key default gen_random_uuid(),
  receipt_number text not null unique,
  country text not null check (country in ('UAE','Oman')),
  received_by uuid references public.profiles(id),
  supplier text,
  reference text,
  notes text,
  receipt_date date not null default current_date,
  created_at timestamptz not null default now()
);
create table if not exists public.stock_receipt_items (
  id uuid primary key default gen_random_uuid(),
  receipt_id uuid not null references public.stock_receipts(id) on delete cascade,
  product_id uuid not null references public.products(id),
  batch_id uuid not null references public.product_batches(id),
  quantity integer not null check (quantity > 0)
);

create table if not exists public.stock_issues (
  id uuid primary key default gen_random_uuid(),
  issue_number text not null unique,
  country text not null check (country in ('UAE','Oman')),
  salesperson_id uuid not null references public.profiles(id),
  issued_by uuid references public.profiles(id),
  issue_date date not null default current_date,
  notes text,
  created_at timestamptz not null default now()
);
create table if not exists public.stock_issue_items (
  id uuid primary key default gen_random_uuid(),
  issue_id uuid not null references public.stock_issues(id) on delete cascade,
  product_id uuid not null references public.products(id),
  batch_id uuid not null references public.product_batches(id),
  quantity integer not null check (quantity > 0)
);

create table if not exists public.stock_returns (
  id uuid primary key default gen_random_uuid(),
  return_number text not null unique,
  country text not null check (country in ('UAE','Oman')),
  salesperson_id uuid not null references public.profiles(id),
  requested_by uuid references public.profiles(id),
  status text not null default 'Pending' check (status in ('Pending','Confirmed','Rejected')),
  notes text,
  reject_reason text,
  confirmed_by uuid references public.profiles(id),
  confirmed_at timestamptz,
  created_at timestamptz not null default now()
);
create table if not exists public.stock_return_items (
  id uuid primary key default gen_random_uuid(),
  return_id uuid not null references public.stock_returns(id) on delete cascade,
  product_id uuid not null references public.products(id),
  batch_id uuid not null references public.product_batches(id),
  quantity_requested integer not null check (quantity_requested > 0),
  quantity_received integer check (quantity_received >= 0),
  condition text check (condition in ('Good','Damaged','Expired'))
);
create index if not exists stock_issues_sp_idx on public.stock_issues (country, salesperson_id, created_at desc);
create index if not exists stock_returns_sp_idx on public.stock_returns (country, status, created_at desc);
create index if not exists stock_issue_items_issue_idx on public.stock_issue_items (issue_id);
create index if not exists stock_return_items_return_idx on public.stock_return_items (return_id);
create index if not exists stock_receipt_items_receipt_idx on public.stock_receipt_items (receipt_id);

-- 4. Stock by place and batch -------------------------------------------------
create or replace view public.store_batch_stock with (security_invoker = true) as
select t.country, t.holder_id, t.product_id, t.batch_id,
       b.batch_no, b.expiry_date, b.manufacture_date,
       sum(t.quantity)::integer as qty
from public.inventory_transactions t
join public.product_batches b on b.id = t.batch_id
where t.batch_id is not null
group by t.country, t.holder_id, t.product_id, t.batch_id, b.batch_no, b.expiry_date, b.manufacture_date
having sum(t.quantity) <> 0;

-- 5. Helpers ------------------------------------------------------------------
create or replace function public.is_store_admin()
returns boolean language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.is_active = true and p.role = 'store_admin');
$$;

create or replace function public.can_see_store(row_country text)
returns boolean language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.is_active = true
      and p.country::text = row_country
      and p.role in ('super_admin','accountant','store_admin'));
$$;

-- 6. RLS on the new tables (writes go through the functions below / service role)
do $$
declare t text;
begin
  foreach t in array array['stock_receipts','stock_issues','stock_returns'] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
  foreach t in array array['stock_receipt_items','stock_issue_items','stock_return_items'] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

drop policy if exists stock_receipts_select on public.stock_receipts;
create policy stock_receipts_select on public.stock_receipts for select to authenticated
  using (public.can_see_store(country));
drop policy if exists stock_issues_select on public.stock_issues;
create policy stock_issues_select on public.stock_issues for select to authenticated
  using (public.can_see_store(country) or (salesperson_id = (select auth.uid())));
drop policy if exists stock_returns_select on public.stock_returns;
create policy stock_returns_select on public.stock_returns for select to authenticated
  using (public.can_see_store(country) or (salesperson_id = (select auth.uid())));

drop policy if exists stock_receipt_items_select on public.stock_receipt_items;
create policy stock_receipt_items_select on public.stock_receipt_items for select to authenticated
  using (exists (select 1 from public.stock_receipts r where r.id = receipt_id and public.can_see_store(r.country)));
drop policy if exists stock_issue_items_select on public.stock_issue_items;
create policy stock_issue_items_select on public.stock_issue_items for select to authenticated
  using (exists (select 1 from public.stock_issues r where r.id = issue_id
    and (public.can_see_store(r.country) or r.salesperson_id = (select auth.uid()))));
drop policy if exists stock_return_items_select on public.stock_return_items;
create policy stock_return_items_select on public.stock_return_items for select to authenticated
  using (exists (select 1 from public.stock_returns r where r.id = return_id
    and (public.can_see_store(r.country) or r.salesperson_id = (select auth.uid()))));

-- 7. The store admin is inventory-only ----------------------------------------
-- A restrictive policy is ANDed with every permissive one, so the store admin is
-- locked out of every table except the inventory ones, whatever the other
-- policies say. (Service-role API routes bypass RLS; requireAuth() blocks the
-- role there.)
do $$
declare t text;
begin
  for t in
    select tablename from pg_tables
    where schemaname = 'public'
      and tablename not in ('products','product_categories','product_batches','inventory_transactions',
                            'profiles','settings','stock_receipts','stock_receipt_items',
                            'stock_issues','stock_issue_items','stock_returns','stock_return_items')
  loop
    execute format('drop policy if exists store_admin_blocked on public.%I', t);
    execute format('create policy store_admin_blocked on public.%I as restrictive for all to authenticated using (not (select public.is_store_admin())) with check (not (select public.is_store_admin()))', t);
  end loop;
  -- Read-only for the store admin on catalogue and profile data; writes only via functions.
  foreach t in array array['products','product_categories','product_batches','inventory_transactions','profiles','settings'] loop
    execute format('drop policy if exists store_admin_no_insert on public.%I', t);
    execute format('drop policy if exists store_admin_no_update on public.%I', t);
    execute format('drop policy if exists store_admin_no_delete on public.%I', t);
    execute format('create policy store_admin_no_insert on public.%I as restrictive for insert to authenticated with check (not (select public.is_store_admin()))', t);
    execute format('create policy store_admin_no_update on public.%I as restrictive for update to authenticated using (not (select public.is_store_admin())) with check (not (select public.is_store_admin()))', t);
    execute format('create policy store_admin_no_delete on public.%I as restrictive for delete to authenticated using (not (select public.is_store_admin()))', t);
  end loop;
end $$;

-- 8. Functions (service role only: the app calls them after its own auth check) --
create or replace function public.store_actor_country(p_actor uuid)
returns text language plpgsql stable security definer set search_path to '' as $$
declare v_country text; v_role text; v_active boolean;
begin
  select country::text, role, is_active into v_country, v_role, v_active from public.profiles where id = p_actor;
  if v_country is null or not coalesce(v_active,false) or v_role not in ('store_admin','super_admin','accountant') then
    raise exception 'Not allowed to manage store stock';
  end if;
  return v_country;
end $$;

-- Warehouse quantity of a batch (holder null) or a salesman's custody.
create or replace function public.store_qty(p_batch uuid, p_holder uuid)
returns integer language sql stable security definer set search_path to '' as $$
  select coalesce(sum(quantity),0)::integer from public.inventory_transactions
  where batch_id = p_batch and holder_id is not distinct from p_holder;
$$;

create or replace function public.store_receive_stock(p_actor uuid, p_items jsonb, p_supplier text, p_reference text, p_notes text, p_date date)
returns uuid language plpgsql security definer set search_path to '' as $$
declare
  v_country text := public.store_actor_country(p_actor);
  v_id uuid := gen_random_uuid();
  v_num text := 'SR-' || case when v_country = 'Oman' then 'OM' else 'AE' end || '-' || lpad(nextval('public.store_receipt_seq')::text, 4, '0');
  it jsonb; v_batch uuid; v_qty integer; v_prod uuid;
begin
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'Add at least one line'; end if;
  insert into public.stock_receipts (id, receipt_number, country, received_by, supplier, reference, notes, receipt_date)
  values (v_id, v_num, v_country, p_actor, nullif(trim(p_supplier),''), nullif(trim(p_reference),''), nullif(trim(p_notes),''), coalesce(p_date, current_date));
  for it in select * from jsonb_array_elements(p_items) loop
    v_prod := (it->>'product_id')::uuid;
    v_qty := (it->>'quantity')::integer;
    if v_qty is null or v_qty <= 0 then raise exception 'Quantity must be positive'; end if;
    if nullif(trim(it->>'batch_no'),'') is null then raise exception 'Batch number is required'; end if;
    if nullif(it->>'expiry_date','') is null then raise exception 'Expiry date is required'; end if;
    insert into public.product_batches (product_id, country, batch_no, manufacture_date, expiry_date, qty_received, source, is_active, created_by)
    values (v_prod, v_country, trim(it->>'batch_no'), nullif(it->>'manufacture_date','')::date, (it->>'expiry_date')::date, 0, 'store_receipt', true, p_actor)
    on conflict (product_id, country, batch_no) do update set expiry_date = excluded.expiry_date,
      manufacture_date = coalesce(excluded.manufacture_date, public.product_batches.manufacture_date), is_active = true
    returning id into v_batch;
    insert into public.stock_receipt_items (receipt_id, product_id, batch_id, quantity) values (v_id, v_prod, v_batch, v_qty);
    insert into public.inventory_transactions (product_id, country, transaction_type, quantity, reference_type, reference_id, remarks, created_by, holder_id, batch_id)
    values (v_prod, v_country, 'Purchase', v_qty, 'STORE_RECEIPT', v_id, 'Stock received ' || v_num, p_actor, null, v_batch);
  end loop;
  return v_id;
end $$;

create or replace function public.store_issue_stock(p_actor uuid, p_salesperson uuid, p_items jsonb, p_notes text)
returns uuid language plpgsql security definer set search_path to '' as $$
declare
  v_country text := public.store_actor_country(p_actor);
  v_id uuid := gen_random_uuid();
  v_num text := 'SI-' || case when v_country = 'Oman' then 'OM' else 'AE' end || '-' || lpad(nextval('public.store_issue_seq')::text, 4, '0');
  sp record; it jsonb; v_qty integer; v_batch uuid; v_prod uuid; b record;
begin
  select id, country::text c, role, stock_mode, is_active into sp from public.profiles where id = p_salesperson;
  if sp.id is null or sp.role <> 'salesperson' or not sp.is_active or sp.c <> v_country then raise exception 'Choose an active salesman of this country'; end if;
  if sp.stock_mode <> 'custody' then raise exception 'This salesman does not hold personal stock yet. Switch on "holds stock" on his profile first.'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'Add at least one line'; end if;
  insert into public.stock_issues (id, issue_number, country, salesperson_id, issued_by, notes) values (v_id, v_num, v_country, p_salesperson, p_actor, nullif(trim(p_notes),''));
  for it in select * from jsonb_array_elements(p_items) loop
    v_batch := (it->>'batch_id')::uuid; v_qty := (it->>'quantity')::integer;
    if v_qty is null or v_qty <= 0 then raise exception 'Quantity must be positive'; end if;
    select id, product_id, expiry_date, batch_no, country into b from public.product_batches where id = v_batch;
    if b.id is null or b.country <> v_country then raise exception 'Unknown batch'; end if;
    if b.expiry_date is not null and b.expiry_date < current_date then raise exception 'Batch % is expired and cannot be issued', b.batch_no; end if;
    perform pg_advisory_xact_lock(hashtext('store_batch_' || v_batch::text));
    if public.store_qty(v_batch, null) < v_qty then
      raise exception 'Not enough stock in batch %. In store: %', b.batch_no, public.store_qty(v_batch, null);
    end if;
    v_prod := b.product_id;
    insert into public.stock_issue_items (issue_id, product_id, batch_id, quantity) values (v_id, v_prod, v_batch, v_qty);
    insert into public.inventory_transactions (product_id, country, transaction_type, quantity, reference_type, reference_id, remarks, created_by, holder_id, batch_id)
    values (v_prod, v_country, 'Transfer', -v_qty, 'STOCK_ISSUE', v_id, 'Issued to salesman ' || v_num, p_actor, null, v_batch),
           (v_prod, v_country, 'Transfer',  v_qty, 'STOCK_ISSUE', v_id, 'Received from store ' || v_num, p_actor, p_salesperson, v_batch);
  end loop;
  return v_id;
end $$;

create or replace function public.store_request_return(p_actor uuid, p_salesperson uuid, p_items jsonb, p_notes text)
returns uuid language plpgsql security definer set search_path to '' as $$
declare
  v_country text; v_role text; v_id uuid := gen_random_uuid(); v_num text; it jsonb; v_batch uuid; v_qty integer; b record; v_pending integer;
begin
  select country::text, role into v_country, v_role from public.profiles where id = p_salesperson and is_active;
  if v_country is null or v_role <> 'salesperson' then raise exception 'Unknown salesman'; end if;
  if p_actor <> p_salesperson then perform public.store_actor_country(p_actor); end if;
  v_num := 'SRT-' || case when v_country = 'Oman' then 'OM' else 'AE' end || '-' || lpad(nextval('public.store_return_seq')::text, 4, '0');
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'Add at least one line'; end if;
  insert into public.stock_returns (id, return_number, country, salesperson_id, requested_by, notes) values (v_id, v_num, v_country, p_salesperson, p_actor, nullif(trim(p_notes),''));
  for it in select * from jsonb_array_elements(p_items) loop
    v_batch := (it->>'batch_id')::uuid; v_qty := (it->>'quantity')::integer;
    if v_qty is null or v_qty <= 0 then raise exception 'Quantity must be positive'; end if;
    select id, product_id, batch_no into b from public.product_batches where id = v_batch;
    if b.id is null then raise exception 'Unknown batch'; end if;
    perform pg_advisory_xact_lock(hashtext('store_batch_' || v_batch::text));
    select coalesce(sum(i.quantity_requested),0) into v_pending from public.stock_return_items i
      join public.stock_returns r on r.id = i.return_id
      where r.salesperson_id = p_salesperson and r.status = 'Pending' and i.batch_id = v_batch and r.id <> v_id;
    if public.store_qty(v_batch, p_salesperson) - v_pending < v_qty then
      raise exception 'Not enough of batch % in custody (free: %)', b.batch_no, public.store_qty(v_batch, p_salesperson) - v_pending;
    end if;
    insert into public.stock_return_items (return_id, product_id, batch_id, quantity_requested) values (v_id, b.product_id, v_batch, v_qty);
  end loop;
  return v_id;
end $$;

-- p_lines: [{item_id, quantity_received, condition}] ; p_approve false = reject
create or replace function public.store_resolve_return(p_actor uuid, p_return uuid, p_approve boolean, p_lines jsonb, p_reason text)
returns void language plpgsql security definer set search_path to '' as $$
declare
  v_country text := public.store_actor_country(p_actor);
  r record; li jsonb; i record; v_recv integer; v_cond text;
begin
  select * into r from public.stock_returns where id = p_return for update;
  if r.id is null or r.country <> v_country then raise exception 'Return not found'; end if;
  if r.status <> 'Pending' then raise exception 'This return was already %', lower(r.status); end if;
  if not p_approve then
    update public.stock_returns set status = 'Rejected', reject_reason = nullif(trim(p_reason),''), confirmed_by = p_actor, confirmed_at = now() where id = p_return;
    return;
  end if;
  for i in select * from public.stock_return_items where return_id = p_return loop
    v_recv := i.quantity_requested; v_cond := 'Good';
    if p_lines is not null then
      select l into li from jsonb_array_elements(p_lines) l where (l->>'item_id')::uuid = i.id limit 1;
      if li is not null then
        v_recv := coalesce((li->>'quantity_received')::integer, i.quantity_requested);
        v_cond := coalesce(nullif(li->>'condition',''), 'Good');
      end if;
    end if;
    if v_recv < 0 or v_recv > i.quantity_requested then raise exception 'Received quantity cannot exceed what was sent back'; end if;
    perform pg_advisory_xact_lock(hashtext('store_batch_' || i.batch_id::text));
    if public.store_qty(i.batch_id, r.salesperson_id) < v_recv then raise exception 'Custody no longer holds that quantity'; end if;
    update public.stock_return_items set quantity_received = v_recv, condition = v_cond where id = i.id;
    if v_recv > 0 then
      insert into public.inventory_transactions (product_id, country, transaction_type, quantity, reference_type, reference_id, remarks, created_by, holder_id, batch_id)
      values (i.product_id, v_country, case when v_cond = 'Good' then 'Transfer' else 'Damage' end, -v_recv, 'STOCK_RETURN', p_return,
              'Returned to store ' || r.return_number || ' (' || v_cond || ')', p_actor, r.salesperson_id, i.batch_id);
      if v_cond = 'Good' then
        insert into public.inventory_transactions (product_id, country, transaction_type, quantity, reference_type, reference_id, remarks, created_by, holder_id, batch_id)
        values (i.product_id, v_country, 'Transfer', v_recv, 'STOCK_RETURN', p_return, 'Received from salesman ' || r.return_number, p_actor, null, i.batch_id);
      end if;
    end if;
  end loop;
  update public.stock_returns set status = 'Confirmed', confirmed_by = p_actor, confirmed_at = now() where id = p_return;
end $$;

revoke all on function public.store_actor_country(uuid), public.store_qty(uuid, uuid),
  public.store_receive_stock(uuid, jsonb, text, text, text, date),
  public.store_issue_stock(uuid, uuid, jsonb, text),
  public.store_request_return(uuid, uuid, jsonb, text),
  public.store_resolve_return(uuid, uuid, boolean, jsonb, text) from public, anon, authenticated;
grant execute on function public.store_actor_country(uuid), public.store_qty(uuid, uuid),
  public.store_receive_stock(uuid, jsonb, text, text, text, date),
  public.store_issue_stock(uuid, uuid, jsonb, text),
  public.store_request_return(uuid, uuid, jsonb, text),
  public.store_resolve_return(uuid, uuid, boolean, jsonb, text) to service_role;
