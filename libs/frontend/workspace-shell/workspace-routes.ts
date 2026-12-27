import { InjectionToken, type Type } from '@angular/core';
import type { UiLayoutItem } from '../layout';

export interface WorkspaceRoute extends UiLayoutItem {
  component: Type<unknown>;
}

export interface WorkspaceConfig {
  brand: string;
  routes: readonly [WorkspaceRoute, ...WorkspaceRoute[]];
}

export const WORKSPACE_CONFIG: InjectionToken<WorkspaceConfig> = new InjectionToken<WorkspaceConfig>('Workspace configuration');
