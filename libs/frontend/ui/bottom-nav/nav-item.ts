import {
  type InputSignal,
  type InputSignalWithTransform,
  type OutputEmitterRef,
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { UiIcon, UiIconName } from '@channel-reader/ui-kit';

export interface UiNavItemData {
  id: string;
  label: string;
  icon: UiIconName;
  href?: string;
  disabled?: boolean;
}

export const UiNavOrientation = {
  Vertical: 'vertical',
  Horizontal: 'horizontal',
} as const;
export type UiNavOrientation = (typeof UiNavOrientation)[keyof typeof UiNavOrientation];

@Component({
  selector: 'ui-nav-item',
  imports: [NgTemplateOutlet, UiIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './nav-item.scss',
  template: `
    <ng-template #content
      ><ui-icon [name]="icon()" [size]="orientation() === UiNavOrientation.Horizontal ? 22 : 18" /><span>{{
        label()
      }}</span></ng-template
    >
    @if (href() && !disabled()) {
      <a
        class="nav-item"
        [href]="href()"
        [class.nav-item--active]="active()"
        [class.nav-item--horizontal]="orientation() === UiNavOrientation.Horizontal"
        [attr.aria-current]="active() ? 'page' : null"
        (click)="activated.emit()"
        ><ng-container [ngTemplateOutlet]="content"
      /></a>
    } @else {
      <button
        class="nav-item"
        type="button"
        [class.nav-item--active]="active()"
        [class.nav-item--horizontal]="orientation() === UiNavOrientation.Horizontal"
        [disabled]="disabled()"
        [attr.aria-current]="active() ? 'page' : null"
        (click)="activated.emit()"
      >
        <ng-container [ngTemplateOutlet]="content" />
      </button>
    }
  `,
})
export class UiNavItem {
  protected readonly UiNavOrientation: typeof UiNavOrientation = UiNavOrientation;
  readonly label: InputSignal<string> = input.required<string>();
  readonly icon: InputSignal<UiIconName> = input.required<UiIconName>();
  readonly href: InputSignal<string | null> = input<string | null>(null);
  readonly active: InputSignalWithTransform<boolean, unknown> = input(false, { transform: booleanAttribute });
  readonly orientation: InputSignal<UiNavOrientation> = input<UiNavOrientation>(UiNavOrientation.Vertical);
  readonly disabled: InputSignalWithTransform<boolean, unknown> = input(false, { transform: booleanAttribute });
  readonly activated: OutputEmitterRef<void> = output<void>();
}
