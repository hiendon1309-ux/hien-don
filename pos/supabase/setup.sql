-- Anh Khoa POS – cài đặt máy chủ đồng bộ trên Supabase.
-- Dán toàn bộ file này vào Supabase → SQL Editor → Run. Chạy lại nhiều lần cũng không sao.

create table if not exists public.ak_records (
  store      uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  kind       text        not null,
  id         text        not null,
  data       jsonb,
  deleted    boolean     not null default false,
  device     text,
  rev        bigint      not null default 0,
  updated_at timestamptz not null default now(),
  primary key (store, kind, id)
);

create sequence if not exists public.ak_rev_seq;
create index if not exists ak_records_store_rev on public.ak_records (store, rev);

-- Mỗi lần ghi: đánh số thứ tự mới (rev) để các máy biết cần tải gì,
-- và luôn gán dòng cho đúng tài khoản đang đăng nhập.
create or replace function public.ak_bump() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.store := auth.uid();
  new.rev := nextval('public.ak_rev_seq');
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists ak_bump on public.ak_records;
create trigger ak_bump before insert or update on public.ak_records
  for each row execute function public.ak_bump();

-- Bảo mật: mỗi tài khoản cửa hàng chỉ đọc / ghi được dữ liệu của chính mình.
alter table public.ak_records enable row level security;
drop policy if exists ak_select on public.ak_records;
drop policy if exists ak_insert on public.ak_records;
drop policy if exists ak_update on public.ak_records;
create policy ak_select on public.ak_records for select to authenticated using (store = auth.uid());
create policy ak_insert on public.ak_records for insert to authenticated with check (store = auth.uid());
create policy ak_update on public.ak_records for update to authenticated using (store = auth.uid()) with check (store = auth.uid());
-- Không cho xóa dòng: xóa được ghi lại bằng cờ deleted để các máy khác cũng biết.

grant select, insert, update on public.ak_records to authenticated;
grant usage on sequence public.ak_rev_seq to authenticated;
revoke all on public.ak_records from anon;
