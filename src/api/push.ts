import { isRunningInExpoGo } from 'expo';
import Constants from 'expo-constants';
import { Platform } from 'react-native';

import { supabase } from './supabase';

/** N-1 알림 기기 등록. 알림이 안 돼도 앱은 써야 하므로 던지지 않고 콘솔에만 남김. */
export async function registerPushDevice(): Promise<void> {
  // 안드로이드 Expo Go 는 푸시 알림이 없음(SDK 53부터). 라이브러리를 아예 불러오지 않으려고 아래에서 나중에 import 함.
  if (Platform.OS === 'web' || (Platform.OS === 'android' && isRunningInExpoGo())) return;
  // 푸시 토큰을 받으려면 Expo 프로젝트 ID 가 필요함. 없으면 알림만 건너뜀. (README '알림' 참고)
  const projectId: string | undefined =
    process.env.EXPO_PUBLIC_EAS_PROJECT_ID || Constants.expoConfig?.extra?.eas?.projectId || Constants.easConfig?.projectId;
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
