export const MessageType = {
  Text: 'text',
  Image: 'image',
} as const;

export type MessageType = (typeof MessageType)[keyof typeof MessageType];

export interface Message {
  id: number;
  type: MessageType;
  content: string;
  createdAt: string;
  expiresAt: string;
  unread: boolean;
}

export interface Channel {
  id: number;
  name: string;
  latest: Message | null;
  unread: number;
  nextExpiry: string | null;
}

export interface Snapshot<T> {
  now: string;
  items: T[];
}

export const readBatchLimit = 500;

export interface ReadReceiptBatch {
  messageIds: number[];
}

export const maxImageBytes = 2 * 1024 * 1024;
export const maxTextLength = 10000;
export const maxTtlMinutes = 43200;
export interface NewMessage {
  type: MessageType;
  content: string;
  ttlMinutes: number;
}
export interface CreatedMessage { id: number }
