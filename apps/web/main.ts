import { bootstrapApplication } from '@angular/platform-browser';
import { provideHttpClient } from '@angular/common/http';
import {
  afterNextRender,
  afterRenderEffect,
  effect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  Injector,
  signal,
  viewChild,
  type Signal,
  type WritableSignal,
} from '@angular/core';
import { DatePipe } from '@angular/common';
import { MessageType, type Channel } from '../../libs/shared/contracts';
import { AppearanceControls } from './appearance-controls';
import { UiLayoutActions } from '../../libs/frontend/layout/ui/layout-slots';
import { MessageImage } from './message-image';
import { UiLayout, type UiLayoutItem } from '../../libs/frontend/layout/ui/layout';
import { UiBadge, UiBadgeTone, UiBadgeVariant, UiButton, UiButtonSize, UiButtonVariant, UiCard, UiCardPadding, UiIconName } from '../../libs/frontend/ui-kit';
import { UiActionRow, UiMessageBubble } from '../../libs/frontend/ui';
import { AdminComposer } from './admin-composer';
import { ReaderStore } from './reader.store';

const ReaderPage = {
  Reader: 'reader',
  Admin: 'admin',
} as const;
type ReaderPage = (typeof ReaderPage)[keyof typeof ReaderPage];

@Component({
  selector: 'app-root', imports: [AppearanceControls, UiLayoutActions, DatePipe, MessageImage, UiLayout, UiBadge, UiButton, UiCard, UiActionRow, UiMessageBubble, AdminComposer], providers: [ReaderStore],
  changeDetection: ChangeDetectionStrategy.OnPush, templateUrl: './reader.html'
})
class Reader {
  protected readonly ReaderPage: typeof ReaderPage = ReaderPage;
  protected readonly MessageType: typeof MessageType = MessageType;
  protected readonly UiCardPadding: typeof UiCardPadding = UiCardPadding;
  protected readonly UiIconName: typeof UiIconName = UiIconName;
  protected readonly UiBadgeTone: typeof UiBadgeTone = UiBadgeTone;
  protected readonly UiBadgeVariant: typeof UiBadgeVariant = UiBadgeVariant;
  protected readonly UiButtonSize: typeof UiButtonSize = UiButtonSize;
  protected readonly UiButtonVariant: typeof UiButtonVariant = UiButtonVariant;
  protected readonly destinations: readonly UiLayoutItem[] = [
    { id: ReaderPage.Reader, label: 'Reader', icon: UiIconName.Inbox },
    { id: ReaderPage.Admin, label: 'Compose', icon: UiIconName.Pencil },
  ];
  protected readonly page: WritableSignal<ReaderPage> = signal(this.pageFromLocation());
  private readonly layout: Signal<UiLayout> = viewChild.required(UiLayout);
  private readonly injector: Injector = inject(Injector);

  protected readonly store: ReaderStore = inject(ReaderStore);
  protected readonly mobileFeed: WritableSignal<boolean> = signal(false);
  protected readonly active: Signal<Channel | undefined> = computed((): Channel | undefined =>
    this.store.channels()?.find((channel: Channel): boolean => channel.id === this.store.selected())
  );

  private readonly narrowScreen: MediaQueryList = window.matchMedia('(max-width: 680px)');
  private readonly compact: WritableSignal<boolean> = signal(this.narrowScreen.matches);
  private readonly pageVisible: WritableSignal<boolean> = signal(!document.hidden);

  constructor() {
    effect((): void => this.store.readerOpen.set(this.page() === ReaderPage.Reader));
    const listeners = new AbortController();
    const options: AddEventListenerOptions = { signal: listeners.signal };
    window.addEventListener('hashchange', this.onHashChange.bind(this), options);
    document.addEventListener('visibilitychange', this.onVisibilityChange.bind(this), options);
    this.narrowScreen.addEventListener('change', this.onResize.bind(this), options);
    inject(DestroyRef).onDestroy((): void => listeners.abort());
    afterRenderEffect((): void => {
      if (this.page() !== ReaderPage.Reader || !this.pageVisible() || (this.compact() && !this.mobileFeed())) return;
      const channel = this.store.selected();
      const messages = this.store.visible();
      if (channel !== null && messages?.length) this.store.markShown(channel, messages);
    });
  }
  private onVisibilityChange(): void {
    this.pageVisible.set(!document.hidden);
  }

  private onResize(): void {
    this.compact.set(this.narrowScreen.matches);
  }

  private onHashChange(): void {
    this.page.set(this.pageFromLocation());
    afterNextRender((): void => this.layout().resetContent(), { injector: this.injector });
  }

  private pageFromLocation(): ReaderPage {
    return window.location.hash.slice(1) === ReaderPage.Admin ? ReaderPage.Admin : ReaderPage.Reader;
  }

  protected navigate(id: string): void {
    if (id !== ReaderPage.Admin && id !== ReaderPage.Reader) return;
    this.page.set(id);
    window.location.hash = id;
  }

  protected open(id: number): void {
    this.store.select(id);
    this.mobileFeed.set(true);
  }
}
bootstrapApplication(Reader, { providers: [provideHttpClient()] }).catch(console.error);
