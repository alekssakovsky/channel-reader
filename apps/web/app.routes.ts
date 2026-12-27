import { AdminComposer } from '../../libs/frontend/messaging/feature-compose';
import { ChannelReader } from '../../libs/frontend/messaging/feature-reader';
import { UiIconName } from '../../libs/frontend/ui-kit';
import type { WorkspaceConfig } from '../../libs/frontend/workspace-shell';

export const workspace: WorkspaceConfig = {
  brand: 'Channel reader',
  routes: [
    { id: 'reader', label: 'Reader', icon: UiIconName.Inbox, component: ChannelReader },
    { id: 'admin', label: 'Compose', icon: UiIconName.Pencil, component: AdminComposer },
  ],
};
