/** 10732 becomes "1:47,32". */
export function clock(hundredths: number, digits: 1 | 2 = 2): string {
  const t = Math.max(0, Math.round(hundredths));
  const m = Math.floor(t / 6000);
  const s = Math.floor((t % 6000) / 100);
  const f = String(t % 100).padStart(2, '0').slice(0, digits);
  return `${m}:${String(s).padStart(2, '0')},${f}`;
}

/** Seconds between two times: "2,41". */
export const gap = (hundredths: number) => `${Math.floor(Math.abs(hundredths) / 100)},${String(Math.abs(hundredths) % 100).padStart(2, '0')}`;

/** -0.0431 becomes ["0°02′35,2″", "lintang selatan"]. */
export function latitudeText(degrees: number): [string, string] {
  const tenths = Math.round(Math.abs(degrees) * 36000);
  const m = Math.floor(tenths / 600);
  const s = Math.floor((tenths % 600) / 10);
  const text = `0°${String(m).padStart(2, '0')}′${String(s).padStart(2, '0')},${tenths % 10}″`;
  return [text, tenths === 0 ? 'garis khatulistiwa' : degrees < 0 ? 'lintang selatan' : 'lintang utara'];
}
