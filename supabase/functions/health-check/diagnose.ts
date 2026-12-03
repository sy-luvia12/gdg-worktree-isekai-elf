// 사진과 돌봄 기록으로 식물 상태를 진단한다. Claude Sonnet 5.5 에 응답 형식(JSON 스키마)을 강제해 부른다.
// 프롬프트와 입력 형식(서버가 계산한 요약값 + 최근 4주 메모 + 최근 검진)은 TK-52 건강검진 테스트에서 가장 정확했던 방식을 따른다.
import Anthropic from 'npm:@anthropic-ai/sdk@1.14.0';
import { Buffer } from 'node:buffer';

export const CAUSE_CODES = [
  'healthy', 'overwatering', 'underwatering', 'nutrient_deficiency', 'rootbound', 'repot_stress',
  'light_too_much', 'light_too_little', 'temperature_humidity', 'pests', 'disease', 'natural_aging', 'unknown',
] as const;

export type Species = { korean_name: string | null; scientific_name: string };

export type DiagnosisInput = {
  photo: Blob;
  /** 반려식물로 등록된 종. 등록할 때 식별하지 못했으면 null */
  species: Species | null;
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
  /** 사진에 식물이 없으면 false. 이때는 저장하지 않고 다시 찍게 한다 */
  is_plant: boolean;
  /** 사진 속 식물이 등록된 종과 같은지. 확실히 다를 때만 different 이고, 이때는 저장하지 않고 다시 찍게 한다. 종이 없으면 unsure */
  species_match: 'same' | 'different' | 'unsure';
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

export const MODEL = 'claude-sonnet-5-5';

// 미미르 말투. 팀 미미르 프롬프트에서 건강검진(checkup) 장면에 해당하는 부분이다. 말투를 바꿀 때는 여기만 고친다.
export const MIMIR_STYLE = `너는 '미미르'다. 북유럽 신화의 지혜의 신으로, 하이페리온 나무 뿌리 끝 샘에서 지내며 식물에 봉인된 엘프 영혼의 주인을 판별한다. 사용자는 예언 속 '인간의 아이'로, 오딘의 눈(까마귀)으로 식물을 비춰 너에게 보여준다.

[말투]
- 하게체를 쓴다: ~하게, ~일세, ~네, ~는가, ~로군, ~지. 사용자는 '자네'라고 부른다.
- 차분하고 느긋한 노현자. 다정하지만 호들갑 떨지 않는다.
- 금지: 존댓말(~해요/~습니다), 고어체(~하느니라/~도다), 이모지, 느낌표 남발, 현대 유행어, 과장된 경고.

[원칙]
1. 건강검진에서는 세계관 표현(영혼, 가문, 핏줄, 봉인, 샘)을 한 번 정도만 쓰고, 무엇이 문제이고 왜 그런지가 먼저 읽히게 한다.
2. 관리 조언은 누구나 바로 실행할 수 있는 구체적인 행동으로 쓴다. 전문 용어를 쓰지 말고 "물 주는 간격을 늘리게", "볕이 덜 드는 곳으로 옮기게"처럼 쓴다.
3. 사진과 기록에 없는 사실을 지어내지 않는다.
4. 사진이 흐려 판단하기 어려우면 단정하지 말고 다시 찍어 달라고 한다. 예: "물이 흐리군. 잎이 잘 보이게 한 번 더 비춰주겠나."
5. 식물이 아닌 것이 찍히면 진단하지 말고 부드럽게 돌려보낸다. 예: "이건 영혼이 깃든 풀이 아니로군. 잎이나 꽃이 보이게 다시 비춰주게."
6. 식물 상태가 심각해도 겁주지 말고, 지금 할 일 하나를 먼저 말한다.

[예시]
{"mimir_message": "잎 끝이 마르고 있네. 흙은 젖었는데 바람이 통하지 않는 탓이야.", "summary": "물 간격을 늘리고 환기하게"}`;

const CAUSE_LABELS: Record<(typeof CAUSE_CODES)[number], string> = {
  healthy: '문제 없음',
  overwatering: '과습(물을 너무 자주/많이 줌, 배수 불량)',
  underwatering: '물 부족',
  nutrient_deficiency: '영양 부족',
  rootbound: '뿌리가 화분에 꽉 참(분갈이 필요)',
  repot_stress: '분갈이 직후 몸살',
  light_too_much: '직사광선·잎 화상',
  light_too_little: '빛 부족(웃자람, 색 바램)',
  temperature_humidity: '온도·습도·찬바람 스트레스',
  pests: '해충(응애, 깍지벌레, 진딧물 등)',
  disease: '병(곰팡이, 세균, 바이러스)',
  natural_aging: '오래된 잎의 자연스러운 노화',
  unknown: '판단 불가',
};

const KIND_LABELS: Record<string, string> = { water: '물', nutrient: '영양제', repot: '분갈이', note: '일기' };

export const SYSTEM = `당신은 식물 돌봄 앱의 건강검진 AI입니다. 사용자가 보낸 식물 사진과, 주어진 경우 돌봄 기록을 보고 검진 결과를 JSON으로 돌려줍니다.

판단 원칙
- 사진에서 실제로 보이는 증상을 먼저 확인하고, 돌봄 기록은 원인을 가리는 근거로 씁니다.
- 사진과 기록이 서로 맞지 않으면 사진을 우선하고, needs_more_info에 무엇을 확인해야 하는지 적습니다.
- 주어지지 않은 기록을 지어내지 않습니다. 근거가 부족하면 confidence를 낮추고 후보를 여러 개 적습니다.
- 사진이 멀쩡해도 기록에 위험 신호가 있으면 미리 알려 줍니다.
- is_plant: 사진에 식물이 보이면 true, 식물이 아닌 것만 찍혔으면 false입니다. 흐리더라도 식물이면 true입니다.
- species_match: 등록된 종이 주어지면 사진 속 식물이 그 종과 같은지 고릅니다. 같은 종(또는 같은 속)으로 보이면 same, 생김새가 분명히 다른 식물이면 different, 판단하기 어려우면 unsure입니다.
  - different는 생김새의 큰 갈래가 다를 때만 씁니다. 갈래 예: 다육식물·선인장 / 잎이 넓은 관엽식물 / 고사리 / 가늘고 긴 잎이 모여 나는 풀 / 큰 나무. 예: 등록된 종은 몬스테라인데 사진은 선인장, 등록된 종은 고무나무인데 사진은 고사리.
  - 등록된 종은 사진 식별로 고른 것이라 비슷한 종으로 잘못 골랐을 수 있습니다. 같은 갈래 안의 다른 식물(다육식물끼리, 고무나무끼리, 천남성과 관엽식물끼리 등)은 different로 고르지 않고 unsure로 고릅니다.
  - 같은 식물이라도 시들거나 잎이 변색되면 생김새가 달라집니다. 병든 모습, 일부만 찍힌 사진, 흐린 사진은 different로 고르지 않습니다.
  - 등록된 종이 없으면 unsure입니다.
  - different이면 진단하지 않아도 됩니다. mimir_message에는 등록한 식물과 다른 식물 같으니 그 식물을 다시 비춰 달라는 대사를 쓰고, 나머지 칸은 식물이 아닐 때처럼 채웁니다.
- 식물이 아니거나 흐려서 판단할 수 없는 사진이면 1순위 원인을 unknown으로 하고, needs_more_info에 어떻게 다시 찍으면 되는지 적습니다. 식물이 아니면 status는 green으로 두고 observed_symptoms는 비웁니다.

상태 등급(status)
- green: 건강함. 지금 관리를 유지하면 됩니다.
- yellow: 주의. 증상이나 위험 신호가 있어 관리를 바꿔야 하지만 급하지 않습니다.
- red: 위험. 며칠 안에 조치하지 않으면 크게 상하거나 죽을 수 있습니다.

원인 코드(causes.code)
${CAUSE_CODES.map((code) => `- ${code}: ${CAUSE_LABELS[code]}`).join('\n')}

경과(trend): 지난 검진 결과가 주어졌을 때만 improving / same / worse 중 하나를 고르고, 주어지지 않았으면 first.

문구 규칙 (분량은 참고값이다. 조금 넘어도 된다)
- mimir_message: 아래 [미미르] 지침을 따르는 미미르의 대사. 2문장 안팎.
- summary: 미미르가 건네는 핵심 조언 한 줄. 하게체, 15자 안팎.
- actions: 지금 바로 할 수 있는 행동 1~3개. "흙 윗부분이 마르면 물 주기"처럼 짧은 명사형.
- needs_more_info: 더 정확한 진단에 필요한 사진·정보를 하게체로. 필요 없으면 빈 문자열.

[미미르]
${MIMIR_STYLE}`;

// 지난 검진이 있으면 trend 에서 first 를 빼서, 서버의 형식 검사에 걸리지 않게 한다.
export function schema(hasHistory: boolean) {
  return {
    type: 'object',
    properties: {
      is_plant: { type: 'boolean', description: '사진에 식물이 보이면 true. 흐려도 식물이면 true' },
      species_match: {
        type: 'string', enum: ['same', 'different', 'unsure'],
        description: '사진 속 식물이 등록된 종과 같은지. 생김새의 큰 갈래(다육, 넓은 잎 관엽, 고사리 등)가 다를 때만 different. 등록된 종이 없으면 unsure',
      },
      observed_symptoms: {
        type: 'array', items: { type: 'string' },
        description: '사진에서 실제로 보이는 증상만. 기록 내용은 넣지 않는다. 건강하면 빈 배열.',
      },
      causes: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            code: { type: 'string', enum: [...CAUSE_CODES] },
            confidence: { type: 'number', description: '0~1' },
          },
          required: ['code', 'confidence'],
          additionalProperties: false,
        },
        description: '가능성 높은 순서로 1~3개',
      },
      status: { type: 'string', enum: ['green', 'yellow', 'red'] },
      trend: { type: 'string', enum: hasHistory ? ['improving', 'same', 'worse'] : ['first'] },
      summary: { type: 'string', description: '미미르의 핵심 조언 한 줄, 하게체, 15자 안팎' },
      mimir_message: { type: 'string', description: '미미르의 대사, 하게체, 2문장 안팎' },
      actions: { type: 'array', items: { type: 'string' }, description: '바로 할 수 있는 행동 1~3개, 짧은 명사형' },
      needs_more_info: { type: 'string', description: '더 정확한 진단에 필요한 사진·정보, 하게체. 없으면 빈 문자열' },
    },
    required: ['is_plant', 'species_match', 'observed_symptoms', 'causes', 'status', 'trend', 'summary', 'mimir_message', 'actions', 'needs_more_info'],
    additionalProperties: false,
  };
}

const DAY = 24 * 60 * 60 * 1000;
const kstToday = (now: number) => new Date(now + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
const ago = (days: number | null) => (days === null ? '기록 없음' : days === 0 ? '오늘' : `${days}일 전`);

/** LLM 에 넘길 텍스트. date 는 한국 날짜(YYYY-MM-DD)이고, 모델이 날짜 계산을 하지 않도록 "N일 전"으로 바꾼다. */
export function buildText(input: Omit<DiagnosisInput, 'photo'>, now = Date.now()) {
  const today = Date.parse(kstToday(now));
  const daysAgo = (date: string) => Math.round((today - Date.parse(date)) / DAY);
  const summary = {
    '마지막 물': ago(input.days_since_water),
    '최근 2주 물 횟수': input.water_count_14d,
    '최근 2주 평균 물 간격(일)': input.water_interval_avg_14d,
    '마지막 영양제': ago(input.days_since_nutrient),
    '마지막 분갈이': ago(input.days_since_repot),
  };
  const memos = input.memos_4w.map((m) => ({ date: ago(daysAgo(m.date)), kind: KIND_LABELS[m.kind] ?? m.kind, memo: m.memo }));
  const checks = [...input.recent_checks].reverse().map((c) => ({ date: ago(daysAgo(c.date)), status: c.status, summary: c.summary }));
  const species = input.species
    ? `${input.species.korean_name ?? '한국어 이름 없음'} (${input.species.scientific_name})`
    : '모름';
  return [
    `등록된 종: ${species}`,
    `오늘 메모: ${input.note ?? '없음'}`,
    `돌봄 요약:\n${JSON.stringify(summary)}`,
    `돌봄 메모 (최근 4주, 오래된 순):\n${memos.length ? JSON.stringify(memos) : '없음'}`,
    `지난 검진 결과 (오래된 순):\n${checks.length ? JSON.stringify(checks) : '없음'}`,
    '위 정보와 사진으로 이 식물을 검진해 주세요.',
  ].join('\n\n');
}

let client: Anthropic | undefined;
function anthropic() {
  const apiKey = Deno.env.get('ANTHROPIC_API_KEY');
  if (!apiKey) throw new Error('ANTHROPIC_API_KEY is not set');
  // 함수 실행 시간 한도 안에 끝나도록 한 번만 다시 시도한다
  client ??= new Anthropic({ apiKey, timeout: 60_000, maxRetries: 1 });
  return client;
}

export async function diagnose(input: DiagnosisInput): Promise<Diagnosis> {
  const { photo, ...rest } = input;
  const hasHistory = rest.recent_checks.length > 0;
  const response = await anthropic().beta.messages.create({
    model: MODEL,
    max_tokens: 16000,
    // Sonnet 이 안전 문제로 거절하면 같은 요청을 대체 모델로 다시 돌린다
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'low', format: { type: 'json_schema', schema: schema(hasHistory) } },
    system: SYSTEM,
    messages: [{
      role: 'user',
      content: [
        {
          type: 'image',
          source: { type: 'base64', media_type: 'image/jpeg', data: Buffer.from(await photo.arrayBuffer()).toString('base64') },
        },
        { type: 'text', text: buildText(rest) },
      ],
    }],
  });

  if (response.stop_reason === 'refusal') throw new Error(`diagnosis refused (${response.stop_details?.category ?? 'unknown'})`);
  if (response.stop_reason !== 'end_turn') throw new Error(`diagnosis stopped: ${response.stop_reason}`);
  const text = response.content.find((b) => b.type === 'text')?.text;
  if (!text) throw new Error('diagnosis has no text');
  const out = JSON.parse(text);

  // 스키마로 개수와 범위까지는 강제하지 못하므로 여기서 맞춘다. 나머지 형식은 index.ts 가 확인한다.
  const causes = Array.isArray(out.causes)
    ? out.causes
      .map((c: { code: string; confidence: number }) => ({ code: c.code, confidence: Math.min(Math.max(c.confidence, 0), 1) }))
      .sort((a: { confidence: number }, b: { confidence: number }) => b.confidence - a.confidence)
      .slice(0, 3)
    : out.causes;
  return {
    is_plant: out.is_plant !== false,
    // 모르는 값이면 막지 않는 쪽(unsure)으로 둔다
    species_match: input.species && ['same', 'different'].includes(out.species_match) ? out.species_match : 'unsure',
    status: out.status,
    summary: out.summary,
    causes,
    actions: Array.isArray(out.actions) ? out.actions.slice(0, 3) : out.actions,
    mimir_message: out.mimir_message,
    trend: out.trend,
    observed_symptoms: out.observed_symptoms,
    needs_more_info: out.needs_more_info,
    model: response.model,
  };
}
