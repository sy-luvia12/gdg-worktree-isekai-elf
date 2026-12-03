import { Image } from 'expo-image';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

const W = 360; // 디자인 폭
const logo = require('@/assets/images/dummy/start/obj_logo.png');

// 시작(구글 로그인) 화면 그림. 누른 뒤의 일은 login-gate 가 정함.
export function StartScreen({
  onPress,
  onDemo,
  busy,
  message,
}: {
  onPress: () => void;
  onDemo: () => void;
  busy: boolean;
  message: string;
}) {
  const s = useWindowDimensions().width / W;
  const logoBox = [styles.center, { width: 360 * s, height: 100 * s, marginLeft: -180 * s, marginTop: -50 * s }];
  return (
    <View style={styles.page}>
      <Image source={require('@/assets/images/dummy/start/base.png')} style={StyleSheet.absoluteFill} contentFit="cover" />
      {/* 로고 그림자: 같은 그림을 검게 칠해 흐리게 깔아 사방으로 번지게 (iOS·안드로이드 똑같이 보임) */}
      <Image source={logo} tintColor="#000" blurRadius={12} style={[logoBox, { opacity: 0.6 }]} />
      <Image source={logo} style={logoBox} />
      {/* 로고 아래 */}
      <Pressable
        style={({ pressed }) => [
          styles.center,
          { width: 160 * s, height: 40 * s, marginLeft: -80 * s, marginTop: 64 * s },
          pressed && { transform: [{ scale: 0.95 }] },
          busy && styles.busy,
        ]}
        onPress={onPress}
        disabled={busy}
        accessibilityRole="button"
        accessibilityLabel="구글로 시작하기"
      >
        <Image source={require('@/assets/images/dummy/start/loginbtn.png')} style={StyleSheet.absoluteFill} />
      </Pressable>
      {/* 발표용: 로그인 없이 둘러보기. 구글 버튼 그림과 같은 흰 알약 모양 */}
      <Pressable
        style={({ pressed }) => [
          styles.center,
          styles.demo,
          { width: 160 * s, height: 40 * s, marginLeft: -80 * s, marginTop: 112 * s, borderWidth: Math.max(1, 0.9 * s) },
          pressed && { transform: [{ scale: 0.95 }] },
          busy && styles.busy,
        ]}
        onPress={onDemo}
        disabled={busy}
        accessibilityRole="button"
        accessibilityLabel="로그인 없이 둘러보기"
      >
        <Text style={[styles.demoLabel, { fontSize: 12 * s }]}>로그인 없이 둘러보기</Text>
      </Pressable>
      {!!message && <Text style={[styles.message, { marginTop: 168 * s }]}>{message}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  center: { position: 'absolute', left: '50%', top: '50%' },
  busy: { opacity: 0.5 },
  demo: { alignItems: 'center', justifyContent: 'center', backgroundColor: '#fff', borderColor: '#747775', borderRadius: 999 },
  demoLabel: { color: '#1f1f1f', fontWeight: '500' },
  message: { position: 'absolute', top: '50%', alignSelf: 'center', color: '#fff', fontSize: 14 },
});
