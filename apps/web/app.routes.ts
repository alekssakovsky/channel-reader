import { AdminComposer } from '@channel-reader/messaging/feature-compose';
import { ChannelReader } from '@channel-reader/messaging/feature-reader';
import { UiIconName } from '@channel-reader/ui-kit';
import type { WorkspaceConfig } from '@channel-reader/workspace-shell';

export const workspace: WorkspaceConfig = {
  brand: 'Channel reader',
  routes: [
    { id: 'reader', label: 'Reader', icon: UiIconName.Inbox, component: ChannelReader },
    { id: 'admin', label: 'Compose', icon: UiIconName.Pencil, component: AdminComposer },
  ],
};
