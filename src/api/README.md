# src/api

화면이 부르는 API를 모은 곳. 번호(C-1 등)는 `docs/API.md` 번호.

- `index.ts`: 화면이 쓰는 함수와 응답 타입. supabase 에 연결됨.
- `supabase.ts`: 클라이언트. 로그인 정보는 폰에 저장함.
- `auth.ts`: 구글 로그인(A-1)과 발표용 둘러보기(익명 로그인). 로그인 화면은 `src/components/login-gate.tsx`.
- `dummy.ts`: 한 군데만 남음. 서버에 비어 있는 캐릭터 설명.

## 실행 준비

`.env.local`(git 에 안 올라감)에 두 값을 넣는다. publishable 키만 쓴다. secret 키는 넣지 않는다.

```
EXPO_PUBLIC_SUPABASE_URL=
EXPO_PUBLIC_SUPABASE_KEY=
```

폰(Expo Go)에서 로그인하려면 IP 대신 맥의 이름으로 실행한다(macOS).

```bash
REACT_NATIVE_PACKAGER_HOSTNAME="$(scutil --get LocalHostName).local" npx expo start
```

Supabase 는 로그인 뒤 돌아갈 주소가 `192.168.x.x` 같은 IP 면 Redirect URLs 에 `exp://**` 가 있어도 받지 않고 Site URL 로 보낸다. 그러면 iOS 에 "주소가 유효하지 않기 때문에 열 수 없습니다"가 뜬다.

## 로그인 없이 둘러보기

시작 화면의 "로그인 없이 둘러보기" 버튼은 Supabase 익명 로그인으로 들어간다. 익명 계정도 `authenticated` 역할이라 화면과 서버 함수가 구글 로그인과 똑같이 동작한다.

Supabase 대시보드에서 Authentication → Sign In / Providers → "Allow anonymous sign-ins" 를 켜야 한다. 꺼져 있으면 버튼을 눌러도 "로그인하지 못했어요"가 뜬다.

익명 계정은 로그아웃하면 다시 들어갈 수 없다. 다음에 누르면 빈 새 계정이 생긴다. 남은 익명 계정은 Authentication → Users 에서 지운다.

## 알림

`push.ts`가 로그인 뒤 알림 권한을 묻고 기기를 등록한다(N-1). 보내는 쪽은 서버 함수 `send-reminders`(매일 09:00 KST).

등록하려면 Expo 프로젝트 ID 가 필요하다. expo.dev 에서 프로젝트를 만들고 ID 를 `.env.local`에 넣는다. 없으면 알림만 건너뛰고 앱은 그대로 동작한다.

```
EXPO_PUBLIC_EAS_PROJECT_ID=
```

안드로이드 Expo Go 는 푸시 알림을 지원하지 않아 등록하지 않는다(개발 빌드 필요).

## 화면별로 쓰는 API

| 화면 | 하는 일 | API |
| --- | --- | --- |
| 상층부 | 반려식물 보여주기(여러 그루) | U-2 목록 → 그루마다 U-3 상세(엘프·관리 정보) |
| 상층부 | + 깃발: 반려식물 등록 | P-1 업로드 → I-1 식별 → U-1 등록 |
| 상층부 | 반려식물 눌러서 진단 박스 보기 | U-2 목록(최근 진료) + U-3 상세(관리 정보) |
| 상층부 | 검진 버튼 | P-1 업로드 → H-1 검진 |
| 상층부 | 삭제 버튼 | U-5 삭제 |
| 홈(하층부) | + 깃발: 식물 수집 | P-1 업로드 → I-1 식별 → I-2 수집 저장 |
| 홈(하층부) | 메인 캐릭터 고르기 | C-2a(모은 식물류) · 저장은 아래 참고 |
| 비석 | 가계도 아이콘 켜기, 눌러서 설명 | C-1 + C-2a |
| 샘 | 식별·검진 기다리는 동안 미미르 표시 | 없음 |

화면이 아직 없어서 안 쓰는 API: P-2 사진 URL, I-3a·I-3b 수집 기록(홈에 최근 수집 목록이 아직 없음), C-2·C-3·C-4 도감 상세, U-4 반려식물 수정, L-1~L-4 돌봄 기록, H-2·H-3 검진 기록.

## 서버에는 있고 화면에서 아직 안 쓰는 값

1. 홈 메인 캐릭터: `from('profiles').update({ main_character_id })`. 지금은 앱을 끄면 처음 값으로 돌아감.
2. 반려식물 아이콘 위치: `user_plants.pos_x`, `pos_y`(디자인 좌표 360×800 기준). 지금은 앱을 끄면 처음 자리로 돌아감.
3. `user_plant_status` 의 `species_id`, `character_id`. 지금은 U-3 을 한 번 더 부름.

## 앱 쪽에 아직 없는 것

- I-1 후보 고르는 화면이 없어 1순위를 자동 선택함.
- U-1 별명 입력 화면이 없어 종 이름을 별명으로 넣음.
- 로그아웃 버튼이 없음. 만들면 로그아웃 직전에 N-2(기기 해제)를 부른다.
- 알림 켜기·끄기(N-3) 화면이 없고, 알림을 눌러도 식물함이 따로 열리지 않음.
