import { Module } from '@nestjs/common';
import { PublishMessage } from './application/publish-message.js';
import { ReaderInbox } from './application/reader-inbox.js';
import { PostgresMessages } from './infrastructure/postgres-messages.js';
import { SharpImageDecoder } from './infrastructure/sharp-image-decoder.js';
import { ChannelsController } from './rest-api/channels.controller.js';

@Module({
  controllers: [ChannelsController],
  providers: [
    PostgresMessages,
    SharpImageDecoder,
    {
      provide: ReaderInbox,
      inject: [PostgresMessages],
      useFactory: (messages: PostgresMessages): ReaderInbox => new ReaderInbox(messages),
    },
    {
      provide: PublishMessage,
      inject: [PostgresMessages, SharpImageDecoder],
      useFactory: (messages: PostgresMessages, images: SharpImageDecoder): PublishMessage =>
        new PublishMessage(messages, images),
    },
  ],
})
export class MessagingModule {}
