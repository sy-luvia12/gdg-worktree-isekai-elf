# identify

식물 식별 (API I-1). 앱이 올린 사진을 Pl@ntNet에 보내 후보 종을 신뢰도 순으로 최대 3개 돌려주고 `identifications`에 기록한다. 요청과 응답 형식은 API 문서를 따른다.

| 파일 | 내용 |
| --- | --- |
| `index.ts` | 인증, 사진 확인, 하루 한도, Pl@ntNet 호출, 저장, 응답 |
| `new-species.ts` | DB에 없는 종의 내용을 만드는 곳. **AI 담당이 채운다** |

사진 경로는 `{user_id}/{파일 이름}.jpg`(`jpeg`)만 받는다. 파일 이름은 영문, 숫자, `-`, `_`만 쓴다. 다른 글자는 상위 폴더로 해석될 수 있어 `INVALID_PHOTO`다.

## 새 종 채우기 (AI 담당)

지금 `describeNewSpecies`는 `null`을 돌려준다. 그래서 `plant_species`에 있는 종만 후보로 나가고, 후보 중에 아는 종이 하나도 없으면 `IDENTIFY_FAILED`다.

- 입력: `scientific_name`, `genus`, `family`.
- 출력: `korean_name`, `korean_name_source`, `family_ko`, `description`, `light`, `water_interval_days`, `nutrient_interval_days`, `repot_interval_days`. 주기는 1 이상이고 영양제·분갈이는 `null`일 수 있다.
- 한국어 이름 조회(식물 표준 목록, 사전, LLM 번역)는 아직 없다. 세 방식을 비교한 결과가 나오면 넣는다. 출처는 `korean_name_source`(`standard` / `dictionary` / `llm`)에 남긴다.
- `scientific_name`, `genus`, `family`, `info_source`(`llm`), `character_id`는 채우지 않는다. `index.ts`와 DB 트리거가 넣는다.
- 예외를 던지면 요청 전체가 `IDENTIFY_FAILED`다.
- LLM API 키는 Edge Functions → Secrets에 두고 `Deno.env.get`으로 읽는다.

## 한도

- 사용자당 하루(한국 시간) 20번이다. Secrets의 `IDENTIFY_DAILY_LIMIT`로 바꾼다.
- 호출 전에 `identifications` 행을 먼저 넣고 센다. 식별에 실패(`IDENTIFY_FAILED`)하면 행을 지우고, 식물을 못 찾으면(`NO_PLANT_FOUND`) 빈 후보로 남긴다.
- Pl@ntNet 무료 키는 서비스 전체에서 하루 500번이며 UTC 자정에 다시 찬다.

## 배포

1. SQL Editor에서 `supabase/sql/identify.sql`을 실행한다. 결과의 `ready`가 `true`여야 한다.
2. Edge Functions → Secrets에 `PLANTNET_API_KEY`를 넣는다. 저장소에는 올리지 않는다.
3. `identify` 함수를 만들고 `index.ts`와 `new-species.ts`를 같은 이름으로 넣는다. **Verify JWT를 끈다**.

Pl@ntNet 키는 URL에 들어가므로 요청 URL을 로그에 남기지 않는다.
