import type { Routes } from '@angular/router';
import { AdminComposer } from '@channel-reader/messaging/feature-compose';
import { ChannelReader } from '@channel-reader/messaging/feature-reader';
import { UiIconName } from '@channel-reader/ui-kit';
import { NotFoundPage, WorkspaceShell } from '@channel-reader/workspace-shell';

export const routes: Routes = [
  {
    path: '',
    component: WorkspaceShell,
    data: { brand: 'Channel reader' },
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'reader' },
      { path: 'reader', title: 'Reader', component: ChannelReader, data: { navIcon: UiIconName.Inbox } },
      { path: 'reader/:id', title: 'Reader', component: ChannelReader },
      { path: 'admin', title: 'Compose', component: AdminComposer, data: { navIcon: UiIconName.Pencil } },
      { path: '**', title: 'Page not found', component: NotFoundPage },
    ],
  },
];
