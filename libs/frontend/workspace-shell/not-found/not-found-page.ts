import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { UiCard } from '@channel-reader/ui-kit';

@Component({
  selector: 'app-not-found',
  imports: [UiCard, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './not-found-page.scss',
  template: `
    <ui-card>
      <h2>404 · Page not found</h2>
      <p>There’s no page at this address.</p>
      <a routerLink="/reader">Back to Reader</a>
    </ui-card>
  `,
})
export class NotFoundPage {}
