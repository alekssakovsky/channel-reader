import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom, type Observable } from 'rxjs';
import type { Channel, CreatedMessage, Message, NewMessage, ReadReceiptBatch, Snapshot } from '../../../../shared/contracts';
import { DeliveryStatus } from '../model/delivery-status';

interface ReaderRequestOptions {
  params: { userId: number };
  timeout: number;
}

@Injectable({ providedIn: 'root' })
export class MessagingApi {
  private readonly http: HttpClient = inject(HttpClient);
  private readonly readerOptions: ReaderRequestOptions = { params: { userId: 1 }, timeout: 3500 };

  channels(): Observable<Snapshot<Channel>> {
    return this.http.get<Snapshot<Channel>>('/api/channels', this.readerOptions);
  }

  messages(channel: number): Observable<Snapshot<Message>> {
    return this.http.get<Snapshot<Message>>(`/api/channels/${channel}/messages`, this.readerOptions);
  }

  markRead(channel: number, receipts: ReadReceiptBatch): Observable<void> {
    return this.http.post<void>(`/api/channels/${channel}/reads`, receipts, this.readerOptions);
  }

  async publish(channel: number, draft: NewMessage): Promise<DeliveryStatus> {
    try {
      await firstValueFrom(this.http.post<CreatedMessage>(`/api/channels/${channel}/messages`, draft, { timeout: 15000 }));
      return DeliveryStatus.Sent;
    } catch (error) {
      return error instanceof HttpErrorResponse && error.status >= 400 && error.status < 500
        ? DeliveryStatus.Rejected
        : DeliveryStatus.Unconfirmed;
    }
  }
}
