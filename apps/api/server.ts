import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { resolve } from 'node:path';
import { ChannelsController } from './messaging/channels.controller.js';
import { PostgresMessages } from './messaging/postgres-messages.js';

import { PublishMessage } from './messaging/publish-message.js';
import { SharpImageDecoder } from './messaging/image-decoder.js';

@Module({
  controllers: [ChannelsController],
  providers: [
    PostgresMessages,
    SharpImageDecoder,
    {
      provide: PublishMessage,
      inject: [PostgresMessages, SharpImageDecoder],
      useFactory: (messages: PostgresMessages, images: SharpImageDecoder): PublishMessage =>
        new PublishMessage(messages, images),
    },
  ]
})
class AppModule {}

const app = await NestFactory.create<NestExpressApplication>(AppModule);
app.enableShutdownHooks();
app.useBodyParser('json', { limit: '3mb' });
app.useStaticAssets(resolve('dist/web/browser'));
await app.listen(Number(process.env.PORT ?? 4319), '127.0.0.1');
