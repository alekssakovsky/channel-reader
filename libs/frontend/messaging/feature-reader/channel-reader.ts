import { DatePipe } from '@angular/common';
import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  DOCUMENT,
  inject,
  signal,
  type WritableSignal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { fromEvent } from 'rxjs';
import { MessageType } from '@channel-reader/contracts';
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
  protected readonly messaging: MessagingFacade = inject(MessagingFacade);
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
    this.messaging.setReaderOpen(true);
    fromEvent<MediaQueryListEvent>(this.narrowScreen, 'change').pipe(takeUntilDestroyed())
      .subscribe((event: MediaQueryListEvent): void => this.compact.set(event.matches));
    inject(DestroyRef).onDestroy((): void => this.messaging.setReaderOpen(false));
    afterRenderEffect((): void => {
      if (!this.pageVisible() || this.document.hidden) return;
      // CSS can hide the desktop feed before the browser delivers the media query event.
      if (this.messaging.showingFeed() || (!this.compact() && !this.narrowScreen.matches)) {
        this.messaging.markShown();
      }
    });
  }

  protected onVisibilityChange(): void {
    this.pageVisible.set(!this.document.hidden);
  }
}
