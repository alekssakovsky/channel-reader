import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  Injector,
  signal,
  viewChild,
  type Signal,
  type WritableSignal,
} from '@angular/core';
import { NgComponentOutlet } from '@angular/common';
import { AppearanceControls } from '@channel-reader/appearance';
import { UiLayout, UiLayoutActions } from '@channel-reader/layout';
import { WORKSPACE_CONFIG, type WorkspaceConfig, type WorkspaceRoute } from './workspace-routes';

@Component({
  selector: 'app-root',
  imports: [UiLayout, UiLayoutActions, AppearanceControls, NgComponentOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './workspace-shell.html',
})
export class WorkspaceShell {
  protected readonly config: WorkspaceConfig = inject(WORKSPACE_CONFIG);
  protected readonly page: WritableSignal<WorkspaceRoute> = signal(this.pageFromLocation());
  private readonly layout: Signal<UiLayout> = viewChild.required(UiLayout);
  private readonly injector: Injector = inject(Injector);

  constructor() {
    const listeners = new AbortController();
    window.addEventListener('hashchange', this.onHashChange.bind(this), { signal: listeners.signal });
    inject(DestroyRef).onDestroy((): void => listeners.abort());
  }

  protected navigate(id: string): void {
    const route = this.config.routes.find((item: WorkspaceRoute): boolean => item.id === id);
    if (!route) return;
    this.page.set(route);
    window.location.hash = route.id;
  }

  private onHashChange(): void {
    this.page.set(this.pageFromLocation());
    afterNextRender((): void => this.layout().resetContent(), { injector: this.injector });
  }

  private pageFromLocation(): WorkspaceRoute {
    const id = window.location.hash.slice(1);
    return this.config.routes.find((route: WorkspaceRoute): boolean => route.id === id) ?? this.config.routes[0];
  }
}
