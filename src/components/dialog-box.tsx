import { Image } from 'expo-image';
import type { ReactNode } from 'react';
import { type StyleProp, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

// 화면 아래의 대화창(obj_textbox.png 360×270: 위에 이름 칸, 아래에 글 칸). 그림이 바뀌면 여기 칸 좌표만 맞춤.
// id 가 바뀔 때마다 상자가 살짝 올라오며 다시 나타나, 다음 대사로 넘어간 것을 알 수 있음.
export function DialogBox({ s, id, title, bodyStyle, bottom, children }: {
  s: number;
  bottom?: number; // 화면 아래에서 띄울 거리(px). 기본 32
  id: string;
  title: string;
  bodyStyle?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const area = (x: number, y: number, w: number, h: number) =>
    ({ position: 'absolute', left: x * s, top: y * s, width: w * s, height: h * s }) as const;
  return (
    <Animated.View key={id} entering={FadeInDown.duration(250)} style={[styles.dialog, { width: 360 * s, height: 270 * s, marginLeft: -180 * s }, bottom !== undefined && { bottom }]}>
      <Image source={require('@/assets/images/dummy/object/obj_textbox.png')} style={StyleSheet.absoluteFill} />
      <View style={[area(80, 19, 201, 36), styles.center]}>
        <Text style={styles.title} numberOfLines={1}>{title}</Text>
      </View>
      <View style={[area(44, 66, 272, 185), styles.center, { padding: 6 * s }, bodyStyle]}>{children}</View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  dialog: { position: 'absolute', left: '50%', bottom: 32 },
  center: { alignItems: 'center', justifyContent: 'center' },
  title: { color: '#fff', fontSize: 16 },
});
