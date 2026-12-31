import { Routes } from '@angular/router';
import { signedInGuard } from './core/auth.guards';

export const routes: Routes = [
  { path: 'login', loadComponent: () => import('./features/auth/login.component').then((m) => m.LoginComponent) },
  {
    path: '',
    canActivateChild: [signedInGuard],
    children: [
      { path: '', redirectTo: 'dashboard', pathMatch: 'full' },
      { path: 'dashboard', loadComponent: () => import('./features/dashboard/dashboard.component').then((m) => m.DashboardComponent) },
      { path: 'chat', loadComponent: () => import('./features/chat/chat.component').then((m) => m.ChatComponent) },
      { path: 'voice', loadComponent: () => import('./features/voice/voice.component').then((m) => m.VoiceComponent) },
      { path: 'home', loadComponent: () => import('./features/home/home.component').then((m) => m.HomeComponent) },
      { path: 'planner', loadComponent: () => import('./features/planner/planner.component').then((m) => m.PlannerComponent) },
      { path: 'automations', loadComponent: () => import('./features/automations/automations.component').then((m) => m.AutomationsComponent) },
      { path: 'agents', loadComponent: () => import('./features/agents/agents.component').then((m) => m.AgentsComponent) },
      { path: 'leaddesk', loadComponent: () => import('./features/leaddesk/leaddesk.component').then((m) => m.LeadDeskComponent) },
      { path: 'memory', loadComponent: () => import('./features/memory/memory.component').then((m) => m.MemoryComponent) },
      { path: 'models', loadComponent: () => import('./features/models/models.component').then((m) => m.ModelsComponent) },
      { path: 'settings', loadComponent: () => import('./features/settings/settings.component').then((m) => m.SettingsComponent) },
    ],
  },
  { path: '**', redirectTo: 'dashboard' },
];
