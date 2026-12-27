import { provideHttpClient } from '@angular/common/http';
import { bootstrapApplication } from '@angular/platform-browser';
import { WorkspaceShell, WORKSPACE_CONFIG } from '../../libs/frontend/workspace-shell';
import { workspace } from './app.routes';

bootstrapApplication(WorkspaceShell, {
  providers: [provideHttpClient(), { provide: WORKSPACE_CONFIG, useValue: workspace }],
}).catch(console.error);
