// 수집·등록 결과에서 미미르가 하는 첫마디. Claude를 부르지 않고 가계도(C-1)로 만든다.
// 문장 틀은 docs/MIMIR_PROMPT.md 의 collect·register 예시를 따른다.
import type { Character } from '@/api';
import { PERSONAL_NAMES } from '@/utils/names';

// 받침이 있으면 a, 없으면 b. 한글이 아니면 받침 없는 것으로 본다.
const josa = (word: string, a: string, b: string) => {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  return code >= 0 && code <= 11171 && code % 28 > 0 ? a : b;
};
const iRa = (w: string) => w + josa(w, '이라', '라');
const gwa = (w: string) => w + josa(w, '과', '와');
const iGa = (w: string) => w + josa(w, '이', '가');

const MAGNOLIA = 'c555';

/** 수집(collect)이면 가문·핏줄을, 등록(register)이면 가문과 돌봄 당부를 말한다. */
export function mimirLine(
  scene: 'collect' | 'register',
  name: string,
  characterId: string | null,
  characters: Character[],
): string {
  const byId = (id: string | null) => characters.find((c) => c.id === id);
  const child = byId(characterId);
  const opening = `${iRa(name)}…`;

  if (scene === 'register') {
    const family = child ? ` <${child.name}> 가문의 영혼이로군.` : ' 낯선 영혼이로군.';
    const own = child && PERSONAL_NAMES[child.id];
    return own ? `${opening}${family} ${iGa(own)} 자네 곁에 머물 걸세. 잘 돌보게.` : `${opening}${family} 이제 자네가 돌보게.`;
  }

  if (!child) return `${opening} 아직 어느 가문인지 알 수 없는 영혼이로군. 비석에 남겨 두겠네.`;
  const head = `${opening} 이 영혼은 <${child.name}> 가문의 것이로군.`;
  const parent = byId(child.parent_id);
  const grandparent = byId(parent?.parent_id ?? null);
  if (!parent || !grandparent) return `${head} 비석으로 돌려보내겠네.`;

  if (child.id === MAGNOLIA) {
    return `${head} ${grandparent.name}에서 가장 먼저 갈라져 나온 오래된 핏줄이지. 비석으로 돌려보내겠네.`;
  }
  const siblings = characters.filter((c) => c.parent_id === grandparent.id && c.id !== parent.id).map((c) => c.name);
  const split = siblings.length ? ` 먼 옛날 ${grandparent.name}에서 ${gwa(siblings.join(', '))} 갈라섰지.` : '';
  return `${head} ${parent.name}의 핏줄로,${split || ` ${grandparent.name}에서 이어졌지.`} 비석으로 돌려보내겠네.`;
}

/** 처음 만난 아이를 소개하는 말. 개인 이름이 없는 아이는 이름 없이 말함. */
export function unlockLine(characterId: string): string {
  const own = PERSONAL_NAMES[characterId];
  return own
    ? `자네와는 처음 만나는 아이로군. 이 아이의 이름은 ${iRa(own)}네. 반갑게 맞아 주게.`
    : '자네와는 처음 만나는 아이로군. 반갑게 맞아 주게.';
}

/** 이미 만난 아이를 또 찾았을 때 하는 말 */
export function againLine(characterId: string): string {
  const own = PERSONAL_NAMES[characterId];
  return own
    ? `${own}${josa(own, '이로군', '로군')}. 이미 비석에 새겨 둔 아이라네. 다시 만나니 반갑네.`
    : '이미 비석에 새겨 둔 가문이로군. 다시 만나니 반갑네.';
}
