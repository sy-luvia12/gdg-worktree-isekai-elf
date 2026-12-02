// 식물 식별 (API I-1). 사진을 Pl@ntNet 에 보내 후보 종과 identification_id 를 돌려준다.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { describeNewSpecies } from './new-species.ts';

const BUCKET = 'photos';
const PLANTNET_URL = 'https://my-api.plantnet.org/v2/identify/all';
const CANDIDATE_LIMIT = 3;
const DEFAULT_DAILY_LIMIT = 20;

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
const noPlant = () => fail(404, 'NO_PLANT_FOUND', '식물을 찾지 못했어요. 잎이나 꽃이 잘 보이게 다시 찍어 주세요.');
const dailyLimit = () => fail(429, 'DAILY_LIMIT', '오늘 식별할 수 있는 횟수를 모두 썼어요. 내일 다시 시도해 주세요.');
const identifyFailed = () => fail(502, 'IDENTIFY_FAILED', '식별하지 못했어요. 잠시 뒤 다시 시도해 주세요.');

type Result = { scientific_name: string; genus: string; family: string; confidence: number };
type Species = { id: string; scientific_name: string; korean_name: string; character_id: string | null };

// 키가 URL 에 들어가므로 URL 과 fetch 에러 원문은 로그에 남기지 않는다. 식물이 없으면 빈 배열이다.
async function askPlantNet(apiKey: string, photo: Blob): Promise<Result[]> {
  const params = new URLSearchParams({ 'api-key': apiKey, 'nb-results': String(CANDIDATE_LIMIT), lang: 'en' });
  const form = new FormData();
  form.append('images', new Blob([photo], { type: 'image/jpeg' }), 'photo.jpg');

  let res: Response;
  try {
    res = await fetch(`${PLANTNET_URL}?${params}`, { method: 'POST', body: form, signal: AbortSignal.timeout(30_000) });
  } catch (e) {
    throw new Error(`Pl@ntNet request failed: ${(e as Error).name}`);
  }
  if (res.status === 404) return [];
  if (!res.ok) throw new Error(`Pl@ntNet responded ${res.status}`);
  const body = await res.json();
  if (!Array.isArray(body.results)) throw new Error('Pl@ntNet response has no results');

  const best = new Map<string, Result>();
  for (const r of body.results) {
    const scientific_name = r.species?.scientificNameWithoutAuthor;
    const genus = r.species?.genus?.scientificNameWithoutAuthor;
    const family = r.species?.family?.scientificNameWithoutAuthor;
    if (!scientific_name || !genus || !family || typeof r.score !== 'number') continue;
    const confidence = Math.min(Math.max(r.score, 0), 1);
    if (confidence > (best.get(scientific_name)?.confidence ?? -1)) {
      best.set(scientific_name, { scientific_name, genus, family, confidence });
    }
  }
  return [...best.values()].sort((a, b) => b.confidence - a.confidence).slice(0, CANDIDATE_LIMIT);
}

async function findSpecies(names: string[]): Promise<Map<string, Species>> {
  const { data, error } = await admin
    .from('plant_species')
    .select('id, scientific_name, korean_name, character_id')
    .in('scientific_name', names);
  if (error) throw error;
  return new Map((data as Species[]).map((s) => [s.scientific_name, s]));
}

async function addSpecies(result: Result): Promise<Species | undefined> {
  const { scientific_name, genus, family } = result;
  const info = await describeNewSpecies({ scientific_name, genus, family });
  if (!info) return undefined;
  // character_id 는 DB 트리거가 속·과로 채운다. 먼저 들어간 행이 있으면 그 행을 쓴다.
  const { error } = await admin
    .from('plant_species')
    .upsert(
      { ...info, scientific_name, genus, family, info_source: 'llm' },
      { onConflict: 'scientific_name', ignoreDuplicates: true },
    );
  if (error) throw error;
  return (await findSpecies([scientific_name])).get(scientific_name);
}

async function hasCollected(userId: string, speciesId: string) {
  const { data, error } = await admin
    .from('discoveries').select('id').eq('user_id', userId).eq('species_id', speciesId).limit(1);
  if (error) throw error;
  return data.length > 0;
}

async function hasCollectedCharacter(userId: string, characterId: string) {
  const { data, error } = await admin
    .from('discoveries').select('id, plant_species!inner(character_id)')
    .eq('user_id', userId).eq('plant_species.character_id', characterId).limit(1);
  if (error) throw error;
  return data.length > 0;
}

function todayStartKst() {
  const day = new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
  return `${day}T00:00:00+09:00`;
}

async function removeIdentification(id: string) {
  const { error } = await admin.from('identifications').delete().eq('id', id);
  if (error) console.error('identify: could not remove row', id, error.message);
}

// 호출 전에 행을 먼저 넣고 세어서, 동시에 요청해도 한도를 넘겨 Pl@ntNet 을 부르지 않는다.
async function reserve(userId: string, photoPath: string): Promise<string | null> {
  const { data, error } = await admin
    .from('identifications')
    .insert({ user_id: userId, photo_path: photoPath, candidates: [] })
    .select('id').single();
  if (error) throw error;
  const { count, error: countError } = await admin
    .from('identifications')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId).gte('created_at', todayStartKst());
  if (countError || count === null) {
    await removeIdentification(data.id);
    throw countError ?? new Error('identification count missing');
  }
  const limit = Number(Deno.env.get('IDENTIFY_DAILY_LIMIT')) || DEFAULT_DAILY_LIMIT;
  if (count <= limit) return data.id;
  await removeIdentification(data.id);
  return null;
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
    console.error('identify: getUser failed', authError.message);
    return identifyFailed();
  }
  const userId = auth.user.id;

  const photoPath = (await req.json().catch(() => null))?.photo_path;
  // 경로는 URL 에 붙어 Storage 로 가고 "%2e%2e", "\" 도 상위 폴더로 해석된다. 정해진 글자만 받아야 남의 사진을 읽지 않는다.
  const [owner, file, ...rest] = typeof photoPath === 'string' ? photoPath.split('/') : [];
  if (owner !== userId || !/^[A-Za-z0-9_-]+\.jpe?g$/i.test(file ?? '') || rest.length > 0) {
    return invalidPhoto();
  }

  const apiKey = Deno.env.get('PLANTNET_API_KEY');
  if (!apiKey) {
    console.error('identify: PLANTNET_API_KEY is not set');
    return identifyFailed();
  }

  // 행이 남으면 오늘 횟수에 들어간다
  let rowId: string | null = null;
  try {
    const { data: photo, error: photoError } = await admin.storage.from(BUCKET).download(photoPath);
    if (photoError) {
      const status = (photoError as { status?: number }).status;
      if (status === 400 || status === 404) return invalidPhoto();
      throw photoError;
    }

    rowId = await reserve(userId, photoPath);
    if (!rowId) return dailyLimit();

    const results = await askPlantNet(apiKey, photo);
    if (results.length === 0) return noPlant();

    const known = await findSpecies(results.map((r) => r.scientific_name));
    // 새 종은 Claude 호출이 몇 초씩 걸리므로 후보끼리 기다리지 않게 함께 만든다
    const found = await Promise.all(results.map((r) => known.get(r.scientific_name) ?? addSpecies(r)));
    const candidates = [];
    for (const [i, result] of results.entries()) {
      const species = found[i];
      if (!species) continue;
      candidates.push({
        species_id: species.id,
        scientific_name: species.scientific_name,
        korean_name: species.korean_name,
        confidence: result.confidence,
        character_id: species.character_id,
        is_collected: await hasCollected(userId, species.id),
        is_character_collected: species.character_id
          ? await hasCollectedCharacter(userId, species.character_id)
          : null,
      });
    }
    if (candidates.length === 0) throw new Error('no candidate could be saved as a species');

    const { error: saveError } = await admin
      .from('identifications')
      .update({ candidates: candidates.map(({ species_id, confidence }) => ({ species_id, confidence })) })
      .eq('id', rowId);
    if (saveError) throw saveError;

    return reply(200, { identification_id: rowId, candidates });
  } catch (e) {
    console.error('identify failed', userId, (e as Error).message);
    if (rowId) await removeIdentification(rowId);
    return identifyFailed();
  }
});
