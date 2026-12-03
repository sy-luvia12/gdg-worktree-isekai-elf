import { Image } from 'expo-image';
import { useEffect, useRef, useState } from 'react';
import { type GestureResponderEvent, Pressable, StyleSheet, Text, useWindowDimensions } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

const W = 360; // 디자인 폭
const MANGA_H = 9600; // manga.png 360x9600: 컷을 세로로 이은 한 장
// 컷마다 그림+글 덩어리의 세로 가운데(디자인 px). 0 = 표지(태피스트리), 1~7 = 이야기
const CUTS = [399, 1648, 2905, 4167, 5431, 6687, 7945, 9179];
const SLIDE_MS = 1000; // 컷 넘김
const FADE_MS = 1000; // 만화·배경이 나타나고 사라지는 시간
const HINT_MS = 3000; // 이만큼 가만히 있으면 화살표
const SWIPE = 30; // 이만큼(화면 px) 밀어야 넘어감

// 로그인 직후 이야기 만화. 다 보면 onDone → 배경까지 사라지고 아래 화면이 드러남
export function StartComic({ onDone }: { onDone: () => void }) {
  const { width, height } = useWindowDimensions();
  const s = width / W;
  const viewH = height / s;
  const offset = (k: number) => Math.min(Math.max(CUTS[k] - viewH / 2, 0), MANGA_H - viewH);

  const y = useSharedValue(offset(0));
  const comic = useSharedValue(0);
  const bg = useSharedValue(1);
  const blink = useSharedValue(0);
  const [cut, setCut] = useState(0);
  const [hint, setHint] = useState(false);
  const busy = useRef(true); // 움직이는 중엔 입력 무시
  const at = useRef(0); // 지금 컷 (제스처 콜백에서 최신 값을 읽으려고 ref)

  const go = (k: number) => {
    if (busy.current || k < 1 || k >= CUTS.length) return; // 1 = 첫 컷. 표지로는 못 돌아감
    busy.current = true;
    setHint(false);
    at.current = k;
    setCut(k);
    y.value = withTiming(offset(k), { duration: SLIDE_MS, easing: Easing.inOut(Easing.quad) });
    setTimeout(() => (busy.current = false), SLIDE_MS);
  };

  const finish = () => {
    busy.current = true;
    setHint(false);
    comic.value = withTiming(0, { duration: FADE_MS });
    bg.value = withDelay(FADE_MS + 1000, withTiming(0, { duration: FADE_MS }, (done) => done && scheduleOnRN(onDone)));
  };

  // 나타나고 1초 뒤 첫 컷으로
  useEffect(() => {
    comic.value = withTiming(1, { duration: FADE_MS });
    const t = setTimeout(() => {
      busy.current = false;
      go(1);
    }, FADE_MS + 1000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 컷이 바뀌고 3초 동안 아무것도 안 하면 화살표가 1초 주기로 깜빡임
  useEffect(() => {
    if (cut < 1 || cut === CUTS.length - 1) return; // 마지막 컷은 넘길 곳이 없어 화살표 없음
    const t = setTimeout(() => setHint(true), SLIDE_MS + HINT_MS);
    return () => clearTimeout(t);
  }, [cut]);
  useEffect(() => {
    blink.value = hint ? withRepeat(withSequence(withTiming(1, { duration: 500 }), withTiming(0, { duration: 500 })), -1) : withTiming(0, { duration: 150 });
  }, [hint, blink]);

  // 마지막 컷에서는 좋아·싫어 중 하나를 눌러야 끝남(어느 쪽이든 그대로 이어짐)
  const next = () => go(at.current + 1);
  const prev = () => go(at.current - 1);
  const onTap = (e: GestureResponderEvent) => {
    if (e.nativeEvent.locationY > height / 2) next(); // 아래쪽을 누르면 다음
  };
  const answer = () => {
    if (!busy.current) finish();
  };
  // 손가락을 위로 밀면 다음 컷, 아래로 밀면 앞 컷
  const pan = usePanGesture({
    activeOffsetY: [-10, 10],
    onDeactivate: (e) => {
      'worklet';
      if (e.translationY < -SWIPE) scheduleOnRN(next);
      else if (e.translationY > SWIPE) scheduleOnRN(prev);
    },
  });

  const bgStyle = useAnimatedStyle(() => ({ opacity: bg.value }));
  const comicStyle = useAnimatedStyle(() => ({ opacity: comic.value, transform: [{ translateY: -y.value * s }] }));
  const arrowStyle = useAnimatedStyle(() => ({ opacity: blink.value }));

  return (
    <GestureDetector gesture={pan}>
      <Animated.View style={[StyleSheet.absoluteFill, bgStyle]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onTap}>
          <Image source={require('@/assets/images/dummy/start/base.png')} style={StyleSheet.absoluteFill} contentFit="cover" />
          <Animated.View style={[{ width, height: MANGA_H * s }, comicStyle]}>
            <Image source={require('@/assets/images/dummy/start/manga.png')} style={StyleSheet.absoluteFill} />
            {/* 마지막 컷의 빈 상자(안쪽 x 33~326, y 9042~9254) 한가운데에 좋아·싫어를 나란히. 만화와 함께 움직이고 함께 사라짐 */}
            {['좋아', '싫어'].map((label, i) => (
              <Pressable
                key={label}
                style={({ pressed }) => [styles.yesno, { left: (180 - 126 + i * 132) * s, top: (9148 - 24) * s, width: 120 * s, height: 48 * s }, pressed && styles.pressed]}
                onPress={answer}
                disabled={cut !== CUTS.length - 1}
                accessibilityRole="button"
              >
                <Image source={require('@/assets/images/dummy/start/obj_yesnobtn.png')} style={StyleSheet.absoluteFill} />
                <Text style={[styles.label, { fontSize: 16 * s }]}>{label}</Text>
              </Pressable>
            ))}
          </Animated.View>
          <Animated.View style={[{ position: 'absolute', left: (W / 2 - 10) * s, bottom: 40 * s, width: 20 * s, height: 22 * s }, arrowStyle]}>
            <Image source={require('@/assets/images/dummy/start/obj_down.png')} style={StyleSheet.absoluteFill} />
          </Animated.View>
        </Pressable>
      </Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  pressed: { transform: [{ scale: 0.95 }] },
  // 글자는 판 한가운데(가로·세로). 안드로이드는 글꼴 위아래 여백까지 빼야 세로로 가운데 옴
  yesno: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  label: { color: '#fff', textAlign: 'center', includeFontPadding: false, textAlignVertical: 'center' },
});
