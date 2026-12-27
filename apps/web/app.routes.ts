import type { Routes } from '@angular/router';
import { AdminComposer } from '@channel-reader/messaging/feature-compose';
import { ChannelReader } from '@channel-reader/messaging/feature-reader';
import { UiIconName } from '@channel-reader/ui-kit';
import { NotFoundPage, WorkspaceTransitions } from '@channel-reader/workspace-shell';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'reader' },
  { path: 'reader', title: 'Reader', canActivate: [WorkspaceTransitions], component: ChannelReader, data: { navIcon: UiIconName.Inbox } },
  { path: 'reader/:id', title: 'Reader', canActivate: [WorkspaceTransitions], component: ChannelReader },
  { path: 'admin', title: 'Compose', canActivate: [WorkspaceTransitions], component: AdminComposer, data: { navIcon: UiIconName.Pencil } },
  { path: '**', title: 'Page not found', canActivate: [WorkspaceTransitions], component: NotFoundPage },
];
