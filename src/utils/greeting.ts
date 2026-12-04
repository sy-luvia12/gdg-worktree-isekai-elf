// 먼저 거는 말. 미미르: 날씨 당부 → 오늘의 의뢰. 엘프: 들어왔을 때 가진 아이 하나의 상태나 사실. 모두 하게체.
import type { Character, CharacterCollection, UserPlantStatus } from '@/api';
import type { Weather } from '@/api/weather';
import { PERSONAL_NAMES } from '@/utils/names';
import { ELF_FACTS } from '@/utils/talk';

/** speaker: 대화창 위에 그릴 이. 'mimir' 또는 식물류 id, 그림이 없으면 null */
export type GreetingLine = { title: string; body: string; speaker: string | null };

/** 한국 날짜 YYYY-MM-DD */
export const kstDate = (time: number | string) => new Date(new Date(time).getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);

/** 탈 없는 날의 인사. 들를 때마다 하나를 고른다. 맑음·흐림이 섞이므로 하늘 모양은 말하지 않는다. */
export const FINE_DAY = [
  (min: number, max: number) => `오늘은 ${min}도에서 ${max}도라네. 아이들을 돌보기 좋은 날이로군.`,
  (min: number, max: number) => `샘물이 잔잔한 날이로군. ${min}도에서 ${max}도, 흙이 마르진 않았는지 한 번 살펴보게.`,
  (_: number, max: number) => `왔는가. 오늘은 ${max}도까지 오른다네. 잎에 앉은 먼지를 닦아 주기 좋은 날이지.`,
  (min: number, max: number) => `${min}도에서 ${max}도라, 바람을 쐬어 주기 괜찮은 날일세. 잠시 창을 열어 주게.`,
  (_: number, max: number) => `오늘은 별 탈 없는 날씨일세. 낮에는 ${max}도라네. 자네도 편히 지내게.`,
];

/** 화분에 가장 위험한 것 하나만 당부한다. pick 은 0 이상 1 미만(시험에서 고정). */
export function weatherLine({ code, max, min, rain, wind }: Weather, pick = Math.random()): string {
  const t = (n: number) => Math.round(n);
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return '오늘은 눈 소식이 있네. 밖에 둔 아이는 안으로 들이게.';
  if (min <= 3) return `오늘은 ${t(min)}도까지 떨어진다네. 밖에 둔 아이는 안으로 들이게.`;
  if (rain >= 60) return '오늘은 비 소식이 있네. 밖에 둔 화분에 물이 고이지 않게 살피게.';
  if (wind >= 36) return '오늘은 바람이 거세겠네. 키 큰 화분은 붙들어 두게.';
  if (max >= 30) return `낮에는 ${t(max)}도까지 오른다네. 한낮 볕을 피해 주고 흙이 마르는지 살피게.`;
  return FINE_DAY[Math.floor(pick * FINE_DAY.length)](t(min), t(max));
}

/**
 * 오늘의 의뢰: 오늘 전까지 못 만난 식물류 중 하나. 같은 날에는 같은 아이를 부탁한다.
 * 오늘 만나면 칭찬하고, 다 모았으면 의뢰가 없다.
 */
export function questLine(characters: Character[], collection: CharacterCollection[], today: string): string | null {
  const met = new Map(collection.map((c) => [c.character_id, kstDate(c.first_discovered_at)]));
  const targets = characters
    .filter((c) => c.kind === 'child' && !((met.get(c.id) ?? today) < today))
    .sort((a, b) => a.id.localeCompare(b.id));
  if (targets.length === 0) return null;
  const seed = [...today].reduce((sum, ch) => sum * 31 + ch.charCodeAt(0), 7);
  const target = targets[Math.abs(seed % targets.length)];
  if (met.has(target.id)) return `오늘의 의뢰를 해냈군. <${target.name}> 가문의 아이를 잘 만나고 왔네.`;
  // 설명의 첫 문장을 단서로 준다
  const hint = target.description.split(/(?<=\.)\s/)[0];
  return `오늘은 <${target.name}> 가문의 아이를 찾아와 주게.${hint ? `\n\n단서: ${hint}` : ''}`;
}

/** 돌봐 줄 날이 된(지난 것 포함) 아이가 있으면 가장 오래 기다린 아이가, 없으면 첫 아이가 말한다. */
export function plantLine(plants: UserPlantStatus[], today: string): GreetingLine | null {
  if (plants.length === 0) return null;
  const waiting = plants
    .flatMap((p) =>
      (
        [
          [p.next_water_on, '목이 마르네… 물 한 모금 부탁해도 되겠는가.'],
          [p.next_nutrient_on, '요즘 기운이 없네. 영양제를 챙겨 주겠는가.'],
          [p.next_repot_on, '화분이 좁아졌네. 분갈이를 해 주겠는가.'],
        ] as const
      ).map(([on, body], order) => ({ on, body, order, title: p.nickname, speaker: p.character_id })),
    )
    .filter((c): c is typeof c & { on: string } => c.on !== null && c.on <= today)
    // 물이 가장 급하고, 같은 할 일이면 오래 기다린 순서
    .sort((a, b) => a.order - b.order || a.on.localeCompare(b.on));
  if (waiting[0]) return { title: waiting[0].title, body: waiting[0].body, speaker: waiting[0].speaker };
  return { title: plants[0].nickname, body: '왔는가. 오늘은 기분이 좋다네.', speaker: plants[0].character_id };
}

// 아직 임시 그림뿐인 아이들. 들어올 때 인사에 안 나오고, 비석에서 눌러도 그림을 안 띄움. 디자이너 그림이 들어오면 여기서 뺌.
// c211 은 #27 에서 그림이 들어와 뺌.
export const NO_ART = new Set(['c111', 'c112', 'c113']);

/**
 * 들어왔을 때 말 거는 아이: 가진 캐릭터(모은 식물류와 반려식물) 중 아무나 하나가,
 * 자기 상태나 재미있는 사실 가운데 아무거나 한 가지만 말한다. pick 은 0 이상 1 미만(시험에서 고정).
 */
export function elfLine(
  characters: Character[],
  collection: CharacterCollection[],
  plants: UserPlantStatus[],
  today: string,
  pickWho = Math.random(),
  pickWhat = Math.random(),
): GreetingLine | null {
  const owned = [...new Set([...collection.map((c) => c.character_id), ...plants.flatMap((p) => (p.character_id ? [p.character_id] : []))])]
    .filter((c) => !NO_ART.has(c))
    .sort();
  const id = owned[Math.floor(pickWho * owned.length)];
  if (!id) return null;
  // 반려식물이 있는 아이는 별명으로 부르고 돌봄 상태를 말함. 돌볼 날이 된 그루가 있으면 그 그루가 먼저
  const state = plantLine(plants.filter((p) => p.character_id === id), today);
  const title = state?.title ?? PERSONAL_NAMES[id] ?? characters.find((c) => c.id === id)?.name ?? '';
  const fact = ELF_FACTS[id];
  if (fact && pickWhat >= 0.5) return { title, body: fact, speaker: id };
  return state ?? { title, body: '왔는가. 오늘은 기분이 좋다네.', speaker: id };
}

export function greetingLines(
  weather: Weather | null,
  characters: Character[],
  collection: CharacterCollection[],
  plants: UserPlantStatus[],
  now = Date.now(),
): GreetingLine[] {
  const today = kstDate(now);
  const quest = questLine(characters, collection, today);
  const elf = elfLine(characters, collection, plants, today);
  return [
    { title: '미미르', body: weather ? weatherLine(weather) : '왔는가, 인간의 아이여.', speaker: 'mimir' },
    ...(quest ? [{ title: '미미르의 의뢰', body: quest, speaker: 'mimir' }] : []),
    ...(elf ? [elf] : []),
  ];
}
