# health-check

건강 검진 (API H-1). 반려식물 사진과 돌봄 기록을 진단에 넘기고 결과를 `health_checks`에 저장해 돌려준다. 요청과 응답 형식은 API 문서를 따른다.

| 파일 | 내용 |
| --- | --- |
| `index.ts` | 인증, 내 반려식물과 사진 확인, 하루 한도, 돌봄 기록 모으기, 결과 확인, 저장, 응답 |
| `diagnose.ts` | LLM으로 진단하는 곳. **AI 담당이 채운다** |

사진 경로는 `{user_id}/{파일 이름}.jpg`(`jpeg`)만 받는다. 파일 이름은 영문, 숫자, `-`, `_`만 쓴다.

## 진단 채우기 (AI 담당)

지금 `diagnose`는 에러를 던진다. 그래서 정상 요청도 `HEALTH_CHECK_FAILED`이고 아무것도 저장하지 않는다.

- 입력은 `DiagnosisInput`이다: 사진, 오늘 메모, 마지막 물·영양제·분갈이가 며칠 전인지, 최근 14일 물 횟수와 평균 간격, 최근 4주 메모, 최근 3회 검진.
- 출력은 `Diagnosis`다. 응답 형식은 LLM API의 스키마 강제 기능으로 맞춘다. 원인 코드는 `CAUSE_CODES` 중에서 고른다.
- 식물이 아니거나 흐린 사진은 에러를 던지지 않는다. 1순위 원인을 `unknown`으로 하고 `needs_more_info`에 다시 찍을 사진을 적는다.
- `mimir_message`는 미미르 대사 2~4문장이다.
- 형식이 맞지 않으면 `index.ts`가 저장하지 않고 `HEALTH_CHECK_FAILED`로 답한다.
- `confidence`는 채우지 않는다. 1순위 원인의 확신도를 `index.ts`가 넣는다.
- LLM API 키는 Edge Functions → Secrets에 두고 `Deno.env.get`으로 읽는다. 모델 이름은 `model`에 넣는다.
- `note`는 앞 500자만 넘어온다.

## 한도

- 사용자당 하루(한국 시간) 5번이다. Secrets의 `HEALTH_CHECK_DAILY_LIMIT`로 바꾼다.
- 오늘 저장한 검진 수로 센다. `unknown` 결과도 세고, 에러는 세지 않는다.
- 동시에 온 요청은 같은 함수 인스턴스 안에서만 함께 센다. 여러 인스턴스로 나뉘면 한도를 넘길 수 있다.

## 배포

`diagnose.ts`를 채운 뒤에 의미가 있다.

1. SQL Editor에서 `supabase/sql/health_check.sql`을 실행한다. 결과의 `ready`가 `true`여야 한다.
2. Edge Functions → Secrets에 LLM API 키를 넣는다. 저장소에는 올리지 않는다.
3. `health-check` 함수를 만들고 `index.ts`와 `diagnose.ts`를 같은 이름으로 넣는다. **Verify JWT를 끈다**.
