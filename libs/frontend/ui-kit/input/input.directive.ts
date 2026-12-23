import {
  type InputSignal,
  type InputSignalWithTransform,
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  input,
} from '@angular/core';

type UiInputElement = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

export const UiInputAppearance = {
  Default: 'default',
  Message: 'message',
} as const;
export type UiInputAppearance = (typeof UiInputAppearance)[keyof typeof UiInputAppearance];

export const UiInputSize = {
  Default: 'default',
  Compact: 'compact',
} as const;
export type UiInputSize = (typeof UiInputSize)[keyof typeof UiInputSize];

/**
 * Input styling directive. Uses @Component (not @Directive) to leverage
 * styleUrl for encapsulated :host styles — same pattern as fotoclass LgUiInputComponent.
 * Template uses <ng-content /> to pass through native content (e.g. <option> for select).
 */
@Component({
  standalone: true,
  // eslint-disable-next-line @angular-eslint/component-selector
  selector: 'input[uiInput], select[uiInput], textarea[uiInput]',
  template: '<ng-content />',
  styleUrl: './input.directive.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'ui-input',
    '[class.ui-input--message]': 'appearance() === UiInputAppearance.Message',
    '[class.ui-input--compact]': 'size() === UiInputSize.Compact',
    '[class.ui-input--has-action]': 'hasAction()',
    '[class.ui-input--select]': 'isSelectElement',
    '[class.ui-input--textarea]': 'isTextareaElement',
  },
})
export class UiInput {
  protected readonly UiInputSize: typeof UiInputSize = UiInputSize;
  protected readonly UiInputAppearance: typeof UiInputAppearance = UiInputAppearance;
  readonly appearance: InputSignal<UiInputAppearance> = input<UiInputAppearance>(UiInputAppearance.Default);
  readonly size: InputSignal<UiInputSize> = input<UiInputSize>(UiInputSize.Default);
  readonly hasAction: InputSignalWithTransform<boolean, unknown> = input(false, { transform: booleanAttribute });

  private readonly el: ElementRef<UiInputElement> = inject<ElementRef<UiInputElement>>(ElementRef);

  protected readonly isSelectElement: boolean;
  protected readonly isTextareaElement: boolean;

  /** Proxy native element value so template refs (#ref.value) work */
  get value(): string {
    return this.el.nativeElement.value;
  }

  constructor() {
    const tag = this.el.nativeElement.tagName;
    this.isSelectElement = tag === 'SELECT';
    this.isTextareaElement = tag === 'TEXTAREA';
  }
}
