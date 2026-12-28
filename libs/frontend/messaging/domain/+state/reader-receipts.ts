import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import type { StateSignals, WritableStateSource } from '@ngrx/signals';
import { catchError, concatMap, EMPTY, finalize, Subject, tap } from 'rxjs';
import { readBatchLimit, type Message, type ReadReceiptBatch } from '@channel-reader/contracts';
import type { MessagingApi } from '../infrastructure/messaging-api';
import type { ReaderState } from './reader.state';
import { updateState } from './store.features';

type ReceiptStore = StateSignals<ReaderState> & WritableStateSource<ReaderState> & {
  _api: MessagingApi;
  _refreshChannels: Subject<void>;
};

export function createReaderReceipts(store: ReceiptStore) {
  const batches = new Subject<ReadReceiptBatch & { channelId: number }>();
  // Message IDs are primary keys across channels. Keep only IDs, never queued image data.
  const pending = new Set<number>();
  let confirmed = new Set<number>();

  batches.pipe(
    concatMap(({ channelId, messageIds }) => store._api.markRead(channelId, { messageIds }).pipe(
      // A failed batch may be submitted again on the next render. Keep draining the queue.
      catchError(() => EMPTY),
      tap(() => {
        if (store.openChannelId() === channelId) {
          for (const id of messageIds) confirmed.add(id);
        }
        const feed = store.messageFeed();
        if (feed?.channelId === channelId) {
          const ids = new Set(messageIds);
          const items = feed.items.map(message => ids.has(message.id) ? { ...message, unread: false } : message);
          updateState(store, 'Mark messages read', { messageFeed: { ...feed, items } });
        }
        store._refreshChannels.next();
      }),
      finalize(() => {
        for (const id of messageIds) pending.delete(id);
      }),
    )),
    takeUntilDestroyed(),
  ).subscribe();

  return {
    markShown(channelId: number, messages: Message[]): void {
      if (channelId !== store.openChannelId()) return;
      const ids: number[] = [];
      for (const message of messages) {
        if (!message.unread || pending.has(message.id) || confirmed.has(message.id)) continue;
        pending.add(message.id);
        ids.push(message.id);
      }
      for (let i = 0; i < ids.length; i += readBatchLimit) {
        batches.next({ channelId, messageIds: ids.slice(i, i + readBatchLimit) });
      }
    },

    // A GET started before the POST committed may still report the same messages as unread.
    // Drop confirmations once a full feed reflects them or the messages leave the feed.
    _reconcileReads(items: Message[]): Message[] {
      if (!confirmed.size) return items;
      const previous = confirmed;
      confirmed = new Set<number>();
      return items.map(message => {
        if (!message.unread || !previous.has(message.id)) return message;
        confirmed.add(message.id);
        return { ...message, unread: false };
      });
    },
  };
}
