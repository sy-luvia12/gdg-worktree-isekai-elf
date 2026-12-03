import { Image } from 'expo-image';
import { router, Stack } from 'expo-router';
import { Pressable, StyleSheet, useWindowDimensions } from 'react-native';

const W = 360; // 디자인 폭

// 시작(로그인) 화면. 로그인 연결 전이라 버튼은 바로 메인으로 넘어감
export default function StartScreen() {
  const s = useWindowDimensions().width / W;
  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <Image source={require('@/assets/images/dummy/start/base.png')} style={StyleSheet.absoluteFill} contentFit="cover" />
      {/* 로고 그림자: 같은 그림을 검게 칠해 흐리게 깔아 사방으로 번지게 (iOS·안드로이드 똑같이 보임) */}
      <Image source={require('@/assets/images/dummy/start/obj_logo.png')} tintColor="#000" blurRadius={12} style={[styles.center, { width: 360 * s, height: 100 * s, marginLeft: -180 * s, marginTop: -50 * s, opacity: 0.6 }]} />
      <Image source={require('@/assets/images/dummy/start/obj_logo.png')} style={[styles.center, { width: 360 * s, height: 100 * s, marginLeft: -180 * s, marginTop: -50 * s }]} />
      {/* 로고 아래 */}
      <Pressable
        style={({ pressed }) => [styles.center, { width: 160 * s, height: 40 * s, marginLeft: -80 * s, marginTop: 64 * s }, pressed && { transform: [{ scale: 0.95 }] }]}
        onPress={() => router.replace('/world')}
      >
        <Image source={require('@/assets/images/dummy/start/loginbtn.png')} style={StyleSheet.absoluteFill} />
      </Pressable>
    </>
  );
}

const styles = StyleSheet.create({ center: { position: 'absolute', left: '50%', top: '50%' } });
