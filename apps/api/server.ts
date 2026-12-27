import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { resolve } from 'node:path';
import { MessagingModule, ReaderInbox } from '@channel-reader/backend/messaging';
import { BrowserDocuments } from '@channel-reader/backend/web';

const app = await NestFactory.create<NestExpressApplication>(MessagingModule);
app.enableShutdownHooks();
app.useBodyParser('json', { limit: '3mb' });
const webRoot = resolve('dist/web/browser');
app.useStaticAssets(webRoot, { index: false });
const documents = new BrowserDocuments(webRoot, app.get(ReaderInbox));
app.use(documents.serve.bind(documents));
await app.listen(Number(process.env.PORT ?? 4319), '127.0.0.1');
