import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

// 상층부 나무 뒤 하늘. bg_master 위쪽 하늘 자리(약 420px)는 흰색 43% 막이라, 그 아래에 원판을 깔면 비쳐 보인다.
// 원판(bg_sky)은 위가 해, 양옆이 노을, 아래가 달. 하루에 한 바퀴 시계 방향으로 돌려
// 12시엔 해, 18시엔 노을, 0시엔 달, 6시엔 노을이 맨 위에 온다. 해·달은 왼쪽에서 떠서 오른쪽으로 짐.
const source = require('@/assets/images/dummy/background/bg_sky.png');

// 원판 중심·지름(bg_master 디자인 px). 중심은 돌 테두리 뒤라 회전축이 안 보이고, 해·달이 나무 꼭대기 위로 올라옴.
// 화면에 비치는 곳은 어느 각도에서나 원판 안쪽이라 가장자리가 안 보임. 숫자를 바꾸면 이 조건을 다시 확인.
const SKY = { cx: 180, cy: 620, size: 1500 };
const TICK_MS = 30_000; // 30초에 0.125°. 해가 1pt 남짓 움직여 끊겨 보이지 않음

const angle = (d: Date) => ((d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600 - 12) * 15 + 360) % 360;

export function Sky({ s }: { s: number }) {
  const [deg, setDeg] = useState(() => angle(new Date()));
  useEffect(() => {
    const update = () => setDeg(angle(new Date()));
    const id = setInterval(update, TICK_MS);
    // 앱을 다시 열면 바로 맞춤(백그라운드에 있던 동안 흐른 시간)
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') update();
    });
    return () => {
      clearInterval(id);
      sub.remove();
    };
  }, []);

  return (
    <Image
      pointerEvents="none"
      source={source}
      style={{
        position: 'absolute',
        left: (SKY.cx - SKY.size / 2) * s,
        top: (SKY.cy - SKY.size / 2) * s,
        width: SKY.size * s,
        height: SKY.size * s,
        transform: [{ rotate: `${deg}deg` }],
      }}
    />
  );
}
