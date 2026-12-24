// Which install steps to open first. Returns null when unsure, so the visitor chooses.
export function detectSystem({ userAgent = '', maxTouchPoints = 0 } = {}) {
  if (/Android|iPhone|iPad|iPod|Mobile/i.test(userAgent)) return 'phone';
  if (/Windows/i.test(userAgent)) return 'windows';
  // iPadOS introduces itself as a Mac.
  if (/Macintosh/i.test(userAgent)) return maxTouchPoints > 1 ? 'phone' : 'mac';
  if (/Linux|X11/i.test(userAgent)) return 'linux';
  return null;
}
