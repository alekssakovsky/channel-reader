import {
  type InputSignal,
  type InputSignalWithTransform,
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  input,
} from '@angular/core';

export const UiCardTone = {
  Surface: 'surface',
  Subtle: 'subtle',
  Accent: 'accent',
} as const;
export type UiCardTone = (typeof UiCardTone)[keyof typeof UiCardTone];

export const UiCardPadding = {
  Normal: 'normal',
  None: 'none',
} as const;
export type UiCardPadding = (typeof UiCardPadding)[keyof typeof UiCardPadding];

@Component({
  selector: 'ui-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './card.scss',
  template: `<div
    class="card"
    [attr.data-tone]="tone()"
    [class.card--flush]="padding() === UiCardPadding.None"
    [class.card--interactive]="interactive()"
  >
    <ng-content />
  </div>`,
})
export class UiCard {
  protected readonly UiCardPadding: typeof UiCardPadding = UiCardPadding;
  readonly tone: InputSignal<UiCardTone> = input<UiCardTone>(UiCardTone.Surface);
  readonly padding: InputSignal<UiCardPadding> = input<UiCardPadding>(UiCardPadding.Normal);
  readonly interactive: InputSignalWithTransform<boolean, unknown> = input(false, { transform: booleanAttribute });
}
