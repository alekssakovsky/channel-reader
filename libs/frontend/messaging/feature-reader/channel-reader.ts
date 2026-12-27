import { DatePipe } from '@angular/common';
import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  signal,
  type WritableSignal,
} from '@angular/core';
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
  private readonly pageVisible: WritableSignal<boolean> = signal(!document.hidden);

  constructor() {
    this.messaging.setReaderOpen(true);
    const listeners = new AbortController();
    const options: AddEventListenerOptions = { signal: listeners.signal };
    document.addEventListener('visibilitychange', this.onVisibilityChange.bind(this), options);
    this.narrowScreen.addEventListener('change', this.onResize.bind(this), options);
    inject(DestroyRef).onDestroy((): void => {
      listeners.abort();
      this.messaging.setReaderOpen(false);
    });
    afterRenderEffect((): void => {
      if (this.pageVisible() && (!this.compact() || this.messaging.showingFeed())) this.messaging.markShown();
    });
  }

  private onVisibilityChange(): void {
    this.pageVisible.set(!document.hidden);
  }

  private onResize(): void {
    this.compact.set(this.narrowScreen.matches);
  }
}
