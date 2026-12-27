import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { resolve } from 'node:path';
import { MessagingModule } from '../../libs/backend/messaging/index.js';

const app = await NestFactory.create<NestExpressApplication>(MessagingModule);
app.enableShutdownHooks();
app.useBodyParser('json', { limit: '3mb' });
app.useStaticAssets(resolve('dist/web/browser'));
await app.listen(Number(process.env.PORT ?? 4319), '127.0.0.1');
