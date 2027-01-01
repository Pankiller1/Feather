import { echoSystem } from '@/native/echoSystem';
import { reactive } from 'vue';
import { callKugouRoute } from './kugouEngine';

const pending = new Set<string>();
const completed = new Map<string, string>();
const states = reactive(new Map<string, { day: string; status: 'checking' | 'done' | 'later' | 'verify' }>());

export function dailyVipState(userid: string) {
  const state = states.get(userid);
  return state?.day === today() ? state.status : 'waiting';
}

function today() {
  const d = new Date();
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-');
}

export async function claimDailyVip(auth: { userid: string; token: string }, current: () => boolean) {
  const { userid } = auth;
  const day = today();
  if (!userid || !auth.token || pending.has(userid) || completed.get(userid) === day) return false;
  pending.add(userid);
  const key = 'kugou.dailyVip.v1.' + userid;
  const active = () => current() && today() === day;
  const options = { authOverride: auth, skipVerification: true };
  try {
    const state = await echoSystem.kvGetJson(key, { day: '', retryAt: 0 });
    if (state.day === day) {
      completed.set(userid, day);
      states.set(userid, { day, status: 'done' });
      return false;
    }
    if (!active()) return false;
    if (state.retryAt > Date.now()) {
      states.set(userid, { day, status: 'verify' in state && state.verify ? 'verify' : 'later' });
      return false;
    }
    states.set(userid, { day, status: 'checking' });
    const result = await callKugouRoute('/youth/day/vip', { receive_day: day }, options)
      .catch(error => error?.response ?? error);
    const body = result?.body ?? (result?.status ? result.data : result);
    const rawCode = body?.error_code ?? body?.errcode ?? body?.code;
    const code = Number(rawCode ?? 0);
    const message = String(body?.error_msg ?? body?.msg ?? result?.message ?? '');
    const risk = code === 20028 || body?.data?.event_id || body?.event_id || /安全验证|风控|bj_tx_event_/i.test(message);
    const already = code === 131001 || /今日已领取/.test(message);
    const success = result?.status === 200 && (code === 0 || code === 200)
      && (Number(body?.status) === 1 || (body?.status == null && rawCode != null));
    if (risk || (!already && !success)) {
      const hours = risk ? 12 : 1;
      states.set(userid, { day, status: risk ? 'verify' : 'later' });
      await echoSystem.kvSetJson(key, { day: '', retryAt: Date.now() + hours * 3600_000, verify: !!risk });
      return false;
    }
    completed.set(userid, day);
    states.set(userid, { day, status: 'done' });
    await echoSystem.kvSetJson(key, { day, retryAt: 0 });
    if (active()) await callKugouRoute('/youth/day/vip/upgrade', {}, options).catch(() => undefined);
    return active();
  } finally {
    pending.delete(userid);
  }
}
