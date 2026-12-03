# send-reminders

돌봄 알림 발송 (API 3.8). 매일 09:00 KST에 `pg_cron`이 호출한다.

## 배포

1. SQL Editor에서 `supabase/sql/send_reminders.sql`을 실행한다.
2. Edge Functions에서 `send-reminders`를 만들고 `index.ts`를 넣는다. **Verify JWT를 끈다**.
3. `supabase/sql/send_reminders_schedule.sql`의 `<프로젝트 URL>`을 바꿔 실행한다.
4. 3번 결과로 나온 값을 Edge Functions → Secrets에 `CRON_SECRET`으로 넣는다.

## 동작

- `x-cron-secret` 헤더가 `CRON_SECRET`과 같아야 실행한다. 아니면 401이다.
- DB 함수 `claim_due_reminders`가 대상을 고르면서 `reminder_logs`에 먼저 적는다. 겹쳐 실행해도 두 번 보내지 않는다.
- 사용자당 하루 한 건이다.
- 제목은 `미미르`, 내용은 하게체다. 한 그루면 별명과 할 일을, 여러 그루면 한 그루 이름과 나머지 수를 말한다. 별명과 할 일은 `claim_due_reminders`가 `plants`로 넘기므로 문구를 바꿀 때는 SQL을 먼저 실행한다.
- 요청이 429나 5xx로 실패하면 두 번 더 시도한다.
- 한 기기에도 보내지 못한 사용자는 기록을 지운다. 다시 실행하면 보낸다.
- 응답은 `{ due_on, users, sent, failed, dead_tokens }`다. 기록이나 토큰 정리에 실패하면 상태 코드가 500이다.

## 남은 한계

- 만료 토큰은 발송 응답(ticket)이 `DeviceNotRegistered`일 때만 지운다. 나중에 확인하는 receipt는 조회하지 않는다.
- 대상을 기록한 뒤 발송 전에 함수가 중단되면 그날 알림은 빠진다.
