import { computed, inject, Injectable, type Signal } from '@angular/core';
import type { Channel, Message, NewMessage } from '@channel-reader/contracts';
import { ReaderStore, type ChannelRow } from '../+state/reader.store';
import { MessagingApi } from '../infrastructure/messaging-api';
import type { DeliveryStatus } from '../model/delivery-status';

@Injectable({ providedIn: 'root' })
export class MessagingFacade {
  private readonly store: InstanceType<typeof ReaderStore> = inject(ReaderStore);
  private readonly api: MessagingApi = inject(MessagingApi);

  readonly channels: Signal<Channel[]> = computed((): Channel[] => this.store.channels() ?? []);
  readonly loadingChannels: Signal<boolean> = computed((): boolean => this.store.channels() === null);
  readonly channelError: Signal<boolean> = this.store.channelError;
  readonly channelRows: Signal<ChannelRow[]> = this.store.channelRows;
  readonly selectedChannelId: Signal<number | null> = this.store.selectedChannelId;
  readonly activeChannel: Signal<Channel | undefined> = computed((): Channel | undefined =>
    this.channels().find((channel: Channel): boolean => channel.id === this.selectedChannelId())
  );
  readonly visibleMessages: Signal<Message[] | null> = this.store.visibleMessages;
  readonly messageError: Signal<boolean> = this.store.messageError;

  setOpenChannel(id: number | null): void {
    this.store.setOpenChannel(id);
  }

  markShown(): void {
    const selectedChannelId = this.selectedChannelId();
    const messages = this.visibleMessages();
    if (selectedChannelId !== null && messages?.length) this.store.markShown(selectedChannelId, messages);
  }

  publish(channel: number, draft: NewMessage): Promise<DeliveryStatus> {
    return this.api.publish(channel, draft);
  }
}
