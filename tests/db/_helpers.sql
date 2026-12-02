-- Tiny assertion helpers for SQL tests (no pgTAP dependency).
create schema tests;
grant usage on schema tests to anon, authenticated;

create function tests.ok(cond boolean, description text) returns void language plpgsql as $$
begin
  if cond is distinct from true then
    raise exception 'FAIL: %', description;
  end if;
  raise notice 'ok - %', description;
end $$;

-- Expect a statement to fail. Runs it in a subtransaction so the test can continue.
create function tests.throws(stmt text, description text) returns void language plpgsql as $$
begin
  begin
    execute stmt;
  exception when others then
    raise notice 'ok - % (%)', description, sqlerrm;
    return;
  end;
  raise exception 'FAIL: % (statement succeeded: %)', description, stmt;
end $$;

-- Expect a statement to succeed.
create function tests.lives(stmt text, description text) returns void language plpgsql as $$
begin
  execute stmt;
  raise notice 'ok - %', description;
exception when others then
  raise exception 'FAIL: % (%)', description, sqlerrm;
end $$;

grant execute on all functions in schema tests to anon, authenticated;

-- Paid-plan gating is dormant at the free launch; tests that cover the gating switch it on and off again.
create function tests.paywall(p_on boolean) returns void language sql as $$
  update public.entitlements e set limit_value = v.lim
  from public.plans p, (values
    ('daily_likes', 25, 100), ('super_likes', 1, 3), ('see_likes', 0, null), ('advanced_filters', 0, null),
    ('undo', 0, null), ('incognito', 0, null), ('note_with_like', 0, null)) as t(k, paid, launch),
    lateral (select case when p_on then t.paid else t.launch end as lim) v
  where e.plan_id = p.id and p.code = 'free' and e.feature_key = t.k;
$$;
