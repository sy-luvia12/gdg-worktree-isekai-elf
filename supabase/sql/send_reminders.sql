-- 오늘 알림을 보낼 사용자를 고르고 reminder_logs 에 적는다 (API 3.8).
-- send-reminders 함수만 부른다. SQL Editor 에서 한 번 실행한다. 다시 실행해도 된다.
--
-- 대상: notify_enabled 이고 등록한 기기가 있으며, 오늘(KST) 돌볼 식물이 있는데
--       오늘 알림 기록이 아직 하나도 없는 사용자 (하루 한 건).
begin;

create or replace function public.claim_due_reminders(
  p_today date default (now() at time zone 'Asia/Seoul')::date
)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$
  with due as (
    select p.user_id, s.user_plant_id, p.nickname, k.kind, k.due_on
    from public.user_plant_status s
    join public.user_plants p on p.id = s.user_plant_id
    join public.profiles pr on pr.id = p.user_id
    cross join lateral (values
      ('water'::public.care_kind, s.next_water_on),
      ('nutrient'::public.care_kind, s.next_nutrient_on),
      ('repot'::public.care_kind, s.next_repot_on)
    ) as k(kind, due_on)
    where pr.notify_enabled
      and k.due_on = p_today
      and exists (select 1 from public.push_tokens t where t.user_id = p.user_id)
      and not exists (
        select 1
        from public.reminder_logs r
        join public.user_plants o on o.id = r.user_plant_id
        where o.user_id = p.user_id and r.due_on = p_today
      )
  ),
  claimed as (
    insert into public.reminder_logs (user_plant_id, kind, due_on, sent_at)
    select user_plant_id, kind, due_on, now() from due
    on conflict do nothing
    returning user_plant_id, kind
  ),
  per_plant as (
    select d.user_id, d.user_plant_id, d.nickname, jsonb_agg(c.kind order by c.kind) as kinds
    from claimed c
    join due d on d.user_plant_id = c.user_plant_id and d.kind = c.kind
    group by d.user_id, d.user_plant_id, d.nickname
  ),
  per_user as (
    select user_id,
      jsonb_agg(user_plant_id order by nickname, user_plant_id) as user_plant_ids,
      jsonb_agg(jsonb_build_object('nickname', nickname, 'kinds', kinds) order by nickname, user_plant_id) as plants
    from per_plant
    group by user_id
  )
  select jsonb_build_object(
    'due_on', p_today,
    'users', coalesce(jsonb_agg(jsonb_build_object(
      'user_id', u.user_id,
      'user_plant_ids', u.user_plant_ids,
      'plants', u.plants,
      'tokens', (select jsonb_agg(t.token) from public.push_tokens t where t.user_id = u.user_id)
    )), '[]'::jsonb)
  )
  from per_user u;
$$;

revoke execute on function public.claim_due_reminders(date) from public, anon, authenticated;
grant execute on function public.claim_due_reminders(date) to service_role;

commit;
