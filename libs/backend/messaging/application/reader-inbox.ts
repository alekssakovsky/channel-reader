import type { Channel, Message, Snapshot } from '../../../shared/contracts.js';
import { receiptBatch } from '../domain/message-policy.js';
import type { InboxRepository } from './message-repository.js';

export class ReaderInbox {
  constructor(private readonly repository: InboxRepository) {}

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
