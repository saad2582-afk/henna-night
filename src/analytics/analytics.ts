// Analytics interface (§8) with a stub: logs to the console and keeps the last 100 events.
export type Params = Record<string, string | number>;

export interface Analytics {
  track(event: string, params?: Params): void;
}

export interface TrackedEvent {
  t: number;
  event: string;
  params?: Params;
}

export const MAX_EVENTS = 100;

export class StubAnalytics implements Analytics {
  readonly events: TrackedEvent[] = [];
  private listeners: (() => void)[] = [];

  track(event: string, params?: Params): void {
    this.events.push({ t: Date.now(), event, params });
    if (this.events.length > MAX_EVENTS) this.events.splice(0, this.events.length - MAX_EVENTS);
    console.info('[analytics]', event, params ?? '');
    for (const l of this.listeners) l();
  }

  onChange(fn: () => void): void {
    this.listeners.push(fn);
  }
}

export const analytics = new StubAnalytics();
