import {
  type InputSignal,
  type InputSignalWithTransform,
  type Signal,
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  numberAttribute,
} from '@angular/core';
import type { SVGProps } from 'lucide';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { UI_ICONS, UiIconName } from './icons';

/**
 * Иконка из курируемого lucide-набора (icons.ts).
 * <ui-icon name="inbox" [size]="18" /> — цвет наследуется через currentColor.
 */
@Component({
  selector: 'ui-icon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[style.width.px]': 'size()',
    '[style.height.px]': 'size()',
    'aria-hidden': 'true',
  },
  styles: `
    :host {
      display: inline-flex;
      flex: none;
    }
    .ui-icon__content {
      display: contents;
    }
    :host ::ng-deep svg {
      width: 100%;
      height: 100%;
    }
  `,
  template: `<span class="ui-icon__content" [innerHTML]="svg()"></span>`,
})
export class UiIcon {
  private readonly sanitizer: DomSanitizer = inject(DomSanitizer);

  readonly name: InputSignal<UiIconName> = input.required<UiIconName>();
  /* numberAttribute: значения принудительно числовые — строка в strokeWidth ушла бы
     в bypassSecurityTrustHtml и открыла атрибут-инъекцию */
  /** null delegates dimensions to the consuming UI-kit component's stylesheet. */
  readonly size: InputSignalWithTransform<number | null, unknown> = input<number | null, unknown>(18, {
    transform: (value: unknown): number | null => (value === null ? null : numberAttribute(value)),
  });
  readonly strokeWidth: InputSignalWithTransform<number, unknown> = input(2, { transform: numberAttribute });

  protected readonly svg: Signal<SafeHtml> = computed<SafeHtml>((): SafeHtml => {
    const nodes = UI_ICONS[this.name()];
    const inner = nodes
      .map(([tag, attrs]: [tag: string, attrs: SVGProps]): string => {
        const a = Object.entries(attrs)
          .map(([k, v]: [string, string | number | undefined]): string => `${k}="${v}"`)
          .join(' ');
        return `<${tag} ${a}/>`;
      })
      .join('');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${this.strokeWidth()}" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
    // Данные статические из нашего же пакета lucide — безопасны по построению.
    return this.sanitizer.bypassSecurityTrustHtml(svg);
  });
}
