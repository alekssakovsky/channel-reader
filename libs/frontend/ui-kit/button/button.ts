import {
  type InputSignal,
  type InputSignalWithTransform,
  type Signal,
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';

export const UiButtonVariant = {
  Primary: 'primary',
  Secondary: 'secondary',
  Dark: 'dark',
  Danger: 'danger',
  Text: 'text',
} as const;
export type UiButtonVariant = (typeof UiButtonVariant)[keyof typeof UiButtonVariant];
export const UiButtonSize = {
  Px28: 28,
  Px46: 46,
  Px56: 56,
  Px72: 72,
  Auto: 'auto',
  Compact: 36,
  Medium: 40,
  Large: 48,
} as const;
export type UiButtonSize = (typeof UiButtonSize)[keyof typeof UiButtonSize];
type SizeInput = UiButtonSize | `${UiButtonSize}`;

@Component({
  selector: 'ui-button',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './button.html',
  styleUrl: './button.scss',
})
export class UiButton {
  readonly variant: InputSignal<UiButtonVariant> = input<UiButtonVariant>(UiButtonVariant.Primary);
  readonly size: InputSignalWithTransform<UiButtonSize, SizeInput> = input<UiButtonSize, SizeInput>(UiButtonSize.Auto, {
    transform: (value: SizeInput): UiButtonSize =>
      Object.values(UiButtonSize).find((size: UiButtonSize): boolean => String(size) === String(value)) ?? UiButtonSize.Auto,
  });
  readonly type: InputSignal<'button' | 'submit'> = input<'button' | 'submit'>('button');
  readonly disabled: InputSignalWithTransform<boolean, unknown> = input(false, { transform: booleanAttribute });
  readonly loading: InputSignalWithTransform<boolean, unknown> = input(false, { transform: booleanAttribute });
  readonly fullWidth: InputSignalWithTransform<boolean, unknown> = input(true, { transform: booleanAttribute });
  readonly rounded: InputSignalWithTransform<boolean, unknown> = input(false, { transform: booleanAttribute });

  protected readonly buttonClass: Signal<string> = computed((): string => {
    const classes = ['button', `button--${this.variant()}`];
    const s = this.size();
    if (s !== UiButtonSize.Auto) classes.push(`button--${s}`);
    if (this.fullWidth()) classes.push('button--full-width');
    if (this.rounded()) classes.push('button--rounded');
    return classes.join(' ');
  });
}
