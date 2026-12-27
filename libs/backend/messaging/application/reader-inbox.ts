import type { Channel, Message, Snapshot } from '@channel-reader/contracts';
import { positiveId, receiptBatch } from '../domain/message-policy';
import type { InboxRepository } from './message-repository';

export class ReaderInbox {
  constructor(private readonly repository: InboxRepository) {}

  async hasChannel(rawId: string): Promise<boolean> {
    const id = positiveId.safeParse(rawId);
    return id.success && this.repository.hasChannel(id.data);
  }

  channels(user: number): Promise<Snapshot<Channel>> {
    return this.repository.channels(user);
  }

  messages(channel: number, user: number): Promise<Snapshot<Message>> {
    return this.repository.messages(channel, user);
  }

  async markRead(channel: number, user: number, input: unknown): Promise<boolean> {
    const batch = receiptBatch.safeParse(input);
    if (!batch.success) return false;
    await this.repository.markRead(channel, user, batch.data.messageIds);
    return true;
  }
}
