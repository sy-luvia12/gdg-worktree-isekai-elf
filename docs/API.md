# API 명세

이 문서가 API의 원본이다. API, DB 구조, 서버 동작이 바뀌면 이 문서도 함께 고친다.

## 0. 호출 방식

백엔드는 별도 서버 없이 Supabase를 사용한다. 앱은 `supabase-js`만 사용한다.

| 종류 | 언제 쓰나 | 호출 방법 |
| --- | --- | --- |
| 테이블 API | 단순 조회·저장·수정·삭제 | `supabase.from('테이블')...` (`/rest/v1/테이블`) |
| RPC | 여러 테이블을 한 번에 바꾸거나 결과를 계산해서 돌려줄 때 | `supabase.rpc('함수명', {...})` (`/rest/v1/rpc/함수명`) |
| Edge Function | 외부 API 키나 서버 권한이 필요할 때 | `supabase.functions.invoke('함수명', { body })` (`/functions/v1/함수명`) |

## 1. 공통 규칙

### 인증

로그인 없이는 앱을 쓸 수 없다. `send-reminders`를 뺀 모든 요청은 로그인된 세션으로 보낸다. `supabase-js`가 `Authorization: Bearer <access_token>`을 자동으로 붙인다.

### 권한 (RLS)

- 사용자 데이터 테이블은 `user_id = auth.uid()`인 행만 읽고 쓸 수 있다.
- `profiles`는 `id = auth.uid()`인 내 행만 읽고 고칠 수 있다.
- `plant_species`, `characters`, `taxon_groups`는 읽기 전용이다.
- 쓰기 요청에 들어 있는 ID가 내 것인지도 RLS `WITH CHECK`로 확인한다. 예: `care_logs.user_plant_id`는 내 반려식물, `profiles.main_character_id`는 `kind = child`이고 내가 수집한 식물류. 남의 ID를 보내면 실패한다.
- 뷰 `my_collection`, `my_character_collection`, `user_plant_status`는 `security_invoker`로 만들어 호출한 사용자의 RLS를 따른다.
- `discoveries`, `identifications`, `health_checks`, `user_plants`는 클라이언트의 직접 insert를 막는다. RPC(`save_discovery`, `register_plant`)와 Edge Function(`identify`, `health-check`)으로만 쓴다.
- 수정·삭제는 이 문서에 적은 것만 열어 둔다.

### 값

- ID는 `uuid`다. `characters.id`만 `text` 코드(예: `c521`)다.
- 시각은 `timestamptz`, ISO 8601(`2026-10-29T12:00:00+09:00`)이다. 날짜만 필요한 칸은 `date`다.
- `*_interval_days`는 1 이상, `confidence`는 0 이상 1 이하, `memo`는 500자 이하다(DB `CHECK`). 범위를 벗어난 값은 저장되지 않고 Supabase 기본 에러로 돌아온다. FE는 주기 입력을 1 이상으로 제한한다.

### 사진

- Storage 버킷 `photos`(비공개)에 올린다. 경로는 `{user_id}/{uuid}.jpg`다. DB에는 경로만 저장하고, 화면에 띄울 때 signed URL을 발급받는다.
- 업로드 전에 앱에서 긴 변 1280px, JPEG 품질 0.7 정도로 줄인다.
- 서버는 용량(5MB 이하)과 형식(JPEG)을 제한하고, 경로가 `{user_id}/`로 시작할 때만 업로드를 허용한다(Storage RLS). 제한을 넘거나 남의 경로면 업로드가 실패하며, FE는 실패를 처리한다.

### 캐릭터 이미지

- `characters.image_path`(캐릭터 그림)와 `icon_path`(도감 아이콘)는 공개 버킷 `character-images`의 경로다. 읽기 전용이고 로그인 없이도 열린다.
- 주소는 `supabase.storage.from('character-images').getPublicUrl(path)`로 만든다.
- 파일은 `characters/{id}.png`, `icons/{id}.png`에 둔다.
- 부모 노드는 그림이 없어 `image_path`가 `null`이고 아이콘만 있다.
- 비활성 이미지 파일은 따로 없다. FE가 같은 이미지를 흑백으로 깔고, 활성이 되면 컬러 이미지를 얹어 누를 수 있게 한다.

### 에러

- 테이블 API·RPC: Supabase 기본 에러 `{ code, message, details }`
- 앱이 호출하는 Edge Function: HTTP 상태 코드와 `{ "error": { "code": "ERROR_CODE", "message": "화면에 보여줄 문구" } }`

## 2. 데이터 모델

`auth.users`와 `profiles`는 1:1이다. 사용자 데이터 테이블의 `user_id`는 모두 `ON DELETE CASCADE`다.

### `profiles`

| 칼럼 | 타입 | 설명 |
| --- | --- | --- |
| `id` | uuid PK | `auth.users.id`와 같다. 가입 시 트리거로 자동 생성한다 |
| `display_name` | text nullable | 소셜 계정의 이름. 가입 트리거가 `auth.users` 메타데이터에서 복사한다(제공자마다 키 이름이 달라 트리거에서 맞춘다) |
| `avatar_url` | text nullable | 소셜 계정의 프로필 사진 주소. 외부 URL이며 `photos` 경로가 아니다 |
| `main_character_id` | text FK → `characters`, nullable | 홈 화면의 대표 캐릭터. `kind = child`이고 내가 수집한 식물류만 고를 수 있다. 처음에는 비어 있다 |
| `notify_enabled` | boolean | 알림 수신 여부. 기본값 true |
| `created_at` | timestamptz | |

### `push_tokens` (알림 받을 기기)

| 칼럼 | 타입 | 설명 |
| --- | --- | --- |
| `id` | uuid PK | |
| `user_id` | uuid FK → `profiles` | |
| `token` | text UNIQUE | Expo 푸시 토큰(`ExponentPushToken[...]`) |
| `platform` | text | `ios` / `android` |
| `created_at` | timestamptz | |

기기마다 한 행이다. 쓰기는 N-1(RPC)로만 하고, 삭제는 내 행만 할 수 있다.

### `reminder_logs` (알림 발송 기록, 서버 전용)

| 칼럼 | 타입 | 설명 |
| --- | --- | --- |
| `user_plant_id` | uuid FK → `user_plants` | 반려식물을 지우면 함께 지워진다 |
| `kind` | enum `care_kind` | `water` / `nutrient` / `repot` |
| `due_on` | date | 알림 대상 날짜 |
| `sent_at` | timestamptz | |

PK는 (`user_plant_id`, `kind`, `due_on`)이다. 클라이언트는 읽지도 쓰지도 못한다(RLS 정책 없음).

### `characters` (읽기 전용)

| 칼럼 | 타입 | 설명 |
| --- | --- | --- |
| `id` | text PK | 디자이너 가계도 코드 |
| `parent_id` | text FK → `characters`, nullable | 가계도에서 바로 위 노드. 루트(`p00`)만 비어 있다 |
| `kind` | text | `parent` / `child`. 수집·도감·`taxon_groups`는 `child`만 가리킨다 |
| `name` | text | 식물류는 엘프 이름, 부모 노드는 분류 이름 |
| `description` | text | |
| `image_path` | text nullable | 캐릭터 그림 경로. 식물류만 있다 |
| `icon_path` | text nullable | 도감 아이콘 경로 |

노드는 31개(부모 12개, 식물류 19개)다. 부모 관계는 코드로 계산하지 않고 `parent_id`를 쓴다. 캐릭터(엘프)는 식물류에만 있고 부모 노드는 수집 대상이 아니다.

```text
p00 육상식물
├ p11 선태식물 ─ c111 이끼, c112 간류, c113 뿔이끼
└ p10 관다발식물
   ├ p21 소엽식물 ─ c211 석송
   └ p20 진엽식물
      ├ p31 양치식물 ─ c311 고사리, c312 쇠뜨기
      └ p30 종자식물
         ├ p41 겉씨식물 ─ c411 소철, c412 은행나무, c413 침엽수
         └ p40 속씨식물
            ├ p55 초기 분화군 ─ c555 목련
            ├ p52 진정쌍떡잎 ─ c521 장미, c522 국화, c523 콩, c524 참나무, c525 배추
            └ p51 단자엽 ─ c511 벼, c512 백합, c513 야자, c514 난초
```

### `plant_species` (읽기 전용, 서버에서만 추가)

| 칼럼 | 타입 | 설명 |
| --- | --- | --- |
| `id` | uuid PK | |
| `scientific_name` | text UNIQUE | Pl@ntNet 학명. 도감의 기준 키 |
| `korean_name` | text | 종 한국어 이름 |
| `genus` | text | 속 학명(예: `Quercus`). `taxon_groups` 조회용 |
| `family` | text | 과 학명(예: `Fagaceae`). `taxon_groups` 조회용 |
| `family_ko` | text | 과 한국어 이름 |
| `description` | text | 짧은 설명 |
| `light` | text | 예: "반그늘을 좋아해요" |
| `water_interval_days` | smallint | 기본 물 주기 |
| `nutrient_interval_days` | smallint nullable | 기본 영양제 주기 |
| `repot_interval_days` | smallint nullable | 기본 분갈이 주기 |
| `character_id` | text FK → `characters`, nullable | 이 종의 식물류. 종을 추가할 때 `taxon_groups`로 채운다. `taxon_groups`를 고치면 다시 채운다 |
| `info_source` | text | `seed`(사람이 넣었거나 검수함) / `llm`(LLM이 만들고 검수 전) |
| `korean_name_source` | text | `standard`(표준 목록) / `dictionary`(사전) / `llm`(LLM 번역) |

### `taxon_groups` (읽기 전용)

| 칼럼 | 타입 | 설명 |
| --- | --- | --- |
| `taxon` | text PK | 속 또는 과 학명 |
| `rank` | text | `genus` / `family` |
| `character_id` | text FK → `characters` | 이 분류군의 식물류 |

종의 식물류는 속을 먼저 찾고, 없으면 과를 찾는다. 둘 다 없으면 `character_id`를 비워 둔다. 한 분류군은 한 식물류에만 속하고, 한 식물류는 여러 행을 가질 수 있다.

### `identifications` (식별 기록)

| 칼럼 | 타입 | 설명 |
| --- | --- | --- |
| `id` | uuid PK | |
| `user_id` | uuid FK → `profiles` | |
| `photo_path` | text | |
| `candidates` | jsonb | 후보 배열. `species_id`와 `confidence`만 저장하고 이름 등은 `plant_species`에서 가져온다 |
| `provider` | text | `plantnet` |
| `created_at` | timestamptz | |

### `discoveries` (수집 기록)

| 칼럼 | 타입 | 설명 |
| --- | --- | --- |
| `id` | uuid PK | |
| `user_id` | uuid FK → `profiles` | |
| `species_id` | uuid FK → `plant_species` | 사용자가 고른 종 |
| `identification_id` | uuid FK → `identifications`, nullable | 어떤 식별 결과에서 골랐는지 |
| `photo_path` | text | |
| `confidence` | real | 고른 후보의 신뢰도 |
| `memo` | text nullable | |
| `discovered_at` | timestamptz | |

같은 종을 여러 번 찍으면 기록은 여러 개이고 도감 칸은 하나다.

### `user_plants` (반려식물)

| 칼럼 | 타입 | 설명 |
| --- | --- | --- |
| `id` | uuid PK | |
| `user_id` | uuid FK → `profiles` | |
| `species_id` | uuid FK → `plant_species`, nullable | 식별에 실패하면 비운다 |
| `nickname` | text | 사용자가 붙인 이름 |
| `photo_path` | text nullable | 대표 사진. 등록할 때는 필수다 |
| `adopted_on` | date nullable | 데려온 날 |
| `water_interval_days` | smallint | 등록할 때 종 기본값을 복사한다. 종이 없으면 7이다. 수정할 수 있다 |
| `nutrient_interval_days` | smallint nullable | |
| `repot_interval_days` | smallint nullable | |
| `pos_x` | numeric nullable | 상층부에서 옮긴 아이콘의 가로 위치(디자인 좌표 360×800 기준). 옮긴 적이 없으면 null |
| `pos_y` | numeric nullable | 세로 위치 |
| `created_at` | timestamptz | |

### `care_logs` (돌봄 기록)

| 칼럼 | 타입 | 설명 |
| --- | --- | --- |
| `id` | uuid PK | |
| `user_id` | uuid FK → `profiles` | |
| `user_plant_id` | uuid FK → `user_plants` | |
| `kind` | enum `care_kind` | `water` / `nutrient` / `repot` / `note`(일기) |
| `memo` | text nullable | |
| `soil_state` | text nullable | `water` 기록에서 고르는 흙 상태: 바싹 마름 / 약간 마름 / 촉촉 / 축축. 건강 검진에 쓴다 |
| `photo_path` | text nullable | |
| `logged_at` | timestamptz | 기본값 `now()` |

### `health_checks` (건강 검진)

| 칼럼 | 타입 | 설명 |
| --- | --- | --- |
| `id` | uuid PK | |
| `user_id` | uuid FK → `profiles` | |
| `user_plant_id` | uuid FK → `user_plants` | |
| `photo_path` | text | |
| `status` | enum `health_status` | `green` / `yellow` / `red` (신호등) |
| `summary` | text | 한 줄 진단 |
| `causes` | jsonb | 의심 원인 `[{code, confidence}]`, 1\~3개 (원인 코드는 H-1) |
| `actions` | jsonb | 할 일 문장 배열, 1\~3개 |
| `confidence` | real | 1순위 원인의 확신도 |
| `mimir_message` | text | 미미르 대사, 2\~4문장 |
| `trend` | text | `first` / `improving` / `same` / `worse`. 지난 검진이 없으면 `first` |
| `observed_symptoms` | jsonb | 사진에서 본 증상 문자열 배열 |
| `needs_more_info` | text | 추가로 찍어 달라는 안내. 없으면 빈 문자열 |
| `model` | text | 검진에 쓴 모델 이름 |
| `created_at` | timestamptz | |

### 뷰 `my_collection` (도감 - 종)

`discoveries`를 종별로 묶는다.

칼럼: `species_id`, `korean_name`, `scientific_name`, `character_id`, `first_discovered_at`, `discovery_count`, `latest_photo_path`

### 뷰 `my_character_collection` (도감 - 식물류)

`discoveries`를 `plant_species.character_id` 기준으로 묶는다. 모은 식물류만 나오고 `character_id`가 `null`인 종은 빠진다.

칼럼: `character_id`, `species_count`(모은 종 수), `discovery_count`(수집 기록 수), `first_discovered_at`, `latest_photo_path`

### 뷰 `user_plant_status` (식물함)

`user_plants`에 `kind`별 마지막 기록과 다음 날짜를 붙인다.

- 다음 날짜는 기준일에 주기를 더한 날짜다. 기준일은 그 `kind`의 마지막 기록 날짜이고, 없으면 `adopted_on`, 그것도 없으면 `created_at`의 날짜다.
- 주기가 비어 있는 영양제·분갈이는 다음 날짜도 `null`이다.
- 날짜는 한국 시간(KST)으로 계산한다. 지난 날짜도 그대로 내려주며 FE가 "지났어요"로 표시한다.
- `species_id`와 `character_id`(`plant_species.character_id`)는 상층부에 엘프 그림을 그릴 때 쓴다. 종을 정하지 못한 식물은 둘 다 `null`이다.

칼럼: `user_plant_id`, `nickname`, `last_watered_at`, `next_water_on`, `last_nutrient_at`, `next_nutrient_on`, `last_repot_at`, `next_repot_on`, `latest_health_status`, `latest_health_summary`, `species_id`, `character_id`, `pos_x`, `pos_y`

## 3. API 목록

예시의 ID와 시각은 줄여 썼다.

### 3.1 인증

| # | 기능 | 호출 |
| --- | --- | --- |
| A-1 | 구글 로그인 | `supabase.auth.signInWithOAuth({ provider: 'google' })` |
| A-2 | 내 프로필 | `from('profiles').select('*').eq('id', uid).single()` |
| A-3 | 대표 캐릭터 변경 | `from('profiles').update({ main_character_id }).eq('id', uid)` |
| A-4 | 로그아웃 | `supabase.auth.signOut()` |
| A-5 | 회원 탈퇴 | `supabase.functions.invoke('delete-account')` (`POST /functions/v1/delete-account`) |

#### A-1 구글 로그인

앱 첫 실행에 필수다. 로그인은 구글만 쓴다. 모바일에서는 `skipBrowserRedirect: true`와 `redirectTo`(앱 주소)를 넣고, 반환된 `url`을 앱 내 브라우저로 열어 로그인한다. 앱으로 돌아온 주소의 토큰으로 `setSession`을 호출하면 세션이 만들어진다. `profiles`는 가입할 때 자동 생성된다. 세션 예시:

```json
{
  "user": { "id": "3f2a...", "app_metadata": { "provider": "google" } },
  "session": { "access_token": "eyJ...", "refresh_token": "...", "expires_in": 3600 }
}
```

#### A-2 내 프로필

```json
{
  "id": "3f2a...", "display_name": "예주", "avatar_url": "https://...",
  "main_character_id": "c412", "notify_enabled": true, "created_at": "2026-10-29T12:00:00+09:00"
}
```

#### A-3 대표 캐릭터 변경

```json
{ "main_character_id": "c412" }
```

응답은 바뀐 `profiles` 행이다. FE는 C-2a에 있는 `character_id` 중에서만 고르게 한다. 서버도 RLS `WITH CHECK`로 막는다.

#### A-4 로그아웃

요청·응답 본문이 없다. 로그아웃 직전에 N-2로 이 기기의 토큰을 지우고, `signOut()` 뒤에 로그인 화면으로 보낸다.

#### A-5 회원 탈퇴

되돌릴 수 없으므로 FE가 확인 창을 띄운 뒤 호출한다. 서버는 `photos`의 `{user_id}/` 아래 사진을 모두 지운 뒤 `auth.users` 행을 삭제한다. 프로필, 수집·반려식물·돌봄·검진 기록, 알림 기기가 함께 지워진다. 요청 본문은 없다. 응답 `200`:

```json
{ "deleted": true }
```

성공하면 FE는 `signOut()`으로 로컬 세션을 지우고 로그인 화면으로 보낸다.

| 상태 | code | 상황 |
| --- | --- | --- |
| 401 | `UNAUTHORIZED` | 로그인 토큰이 없거나 유효하지 않음. 이미 삭제된 계정 포함. FE는 로그인 화면으로 보낸다 |
| 405 | `METHOD_NOT_ALLOWED` | `POST`가 아닌 요청 |
| 500 | `DELETE_FAILED` | 삭제 실패. 계정은 남고 사진은 일부 또는 전부 지워졌을 수 있다. FE는 다시 시도하라고 안내한다 |

### 3.2 사진 업로드

| # | 기능 | 호출 |
| --- | --- | --- |
| P-1 | 사진 업로드 (수집, 반려식물 등록, 건강 검진, 돌봄 기록) | `supabase.storage.from('photos').upload('{uid}/{uuid}.jpg', file)` |
| P-2 | 사진 보기 URL | `supabase.storage.from('photos').createSignedUrl(path, 3600)` |

P-1 응답:

```json
{ "path": "3f2a.../a1b2.jpg" }
```

P-2 응답:

```json
{ "signedUrl": "https://.../storage/v1/object/sign/photos/3f2a.../a1b2.jpg?token=..." }
```

### 3.3 식물 식별 · 수집

#### I-1 식물 식별 `POST /functions/v1/identify`

사진을 보내면 후보 종을 신뢰도 순으로 돌려주고, 선택에 쓸 `identification_id`를 함께 준다.

내부 동작:

- Pl@ntNet을 호출해 후보를 받는다.
- 후보의 학명이 `plant_species`에 없으면 새 행을 추가한다(`info_source = llm`, 설명·주기는 LLM이 채운다). 그래서 후보의 `species_id`는 항상 값이 있다.
- Pl@ntNet은 한국어 이름을 주지 않는다. ① 식물 표준 목록(국가표준식물목록 등) → ② 사전(Wikidata 등) → ③ LLM 번역 순서로 조회하고 출처를 `korean_name_source`에 남긴다.
- LLM을 부르기 전에 DB에 있는 종인지 먼저 확인한다. 삽입은 `ON CONFLICT DO NOTHING`으로 하고 다시 조회해 먼저 들어간 행을 쓴다.
- 새 종의 `character_id`는 속·과 학명으로 `taxon_groups`를 찾아 채운다.
- `identifications.candidates`에는 `species_id`와 `confidence`만 저장한다.

요청:

```json
{ "photo_path": "3f2a.../a1b2.jpg" }
```

응답 `200`:

```json
{
  "identification_id": "9c1e...",
  "candidates": [
    {
      "species_id": "1d4f...",
      "scientific_name": "Ginkgo biloba",
      "korean_name": "은행나무",
      "confidence": 0.91,
      "character_id": "c412",
      "is_collected": false,
      "is_character_collected": false
    },
    { "species_id": "...", "scientific_name": "...", "korean_name": "...", "confidence": 0.04, "character_id": null, "is_collected": true, "is_character_collected": null }
  ]
}
```

- 후보는 신뢰도 높은 순으로 최대 3개다.
- `confidence`는 응답과 DB 모두 0 이상 1 이하의 소수다. %는 화면에서만 변환한다.
- `is_collected`: 이미 도감에 있는 종인지.
- `is_character_collected`: 후보의 식물류를 이미 모았는지. 식물류가 없는 종은 `null`이다. "새 엘프!" 표시는 이 값으로 정한다.

| 상태 | code | 상황 |
| --- | --- | --- |
| 400 | `INVALID_PHOTO` | 경로가 없거나 내 사진이 아님 |
| 401 | `UNAUTHORIZED` | 로그인 토큰이 없거나 유효하지 않음 |
| 404 | `NO_PLANT_FOUND` | 식물로 인식하지 못함(Pl@ntNet의 404). 다시 찍기 안내 |
| 429 | `DAILY_LIMIT` | 사용자의 하루 식별 한도 초과 |
| 502 | `IDENTIFY_FAILED` | 외부 서비스 오류 또는 Pl@ntNet 한도 초과(무료 키는 서비스 전체 하루 500회) |

한도:

- 사용자당 하루 20번이다. 오늘(KST) 내 `identifications` 행 수를 세어 한도를 넘으면 외부 호출 없이 `DAILY_LIMIT`을 돌려준다.
- Pl@ntNet을 호출한 시도는 `NO_PLANT_FOUND`여도 `candidates`를 빈 배열로 해서 행을 남기고 횟수에 센다.
- `INVALID_PHOTO`와 `IDENTIFY_FAILED`는 행을 남기지 않는다.

Pl@ntNet 키는 Supabase secrets에 두고 Edge Function에서만 읽는다. 키가 URL 쿼리에 들어가므로 요청 URL을 로그에 남기지 않는다.

Pl@ntNet 참고 사진을 화면에 쓰면 cc-by-sa 출처를 표시해야 한다(응답의 citation 값).

#### I-2 수집 저장 `POST /rest/v1/rpc/save_discovery`

```ts
supabase.rpc('save_discovery', {
  identification_id, species_id, photo_path, memo   // memo는 선택
})
```

요청:

```json
{ "identification_id": "9c1e...", "species_id": "1d4f...", "photo_path": "3f2a.../a1b2.jpg", "memo": "캠퍼스 정문 앞" }
```

응답:

```json
{
  "discovery": { "id": "...", "species_id": "...", "discovered_at": "..." },
  "is_new_species": true,
  "is_new_character": true,
  "character": { "id": "c412", "name": "...", "image_path": "..." }
}
```

- `is_new_species`: 처음 모은 종인지.
- `is_new_character`: 이 식물류에서 처음 모은 종인지. true일 때만 "새 엘프를 깨웠어요" 연출을 `character`로 띄운다.
- 식물류가 없는 종이면 `is_new_character`는 `false`, `character`는 `null`이다. FE는 판별 실패로 보고 미미르 안내와 함께 다시 찍게 한다.
- 서버는 저장 전에 `identification_id`(필수)가 내 식별 기록인지, `species_id`가 그 후보 안에 있는지, `photo_path`가 내 경로(`{user_id}/`)인지 확인한다. 어기면 RPC 에러이며 FE는 저장 실패를 안내한다.

#### I-3 수집 기록

| # | 기능 | 호출 |
| --- | --- | --- |
| I-3a | 최근 수집 목록 (홈) | `from('discoveries').select('*, plant_species(korean_name, character_id)').order('discovered_at', { ascending: false }).range(0, 19)` |
| I-3b | 수집 기록 1건 상세 | `from('discoveries').select('*, plant_species(*)').eq('id', id).single()` |

I-3a 응답:

```json
[
  {
    "id": "b7c8...", "user_id": "3f2a...", "species_id": "1d4f...", "identification_id": "9c1e...",
    "photo_path": "3f2a.../a1b2.jpg", "confidence": 0.91, "memo": null,
    "discovered_at": "2026-10-29T12:00:00+09:00",
    "plant_species": { "korean_name": "은행나무", "character_id": "c412" }
  }
]
```

I-3b 응답 (`plant_species`에는 모든 칼럼이 들어간다. `characters`는 붙지 않는다):

```json
{
  "id": "b7c8...", "user_id": "3f2a...", "species_id": "1d4f...", "identification_id": "9c1e...",
  "photo_path": "3f2a.../a1b2.jpg", "confidence": 0.91, "memo": null,
  "discovered_at": "2026-10-29T12:00:00+09:00",
  "plant_species": { "id": "1d4f...", "scientific_name": "Ginkgo biloba", "korean_name": "은행나무", "character_id": "c412" }
}
```

### 3.4 도감 (비석 · 가계도)

| # | 기능 | 호출 |
| --- | --- | --- |
| C-1 | 캐릭터 전체 (가계도 틀) | `from('characters').select('*').order('id')` |
| C-2 | 내 도감 (종) | `from('my_collection').select('*')` |
| C-2a | 내 도감 (식물류) | `from('my_character_collection').select('*')` |
| C-3 | 종 상세 | `from('plant_species').select('*, characters(*)').eq('id', speciesId).single()` |
| C-4 | 이 종의 내 수집 기록 | `from('discoveries').select('*').eq('species_id', speciesId).order('discovered_at', { ascending: false })` |

도감의 기본 단위는 식물류다. C-2a에 오지 않은 식물류가 아직 잠든 엘프다. 식물류 안의 종 목록은 C-2에서 `character_id`로 거른다. 식물 정보는 학명 기준으로 보여 준다.

#### C-1 캐릭터 전체

31개를 전부 내려준다. 부모와 상위 계통은 `parent_id`를 따라 올라가 구하고, `parent_id`가 같은 노드가 근친이다.

```json
[
  { "id": "p40", "parent_id": "p30", "kind": "parent", "name": "...", "description": "...", "image_path": null, "icon_path": "icons/p40.png" },
  { "id": "p52", "parent_id": "p40", "kind": "parent", "name": "...", "description": "...", "image_path": null, "icon_path": "icons/p52.png" },
  { "id": "c521", "parent_id": "p52", "kind": "child", "name": "...", "description": "...", "image_path": "characters/c521.png", "icon_path": "icons/c521.png" }
]
```

부모 노드 활성화는 FE가 C-1의 `parent_id`와 C-2a로 계산한다. 서버에 저장하거나 따로 내려주는 값은 없다.

- 코드가 0으로 끝나지 않는 부모(`p11`, `p21`, `p31`, `p41`, `p51`, `p52`, `p55`): 바로 아래 식물류를 모두 모으면 활성화된다.
- 코드가 0으로 끝나는 부모(`p00`, `p10`, `p20`, `p30`, `p40`): 아래 부모가 모두 활성화돼야 활성화된다.

#### C-2 내 도감 (종)

```json
[
  {
    "species_id": "1d4f...", "korean_name": "은행나무", "scientific_name": "Ginkgo biloba",
    "character_id": "c412", "first_discovered_at": "2026-10-29T12:00:00+09:00",
    "discovery_count": 2, "latest_photo_path": "3f2a.../a1b2.jpg"
  }
]
```

#### C-2a 내 도감 (식물류)

```json
[
  {
    "character_id": "c412", "species_count": 1, "discovery_count": 2,
    "first_discovered_at": "2026-10-29T12:00:00+09:00", "latest_photo_path": "3f2a.../a1b2.jpg"
  }
]
```

#### C-3 종 상세

```json
{
  "id": "1d4f...", "scientific_name": "Ginkgo biloba", "korean_name": "은행나무",
  "genus": "Ginkgo", "family": "Ginkgoaceae", "family_ko": "은행나무과",
  "description": "...", "light": "햇빛을 좋아해요",
  "water_interval_days": 7, "nutrient_interval_days": 30, "repot_interval_days": 365,
  "character_id": "c412", "info_source": "seed", "korean_name_source": "standard",
  "characters": { "id": "c412", "name": "...", "image_path": "characters/c412.png" }
}
```

#### C-4 이 종의 내 수집 기록

```json
[
  {
    "id": "b7c8...", "user_id": "3f2a...", "species_id": "1d4f...", "identification_id": "9c1e...",
    "photo_path": "3f2a.../a1b2.jpg", "confidence": 0.91, "memo": null,
    "discovered_at": "2026-10-29T12:00:00+09:00"
  }
]
```

### 3.5 반려식물 (상층 · 식물함)

| # | 기능 | 호출 |
| --- | --- | --- |
| U-1 | 반려식물 등록 | `supabase.rpc('register_plant', {...})` (`POST /rest/v1/rpc/register_plant`) |
| U-2 | 식물함 목록 | `from('user_plant_status').select('*')` |
| U-3 | 반려식물 상세 | `from('user_plants').select('*, plant_species(*)').eq('id', id).single()` |
| U-4 | 이름·주기·종·위치·대표 사진·데려온 날 수정 | `from('user_plants').update({ nickname, water_interval_days, ... }).eq('id', id)` |
| U-5 | 삭제 | `from('user_plants').delete().eq('id', id)` |

#### U-1 반려식물 등록

`identify` 결과에서 종을 고른 뒤 호출한다. 종 기본 주기를 복사한다. `identification_id`를 함께 보내면 도감에도 수집 기록을 남긴다.

```ts
supabase.rpc('register_plant', {
  nickname, photo_path,
  species_id,           // 식별 실패 시 null
  identification_id,    // 선택
  adopted_on            // 선택, 'YYYY-MM-DD'
})
```

요청:

```json
{
  "nickname": "초록이", "photo_path": "3f2a.../e5f6.jpg",
  "species_id": "1d4f...", "identification_id": "9c1e...", "adopted_on": "2026-10-29"
}
```

응답 (`is_new_species`, `is_new_character`, `character`는 I-2와 같다):

```json
{
  "user_plant": {
    "id": "7a0b...", "user_id": "3f2a...", "species_id": "1d4f...", "nickname": "초록이", "photo_path": "3f2a.../e5f6.jpg",
    "adopted_on": "2026-10-29", "water_interval_days": 7, "nutrient_interval_days": 30,
    "repot_interval_days": 365, "created_at": "2026-10-29T12:00:00+09:00"
  },
  "is_new_species": true,
  "is_new_character": true,
  "character": { "id": "c412", "name": "...", "image_path": "characters/c412.png" }
}
```

- `species_id`가 `null`이거나 `identification_id`가 없으면 수집 기록을 남기지 않고, `is_new_species`와 `is_new_character`는 `false`, `character`는 `null`이다.
- `species_id`가 `null`이면 물 주기는 7일이고 영양제·분갈이 주기는 `null`이다.
- `nickname`은 비울 수 없고 `photo_path`는 내 경로(`{user_id}/`)여야 한다.
- `identification_id`를 보내면 `species_id`도 필요하다. I-2와 같이 내 식별 기록인지, `species_id`가 후보 안에 있는지 확인한다. 어기면 RPC 에러이며 FE는 등록 실패를 안내한다.

#### U-2 식물함 목록

```json
[
  {
    "user_plant_id": "7a0b...", "nickname": "초록이",
    "last_watered_at": "2026-10-27T09:00:00+09:00", "next_water_on": "2026-11-03",
    "last_nutrient_at": null, "next_nutrient_on": null,
    "last_repot_at": null, "next_repot_on": null,
    "latest_health_status": "yellow", "latest_health_summary": "물을 조금 적게 주세요",
    "species_id": "1d4f...", "character_id": "c412", "pos_x": 230, "pos_y": 280
  }
]
```

#### U-3 반려식물 상세

`plant_species`에는 모든 칼럼이 들어간다. `characters`는 붙지 않는다.

```json
{
  "id": "7a0b...", "user_id": "3f2a...", "species_id": "1d4f...", "nickname": "초록이", "photo_path": "3f2a.../e5f6.jpg",
  "adopted_on": "2026-10-29", "water_interval_days": 7, "nutrient_interval_days": 30,
  "repot_interval_days": 365, "pos_x": 230, "pos_y": 280, "created_at": "2026-10-29T12:00:00+09:00",
  "plant_species": { "id": "1d4f...", "scientific_name": "Ginkgo biloba", "korean_name": "은행나무" }
}
```

#### U-4 수정

바꿀 칼럼만 보낸다. 바꿀 수 있는 칼럼은 `nickname`, `species_id`, `photo_path`, `adopted_on`, `water_interval_days`, `nutrient_interval_days`, `repot_interval_days`, `pos_x`, `pos_y`(위치)다. 응답은 바뀐 `user_plants` 행이다.

```json
{ "nickname": "큰초록이", "water_interval_days": 5 }
```

#### U-5 삭제

요청·응답 본문이 없다(`204`). 돌봄·검진 기록은 함께 지워지고 도감 기록은 남는다.

### 3.6 돌봄 기록

| # | 기능 | 호출 |
| --- | --- | --- |
| L-1 | 기록 추가 | `from('care_logs').insert({ user_plant_id, kind: 'water', memo, soil_state, photo_path })` |
| L-2 | 타임라인 | `from('care_logs').select('*').eq('user_plant_id', id).order('logged_at', { ascending: false }).range(0, 29)` |
| L-3 | 기록 수정 | `from('care_logs').update({ memo }).eq('id', logId)` |
| L-4 | 기록 삭제 | `from('care_logs').delete().eq('id', logId)` |

다음 날짜는 서버가 계산한다. 앱은 L-1에 성공하면 U-2를 다시 부른다.

#### L-1 기록 추가

`soil_state`는 선택이며 물 주기 기록에서 쓴다.

요청:

```json
{ "user_plant_id": "7a0b...", "kind": "water", "memo": null, "soil_state": "촉촉", "photo_path": null }
```

응답:

```json
{
  "id": "d9e0...", "user_id": "3f2a...", "user_plant_id": "7a0b...", "kind": "water",
  "memo": null, "soil_state": "촉촉", "photo_path": null, "logged_at": "2026-10-29T12:00:00+09:00"
}
```

#### L-2 타임라인

최신순으로 30개씩이다.

```json
[
  { "id": "d9e0...", "user_id": "3f2a...", "user_plant_id": "7a0b...", "kind": "water", "memo": null, "soil_state": "촉촉", "photo_path": null, "logged_at": "2026-10-29T12:00:00+09:00" },
  { "id": "c1d2...", "user_id": "3f2a...", "user_plant_id": "7a0b...", "kind": "note", "memo": "잎 끝이 갈색이에요", "soil_state": null, "photo_path": null, "logged_at": "2026-10-27T09:00:00+09:00" }
]
```

#### L-3 기록 수정

응답은 바뀐 `care_logs` 행이다.

```json
{ "memo": "잎에 분무도 해 줌" }
```

#### L-4 기록 삭제

요청·응답 본문이 없다(`204`).

### 3.7 건강 검진

| # | 기능 | 호출 |
| --- | --- | --- |
| H-1 | 건강 검진 | `supabase.functions.invoke('health-check', { body })` (`POST /functions/v1/health-check`) |
| H-2 | 최근 8주 검진 (신호등) | `from('health_checks').select('id, status, summary, trend, created_at').eq('user_plant_id', id).gte('created_at', 8주전).order('created_at')` |
| H-3 | 검진 1건 상세 | `from('health_checks').select('*').eq('id', checkId).single()` |

#### H-1 건강 검진

반려식물 사진을 보내면 검진 결과를 돌려주고 `health_checks`에 저장한다.

내부 동작:

- 서버가 `user_plant_id`로 `care_logs`와 지난 `health_checks`를 읽어 사진과 함께 LLM에 넘긴다.
- 넘기는 내용: 등록된 종의 한국어 이름과 학명(`species_id`가 있을 때), 마지막 물·영양제·분갈이가 며칠 전인지, 최근 14일 물 횟수와 평균 간격, 최근 4주 메모, 최근 3회 검진의 `status`·`summary`, 요청의 `note`(오늘 메모).
- 응답 형식은 LLM API의 스키마 강제 기능으로 맞춘다.
- LLM API 키는 Supabase secrets에 두고 Edge Function에서만 읽는다. 모델 이름은 `model`에 남긴다.

요청 (`note`는 선택이며 앞 500자만 쓴다):

```json
{ "user_plant_id": "7a0b...", "photo_path": "3f2a.../c3d4.jpg", "note": "잎 끝이 갈색이에요" }
```

응답 `200`:

```json
{
  "id": "e5f6...",
  "status": "yellow",
  "summary": "물을 조금 적게 주세요",
  "causes": [{ "code": "overwatering", "confidence": 0.6 }],
  "actions": ["흙 윗부분 2cm가 마르면 물 주기", "통풍 잘 되는 곳으로 옮기기"],
  "confidence": 0.6,
  "mimir_message": "흙이 조금 축축하군. 물 주는 간격을 늘려 보게.",
  "trend": "first",
  "observed_symptoms": ["잎 끝이 갈색이다"],
  "needs_more_info": "잎을 가까이서 밝은 곳에서 한 장 더 찍어 주게.",
  "created_at": "2026-10-29T12:00:00+09:00"
}
```

칸의 값은 `health_checks` 표와 같다.

- 원인 코드: `healthy`, `overwatering`, `underwatering`, `nutrient_deficiency`, `rootbound`, `repot_stress`, `light_too_much`, `light_too_little`, `temperature_humidity`, `pests`, `disease`, `natural_aging`, `unknown`. 표시 문구는 앱이 코드로 정한다.
- `needs_more_info`는 `confidence`가 0.6 미만일 때만 보여 준다. 1순위 원인이 `unknown`이면 항상 보여 준다.
- 흐린 사진은 에러가 아니라 `200`이다. 1순위 원인을 `unknown`으로 하고 `needs_more_info`에 다시 찍을 사진을 적는다.
- 식물이 아닌 사진은 저장하지 않고 `422 NOT_A_PLANT`를 돌려준다. `message`는 다시 찍어 달라는 미미르 대사다.
- 사진 속 식물이 등록된 종과 분명히 다르면(다육식물과 고사리처럼 생김새의 큰 갈래가 다를 때) 저장하지 않고 `422 PLANT_MISMATCH`를 돌려준다. `message`는 등록한 식물을 다시 찍어 달라는 미미르 대사다. 등록 때 비슷한 종을 골랐을 수 있으므로 비슷한 식물끼리는 막지 않는다. 종이 없는 반려식물은 확인하지 않는다.
- 화면에 "참고용 진단" 문구를 항상 함께 표시한다.

| 상태 | code | 상황 |
| --- | --- | --- |
| 400 | `INVALID_PHOTO` | 경로가 없거나 내 사진이 아님 |
| 401 | `UNAUTHORIZED` | 로그인 토큰이 없거나 유효하지 않음 |
| 404 | `PLANT_NOT_FOUND` | 내 반려식물이 아니거나 없음 |
| 422 | `NOT_A_PLANT` | 사진에 식물이 없음. 저장하지 않으며 다시 찍기 안내 |
| 422 | `PLANT_MISMATCH` | 사진 속 식물이 등록된 종과 분명히 다름. 저장하지 않으며 다시 찍기 안내 |
| 429 | `DAILY_LIMIT` | 사용자의 하루 검진 한도 초과 |
| 502 | `HEALTH_CHECK_FAILED` | LLM 서비스 오류 또는 응답 형식 오류 |

한도: 사용자당 하루 5번이다. 오늘(KST) 저장한 내 검진 기록 수가 한도 이상이면 LLM을 부르지 않고 `DAILY_LIMIT`을 돌려준다. `unknown` 결과도 저장되므로 센다. 저장되지 않는 에러(`NOT_A_PLANT`, `PLANT_MISMATCH` 포함)는 세지 않는다.

H-2 응답:

```json
[ { "id": "e5f6...", "status": "yellow", "summary": "물을 조금 적게 주세요", "trend": "first", "created_at": "2026-10-29T12:00:00+09:00" } ]
```

H-3 응답:

```json
{
  "id": "e5f6...", "user_id": "3f2a...", "user_plant_id": "7a0b...", "photo_path": "3f2a.../c3d4.jpg",
  "status": "yellow", "summary": "물을 조금 적게 주세요",
  "causes": [{ "code": "overwatering", "confidence": 0.6 }], "actions": ["흙 윗부분 2cm가 마르면 물 주기", "통풍 잘 되는 곳으로 옮기기"],
  "confidence": 0.6, "mimir_message": "...", "trend": "first",
  "observed_symptoms": ["잎 끝이 갈색이다"], "needs_more_info": "",
  "model": "model-name", "created_at": "2026-10-29T12:00:00+09:00"
}
```

### 3.8 알림

물·영양제·분갈이 날이 된 반려식물을 푸시 알림으로 알린다. 서버가 보내고, 앱은 기기 등록과 수신 설정만 한다.

| # | 기능 | 호출 |
| --- | --- | --- |
| N-1 | 알림 기기 등록 (로그인 뒤, 앱 시작 시) | `supabase.rpc('register_push_token', { token, platform })` |
| N-2 | 기기 해제 (로그아웃) | `from('push_tokens').delete().eq('token', token)` |
| N-3 | 알림 켜기·끄기 | `from('profiles').update({ notify_enabled }).eq('id', uid)` |

#### N-1 기기 등록

알림 권한을 허용받고 Expo 푸시 토큰을 받은 뒤 호출한다. 거부하면 호출하지 않는다. 이미 있는 토큰이면 내 계정으로 옮긴다. 응답 본문은 없다.

```json
{ "token": "ExponentPushToken[xxxx]", "platform": "ios" }
```

#### N-2 기기 해제

로그아웃 직전에 호출한다. 응답 본문이 없다(`204`).

#### N-3 켜기·끄기

처음에는 켜져 있다. 응답은 바뀐 `profiles` 행이다.

```json
{ "notify_enabled": false }
```

#### 발송 (`send-reminders`, 앱은 호출하지 않음)

- 매일 09:00 KST에 `pg_cron`이 `POST /functions/v1/send-reminders`를 호출한다. `x-cron-secret` 헤더가 secrets의 `CRON_SECRET`과 같아야 한다. 아니면 `401`이다.
- 대상: `notify_enabled = true`이고 등록한 기기가 있으며, `next_water_on`·`next_nutrient_on`·`next_repot_on` 중 하나가 오늘(KST)인 반려식물이 있는 사용자. 지난 날짜는 다시 보내지 않는다.
- 사용자당 하루 한 건이다. 제목은 "미미르"다. 문구는 하게체이며 한 그루면 "'몬'에게 물을 줄 때일세."처럼 별명과 할 일을, 여러 그루면 "'몬' 외 1그루가 자네를 기다리네." 형식이고, 푸시 `data`에 `user_plant_ids`를 담는다. 알림을 누르면 앱이 식물함을 연다.
- DB 함수 `claim_due_reminders`(서버 전용)가 대상을 고르면서 `reminder_logs`에 먼저 적는다.
- 한 기기에도 보내지 못한 사용자는 기록을 지운다. 다시 실행하면 보낸다.
- 발송 응답이 `DeviceNotRegistered`인 토큰은 `push_tokens`에서 지운다. receipt는 조회하지 않는다.
- 응답: `{ due_on, users, sent, failed, dead_tokens }`. 기록이나 토큰 정리에 실패하면 `500`이다.
- 사용자별 알림 시각 설정은 MVP에 없다.

Expo Go에서는 원격 푸시가 안 될 수 있다(Android는 SDK 53부터 불가, iOS는 미확인). 안 되면 개발 빌드(`eas build`)로 확인한다. 개발 빌드의 푸시에는 iOS는 유료 Apple Developer 계정, Android는 FCM 설정이 필요하다.

## 4. 미정 · 확인 필요

- 한국어 이름 조회에 쓸 식물 표준 목록의 API 사용 가능 여부
- 품종(무늬 몬스테라 등)을 종으로 묶어 처리할지
- 식물이 아닌 사진과 흐린 사진의 검진 결과 (구현 후 확인)
