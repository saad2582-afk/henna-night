// Haptics via the Capacitor plugin when native; the Vibration API in browsers that have it.
import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle } from '@capacitor/haptics';

export class HapticFeedback {
  enabled = true;
  private readonly native = Capacitor.isNativePlatform();

  tick(): void {
    if (!this.enabled) return;
    if (this.native) void Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
    else this.web(8);
  }

  /** Double tap for a perfect stroke or an unlock. */
  success(): void {
    if (!this.enabled) return;
    if (this.native) void Haptics.impact({ style: ImpactStyle.Heavy }).catch(() => {});
    else this.web([12, 40, 18]);
  }

  private web(pattern: number | number[]): void {
    try {
      navigator.vibrate?.(pattern);
    } catch {
      /* not supported */
    }
  }

  medium(): void {
    if (!this.enabled) return;
    if (this.native) void Haptics.impact({ style: ImpactStyle.Medium }).catch(() => {});
    else this.web(14);
  }
}
