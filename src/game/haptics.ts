// Haptics via the Capacitor plugin when native; no-op in the browser.
import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle } from '@capacitor/haptics';

export class HapticFeedback {
  enabled = true;
  private readonly native = Capacitor.isNativePlatform();

  tick(): void {
    if (this.enabled && this.native) void Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
  }

  medium(): void {
    if (this.enabled && this.native) void Haptics.impact({ style: ImpactStyle.Medium }).catch(() => {});
  }
}
