import { updateState, withDevtools, withMapper } from '@ngrx-toolkit/core';
import { MessageType, type Message } from '@channel-reader/contracts';
import type { ReaderState } from './reader.state';

function preview(message: Message): Message {
  return message.type === MessageType.Image ? { ...message, content: '[image]' } : message;
}

const readerMapper = withMapper((state: ReaderState) => ({
  ...state,
  channels: state.channels?.map(channel => ({ ...channel, latest: channel.latest && preview(channel.latest) })) ?? null,
  messageFeed: state.messageFeed && { ...state.messageFeed, items: state.messageFeed.items.map(preview) },
}));

const storeWithDevTools: typeof withDevtools = (name, ...features) => {
  if (name === 'reader') features.push(readerMapper);
  return withDevtools(name, ...features);
};

export const environment = { storeWithDevTools, updateState };
