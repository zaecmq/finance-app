/** Short vibration on supported devices (Android). Silently ignored elsewhere. */
export function haptic(ms: number | number[] = 8): void {
  try {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate(ms)
  } catch {
    /* not supported */
  }
}
