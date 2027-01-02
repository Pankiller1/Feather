import { computed, shallowReactive } from 'vue';
import { useAccountsStore } from '@/stores/accounts';

export type RecentQuery = { term:string; byList:boolean };
const cache = shallowReactive(new Map<string, RecentQuery[]>());
const normalize = (term:string) => term.trim().replace(/\s+/g, ' ');

export function rememberQuery(rows:RecentQuery[], raw:string, byList:boolean) {
  const term = normalize(raw);
  if (!term) return rows;
  return [{ term, byList }, ...rows.filter(row => row.term.toLowerCase() !== term.toLowerCase())].slice(0,10);
}

function read(key:string):RecentQuery[] {
  try {
    const rows = JSON.parse(localStorage.getItem(key) || '[]');
    return rows.filter((row:RecentQuery) => typeof row?.term === 'string' && row.term.trim() &&
      typeof row.byList === 'boolean').slice(0,10);
  } catch { return []; }
}

export function useSearchHistory() {
  // Each search screen belongs to the account that opened it, even during its exit animation.
  const accounts = useAccountsStore();
  const key = 'feather.phone.recentSearch.' + (accounts.isLoggedIn && accounts.activeAccount?.userid || 'guest');
  if (!cache.has(key)) cache.set(key,read(key));
  const rows = computed(() => cache.get(key)!);
  function save(next:RecentQuery[]) {
    cache.set(key,next);
    try {
      if (next.length) localStorage.setItem(key,JSON.stringify(next));
      else localStorage.removeItem(key);
    } catch { /* Retain history for this session if storage is unavailable. */ }
  }
  return { rows, save };
}
