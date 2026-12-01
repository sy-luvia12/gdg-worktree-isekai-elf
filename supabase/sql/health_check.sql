-- health-check 함수(service_role)가 쓰는 권한. 배포 전에 SQL Editor 에서 실행한다. 다시 실행해도 같다.
grant select on public.user_plants, public.care_logs to service_role;
grant select, insert on public.health_checks to service_role;

-- 확인: ready 가 true 여야 한다.
select
  has_table_privilege('service_role', 'public.user_plants', 'select')
  and has_table_privilege('service_role', 'public.care_logs', 'select')
  and has_table_privilege('service_role', 'public.health_checks', 'insert') as ready;
