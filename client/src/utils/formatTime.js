/** Seconds as minutes and seconds: 75 → "1:15". */
export const formatTime = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
