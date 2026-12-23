import {
  type InputSignal,
  type OutputEmitterRef,
  DestroyRef,
  Directive,
  ElementRef,
  afterNextRender,
  effect,
  inject,
  input,
  output,
} from '@angular/core';
import { OverlayScrollbars, type PartialOptions } from 'overlayscrollbars';

export const UiScrollAutoHide = {
  Scroll: 'scroll',
  Leave: 'leave',
  Move: 'move',
  Never: 'never',
} as const;
export type UiScrollAutoHide = (typeof UiScrollAutoHide)[keyof typeof UiScrollAutoHide];

/** Ось прокрутки области: вниз (по умолчанию), вбок или обе. */
export const UiScrollAxis = {
  Y: 'y',
  X: 'x',
  Both: 'both',
} as const;
export type UiScrollAxis = (typeof UiScrollAxis)[keyof typeof UiScrollAxis];

/**
 * Область с исчезающей полосой прокрутки (`overlayscrollbars`).
 *
 * Нативная полоса в Windows занимает ширину и торчит посреди интерфейса; эта
 * лежит поверх содержимого, появляется при прокрутке и через секунду покоя
 * прячется. Вид одинаков во всех браузерах — а значит, таблица не «дёргается»
 * по ширине от того, есть полоса или нет.
 *
 * ```html
 * <div uiScrollArea (scrolled)="onScroll($event)" style="max-height: 60vh">…</div>
 * <div uiScrollArea axis="x">…широкая матрица…</div>
 * ```
 *
 * Прокручивается не сам хост, а внутренний элемент библиотеки: тем, кому нужна
 * математика прокрутки (виртуальный список), директива отдаёт его через
 * {@link viewport}.
 *
 * Библиотека при подъёме переносит детей хоста в свою разметку. Паддинг хоста
 * она уносит во вьюпорт (содержимое остаётся с полями, полоса — у края хоста),
 * а фокус в перенесённом элементе сохраняет сама, гася события фокуса на время
 * переноса. Раскладку детей (flex-колонка, зазор) хост после переноса не задаёт —
 * её держит собственная обёртка внутри (например, в теле `UiModal`).
 */
@Directive({
  selector: '[uiScrollArea]',
  exportAs: 'uiScrollArea',
  host: {
    'data-overlayscrollbars-initialize': '',
    '(wheel)': 'onWheel($event)',
  },
})
export class UiScrollArea {
  /** Когда прятать полосу: `scroll` — через секунду после прокрутки, `never` — никогда. */
  readonly autoHide: InputSignal<UiScrollAutoHide> = input<UiScrollAutoHide>(UiScrollAutoHide.Scroll);

  /**
   * Ось прокрутки. По умолчанию едет только вертикаль, а вбок содержимое
   * обрезается: страница никогда не должна уезжать в сторону. `x` — лента
   * вбок (матрица прав шире экрана), `both` — обе оси.
   */
  readonly axis: InputSignal<UiScrollAxis> = input<UiScrollAxis>(UiScrollAxis.Y);

  /** Колесо мыши листает горизонтальную ленту; тачпад и жесты остаются нативными. */
  readonly wheelToHorizontal: InputSignal<boolean> = input(false);

  /** Прокрутили: отдаём `scrollTop` — по нему считается окно виртуального списка. */
  readonly scrolled: OutputEmitterRef<number> = output<number>();

  private readonly host: ElementRef<HTMLElement> = inject<ElementRef<HTMLElement>>(ElementRef);
  private instance: OverlayScrollbars | null = null;

  constructor() {
    afterNextRender((): void => {
      // В jsdom (тесты) нет ни ResizeObserver, ни измерений — библиотеке там делать
      // нечего, а прокрутка и так остаётся нативной: `viewport()` вернёт сам хост.
      if (typeof ResizeObserver === 'undefined') return;
      this.instance = OverlayScrollbars(
        this.host.nativeElement,
        this.options(),
        {
          scroll: (instance: OverlayScrollbars): void =>
            this.scrolled.emit(instance.elements().viewport.scrollTop),
        },
      );
      // Keyboard scrolling belongs to the actual viewport, not its wrapper.
      const host = this.host.nativeElement;
      if (host.hasAttribute('tabindex')) {
        const viewport = this.instance.elements().viewport;
        viewport.tabIndex = host.tabIndex;
      }
    });

    /* Входы живые: ось или режим скрытия могут поменяться после первого кадра
       (компонент кита с настраиваемой полосой), и молча проигнорированный вход —
       ловушка для того, кто им воспользуется. До подъёма библиотеки эффект
       ничего не делает: опции она получит при создании. */
    effect((): void => {
      const options = this.options();
      this.instance?.options(options);
    });

    inject(DestroyRef).onDestroy((): void => {
      this.instance?.destroy();
      /* Ссылку обнуляем: иначе `viewport()` продолжал бы отдавать элемент
         разобранной библиотеки, а сам её экземпляр висел бы в памяти. */
      this.instance = null;
    });
  }

  /**
   * Элемент, который на самом деле прокручивается. До инициализации библиотеки —
   * сам хост: значения `scrollTop`/`clientHeight` у него уже осмысленные.
   */
  viewport(): HTMLElement {
    return this.instance?.elements().viewport ?? this.host.nativeElement;
  }

  protected onWheel(event: WheelEvent): void {
    if (
      !this.wheelToHorizontal() ||
      this.axis() !== UiScrollAxis.X ||
      event.defaultPrevented ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      event.deltaX !== 0 ||
      !event.deltaY
    )
      return;
    const viewport = this.viewport();
    const max = Math.max(0, viewport.scrollWidth - viewport.clientWidth);
    if (!max) return;
    const unit =
      event.deltaMode === WheelEvent.DOM_DELTA_PAGE
        ? viewport.clientWidth
        : event.deltaMode === WheelEvent.DOM_DELTA_LINE
          ? 16
          : 1;
    const next = Math.min(
      max,
      Math.max(0, viewport.scrollLeft + event.deltaY * unit),
    );
    // На краю ленты колесо снова доступно внешней области прокрутки.
    if (next === viewport.scrollLeft) return;
    event.preventDefault();
    viewport.scrollLeft = next;
  }

  /** Настройки библиотеки из входов; отдельно — чтобы соответствие оси проверялось тестом. */
  protected options(): PartialOptions {
    const axis = this.axis();
    return {
      scrollbars: {
        autoHide: this.autoHide(),
        autoHideDelay: 900,
        clickScroll: true,
        dragScroll: true,
      },
      overflow: {
        x: axis === UiScrollAxis.Y ? 'hidden' : 'scroll',
        y: axis === UiScrollAxis.X ? 'hidden' : 'scroll',
      },
    };
  }
}
