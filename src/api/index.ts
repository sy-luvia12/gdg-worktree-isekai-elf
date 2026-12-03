// 화면이 쓰는 API를 모은 곳. 함수 위 번호(C-1 등)는 API 명세(docs/API.md) 번호.
// ./dummy 는 아직 한 군데만 씀: 서버에 비어 있는 캐릭터 설명.
import { FunctionsHttpError } from '@supabase/supabase-js';
import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import * as dummy from './dummy';
import { supabase } from './supabase';

// ---- 응답 타입 (API 초안 2장·3장) ----

export type Character = {
  id: string; // p00, c111 ...
  parent_id: string | null;
  kind: 'parent' | 'child';
  name: string;
  description: string;
  image_path: string | null; // 부모 노드는 null
  icon_path: string | null;
};
export type CharacterRef = Pick<Character, 'id' | 'name' | 'image_path'>;

export type CharacterCollection = {
  character_id: string;
  species_count: number;
  discovery_count: number;
  first_discovered_at: string;
  latest_photo_path: string;
};

export type PlantSpecies = {
  id: string;
  scientific_name: string;
  korean_name: string;
  genus: string;
  family: string;
  family_ko: string;
  description: string;
  light: string;
  water_interval_days: number;
  nutrient_interval_days: number | null;
  repot_interval_days: number | null;
  character_id: string | null;
  info_source: 'seed' | 'llm';
};

export type Candidate = {
  species_id: string;
  scientific_name: string;
  korean_name: string;
  confidence: number;
  character_id: string | null;
  is_collected: boolean;
  is_character_collected: boolean | null;
};
export type Identification = { identification_id: string; candidates: Candidate[] };

export type Discovery = {
  id: string;
  user_id: string;
  species_id: string;
  identification_id: string | null;
  photo_path: string;
  confidence: number;
  memo: string | null;
  discovered_at: string;
};

export type UserPlant = {
  id: string;
  user_id: string;
  species_id: string | null;
  nickname: string;
  photo_path: string;
  adopted_on: string | null;
  water_interval_days: number;
  nutrient_interval_days: number | null;
  repot_interval_days: number | null;
  created_at: string;
};

// I-2, U-1 공통 꼬리
type NewFlags = { is_new_species: boolean; is_new_character: boolean; character: CharacterRef | null };
export type SaveDiscoveryResult = NewFlags & { discovery: Pick<Discovery, 'id' | 'species_id' | 'discovered_at'> };
export type RegisterPlantResult = NewFlags & { user_plant: UserPlant };

export type HealthStatus = 'green' | 'yellow' | 'red';
export type UserPlantStatus = {
  user_plant_id: string;
  nickname: string;
  last_watered_at: string | null;
  next_water_on: string | null;
  last_nutrient_at: string | null;
  next_nutrient_on: string | null;
  last_repot_at: string | null;
  next_repot_on: string | null;
  latest_health_status: HealthStatus | null;
  latest_health_summary: string | null;
  character_id: string | null; // 엘프 그림. 종을 정하지 못한 식물은 null
};
export type UserPlantDetail = UserPlant & { plant_species: PlantSpecies | null };

export type HealthCheck = {
  id: string;
  status: HealthStatus;
  summary: string;
  mimir_message: string;
  causes: { code: string; confidence: number }[];
  actions: string[];
  confidence: number;
  trend: 'first' | 'improving' | 'same' | 'worse';
  observed_symptoms: string[];
  needs_more_info: string;
  created_at: string;
};

// ---- 호출 ----
// 실패하면 화면에 보여줄 문구를 Error 로 던짐. 원래 에러는 콘솔에 남김.

function unwrap<T>({ data, error }: { data: unknown; error: { message: string } | null }, message: string): T {
  if (error) {
    console.warn(error.message);
    throw new Error(message);
  }
  return data as T;
}
const LOAD_FAILED = '불러오지 못했네. 잠시 뒤에 다시 해 보게.';
const SAVE_FAILED = '기록하지 못했네. 다시 해 보게.';
const PHOTO_FAILED = '사진을 담지 못했네. 다시 찍어 보게.';

/** P-1 사진 업로드. 긴 변 1280px 이하 JPEG 로 줄여 {내 ID}/ 아래에 올림. */
export async function uploadPhoto(uri?: string): Promise<{ path: string }> {
  if (!uri) throw new Error(PHOTO_FAILED);
  const { data } = await supabase.auth.getSession();
  if (!data.session) throw new Error('다시 로그인해야 하네.');

  const image = await ImageManipulator.manipulate(uri, { maxWidth: 1280, maxHeight: 1280 }).renderAsync();
  const jpeg = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.7 });
  const bytes = await new File(jpeg.uri).arrayBuffer(); // React Native 에서는 Blob 대신 ArrayBuffer 로 올림

  // identify 함수는 파일 이름에 영문·숫자·_·- 만 받음
  const path = `${data.session.user.id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
  unwrap(await supabase.storage.from('photos').upload(path, bytes, { contentType: 'image/jpeg' }), PHOTO_FAILED);
  return { path };
}

/** Edge Function 호출. 에러의 message 는 화면 문구라 그대로 던짐. */
async function invoke<T>(name: string, body: object): Promise<T> {
  const { data, error } = await supabase.functions.invoke<T>(name, { body });
  if (data) return data;
  const res = error instanceof FunctionsHttpError ? await error.context.json().catch(() => null) : null;
  console.warn(error?.message, res?.error?.code);
  throw new Error(res?.error?.message ?? '지금은 살펴볼 수 없네. 잠시 뒤에 다시 해 보게.');
}

/** I-1 식물 식별 */
export const identify = (photo_path: string) => invoke<Identification>('identify', { photo_path });

/** I-2 수집 저장 */
export const saveDiscovery = async (args: {
  identification_id: string | null;
  species_id: string;
  photo_path: string;
  memo?: string;
}) => unwrap<SaveDiscoveryResult>(await supabase.rpc('save_discovery', args), SAVE_FAILED);

/** C-1 캐릭터 전체(가계도 틀). 서버 설명이 비어 있는 동안은 앱에 있던 글을 씀. */
export async function getCharacters(): Promise<Character[]> {
  const rows = unwrap<Character[]>(await supabase.from('characters').select('*').order('id'), LOAD_FAILED);
  const local = new Map((await dummy.getCharacters()).map((c) => [c.id, c.description]));
  return rows.map((c) => ({ ...c, description: c.description || (local.get(c.id) ?? '') }));
}

/** C-2a 내 도감(식물류). 모은 식물류만 옴. */
export const getMyCharacterCollection = async () =>
  unwrap<CharacterCollection[]>(await supabase.from('my_character_collection').select('*'), LOAD_FAILED);

/** U-1 반려식물 등록(도감 수집도 같이 됨) */
export const registerPlant = async (args: {
  nickname: string;
  photo_path: string;
  species_id: string | null;
  identification_id?: string;
  adopted_on?: string;
}) => unwrap<RegisterPlantResult>(await supabase.rpc('register_plant', args), SAVE_FAILED);

/** U-2 식물함 목록 */
export const getMyPlants = async () =>
  unwrap<UserPlantStatus[]>(await supabase.from('user_plant_status').select('*'), LOAD_FAILED);

/** U-3 반려식물 상세 */
export const getPlant = async (id: string) =>
  unwrap<UserPlantDetail>(await supabase.from('user_plants').select('*, plant_species(*)').eq('id', id).single(), LOAD_FAILED);

/** L-1 돌봄 기록. 다음 날짜는 서버가 계산하므로 성공하면 U-2 를 다시 부름. */
export const addCare = async (user_plant_id: string, kind: 'water' | 'nutrient' | 'repot'): Promise<void> => {
  const { data } = await supabase.auth.getSession();
  if (!data.session) throw new Error('다시 로그인해야 하네.');
  unwrap(await supabase.from('care_logs').insert({ user_id: data.session.user.id, user_plant_id, kind }), SAVE_FAILED);
};

/** U-5 반려식물 삭제(돌봄·검진 기록도 같이 지워지고 도감은 남음) */
export const deletePlant = async (id: string): Promise<void> => {
  unwrap(await supabase.from('user_plants').delete().eq('id', id), '떠나보내지 못했네. 다시 해 보게.');
};

/** H-1 건강 검진. 식물이 아닌 사진(422 NOT_A_PLANT)이나 등록한 식물과 분명히 다른 사진(422 PLANT_MISMATCH)이면 message 에 다시 찍어 달라는 미미르 대사가 있음. */
export const healthCheck = (args: { user_plant_id: string; photo_path: string; note?: string }) =>
  invoke<HealthCheck>('health-check', args);
