import { DatePipe } from '@angular/common';
import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  DOCUMENT,
  effect,
  inject,
  signal,
  untracked,
  type Signal,
  type WritableSignal,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, type UrlSegment } from '@angular/router';
import { fromEvent, map } from 'rxjs';
import { MessageType, type Channel } from '@channel-reader/contracts';
import { UiActionRow, UiMessageBubble } from '@channel-reader/ui';
import {
  UiBadge, UiBadgeTone, UiBadgeVariant, UiButton, UiButtonSize, UiButtonVariant,
  UiCard, UiCardPadding, UiIconName,
} from '@channel-reader/ui-kit';
import { MessagingFacade } from '@channel-reader/messaging/domain';
import { MessageImage } from '@channel-reader/messaging/ui';

@Component({
  selector: 'reader-channel-feed',
  host: { '(document:visibilitychange)': 'onVisibilityChange()' },
  imports: [DatePipe, MessageImage, UiBadge, UiButton, UiCard, UiActionRow, UiMessageBubble],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './channel-reader.html',
  styleUrl: './channel-reader.scss',
})
export class ChannelReader {
  private readonly router: Router = inject(Router);
  protected readonly messaging: MessagingFacade = inject(MessagingFacade);
  private readonly channelPath: Signal<string | undefined> = toSignal(
    inject(ActivatedRoute).url.pipe(map(([, channel]: UrlSegment[]): string | undefined => channel?.path)),
    { requireSync: true },
  );
  protected readonly requested: Signal<number | null | undefined> = computed((): number | null | undefined => {
    const path = this.channelPath();
    if (path === undefined) return undefined;
    return this.messaging.channels().find((channel: Channel): boolean => String(channel.id) === path)?.id ?? null;
  });
  protected readonly MessageType: typeof MessageType = MessageType;
  protected readonly UiCardPadding: typeof UiCardPadding = UiCardPadding;
  protected readonly UiIconName: typeof UiIconName = UiIconName;
  protected readonly UiBadgeTone: typeof UiBadgeTone = UiBadgeTone;
  protected readonly UiBadgeVariant: typeof UiBadgeVariant = UiBadgeVariant;
  protected readonly UiButtonSize: typeof UiButtonSize = UiButtonSize;
  protected readonly UiButtonVariant: typeof UiButtonVariant = UiButtonVariant;
  private readonly narrowScreen: MediaQueryList = window.matchMedia('(max-width: 680px)');
  private readonly compact: WritableSignal<boolean> = signal(this.narrowScreen.matches);
  private readonly document: Document = inject(DOCUMENT);
  private readonly pageVisible: WritableSignal<boolean> = signal(!this.document.hidden);

  constructor() {
    effect((): void => {
      const requested = this.requested();
      untracked((): void => this.messaging.setOpenChannel(requested ?? null));
      if (requested === null && !this.messaging.loadingChannels() && !this.messaging.channelError()) {
        void this.router.navigateByUrl('/404', { browserUrl: this.router.url, replaceUrl: true });
      }
    });
    fromEvent<MediaQueryListEvent>(this.narrowScreen, 'change').pipe(takeUntilDestroyed())
      .subscribe((event: MediaQueryListEvent): void => this.compact.set(event.matches));
    inject(DestroyRef).onDestroy((): void => this.messaging.setOpenChannel(null));
    afterRenderEffect((): void => {
      if (!this.pageVisible() || this.document.hidden) return;
      const selectedChannelId = this.messaging.selectedChannelId();
      if (selectedChannelId === null) return;
      const requested = this.requested();
      if (requested === undefined) {
        // CSS can switch to the mobile list before the media query change event arrives.
        if (!this.compact() && !this.narrowScreen.matches) {
          void this.router.navigate(['/reader', selectedChannelId], { replaceUrl: true, queryParamsHandling: 'preserve' });
        }
      } else if (requested === selectedChannelId) {
        this.messaging.markShown();
      }
    });
  }

  protected onVisibilityChange(): void {
    this.pageVisible.set(!this.document.hidden);
  }

  protected openChannel(id: number): void {
    void this.router.navigate(['/reader', id]);
  }

  protected showChannelList(): void {
    void this.router.navigate(['/reader']);
  }
}
