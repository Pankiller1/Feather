import CryptoJS from 'crypto-js';

export const PAIR_TIMEOUT = 5 * 60_000;
export const pairStorageKey = (uid: string) => 'replay.lan.pair.v1:' + uid;

export interface SavedPair {
  local: string;
  peer: string;
  key: string;
}

function randomHex() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
}

export function newPairCode() {
  return randomHex().toUpperCase().match(/.{4}/g)!.join('-');
}

const validDevice = (id: unknown): id is string =>
  typeof id === 'string' && /^pc-[a-z0-9_-]{1,80}$/i.test(id);
export const isReplayPhone = (id: unknown): id is string =>
  typeof id === 'string' && /^mobile-[a-z0-9_-]{1,80}$/i.test(id);

export function validPair(pair: SavedPair | null, local: string, phonePeer = false): pair is SavedPair {
  return !!pair && pair.local === local && (phonePeer ? isReplayPhone(pair.peer) : validDevice(pair.peer)) && pair.peer !== local &&
    typeof pair.key === 'string' && /^[a-f0-9]{64}$/.test(pair.key);
}

// Use the code only for an authenticated exchange of fresh random values.
// The temporary session never sends statistics. Only the final key is stored.
export function beginReplayPair(uid: string, local: string, input: string, host: boolean, phone = false) {
  const code = input.replace(/[\s-]/g, '').toLowerCase();
  const ownDevice = phone && !host ? isReplayPhone : validDevice;
  const peerDevice = phone && host ? isReplayPhone : validDevice;
  if (!uid || !ownDevice(local) || !/^[a-f0-9]{32}$/.test(code)) return null;
  const purpose = phone ? 'feather-replay-phone-v1' : 'feather-replay-pair-v1';
  const secret = CryptoJS.HmacSHA256(JSON.stringify([purpose, uid]), CryptoJS.enc.Hex.parse(code));
  const hello = { type: phone ? 'phone-v1' : 'pair-v1', host, deviceId: local, nonce: randomHex() };
  return {
    key: secret.toString(),
    hello: JSON.stringify(hello),
    expires: Date.now() + PAIR_TIMEOUT,
    confirm(data: string): SavedPair | null {
      if (!data || data.length > 512) return null;
      try {
        const remote = JSON.parse(data);
        if (remote?.type !== hello.type || remote.host !== !host || !peerDevice(remote.deviceId)
          || remote.deviceId === local || typeof remote.nonce !== 'string'
          || !/^[a-f0-9]{32}$/.test(remote.nonce) || remote.nonce === hello.nonce) return null;
        const other = [remote.deviceId, remote.nonce];
        const own = [local, hello.nonce];
        const context = JSON.stringify(['feather-replay-archive-v1', host ? own : other, host ? other : own]);
        return { local, peer: remote.deviceId, key: CryptoJS.HmacSHA256(context, secret).toString() };
      } catch {
        return null;
      }
    },
  };
}
