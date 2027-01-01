import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { claimDailyVip, dailyVipState } from '@/services/kugou/dailyVip';

const { route, saved } = vi.hoisted(() => ({ route: vi.fn(), saved: new Map() }));
vi.mock('@/services/kugou/kugouEngine', () => ({ callKugouRoute: route }));
vi.mock('@/native/echoSystem', () => ({ echoSystem: {
  kvGetJson: async (key: string, fallback: unknown) => saved.get(key) ?? fallback,
  kvSetJson: async (key: string, value: unknown) => saved.set(key, value),
} }));

const claim = (userid: string, current = () => true) => claimDailyVip({ userid, token: 'test' }, current);
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 5, 2, 10));
  route.mockReset().mockResolvedValue({ status: 200, body: { status: 1 } });
  saved.clear();
});
afterEach(() => { vi.useRealTimers(); });

it('claims and upgrades once per account per day even with concurrent triggers', async () => {
  await Promise.all([claim('a'), claim('a')]);
  await claim('a');
  expect(route).toHaveBeenCalledTimes(2);
  expect(route).toHaveBeenCalledWith('/youth/day/vip', { receive_day: '2026-06-02' },
    { authOverride: { userid: 'a', token: 'test' }, skipVerification: true });
  expect(route.mock.calls[1][0]).toBe('/youth/day/vip/upgrade');
  await claim('b');
  vi.setSystemTime(new Date(2026, 5, 3));
  await claim('a');
  expect(route).toHaveBeenCalledTimes(6);
});

it('respects persisted claims and disabled sessions', async () => {
  saved.set('kugou.dailyVip.v1.c', { day: '2026-06-02', retryAt: 0 });
  await claim('c');
  await claim('d', () => false);
  expect(dailyVipState('c')).toBe('done');
  expect(dailyVipState('d')).toBe('waiting');
  expect(route).not.toHaveBeenCalled();
});

it('stops when switching accounts during the claim', async () => {
  let active = true;
  route.mockImplementationOnce(async () => {
    active = false;
    return { status: 200, body: { status: 1 } };
  });
  expect(await claim('e', () => active)).toBe(false);
  expect(route).toHaveBeenCalledTimes(1);
});

it('recognizes an already claimed response and still requests the upgrade', async () => {
  route.mockRejectedValueOnce({ response: { body: { error_code: 131001 } } });
  expect(await claim('f')).toBe(true);
  expect(route).toHaveBeenCalledTimes(2);
});

it('waits twelve hours after a verification challenge without attempting upgrade', async () => {
  route.mockResolvedValueOnce({ status: 200, body: { error_code: 20028 } });
  expect(await claim('g')).toBe(false);
  expect(dailyVipState('g')).toBe('verify');
  vi.advanceTimersByTime(11 * 3600_000);
  await claim('g');
  expect(route).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(3600_000);
  expect(await claim('g')).toBe(true);
});
