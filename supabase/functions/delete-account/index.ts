// 회원 탈퇴 (API A-5). 내 사진을 모두 지운 뒤 계정을 삭제한다.
import { createClient } from 'npm:@supabase/supabase-js@2';

const BUCKET = 'photos';
const PAGE = 100;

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

const deleteFailed = () => fail(500, 'DELETE_FAILED', '탈퇴하지 못했어요. 잠시 뒤 다시 시도해 주세요.');

async function listFiles(folder: string): Promise<string[]> {
  const files: string[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await admin.storage.from(BUCKET).list(folder, { limit: PAGE, offset });
    if (error) throw error;
    for (const entry of data) {
      const path = `${folder}/${entry.name}`;
      // 폴더는 id 가 없다
      if (entry.id === null) files.push(...(await listFiles(path)));
      else files.push(path);
    }
    if (data.length < PAGE) return files;
  }
}

async function removePhotos(userId: string) {
  const files = await listFiles(userId);
  for (let i = 0; i < files.length; i += PAGE) {
    const { error } = await admin.storage.from(BUCKET).remove(files.slice(i, i + PAGE));
    if (error) throw error;
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return fail(405, 'METHOD_NOT_ALLOWED', '지원하지 않는 요청이에요.');

  // 지울 계정은 요청 본문이 아니라 로그인 토큰에서만 정한다
  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
  const unauthorized = () => fail(401, 'UNAUTHORIZED', '다시 로그인해 주세요.');
  if (!token) return unauthorized();

  const { data, error } = await admin.auth.getUser(token);
  if (error) {
    if (error.status && error.status >= 400 && error.status < 500) return unauthorized();
    console.error('getUser failed', error);
    return deleteFailed();
  }
  const userId = data.user.id;

  try {
    // 사진이 남아 있으면 계정 삭제가 거부되고, 계정을 먼저 지우면 다시 시도할 수 없다
    await removePhotos(userId);
    const { error: deleteError } = await admin.auth.admin.deleteUser(userId);
    if (deleteError) throw deleteError;
  } catch (e) {
    console.error('delete-account failed', userId, e);
    return deleteFailed();
  }

  return reply(200, { deleted: true });
});
