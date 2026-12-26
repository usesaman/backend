/**
 * The app was called `work` before. What a browser kept under `work.*` (drafts, the sidebar's width,
 * recent projects) is moved to `saman.*` once, so nothing is lost with the new name.
 */
export function adoptOldStorage() {
  try {
    const old = Object.keys(localStorage).filter((k) => k.startsWith('work.'));
    for (const key of old) {
      const next = `saman.${key.slice('work.'.length)}`;
      const value = localStorage.getItem(key);
      if (value !== null && localStorage.getItem(next) === null) {
        localStorage.setItem(next, value);
      }
      localStorage.removeItem(key);
    }
  } catch {
    // storage may be unavailable; there is nothing to move then
  }
}
