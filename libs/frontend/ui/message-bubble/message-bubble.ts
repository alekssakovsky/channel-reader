import { type InputSignal, ChangeDetectionStrategy, Component, input } from '@angular/core';

export const UiMessageDirection = {
  Incoming: 'incoming',
  Outgoing: 'outgoing',
} as const;
export type UiMessageDirection = (typeof UiMessageDirection)[keyof typeof UiMessageDirection];

/** Presentational message; content is projected as text/markup owned by the caller. */
@Component({
  selector: 'ui-message-bubble',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.message-bubble--outgoing]': 'direction() === UiMessageDirection.Outgoing' },
  template: `<div class="message-bubble" [class.message-bubble--outgoing]="direction() === UiMessageDirection.Outgoing"
    [attr.aria-label]="author() || null"><ng-content /></div>`,
  styleUrl: './message-bubble.scss',
})
export class UiMessageBubble {
  protected readonly UiMessageDirection: typeof UiMessageDirection = UiMessageDirection;
  readonly direction: InputSignal<UiMessageDirection> = input<UiMessageDirection>(UiMessageDirection.Incoming);
  readonly author: InputSignal<string> = input('');
}
