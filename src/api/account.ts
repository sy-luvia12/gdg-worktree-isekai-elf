// 설정 창이 쓰는 계정 관련 호출. 번호(A-4 등)는 docs/API.md 번호.
import { unregisterPushDevice } from './push';
import { supabase } from './supabase';

const FAILED = '지금은 바꾸지 못했네. 다시 해 보게.';

function check(error: { message: string } | null) {
  if (!error) return;
  console.warn(error.message);
  throw new Error(FAILED);
}

async function myId(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  if (!data.session) throw new Error('다시 로그인해야 하네.');
  return data.session.user.id;
}

/** A-2 내 프로필의 알림 수신 여부 */
export async function getNotifyEnabled(): Promise<boolean> {
  const { data, error } = await supabase.from('profiles').select('notify_enabled').eq('id', await myId()).single();
  check(error);
  return data!.notify_enabled;
}

/** N-3 알림 켜기·끄기 */
export async function setNotifyEnabled(notify_enabled: boolean): Promise<void> {
  const { error } = await supabase.from('profiles').update({ notify_enabled }).eq('id', await myId());
  check(error);
}

/** A-4 로그아웃. 먼저 이 기기의 알림 토큰을 지움(N-2). */
export async function logout(): Promise<void> {
  await unregisterPushDevice();
  const { error } = await supabase.auth.signOut();
  check(error);
}

/** A-5 회원 탈퇴. 서버가 사진과 기록을 모두 지운 뒤, 이 기기의 로그인도 지움. */
export async function deleteAccount(): Promise<void> {
  const { error } = await supabase.functions.invoke('delete-account');
  check(error);
  await supabase.auth.signOut({ scope: 'local' });
}
