import type { Session } from '@supabase/supabase-js';
import { type ReactNode, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { signInWithGoogle } from '@/api/auth';
import { registerPushDevice } from '@/api/push';
import { supabase } from '@/api/supabase';

// 로그인해야 안쪽 화면을 그림. 서버가 로그인한 사람의 데이터만 돌려주기 때문.
// ponytail: 전용 그림이 없어 글자와 버튼만. 디자인 나오면 교체.
export function LoginGate({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(); // undefined = 저장된 로그인 확인 중
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => data.subscription.unsubscribe();
  }, []);

  const userId = session?.user.id;
  useEffect(() => {
    if (userId) registerPushDevice();
  }, [userId]);

  if (session === undefined) return null;
  if (session) return children;

  const onPress = async () => {
    setBusy(true);
    setMessage('');
    try {
      await signInWithGoogle();
    } catch (e) {
      console.warn(e);
      setMessage('로그인하지 못했어요. 다시 해 주세요.');
    }
    setBusy(false);
  };

  return (
    <View style={styles.page}>
      <Text style={styles.title}>이세계 엘프들</Text>
      <Pressable style={[styles.button, busy && styles.busy]} onPress={onPress} disabled={busy}>
        <Text style={styles.label}>구글로 시작하기</Text>
      </Pressable>
      {!!message && <Text style={styles.message}>{message}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 24, backgroundColor: '#e6e6e6' },
  title: { color: '#333', fontSize: 24 },
  button: { backgroundColor: '#777777', borderRadius: 8, paddingHorizontal: 24, paddingVertical: 14 },
  busy: { opacity: 0.5 },
  label: { color: '#fff', fontSize: 16 },
  message: { color: '#333', fontSize: 14 },
});
