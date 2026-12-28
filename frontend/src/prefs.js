export const prefs = () => JSON.parse(sessionStorage.settings ?? '{}');
export function savePrefs(s) {
  sessionStorage.settings = JSON.stringify(s);
  document.documentElement.dataset.bsTheme = s.theme ?? 'light';
}
const SIZES = { low: [320, 240], medium: [640, 480], high: [1280, 720] };
// Device choices stay in this browser, because IDs differ between computers.
export function capture(kind) {
  const deviceId = localStorage.getItem(kind) || undefined;
  if (kind === 'audioinput') return { deviceId };
  const [width, height] = SIZES[prefs().videoQuality] ?? SIZES.medium;
  return { deviceId, resolution: { width, height } };
}
