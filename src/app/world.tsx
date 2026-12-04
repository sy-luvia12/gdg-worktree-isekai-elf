import { CameraView, useCameraPermissions } from 'expo-camera';
import { Image } from 'expo-image';
import { launchImageLibraryAsync } from 'expo-image-picker';
import { Stack } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, type PressableStateCallbackType, type StyleProp, StyleSheet, Text, useWindowDimensions, View, type ViewStyle } from 'react-native';
import { GestureDetector, GestureHandlerRootView, usePanGesture, usePinchGesture } from 'react-native-gesture-handler';
import Animated, { cancelAnimation, Easing, FadeIn, FadeOut, SlideInDown, SlideInUp, SlideOutDown, SlideOutUp, type SharedValue, useAnimatedStyle, useSharedValue, withTiming, ZoomIn } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import * as api from '@/api';
import type { Character } from '@/api';
import { getMainCharacter, setMainCharacter } from '@/api/account';
import { DialogBox } from '@/components/dialog-box';
import { PORTRAITS } from '@/components/portraits';
import { Settings } from '@/components/settings';
import { Sky } from '@/components/sky';
import { TreeLiquid } from '@/components/tree-liquid';
import { CARE, type CareKind, careThanks, doneToday } from '@/utils/care';
import { CLIMB_HOLD_MS, climbPath } from '@/utils/climb';
import { drainTotal, fillDuration, type Hole } from '@/utils/liquid';
import { againLine, mimirLine, unlockLine } from '@/utils/mimir-line';
import { NO_ART } from '@/utils/greeting';
import { displayName, PERSONAL_NAMES } from '@/utils/names';
import { MIMIR_TALK, pickTalk } from '@/utils/talk';
import { isTutorialSeen, markTutorialSeen, notifyTourDone, TOUR_LINES, TOUR_SPEAKER, tutorialEligible } from '@/utils/tutorial';

// 모든 좌표는 디자인 기준(가로 360, 섹션 하나 세로 800) 픽셀. 화면 폭에 맞춰 scale 곱함.
const W = 360;
const H = 800;

const img = {
  bgMaster: require('@/assets/images/dummy/background/bg_master.png'), // 360x8400. 7섹션을 세로로 이은 한 장
  bgCamera: require('@/assets/images/dummy/background/bg_camera.png'),
  addFlag: require('@/assets/images/dummy/object/obj_addflag.png'),
  careFlag: require('@/assets/images/dummy/object/obj_careflag.png'), // 상층부 반려식물 등록 깃발 130×280
  backBtn: require('@/assets/images/dummy/object/obj_backbtn.png'),
  albumBtn: require('@/assets/images/dummy/object/obj_albumbtn.png'),
  careBtn: require('@/assets/images/dummy/object/obj_carebtn.png'),
  careBox: require('@/assets/images/dummy/object/obj_carebox.png'), // 360×360 반려식물 진단 박스
  flashBtn: require('@/assets/images/dummy/object/obj_flashbtn.png'),
  deleteBtn: require('@/assets/images/dummy/object/obj_deletebtn.png'),
  selectBox: require('@/assets/images/dummy/object/obj_selectbox.png'),
  top: require('@/assets/images/dummy/object/obj_top.png'),
  settingBtn: require('@/assets/images/dummy/object/obj_settingbtn.png'),
  shutter: require('@/assets/images/dummy/object/obj_shutterbtn.png'),
};

// bg_master 위에서 아래로: 상층부, 전환, 홈, 전환, 비석, 전환, 샘. 층 사이에 빈 벽이 있음.
// Y = 층마다 멈추는 위치(화면 맨 위). 한 화면(약 780~840)에 전환 그림이 안 걸리게 잡음.
const MASTER_H = 8400;
const Y = { top: 0, home: 2515, stone: 5050, mimir: MASTER_H - H }; // 비석은 배너에 덜 가리게 30 아래로 보이도록 5080 → 5050
const STONE = { x: -2, y: 5054 }; // 비석 아이콘 좌표(아래 표)의 기준점
// 슬라이드 속도 조절 knob. 길수록 느림.
const SLIDE_MS = 1800; // 코드로 역 이동(샘→비석 등)
const FLAG_D = 500; // 층에서 이만큼(디자인 px) 멀어지는 동안 깃발이 돌아 나감
const MENU_MS = 700; // 검진·삭제 배너가 내려오는 시간
const EYE_MS = 900; // 오딘의 눈(카메라)이 왼쪽에서 들어오는 시간
const SETTLE_MS = 1400; // 손 뗀 뒤 역까지 미끄러지는 시간
// 이 중 하나만 넘으면 옆 역으로 넘어감. 작을수록 살짝만 튕겨도 넘어감.
const FLICK_V = 250; // 손 뗄 때 속도(px/s)
const FLICK_D = 50; // 끈 거리(디자인 px)

// ---- 비석 그림·위치 (화면 전용 디자인). 이름·설명·부모 관계는 C-1(api.getCharacters)에서 옴. ----
// id 는 API 초안 가계도 코드이고 이미지 파일 이름의 코드와 같다.
// 빨간 원(식물류 묶음) 중심 좌표. 크기는 줄기 32, 가지 38
const PARENT_ICONS = [
  { id: 'p00', x: 182, y: 621, size: 32, src: require('@/assets/images/dummy/familytree/parent icon/obj_p00.png') },
  { id: 'p10', x: 182, y: 557, size: 32, src: require('@/assets/images/dummy/familytree/parent icon/obj_p10.png') },
  { id: 'p11', x: 111, y: 557, size: 38, src: require('@/assets/images/dummy/familytree/parent icon/obj_p11.png') },
  { id: 'p20', x: 181, y: 501, size: 32, src: require('@/assets/images/dummy/familytree/parent icon/obj_p20.png') },
  { id: 'p21', x: 247, y: 498, size: 38, src: require('@/assets/images/dummy/familytree/parent icon/obj_p21.png') },
  { id: 'p30', x: 181, y: 438, size: 32, src: require('@/assets/images/dummy/familytree/parent icon/obj_p30.png') },
  { id: 'p31', x: 128, y: 437, size: 38, src: require('@/assets/images/dummy/familytree/parent icon/obj_p31.png') },
  { id: 'p40', x: 181, y: 383, size: 32, src: require('@/assets/images/dummy/familytree/parent icon/obj_p40.png') },
  { id: 'p41', x: 247, y: 377, size: 38, src: require('@/assets/images/dummy/familytree/parent icon/obj_p41.png') },
  { id: 'p55', x: 181, y: 347, size: 32, src: require('@/assets/images/dummy/familytree/child icon/obj_c555.png') },
  { id: 'p52', x: 182, y: 268, size: 38, src: require('@/assets/images/dummy/familytree/parent icon/obj_p52.png') },
  { id: 'p51', x: 119, y: 331, size: 38, src: require('@/assets/images/dummy/familytree/parent icon/obj_p51.png') },
];
// 얼굴 배지(식물류) 중심 좌표, 지름 24. 목련(c555)은 배지 자리가 따로 없어 초기 분화군(p55) 원에 얼굴을 그림.
const CHILD_ICONS = [
  { id: 'c111', x: 80, y: 514, src: require('@/assets/images/dummy/familytree/child icon/obj_c111.png') },
  { id: 'c112', x: 108, y: 508, src: require('@/assets/images/dummy/familytree/child icon/obj_c112.png') },
  { id: 'c113', x: 137, y: 514, src: require('@/assets/images/dummy/familytree/child icon/obj_c113.png') },
  { id: 'c211', x: 248, y: 448, src: require('@/assets/images/dummy/familytree/child icon/obj_c211.png') },
  { id: 'c311', x: 103, y: 391, src: require('@/assets/images/dummy/familytree/child icon/obj_c311.png') },
  { id: 'c312', x: 144, y: 390, src: require('@/assets/images/dummy/familytree/child icon/obj_c312.png') },
  { id: 'c411', x: 216, y: 335, src: require('@/assets/images/dummy/familytree/child icon/obj_c411.png') },
  { id: 'c412', x: 247, y: 323, src: require('@/assets/images/dummy/familytree/child icon/obj_c412.png') },
  { id: 'c413', x: 279, y: 334, src: require('@/assets/images/dummy/familytree/child icon/obj_c413.png') },
  { id: 'c521', x: 119, y: 227, src: require('@/assets/images/dummy/familytree/child icon/obj_c521.png') },
  { id: 'c522', x: 146, y: 212, src: require('@/assets/images/dummy/familytree/child icon/obj_c522.png') },
  { id: 'c523', x: 181, y: 201, src: require('@/assets/images/dummy/familytree/child icon/obj_c523.png') },
  { id: 'c524', x: 220, y: 214, src: require('@/assets/images/dummy/familytree/child icon/obj_c524.png') },
  { id: 'c525', x: 243, y: 239, src: require('@/assets/images/dummy/familytree/child icon/obj_c525.png') },
  { id: 'c511', x: 77, y: 301, src: require('@/assets/images/dummy/familytree/child icon/obj_c511.png') },
  { id: 'c512', x: 104, y: 285, src: require('@/assets/images/dummy/familytree/child icon/obj_c512.png') },
  { id: 'c513', x: 133, y: 285, src: require('@/assets/images/dummy/familytree/child icon/obj_c513.png') },
  { id: 'c514', x: 155, y: 304, src: require('@/assets/images/dummy/familytree/child icon/obj_c514.png') },
];
// 메인 캐릭터 선택판(obj_selectbox, 원본 240x540). 가계도가 비석과 같은 크기라 비석 좌표에서 (60,143)만 빼면 됨.
// 목련은 초기 분화군(p55) 원으로 고름.
const SELECT = { x: 73, y: 160, w: 213, h: 479, k: 213 / 240 };
const PICKS = [
  ...CHILD_ICONS.map((c) => ({ ...c, size: 24, char: c.id })),
  ...PARENT_ICONS.filter((p) => p.id === 'p55').map((p) => ({ ...p, char: 'c555' })),
].map((p) => ({
  char: p.char,
  src: p.src,
  x: (p.x - 60 - p.size / 2) * SELECT.k,
  y: (p.y - 143 - p.size / 2) * SELECT.k,
  size: p.size * SELECT.k,
}));
// 엘프 그림(식물류 id → 파일). ponytail: 서버 image_path 대신 로컬 파일. 그림을 Storage로 옮기면 image_path 사용.
const CHAR_IMG: Record<string, number> = {
  c111: require('@/assets/images/dummy/character/char_c111.png'),
  c112: require('@/assets/images/dummy/character/char_c112.png'),
  c113: require('@/assets/images/dummy/character/char_c113.png'),
  c211: require('@/assets/images/dummy/character/char_c211.png'),
  c311: require('@/assets/images/dummy/character/char_c311.png'),
  c312: require('@/assets/images/dummy/character/char_c312.png'),
  c411: require('@/assets/images/dummy/character/char_c411.png'),
  c412: require('@/assets/images/dummy/character/char_c412.png'),
  c413: require('@/assets/images/dummy/character/char_c413.png'),
  c521: require('@/assets/images/dummy/character/char_c521.png'),
  c522: require('@/assets/images/dummy/character/char_c522.png'),
  c523: require('@/assets/images/dummy/character/char_c523.png'),
  c524: require('@/assets/images/dummy/character/char_c524.png'),
  c525: require('@/assets/images/dummy/character/char_c525.png'),
  c511: require('@/assets/images/dummy/character/char_c511.png'),
  c512: require('@/assets/images/dummy/character/char_c512.png'),
  c513: require('@/assets/images/dummy/character/char_c513.png'),
  c514: require('@/assets/images/dummy/character/char_c514.png'),
  c555: require('@/assets/images/dummy/character/char_c555.png'),
};

// 해금(활성화): 식물류는 모았으면, 부모 노드는 바로 아래 노드가 전부 활성화면. (API 초안 협의 답변 기준)
const isActive = (id: string, chars: Character[], collected: string[]): boolean => {
  const kids = chars.filter((ch) => ch.parent_id === id);
  return kids.length ? kids.every((k) => isActive(k.id, chars, collected)) : collected.includes(id);
};

// API 응답을 화면이 쓰는 모양으로
const fetchCollected = async () => (await api.getMyCharacterCollection()).map((r) => r.character_id); // C-2a
// 상층부 반려식물: U-2 목록 + 그루마다 U-3 으로 엘프(character_id)와 관리 정보 찾기. 먼저 등록한 순서.
const fetchMyPlants = async () => {
  const list = await api.getMyPlants();
  return Promise.all([...list].reverse().map(async (pl) => {
    const detail = await api.getPlant(pl.user_plant_id);
    const days = [
      `물 ${detail.water_interval_days}일`,
      detail.nutrient_interval_days && `영양제 ${detail.nutrient_interval_days}일`,
      detail.repot_interval_days && `분갈이 ${detail.repot_interval_days}일`,
    ].filter(Boolean).join(' · ');
    return {
      id: pl.user_plant_id,
      nickname: pl.nickname,
      character_id: detail.plant_species?.character_id ?? null,
      last_watered_at: pl.last_watered_at,
      last_nutrient_at: pl.last_nutrient_at,
      last_repot_at: pl.last_repot_at,
      checkup: pl.latest_health_summary ?? '아직 진료 기록이 없네.',
      care: [detail.plant_species?.light, days].filter(Boolean).join('\n'),
    };
  }));
};
// 나무 위 6자리(왼쪽 위 좌표): 3열 × 2줄. 캐릭터 그림이 세로를 거의 다 쓰고(약 150px) 가로는 100~130px라,
// 가운데끼리 가로 118·세로 160 떨어뜨려 서로 가리지 않게 함. 위 줄 가운데 y 200, 아래 줄 360(나무 잎 안).
// 반려식물은 이 자리에만 하나씩 앉고, 자리 수만큼만 등록할 수 있음. 그림(bg_master 상층부 나무)이 바뀌면 여기 숫자만 맞춤.
const SPOTS = [[-16, 122], [102, 122], [220, 122], [-16, 282], [102, 282], [220, 282]];
const MAX_PLANTS = SPOTS.length;
const SLIDE = 15; // 자리에서 양옆으로 비켜 앉을 수 있는 거리(디자인 px). 크면 옆 식물과 겹침
const FLAG_TOP = 502; // 상층부 깃발 윗끝. 식물을 이보다 아래로 끌지 못하게(깃발 뒤로 숨지 않게)
// 예전에 6그루 넘게 등록한 계정은 남는 식물이 앞자리에 겹쳐 앉음
const spotXY = (i: number, dx = 0) => ({ x: SPOTS[i % MAX_PLANTS][0] + dx, y: SPOTS[i % MAX_PLANTS][1] });
// 손을 뗀 곳에서 가장 가까운 가지와, 그 가지 위에서 옆으로 비킨 정도
const nearestSpot = (x: number, y: number) => {
  'worklet';
  let best = 0;
  for (let k = 1; k < SPOTS.length; k++) {
    if ((SPOTS[k][0] - x) ** 2 + (SPOTS[k][1] - y) ** 2 < (SPOTS[best][0] - x) ** 2 + (SPOTS[best][1] - y) ** 2) best = k;
  }
  return { spot: best, dx: Math.min(Math.max(x - SPOTS[best][0], -SLIDE), SLIDE) };
};
type Seat = { spot: number; dx: number };
type MyPlant = Awaited<ReturnType<typeof fetchMyPlants>>[number] & Seat;
// 자리는 폰에 저장해 앱을 다시 켜도 그대로. 서버 목록 순서가 매번 달라 저장 안 하면 자리가 뒤섞임.
// ponytail: 폰에만 저장(다른 폰에선 처음 자리). 기기 간 맞추려면 user_plants 에 자리 칸.
const SEATS_KEY = 'plantSeats';
const savedSeats = (): Record<string, Seat> => {
  try {
    return JSON.parse(globalThis.localStorage?.getItem(SEATS_KEY) ?? '{}');
  } catch {
    return {};
  }
};
const saveSeats = (plants: MyPlant[]) =>
  globalThis.localStorage?.setItem(SEATS_KEY, JSON.stringify({ ...savedSeats(), ...Object.fromEntries(plants.map((p) => [p.id, { spot: p.spot, dx: p.dx }])) }));
// 화면에 있던 자리 → 저장한 자리 → 비어 있는 첫 가지 순서로 앉힘
const seat = (prev: MyPlant[], list: Omit<MyPlant, keyof Seat>[]): MyPlant[] => {
  const saved = savedSeats();
  const known = (id: string): Seat | undefined => prev.find((p) => p.id === id) ?? saved[id];
  const used = new Set<number>();
  const placed = list.map((l) => {
    const k = known(l.id);
    if (!k || used.has(k.spot) || k.spot >= MAX_PLANTS) return null;
    used.add(k.spot);
    return { ...l, spot: k.spot, dx: Math.min(Math.max(k.dx, -SLIDE), SLIDE) };
  });
  return list.map((l, i) => {
    if (placed[i]) return placed[i];
    let spot = 0;
    while (used.has(spot)) spot++;
    used.add(spot);
    return { ...l, spot, dx: 0 };
  });
};

const at = (s: number) => (x: number, y: number, w: number, h: number) => ({
  position: 'absolute' as const,
  left: x * s,
  top: y * s,
  width: w * s,
  height: h * s,
});

type Step = 'idle' | 'camera' | 'analyzing' | 'result';
type Mode = 'collect' | 'register' | 'checkup';
type Line = { title: string; body: string };

// 누르는 동안 버튼은 살짝 작아지고(shrink), 깃발은 살짝 내려감(sink)
const shrink = (style: StyleProp<ViewStyle>) => ({ pressed }: PressableStateCallbackType) => [style, pressed && styles.shrink];
const sink = (style: StyleProp<ViewStyle>) => ({ pressed }: PressableStateCallbackType) => [style, pressed && styles.sink];

// 누른 채 화면을 밀거나 식물을 옮겼으면, 손을 뗄 때 누름으로 치지 않음. 손가락이 닿을 때마다 pan의 onBegin이 다시 정함.
let dragged = false;
const setDragged = (v: boolean) => {
  dragged = v;
};
const tap = (fn: () => void) => () => {
  if (!dragged) fn();
};

const HIT = 4; // 비석 아이콘이 작아 누르는 범위만 넓힘(px)
const EYE_W = 1200; // bg_camera 폭(1200×800). 멈추면 왼쪽 360만 보임
const PLANT = 156; // 반려식물 아이콘 크기(디자인 px)

// 투어 스포트라이트가 실제로 비출 자리(디자인 px). 손으로 어림한 숫자 대신, 실제 자리 좌표에서 바운딩 박스를 계산해
// 투명 마커 View를 그 자리에 두고, 화면에 그려진 뒤 측정(measureInWindow)해서 쓴다 — 자리 좌표가 바뀌어도 같이 맞음.
const TREE_BOUNDS = (() => {
  const xs = SPOTS.map(([x]) => x);
  const ys = SPOTS.map(([, y]) => y);
  const x1 = Math.min(...xs);
  const y1 = Math.min(...ys);
  return { x: x1, y: y1, w: Math.max(...xs) + PLANT - x1, h: Math.max(...ys) + PLANT - y1 };
})();

// 투어가 비출 수 있는 자리들. 상층부 깃발·여신님·미미르·나무 자리는 실제 뷰에 ref를 달아 measureInWindow로 재고,
// 홈 깃발·비석은 기울어진·흩어진 그림이라 측정이 어긋나 화면 비율로 직접 잰 값(사용자 실측)을 씀.
type TourTarget = 'topFlag' | 'queen' | 'mimir' | 'treeSpots';
type Rect = { x: number; y: number; width: number; height: number };
type Measurable = { measureInWindow: (cb: (x: number, y: number, width: number, height: number) => void) => void };
// 화면 비율(0~1)로 잰 고정 자리. bottom 이 없으면 대화창 이름판 윗줄까지 내려감(그 뒤로 들어가 보이게).
type PercentRect = { left: number; top: number; width: number; bottom?: number };

export default function WorldScreen() {
  const { width, height } = useWindowDimensions();
  const s = width / W;
  // 샘은 맨 아래 층이라, 세로로 긴 폰에서 그림 아래 빈 곳이 안 보이게 당김
  const mimirY = Math.min(Y.mimir, MASTER_H - height / s);
  const stops = [Y.top, Y.home, Y.stone, mimirY];
  const box = at(s);

  // 투어가 멈추는 역과, 그 역에서 밝혀 둘 타겟. target 이 없으면 화면 전체를 그냥 어둡게.
  // TOUR_LINES(대사)와 순서를 맞춘다: 검은 화면 첫마디 → 홈 깃발 → 상층부 깃발 → 홈의 여신님 → 비석 → 미미르 → 상층부 나무 자리 → 홈으로 돌아와 마무리.
  // boxBottom: 대화창이 밝힌 곳을 가리면 대화창 아래 끝을 화면 위에서 이 높이(디자인 px)에 둠. black: 화면을 완전히 까맣게
  const TOUR: { station: number; target: TourTarget | null; percent?: PercentRect; topPercent?: number; boxBottom?: number; black?: boolean }[] = [
    { station: Y.home, target: null, black: true },
    { station: Y.home, target: null, percent: { left: 0, top: 0.188, width: 0.443, bottom: 0.544 } }, // 까마귀 깃발
    { station: Y.top, target: 'topFlag', boxBottom: 495 }, // 왼쪽 아래 화분 깃발을 가리지 않게 대화창을 위로
    { station: Y.home, target: 'queen' },
    { station: Y.stone, target: null, percent: { left: 0.155, top: 0.187, width: 0.679 } }, // 비석(도감)
    { station: mimirY, target: 'mimir' },
    { station: Y.top, target: 'treeSpots', topPercent: 0.102 }, // 나무 꼭대기가 실측 박스 밖에서 가려져, 윗변만 실측(화면 높이 10.2%)으로 올림
    { station: Y.home, target: null },
  ];

  const [step, setStep] = useState<Step>('idle');
  // collect = 하층부 + 깃발(식물 수집), register = 상층부 + 깃발(반려 식물 등록), checkup = 상층부 내 식물 건강검진
  const [mode, setMode] = useState<Mode>('collect');
  const [lines, setLines] = useState<Line[]>([]); // 결과 대사, 탭할 때마다 다음 줄
  const [liquid, setLiquid] = useState<Hole[] | null>(null); // 새 식물류를 만났을 때 물이 비쳐 보이는 노드 구멍들. 다 빠지면 null
  const [filling, setFilling] = useState(false); // 차오르는 동안은 대화창을 숨김
  const [draining, setDraining] = useState(false); // 설명이 끝나고 빠지는 중
  const [result, setResult] = useState<string | null>(null); // 방금 찾은 식물류 id (비석에 크게 표시)
  const [characters, setCharacters] = useState<Character[]>([]); // C-1
  const [collected, setCollected] = useState<string[]>([]); // C-2a 모은 식물류 id
  const [plants, setPlants] = useState<MyPlant[]>([]); // 상층부 반려식물들
  const [plantId, setPlantId] = useState<string | null>(null); // 진단 박스를 연 반려식물
  const myPlant = plants.find((p) => p.id === plantId);
  const loadPlants = async () => {
    const list = await fetchMyPlants();
    setPlants((prev) => seat(prev, list));
  };
  // 식물을 k 가지의 dx 자리로. 그 가지에 다른 식물이 있으면 옮긴 식물의 원래 가지로 맞바꿈
  const movePlant = (id: string, to: Seat) =>
    setPlants((prev) => {
      const from = prev.find((p) => p.id === id);
      if (!from) return prev;
      return prev.map((p) => (p.id === id ? { ...p, ...to } : p.spot === to.spot ? { ...p, spot: from.spot, dx: from.dx } : p));
    });
  useEffect(() => {
    if (plants.length) saveSeats(plants);
  }, [plants]);
  // 홈 메인 캐릭터. 서버 profiles 에 저장해 다시 로그인해도 그대로. 아직 안 골랐으면 c413
  const [mainChar, setMainChar] = useState('c413');
  useEffect(() => {
    getMainCharacter().then((c) => c && setMainChar(c)).catch(() => {});
  }, []);
  const pickMain = (c: string) => {
    setMainChar(c);
    setMainCharacter(c).catch(() => {}); // 못 저장해도 지금 화면은 바뀜
  };
  const [picking, setPicking] = useState(false); // 메인 캐릭터 고르는 중
  const [talk, setTalk] = useState<{ title: string; body: string; speaker?: string } | null>(null); // 눌러서 듣는 말. speaker 가 있으면 화면을 어둡게 하고 그 캐릭터를 띄움
  const [lastTalk, setLastTalk] = useState<string | null>(null); // 같은 말이 잇달아 나오지 않게
  const nextTalk = (from: string[]) => {
    const line = pickTalk(from, lastTalk);
    setLastTalk(line);
    return line;
  };
  const [plantMenu, setPlantMenu] = useState<'closed' | 'open' | 'deleting'>('closed'); // 반려식물 진단 박스. deleting = 삭제 확인 중
  const [settings, setSettings] = useState(false); // 설정 깃발로 연 창
  const [detail, setDetail] = useState<{ name: string; desc: string; char?: number } | null>(null); // 비석에서 연 상세
  // 투어 대상(처음 로그인·로그인 없이 둘러보기)이고 아직 못 봤으면 처음부터 투어 1단계로 시작.
  // login-gate가 이야기 만화 다음에 접속 인사를 미뤄 두므로, 그 사이에 이 화면이 드러나며 투어가 보임.
  const runTour = tutorialEligible && !isTutorialSeen();
  const [tour, setTour] = useState<number | null>(() => (runTour ? 0 : null));
  const [tourReady, setTourReady] = useState(false); // 타겟을 실제로 잰 뒤에만 켬(그 전엔 대사·스포트라이트를 안 보여줌)
  const [spotlightRect, setSpotlightRect] = useState<Rect | null>(null); // 방금 잰 타겟의 window 기준 좌표
  // 타겟마다 고정된 ref 객체를 하나씩 둠(콜백 ref 대신). 렌더마다 새 함수를 안 만들어야 refs-during-render 경고가 안 남.
  // View·Pressable·Animated.View가 저마다 다른 네이티브 ref 타입이라 any로 받고, 쓸 때만 Measurable로 본다.
  const topFlagRef = useRef<any>(null);
  const queenRef = useRef<any>(null);
  const mimirRef = useRef<any>(null);
  const treeSpotsRef = useRef<any>(null);
  const targetRefs: Record<TourTarget, React.RefObject<any>> = {
    topFlag: topFlagRef,
    queen: queenRef,
    mimir: mimirRef,
    treeSpots: treeSpotsRef,
  };

  useEffect(() => {
    api.getCharacters().then(setCharacters);
    fetchCollected().then(setCollected);
    fetchMyPlants().then((list) => setPlants((prev) => seat(prev, list)));
  }, []);
  const byId = (id: string | null) => characters.find((ch) => ch.id === id);

  // pos = 지금 화면 맨 위가 bg_master의 몇 px(디자인 기준)인지. 직접 애니메이션해서 속도·끝맺음을 제어.
  // 투어 대상이면 처음부터 홈에서 시작(투어 1단계가 홈이라, 마운트 때 따로 움직이지 않게)
  const pos = useSharedValue(runTour ? Y.home : Y.top);
  const start = useSharedValue(0);
  const goTo = (y: number) => {
    pos.value = withTiming(y, { duration: SLIDE_MS, easing: Easing.inOut(Easing.cubic) });
  };
  const free = step === 'idle' && !detail && !picking && !talk && !settings && plantMenu === 'closed' && tour === null; // 떠 있는 창이 없어 화면을 움직일 수 있음

  // 대화창(DialogBox) 이름판 윗줄의 화면 y. DialogBox는 화면 바닥에서 32(고정 px) 위, 높이 270*s, 이름판은 그 안 y=19*s
  const namePlateTop = height - 32 - 270 * s + 19 * s;

  // i 단계를 보여줌. percent 가 있으면 화면 비율로 바로 계산하고, target 이 있으면 실제 뷰를 재서(그려지기 전이면 잠깐 뒤 다시 시도) 쓴다.
  const measureAndShow = (i: number, attempt = 0) => {
    const step = TOUR[i];
    if (!step) return;
    if (step.percent) {
      const { left, top, width: w, bottom } = step.percent;
      const x = left * width;
      const y = top * height;
      const h = (bottom !== undefined ? bottom * height : namePlateTop) - y;
      setSpotlightRect({ x, y, width: w * width, height: Math.max(0, h) });
      setTourReady(true);
      return;
    }
    const target = step.target;
    if (!target) {
      setSpotlightRect(null);
      setTourReady(true);
      return;
    }
    const node = targetRefs[target].current as Measurable | null;
    if (!node) {
      if (attempt < 10) setTimeout(() => measureAndShow(i, attempt + 1), 50);
      else {
        setSpotlightRect(null);
        setTourReady(true);
      }
      return;
    }
    node.measureInWindow((mx, my, mw, mh) => {
      // topPercent 가 있으면 윗변만 화면 비율로 덮어씀(아랫변은 그대로 둬서 실측값을 유지). 나무 꼭대기가 박스 밖에서 가려지던 문제용.
      const y = step.topPercent !== undefined ? step.topPercent * height : my;
      const h = step.topPercent !== undefined ? my + mh - y : mh;
      setSpotlightRect({ x: mx, y, width: mw, height: Math.max(0, h) });
      setTourReady(true);
    });
  };
  // 투어의 한 단계로 이동: 그 역까지 미끄러지고, 다 멈춘 뒤에 타겟을 재서 대사를 보여줌
  // (미리 보여주면 그림이 움직이는 동안 글이 떠 있어 어색하고, 다 멈추기 전에 재면 구 위치가 잡힘)
  const goToTourStep = (i: number) => {
    setTour(i);
    setTourReady(false);
    goTo(TOUR[i].station);
    // 같은 역에 머무는 단계(검은 첫마디 → 홈 깃발 등)는 미끄러질 게 없으니 바로 보여줌
    const stay = i > 0 && TOUR[i - 1].station === TOUR[i].station;
    setTimeout(() => measureAndShow(i), stay ? 50 : SLIDE_MS);
  };
  // 1단계는 화면이 이미 그 역에서 시작해 움직이지 않으므로, 마운트 뒤 한 번만 재서 보여줌
  useEffect(() => {
    if (runTour) measureAndShow(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // 화면 크기가 바뀌면(회전 등) 지금 보여주는 타겟도 다시 잼
  useEffect(() => {
    if (tour !== null) measureAndShow(tour);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [width, height]);
  const [tourOutro, setTourOutro] = useState(false); // 투어가 끝나고 접속 인사 전에 잠깐 까매지는 동안
  const finishTour = () => {
    markTutorialSeen();
    setTour(null);
    setTourOutro(true);
    setTimeout(() => {
      setTourOutro(false);
      notifyTourDone(); // login-gate가 미뤄 둔 접속 인사를 이제 보여주게 함
    }, 900);
  };
  const nextTourStep = () => {
    if (tour === null) return;
    if (tour + 1 < TOUR.length) goToTourStep(tour + 1);
    else finishTour();
  };
  const skipTour = finishTour;
  // 대화창 아래 끝의 화면 아래로부터 거리(px)
  const tourBoxBottom = tour !== null && TOUR[tour].boxBottom !== undefined ? height - TOUR[tour].boxBottom! * s : 32;
  // 지하철처럼: 살짝 튕기거나 조금만 끌어도 옆 역으로, 아니면 제자리. 한 번에 한 역만.
  const pan = usePanGesture({
    enabled: free,
    activeOffsetY: [-10, 10],
    activeOffsetX: [-10, 10], // 가로로 밀어도 누름이 취소되게
    onBegin: () => {
      'worklet';
      scheduleOnRN(setDragged, !stops.some((y) => Math.abs(pos.value - y) < 1)); // 화면이 움직이는 중에 닿은 것도 누름이 아님
    },
    onActivate: () => {
      'worklet';
      scheduleOnRN(setDragged, true);
      cancelAnimation(pos);
      start.value = pos.value;
    },
    onUpdate: (e) => {
      'worklet';
      pos.value = Math.min(Math.max(start.value - e.translationY / s, 0), mimirY);
    },
    onDeactivate: (e) => {
      'worklet';
      const d = pos.value - start.value;
      const dir = Math.abs(e.velocityY) > FLICK_V ? -Math.sign(e.velocityY) : Math.abs(d) > FLICK_D ? Math.sign(d) : 0;
      const from = stops.reduce((a, y, k) => (Math.abs(y - start.value) < Math.abs(stops[a] - start.value) ? k : a), 0); // 가장 가까운 역
      const i = Math.min(Math.max(from + dir, 0), stops.length - 1);
      // out(quad): 감속 꼬리가 짧아 끝에 질질 끌지 않음
      pos.value = withTiming(stops[i], { duration: SETTLE_MS, easing: Easing.out(Easing.quad) });
    },
  });
  const slide = useAnimatedStyle(() => ({ transform: [{ translateY: -pos.value * s }] }));
  // 위쪽 장식: 연극 막처럼 층을 떠나면 올라가고, 다음 층에 닿으면 내려옴
  // 층마다 덜 내리는 정도(디자인 px, 160 = 아예 안 내림): 상층부 안 보임
  const CURTAIN_UP = [160, 15, 15, 15]; // 홈·비석·샘 모두 배너 끝 145 로 맞춤
  const curtain = useAnimatedStyle(() => {
    const ds = stops.map((y) => Math.abs(pos.value - y));
    const i = ds.indexOf(Math.min(...ds));
    const up = CURTAIN_UP[i] + (160 - CURTAIN_UP[i]) * Math.min(ds[i] / (H / 2), 1);
    return { transform: [{ translateY: -up * s }] };
  });
  // 설정 깃발: 배너보다 늦게 내려오고 빨리 올라가서(제곱 곡선 + 짧은 거리) 출렁이는 느낌.
  const SET_HIDE = 120; // 다 올리면 화면 밖으로 나가는 거리(디자인 px). 깃발 아래 끝이 110
  const flagAway = useSharedValue(0); // 1이면 깃발을 화면 밖까지 올림
  // 깃발은 배너 뒤에 매달려 아래 끝의 문양(톱니)이 보임. 배너가 있는 층은 모두 같은 높이, 없는 상층부는 원래 자리
  const FLAG_PEEK = 70;
  const settingFlag = useAnimatedStyle(() => {
    const ds = stops.map((y) => Math.abs(pos.value - y));
    const i = ds.indexOf(Math.min(...ds));
    const drop = CURTAIN_UP[i] >= 160 ? 0 : 130 + FLAG_PEEK - 110; // 배너가 있는 층은 깃발 아래 끝을 200 에 둠(110 = 원래 아래 끝)
    const t = Math.max(Math.min(ds[i] / (H / 3), 1) ** 0.5, flagAway.value);
    return { transform: [{ translateY: (drop * (1 - t) - SET_HIDE * t) * s }] };
  });
  // 식별 결과(미미르가 말하는 동안)·물이 차고 빠지는 동안·반려식물 진단 박스(그 자리에 삭제 배너가 내려옴)에는 깃발을 올림
  const away = step === 'analyzing' || step === 'result' || !!liquid || plantMenu !== 'closed';
  useEffect(() => {
    flagAway.value = withTiming(away ? 1 : 0, { duration: 600 });
  }, [away, flagAway]); // away 가 바뀔 때만. 단계가 바뀌어도 계속 올라가 있으면 다시 움직이지 않음

  const [permission, requestPermission] = useCameraPermissions();
  const camera = useRef<CameraView>(null);
  const [camReady, setCamReady] = useState(false);
  const [flash, setFlash] = useState(false);
  // 오딘의 눈: 왼쪽 밖(-EYE_W)에서 들어와 멈추면(eyeFixed) 카메라와 버튼이 켜짐
  const eyeX = useSharedValue(-EYE_W);
  const [eyeFixed, setEyeFixed] = useState(false);
  const eyeStyle = useAnimatedStyle(() => ({ transform: [{ translateX: eyeX.value * s }] }));
  // 뒤로·플래시 배너: 까마귀와 같은 값으로 움직여 동시에 내려오고 동시에 올라감
  const eyeBannerStyle = useAnimatedStyle(() => ({ transform: [{ translateY: (eyeX.value / EYE_W) * 150 * s }] }));
  const onEyeShow = () => {
    eyeX.value = withTiming(0, { duration: EYE_MS, easing: Easing.out(Easing.cubic) }, (done) => {
      'worklet';
      if (done) scheduleOnRN(setEyeFixed, true);
    });
  };
  const closeCamera = () => {
    setEyeFixed(false);
    setCamReady(false);
    eyeX.value = withTiming(-EYE_W, { duration: EYE_MS / 2, easing: Easing.in(Easing.cubic) }, (done) => {
      'worklet';
      if (done) scheduleOnRN(setStep, 'idle');
    });
  };

  const onShutter = async () => {
    // 카메라가 없거나(시뮬레이터·권한 거부) 준비 전이면 사진 없이 진행(더미만 동작).
    const photo = camReady ? await camera.current?.takePictureAsync({ quality: 0.7 }).catch(() => undefined) : undefined;
    analyze(photo?.uri);
  };
  // 앨범 배너: 사진첩에서 한 장 골라 촬영한 것처럼 진행. 취소하면 카메라에 그대로.
  const onGallery = async () => {
    const r = await launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7 });
    if (!r.canceled) analyze(r.assets[0].uri);
  };

  // 사진 → 업로드(P-1) → 검진(H-1) 또는 식별(I-1) → 수집(I-2)/등록(U-1)
  const analyze = async (uri?: string) => {
    setCamReady(false);
    setEyeFixed(false);
    setStep('analyzing');
    goTo(mimirY);
    try {
      const { path } = await api.uploadPhoto(uri);

      if (mode === 'checkup' && myPlant) {
        // 검진: 샘에서 바로 결과 → 확인 후 상층부로
        const h = await api.healthCheck({ user_plant_id: myPlant.id, photo_path: path });
        // needs_more_info 는 확신도 낮거나 원인 unknown 일 때만 보여줌 (API 초안 H-1)
        const unsure = h.confidence < 0.6 || h.causes[0]?.code === 'unknown';
        setLines([
          { title: '미미르', body: h.mimir_message },
          { title: `${myPlant.nickname} 검진 결과`, body: `${h.summary}\n${h.actions.map((a) => `· ${a}`).join('\n')}\n\n※ 참고용 진단이에요` },
          ...(unsure && h.needs_more_info ? [{ title: '미미르', body: h.needs_more_info }] : []),
        ]);
        setStep('result');
        loadPlants(); // 최근 진료 갱신
        return;
      }

      // 수집·등록: 비석에서 식물류 표시 → 미미르 설명 → (처음이면) 해금 → 수집은 하층부, 등록은 상층부로
      const { identification_id, candidates } = await api.identify(path);
      // ponytail: 후보 고르는 화면이 없어 1순위 자동 선택. 후보 선택 UI 붙이면 사용자가 고른 후보로.
      const top = candidates[0];
      const saved =
        mode === 'register'
          ? // ponytail: 별명 입력 화면이 없어 종 이름을 그대로 별명으로.
            await api.registerPlant({ nickname: top.korean_name, photo_path: path, species_id: top.species_id, identification_id })
          : await api.saveDiscovery({ identification_id, species_id: top.species_id, photo_path: path });
      const ch = byId(top.character_id);
      setResult(top.character_id);
      setLines([
        { title: '미미르', body: mimirLine(mode === 'register' ? 'register' : 'collect', top.korean_name, top.character_id, characters) },
        // 처음 만난 캐릭터만 설명을 들려주고, 이미 만난 캐릭터는 한마디로 넘어감
        ...(!ch
          ? []
          : saved.is_new_character
            ? [
                { title: '새 캐릭터 해금!', body: unlockLine(ch.id) },
                { title: displayName(ch), body: ch.description },
              ]
            : [{ title: '미미르', body: againLine(ch.id) }]),
      ]);
      setCollected(await fetchCollected());
      if (mode === 'register') await loadPlants();
      setStep('result');
      goTo(Y.stone);
      if (saved.is_new_character && ch) {
        // 비석까지 미끄러진 뒤(SLIDE_MS) 뿌리부터 채우고, 다 오른 다음에 미미르가 말함
        const path = climbPath(characters, ch.id);
        const onPath = path.flatMap((id) => {
          const icon: { x: number; y: number; size?: number } | undefined =
            PARENT_ICONS.find((p) => p.id === id) ?? CHILD_ICONS.find((c) => c.id === id);
          // 얼굴 배지(식물류)는 지름 24
          return icon ? [{ x: icon.x, y: icon.y, size: icon.size ?? 24 }] : [];
        });
        // 길이 곧게 지나가는 줄기 위의 다른 원(진정쌍떡잎으로 가는 길의 초기 분화군 등)도 물이 덮고 지나감
        const passed = PARENT_ICONS.filter((p) => !path.includes(p.id) && onPath.some((a, i) => {
          const b = onPath[i + 1];
          return b && Math.abs(a.x - p.x) < 3 && Math.abs(b.x - p.x) < 3 && p.y < a.y && p.y > b.y;
        }));
        const nodes = [...passed, ...onPath].map((n) => ({ x: STONE.x + n.x, y: STONE.y + n.y, size: n.size }));
        setLiquid(nodes);
        setFilling(true);
        setTimeout(() => setFilling(false), SLIDE_MS + fillDuration(nodes) + CLIMB_HOLD_MS);
      }
    } catch (e) {
      // Edge Function 에러 message 는 화면 문구라 그대로 보여줌
      setLines([{ title: '미미르', body: e instanceof Error ? e.message : '문제가 생겼네. 다시 해 보게.' }]);
      setStep('result');
    }
  };

  const finishResult = () => {
    setStep('idle');
    setResult(null);
    setLiquid(null);
    setDraining(false);
    goTo(mode === 'collect' ? Y.home : Y.top);
  };

  const onNext = () => {
    if (lines.length > 1) return setLines(lines.slice(1));
    if (!liquid) return finishResult();
    // 마지막 설명을 닫으면 액체가 다 빠지는 것을 보여 준 뒤 돌아감
    setLines([]);
    setDraining(true);
    setTimeout(finishResult, drainTotal(liquid) + 150);
  };

  const openCamera = (m: Mode) => {
    setMode(m);
    setEyeFixed(false);
    eyeX.value = -EYE_W;
    setStep('camera');
  };

  // 반려식물 등록 카메라. 가지 6곳이 다 찼으면 열지 않음
  const startRegister = () => {
    if (plants.length >= MAX_PLANTS) return setTalk({ title: '미미르', body: '나뭇가지 자리가 다 찼네.\n한 그루를 떠나보내야 새로 들일 수 있지.' });
    openCamera('register');
  };

  const caring = useRef(false); // 연달아 눌러 두 번 기록되지 않게
  const onCare = async (kind: CareKind) => {
    if (!myPlant || caring.current) return;
    const { id, nickname, character_id } = myPlant;
    const say = (body: string) => {
      setPlantMenu('closed');
      setTalk({ title: nickname, body, speaker: character_id ?? undefined });
    };
    if (doneToday(myPlant[CARE[kind].last])) return say(CARE[kind].again);
    caring.current = true;
    try {
      await api.addCare(id, kind);
      const list = await fetchMyPlants();
      setPlants((prev) => seat(prev, list));
      const next = (await api.getMyPlants()).find((p) => p.user_plant_id === id)?.[CARE[kind].next];
      say(careThanks(kind, next ?? null));
    } catch (e) {
      setPlantMenu('closed');
      setDetail({ name: '미미르', desc: e instanceof Error ? e.message : '문제가 생겼네. 다시 해 보게.' });
    } finally {
      caring.current = false;
    }
  };

  const onDelete = async () => {
    if (!myPlant) return;
    setPlantMenu('closed');
    try {
      await api.deletePlant(myPlant.id);
      await loadPlants();
    } catch (e) {
      setDetail({ name: '미미르', desc: e instanceof Error ? e.message : '문제가 생겼네. 다시 해 보게.' });
    }
  };

  // 부모 노드 상세. 초기 분화군 원은 목련 얼굴이라 목련을 모았으면 다른 얼굴 배지처럼 목련만 보여줌
  const openParent = (id: string) => {
    if (id === 'p55' && collected.includes('c555')) return openChild('c555');
    const p = byId(id);
    if (p) setDetail({ name: p.name, desc: p.description });
  };
  const openChild = (id: string) => {
    const c = byId(id);
    // 아직 못 모은 식물류는 이름·설명 숨김
    setDetail(c && collected.includes(id)
      ? { name: displayName(c), desc: c.description, char: NO_ART.has(id) ? undefined : CHAR_IMG[id] } // 임시 그림뿐인 아이는 그림 없이 설명만
      : { name: '???', desc: '아직 만나지 못한 아이로군. 하층부에서 찾아보게.' });
  };

  // 위에서 내려오는 배너 버튼(원본 68×212의 0.6배). 누르면 8px 내려가므로 그만큼 화면 위로 숨겨 둠
  const banner = (x: number, y: number, source: number, label: string, onPress: () => void, ms?: number) => (
    <Animated.View entering={ms ? SlideInUp.duration(ms) : undefined} exiting={ms ? SlideOutUp : undefined} style={box(x, y, 41, 127)}>
      <Pressable style={sink(styles.fill)} onPress={onPress} accessibilityRole="button" accessibilityLabel={label}>
        <Image source={source} style={StyleSheet.absoluteFill} />
      </Pressable>
    </Animated.View>
  );

  return (
    <View style={styles.fill}>
      <Stack.Screen options={{ headerShown: false }} />

      <GestureDetector gesture={pan}>
        <View style={styles.page}>
        <Animated.View style={[{ height: MASTER_H * s }, slide]}>
          <Sky s={s} />
          <Image source={img.bgMaster} style={box(0, 0, W, MASTER_H)} />

          {/* 상층부 */}
          {/* 투어가 나무 자리 전체를 비출 때 재는 투명 마커. 실제 자리 좌표(SPOTS)로 계산해서 자리가 바뀌어도 같이 맞음 */}
          <View ref={treeSpotsRef} pointerEvents="none" style={box(TREE_BOUNDS.x, Y.top + TREE_BOUNDS.y, TREE_BOUNDS.w, TREE_BOUNDS.h)} />
          {plants.map((p) => (
            <Plant key={p.id} s={s} plant={p} free={free} onPress={() => { setPlantId(p.id); setPlantMenu('open'); }} onMove={(to) => movePlant(p.id, to)} />
          ))}

          {/* 홈 */}
          {/* 메인 캐릭터. 누르면 모은 캐릭터 중에서 고름 */}
          {!(picking && collected.length) && (
            <Pressable ref={queenRef} style={shrink(box(57, Y.home + 282, 257, 257))} onPress={tap(() => setPicking(true))} disabled={!free}>
              <Image source={CHAR_IMG[mainChar]} style={StyleSheet.absoluteFill} />
            </Pressable>
          )}

          {/* 비석: 빨간 원 = 식물류 묶음, 얼굴 배지 = 식물류. 활성화 전엔 그림 안 그림 → 배경의 회색 그대로 */}
          {PARENT_ICONS.map((p) => (
            <Pressable key={p.id} style={shrink(box(STONE.x + p.x - p.size / 2, STONE.y + p.y - p.size / 2, p.size, p.size))} hitSlop={HIT} onPress={tap(() => openParent(p.id))} disabled={step !== 'idle'}>
              {isActive(p.id, characters, collected) && <Image source={p.src} style={StyleSheet.absoluteFill} />}
            </Pressable>
          ))}
          {CHILD_ICONS.map((c) => (
            <Pressable key={c.id} style={shrink(box(STONE.x + c.x - 12, STONE.y + c.y - 12, 24, 24))} hitSlop={HIT} onPress={tap(() => openChild(c.id))} disabled={step !== 'idle'}>
              {collected.includes(c.id) && <Image source={c.src} style={StyleSheet.absoluteFill} />}
            </Pressable>
          ))}
          {liquid && <TreeLiquid s={s} holes={liquid} delay={SLIDE_MS} draining={draining} shade={{ top: Y.stone, height: H + 100 }} />}
          {/* 작게 시작해 커지며 나타남. 새 식물류는 미미르의 첫 말(가문) 다음, "처음 만나는 아이"에서 등장 */}
          {step === 'result' && !filling && !draining && result && (!liquid || lines.length < 3) && (
            <Animated.View pointerEvents="none" entering={ZoomIn.duration(800)} style={box(STONE.x + 110, STONE.y + 230, 160, 160)}>
              <Image source={CHAR_IMG[result]} style={StyleSheet.absoluteFill} />
            </Animated.View>
          )}

          {/* 샘: 미미르는 bg_master에 그려져 있음. 누르면 한마디 */}
          <Pressable
            ref={mimirRef}
            style={box(75, 7870, 250, 370)} // 머리끝(7880)부터 우물 아래(8230)까지
            onPress={tap(() => setTalk({ title: '미미르', body: nextTalk(MIMIR_TALK) }))}
            disabled={!free}
            accessibilityRole="button"
            accessibilityLabel="미미르"
          />
        </Animated.View>
          {/* 상층부 깃발(화분 문양) = 반려식물 등록, 홈 깃발(까마귀 문양) = 식물 수집 */}
          <Flag s={s} pos={pos} station={Y.top} y={502} w={149} h={321} source={img.careFlag} free={free} onPress={startRegister} targetRef={topFlagRef} />
          <Flag s={s} pos={pos} station={Y.home} y={128} w={149} h={321} source={img.addFlag} free={free} onPress={() => openCamera('collect')} />
        </View>
      </GestureDetector>

      {/* 설정 깃발(원본 80×250의 0.6배): 초록 배너 뒤에 매달려 아래 끝만 튀어나옴. 배너가 눌림을 막지 않아 배너 위를 눌러도 열림 */}
      <Animated.View style={[box(296, -40, 48, 150), settingFlag]}>
        <Pressable style={sink(styles.fill)} onPress={() => setSettings(true)} disabled={!free} accessibilityRole="button" accessibilityLabel="설정">
          <Image source={img.settingBtn} style={StyleSheet.absoluteFill} />
        </Pressable>
      </Animated.View>
      <Animated.View pointerEvents="none" style={[box(0, 0, 360, 160), curtain]}>
        <Image source={img.top} style={StyleSheet.absoluteFill} />
      </Animated.View>

      {step === 'analyzing' && (
        <TextBox s={s} title="미미르" body="흠... 어떤 아이인지 살펴보는 중이네." />
      )}
      {step === 'result' && !filling && lines[0] && (
        <Pressable style={StyleSheet.absoluteFill} onPress={onNext}>
          <TextBox s={s} title={lines[0].title} body={lines[0].body} />
        </Pressable>
      )}
      {talk && (
        <Pressable style={[StyleSheet.absoluteFill, talk.speaker && styles.talkDim]} onPress={() => setTalk(null)}>
          {/* 첫 화면 인사처럼 캐릭터가 대화창 왼쪽 위에 서서 말함 */}
          {talk.speaker && PORTRAITS[talk.speaker] && (
            <Image
              source={PORTRAITS[talk.speaker]}
              contentFit="contain"
              style={[styles.portrait, { width: 180 * s, height: 180 * s, bottom: 32 + 225 * s, marginLeft: -170 * s }]}
            />
          )}
          <TextBox s={s} title={talk.title} body={talk.body} />
        </Pressable>
      )}
      {picking && (
        <Pressable style={StyleSheet.absoluteFill} onPress={() => setPicking(false)}>
          {collected.length ? (
            // Pressable: 판의 회색 칸을 눌러도 안 닫히게
            <Pressable style={box(SELECT.x, SELECT.y, SELECT.w, SELECT.h)}>
              <Image source={img.selectBox} style={StyleSheet.absoluteFill} />
              {PICKS.filter((p) => collected.includes(p.char)).map((p) => (
                <Pressable key={p.char} style={shrink(box(p.x, p.y, p.size, p.size))} hitSlop={HIT} onPress={() => { pickMain(p.char); setPicking(false); }}>
                  <Image source={p.src} style={StyleSheet.absoluteFill} />
                </Pressable>
              ))}
            </Pressable>
          ) : (
            // 모은 아이가 없으면 메인 캐릭터는 기본값 슈나라, 슈나가 직접 말함
            <TextBox s={s} title={PERSONAL_NAMES[TOUR_SPEAKER]} body={'아직 모은 애가 없잖아.\n까마귀 깃발 눌러서 찾아와 봐.'} />
          )}
        </Pressable>
      )}
      {plantMenu !== 'closed' && myPlant && (
        <Pressable style={StyleSheet.absoluteFill} onPress={() => setPlantMenu('closed')}>
          <Animated.View entering={SlideInDown} exiting={SlideOutDown} pointerEvents="box-none" style={StyleSheet.absoluteFill}>
            {plantMenu === 'deleting' ? (
              <TextBox
                s={s}
                title={myPlant.nickname}
                body={'정말 떠나보내겠는가?\n돌봄·검진 기록도 함께 지워진다네.\n\n(삭제 깃발을 한 번 더 누르면 삭제,\n다른 곳을 누르면 취소)'}
              />
            ) : (
              <CareBox s={s} name={myPlant.nickname} checkup={myPlant.checkup} care={myPlant.care} onCare={onCare} />
            )}
          </Animated.View>
          {banner(22, -8, img.careBtn, '검진', () => {
            setPlantMenu('closed');
            openCamera('checkup');
          }, MENU_MS)}
          {banner(285, -8, img.deleteBtn, '삭제', plantMenu === 'deleting' ? onDelete : () => setPlantMenu('deleting'), MENU_MS)}
        </Pressable>
      )}
      {settings && <Settings onClose={() => setSettings(false)} />}
      {detail && (
        <Pressable style={[StyleSheet.absoluteFill, styles.dim]} onPress={() => setDetail(null)}>
          {detail.char && <Image source={detail.char} style={[styles.detailChar, { width: 220 * s, height: 220 * s, bottom: 32 + 262 * s }]} />}
          <TextBox s={s} title={detail.name} body={detail.desc} />
        </Pressable>
      )}
      {/* 처음 들어온 사람에게 조작법을 보여주는 투어. 설명하는 자리만 밝게 두고 나머지는 어둡게, 눌러서 다음으로 */}
      {/* 투어 끝: 잠깐 까매졌다가 걷히며 접속 인사로 넘어감 */}
      {tourOutro && <Animated.View pointerEvents="none" entering={FadeIn.duration(200)} exiting={FadeOut.duration(500)} style={[StyleSheet.absoluteFill, styles.black]} />}
      {tour !== null && tourReady && (
        <Pressable style={StyleSheet.absoluteFill} onPress={nextTourStep} accessibilityRole="button" accessibilityLabel="다음">
          {spotlightRect ? (
            <TourSpotlight width={width} height={height} rect={spotlightRect} />
          ) : (
            <View pointerEvents="none" style={[StyleSheet.absoluteFill, TOUR[tour].black ? styles.black : styles.tourDim]} />
          )}
          {/* 투어는 슈나(홈 기본 캐릭터)가 안내함. 대화창 오른쪽 위에 서고 하반신은 대화창 뒤로 가려짐.
              홈은 뒤에 슈나가 이미 있고, 화분 깃발 단계는 대화창이 위로 올라가 자리가 없어 안 띄움 */}
          {PORTRAITS[TOUR_SPEAKER] && TOUR[tour].station !== Y.home && TOUR[tour].boxBottom === undefined && (
            <Animated.View key={`${tour}`} entering={FadeIn.duration(300)} style={StyleSheet.absoluteFill} pointerEvents="none">
              <Image
                source={PORTRAITS[TOUR_SPEAKER]}
                contentFit="contain"
                style={[styles.portrait, { width: 220 * s, height: 220 * s, bottom: tourBoxBottom + 190 * s, marginLeft: -15 * s }]}
              />
            </Animated.View>
          )}
          <TextBox s={s} title={PERSONAL_NAMES[TOUR_SPEAKER]} body={TOUR_LINES[tour]} bottom={tourBoxBottom} />
          <Pressable style={[styles.tourSkip, { top: 48 * s }]} onPress={skipTour} accessibilityRole="button" accessibilityLabel="투어 건너뛰기">
            <Text style={styles.tourSkipLabel}>건너뛰기</Text>
          </Pressable>
        </Pressable>
      )}

      <Modal visible={step === 'camera'} transparent animationType="none" onShow={onEyeShow} onRequestClose={closeCamera}>
        <View style={styles.page}>
          <Animated.View style={[styles.camBg, { width: EYE_W * s }, eyeStyle]}>
            {/* 눈: 카메라를 구멍(지름 307, 가운데 181·290)보다 조금 크게 그림 뒤에 깔아, 검은 테두리가 가장자리를 가림 */}
            {eyeFixed && (
              <View style={[box(25, 134, 313, 313), styles.lens, { borderRadius: 156.5 * s }]}>
                {permission?.granted ? (
                  <Lens camRef={camera}flash={flash ? 'on' : 'off'} onReady={() => setCamReady(true)} />
                ) : (
                  <Pressable style={styles.lensMsg} onPress={requestPermission}>
                    <Text style={styles.lensText}>눌러서 카메라 허용</Text>
                  </Pressable>
                )}
              </View>
            )}
            <Image pointerEvents="none" source={img.bgCamera} style={box(0, 0, EYE_W, H)} />
            {/* 부리의 원 = 셔터 */}
            {eyeFixed && (
              <Pressable style={shrink(box(151, 634, 60, 60))} onPress={onShutter} accessibilityRole="button" accessibilityLabel="촬영">
                <Image source={img.shutter} style={styles.fill} />
              </Pressable>
            )}
          </Animated.View>
          <Animated.View pointerEvents="box-none" style={[StyleSheet.absoluteFill, eyeBannerStyle]}>
            {/* 위쪽 왼쪽·가운데·오른쪽: 뒤로, 앨범, 플래시 */}
            {banner(27, -30, img.backBtn, '뒤로', closeCamera)}
            {banner(160, -30, img.albumBtn, '앨범에서 고르기', onGallery)}
            {/* 플래시를 켜면 배너가 조금 더 내려옴 */}
            {banner(292, flash ? -20 : -30, img.flashBtn, flash ? '플래시 끄기' : '플래시 켜기', () => setFlash(!flash))}
          </Animated.View>
        </View>
      </Modal>
    </View>
  );
}

// 반려식물: 길게 누르면 들어 올려, 놓은 곳에서 가장 가까운 자리로 옮김(그 자리 식물과 맞바꿈).
// 같은 자리에서는 양옆으로 SLIDE 만큼 비켜 앉을 수 있음. 짧게 누르면 진단 박스.
function Plant({ s, plant, free, onPress, onMove }: { s: number; plant: MyPlant; free: boolean; onPress: () => void; onMove: (to: Seat) => void }) {
  const x = useSharedValue(spotXY(plant.spot, plant.dx).x);
  const y = useSharedValue(spotXY(plant.spot).y);
  const from = useSharedValue({ x: 0, y: 0 });
  const lifted = useSharedValue(0);
  const drag = usePanGesture({
    enabled: free,
    activateAfterLongPress: 400,
    onActivate: () => {
      'worklet';
      scheduleOnRN(setDragged, true);
      from.value = { x: x.value, y: y.value };
      lifted.value = withTiming(1, { duration: 120 });
    },
    onUpdate: (e) => {
      'worklet';
      x.value = Math.min(Math.max(from.value.x + e.translationX / s, -PLANT / 2), W - PLANT / 2);
      y.value = Math.min(Math.max(from.value.y + e.translationY / s, -PLANT / 2), FLAG_TOP - PLANT);
    },
    onDeactivate: () => {
      'worklet';
      lifted.value = withTiming(0, { duration: 120 });
      const to = nearestSpot(x.value, y.value);
      // 가지 위 그 자리로 내려앉음. 다른 가지면 부모가 자리를 바꾸고 아래 useEffect 가 맞춤
      x.value = withTiming(SPOTS[to.spot][0] + to.dx, { duration: 250 });
      y.value = withTiming(SPOTS[to.spot][1], { duration: 250 });
      scheduleOnRN(onMove, to);
    },
  });
  // 자리가 바뀌면(내가 옮겼거나 맞바뀌었거나) 그 자리로 미끄러짐
  useEffect(() => {
    x.value = withTiming(spotXY(plant.spot, plant.dx).x, { duration: 250 });
    y.value = withTiming(spotXY(plant.spot).y, { duration: 250 });
  }, [plant.spot, plant.dx, x, y]);
  // 아래 가지 식물이 앞에 오게(위 식물의 발이 아래 식물 머리를 가리지 않게). 들고 있는 식물은 맨 앞
  const depth = spotXY(plant.spot).y;
  const style = useAnimatedStyle(() => ({
    left: x.value * s,
    top: (Y.top + y.value) * s,
    zIndex: lifted.value > 0 ? 1000 : depth,
    transform: [{ scale: 1 + lifted.value * 0.12 }],
    opacity: 1 - lifted.value * 0.15,
  }));
  return (
    <GestureDetector gesture={drag}>
      <Animated.View style={[styles.plant, { width: PLANT * s, height: PLANT * s }, style]}>
        <Pressable style={shrink(styles.fill)} onPress={tap(onPress)} disabled={!free} accessibilityRole="button" accessibilityLabel={plant.nickname}>
          {plant.character_id && <Image source={CHAR_IMG[plant.character_id]} style={StyleSheet.absoluteFill} />}
        </Pressable>
      </Animated.View>
    </GestureDetector>
  );
}

// 오딘의 눈 렌즈: 두 손가락으로 벌리면 확대, 오므리면 축소. 확대 값만 이 안에서 바뀌어 월드 화면 전체를 다시 그리지 않음.
const ZOOM_SPEED = 0.4; // 손가락을 두 배로 벌릴 때 늘어나는 확대 값(0~1). 클수록 빨리 커짐
// 늘 뒤 카메라(방향 바꾸기 버튼은 뺌)
function Lens({ camRef, flash, onReady }: {
  camRef: React.RefObject<CameraView | null>;
  flash: 'off' | 'on';
  onReady: () => void;
}) {
  const [zoom, setZoom] = useState(0);
  const cur = useSharedValue(0);
  const from = useSharedValue(0);
  const pinch = usePinchGesture({
    onActivate: () => {
      'worklet';
      from.value = cur.value;
    },
    onUpdate: (e) => {
      'worklet';
      cur.value = Math.min(Math.max(from.value + (e.scale - 1) * ZOOM_SPEED, 0), 1);
      scheduleOnRN(setZoom, cur.value);
    },
  });
  // 모달 안이라 제스처가 동작하려면 루트가 따로 필요함(안드로이드)
  return (
    <GestureHandlerRootView style={styles.fill}>
      <GestureDetector gesture={pinch}>
        <CameraView ref={camRef} style={styles.fill} facing="back" flash={flash} zoom={zoom} onCameraReady={onReady} />
      </GestureDetector>
    </GestureHandlerRootView>
  );
}

// 깃발: 화면에 고정. 층에 도착하면 깃대 밑동을 축으로 돌아 들어와 8° 기울어 서고, 떠나면 왼쪽으로 돌아 나감
function Flag({ s, pos, station, y, w, h, source, free, onPress, targetRef }: {
  s: number;
  pos: SharedValue<number>;
  station: number;
  y: number;
  w: number;
  h: number;
  source: number;
  free: boolean;
  onPress: () => void;
  targetRef?: React.RefObject<any>; // 투어가 실제 화면 위치를 잴 때 씀(기울어진 채로도 측정값을 그대로 씀)
}) {
  // 다 돌아 나간 뒤에는 화면 밖으로 빼서, 다른 층에서 깃대 밑동을 눌러도 반응하지 않게
  const style = useAnimatedStyle(() => {
    const t = Math.min(Math.abs(pos.value - station) / FLAG_D, 1);
    return { transform: [{ translateX: t === 1 ? -1000 : 0 }, { rotate: `${8 - 50 * t}deg` }] };
  });
  return (
    <Animated.View ref={targetRef} style={[at(s)(-20, y, w, h), styles.flag, style]}>
      <Pressable style={sink(styles.fill)} onPress={tap(onPress)} disabled={!free}>
        <Image source={source} style={StyleSheet.absoluteFill} />
      </Pressable>
    </Animated.View>
  );
}

// 투어 중 설명하는 자리만 밝게 두고 나머지를 어둡게. RN엔 구멍 뚫린 사각형이 없어 둘레 4장으로 감싼다.
// rect 는 measureInWindow로 잰 실제 window 기준 좌표(이미 기기·스케일 반영돼 있어 추가 계산 없이 그대로 씀).
const TOUR_PAD = 8; // 타겟 상하좌우에 둘 여백. 테두리가 이 여백 안에 그려져 타겟을 가리지 않음
function TourSpotlight({ width, height, rect }: { width: number; height: number; rect: Rect }) {
  const x = Math.max(0, rect.x - TOUR_PAD);
  const y = Math.max(0, rect.y - TOUR_PAD);
  const right = Math.min(width, rect.x + rect.width + TOUR_PAD);
  const bottom = Math.min(height, rect.y + rect.height + TOUR_PAD);
  const w = Math.max(0, right - x);
  const h = Math.max(0, bottom - y);
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <View style={[styles.tourDim, { position: 'absolute', left: 0, top: 0, width, height: y }]} />
      <View style={[styles.tourDim, { position: 'absolute', left: 0, top: y + h, width, height: Math.max(0, height - (y + h)) }]} />
      <View style={[styles.tourDim, { position: 'absolute', left: 0, top: y, width: x, height: h }]} />
      <View style={[styles.tourDim, { position: 'absolute', left: x + w, top: y, width: Math.max(0, width - (x + w)), height: h }]} />
      <View style={[styles.spotlightBorder, { left: x, top: y, width: w, height: h }]} />
    </View>
  );
}

function TextBox({ s, title, body, bottom }: { s: number; title: string; body: string; bottom?: number }) {
  return (
    <DialogBox s={s} id={`${title}|${body}`} title={title} bottom={bottom}>
      <Text style={styles.body}>{body}</Text>
    </DialogBox>
  );
}

// 반려식물 진단 박스(obj_carebox.png 360×360). 위 탭에 이름, 윗판의 틀 세 칸에 돌봄 버튼, 그 아래 빈 곳에 최근 진료,
// 가름선 아래 판에 기본 관리 정보. 칸 좌표는 그림의 px 라 그림이 바뀌면 여기 숫자만 맞춤.
const CARE_SLOTS_X = [56, 140, 224]; // 틀 바깥 왼쪽. 틀은 81×40, 위 83
function CareBox({ s, name, checkup, care, onCare }: { s: number; name: string; checkup: string; care: string; onCare: (kind: CareKind) => void }) {
  const area = (x: number, y: number, w: number, h: number) =>
    ({ position: 'absolute', left: x * s, top: y * s, width: w * s, height: h * s }) as const;
  return (
    <View style={[styles.careBox, { width: 360 * s, height: 360 * s, marginLeft: -180 * s }]}>
      <Image source={img.careBox} style={StyleSheet.absoluteFill} />
      <View style={[area(80, 24, 201, 34), styles.center]}>
        <Text style={styles.title} numberOfLines={1}>{name}</Text>
      </View>
      {(Object.keys(CARE) as CareKind[]).map((kind, i) => (
        <Pressable
          key={kind}
          style={({ pressed }) => [area(CARE_SLOTS_X[i], 83, 81, 40), styles.center, pressed && styles.shrink]}
          onPress={() => onCare(kind)}
          accessibilityRole="button"
        >
          <Text style={styles.title} numberOfLines={1}>{CARE[kind].label}</Text>
        </Pressable>
      ))}
      <View style={[area(55, 124, 251, 76), styles.center, { gap: 5 * s }]}>
        <Text style={styles.careHead}>최근 진료</Text>
        <Text style={styles.careText} numberOfLines={2}>{checkup}</Text>
      </View>
      <View style={[area(55, 228, 251, 84), styles.center, { gap: 5 * s }]}>
        <Text style={styles.careHead}>기본 관리 정보</Text>
        <Text style={styles.careText} numberOfLines={3}>{care}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  shrink: { transform: [{ scale: 0.9 }] },
  sink: { transform: [{ translateY: 8 }] },
  plant: { position: 'absolute' },
  page: { flex: 1, overflow: 'hidden' },
  dim: { backgroundColor: 'rgba(0,0,0,0.5)' },
  black: { backgroundColor: '#000' },
  tourDim: { backgroundColor: 'rgba(0,0,0,0.7)' }, // 투어에서 밝힌 곳 밖. 슈나·대화가 잘 보이게 다른 어둠보다 진하게
  spotlightBorder: { position: 'absolute', borderWidth: 2, borderColor: 'rgba(255,255,255,0.85)', borderRadius: 8 },
  tourSkip: { position: 'absolute', right: 16, paddingHorizontal: 10, paddingVertical: 6 },
  tourSkipLabel: { color: 'rgba(255,255,255,0.75)', fontSize: 13, textDecorationLine: 'underline' },
  flag: { transformOrigin: 'left bottom' },
  detailChar: { position: 'absolute', alignSelf: 'center' }, // 대사창(bottom 32, 높이 270) 바로 위
  careBox: { position: 'absolute', left: '50%', bottom: 32 }, // 대화창과 같은 바닥 높이
  center: { alignItems: 'center', justifyContent: 'center' },
  talkDim: { backgroundColor: 'rgba(0,0,0,0.65)' }, // 첫 화면 인사와 같은 어둡기
  portrait: { position: 'absolute', left: '50%' },
  careHead: { color: '#fff', fontSize: 18, fontWeight: '700' },
  careText: { color: '#fff', fontSize: 15, lineHeight: 20, textAlign: 'center' }, // 아래 판이 낮아 body보다 줄 간격만 좁힘
  title: { color: '#fff', fontSize: 16 },
  body: { color: '#fff', fontSize: 15, lineHeight: 22, textAlign: 'center' },
  camBg: { flex: 1, backgroundColor: '#fff' }, // bg_camera 바탕색. 세로로 긴 화면에서 아래 빈 곳 채움
  lens: { overflow: 'hidden' },
  lensMsg: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  lensText: { color: '#777', fontSize: 15 },
  camSide: { borderRadius: 24, backgroundColor: '#fffc', alignItems: 'center', justifyContent: 'center' }, // 검은 깃털 위에서도 보이게 흰 바탕
});
