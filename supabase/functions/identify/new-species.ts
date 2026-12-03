// Pl@ntNet 후보가 plant_species 에 없을 때 새 행의 내용을 만든다.
// 한국어 이름은 ① 국가표준식물목록 → ② Wikidata → ③ Claude 순서로 고른다 (plantapi 한국어 이름 비교 결과).
// 국명이 없는 종은 Claude 가 학명을 소리 나는 대로 옮긴 이름을 쓴다.
// 설명·빛·주기는 Claude Sonnet 5.5 가 만든다. 이름 조회와 Claude 호출은 서로 기다리지 않게 함께 시작한다.
import Anthropic from 'npm:@anthropic-ai/sdk@1.14.0';

export type NewSpecies = {
  scientific_name: string;
  genus: string;
  family: string;
};

export type SpeciesInfo = {
  korean_name: string;
  korean_name_source: 'standard' | 'dictionary' | 'llm';
  family_ko: string;
  description: string;
  light: string;
  water_interval_days: number;
  nutrient_interval_days: number | null;
  repot_interval_days: number | null;
};

export const MODEL = 'claude-sonnet-5-5';
const LOOKUP_TIMEOUT = 10_000;
const USER_AGENT = 'isekai-elf-identify/1.0';
const hangul = /[가-힣]/;

type NameHit = { korean_name: string; family_ko: string | null };

// ---------- ① 국가표준식물목록 (data.go.kr 산림청 국립수목원 국가표준식물목록 조회 서비스) ----------

const normSci = (s: string) => s.replace(/\s*×\s*/g, ' × ').replace(/\s+/g, ' ').trim();
const decode = (s: string) =>
  s.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#0*39;|&apos;/g, "'")
    .replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();

/** 학명이 정확히 같은 종인지 본다. 뒤에 붙은 것은 명명자만 허용하고 변종·품종·재배품종·잡종은 뺀다. */
export function sameSpecies(sci: string, name: string) {
  const s = normSci(sci);
  const target = normSci(name);
  if (!s.startsWith(target)) return false;
  const rest = s.slice(target.length);
  if (rest && !rest.startsWith(' ')) return false;
  // 재배품종은 'Aurea'처럼 따옴표 한 쌍으로 표시한다. 명명자 L'Hér.의 아포스트로피 하나는 허용한다.
  return !/(^|\s)(var\.|f\.|fo\.|subsp\.|ssp\.|nothosubsp\.|nothovar\.|cv\.)(\s|$)|['‘’][^'‘’]+['‘’]|×/.test(rest);
}

/**
 * scnmSearch XML 응답에서 같은 종을 고른다. 정명을 우선한다.
 * 표준 목록은 옛 분류를 쓰는 종이 있어(예: 산세베리아를 백합과로 둠) 과 학명이 Pl@ntNet 과 같을 때만 과 이름을 쓴다.
 */
export function pickStandard(xml: string, name: string, family: string): NameHit | null {
  const tag = (item: string, t: string) => decode(item.match(new RegExp(`<${t}>([\\s\\S]*?)</${t}>`))?.[1] ?? '');
  const rows = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map((m) => ({
    status: tag(m[1], 'stpltScnmRltnCdNm'),
    sci: tag(m[1], 'plantSpecsScnm'),
    korean: tag(m[1], 'plantGnrlNm'),
    family: tag(m[1], 'falmNm'),
    familyKo: tag(m[1], 'falmKorNm'),
  }));
  const hits = rows.filter((r) => sameSpecies(r.sci, name) && hangul.test(r.korean));
  const best = hits.find((h) => h.status === '정명') ?? hits[0];
  if (!best) return null;
  return { korean_name: best.korean, family_ko: best.family === family && hangul.test(best.familyKo) ? best.familyKo : null };
}

async function lookupStandard({ scientific_name: name, family }: NewSpecies): Promise<NameHit | null> {
  const raw = Deno.env.get('DATA_GO_KR_KEY')?.trim();
  if (!raw) return null;
  // data.go.kr 키는 Encoding/Decoding 두 형태가 있다. Encoding 키면 풀어서 쓴다.
  const serviceKey = raw.includes('%') ? decodeURIComponent(raw) : raw;
  const params = new URLSearchParams({ serviceKey, pageNo: '1', numOfRows: '100', reqScnm: name });
  // 키가 URL 에 들어가므로 URL 과 fetch 에러 원문은 남기지 않는다
  const res = await fetch(`https://apis.data.go.kr/1400119/KpniService/scnmSearch?${params}`, {
    signal: AbortSignal.timeout(LOOKUP_TIMEOUT),
  }).catch((e) => {
    throw new Error(`standard list request failed: ${(e as Error).name}`);
  });
  const xml = await res.text();
  const code = xml.match(/<resultCode>(\d+)<\/resultCode>/)?.[1];
  // 03 은 결과 없음
  if (!res.ok || (code && code !== '00' && code !== '03')) throw new Error(`standard list responded ${res.status} ${code ?? ''}`.trim());
  return pickStandard(xml, name, family);
}

// ---------- ② Wikidata ----------

async function lookupDictionary({ scientific_name: name }: NewSpecies): Promise<NameHit | null> {
  const q = `SELECT ?label ?common WHERE {
    ?item wdt:P225 ${JSON.stringify(name)} .
    OPTIONAL { ?item rdfs:label ?label FILTER(LANG(?label) = "ko") }
    OPTIONAL { ?item wdt:P1843 ?common FILTER(LANG(?common) = "ko") }
  }`;
  const res = await fetch(`https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(q)}`, {
    headers: { 'User-Agent': USER_AGENT, Accept: 'application/sparql-results+json' },
    signal: AbortSignal.timeout(LOOKUP_TIMEOUT),
  });
  if (!res.ok) throw new Error(`wikidata responded ${res.status}`);
  const rows: { label?: { value: string }; common?: { value: string } }[] = (await res.json()).results.bindings;
  // 한국어 라벨이 학명 그대로인 경우가 있어 한글이 든 값만 이름으로 본다. 라벨이 없으면 한국어 일반명(P1843)을 쓴다.
  const korean = rows.map((r) => r.label?.value).find((v) => v && hangul.test(v))
    ?? rows.map((r) => r.common?.value).find((v) => v && hangul.test(v));
  return korean ? { korean_name: korean, family_ko: null } : null;
}

// ---------- ③ Claude ----------

export const SYSTEM = `당신은 식물 도감 앱에 새 종의 기본 정보를 채웁니다. 학명, 속, 과를 받고 JSON으로 답합니다.

- korean_name: 국가표준식물목록에서 쓰는 그 종의 국명 하나. 정해진 국명이 없거나 확신이 없으면 학명을 한글로 소리 나는 대로 옮깁니다(예: Calathea orbifolia → 칼라테아 오르비폴리아). 새 이름을 지어내지 않습니다.
- family_ko: 과의 한국어 이름만 씁니다 (예: Araceae → 천남성과, Marantaceae → 마란타과). 설명을 붙이지 않습니다.
- description: 도감에 나가는 설명. 이미 있는 종들과 문체를 맞춥니다.
  - 그 식물이 무엇인지 한 문장, 40자 안팎. 생김새·꽃·열매·쓰임 중 가장 눈에 띄는 특징 하나를 쓰고 '~예요/이에요'로 끝냅니다.
  - 식물 이름은 넣지 않고, "매력적이에요", "추천해요", "키우기 좋아요" 같은 꾸밈말이나 권유는 쓰지 않습니다.
  - 주의가 필요할 때만 두 번째 문장을 하나 붙입니다. 반려동물에게 독이 있는 실내식물은 "반려동물이 먹지 않게 해 주세요.", 사람이 먹으면 위험한 독이 있으면 "독이 있어 먹으면 안 돼요.", 생태계교란 식물은 첫 문장에 '생태계교란 식물'이라고 쓰고 "키우면 안 돼요."를 붙입니다.
  - 예: "손바닥처럼 갈라진 잎이 가을에 붉게 물드는 나무예요." / "자라면서 잎이 갈라지고 구멍이 생기는 덩굴식물이에요. 반려동물이 먹지 않게 해 주세요." / "꽃가루 알레르기를 일으키는 생태계교란 식물이에요. 키우면 안 돼요."
- light: 정해진 네 문구 중 그 식물에 가장 맞는 것 하나.
- water_interval_days: 화분에서 기를 때 일반적인 물 주기(일).
- nutrient_interval_days: 생장기에 영양제를 주는 주기(일). 영양제가 거의 필요 없으면 null.
- repot_interval_days: 분갈이 주기(일). 화분에서 기르기 어려운 큰 나무처럼 분갈이가 맞지 않으면 null.`;

// 이미 있는 종들이 쓰는 빛 안내 문구. 화면에서 같은 문구로 보이게 이 중에서만 고르게 한다.
export const LIGHTS = ['햇빛이 잘 드는 곳을 좋아해요', '반그늘을 좋아해요', '밝은 간접광을 좋아해요', '그늘에서도 잘 견뎌요'] as const;

export const SCHEMA = {
  type: 'object',
  properties: {
    korean_name: { type: 'string' },
    family_ko: { type: 'string' },
    description: { type: 'string' },
    light: { type: 'string', enum: [...LIGHTS] },
    water_interval_days: { type: 'integer' },
    nutrient_interval_days: { type: ['integer', 'null'] },
    repot_interval_days: { type: ['integer', 'null'] },
  },
  required: [
    'korean_name', 'family_ko', 'description', 'light', 'water_interval_days', 'nutrient_interval_days', 'repot_interval_days',
  ],
  additionalProperties: false,
};

type ClaudeInfo = Omit<SpeciesInfo, 'korean_name' | 'korean_name_source'> & { korean_name: string | null };

let client: Anthropic | undefined;
function anthropic() {
  const apiKey = Deno.env.get('ANTHROPIC_API_KEY');
  if (!apiKey) throw new Error('ANTHROPIC_API_KEY is not set');
  client ??= new Anthropic({ apiKey, timeout: 30_000, maxRetries: 1 });
  return client;
}

/** 주기는 DB CHECK(1 이상)와 smallint 범위에 맞춘다. 정수가 아니면 반올림한다. */
const days = (v: unknown, max: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(Math.max(Math.round(v), 1), max) : null);
const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);

async function askClaude(species: NewSpecies): Promise<ClaudeInfo> {
  const response = await anthropic().beta.messages.create({
    model: MODEL,
    max_tokens: 16000,
    // Sonnet 이 안전 문제로 거절하면 같은 요청을 대체 모델로 다시 돌린다
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
    system: SYSTEM,
    messages: [{
      role: 'user',
      content: `학명: ${species.scientific_name}\n속: ${species.genus}\n과: ${species.family}`,
    }],
  });
  if (response.stop_reason === 'refusal') throw new Error(`species info refused (${response.stop_details?.category ?? 'unknown'})`);
  if (response.stop_reason !== 'end_turn') throw new Error(`species info stopped: ${response.stop_reason}`);
  const out = JSON.parse(response.content.find((b) => b.type === 'text')?.text ?? 'null');

  const korean = text(out?.korean_name);
  const familyKo = text(out?.family_ko);
  const info = {
    korean_name: korean && hangul.test(korean) ? korean : null,
    // "천남성과" 모양이 아니면(설명이 붙는 등) 과 학명을 그대로 쓴다
    family_ko: familyKo && /^[가-힣]{1,15}과$/.test(familyKo) ? familyKo : species.family,
    description: text(out?.description),
    light: text(out?.light),
    water_interval_days: days(out?.water_interval_days, 365),
    nutrient_interval_days: days(out?.nutrient_interval_days, 3650),
    repot_interval_days: days(out?.repot_interval_days, 3650),
  };
  if (!info.family_ko || !info.description || !info.light || info.water_interval_days === null) {
    throw new Error('species info is incomplete');
  }
  return info as ClaudeInfo;
}

// ---------- 합치기 ----------

/** 표준 목록 → 사전 순서로 찾는다. 한쪽이 실패해도 다음 단계로 넘어간다. */
async function lookupName(species: NewSpecies): Promise<(NameHit & { source: 'standard' | 'dictionary' }) | null> {
  for (const [source, lookup] of [['standard', lookupStandard], ['dictionary', lookupDictionary]] as const) {
    try {
      const hit = await lookup(species);
      if (hit) return { ...hit, source };
    } catch (e) {
      console.error('new-species: name lookup failed', source, species.scientific_name, (e as Error).message);
    }
  }
  return null;
}

/** null 을 돌려주면 그 후보는 저장하지 않고 응답에서 뺀다. */
export async function describeNewSpecies(species: NewSpecies): Promise<SpeciesInfo | null> {
  const [name, claude] = await Promise.all([
    lookupName(species),
    askClaude(species).catch((e) => {
      console.error('new-species: claude failed', species.scientific_name, (e as Error).message);
      return null;
    }),
  ]);
  if (!claude) return null;

  const korean_name = name?.korean_name ?? claude.korean_name;
  if (!korean_name) {
    console.error('new-species: no korean name', species.scientific_name);
    return null;
  }
  return {
    ...claude,
    korean_name,
    korean_name_source: name?.source ?? 'llm',
    family_ko: name?.family_ko ?? claude.family_ko,
  };
}
