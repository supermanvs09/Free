-- Neelaryan table service: the "Your bill" screen from the table.
--   * guests may switch between UPI, card and cash, and add a tip, until anything is paid or claimed
--   * tips are stored apart from the order total, so sales, offers, food cost and profit never include them;
--     the money received (cash drawer, UPI, card) does include them
--   * Wi-Fi name and password for the "Free Wi-Fi" card while guests wait

alter table public.cafe_settings
  add column wifi_name text check (wifi_name is null or char_length(wifi_name) between 1 and 40),
  add column wifi_password text check (wifi_password is null or char_length(wifi_password) between 1 and 63);
grant update (wifi_name, wifi_password) on public.cafe_settings to authenticated;

alter table public.orders
  add column tip integer not null default 0 check (tip >= 0 and tip <= 5000);

create or replace function private.orders_guard()
returns trigger
language plpgsql security invoker set search_path = ''
as $$
declare
  v_role public.staff_role := private.current_staff_role();
  v_customer boolean := coalesce(current_setting('bite.actor', true), '') = 'customer';
  v_trusted boolean := current_user in ('postgres', 'supabase_admin', 'service_role');
begin
  if v_role is null and not v_customer and not v_trusted then
    raise exception using errcode = '42501', message = 'not_allowed';
  end if;

  -- Fields fixed at creation.
  if new.id <> old.id or new.order_no <> old.order_no or new.access_hash <> old.access_hash
     or new.track_key <> old.track_key or new.client_request_id <> old.client_request_id
     or new.customer_name <> old.customer_name or new.customer_phone <> old.customer_phone
     or new.table_label is distinct from old.table_label
     or new.total <> old.total or new.item_count <> old.item_count or new.created_at <> old.created_at then
    raise exception using errcode = '42501', message = 'immutable_column';
  end if;

  if new.customer_reported_paid_at is distinct from old.customer_reported_paid_at and not (v_customer or v_trusted) then
    raise exception using errcode = '42501', message = 'immutable_column';
  end if;

  -- Status transitions.
  if new.status is distinct from old.status then
    if not (
         (old.status = 'placed' and new.status in ('preparing', 'cancelled'))
      or (old.status = 'preparing' and new.status in ('ready', 'cancelled'))
      or (old.status = 'ready' and new.status in ('completed', 'cancelled'))
    ) then
      raise exception using errcode = 'P0001', message = 'invalid_transition',
        detail = format('%s -> %s', old.status, new.status);
    end if;

    if v_customer and not (old.status = 'placed' and new.status = 'cancelled') then
      raise exception using errcode = '42501', message = 'not_allowed';
    end if;

    case new.status
      when 'preparing' then new.preparing_at := now();
      when 'ready' then new.ready_at := now();
      when 'completed' then new.completed_at := now();
      when 'cancelled' then
        new.cancelled_at := now();
        new.cancelled_by := case when v_customer then 'customer' else 'staff' end;
        new.cancel_reason := private.clean_text(new.cancel_reason);
        if new.cancelled_by = 'staff' and new.cancel_reason is null then
          raise exception using errcode = 'P0001', message = 'cancel_reason_required';
        end if;
      else null;
    end case;
  elsif new.cancel_reason is distinct from old.cancel_reason then
    raise exception using errcode = '42501', message = 'immutable_column';
  end if;

  -- How the guest will pay, and their tip, can change only while nothing has been paid or claimed.
  if new.payment_method <> old.payment_method or new.tip <> old.tip then
    if old.status = 'cancelled' or old.payment_status <> 'unpaid' or new.payment_status <> 'unpaid' then
      raise exception using errcode = 'P0001', message = 'payment_locked';
    end if;
    if new.payment_method <> old.payment_method and old.customer_reported_paid_at is not null then
      raise exception using errcode = 'P0001', message = 'payment_locked';
    end if;
  end if;

  -- Payment transitions.
  if new.payment_status is distinct from old.payment_status then
    if v_customer then
      raise exception using errcode = '42501', message = 'not_allowed';
    end if;
    if old.status = 'cancelled' then
      raise exception using errcode = 'P0001', message = 'order_cancelled';
    end if;
    if new.payment_status = 'paid' then
      new.paid_at := now();
      new.paid_by := (select auth.uid());
      new.payment_reference := private.clean_text(new.payment_reference);
    else
      if not (v_role = 'owner' or v_trusted) then
        raise exception using errcode = '42501', message = 'owner_only';
      end if;
      new.paid_at := null;
      new.paid_by := null;
      new.payment_reference := null;
    end if;
  elsif new.payment_reference is distinct from old.payment_reference then
    if new.payment_status <> 'paid' then
      raise exception using errcode = 'P0001', message = 'reference_requires_paid';
    end if;
    new.payment_reference := private.clean_text(new.payment_reference);
  end if;

  if new.paid_by is distinct from old.paid_by and new.payment_status = old.payment_status and not v_trusted then
    raise exception using errcode = '42501', message = 'immutable_column';
  end if;

  if new.status = 'completed' and new.payment_status <> 'paid' then
    raise exception using errcode = 'P0001', message = 'payment_required';
  end if;

  new.updated_at := now();
  return new;
end
$$;

create or replace function private.order_json(p_order public.orders)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'id', p_order.id,
    'order_no', p_order.order_no,
    'customer_name', p_order.customer_name,
    'phone_last4', right(p_order.customer_phone, 4),
    'table_label', p_order.table_label,
    'status', p_order.status,
    'payment_method', p_order.payment_method,
    'payment_status', p_order.payment_status,
    'customer_reported_paid_at', p_order.customer_reported_paid_at,
    'total', p_order.total,
    'tip', p_order.tip,
    'item_count', p_order.item_count,
    'cancel_reason', p_order.cancel_reason,
    'cancelled_by', p_order.cancelled_by,
    'track_key', p_order.track_key,
    'scheduled_for', p_order.scheduled_for,
    'created_at', p_order.created_at,
    'updated_at', p_order.updated_at,
    'preparing_at', p_order.preparing_at,
    'ready_at', p_order.ready_at,
    'completed_at', p_order.completed_at,
    'cancelled_at', p_order.cancelled_at,
    'paid_at', p_order.paid_at,
    'feedback', (select jsonb_build_object('rating', f.rating, 'comment', f.comment)
                 from public.order_feedback f where f.order_id = p_order.id),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
               'menu_item_id', i.menu_item_id, 'name', i.name, 'base_price', i.base_price, 'addons', i.addons,
               'discount', i.discount, 'offer_title', i.offer_title,
               'unit_price', i.unit_price, 'quantity', i.quantity,
               'line_total', i.line_total, 'note', i.note) order by i.name, i.id)
      from public.order_items i where i.order_id = p_order.id), '[]'::jsonb)
  )
$$;

-- Guests change how they'll pay and their tip from "Your bill".
create function public.update_my_bill(p_order_id uuid, p_access_token text, p_payment_method public.payment_method, p_tip integer)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_order public.orders := private.order_for_customer(p_order_id, p_access_token);
  v_settings public.cafe_settings;
begin
  if p_payment_method is null then
    raise exception using errcode = '22023', message = 'invalid_payment_method';
  end if;
  -- Up to the order total (and never more than ₹5,000), in whole rupees.
  if p_tip is null or p_tip < 0 or p_tip > least(5000, greatest(v_order.total, 50)) then
    raise exception using errcode = '22023', message = 'invalid_tip';
  end if;
  if v_order.status = 'cancelled' or v_order.payment_status <> 'unpaid'
     or (p_payment_method <> v_order.payment_method and v_order.customer_reported_paid_at is not null) then
    raise exception using errcode = 'P0001', message = 'payment_locked';
  end if;
  select * into v_settings from public.cafe_settings where id;
  if p_payment_method = 'upi' and v_settings.upi_id is null then
    raise exception using errcode = 'P0001', message = 'upi_unavailable';
  end if;
  if p_payment_method = v_order.payment_method and p_tip = v_order.tip then
    return private.order_json(v_order);
  end if;
  perform set_config('bite.actor', 'customer', true);
  update public.orders set payment_method = p_payment_method, tip = p_tip
  where id = v_order.id and payment_status = 'unpaid'
  returning * into v_order;
  perform set_config('bite.actor', '', true);
  if not found then
    raise exception using errcode = 'P0001', message = 'payment_locked';
  end if;
  return private.order_json(v_order);
end
$$;
revoke all on function public.update_my_bill(uuid, text, public.payment_method, integer) from public;
grant execute on function public.update_my_bill(uuid, text, public.payment_method, integer) to anon, authenticated;

-- Sales reports: card joins cash and UPI; tips are reported on their own and never counted as sales.
--   sales = cash collected + UPI confirmed + card collected + outstanding (always)
create or replace function public.sales_summary(p_from date, p_to date)
returns jsonb
language plpgsql stable security invoker set search_path = ''
as $$
declare
  v_result jsonb;
begin
  if not private.is_owner() then
    raise exception using errcode = '42501', message = 'owner_only';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 92 then
    raise exception using errcode = '22023', message = 'invalid_range';
  end if;

  with o as (
    select * from public.orders
    where created_at >= (p_from::timestamp at time zone 'Asia/Kolkata')
      and created_at < ((p_to + 1)::timestamp at time zone 'Asia/Kolkata')
  ),
  live as (select * from o where status <> 'cancelled')
  select jsonb_build_object(
    'from', p_from,
    'to', p_to,
    'orders', (select count(*) from live),
    'items_sold', (select coalesce(sum(item_count), 0) from live),
    'sales', (select coalesce(sum(total), 0) from live),
    'average_order_value', (select coalesce(round(avg(total)), 0) from live),
    'cash_collected', (select coalesce(sum(total), 0) from live where payment_method = 'cash' and payment_status = 'paid'),
    'upi_confirmed', (select coalesce(sum(total), 0) from live where payment_method = 'upi' and payment_status = 'paid'),
    'card_collected', (select coalesce(sum(total), 0) from live where payment_method = 'card' and payment_status = 'paid'),
    'outstanding_cash', (select coalesce(sum(total), 0) from live where payment_method = 'cash' and payment_status = 'unpaid'),
    'outstanding_upi', (select coalesce(sum(total), 0) from live where payment_method = 'upi' and payment_status = 'unpaid'),
    'outstanding_card', (select coalesce(sum(total), 0) from live where payment_method = 'card' and payment_status = 'unpaid'),
    'tips_collected', (select coalesce(sum(tip), 0) from live where payment_status = 'paid'),
    'upi_awaiting_verification', (select count(*) from live where payment_method = 'upi' and payment_status = 'unpaid' and customer_reported_paid_at is not null),
    'open_orders', (select count(*) from live where status in ('placed', 'preparing', 'ready')),
    'completed_orders', (select count(*) from live where status = 'completed'),
    'cancelled_orders', (select count(*) from o where status = 'cancelled'),
    'cancelled_value', (select coalesce(sum(total), 0) from o where status = 'cancelled'),
    'refunds_due', (select coalesce(sum(total), 0) from o where status = 'cancelled' and payment_status = 'paid'),
    'refunds_due_count', (select count(*) from o where status = 'cancelled' and payment_status = 'paid'),
    'top_items', coalesce((
      select jsonb_agg(t order by t.quantity desc, t.sales desc, t.name)
      from (
        select i.name, sum(i.quantity)::integer as quantity, sum(i.line_total)::integer as sales
        from public.order_items i join live on live.id = i.order_id
        group by i.name
        order by sum(i.quantity) desc, sum(i.line_total) desc, i.name
        limit 10
      ) t), '[]'::jsonb),
    'by_day', coalesce((
      select jsonb_agg(d order by d.day)
      from (
        select (created_at at time zone 'Asia/Kolkata')::date as day,
               count(*)::integer as orders, sum(total)::integer as sales
        from live group by 1
      ) d), '[]'::jsonb),
    'by_hour', coalesce((
      select jsonb_agg(h order by h.hour)
      from (
        select extract(hour from created_at at time zone 'Asia/Kolkata')::integer as hour,
               count(*)::integer as orders, sum(total)::integer as sales
        from live group by 1
      ) h), '[]'::jsonb)
  ) into v_result;

  return v_result;
end
$$;

-- Close the day: money received includes tips (they are in the drawer / bank too).
create or replace function private.day_figures(p_day date)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  with b as (
    select p_day::timestamp at time zone 'Asia/Kolkata' as s, (p_day + 1)::timestamp at time zone 'Asia/Kolkata' as e
  )
  select jsonb_build_object(
    'cash_received', (select coalesce(sum(o.total + o.tip), 0) from public.orders o, b
                      where o.payment_method = 'cash' and o.paid_at >= b.s and o.paid_at < b.e),
    'cash_orders', (select count(*) from public.orders o, b
                    where o.payment_method = 'cash' and o.paid_at >= b.s and o.paid_at < b.e),
    'upi_received', (select coalesce(sum(o.total + o.tip), 0) from public.orders o, b
                      where o.payment_method = 'upi' and o.paid_at >= b.s and o.paid_at < b.e),
    'upi_orders', (select count(*) from public.orders o, b
                   where o.payment_method = 'upi' and o.paid_at >= b.s and o.paid_at < b.e),
    'card_received', (select coalesce(sum(o.total + o.tip), 0) from public.orders o, b
                      where o.payment_method = 'card' and o.paid_at >= b.s and o.paid_at < b.e),
    'card_orders', (select count(*) from public.orders o, b
                    where o.payment_method = 'card' and o.paid_at >= b.s and o.paid_at < b.e),
    'tips_received', (select coalesce(sum(o.tip), 0) from public.orders o, b
                      where o.paid_at >= b.s and o.paid_at < b.e),
    'cash_tips', (select coalesce(sum(o.tip), 0) from public.orders o, b
                  where o.payment_method = 'cash' and o.paid_at >= b.s and o.paid_at < b.e),
    'cash_refunds_due', (select coalesce(sum(o.total), 0) from public.orders o, b
                         where o.payment_method = 'cash' and o.status = 'cancelled' and o.payment_status = 'paid'
                           and o.cancelled_at >= b.s and o.cancelled_at < b.e),
    'unpaid_orders', (select count(*) from public.orders o, b
                      where o.status <> 'cancelled' and o.payment_status = 'unpaid' and o.created_at >= b.s and o.created_at < b.e),
    'unpaid_total', (select coalesce(sum(o.total), 0) from public.orders o, b
                     where o.status <> 'cancelled' and o.payment_status = 'unpaid' and o.created_at >= b.s and o.created_at < b.e),
    'open_orders', (select count(*) from public.orders o, b
                    where o.status in ('placed', 'preparing', 'ready') and o.created_at >= b.s and o.created_at < b.e),
    'expenses', (select coalesce(sum(x.amount), 0) from public.expenses x where x.spent_on = p_day)
  )
$$;
