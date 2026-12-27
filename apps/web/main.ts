import { provideHttpClient } from '@angular/common/http';
import { bootstrapApplication } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { WorkspaceShell } from '@channel-reader/workspace-shell';
import { routes } from './app.routes';

bootstrapApplication(WorkspaceShell, {
  providers: [provideHttpClient(), provideRouter(routes)],
}).catch(console.error);
