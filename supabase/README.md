# supabase

서버 코드를 두는 폴더다.

| 경로 | 내용 |
| --- | --- |
| `functions/<이름>/` | Edge Function. 동작과 배포 방법은 각 폴더의 `README.md`에 적는다 |
| `sql/` | Supabase SQL Editor에서 실행하는 SQL |
| `config.toml` | 함수 설정 |

## 공통

- 함수는 Deno에서 실행한다. 그래서 `functions/`는 앱의 타입 검사와 린트에서 제외한다.
- 두 함수는 호출한 쪽을 코드에서 확인한다. 배포할 때 **Verify JWT를 끈다**.
- `SUPABASE_URL`과 `SUPABASE_SECRET_KEYS`는 Supabase가 넣어 주므로 따로 설정하지 않는다.
- 비밀값은 Edge Functions → Secrets에만 넣고 저장소에 올리지 않는다.
