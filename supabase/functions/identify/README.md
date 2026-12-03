# identify

식물 식별 (API I-1). 앱이 올린 사진을 Pl@ntNet에 보내 후보 종을 신뢰도 순으로 최대 3개 돌려주고 `identifications`에 기록한다. 요청과 응답 형식은 API 문서를 따른다.

| 파일 | 내용 |
| --- | --- |
| `index.ts` | 인증, 사진 확인, 하루 한도, Pl@ntNet 호출, 저장, 응답 |
| `new-species.ts` | DB에 없는 종의 한국어 이름, 설명, 돌봄 주기를 만드는 곳 (AI 담당) |

사진 경로는 `{user_id}/{파일 이름}.jpg`(`jpeg`)만 받는다. 파일 이름은 영문, 숫자, `-`, `_`만 쓴다. 다른 글자는 상위 폴더로 해석될 수 있어 `INVALID_PHOTO`다.

## 새 종 정보 (`new-species.ts`)

- 입력: `scientific_name`, `genus`, `family`.
- 출력: `korean_name`, `korean_name_source`, `family_ko`, `description`, `light`, `water_interval_days`, `nutrient_interval_days`, `repot_interval_days`. 주기는 1 이상이고 영양제·분갈이는 `null`일 수 있다.
- 한국어 이름은 ① 국가표준식물목록 API(`standard`) → ② Wikidata(`dictionary`) → ③ Claude(`llm`) 순서로 고른다. 앞에서 찾으면 뒤는 쓰지 않고, 출처는 `korean_name_source`에 남긴다. 순서는 plantapi의 한국어 이름 비교 결과를 따랐다.
- 설명, 빛, 주기, 과 한국어 이름은 Claude Sonnet 5.5(`claude-sonnet-5-5`, 추론 강도 `low`)가 만든다. 이름 조회와 동시에 시작하므로 종 하나에 3~4초 걸린다(실측 5종). 새 종이 여러 개여도 `index.ts`가 함께 만들므로 전체 시간은 가장 느린 종 하나만큼이다.
- 설명과 빛 안내는 이미 있는 종들과 문체를 맞춘다. 설명은 무엇인지 한 문장(40자 안팎)이고, 반려동물 독성·사람이 먹으면 위험한 독·생태계교란 식물일 때만 기존 문구로 주의 문장을 붙인다. 빛 안내는 기존 네 문구(`LIGHTS`) 중 하나만 고르게 스키마로 막는다.
- 표준 목록에는 옛 분류가 남아 있다(예: 산세베리아를 백합과로 둠). 그래서 과 학명이 Pl@ntNet과 같을 때만 표준 목록의 과 이름을 쓰고, 아니면 Claude의 번역을 쓴다. Claude의 번역이 "○○과" 모양이 아니면 과 학명을 그대로 넣는다.
- 정해진 국명이 없는 종(주로 외국 원예종)은 Claude가 학명을 소리 나는 대로 옮긴 이름을 쓰고 출처는 `llm`이다(예: Calathea orbifolia → 칼라테아 오르비폴리아). 그래서 Claude가 이름을 아예 내지 못할 때만 `null`이고, 그 후보는 저장하지 않고 응답에서 빠진다.
- Claude가 실패하거나 거절해도 `null`이다. 다른 후보는 그대로 나간다.
- `scientific_name`, `genus`, `family`, `info_source`(`llm`), `character_id`는 채우지 않는다. `index.ts`와 DB 트리거가 넣는다.
- `DATA_GO_KR_KEY`가 없으면 표준 목록 단계를 건너뛴다. 개발계정은 하루 1,000회다. 국가표준식물목록은 공공누리 제4유형(상업적 이용 금지)이다.

## 한도

- 사용자당 하루(한국 시간) 20번이다. Secrets의 `IDENTIFY_DAILY_LIMIT`로 바꾼다.
- 호출 전에 `identifications` 행을 먼저 넣고 센다. 식별에 실패(`IDENTIFY_FAILED`)하면 행을 지우고, 식물을 못 찾으면(`NO_PLANT_FOUND`) 빈 후보로 남긴다.
- Pl@ntNet 무료 키는 서비스 전체에서 하루 500번이며 UTC 자정에 다시 찬다.

## 배포

1. SQL Editor에서 `supabase/sql/identify.sql`을 실행한다. 결과의 `ready`가 `true`여야 한다.
2. Edge Functions → Secrets에 `PLANTNET_API_KEY`, `ANTHROPIC_API_KEY`, `DATA_GO_KR_KEY`를 넣는다. 저장소에는 올리지 않는다.
3. `identify` 함수를 만들고 `index.ts`와 `new-species.ts`를 같은 이름으로 넣는다. **Verify JWT를 끈다**.

Pl@ntNet 키는 URL에 들어가므로 요청 URL을 로그에 남기지 않는다.
