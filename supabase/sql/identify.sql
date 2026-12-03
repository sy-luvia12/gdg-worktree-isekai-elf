-- identify 함수(service_role)가 쓰는 권한. 배포 전에 SQL Editor 에서 실행한다. 다시 실행해도 같다.
grant select, insert on public.plant_species to service_role;
grant select, insert, update, delete on public.identifications to service_role;
grant select on public.discoveries, public.taxon_groups to service_role;
-- plant_species 에 넣을 때 트리거가 character_id 를 채우면서 호출한다
grant execute on function public.lookup_character_id(text, text) to service_role;

-- 확인: ready 가 true 여야 한다.
select
  has_table_privilege('service_role', 'public.plant_species', 'insert')
  and has_table_privilege('service_role', 'public.identifications', 'delete')
  and has_table_privilege('service_role', 'public.taxon_groups', 'select')
  and has_function_privilege('service_role', 'public.lookup_character_id(text, text)', 'execute') as ready;
