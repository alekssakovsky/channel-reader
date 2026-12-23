import {
  type InputSignal,
  type OutputEmitterRef,
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';
import { UiNavItem, UiNavItemData } from './nav-item';

@Component({
  selector: 'ui-bottom-nav',
  imports: [UiNavItem],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './bottom-nav.scss',
  template: `<nav class="bottom-nav" [attr.aria-label]="ariaLabel()">
    <div class="bottom-nav__pill">
      @for (item of items(); track item.id) {
        <ui-nav-item
          [label]="item.label"
          [icon]="item.icon"
          [href]="item.href ?? null"
          [active]="active() === item.id"
          [disabled]="item.disabled ?? false"
          (activated)="itemSelected.emit(item.id)"
        />
      }
      <ng-content />
    </div>
  </nav>`,
})
export class UiBottomNav {
  readonly ariaLabel: InputSignal<string> = input('Основная навигация');
  readonly items: InputSignal<readonly UiNavItemData[]> = input<readonly UiNavItemData[]>([]);
  readonly active: InputSignal<string> = input('');
  readonly itemSelected: OutputEmitterRef<string> = output<string>();
}
