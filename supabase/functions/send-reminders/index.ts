// 돌봄 알림 발송 (API 3.8). pg_cron 이 매일 09:00 KST 에 호출한다.
import { createClient } from 'npm:@supabase/supabase-js@2';

const EXPO_URL = 'https://exp.host/--/api/v2/push/send';
const CHUNK = 100; // Expo 가 한 요청에 받는 최대 알림 수
const ATTEMPTS = 3;

type Due = {
  due_on: string;
  users: { user_id: string; user_plant_ids: string[]; tokens: string[] }[];
};

type Message = {
  userId: string;
  payload: { to: string; sound: 'default'; body: string; data: { user_plant_ids: string[] } };
};

type Ticket = { status: 'ok' | 'error'; message?: string; details?: { error?: string } };

const admin = createClient(
  Deno.env.get('SUPABASE_URL')!,
  JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS')!)['default'],
  { auth: { persistSession: false, autoRefreshToken: false } },
);

function chunks<T>(items: T[]): T[][] {
  const result: T[][] = [];
  for (let i = 0; i < items.length; i += CHUNK) result.push(items.slice(i, i + CHUNK));
  return result;
}

/** 보낸 순서대로 티켓을 돌려준다. 요청 전체가 실패하면 null. */
async function push(messages: Message[]): Promise<Ticket[] | null> {
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, attempt * 2000));
    try {
      const res = await fetch(EXPO_URL, {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify(messages.map((m) => m.payload)),
      });
      if (res.ok) {
        const { data } = await res.json();
        return Array.isArray(data) ? data : null;
      }
      console.error('expo push rejected', res.status, await res.text());
      if (res.status !== 429 && res.status < 500) return null;
    } catch (e) {
      console.error('expo push request failed', e);
    }
  }
  return null;
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return new Response('method not allowed', { status: 405 });

  const secret = Deno.env.get('CRON_SECRET');
  if (!secret || req.headers.get('x-cron-secret') !== secret) {
    return new Response('unauthorized', { status: 401 });
  }

  // 대상을 고르면서 reminder_logs 에 먼저 적는다. 겹쳐 실행돼도 두 번 보내지 않는다.
  const { data, error } = await admin.rpc('claim_due_reminders');
  if (error) {
    console.error('claim_due_reminders failed', error);
    return Response.json({ error: 'claim failed' }, { status: 500 });
  }
  const { due_on, users } = data as Due;

  const messages: Message[] = users.flatMap((user) =>
    user.tokens.map((to) => ({
      userId: user.user_id,
      payload: {
        to,
        sound: 'default' as const,
        body: `오늘 돌봐 줄 식물이 ${user.user_plant_ids.length}개 있어요`,
        data: { user_plant_ids: user.user_plant_ids },
      },
    })),
  );

  const delivered = new Set<string>();
  const deadTokens: string[] = [];
  for (const batch of chunks(messages)) {
    const tickets = await push(batch);
    tickets?.forEach((ticket, i) => {
      if (ticket.status === 'ok') delivered.add(batch[i].userId);
      else if (ticket.details?.error === 'DeviceNotRegistered') deadTokens.push(batch[i].payload.to);
      else console.error('expo ticket error', ticket.details?.error, ticket.message);
    });
  }

  let cleanupFailed = false;

  for (const batch of chunks(deadTokens)) {
    const { error } = await admin.from('push_tokens').delete().in('token', batch);
    if (error) {
      console.error('removing dead tokens failed', error);
      cleanupFailed = true;
    }
  }

  // 한 기기에도 못 보낸 사용자는 기록을 지워서 다시 실행하면 보내지게 한다
  const failed = users.filter((user) => !delivered.has(user.user_id));
  for (const batch of chunks(failed.flatMap((user) => user.user_plant_ids))) {
    const { error } = await admin
      .from('reminder_logs')
      .delete()
      .eq('due_on', due_on)
      .in('user_plant_id', batch);
    if (error) {
      console.error('releasing reminder logs failed', error);
      cleanupFailed = true;
    }
  }

  return Response.json(
    {
      due_on,
      users: users.length,
      sent: delivered.size,
      failed: failed.length,
      dead_tokens: deadTokens.length,
    },
    { status: cleanupFailed ? 500 : 200 },
  );
});
