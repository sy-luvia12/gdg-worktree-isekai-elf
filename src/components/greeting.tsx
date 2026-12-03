import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import * as api from '@/api';
import { getWeather } from '@/api/weather';
import { PORTRAITS } from '@/components/portraits';
import { type GreetingLine, greetingLines } from '@/utils/greeting';

// 화면 위에 대화창을 띄워 먼저 말을 건다. 누를 때마다 다음 말, 마지막에 닫힘. 앱을 켠 동안 한 번씩만 나옴.
// plant: 들어오자마자 가진 캐릭터 중 하나가. mimir: 맨 아래층(샘)에 처음 내려갔을 때 날씨 당부와 의뢰를.
// 화면 파일과 따로 두려고 대화창 모양(obj_textbox 300×270, 덮어 쓰는 칸)을 여기에도 둠.
export function Greeting({ who }: { who: 'plant' | 'mimir' }) {
  const { width } = useWindowDimensions();
  const s = width / 360;
  const [lines, setLines] = useState<GreetingLine[]>([]);

  useEffect(() => {
    let alive = true;
    // 데이터를 못 읽으면 인사 없이 넘어감
    Promise.all([who === 'mimir' ? getWeather() : null, api.getCharacters(), api.getMyCharacterCollection(), api.getMyPlants()])
      .then((data) => alive && setLines(greetingLines(...data).filter((l) => (l.speaker === 'mimir') === (who === 'mimir'))))
      .catch((e) => console.warn('인사말을 만들지 못함', e));
    return () => {
      alive = false;
    };
  }, [who]);

  if (!lines[0]) return null;
  const portrait = PORTRAITS[lines[0].speaker ?? ''];
  const box = (x: number, y: number, w: number, h: number) =>
    ({ position: 'absolute', left: x * s, top: y * s, width: w * s, height: h * s }) as const;

  return (
    <Pressable style={[StyleSheet.absoluteFill, styles.dim]} onPress={() => setLines(lines.slice(1))}>
      {/* 누가 말하는지: 미미르는 오른쪽, 반려식물의 캐릭터는 왼쪽. 발치는 대화창 뒤로 살짝 겹침 */}
      {portrait && (
        <Image
          source={portrait}
          contentFit="contain"
          style={[styles.portrait, { width: 180 * s, height: 180 * s, bottom: 32 + 225 * s, marginLeft: (lines[0].speaker === 'mimir' ? -10 : -170) * s }]}
        />
      )}
      {/* 대사가 바뀔 때마다 상자가 살짝 올라오며 다시 나타나, 넘어간 것을 알 수 있게 */}
      <Animated.View
        key={`${lines[0].title}|${lines[0].body}`}
        entering={FadeInDown.duration(250)}
        style={[styles.dialog, { width: 300 * s, height: 270 * s, marginLeft: -150 * s }]}
      >
        <Image source={require('@/assets/images/dummy/object/obj_textbox.png')} style={StyleSheet.absoluteFill} />
        <View style={[box(46, 18, 208, 30), styles.cover]}>
          <Text style={styles.title} numberOfLines={1}>{lines[0].title}</Text>
        </View>
        <View style={[box(15, 71, 270, 177), styles.cover, { padding: 12 * s }]}>
          <Text style={styles.body}>{`${lines[0].body}\n\n(눌러서 ${lines.length > 1 ? '계속' : '닫기'})`}</Text>
        </View>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  dim: { backgroundColor: 'rgba(0,0,0,0.65)' },
  portrait: { position: 'absolute', left: '50%' },
  dialog: { position: 'absolute', left: '50%', bottom: 32 },
  cover: { backgroundColor: '#777777', alignItems: 'center', justifyContent: 'center' },
  title: { color: '#fff', fontSize: 16 },
  body: { color: '#fff', fontSize: 15, lineHeight: 22, textAlign: 'center' },
});
