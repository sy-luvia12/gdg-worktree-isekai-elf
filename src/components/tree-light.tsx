import { useEffect } from 'react';
import { StyleSheet } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  useAnimatedProps,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, RadialGradient, Stop } from 'react-native-svg';

import { CLIMB_STEP_MS } from '@/utils/climb';

export type LightNode = { x: number; y: number; size: number }; // 노드 중심과 지름(bg_master 디자인 px)

const W = 360;
const ACircle = Animated.createAnimatedComponent(Circle);
const FADE_IN_MS = 460;
const FADE_OUT_MS = 800;

// 비석을 어둡게 하고, 둥근 빛이 뿌리에서 새 아이까지 한 노드씩 옮겨 감. 새 아이에만 남음.
export function TreeLight({ s, nodes, delay, shade }: {
  s: number;
  nodes: LightNode[];
  delay: number;
  shade: { top: number; height: number }; // 그릴 구간(디자인 px)
}) {
  return (
    <Animated.View
      pointerEvents="none"
      entering={FadeIn.delay(delay - 400).duration(400)}
      style={[styles.shade, { top: shade.top * s, height: shade.height * s }]}
    >
      <Svg width={W * s} height={shade.height * s} viewBox={`0 ${shade.top} ${W} ${shade.height}`}>
        <Defs>
          {/* 중간 값을 촘촘히 두어 둥근 빛이 고리 없이 사라지게 */}
          <RadialGradient id="orb">
            <Stop offset="0" stopColor="#ffe0a0" stopOpacity="0.69" />
            <Stop offset="0.15" stopColor="#ffd17a" stopOpacity="0.57" />
            <Stop offset="0.3" stopColor="#ffbd58" stopOpacity="0.41" />
            <Stop offset="0.45" stopColor="#f7a63f" stopOpacity="0.27" />
            <Stop offset="0.6" stopColor="#ee9231" stopOpacity="0.16" />
            <Stop offset="0.75" stopColor="#e48229" stopOpacity="0.08" />
            <Stop offset="0.9" stopColor="#dc7624" stopOpacity="0.02" />
            <Stop offset="1" stopColor="#dc7624" stopOpacity="0" />
          </RadialGradient>
        </Defs>
        {nodes.map((n, i) => (
          <Glow key={i} node={n} at={delay + i * CLIMB_STEP_MS} last={i === nodes.length - 1} />
        ))}
      </Svg>
    </Animated.View>
  );
}

/** 닿은 노드에 번지는 둥근 빛. 새 아이는 한 번 크게 피어난 뒤 숨 쉬듯 빛남. */
function Glow({ node, at, last }: { node: LightNode; at: number; last: boolean }) {
  const t = useSharedValue(0); // 밝기
  const swell = useSharedValue(0); // 크기: 작게 피어나서, 꺼질 때는 살짝 더 퍼지며 사라짐
  const bloom = useSharedValue(0);
  useEffect(() => {
    const soft = Easing.inOut(Easing.sin);
    const fadeIn = { duration: FADE_IN_MS, easing: soft };
    const breathe = { duration: 900, easing: soft };
    t.value = withDelay(
      at,
      last
        ? withSequence(withTiming(1, fadeIn), withRepeat(withSequence(withTiming(0.72, breathe), withTiming(1, breathe)), -1))
        : // 지나가는 노드: 다음 노드가 밝아지는 동안 천천히 꺼져 빛이 옮겨 가는 것처럼 보임
          withSequence(withTiming(1, fadeIn), withTiming(0, { duration: FADE_OUT_MS, easing: soft })),
    );
    swell.value = withDelay(
      at,
      last
        ? withTiming(1, fadeIn)
        : withSequence(withTiming(1, fadeIn), withTiming(1.35, { duration: FADE_OUT_MS, easing: soft })),
    );
    if (last) bloom.value = withDelay(at, withTiming(1, { duration: 1300, easing: Easing.out(Easing.sin) }));
  }, [at, last, t, swell, bloom]);

  const radius = node.size * (last ? 2.1 : 1.25);
  const glow = useAnimatedProps(() => ({ opacity: t.value, r: radius * (0.55 + 0.45 * swell.value) }));
  const wave = useAnimatedProps(() => ({
    opacity: 0.6 * Math.sin(Math.PI * bloom.value), // 0에서 서서히 나타났다 서서히 사라짐
    r: node.size * (1 + bloom.value * 3),
  }));
  return (
    <>
      <ACircle cx={node.x} cy={node.y} fill="url(#orb)" animatedProps={glow} />
      {last && <ACircle cx={node.x} cy={node.y} fill="url(#orb)" animatedProps={wave} />}
    </>
  );
}

const styles = StyleSheet.create({
  shade: { position: 'absolute', left: 0, right: 0, backgroundColor: 'rgba(24, 14, 8, 0.48)', overflow: 'hidden' },
});
