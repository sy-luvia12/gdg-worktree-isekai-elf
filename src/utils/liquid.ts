// 비석 뒤에서 차오르는 물의 시간표. 물은 화면 전체에 한 수면으로 차고, 길 위의 노드 구멍으로만 보인다.
// 좌표는 bg_master 디자인 px. 모양은 liquid-shader.ts 가 그림.

export type Hole = { x: number; y: number; size: number }; // 노드 중심과 지름

export const MAX_HOLES = 10; // 셰이더의 구멍 배열 크기. 가장 긴 길(뿌리 → 진정쌍떡잎 → 식물류)은 8개
const FILL_PX_MS = 20; // 수면이 1px 오르는 시간. 길이 400px 이면 약 8초
const DRAIN_PX_MS = 4;
export const DIM_OUT_MS = 420;

/** 물이 차기 시작하는 높이(뿌리 구멍 바로 아래)와 다 찬 높이(새 아이 구멍 바로 위) */
export function fillSpan(holes: Hole[]): { from: number; to: number } {
  const from = Math.max(...holes.map((h) => h.y + h.size / 2)) + 10;
  const last = holes[holes.length - 1];
  const to = Math.min(...holes.map((h) => h.y - h.size / 2), last.y - last.size / 2) - 30; // 새 아이 구멍도 다 덮고 조금 더 올라감
  return { from, to };
}

export const fillDuration = (holes: Hole[]) => {
  const { from, to } = fillSpan(holes);
  return (from - to) * FILL_PX_MS;
};

export const drainDuration = (holes: Hole[]) => {
  const { from, to } = fillSpan(holes);
  return (from - to) * DRAIN_PX_MS;
};

/** 다 빠지고 어둠이 걷힐 때까지 */
export const drainTotal = (holes: Hole[]) => drainDuration(holes) + DIM_OUT_MS;

/** 셰이더에 넘길 구멍 배열. 빈 칸은 반지름 0. 마지막(새 아이) 구멍은 네 번째 값이 1 */
export function holeUniforms(holes: Hole[]): number[][] {
  return Array.from({ length: MAX_HOLES }, (_, i) => {
    const h = holes[i];
    return h ? [h.x, h.y, h.size / 2 - 1, i === holes.length - 1 ? 1 : 0] : [0, 0, 0, 0];
  });
}
