import { Canvas, Group, Rect, Shader, Skia, useClock } from '@shopify/react-native-skia';
import { useEffect, useMemo } from 'react';
import { StyleSheet } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';

import { DIM_OUT_MS, drainDuration, fillDuration, fillSpan, type Hole, holeUniforms } from '@/utils/liquid';
import { LIQUID_SKSL } from '@/utils/liquid-shader';

const W = 360;

// 비석을 어둡게 하고, 뒤에서 핏빛 물이 화면 전체에 서서히 차오른다. 물은 길 위의 노드 구멍으로만 보인다.
// draining 이 되면 수면이 다시 내려가고 어둠도 걷힘.
export function TreeLiquid({ s, holes, delay, draining, shade }: {
  s: number;
  holes: Hole[];
  delay: number;
  draining: boolean;
  shade: { top: number; height: number }; // 그릴 구간(디자인 px)
}) {
  const effect = useMemo(() => Skia.RuntimeEffect.Make(LIQUID_SKSL), []);
  const clock = useClock(); // 물결이 흐르는 시간(ms)
  const span = useMemo(() => fillSpan(holes), [holes]);
  const packed = useMemo(() => holeUniforms(holes), [holes]);
  const surface = useSharedValue(span.from);
  const stir = useSharedValue(0); // 수면이 움직이는 동안 크게 출렁임
  const dim = useSharedValue(1);

  useEffect(() => {
    if (draining) {
      const ms = drainDuration(holes);
      stir.value = withTiming(0.8, { duration: 300 });
      surface.value = withTiming(span.from, { duration: ms, easing: Easing.in(Easing.quad) });
      dim.value = withDelay(ms, withTiming(0, { duration: DIM_OUT_MS }));
      return;
    }
    const ms = fillDuration(holes);
    stir.value = withDelay(delay, withTiming(1, { duration: 400 }));
    surface.value = withDelay(delay, withTiming(span.to, { duration: ms, easing: Easing.bezier(0.3, 0, 0.35, 1) }));
    // 다 차면 잔잔해짐
    stir.value = withDelay(delay + ms - 300, withTiming(0.35, { duration: 1400 }));
  }, [draining, delay, holes, span, surface, stir, dim]);

  const fade = useAnimatedStyle(() => ({ opacity: dim.value }));
  const uniforms = useDerivedValue(() => ({
    holes: packed,
    surface: surface.value,
    time: (clock.value / 1000) * 0.7, // 물결도 느긋하게
    stir: stir.value,
    alpha: 1,
  }));

  return (
    <Animated.View
      pointerEvents="none"
      entering={FadeIn.delay(delay - 400).duration(400)}
      style={[styles.box, { top: shade.top * s, height: shade.height * s }]}
    >
      <Animated.View style={[StyleSheet.absoluteFill, styles.shade, fade]} />
      <Canvas style={StyleSheet.absoluteFill}>
        <Group transform={[{ scale: s }, { translateY: -shade.top }]}>
          {effect && (
            <Rect x={0} y={shade.top} width={W} height={shade.height}>
              <Shader source={effect} uniforms={uniforms} />
            </Rect>
          )}
        </Group>
      </Canvas>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  box: { position: 'absolute', left: 0, right: 0, overflow: 'hidden' },
  shade: { backgroundColor: 'rgba(24, 14, 8, 0.48)' },
});
