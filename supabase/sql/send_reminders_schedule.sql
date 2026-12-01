-- send-reminders 를 매일 09:00 KST 에 호출한다.
-- 순서: send_reminders.sql 실행, 함수 배포, 이 파일 실행.
-- 아래 <프로젝트 URL> 을 바꾼 뒤 SQL Editor 에서 실행한다. 다시 실행해도 된다.

create extension if not exists pg_cron;
create extension if not exists pg_net;

select vault.create_secret('<프로젝트 URL>', 'project_url')
where not exists (select 1 from vault.secrets where name = 'project_url');

-- 호출을 확인하는 비밀값. 여기서 만들고, 같은 값을 Edge Function secrets 의 CRON_SECRET 에 넣는다.
select vault.create_secret(
  replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 'cron_secret')
where not exists (select 1 from vault.secrets where name = 'cron_secret');

-- pg_cron 은 UTC 기준이다. 00:00 UTC = 09:00 KST.
select cron.schedule(
  'send-reminders',
  '0 0 * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url')
      || '/functions/v1/send-reminders',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret',
      (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
  $$
);

-- CRON_SECRET 에 넣을 값. 채팅이나 저장소에 붙이지 않는다.
select decrypted_secret as cron_secret from vault.decrypted_secrets where name = 'cron_secret';
