// 건강 검진 (API H-1). 사진과 돌봄 기록을 진단에 넘기고 결과를 health_checks 에 저장한다.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { CAUSE_CODES, diagnose, type Diagnosis, type DiagnosisInput, type Species } from './diagnose.ts';

const BUCKET = 'photos';
const DEFAULT_DAILY_LIMIT = 5;
const NOTE_LIMIT = 500;
const DAY = 24 * 60 * 60 * 1000;

const admin = createClient(
  Deno.env.get('SUPABASE_URL')!,
  JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS')!)['default'],
  { auth: { persistSession: false, autoRefreshToken: false } },
);

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function reply(status: number, body: unknown) {
  return Response.json(body, { status, headers: cors });
}

function fail(status: number, code: string, message: string) {
  return reply(status, { error: { code, message } });
}

const invalidPhoto = () => fail(400, 'INVALID_PHOTO', '사진을 찾을 수 없어요. 다시 올려 주세요.');
const plantNotFound = () => fail(404, 'PLANT_NOT_FOUND', '반려식물을 찾을 수 없어요.');
const dailyLimit = () => fail(429, 'DAILY_LIMIT', '오늘 검진할 수 있는 횟수를 모두 썼어요. 내일 다시 시도해 주세요.');
const checkFailed = () => fail(502, 'HEALTH_CHECK_FAILED', '검진하지 못했어요. 잠시 뒤 다시 시도해 주세요.');

// 저장한 기록만 세므로 동시에 온 요청은 DB 로 막지 못한다. 같은 인스턴스에서 진행 중인 요청은 여기서 함께 센다.
const running = new Map<string, number>();

const kstDate = (time: string | number) => new Date(new Date(time).getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
const daysAgo = (time: string) => Math.round((Date.parse(kstDate(Date.now())) - Date.parse(kstDate(time))) / DAY);
const todayStartKst = () => `${kstDate(Date.now())}T00:00:00+09:00`;
const since = (days: number) => new Date(Date.now() - days * DAY).toISOString();

async function lastCare(plantId: string, kind: 'water' | 'nutrient' | 'repot') {
  const { data, error } = await admin
    .from('care_logs').select('logged_at')
    .eq('user_plant_id', plantId).eq('kind', kind)
    .order('logged_at', { ascending: false }).limit(1);
  if (error) throw error;
  return data.length ? daysAgo(data[0].logged_at) : null;
}

async function gather(plantId: string): Promise<Omit<DiagnosisInput, 'photo' | 'note' | 'species'>> {
  const water = await admin
    .from('care_logs').select('logged_at')
    .eq('user_plant_id', plantId).eq('kind', 'water').gte('logged_at', since(14))
    .order('logged_at', { ascending: true });
  if (water.error) throw water.error;
  const memos = await admin
    .from('care_logs').select('logged_at, kind, memo')
    .eq('user_plant_id', plantId).not('memo', 'is', null).gte('logged_at', since(28))
    .order('logged_at', { ascending: false }).limit(100);
  if (memos.error) throw memos.error;
  const checks = await admin
    .from('health_checks').select('created_at, status, summary')
    .eq('user_plant_id', plantId)
    .order('created_at', { ascending: false }).limit(3);
  if (checks.error) throw checks.error;

  const times = water.data.map((w) => Date.parse(w.logged_at));
  const average = times.length < 2 ? null : (times[times.length - 1] - times[0]) / (times.length - 1) / DAY;
  return {
    days_since_water: await lastCare(plantId, 'water'),
    days_since_nutrient: await lastCare(plantId, 'nutrient'),
    days_since_repot: await lastCare(plantId, 'repot'),
    water_count_14d: times.length,
    water_interval_avg_14d: average === null ? null : Math.round(average * 10) / 10,
    memos_4w: memos.data.reverse().map((m) => ({ date: kstDate(m.logged_at), kind: m.kind, memo: m.memo })),
    recent_checks: checks.data.map((c) => ({ date: kstDate(c.created_at), status: c.status, summary: c.summary })),
  };
}

const isText = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';
const isTexts = (v: unknown, min: number, max: number) => Array.isArray(v) && v.length >= min && v.length <= max && v.every(isText);

// LLM 이 만든 값이므로 저장하기 전에 API 문서의 형식인지 확인한다
function checked(d: Diagnosis, isFirst: boolean) {
  const causesOk = Array.isArray(d.causes) && d.causes.length >= 1 && d.causes.length <= 3 && d.causes.every(
    (c) => CAUSE_CODES.includes(c.code) && typeof c.confidence === 'number' && c.confidence >= 0 && c.confidence <= 1,
  );
  const trendOk = isFirst || ['improving', 'same', 'worse'].includes(d.trend);
  if (!['green', 'yellow', 'red'].includes(d.status) || !isText(d.summary) || !causesOk || !isTexts(d.actions, 1, 3)
    || !isText(d.mimir_message) || !trendOk || !isTexts(d.observed_symptoms, 0, Infinity)
    || typeof d.needs_more_info !== 'string' || !isText(d.model)) {
    throw new Error('diagnosis does not match the documented format');
  }
  const causes = d.causes.map(({ code, confidence }) => ({ code, confidence })).sort((a, b) => b.confidence - a.confidence);
  return {
    status: d.status,
    summary: d.summary,
    causes,
    actions: d.actions,
    confidence: causes[0].confidence,
    mimir_message: d.mimir_message,
    trend: isFirst ? 'first' : d.trend,
    observed_symptoms: d.observed_symptoms,
    needs_more_info: d.needs_more_info,
    model: d.model,
  };
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return fail(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');

  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
  const unauthorized = () => fail(401, 'UNAUTHORIZED', '다시 로그인해 주세요.');
  if (!token) return unauthorized();
  const { data: auth, error: authError } = await admin.auth.getUser(token);
  if (authError) {
    if (authError.status && authError.status >= 400 && authError.status < 500) return unauthorized();
    console.error('health-check: getUser failed', authError.message);
    return checkFailed();
  }
  const userId = auth.user.id;

  const body = await req.json().catch(() => null);
  const plantId = body?.user_plant_id;
  if (typeof plantId !== 'string' || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(plantId)) return plantNotFound();
  // 경로는 URL 에 붙어 Storage 로 가고 "%2e%2e", "\" 도 상위 폴더로 해석된다. 정해진 글자만 받아야 남의 사진을 읽지 않는다.
  const photoPath = body.photo_path;
  const [owner, file, ...rest] = typeof photoPath === 'string' ? photoPath.split('/') : [];
  if (owner !== userId || !/^[A-Za-z0-9_-]+\.jpe?g$/i.test(file ?? '') || rest.length > 0) return invalidPhoto();
  const note = typeof body.note === 'string' ? body.note.trim().slice(0, NOTE_LIMIT) || null : null;

  let counted = false;
  try {
    const plant = await admin
      .from('user_plants').select('id, plant_species(korean_name, scientific_name)')
      .eq('id', plantId).eq('user_id', userId).limit(1);
    if (plant.error) throw plant.error;
    if (plant.data.length === 0) return plantNotFound();
    const joined = plant.data[0].plant_species as Species | Species[] | null;
    const species = (Array.isArray(joined) ? joined[0] : joined) ?? null;

    const { count, error: countError } = await admin
      .from('health_checks').select('id', { count: 'exact', head: true })
      .eq('user_id', userId).gte('created_at', todayStartKst());
    if (countError || count === null) throw countError ?? new Error('health check count missing');
    const limit = Number(Deno.env.get('HEALTH_CHECK_DAILY_LIMIT')) || DEFAULT_DAILY_LIMIT;
    if (count + (running.get(userId) ?? 0) >= limit) return dailyLimit();
    running.set(userId, (running.get(userId) ?? 0) + 1);
    counted = true;

    const { data: photo, error: photoError } = await admin.storage.from(BUCKET).download(photoPath);
    if (photoError) {
      const status = (photoError as { status?: number }).status;
      if (status === 400 || status === 404) return invalidPhoto();
      throw photoError;
    }

    const history = await gather(plantId);
    const diagnosis = await diagnose({ photo, note, species, ...history });
    // 식물이 아니면 어차피 다시 찍어야 하므로 저장하지 않는다. 저장하지 않으니 하루 횟수에도 들지 않는다
    if (!diagnosis.is_plant) {
      const message = isText(diagnosis.mimir_message) ? diagnosis.mimir_message : '식물이 보이지 않아요. 잎이 잘 보이게 다시 찍어 주세요.';
      return fail(422, 'NOT_A_PLANT', message);
    }
    // 등록한 반려식물과 분명히 다른 식물이면 그 식물의 기록에 남기지 않는다. 저장하지 않으니 하루 횟수에도 들지 않는다
    if (diagnosis.species_match === 'different') {
      const message = isText(diagnosis.mimir_message) ? diagnosis.mimir_message : '등록한 식물과 다른 식물 같아요. 그 식물을 다시 찍어 주세요.';
      return fail(422, 'PLANT_MISMATCH', message);
    }
    const result = checked(diagnosis, history.recent_checks.length === 0);
    const saved = await admin
      .from('health_checks')
      .insert({ user_id: userId, user_plant_id: plantId, photo_path: photoPath, ...result })
      .select('id, created_at').single();
    if (saved.error) throw saved.error;

    const { model: _model, ...shown } = result;
    return reply(200, { id: saved.data.id, ...shown, created_at: saved.data.created_at });
  } catch (e) {
    console.error('health-check failed', userId, (e as Error).message);
    return checkFailed();
  } finally {
    if (counted) running.set(userId, running.get(userId)! - 1);
  }
});
