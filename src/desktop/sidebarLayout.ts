export const navSections = {
  discover: ['home', 'daily', 'fm', 'rankings', 'new-songs'],
  library: ['library', 'mixes', 'local', 'cloud', 'recent', 'replay'],
};
export const defaultNavOrder = [...navSections.discover, ...navSections.library];
export function navIds(input: unknown): string[] {
  return Array.isArray(input) ? [...new Set(input.filter(id => defaultNavOrder.includes(id)))] : [];
}
export function orderedNav(input: unknown): string[] {
  return [...new Set([...navIds(input), ...defaultNavOrder])];
}
export function navGroups(order: string[], pinned: string[]) {
  const ids = orderedNav(order);
  return {
    pinned: ids.filter(id => pinned.includes(id)),
    discover: ids.filter(id => !pinned.includes(id) && navSections.discover.includes(id)),
    library: ids.filter(id => !pinned.includes(id) && navSections.library.includes(id)),
  };
}
export function swapNavItems(order: string[], first: string, second: string) {
  const ids = orderedNav(order);
  const a = ids.indexOf(first);
  const b = ids.indexOf(second);
  if (a >= 0 && b >= 0) [ids[a], ids[b]] = [ids[b], ids[a]];
  return ids;
}
