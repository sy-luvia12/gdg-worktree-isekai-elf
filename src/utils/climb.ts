// 첫 발견 연출: 뿌리에서 새로 만난 식물류까지 불이 차례로 켜지는 길.
import type { Character } from '@/api';

export const CLIMB_STEP_MS = 430; // 노드 하나를 올라가는 시간
export const CLIMB_HOLD_MS = 1300; // 새 아이에 닿은 뒤 머무는 시간

/** 뿌리 → … → id 순서의 노드 id. 부모 정보가 고리처럼 이어져도 멈춘다. */
export function climbPath(characters: Pick<Character, 'id' | 'parent_id'>[], id: string): string[] {
  const parents = new Map(characters.map((c) => [c.id, c.parent_id]));
  const path: string[] = [];
  for (let at: string | null | undefined = id; at && parents.has(at) && !path.includes(at); at = parents.get(at)) {
    path.unshift(at);
  }
  return path;
}
