import type { Session } from '@supabase/supabase-js';
import * as SplashScreen from 'expo-splash-screen';
import { type ReactNode, useEffect, useState } from 'react';

import { signInAsGuest, signInWithGoogle } from '@/api/auth';
import { registerPushDevice } from '@/api/push';
import { supabase } from '@/api/supabase';
import { Greeting } from '@/components/greeting';
import { StartScreen } from '@/components/start-screen';
import { allReady, startReady } from '@/utils/preload';

// 시작 화면 그림을 다 받을 때까지 스플래시를 띄워 둠
SplashScreen.preventAutoHideAsync().catch(() => {});

// 앱을 켜면 시작 화면부터. 버튼을 눌렀고 로그인돼 있어야 안쪽 화면을 그림(서버가 로그인한 사람의 데이터만 돌려주기 때문).
export function LoginGate({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(); // undefined = 저장된 로그인 확인 중
  const [entered, setEntered] = useState(false); // 시작 화면의 버튼을 눌렀는지
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [startLoaded, setStartLoaded] = useState(false);
  const [allLoaded, setAllLoaded] = useState(false); // 안쪽 화면 그림까지 다 받았는지

  useEffect(() => {
    startReady.then(() => setStartLoaded(true));
    allReady.then(() => setAllLoaded(true));
  }, []);
  const shown = session !== undefined && startLoaded;
  useEffect(() => {
    if (shown) SplashScreen.hideAsync().catch(() => {});
  }, [shown]);

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => data.subscription.unsubscribe();
  }, []);

  const userId = session?.user.id;
  useEffect(() => {
    if (userId) registerPushDevice();
  }, [userId]);

  if (!shown) return null;
  // 안쪽 그림을 다 받은 뒤에 한 번에 그림. 그 전에는 시작 화면에서 버튼을 흐리게 하고 기다림
  if (session && entered && allLoaded) {
    return (
      <>
        {children}
        <Greeting key={session.user.id} />
      </>
    );
  }

  const start = (signIn: () => Promise<void>) => async () => {
    setEntered(true);
    if (session) return; // 이미 로그인돼 있으면 바로 들어감
    setBusy(true);
    setMessage('');
    try {
      await signIn();
    } catch (e) {
      console.warn(e);
      setMessage('로그인하지 못했어요. 다시 해 주세요.');
    }
    setBusy(false);
  };

  const waiting = entered && !!session && !allLoaded;
  return (
    <StartScreen
      onPress={start(signInWithGoogle)}
      onDemo={start(signInAsGuest)}
      busy={busy || waiting}
      message={waiting ? '불러오는 중…' : message}
    />
  );
}
