import type { NextFunction, Request, Response } from 'express';
import { extname, resolve } from 'node:path';
import type { ReaderInbox } from '@channel-reader/backend/messaging';

export class BrowserDocuments {
  private readonly indexFile: string;

  constructor(root: string, private readonly inbox: Pick<ReaderInbox, 'hasChannel'>) {
    this.indexFile = resolve(root, 'index.html');
  }

  async serve(request: Request, response: Response, next: NextFunction): Promise<void> {
    if ((request.method !== 'GET' && request.method !== 'HEAD') || !request.accepts('html')) {
      next();
      return;
    }

    const path = request.path.replace(/\/+$/, '');
    let segments: string[];
    try {
      // Angular decodes each segment separately and keeps matrix parameters outside its path.
      segments = path.slice(1).split('/').map((segment: string): string => decodeURIComponent(segment.split(';')[0]));
    } catch {
      response.sendStatus(400);
      return;
    }

    const [page, channel] = segments;
    if (/^(api|media)$/i.test(page) || (extname(path) && page !== 'reader')) {
      next();
      return;
    }

    let status: number = 404;
    if (segments.length === 1 && (page === '' || page === 'reader' || page === 'admin')) {
      status = 200;
    } else if (segments.length === 2 && page === 'reader') {
      try {
        status = await this.inbox.hasChannel(channel) ? 200 : 404;
      } catch {
        // The Angular reader can retry when the database becomes available.
        status = 503;
      }
    }
    response.status(status).set('Cache-Control', 'no-store').sendFile(this.indexFile);
  }
}
