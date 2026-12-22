/** Small things kept on this device: a game in progress, today's times, settings. */
export const store = {
  get: (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } },
  set: (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode */ } },
  remove: key => { try { localStorage.removeItem(key); } catch { /* private mode */ } },
};
