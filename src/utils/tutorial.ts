// 처음 들어온 사람에게 조작법만 보여주는 투어의 대사. 의뢰나 다른 캐릭터 대사를 섞지 않고 기능만 간단히 설명한다.
// 순서는 world.tsx의 TOUR 좌표와 맞춘다.
// 말하는 이는 기본 메인 캐릭터 슈나(c413) = 나무에 묶여 봉인된 여신님. 평범한 반말인데 설명하기 살짝 귀찮아하는 말투.
// 첫마디는 이야기 만화 마지막의 좋아·싫어(어느 쪽이든 투어로 이어짐)를 받는 말. 검은 화면에 대화창만 뜸.
export const TOUR_SPEAKER = 'c413';
// 줄 바꿈(\n)은 대화창 글 칸(폭 260, 15pt)에 한글 18자 안팎이 들어가는 걸 기준으로 뜻이 끊기지 않는 곳에 넣음
export const TOUR_LINES = [
  '좋든 싫든 어차피 해야 돼.\n길게 안 할게.',
  '까마귀 깃발을 누르면 오딘의 눈이 열려.\n카메라야. 식물을 찍으면 뭔지 알아내서\n도감에 넣어 줘. 그게 다야.',
  '화분 깃발도 오딘의 눈이 열려.\n이건 찍은 식물을 반려식물로\n등록하는 거고. 알겠지?',
  '이건 나. 나무에 묶여 봉인된 여신이야.\n그래서 어디 못 가.\n날 누르면 모은 캐릭터 중 하나로\n바꿔 세워 둘 수 있어.\n…굳이 안 바꿔도 되고.',
  '여긴 지금까지 만난 식물 가문이\n적히는 도감. 보면 알 거야.',
  '미미르 아저씨는 샘 지키느라 못 나와.\n식물 식별이랑 건강검진은 아저씨가 해.\n심심하면 눌러서 말 걸어 보든가.',
  '내가 묶인 이 나무에는 반려식물이\n여섯 자리까지 앉아. 길게 누르면\n자리를 옮기고, 짧게 누르면\n물·영양제·분갈이를 챙길 수 있어.\n매일 챙기는 건… 뭐, 네 몫이야.',
  '…끝. 설명 길었다. 이제 알아서 해 봐.',
] as const;

// ponytail: 폰에만 저장(기기마다 다시 보여줌). 기기 간 맞추려면 profiles 에 칸을 추가해야 함.
// v3: 테스트 중 "봤음"으로 저장된 기기가 있어 키를 바꿔 다시 리셋함.
const SEEN_KEY = 'tutorialSeenV3';

export const isTutorialSeen = (): boolean => globalThis.localStorage?.getItem(SEEN_KEY) === '1';
export const markTutorialSeen = (): void => globalThis.localStorage?.setItem(SEEN_KEY, '1');

// login-gate 가 로그인 직후(구글 첫 가입 또는 로그인 없이 둘러보기) 판단해서 world.tsx가 마운트되기 전에 미리 적어 두는 값.
// 투어는 이 두 경우에만 보여야 해서, world.tsx는 기기 저장값(isTutorialSeen)뿐 아니라 이 값도 함께 확인한다.
export let tutorialEligible = false;
export const setTutorialEligible = (v: boolean): void => {
  tutorialEligible = v;
};

// 투어가 끝나면(또는 건너뛰면) login-gate에 알려, 그제서야 접속 인사를 보여주게 함(투어 → 인사 순서를 지키기 위함).
let tourDoneListener: (() => void) | null = null;
export const watchTourDone = (fn: (() => void) | null): void => {
  tourDoneListener = fn;
};
export const notifyTourDone = (): void => tourDoneListener?.();
