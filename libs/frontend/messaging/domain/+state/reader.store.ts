import { computed, ErrorHandler, inject } from '@angular/core';
import { signalStore, withComputed, withHooks, withMethods, withProps, withState } from '@ngrx/signals';
import { Subject } from 'rxjs';
import type { Channel, Message } from '@channel-reader/contracts';
import { MessagingApi } from '../infrastructure/messaging-api';
import { ReaderClock } from './reader-clock';
import { startChannelPolling, startMessagePolling } from './reader-polling';
import { createReaderReceipts } from './reader-receipts';
import { initialReaderState } from './reader.state';
import { updateState, withTreeShakableDevTools } from './store.features';

export type ChannelRow = Omit<Channel, 'unread'> & { unread: number | null };

export const ReaderStore = signalStore(
  { providedIn: 'root' },
  withTreeShakableDevTools('reader'),
  withState(initialReaderState),
  withProps(() => ({
    _clock: new ReaderClock(),
    _refreshChannels: new Subject<void>(),
    _api: inject(MessagingApi),
    _errorHandler: inject(ErrorHandler),
  })),
  withComputed(store => ({
    visibleMessages: computed((): Message[] | null => {
      const feed = store.messageFeed();
      if (!feed || feed.channelId !== store.selectedChannelId()) return null;
      const now = store._clock.now();
      return feed.items.filter(message => Date.parse(message.expiresAt) > now);
    }),
  })),
  withComputed(store => ({
    channelRows: computed((): ChannelRow[] => {
      const now = store._clock.now();
      const feed = store.messageFeed();
      const channelsAt = store.channelsSnapshotAt();
      return (store.channels() ?? []).map(channel => {
        if (!channel.nextExpiry || Date.parse(channel.nextExpiry) > now) return channel;
        // Only a current, complete feed can replace a channel summary after an expiry.
        if (channel.id === store.openChannelId() && feed?.channelId === channel.id &&
            channelsAt !== null && feed.snapshotAt >= channelsAt) {
          const items = store.visibleMessages();
          if (items) {
            return { ...channel, latest: items.at(-1) ?? null, unread: items.filter(message => message.unread).length };
          }
        }
        const latest = channel.latest;
        return { ...channel, latest: latest && Date.parse(latest.expiresAt) > now ? latest : null, unread: null };
      });
    }),
  })),
  withMethods(store => createReaderReceipts(store)),
  withMethods(store => ({
    setOpenChannel(id: number | null): void {
      if (id === store.openChannelId() && (id === null || id === store.selectedChannelId())) return;
      updateState(store, id === null ? 'Close channel' : 'Open channel',
        id !== null && id !== store.selectedChannelId()
          ? { openChannelId: id, selectedChannelId: id, messageFeed: null, messageError: false }
          : { openChannelId: id });
    },
  })),
  withHooks({
    onInit(store): void {
      startChannelPolling(store);
      startMessagePolling(store);
      store._clock.trackExpirations(store);
    },
  }),
);
