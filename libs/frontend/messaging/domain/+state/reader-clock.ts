import { DOCUMENT, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import type { StateSignals } from '@ngrx/signals';
import { fromEvent } from 'rxjs';
import type { ReaderState } from './reader.state';

const maxTimeoutMs = 2_147_483_647;

export class ReaderClock {
  private serverOffset = Number.NEGATIVE_INFINITY;
  private readonly time = signal(Date.now());
  readonly now = this.time.asReadonly();

  synchronize(serverTime: number, started: number): void {
    const received = performance.now();
    const offset = serverTime - (started + received) / 2;
    // Older responses must not bring expired messages back.
    this.serverOffset = Math.max(this.serverOffset, offset);
    this.update();
  }

  trackExpirations({ channels, messageFeed }: StateSignals<ReaderState>): void {
    fromEvent(inject(DOCUMENT), 'visibilitychange').pipe(takeUntilDestroyed()).subscribe(() => this.update());

    effect(onCleanup => {
      const now = this.now();
      let next = Infinity;
      function consider(expiry: string): void {
        const at = Date.parse(expiry);
        if (at > now && at < next) next = at;
      }

      for (const message of messageFeed()?.items ?? []) consider(message.expiresAt);
      for (const channel of channels() ?? []) {
        if (channel.nextExpiry) consider(channel.nextExpiry);
        if (channel.latest) consider(channel.latest.expiresAt);
      }
      if (!Number.isFinite(next)) return;
      const delay = next - (performance.now() + this.serverOffset);
      const handle = setTimeout(() => this.update(), Math.min(maxTimeoutMs, Math.max(1, delay)));
      onCleanup(() => clearTimeout(handle));
    });
  }

  private update(): void {
    if (Number.isFinite(this.serverOffset)) this.time.set(Math.floor(performance.now() + this.serverOffset));
  }
}
