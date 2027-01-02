-- Push သော့နဲ့ database trigger ရဲ့ လျှို့ဝှက်စာသား။ Website ကနေ ဖတ်လို့မရဘူး၊ notify function ကပဲ ဖတ်တယ်။
create table if not exists public.push_keys (
  id int primary key default 1 check (id = 1),
  public_key text, private_jwk jsonb, hook_secret text not null
);
alter table public.push_keys enable row level security;
revoke all on public.push_keys from anon, authenticated;
grant select, update on public.push_keys to service_role;
grant select, delete on public.push_subs to service_role;
-- call_notify ထဲမှာ ရှိပြီးသား လျှို့ဝှက်စာသားကို ယူတယ်
insert into public.push_keys (hook_secret)
  select substring(prosrc from '''x-webhook-secret'',\s*''([^'']+)''') from pg_proc
  where oid = 'public.call_notify(jsonb)'::regprocedure
  on conflict (id) do nothing;
-- Website ဖွင့်ထားတဲ့သူတွေဆီ Rate အသစ် ချက်ချင်းရောက်ဖို့
alter publication supabase_realtime add table public.rates;
