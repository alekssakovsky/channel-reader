import type { Channel, CreatedMessage, Message, NewMessage, Snapshot } from '../../../shared/contracts.js';

export interface InboxRepository {
  channels(user: number): Promise<Snapshot<Channel>>;
  messages(channel: number, user: number): Promise<Snapshot<Message>>;
  markRead(channel: number, user: number, messageIds: number[]): Promise<void>;
}

export interface MessageWriter {
  createMessage(channelId: number, draft: NewMessage): Promise<CreatedMessage | null>;
}
