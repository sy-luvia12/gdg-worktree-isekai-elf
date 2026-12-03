// 돌봄 버튼 세 개(물·영양제·분갈이)의 정의와 판단. 대사는 반려 엘프의 말(하게체).
import type { UserPlantStatus } from '@/api';
import { kstDate } from '@/utils/greeting';

export type CareKind = 'water' | 'nutrient' | 'repot';

/** last·next 는 U-2(user_plant_status)의 칸 이름 */
export const CARE = {
  water: {
    label: '물 줬어',
    last: 'last_watered_at',
    next: 'next_water_on',
    thanks: '고맙네, 시원하군.',
    ask: '다음 물은',
    again: '오늘은 이미 마셨다네. 마음만 받겠네.',
  },
  nutrient: {
    label: '영양제',
    last: 'last_nutrient_at',
    next: 'next_nutrient_on',
    thanks: '고맙네, 기운이 나는군.',
    ask: '다음 영양제는',
    again: '오늘은 이미 챙겨 받았다네. 과하면 탈이 난다네.',
  },
  repot: {
    label: '분갈이',
    last: 'last_repot_at',
    next: 'next_repot_on',
    thanks: '고맙네, 새 흙이 포근하군.',
    ask: '다음 분갈이는',
    again: '오늘 이미 옮겨 심지 않았는가. 뿌리를 좀 쉬게 해 주게.',
  },
} as const satisfies Record<CareKind, { last: keyof UserPlantStatus; next: keyof UserPlantStatus; [text: string]: string }>;

/** 오늘(KST) 이미 기록했는지. 하루에 한 번만 남긴다. */
export const doneToday = (lastAt: string | null, now = Date.now()) => lastAt !== null && kstDate(lastAt) === kstDate(now);

/** 돌봄을 받은 뒤의 인사. 주기가 없으면 서버의 다음 날짜가 null 이라 날짜를 말하지 않는다. */
export function careThanks(kind: CareKind, nextOn: string | null, now = Date.now()): string {
  const { thanks, ask } = CARE[kind];
  if (!nextOn) return thanks;
  const [year, month, day] = nextOn.split('-').map(Number);
  // 분갈이는 해를 넘기는 일이 많아 올해가 아니면 연도도 말한다
  const when = year === Number(kstDate(now).slice(0, 4)) ? `${month}월 ${day}일` : `${year}년 ${month}월 ${day}일`;
  return `${thanks}\n${ask} ${when}에 부탁하네.`;
}
