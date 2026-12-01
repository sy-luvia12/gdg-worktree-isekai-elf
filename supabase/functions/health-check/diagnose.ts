// 사진과 돌봄 기록으로 식물 상태를 진단한다. AI 담당이 채운다 (README 참고).

export const CAUSE_CODES = [
  'healthy', 'overwatering', 'underwatering', 'nutrient_deficiency', 'rootbound', 'repot_stress',
  'light_too_much', 'light_too_little', 'temperature_humidity', 'pests', 'disease', 'natural_aging', 'unknown',
] as const;

export type DiagnosisInput = {
  photo: Blob;
  /** 요청의 note (오늘 메모) */
  note: string | null;
  /** 마지막 기록이 며칠 전인지 (한국 날짜 기준). 기록이 없으면 null */
  days_since_water: number | null;
  days_since_nutrient: number | null;
  days_since_repot: number | null;
  water_count_14d: number;
  /** 최근 14일 물 기록 사이의 평균 간격(일). 기록이 2개 미만이면 null */
  water_interval_avg_14d: number | null;
  /** 최근 4주 메모, 오래된 것부터 */
  memos_4w: { date: string; kind: string; memo: string }[];
  /** 최근 검진 최대 3건, 새것부터 */
  recent_checks: { date: string; status: string; summary: string }[];
};

export type Diagnosis = {
  status: 'green' | 'yellow' | 'red';
  summary: string;
  /** 1~3개. confidence 는 0~1 */
  causes: { code: (typeof CAUSE_CODES)[number]; confidence: number }[];
  /** 1~3개 */
  actions: string[];
  mimir_message: string;
  /** recent_checks 가 비어 있으면 서버가 first 로 저장한다. 있으면 first 를 쓰지 않는다 */
  trend: 'first' | 'improving' | 'same' | 'worse';
  observed_symptoms: string[];
  /** 없으면 빈 문자열 */
  needs_more_info: string;
  /** 검진에 쓴 모델 이름 */
  model: string;
};

export async function diagnose(_input: DiagnosisInput): Promise<Diagnosis> {
  throw new Error('diagnose is not implemented');
}
