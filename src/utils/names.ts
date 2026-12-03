// 식물류 캐릭터의 개인 이름. 가문 이름(characters.name)은 서버 값을 그대로 씀.
// 서버에 이름 칸이 생기면 이 표를 없앰.
export const PERSONAL_NAMES: Record<string, string> = {
  c111: '브리엘',
  c112: '아르티아',
  c113: '세라',
  c211: '리코아',
  c311: '테리아',
  c312: '세티아',
  c411: '시카',
  c412: '긴코',
  c413: '슈나',
  c511: '리자',
  c512: '릴리',
  c513: '코라',
  c514: '키시아',
  c521: '로사',
  c522: '산테',
  c523: '리네',
  c524: '케르시아',
  c525: '라시카',
  c555: '니아',
};

/** 설명 창의 제목: 개인 이름만("로사"). 개인 이름이 없으면 가문 이름. */
export const displayName = ({ id, name }: { id: string; name: string }) => PERSONAL_NAMES[id] ?? name;
