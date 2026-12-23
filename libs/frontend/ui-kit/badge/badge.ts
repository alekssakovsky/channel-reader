import { type InputSignal, ChangeDetectionStrategy, Component, input } from '@angular/core';
import { UiIcon } from '../icon/icon';
import { UiIconName } from '../icon/icons';

export const UiBadgeTone = {
  Neutral: 'neutral',
  Primary: 'primary',
  Info: 'info',
  Success: 'success',
  Warning: 'warning',
  Danger: 'danger',
} as const;
export type UiBadgeTone = (typeof UiBadgeTone)[keyof typeof UiBadgeTone];

export const UiBadgeVariant = {
  Default: 'default',
  Pill: 'pill',
  Outlined: 'outlined',
} as const;
export type UiBadgeVariant = (typeof UiBadgeVariant)[keyof typeof UiBadgeVariant];

@Component({
  selector: 'ui-badge',
  imports: [UiIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './badge.scss',
  template: `<span class="badge" [attr.data-tone]="tone()" [attr.data-variant]="variant()">
    @if (icon(); as name) {
      <ui-icon
        [name]="name"
        [size]="variant() === UiBadgeVariant.Default ? 14 : 15"
        [class.badge__flame]="name === UiIconName.Flame && variant() === UiBadgeVariant.Pill"
      />
    }
    @if (label()) {
      <span>{{ label() }}</span>
    }
    <ng-content />
  </span>`,
})
export class UiBadge {
  protected readonly UiIconName: typeof UiIconName = UiIconName;
  protected readonly UiBadgeVariant: typeof UiBadgeVariant = UiBadgeVariant;
  readonly label: InputSignal<string> = input('');
  readonly icon: InputSignal<UiIconName | null> = input<UiIconName | null>(null);
  readonly tone: InputSignal<UiBadgeTone> = input<UiBadgeTone>(UiBadgeTone.Neutral);
  readonly variant: InputSignal<UiBadgeVariant> = input<UiBadgeVariant>(UiBadgeVariant.Default);
}
