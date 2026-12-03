# health-check

건강 검진 (API H-1). 반려식물 사진과 돌봄 기록을 진단에 넘기고 결과를 `health_checks`에 저장해 돌려준다. 요청과 응답 형식은 API 문서를 따른다.

| 파일 | 내용 |
| --- | --- |
| `index.ts` | 인증, 내 반려식물과 등록된 종, 사진 확인, 하루 한도, 돌봄 기록 모으기, 결과 확인, 저장, 응답 |
| `diagnose.ts` | Claude Sonnet 5.5로 진단하는 곳 (AI 담당) |

사진 경로는 `{user_id}/{파일 이름}.jpg`(`jpeg`)만 받는다. 파일 이름은 영문, 숫자, `-`, `_`만 쓴다.

## 진단 (`diagnose.ts`)

- 모델은 Claude Sonnet 5.5(`claude-sonnet-5-5`)이고 추론 강도는 `low`다. Sonnet이 안전 문제로 거절하면 API가 같은 요청을 대체 모델로 다시 돌린다(`fallbacks: "default"`). 실제로 답한 모델이 `model`에 남는다.
- 입력은 `DiagnosisInput`이다: 사진, 등록된 종(한국어 이름과 학명, 없으면 `null`), 오늘 메모(앞 500자), 마지막 물·영양제·분갈이가 며칠 전인지, 최근 14일 물 횟수와 평균 간격, 최근 4주 메모, 최근 3회 검진. 날짜는 "N일 전"으로 바꿔 사진과 함께 넘긴다. 이 형식은 TK-52 건강검진 테스트에서 가장 정확했다.
- 응답 형식은 JSON 스키마로 강제한다. 지난 검진이 있으면 `trend`에서 `first`를 뺀다. 원인은 확신도 순으로 최대 3개, 행동은 최대 3개로 자른다. 나머지 형식은 `index.ts`가 확인하고, 맞지 않으면 저장하지 않고 `HEALTH_CHECK_FAILED`로 답한다.
- 흐린 사진은 에러가 아니다. 1순위 원인을 `unknown`으로 하고 `needs_more_info`에 다시 찍을 사진을 적게 한다.
- 식물이 아닌 사진은 Claude가 `is_plant: false`로 알려 준다. 이때는 저장하지 않고 `422 NOT_A_PLANT`를 돌려주며, `message`에 다시 찍어 달라는 미미르 대사를 담는다.
- 사진 속 식물이 등록된 종과 같은지 Claude가 `species_match`(`same` / `different` / `unsure`)로 알려 준다. `different`이면 저장하지 않고 `422 PLANT_MISMATCH`를 돌려주며, `message`에 등록한 식물을 다시 찍어 달라는 미미르 대사를 담는다.
  - 같은 식물을 잘못 막는 것이 더 나쁘므로 `different`는 다육식물과 고사리처럼 생김새의 큰 갈래가 다를 때만 고르게 한다. 등록 때 Pl@ntNet 후보에서 비슷한 종을 골랐을 수 있으니 같은 갈래 안의 다른 식물, 병들거나 일부만 찍힌 사진은 막지 않는다.
  - 종이 없는 반려식물(등록 때 식별 실패)은 확인하지 않는다. 모르는 값이 오면 `unsure`로 본다.
- 거절, 길이 초과, API 오류는 에러를 던진다. `index.ts`가 `HEALTH_CHECK_FAILED`로 답한다.
- `confidence`는 채우지 않는다. 1순위 원인의 확신도를 `index.ts`가 넣는다.
- 미미르 말투는 `MIMIR_STYLE`에 있다. 팀 미미르 프롬프트에서 건강검진 장면에 해당하는 부분(하게체, 2문장 안팎, `summary` 15자 안팎)이고, 진단과 같은 호출에서 대사까지 만든다. 분량은 참고값이라 조금 넘을 수 있다. 말투를 바꿀 때는 여기만 고친다.
- `summary`도 미미르의 한 줄 조언(하게체)이다. `actions`는 짧은 명사형, `needs_more_info`는 하게체다.

## 한도

- 사용자당 하루(한국 시간) 5번이다. Secrets의 `HEALTH_CHECK_DAILY_LIMIT`로 바꾼다.
- 오늘 저장한 검진 수로 센다. `unknown` 결과도 세고, 에러(`NOT_A_PLANT`, `PLANT_MISMATCH` 포함)는 세지 않는다. 그래서 식물이 아닌 사진이나 다른 식물 사진만 계속 보내면 한도 없이 Claude를 부를 수 있다.
- 동시에 온 요청은 같은 함수 인스턴스 안에서만 함께 센다. 여러 인스턴스로 나뉘면 한도를 넘길 수 있다.

## 배포

1. SQL Editor에서 `supabase/sql/health_check.sql`을 실행한다. 결과의 `ready`가 `true`여야 한다.
2. Edge Functions → Secrets에 `ANTHROPIC_API_KEY`를 넣는다. 저장소에는 올리지 않는다.
3. `health-check` 함수를 만들고 `index.ts`와 `diagnose.ts`를 같은 이름으로 넣는다. **Verify JWT를 끈다**.
