import { Redirect } from 'expo-router';

// 첫 주소(/)는 월드 화면으로 보냄. 그 앞의 시작(로그인) 화면은 login-gate 가 보여 줌.
export default function Index() {
  return <Redirect href="/world" />;
}
