import { Image } from 'expo-image';
import { useEffect, useRef, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import * as account from '@/api/account';
import { PlateButton } from '@/components/plate-button';

// 설정 깃발을 누르면 뜨는 창: 알림 켜고 끄기, 로그아웃, 계정 삭제. 바깥을 누르면 닫힘.
// 로그아웃·삭제에 성공하면 login-gate 가 세션이 없어진 것을 보고 시작 화면으로 바꿈.
export function Settings({ onClose }: { onClose: () => void }) {
  const { width } = useWindowDimensions();
  const s = width / 360;
  const [notify, setNotify] = useState<boolean | null>(null); // null = 아직 못 읽음
  const [confirming, setConfirming] = useState(false); // 계정 삭제를 한 번 더 묻는 중
  const [message, setMessage] = useState('');
  const busy = useRef(false); // 처리 중에 다시 누르는 것을 막음

  useEffect(() => {
    account.getNotifyEnabled().then(setNotify, (e: Error) => setMessage(e.message));
  }, []);

  const run = async (job: () => Promise<void>) => {
    if (busy.current) return;
    busy.current = true;
    setMessage('');
    try {
      await job();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : '문제가 생겼네. 다시 해 보게.');
    }
    busy.current = false;
  };

  const toggleNotify = () =>
    run(async () => {
      if (notify === null) return;
      await account.setNotifyEnabled(!notify);
      setNotify(!notify);
    });

  const cover = (x: number, y: number, w: number, h: number) =>
    ({ position: 'absolute', left: x * s, top: y * s, width: w * s, height: h * s }) as const;
  const wide = { width: 200 * s };

  return (
    <Pressable style={[StyleSheet.absoluteFill, styles.dim]} onPress={onClose}>
      <Animated.View
        key={confirming ? 'confirm' : 'menu'}
        entering={FadeInDown.duration(250)}
        style={[styles.dialog, { width: 300 * s, height: 270 * s, marginLeft: -150 * s }]}
      >
        <Image source={require('@/assets/images/dummy/object/obj_textbox.png')} style={StyleSheet.absoluteFill} />
        <View style={[cover(46, 18, 208, 30), styles.cover]}>
          <Text style={styles.title}>{confirming ? '계정 삭제' : '설정'}</Text>
        </View>
        <View style={[cover(15, 71, 270, 177), styles.cover, { gap: 8 * s }]}>
          {confirming ? (
            <>
              <Text style={styles.body}>{'사진, 도감, 반려식물, 돌봄 기록이\n모두 사라지고 되돌릴 수 없네.'}</Text>
              {/* 앞 화면의 "계정 삭제" 자리에 "그만두기"를 두어, 연달아 눌러도 지워지지 않게 */}
              <PlateButton s={s} style={wide} label="정말 삭제" onPress={() => run(account.deleteAccount)} />
              <PlateButton s={s} style={wide} label="그만두기" onPress={() => setConfirming(false)} />
            </>
          ) : (
            <>
              <PlateButton s={s} style={wide} label={notify === null ? '알림' : notify ? '알림 끄기' : '알림 켜기'} onPress={toggleNotify} />
              <PlateButton s={s} style={wide} label="로그아웃" onPress={() => run(account.logout)} />
              <PlateButton s={s} style={wide} label="계정 삭제" onPress={() => setConfirming(true)} />
              {/* Open-Meteo 이용 조건(CC BY 4.0): 출처와 링크 표시. 알림 문구가 뜨면 자리를 내줌 */}
              {message === '' && (
                <Text style={styles.credit} onPress={() => Linking.openURL('https://open-meteo.com/')} accessibilityRole="link">
                  날씨 정보: Open-Meteo.com (CC BY 4.0)
                </Text>
              )}
            </>
          )}
          {message !== '' && <Text style={styles.body}>{message}</Text>}
        </View>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  dim: { backgroundColor: 'rgba(0,0,0,0.5)' },
  dialog: { position: 'absolute', left: '50%', bottom: 32 },
  cover: { backgroundColor: '#777777', alignItems: 'center', justifyContent: 'center' },
  title: { color: '#fff', fontSize: 16 },
  body: { color: '#fff', fontSize: 14, lineHeight: 20, textAlign: 'center' },
  credit: { color: 'rgba(255, 255, 255, 0.7)', fontSize: 11, textDecorationLine: 'underline' },
});
