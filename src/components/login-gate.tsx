import type { Session, User } from '@supabase/supabase-js';
import * as SplashScreen from 'expo-splash-screen';
import { type ReactNode, useEffect, useState } from 'react';

import { signInAsGuest, signInWithGoogle } from '@/api/auth';
import { registerPushDevice } from '@/api/push';
import { supabase } from '@/api/supabase';
import { Greeting } from '@/components/greeting';
import { StartComic } from '@/components/start-comic';
import { StartScreen } from '@/components/start-screen';
import { allReady, startReady } from '@/utils/preload';
import { isTutorialSeen, setTutorialEligible, watchTourDone } from '@/utils/tutorial';

// 시작 화면 그림을 다 받을 때까지 스플래시를 띄워 둠
SplashScreen.preventAutoHideAsync().catch(() => {});

// 계정을 만든 때와 이번 로그인이 거의 같으면 방금 가입한 사람
// ponytail: 시각 비교라 가입 직후 1분 안에 다시 로그인해도 새로 온 사람으로 침. 정확히 하려면 서버에 '만화 봄' 칸.
const isNewUser = (u: User | null) =>
  !!u?.last_sign_in_at && Date.parse(u.last_sign_in_at) - Date.parse(u.created_at) < 60_000;

// 앱을 켜면 시작 화면부터. 버튼을 눌렀고 로그인돼 있어야 안쪽 화면을 그림(서버가 로그인한 사람의 데이터만 돌려주기 때문).
export function LoginGate({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(); // undefined = 저장된 로그인 확인 중
  const [entered, setEntered] = useState(false); // 시작 화면의 버튼을 눌렀는지
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [intro, setIntro] = useState(false); // 이야기 만화를 보여 주는 중
  const [waitTour, setWaitTour] = useState(false); // 투어 대상이면 투어가 끝날 때까지 접속 인사를 미룸
  const [startLoaded, setStartLoaded] = useState(false);
  const [allLoaded, setAllLoaded] = useState(false); // 안쪽 화면 그림까지 다 받았는지

  useEffect(() => {
    startReady.then(() => setStartLoaded(true));
    allReady.then(() => setAllLoaded(true));
  }, []);
  useEffect(() => {
    watchTourDone(() => setWaitTour(false));
    return () => watchTourDone(null);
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
  // 안쪽 그림을 다 받은 뒤에 한 번에 그림. 그 전에는 시작 화면에서 버튼을 흐리게 하고 기다림.
  // 로그인 처리 중(busy)에도 기다림: 세션은 먼저 생기고 '새로 온 사람인지'는 나중에 알아서, 안 기다리면 만화 전에 월드가 잠깐 보임
  if (session && entered && allLoaded && !busy) {
    return (
      <>
        {children}
        {/* 방금 로그인했으면 이야기 만화 → (투어 대상이면) 조작법 투어 → 접속 인사 순서. 투어는 world.tsx가 그 안의 화면에 맞춰 직접 보여줌 */}
        {intro ? (
          <StartComic onDone={() => { setIntro(false); setWaitTour(!isTutorialSeen()); }} />
        ) : waitTour ? null : (
          <Greeting key={session.user.id} />
        )}
      </>
    );
  }

  // guest = "로그인 없이 둘러보기": 저장된 로그인이 있어도 늘 새 익명 계정으로(그래야 만화부터 보임).
  // 익명 로그인은 지금 세션과 상관없이 새 계정을 만들고 세션을 바꿔 끼우므로 로그아웃을 먼저 하지 않음.
  // 구글 버튼은 구글로 로그인돼 있으면 바로 들어가고, 익명 계정이면 구글로 다시 로그인함.
  const start = (signIn: () => Promise<void>, guest = false) => async () => {
    if (busy) return;
    setBusy(true); // entered 보다 먼저: 같은 렌더에서 entered 만 켜지면 이전 세션으로 월드가 그려짐
    setEntered(true);
    setTutorialEligible(false); // 매번 기본은 대상 아님으로. 전에 둘러보기 등으로 켜져 있던 값이 남지 않게
    if (session && !guest && !session.user.is_anonymous) return setBusy(false);
    setMessage('');
    try {
      await signIn();
      // 처음 가입한 사람만 만화부터(구글·둘러보기 둘 다). 둘러보기는 늘 새 익명 계정이라 매번 나옴.
      // 조작법 투어도 이 두 경우에만 보여야 해서, world.tsx가 마운트되기 전에 미리 적어 둔다.
      const { data } = await supabase.auth.getUser();
      const isNew = isNewUser(data.user);
      setTutorialEligible(isNew);
      setIntro(isNew);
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
      onDemo={start(signInAsGuest, true)}
      busy={busy || waiting}
      message={waiting ? '불러오는 중…' : message}
    />
  );
}
