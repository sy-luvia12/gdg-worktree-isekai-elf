import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';

import { supabase } from './supabase';

/** A-1 구글 로그인. 로그인 창을 그냥 닫으면 아무 일도 안 함. */
export async function signInWithGoogle(): Promise<void> {
  // Expo Go 는 exp://..., 빌드한 앱은 isekaielf://. 둘 다 Supabase Redirect URLs 에 있어야 함.
  const redirectTo = Linking.createURL('/');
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
