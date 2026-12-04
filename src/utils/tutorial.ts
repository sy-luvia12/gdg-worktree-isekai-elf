// 처음 들어온 사람에게 조작법만 보여주는 투어의 대사. 미미르의 의뢰나 다른 캐릭터 대사를 섞지 않고 기능만 간단히 설명한다.
// 순서는 world.tsx의 TOUR 좌표와 맞춘다.
export const TOUR_LINES = [
  '까마귀 깃발을 누르면 오딘의 눈(카메라)이 열려. 식물을 찍으면 어떤 식물인지 알아내고 도감에 저장돼.',
  '화분 깃발을 누르면 오딘의 눈이 열려. 찍은 식물을 반려식물로 등록할 수 있어.',
  '나무에 묶인 봉인된 여신님이야. 눌러서 홈을 지킬 대표 캐릭터를 바꿀 수 있어.',
  '지금까지 만난 식물 가문이 기록되는 도감이야.',
  '미미르는 샘을 지켜야 해서 나오지 못해. 식물 식별과 건강검진을 맡고 있고, 눌러서 말을 걸 수 있어.',
  '나무에는 반려식물이 6자리까지 앉아. 길게 눌러 자리를 옮기고, 짧게 눌러 물·영양제·분갈이를 챙길 수 있어.',
  '수고했어.',
] as const;

// ponytail: 폰에만 저장(기기마다 다시 보여줌). 기기 간 맞추려면 profiles 에 칸을 추가해야 함.
// v2: 테스트 중 "봤음"으로 저장된 기기가 있어 키를 바꿔 한 번 리셋함.
const SEEN_KEY = 'tutorialSeenV2';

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
