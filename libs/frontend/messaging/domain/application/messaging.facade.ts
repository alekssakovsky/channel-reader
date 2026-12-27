import { computed, inject, Injectable, signal, type Signal, type WritableSignal } from '@angular/core';
import type { Channel, Message, NewMessage } from '../../../../shared/contracts';
import { ReaderStore, type ChannelRow } from '../+state/reader.store';
import { MessagingApi } from '../infrastructure/messaging-api';
import type { DeliveryStatus } from '../model/delivery-status';

@Injectable({ providedIn: 'root' })
export class MessagingFacade {
  private readonly store: ReaderStore = inject(ReaderStore);
  private readonly api: MessagingApi = inject(MessagingApi);
  private readonly feedOpened: WritableSignal<boolean> = signal(false);

  readonly channels: Signal<Channel[]> = computed((): Channel[] => this.store.channels() ?? []);
  readonly loadingChannels: Signal<boolean> = computed((): boolean => this.store.channels() === null);
  readonly channelError: Signal<boolean> = this.store.channelError;
  readonly rows: Signal<ChannelRow[]> = this.store.rows;
  readonly selected: Signal<number | null> = this.store.selected;
  readonly activeChannel: Signal<Channel | undefined> = computed((): Channel | undefined =>
    this.channels().find((channel: Channel): boolean => channel.id === this.selected())
  );
  readonly visibleMessages: Signal<Message[] | null> = this.store.visible;
  readonly messageError: Signal<boolean> = this.store.messageError;
  readonly showingFeed: Signal<boolean> = this.feedOpened.asReadonly();

  setReaderOpen(open: boolean): void {
    this.store.setReaderOpen(open);
  }

  openChannel(id: number): void {
    this.store.select(id);
    this.feedOpened.set(true);
  }

  showChannelList(): void {
    this.feedOpened.set(false);
  }

  markShown(): void {
    const channel = this.selected();
    const messages = this.visibleMessages();
    if (channel !== null && messages?.length) this.store.markShown(channel, messages);
  }

  publish(channel: number, draft: NewMessage): Promise<DeliveryStatus> {
    return this.api.publish(channel, draft);
  }
}
