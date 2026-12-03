import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import * as api from '@/api';
import { getWeather } from '@/api/weather';
import { DialogBox } from '@/components/dialog-box';
import { PORTRAITS } from '@/components/portraits';
import { type GreetingLine, greetingLines } from '@/utils/greeting';

// 들어오면 화면 위에 대화창을 띄워 먼저 말을 건다. 누를 때마다 다음 말, 마지막에 닫힘. 앱을 켠 동안 한 번만 나옴.
// 순서: 미미르의 날씨 당부 → 오늘의 의뢰 → 가진 캐릭터 중 하나.
export function Greeting() {
  const { width } = useWindowDimensions();
  const s = width / 360;
  const [lines, setLines] = useState<GreetingLine[]>([]);

  useEffect(() => {
    let alive = true;
    // 데이터를 못 읽으면 인사 없이 넘어감
    Promise.all([getWeather(), api.getCharacters(), api.getMyCharacterCollection(), api.getMyPlants()])
      .then((data) => alive && setLines(greetingLines(...data)))
      .catch((e) => console.warn('인사말을 만들지 못함', e));
    return () => {
      alive = false;
    };
  }, []);

  if (!lines[0]) return null;
  const portrait = PORTRAITS[lines[0].speaker ?? ''];
  return (
    // 화면이 먼저 뜨고 잠시 뒤 어둠과 대화가 슥 번지듯 나타남. 다음 말부터는 대화창만 살짝 올라옴
    <Animated.View entering={FadeIn.delay(900).duration(700)} style={StyleSheet.absoluteFill}>
      <Pressable style={[StyleSheet.absoluteFill, styles.dim]} onPress={() => setLines(lines.slice(1))}>
        {/* 누가 말하는지: 미미르는 오른쪽, 캐릭터는 왼쪽. 발치는 대화창 뒤로 살짝 겹침 */}
        {portrait && (
          <Animated.View key={lines[0].speaker} entering={FadeIn.duration(400)} style={StyleSheet.absoluteFill} pointerEvents="none">
            <Image
              source={portrait}
              contentFit="contain"
              style={[styles.portrait, { width: 180 * s, height: 180 * s, bottom: 32 + 225 * s, marginLeft: (lines[0].speaker === 'mimir' ? -10 : -170) * s }]}
            />
          </Animated.View>
        )}
        <DialogBox s={s} id={`${lines[0].title}|${lines[0].body}`} title={lines[0].title}>
          <Text style={styles.body}>{lines[0].body}</Text>
        </DialogBox>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  dim: { backgroundColor: 'rgba(0,0,0,0.65)' },
  portrait: { position: 'absolute', left: '50%' },
  body: { color: '#fff', fontSize: 15, lineHeight: 22, textAlign: 'center' },
});
