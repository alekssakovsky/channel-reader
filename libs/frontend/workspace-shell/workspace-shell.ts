import { afterNextRender, ChangeDetectionStrategy, Component, inject, Injector, viewChild, type Signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, type ActivatedRouteSnapshot, NavigationEnd, type Route, Router, RouterOutlet } from '@angular/router';
import { filter, map, tap } from 'rxjs';
import { UiLayout, type UiLayoutItem } from '@channel-reader/layout';

@Component({
  selector: 'app-root',
  styleUrl: './workspace-shell.scss',
  imports: [UiLayout, RouterOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './workspace-shell.html',
})
export class WorkspaceShell {
  private readonly router: Router = inject(Router);
  private readonly route: ActivatedRoute = inject(ActivatedRoute);
  protected readonly brand: string = 'Channel reader';
  protected readonly items: readonly UiLayoutItem[] = this.router.config.flatMap(
    (route: Route): UiLayoutItem[] => route.path && typeof route.title === 'string' && route.data?.['navIcon']
      ? [{ id: route.path, label: route.title, icon: route.data['navIcon'] }]
      : [],
  );
  private readonly injector: Injector = inject(Injector);
  private readonly layout: Signal<UiLayout> = viewChild.required(UiLayout);
  protected readonly page: Signal<ActivatedRouteSnapshot | null> = toSignal(
    this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      tap((event: NavigationEnd): void => {
        if (event.id > 1) afterNextRender((): void => this.layout().resetContent(), { injector: this.injector });
      }),
      map((): ActivatedRouteSnapshot | null => this.route.firstChild?.snapshot ?? null),
    ),
    { initialValue: null },
  );

  protected navigate(id: string): void {
    void this.router.navigate(['/', id]);
  }
}
