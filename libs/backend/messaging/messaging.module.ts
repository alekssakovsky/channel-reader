import { Module } from '@nestjs/common';
import { PublishMessage } from './application/publish-message';
import { ReaderInbox } from './application/reader-inbox';
import { PostgresMessages } from './infrastructure/postgres-messages';
import { SharpImageDecoder } from './infrastructure/sharp-image-decoder';
import { ChannelsController } from './rest-api/channels.controller';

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
