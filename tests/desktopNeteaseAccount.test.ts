import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { createRenderer, createSSRApp, nextTick, reactive, ssrContextKey } from 'vue';
import { renderToString } from 'vue/server-renderer';
import QRCode from 'qrcode';
import DesktopNeteaseAccount from '@/desktop/components/DesktopNeteaseAccount.vue';
import { useSettingsStore } from '@/stores/settings';

vi.mock('@/stores/netease', () => ({ useNeteaseStore: () => account }));
vi.mock('qrcode', () => ({ default: { toDataURL: vi.fn(async () => 'local-image') } }));

const url = 'https://music.163.com/login?codekey=local-test&chainId=web';
const account = reactive({
  loginOpen: false,
  profile: null as { nickname: string; avatar: string; userId: string } | null,
  expired: false,
  loggedIn: false,
  closeLogin() { account.loginOpen = false; },
  startQr: vi.fn<() => Promise<{ ticket: string; url: string }>>(),
  pollQr: vi.fn<(ticket: string) => Promise<'waiting' | 'scanned' | 'expired' | 'success'>>(),
  cancelQr: vi.fn(async (_ticket: string) => {}),
});
const renderer = createRenderer({
  createElement: () => ({}), createText: () => ({}), createComment: () => ({}),
  insert() {}, remove() {}, patchProp() {}, setText() {}, setElementText() {},
  parentNode: () => null, nextSibling: () => null,
});
let state: { phase: string; qr: string; attempt: number };
let unmount: () => void;

beforeEach(async () => {
  vi.useFakeTimers();
  const pinia = createPinia();
  setActivePinia(pinia);
  account.loginOpen = false;
  account.profile = null;
  account.expired = false;
  account.loggedIn = false;
  account.startQr.mockResolvedValue({ ticket: 'ticket', url });
  account.pollQr.mockResolvedValue('waiting');
  const app = renderer.createApp({ ...DesktopNeteaseAccount, render: () => null }).use(pinia).provide(ssrContextKey, {});
  state = (app.mount({}).$ as unknown as { setupState: typeof state }).setupState;
  unmount = () => { app.unmount(); unmount = () => {}; };
  await nextTick();
});

afterEach(() => {
  unmount();
  vi.clearAllMocks();
  vi.useRealTimers();
});

async function openLogin() {
  account.loginOpen = true;
  await vi.advanceTimersByTimeAsync(0);
}

describe('NetEase QR login', () => {
  it.each([
    ['zh-CN', '登录网易云音乐', '登录已过期'],
    ['zh-TW', '登入網易雲音樂', '登入已過期'],
    ['en', 'Sign in to NetEase', 'Session expired'],
  ] as const)('labels the account button in %s without opening a login attempt', async (locale, guest, expired) => {
    const pinia = createPinia();
    useSettingsStore(pinia).locale = locale;
    const render = () => renderToString(createSSRApp(DesktopNeteaseAccount).use(pinia));
    expect(await render()).toContain(`aria-label="${guest}"`);
    account.profile = { userId: '1', nickname: 'Test', avatar: '' };
    account.loggedIn = true;
    expect(await render()).toContain('aria-label="Test"');
    account.loggedIn = false;
    account.expired = true;
    expect(await render()).toContain(`aria-label="${expired}"`);
    expect(account.startQr).not.toHaveBeenCalled();
  });

  it('only polls while open, hides the scanned code, then closes on success', async () => {
    expect(account.startQr).not.toHaveBeenCalled();
    account.pollQr.mockResolvedValueOnce('scanned').mockResolvedValueOnce('success');
    await openLogin();
    expect(QRCode.toDataURL).toHaveBeenCalledWith(url, expect.any(Object));
    expect(state.qr).toBe('local-image');
    await vi.advanceTimersByTimeAsync(2000);
    expect(state.phase).toBe('scanned');
    expect(state.qr).toBe('');
    await vi.advanceTimersByTimeAsync(10000);
    expect(account.loginOpen).toBe(false);
    expect(account.pollQr).toHaveBeenCalledTimes(2);
    expect(account.cancelQr).not.toHaveBeenCalled();
  });

  it('cancels a QR ticket received after dismissal without showing it', async () => {
    let finish!: (value: { ticket: string; url: string }) => void;
    account.startQr.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    await openLogin();
    account.closeLogin();
    await nextTick();
    finish({ ticket: 'late', url });
    await vi.advanceTimersByTimeAsync(8000);
    expect(account.cancelQr).toHaveBeenCalledWith('late');
    expect(QRCode.toDataURL).not.toHaveBeenCalled();
    expect(account.pollQr).not.toHaveBeenCalled();
  });

  it('serializes polls, ignoring an old response after refreshing the QR code', async () => {
    let complete!: () => void;
    account.pollQr.mockImplementationOnce(() => new Promise(resolve => { complete = () => resolve('expired'); }));
    await openLogin();
    await vi.advanceTimersByTimeAsync(8000);
    expect(account.pollQr).toHaveBeenCalledOnce();
    account.startQr.mockResolvedValueOnce({ ticket: 'new', url });
    state.attempt++;
    await vi.advanceTimersByTimeAsync(0);
    expect(account.cancelQr).toHaveBeenCalledWith('ticket');
    complete();
    await vi.advanceTimersByTimeAsync(2000);
    expect(account.pollQr).toHaveBeenLastCalledWith('new');
    expect(state.phase).toBe('waiting');
    unmount();
    expect(account.cancelQr).toHaveBeenCalledWith('new');
    await vi.advanceTimersByTimeAsync(6000);
    expect(account.pollQr).toHaveBeenCalledTimes(2);
  });

  it('releases expired codes and rejects an unexpected sign-in destination on retry', async () => {
    account.pollQr.mockResolvedValueOnce('expired');
    await openLogin();
    await vi.advanceTimersByTimeAsync(10000);
    expect(state.phase).toBe('expired');
    expect(state.qr).toBe('');
    account.startQr.mockResolvedValueOnce({ ticket: 'other', url: 'https://example.com/login?codekey=invalid' });
    state.attempt++;
    await vi.advanceTimersByTimeAsync(10000);
    expect(state.phase).toBe('error');
    expect(account.pollQr).toHaveBeenCalledOnce();
    expect(account.cancelQr).toHaveBeenCalledWith('other');
    expect(QRCode.toDataURL).toHaveBeenCalledOnce();
  });
});
