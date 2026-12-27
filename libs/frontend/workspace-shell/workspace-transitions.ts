import { afterNextRender, DOCUMENT, ErrorHandler, inject, Injectable, Injector } from '@angular/core';
import {
  NavigationCancel, NavigationEnd, NavigationError, Router, type ActivatedRouteSnapshot, type CanActivate,
} from '@angular/router';
import { filter, firstValueFrom } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class WorkspaceTransitions implements CanActivate {
  private readonly router: Router = inject(Router);
  private readonly document: Document = inject(DOCUMENT);
  private readonly injector: Injector = inject(Injector);
  private readonly errors: ErrorHandler = inject(ErrorHandler);
  private active: boolean = false;

  canActivate(destination: ActivatedRouteSnapshot): boolean | Promise<boolean> {
    const navigation = this.router.currentNavigation();
    const target = navigation?.finalUrl;
    if (!navigation?.previousNavigation || !target || this.active || this.document.hidden ||
        !this.document.startViewTransition) {
      return true;
    }
    // Reader resolves its desktop channel and missing-channel URL within the same visit.
    if (navigation.trigger === 'imperative' && navigation.extras.replaceUrl) return true;
    // A channel change updates the Reader's feed within the same workspace screen.
    if (this.router.routerState.snapshot.root.firstChild?.component === destination.component) return true;

    const settled = firstValueFrom(this.router.events.pipe(filter(
      (event): event is NavigationEnd | NavigationCancel | NavigationError =>
        (event instanceof NavigationEnd || event instanceof NavigationCancel || event instanceof NavigationError) &&
        event.id === navigation.id,
    )));
    // Release the router once the browser captures the old page, then capture the rendered destination.
    this.active = true;
    return new Promise<boolean>(resume => {
      const transition = this.document.startViewTransition(async (): Promise<void> => {
        resume(true);
        if ((await settled) instanceof NavigationEnd) {
          await new Promise<void>(resolve => afterNextRender(resolve, { injector: this.injector }));
          this.document.documentElement.classList.add('reader-page-enter');
        }
      });
      // A browser can discard its snapshot if the tab becomes hidden during capture.
      void transition.ready.catch((error: unknown): void => {
        if (!(error instanceof DOMException && error.name === 'AbortError')) this.errors.handleError(error);
      });
      void transition.finished.finally((): void => {
        this.document.documentElement.classList.remove('reader-page-enter');
        this.active = false;
      });
    });
  }
}
