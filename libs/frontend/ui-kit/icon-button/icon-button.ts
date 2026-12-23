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

export const UiIconButtonSize = {
  Px28: 28,
  Px32: 32,
  Px36: 36,
  Px48: 48,
  Px52: 52,
  Px56: 56,
  Px64: 64,
  Px72: 72,
  Px80: 80,
  Default: 40,
  Touch: 44,
} as const;
export type UiIconButtonSize = (typeof UiIconButtonSize)[keyof typeof UiIconButtonSize];
type SizeInput = UiIconButtonSize | `${UiIconButtonSize}`;
export const UiIconButtonColor = {
  Default: 'default',
  Primary: 'primary',
  Danger: 'danger',
  Ghost: 'ghost',
  GhostLight: 'ghost-light',
  BrandTint: 'brand-tint',
  DangerTint: 'danger-tint',
  SuccessTint: 'success-tint',
  WarningTint: 'warning-tint',
} as const;
export type UiIconButtonColor = (typeof UiIconButtonColor)[keyof typeof UiIconButtonColor];

@Component({
  selector: 'ui-icon-button',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './icon-button.html',
  styleUrl: './icon-button.scss',
})
export class UiIconButton {
  readonly ariaLabel: InputSignal<string> = input.required<string>();
  readonly ariaDescription: InputSignal<string | null> = input<string | null>(null);
  readonly ariaControls: InputSignal<string | null> = input<string | null>(null);
  readonly ariaExpanded: InputSignal<boolean | null> = input<boolean | null>(null);
  readonly size: InputSignalWithTransform<UiIconButtonSize, SizeInput> = input<UiIconButtonSize, SizeInput>(UiIconButtonSize.Default, {
    transform: (value: SizeInput): UiIconButtonSize =>
      Object.values(UiIconButtonSize).find((size: UiIconButtonSize): boolean => String(size) === String(value)) ?? UiIconButtonSize.Default,
  });
  readonly color: InputSignal<UiIconButtonColor> = input<UiIconButtonColor>(UiIconButtonColor.Default);
  readonly type: InputSignal<'button' | 'submit'> = input<'button' | 'submit'>('button');
  readonly disabled: InputSignalWithTransform<boolean, unknown> = input(false, { transform: booleanAttribute });

  protected readonly buttonClass: Signal<string> = computed((): string => {
    const classes = ['icon-button', `icon-button--${this.color()}`];
    const s = this.size();
    if (s !== UiIconButtonSize.Default) classes.push(`icon-button--${s}`);
    return classes.join(' ');
  });
}
