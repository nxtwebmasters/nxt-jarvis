import { Routes } from '@angular/router';
import { DashboardComponent } from './features/dashboard/dashboard.component';
import { LoginComponent } from './features/auth/login.component';
import { ModelsComponent } from './features/models/models.component';
import { ChatComponent } from './features/chat/chat.component';
import { MemoryComponent } from './features/memory/memory.component';
import { LeadDeskComponent } from './features/leaddesk/leaddesk.component';
import { PlannerComponent } from './features/planner/planner.component';
import { VoiceComponent } from './features/voice/voice.component';
import { AgentsComponent } from './features/agents/agents.component';

export const routes: Routes = [
  { path: '', redirectTo: 'dashboard', pathMatch: 'full' },
  { path: 'dashboard', component: DashboardComponent },
  { path: 'chat', component: ChatComponent },
  { path: 'voice', component: VoiceComponent },
  { path: 'planner', component: PlannerComponent },
  { path: 'agents', component: AgentsComponent },
  { path: 'leaddesk', component: LeadDeskComponent },
  { path: 'memory', component: MemoryComponent },
  { path: 'models', component: ModelsComponent },
  { path: 'login', component: LoginComponent },
  { path: '**', redirectTo: 'dashboard' },
];
