-- Cơ sở → Căn → Phòng. Chạy bằng ./update.sh

-- ───────────── Cơ sở → Căn → Phòng, một booking chọn nhiều căn/phòng ─────────────
-- units.parent_id null = CĂN; có parent_id = PHÒNG trong căn. Căn "active" = cho thuê nguyên căn; phòng "active" = cho thuê lẻ.
alter table units add column if not exists parent_id uuid references units(id) on delete cascade;
create index if not exists units_parent_idx on units (parent_id);

-- Dữ liệu cũ: cơ sở bán theo phòng -> gom phòng vào một căn mặc định "Căn chính" (không bán nguyên căn).
-- Cơ sở nguyên căn: mỗi đơn vị hiện có đã là một căn.
do $$
declare p record; house uuid;
begin
  for p in select id, name from properties pr where rental_mode = 'room'
             and exists (select 1 from units u where u.property_id = pr.id)
             and not exists (select 1 from units u where u.property_id = pr.id and u.parent_id is not null)
  loop
    insert into units(property_id, name, capacity, active, created_at)
    select p.id, 'Căn chính', greatest(1, sum(capacity))::int, false, min(created_at) from units where property_id = p.id
    returning id into house;
    update units set parent_id = house where property_id = p.id and id <> house;
  end loop;
end $$;

create or replace function check_unit_parent() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.parent_id is not null and not exists (
       select 1 from units where id = new.parent_id and parent_id is null and property_id = new.property_id) then
    raise exception 'Phòng phải thuộc một căn của cùng cơ sở.';
  end if;
  return new;
end $$;
drop trigger if exists units_parent_check on units;
create trigger units_parent_check before insert or update of parent_id, property_id on units
  for each row execute function check_unit_parent();

-- Một booking: unit_id là mục đầu tiên, extra_unit_ids là các căn/phòng chọn thêm (cùng cơ sở).
alter table bookings add column if not exists extra_unit_ids uuid[] not null default '{}';

-- Các "chỗ" mà booking đang chiếm: đặt nguyên căn chiếm căn và mọi phòng trong căn; đặt phòng chỉ chiếm phòng đó.
-- Ràng buộc loại trừ trên bảng này chặn trùng lịch giữa nguyên căn và phòng lẻ (an toàn khi đặt đồng thời).
create table if not exists booking_slots (
  booking_id uuid not null references bookings(id) on delete cascade,
  unit_id uuid not null references units(id) on delete cascade,
  during daterange not null,
  primary key (booking_id, unit_id),
  constraint booking_slots_no_overlap exclude using gist (unit_id with =, during with &&)
);
create index if not exists booking_slots_unit_idx on booking_slots (unit_id);

create or replace function fill_booking_slots(b bookings) returns void
language sql security definer set search_path = public as $$
  insert into booking_slots(booking_id, unit_id, during)
  select b.id, u.id, daterange(b.check_in, b.check_out, '[)') from units u
   where u.id = b.unit_id or u.id = any(b.extra_unit_ids)
      or u.parent_id = b.unit_id or u.parent_id = any(b.extra_unit_ids);
$$;

create or replace function sync_booking_slots() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' and exists (
       select 1 from unnest(new.extra_unit_ids) x
        where not exists (select 1 from units a join units b on a.property_id = b.property_id where a.id = x and b.id = new.unit_id)) then
    raise exception 'Các căn/phòng trong một booking phải cùng cơ sở.';
  end if;
  delete from booking_slots where booking_id = new.id;
  if new.status in ('holding', 'deposit_reported', 'confirmed') then perform fill_booking_slots(new); end if;
  return new;
end $$;
drop trigger if exists bookings_slots on bookings;
create trigger bookings_slots after insert or update on bookings
  for each row execute function sync_booking_slots();

-- Thêm phòng vào căn đang có khách đặt nguyên căn: phòng mới cũng bị chiếm.
create or replace function slot_new_room() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.parent_id is not null then
    insert into booking_slots(booking_id, unit_id, during)
    select b.id, new.id, daterange(b.check_in, b.check_out, '[)') from bookings b
     where b.status in ('holding', 'deposit_reported', 'confirmed') and b.check_out > current_date
       and (b.unit_id = new.parent_id or new.parent_id = any(b.extra_unit_ids))
    on conflict do nothing;
  end if;
  return new;
end $$;
drop trigger if exists units_slot_new_room on units;
create trigger units_slot_new_room after insert on units for each row execute function slot_new_room();

create or replace function keep_booked_unit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- chỉ chặn khi xoá riêng căn/phòng; xoá cả cơ sở thì các ràng buộc khác lo
  if exists (select 1 from bookings where old.id = any(extra_unit_ids)) then
    raise foreign_key_violation using message = 'unit is used by a booking';
  end if;
  return old;
end $$;
drop trigger if exists units_keep_booked on units;
create trigger units_keep_booked before delete on units for each row execute function keep_booked_unit();

delete from booking_slots;
select fill_booking_slots(b) from bookings b where b.status in ('holding', 'deposit_reported', 'confirmed');

alter table booking_slots enable row level security;
drop policy if exists slots_owner on booking_slots;
create policy slots_owner on booking_slots for select using (is_property_owner(unit_property(unit_id)));
grant select on booking_slots to app_user;

create or replace function unit_busy_ranges(p_unit uuid, p_from date, p_to date)
returns table (check_in date, check_out date)
language sql stable security definer set search_path = public as $$
  select distinct lower(s.during), upper(s.during)
  from booking_slots s
  where s.unit_id in (select id from units where id = p_unit or parent_id = p_unit)
    and s.during && daterange(p_from, p_to, '[)')
    and (is_property_owner(unit_property(p_unit)) or is_active_broker(unit_property(p_unit)));
$$;

-- Tên hiển thị: "Căn A", "Căn A – P101"
create or replace function unit_label(p_unit uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(h.name || ' – ', '') || u.name from units u left join units h on h.id = u.parent_id where u.id = p_unit;
$$;
create or replace function booking_label(p_unit uuid, p_extra uuid[]) returns text
language sql stable security definer set search_path = public as $$
  select string_agg(unit_label(x.id), ', ' order by x.n) from unnest(array[p_unit] || p_extra) with ordinality x(id, n);
$$;

revoke all on function fill_booking_slots, unit_label, booking_label from public;
grant execute on function unit_label, booking_label to app_user;

-- Thông báo ghi đủ các căn/phòng của booking
create or replace function advance_booking(p_booking uuid, p_to booking_status, p_note text default null)
returns bookings
language plpgsql security definer set search_path = public as $$
declare
  b bookings;
  old_status booking_status;
  is_owner boolean;
  is_broker boolean;
  prop uuid;
  owner_uid uuid;
  notify_uid uuid;
  ctx text;
begin
  if app_uid() is null then raise exception 'not authenticated'; end if;

  select * into b from bookings where id = p_booking for update;
  if not found then raise exception 'booking not found'; end if;

  old_status := b.status;
  prop := unit_property(b.unit_id);
  is_owner  := is_property_owner(prop);
  is_broker := b.broker_id = app_uid();
  select owner_id into owner_uid from properties where id = prop;

  if not (
    (is_broker and ((old_status = 'quoted'  and p_to in ('holding', 'cancelled'))
                 or (old_status = 'holding' and p_to in ('deposit_reported', 'cancelled'))))
    or (is_owner and old_status in ('holding', 'deposit_reported') and p_to in ('confirmed', 'cancelled'))
    or (is_owner and old_status in ('quoted', 'confirmed') and p_to = 'cancelled')
  ) then
    raise exception 'transition % -> % not allowed', old_status, p_to;
  end if;

  -- Exclusion constraint chặn trùng lịch tại đây (lỗi 23P01)
  update bookings
     set status = p_to,
         hold_expires_at = case when p_to = 'holding' then now() + interval '12 hours'
                                else hold_expires_at end
   where id = p_booking returning * into b;

  insert into booking_events (booking_id, actor_id, from_status, to_status, note)
  values (p_booking, app_uid(), old_status, p_to, p_note);

  notify_uid := case when is_owner then b.broker_id else owner_uid end;
  if notify_uid is not null and notify_uid <> app_uid() then
    select p.name || ' – ' || booking_label(b.unit_id, b.extra_unit_ids) into ctx
      from units u join properties p on p.id = u.property_id where u.id = b.unit_id;
    insert into notifications (user_id, booking_id, message)
    values (notify_uid, p_booking,
            format('%s (%s), nhận phòng %s: %s → %s%s', b.guest_name, ctx, b.check_in,
                   status_label(old_status), status_label(p_to),
                   coalesce(' – ' || nullif(p_note, ''), '')));
  end if;

  return b;
end $$;
-- thêm cột houses cho cơ sở CTV tự quản
alter table broker_properties add column if not exists houses jsonb not null default '[]';
update broker_properties set houses = jsonb_build_array(jsonb_build_object('name', name, 'rooms', to_jsonb(rooms))) where houses = '[]' and cardinality(rooms) > 0;
alter table broker_bookings add column if not exists units text[] not null default '{}';
