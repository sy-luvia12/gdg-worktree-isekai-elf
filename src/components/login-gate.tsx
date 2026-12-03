import type { Session } from '@supabase/supabase-js';
import { type ReactNode, useEffect, useState } from 'react';

import { signInAsGuest, signInWithGoogle } from '@/api/auth';
import { registerPushDevice } from '@/api/push';
import { supabase } from '@/api/supabase';
import { Greeting } from '@/components/greeting';
import { StartScreen } from '@/components/start-screen';

// 앱을 켜면 시작 화면부터. 버튼을 눌렀고 로그인돼 있어야 안쪽 화면을 그림(서버가 로그인한 사람의 데이터만 돌려주기 때문).
export function LoginGate({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(); // undefined = 저장된 로그인 확인 중
  const [entered, setEntered] = useState(false); // 시작 화면의 버튼을 눌렀는지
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
  if (session && entered) {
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

  return <StartScreen onPress={start(signInWithGoogle)} onDemo={start(signInAsGuest)} busy={busy} message={message} />;
}
