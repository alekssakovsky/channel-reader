import { effect, type ErrorHandler } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import type { StateSignals, WritableStateSource } from '@ngrx/signals';
import { catchError, EMPTY, exhaustMap, merge, type Observable, switchMap, tap, timer } from 'rxjs';
import type { Message, Snapshot } from '@channel-reader/contracts';
import type { MessagingApi } from '../infrastructure/messaging-api';
import type { ReaderClock } from './reader-clock';
import type { ReaderState } from './reader.state';
import { updateState } from './store.features';

const pollIntervalMs = 4_000;

type PollingStore = StateSignals<ReaderState> & WritableStateSource<ReaderState> & {
  _api: MessagingApi;
  _clock: ReaderClock;
  _refreshChannels: Observable<void>;
  _errorHandler: ErrorHandler;
  _reconcileReads(items: Message[]): Message[];
};

function request<T>(store: PollingStore, response: Observable<Snapshot<T>>, error: 'channelError' | 'messageError',
                    receive: (items: T[], snapshotAt: number) => void): Observable<Snapshot<T>> {
  const started = performance.now();
  return response.pipe(
    catchError(() => {
      if (!store[error]()) updateState(store, error, { [error]: true });
      return EMPTY;
    }),
    tap(snapshot => {
      const snapshotAt = Date.parse(snapshot.now);
      if (!Number.isFinite(snapshotAt) || !Array.isArray(snapshot.items)) throw new TypeError('Invalid reader snapshot');
      store._clock.synchronize(snapshotAt, started);
      receive(snapshot.items, snapshotAt);
    }),
    // Report processing failures separately and keep the outer polling stream alive.
    catchError(cause => {
      store._errorHandler.handleError(cause);
      return EMPTY;
    }),
  );
}

export function startChannelPolling(store: PollingStore): void {
  merge(timer(0, pollIntervalMs), store._refreshChannels).pipe(
    switchMap(() => request(store, store._api.channels(), 'channelError', (channels, channelsSnapshotAt) => {
      const currentId = store.selectedChannelId();
      const selectedChannelId = channels.some(channel => channel.id === currentId) ? currentId : channels[0]?.id ?? null;
      updateState(store, 'Load channels', {
        channels, channelsSnapshotAt, channelError: false,
        ...(selectedChannelId !== currentId && { selectedChannelId, messageFeed: null, messageError: false }),
      });
    })),
    takeUntilDestroyed(),
  ).subscribe();
}

export function startMessagePolling(store: PollingStore): void {
  effect(onCleanup => {
    const channelId = store.openChannelId();
    if (channelId === null) return;
    const sub = timer(0, pollIntervalMs).pipe(
      exhaustMap(() => request(store, store._api.messages(channelId), 'messageError', (items, snapshotAt) => {
        const messageFeed = { channelId, snapshotAt, items: store._reconcileReads(items) };
        updateState(store, 'Load messages', { messageFeed, messageError: false });
      })),
    ).subscribe();
    onCleanup(() => sub.unsubscribe());
  });
}
