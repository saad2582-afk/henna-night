// Ads interface (§7) with a stub implementation. No real ad SDK.
import { analytics } from '../analytics/analytics.ts';

export type RewardedPlacement = 'redo_worst_stroke' | 'hint_trace' | 'unlock_bonus';
export type InterstitialPlacement = 'level_complete';

export interface Ads {
  showRewarded(placement: RewardedPlacement, onReward: () => void, onSkip?: () => void): void;
  showInterstitial(placement: InterstitialPlacement, onClose?: () => void): void;
}

export const STUB_AD_MS = 1500;

/**
 * Master switch for ads. Off for v1, which ships with no ad network: hints come
 * only from the daily gift, "Redo worst stroke" and the bonus pattern are free,
 * and there is no interstitial. Turn on when a real ad SDK replaces StubAds.
 */
export const ADS_ENABLED = false;

/** Full-screen grey overlay "AD (stub): {placement}" for 1.5 s, then reward. */
export class StubAds implements Ads {
  private show(placement: string, done: () => void): void {
    const el = document.createElement('div');
    el.className = 'ad-stub';
    el.textContent = `AD (stub): ${placement}`;
    document.body.appendChild(el);
    window.setTimeout(() => {
      el.remove();
      done();
    }, STUB_AD_MS);
  }

  showRewarded(placement: RewardedPlacement, onReward: () => void): void {
    analytics.track('ad_rewarded_shown', { placement });
    this.show(placement, onReward);
  }

  showInterstitial(placement: InterstitialPlacement, onClose?: () => void): void {
    analytics.track('ad_interstitial_shown', { placement });
    this.show(placement, () => onClose?.());
  }
}

export const ads: Ads = new StubAds();
