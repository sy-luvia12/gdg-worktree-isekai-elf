import { isRunningInExpoGo } from 'expo';
import Constants from 'expo-constants';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';

import { Platform } from 'react-native';

import { supabase } from './supabase';

/** A-1 구글 로그인. 로그인 창을 그냥 닫으면 아무 일도 안 함. */
export async function signInWithGoogle(): Promise<void> {
  // Expo Go 는 exp://..., 빌드한 앱은 isekaielf://. 둘 다 Supabase Redirect URLs 에 있어야 함.
  const redirectTo = expoGoAndroidUrl() ?? Linking.createURL('/');
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo, skipBrowserRedirect: true },
  });
  if (error) throw error;

  const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
  if (result.type !== 'success') return;

  // 성공하면 토큰이 # 뒤에, 실패하면 이유가 # 또는 ? 뒤에 옴
  const params = new URLSearchParams(result.url.split('#')[1] ?? result.url.split('?')[1]);
  const access_token = params.get('access_token');
  const refresh_token = params.get('refresh_token');
  if (!access_token || !refresh_token) throw new Error(params.get('error_description') ?? 'no token');

  const { error: sessionError } = await supabase.auth.setSession({ access_token, refresh_token });
  if (sessionError) throw sessionError;
}

/** 발표용 둘러보기. 구글 없이 익명 계정을 만들어 들어감. Supabase 에서 익명 로그인을 켜야 동작함. */
export async function signInAsGuest(): Promise<void> {
  const { error } = await supabase.auth.signInAnonymously();
  if (error) throw error;
}

// 지금 Expo Go 는 실행 환경을 bare 로 알려서 createURL 이 isekaielf:// 를 만듦.
// iOS 로그인 창은 그 주소를 직접 가로채 괜찮지만, 안드로이드는 isekaielf:// 를 받을 앱이 없어 로그인 뒤 멈춤.
// 그래서 안드로이드 Expo Go 에서만 개발 서버 주소로 돌아오게 함.
function expoGoAndroidUrl(): string | null {
  const host = Constants.expoConfig?.hostUri;
  return Platform.OS === 'android' && isRunningInExpoGo() && host ? `exp://${host}/--/` : null;
}
