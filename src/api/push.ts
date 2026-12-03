import { isRunningInExpoGo } from 'expo';
import Constants from 'expo-constants';
import { Platform } from 'react-native';

import { supabase } from './supabase';

// 안드로이드 Expo Go 는 푸시 알림이 없음(SDK 53부터). 라이브러리를 아예 불러오지 않으려고 아래에서 나중에 import 함.
const noPush = () => Platform.OS === 'web' || (Platform.OS === 'android' && isRunningInExpoGo());
// 푸시 토큰을 받으려면 Expo 프로젝트 ID 가 필요함. 없으면 알림만 건너뜀. (README '알림' 참고)
const expoProjectId = (): string | undefined =>
  process.env.EXPO_PUBLIC_EAS_PROJECT_ID || Constants.expoConfig?.extra?.eas?.projectId || Constants.easConfig?.projectId;

/** N-2 로그아웃 전에 이 기기의 토큰을 지움. 권한이 없으면 등록한 적도 없음. 실패해도 로그아웃은 되게 던지지 않음. */
export async function unregisterPushDevice(): Promise<void> {
  const projectId = expoProjectId();
  if (noPush() || !projectId) return;
  try {
    const Notifications = await import('expo-notifications');
    if (!(await Notifications.getPermissionsAsync()).granted) return;
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    const { error } = await supabase.from('push_tokens').delete().eq('token', token);
    if (error) throw error;
  } catch (e) {
    console.warn('알림 기기 해제 실패', e);
  }
}

/** N-1 알림 기기 등록. 알림이 안 돼도 앱은 써야 하므로 던지지 않고 콘솔에만 남김. */
export async function registerPushDevice(): Promise<void> {
  if (noPush()) return;
  const projectId = expoProjectId();
  if (!projectId) return console.log('알림: Expo 프로젝트 ID 가 없어 등록을 건너뜀');
  try {
    const Notifications = await import('expo-notifications');
    // 앱을 보고 있을 때 온 알림도 위에 띄움
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldPlaySound: true,
        shouldSetBadge: false,
        shouldShowBanner: true,
        shouldShowList: true,
      }),
    });
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'default',
        importance: Notifications.AndroidImportance.DEFAULT,
      });
    }
    let { granted } = await Notifications.getPermissionsAsync();
    if (!granted) ({ granted } = await Notifications.requestPermissionsAsync());
    if (!granted) return console.log('알림: 권한이 없어 등록하지 않음');
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    const { error } = await supabase.rpc('register_push_token', { token, platform: Platform.OS });
    if (error) throw error;
    console.log('알림: 기기를 등록함');
  } catch (e) {
    console.warn('알림 등록 실패', e);
  }
}
