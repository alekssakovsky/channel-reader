import {
  type InputSignal,
  type OutputEmitterRef,
  type Signal,
  ChangeDetectionStrategy,
  Component,
  contentChild,
  input,
  output,
  viewChild,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { UiScrollArea } from '@channel-reader/ui-kit';
import {
  UiBottomNav,
  UiNavItem,
  UiNavOrientation,
  type UiNavItemData,
} from '@channel-reader/ui';
import { UiLayoutActions } from './layout-slots';

export const UiLayoutWidth = {
  Comfortable: 'comfortable',
  Full: 'full',
} as const;
export type UiLayoutWidth = (typeof UiLayoutWidth)[keyof typeof UiLayoutWidth];
/** Navigation stays controlled by the consumer; the UI has no routing dependency. */
export type UiLayoutItem = Omit<UiNavItemData, 'href'>;
let nextLayoutId = 0;

@Component({
  selector: 'ui-layout',
  imports: [
    NgTemplateOutlet,
    UiScrollArea,
    UiBottomNav,
    UiNavItem,
  ],
  templateUrl: './layout.html',
  styleUrl: './layout.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UiLayout {
  protected readonly UiNavOrientation: typeof UiNavOrientation = UiNavOrientation;
  protected readonly UiLayoutWidth: typeof UiLayoutWidth = UiLayoutWidth;
  readonly title: InputSignal<string> = input.required<string>();
  readonly subtitle: InputSignal<string> = input('');
  readonly brand: InputSignal<string> = input.required<string>();
  readonly items: InputSignal<readonly UiLayoutItem[]> = input<readonly UiLayoutItem[]>([]);
  readonly activeItem: InputSignal<string> = input('');
  readonly contentWidth: InputSignal<UiLayoutWidth> = input<UiLayoutWidth>(UiLayoutWidth.Comfortable);
  /** The routed page provides its own header and scrolling content. */
  readonly viewportPage: InputSignal<boolean> = input(false);
  readonly navigationLabel: InputSignal<string> = input('Основная навигация');
  readonly itemSelected: OutputEmitterRef<string> = output<string>();

  protected readonly actions: Signal<UiLayoutActions | undefined> = contentChild(UiLayoutActions);
  protected readonly contentId: string = 'ui-layout-content-' + ++nextLayoutId;
  private readonly contentArea: Signal<UiScrollArea> =
    viewChild.required<UiScrollArea>('contentArea');

  protected selectItem(id: string): void {
    const item = this.items().find((item: UiLayoutItem): boolean => item.id === id);
    if (!item || item.disabled) return;
    this.itemSelected.emit(id);
  }

  protected skipToContent(event: Event): void {
    event.preventDefault();
    this.focusContent();
  }

  /** Called by a routing consumer after the new page has rendered. */
  resetContent(): void {
    const viewport = this.contentArea().viewport();
    viewport.scrollLeft = 0;
    viewport.scrollTop = 0;
    this.focusContent();
  }

  private focusContent(): void {
    const viewport = this.contentArea().viewport();
    viewport.tabIndex = -1;
    viewport.focus({ preventScroll: true });
  }
}
