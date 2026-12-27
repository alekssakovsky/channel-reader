import type { Channel, CreatedMessage, Message, NewMessage, Snapshot } from '@channel-reader/contracts';

export interface InboxRepository {
  hasChannel(id: number): Promise<boolean>;
  channels(user: number): Promise<Snapshot<Channel>>;
  messages(channel: number, user: number): Promise<Snapshot<Message>>;
  markRead(channel: number, user: number, messageIds: number[]): Promise<void>;
}

export interface MessageWriter {
  createMessage(channelId: number, draft: NewMessage): Promise<CreatedMessage | null>;
}
