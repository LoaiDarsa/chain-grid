/**
 * Ads go through this one interface so the game never cares which network
 * serves them. Today: a placeholder. Later: CrazyGames SDK on the web,
 * AdMob on Android. Rule from DECISIONS.md: rewarded ads are always the
 * player's choice, and ads never change what tiles are dealt.
 */
export interface AdProvider {
  /** Resolves true if the player earned the reward. */
  showRewarded(): Promise<boolean>;
}

export class PlaceholderAds implements AdProvider {
  constructor(
    private overlay: HTMLElement,
    private counter: HTMLElement,
    private seconds = 3,
  ) {}

  async showRewarded(): Promise<boolean> {
    this.overlay.hidden = false;
    for (let n = this.seconds; n > 0; n--) {
      this.counter.textContent = String(n);
      await new Promise((r) => setTimeout(r, 1000));
    }
    this.overlay.hidden = true;
    return true;
  }
}
