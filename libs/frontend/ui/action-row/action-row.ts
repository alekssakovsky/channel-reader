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

@Component({
  selector: 'ui-action-row',
  imports: [NgTemplateOutlet, UiIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './action-row.scss',
  template: `
    <ng-template #content>
      <ng-content select="[leading]" />
      @if (icon(); as name) {
        <ui-icon [name]="name" [size]="20" />
      }
      <span class="action-row__copy"
        ><span class="action-row__title">{{ title() }}</span>
        @if (subtitle()) {
          <small class="action-row__subtitle">{{ subtitle() }}</small>
        }
      </span>
      <ng-content select="[trailing]" />
      @if (trailingIcon(); as name) {
        <ui-icon [name]="name" [size]="18" />
      }
    </ng-template>
    @if (href() && !disabled()) {
      <a class="action-row" [href]="href()" [attr.aria-current]="current() || null" (click)="activated.emit()"
        ><ng-container [ngTemplateOutlet]="content"
      /></a>
    } @else {
      <button
        class="action-row"
        type="button"
        [attr.aria-current]="current() || null"
        [disabled]="disabled()"
        (click)="activated.emit()"
      >
        <ng-container [ngTemplateOutlet]="content" />
      </button>
    }
  `,
})
export class UiActionRow {
  readonly title: InputSignal<string> = input.required<string>();
  readonly subtitle: InputSignal<string> = input('');
  readonly icon: InputSignal<UiIconName | null> = input<UiIconName | null>(null);
  readonly trailingIcon: InputSignal<UiIconName | null> = input<UiIconName | null>(UiIconName.ChevronRight);
  readonly current: InputSignalWithTransform<boolean, unknown> = input(false, { transform: booleanAttribute });
  readonly href: InputSignal<string | null> = input<string | null>(null);
  readonly disabled: InputSignalWithTransform<boolean, unknown> = input(false, { transform: booleanAttribute });
  readonly activated: OutputEmitterRef<void> = output<void>();
}
