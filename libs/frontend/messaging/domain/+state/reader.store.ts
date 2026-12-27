import { MessagingApi } from '../infrastructure/messaging-api';
import { computed, DestroyRef, DOCUMENT, effect, inject, Injectable, signal, type EffectCleanupRegisterFn, type Signal, type WritableSignal } from '@angular/core';
import { catchError, EMPTY, exhaustMap, fromEvent, merge, type Observable, Subject, switchMap, tap, timer } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { readBatchLimit, type Channel, type Message, type Snapshot } from '@channel-reader/contracts';

interface ChannelFeed {
  channel: number;
  items: Message[];
}

export type ChannelRow = Omit<Channel, 'unread'> & { unread: number | null };

@Injectable({ providedIn: 'root' })
export class ReaderStore {
  private readonly api: MessagingApi = inject(MessagingApi);
  private readonly readerOpen: WritableSignal<boolean> = signal(false);
  private requestedChannel: number | null | undefined;
  private readonly destroyRef: DestroyRef = inject(DestroyRef);
  private readonly refreshChannels: Subject<void> = new Subject<void>();
  private readonly saving: Set<number> = new Set<number>();
  private readonly selectedState: WritableSignal<number | null> = signal<number | null>(null);
  readonly selected: Signal<number | null> = this.selectedState.asReadonly();
  private readonly channelsState: WritableSignal<Channel[] | null> = signal<Channel[] | null>(null);
  readonly channels: Signal<Channel[] | null> = this.channelsState.asReadonly();
  private readonly channelErrorState: WritableSignal<boolean> = signal(false);
  readonly channelError: Signal<boolean> = this.channelErrorState.asReadonly();
  private readonly messageErrorState: WritableSignal<boolean> = signal(false);
  readonly messageError: Signal<boolean> = this.messageErrorState.asReadonly();
  private readonly feed: WritableSignal<ChannelFeed | null> = signal<ChannelFeed | null>(null);
  private readonly clock: WritableSignal<number> = signal(Date.now());
  private serverOffset: number = Number.NEGATIVE_INFINITY;
  readonly visible: Signal<Message[] | null> = computed((): Message[] | null => {
    const feed = this.feed();
    if (!feed || feed.channel !== this.selected()) return null;
    return feed.items.filter((m: Message): boolean => Date.parse(m.expiresAt) > this.clock());
  });

  readonly rows: Signal<ChannelRow[]> = computed((): ChannelRow[] => (this.channels() ?? []).map((channel: Channel): ChannelRow => {
    const now = this.clock();
    if (!channel.nextExpiry || Date.parse(channel.nextExpiry) > now) return channel;
    const items = channel.id === this.selected() ? this.visible() : null;
    if (items) {
      return { ...channel, latest: items.at(-1) ?? null, unread: items.filter((m: Message): boolean => m.unread).length };
    }
    // The unread total may have changed even while the cached preview is still active.
    const latest = channel.latest;
    return { ...channel, latest: latest && Date.parse(latest.expiresAt) > now ? latest : null, unread: null };
  }));

  constructor() {
    fromEvent(inject(DOCUMENT), 'visibilitychange').pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((): void => this.updateClock());
    effect((onCleanup: EffectCleanupRegisterFn): void => {
      const sub = merge(timer(0, 4000), this.refreshChannels).pipe(
        switchMap((): Observable<Snapshot<Channel>> => this.request(this.api.channels(), this.channelErrorState, (items: Channel[]): void => {
          this.channelsState.set(items);
          this.syncSelection(items);
        }))).subscribe();
      onCleanup((): void => sub.unsubscribe());
    });
    effect((onCleanup: EffectCleanupRegisterFn): void => {
      const channel = this.selected();
      if (channel === null || !this.readerOpen()) return;
      const sub = timer(0, 4000).pipe(exhaustMap((): Observable<Snapshot<Message>> =>
        this.request(this.api.messages(channel), this.messageErrorState,
          (items: Message[]): void => this.feed.set({ channel, items })))).subscribe();
      onCleanup((): void => sub.unsubscribe());
    });
    effect((onCleanup: EffectCleanupRegisterFn): void => {
      const now = this.clock();
      const expiries = this.feed()?.items.map((m: Message): string => m.expiresAt) ?? [];
      for (const channel of this.channels() ?? []) {
        if (channel.nextExpiry) expiries.push(channel.nextExpiry);
        if (channel.latest) expiries.push(channel.latest.expiresAt);
      }
      let next = Infinity;
      for (const expiry of expiries) {
        const at = Date.parse(expiry);
        if (at > now && at < next) next = at;
      }
      const handle = Number.isFinite(next) ? setTimeout((): void => this.updateClock(),
        Math.min(2147483647, Math.max(1, next - (performance.now() + this.serverOffset)))) : undefined;
      onCleanup((): void => clearTimeout(handle));
    });
  }

  setReaderOpen(open: boolean): void {
    this.readerOpen.set(open);
  }

  requestChannel(channel: number | null | undefined): void {
    this.requestedChannel = channel;
    this.syncSelection(this.channels() ?? []);
  }

  private syncSelection(channels: Channel[]): void {
    const requested = this.requestedChannel;
    if (requested !== undefined) {
      this.select(channels.some((channel: Channel): boolean => channel.id === requested) ? requested : null);
    } else if (!channels.some((channel: Channel): boolean => channel.id === this.selected())) {
      this.select(channels[0]?.id ?? null);
    }
  }

  private select(channel: number | null): void {
    if (this.selected() === channel) return;
    this.feed.set(null);
    this.messageErrorState.set(false);
    this.selectedState.set(channel);
  }

  markShown(channel: number, messages: Message[]): void {
    if (this.saving.has(channel)) return;
    const messageIds = messages.filter((message: Message): boolean => message.unread).slice(0, readBatchLimit).map((message: Message): number => message.id);
    if (!messageIds.length) return;
    this.saving.add(channel);
    this.api.markRead(channel, { messageIds }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (): void => {
        this.saving.delete(channel);
        const confirmed = new Set(messageIds);
        this.feed.update((feed: ChannelFeed | null): ChannelFeed | null => feed?.channel === channel ? { channel,
          items: feed.items.map((m: Message): Message => confirmed.has(m.id) ? { ...m, unread: false } : m)
        } : feed);
        this.refreshChannels.next();
      },
      // The next successful feed poll retries unread messages that are still shown.
      error: (): void => { this.saving.delete(channel); }
    });
  }

  private updateClock(): void {
    if (Number.isFinite(this.serverOffset)) this.clock.set(Math.floor(performance.now() + this.serverOffset));
  }

  private request<T>(response: Observable<Snapshot<T>>, error: WritableSignal<boolean>,
                     receive: (items: T[]) => void): Observable<Snapshot<T>> {
    const started = performance.now();
    return response.pipe(
      tap((snapshot: Snapshot<T>): void => {
        const received = performance.now();
        const offset = Date.parse(snapshot.now) - (started + received) / 2;
        this.serverOffset = Math.max(this.serverOffset, offset);
        this.clock.set(Math.floor(received + this.serverOffset));
        receive(snapshot.items);
        error.set(false);
      }),
      catchError((): Observable<never> => { error.set(true); return EMPTY; })
    );
  }
}
