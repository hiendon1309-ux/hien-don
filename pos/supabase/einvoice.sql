-- Hóa đơn điện tử MISA: cấu hình + token của từng cửa hàng.
-- Chỉ hàm máy chủ (service role) đọc/ghi được; phần mềm trên trình duyệt không xem được mật khẩu MISA.
create table if not exists public.ak_einvoice (
  store      uuid primary key references auth.users (id) on delete cascade,
  cfg        jsonb not null default '{}'::jsonb,
  token      text,
  token_at   timestamptz,
  lock_until timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.ak_einvoice enable row level security;
revoke all on public.ak_einvoice from anon, authenticated;
