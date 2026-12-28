import type { Channel, Message } from '@channel-reader/contracts';

export interface ReaderState {
  openChannelId: number | null;
  selectedChannelId: number | null;
  channels: Channel[] | null;
  channelsSnapshotAt: number | null;
  messageFeed: { channelId: number; snapshotAt: number; items: Message[] } | null;
  channelError: boolean;
  messageError: boolean;
}

export const initialReaderState: ReaderState = {
  openChannelId: null,
  selectedChannelId: null,
  channels: null,
  channelsSnapshotAt: null,
  messageFeed: null,
  channelError: false,
  messageError: false,
};
