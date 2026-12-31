import { Component } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    <div class="min-h-screen bg-jarvis-bg text-slate-100 flex">
      <!-- Sidebar -->
      <aside class="w-64 bg-jarvis-surface border-r border-jarvis-border flex flex-col justify-between hidden md:flex">
        <div>
          <div class="px-6 py-5 border-b border-jarvis-border flex items-center gap-3">
            <div class="h-9 w-9 rounded-lg bg-sky-500/20 border border-sky-400/40 flex items-center justify-center text-sky-400 font-bold">
              J
            </div>
            <div>
              <div class="font-semibold tracking-wide text-white">JARVIS</div>
              <div class="text-xs text-slate-400">Personal AI OS</div>
            </div>
          </div>
          <nav class="p-4 space-y-1 text-sm">
            <a
              routerLink="/dashboard"
              routerLinkActive="bg-sky-500/15 text-sky-300 border-sky-500/30"
              class="flex items-center gap-3 px-3 py-2.5 rounded-lg border border-transparent text-slate-300 hover:bg-slate-800/60 transition"
            >
              <span>Dashboard</span>
            </a>
            <a
              routerLink="/chat"
              routerLinkActive="bg-sky-500/15 text-sky-300 border-sky-500/30"
              class="flex items-center gap-3 px-3 py-2.5 rounded-lg border border-transparent text-slate-300 hover:bg-slate-800/60 transition"
            >
              <span>Chat with Jarvis</span>
            </a>
            <a
              routerLink="/planner"
              routerLinkActive="bg-sky-500/15 text-sky-300 border-sky-500/30"
              class="flex items-center gap-3 px-3 py-2.5 rounded-lg border border-transparent text-slate-300 hover:bg-slate-800/60 transition"
            >
              <span>Planner</span>
            </a>
            <a
              routerLink="/voice"
              routerLinkActive="bg-sky-500/15 text-sky-300 border-sky-500/30"
              class="flex items-center gap-3 px-3 py-2.5 rounded-lg border border-transparent text-slate-300 hover:bg-slate-800/60 transition"
            >
              <span>Voice</span>
            </a>
            <a
              routerLink="/agents"
              routerLinkActive="bg-sky-500/15 text-sky-300 border-sky-500/30"
              class="flex items-center gap-3 px-3 py-2.5 rounded-lg border border-transparent text-slate-300 hover:bg-slate-800/60 transition"
            >
              <span>AI Agents</span>
            </a>
            <a
              routerLink="/leaddesk"
              routerLinkActive="bg-sky-500/15 text-sky-300 border-sky-500/30"
              class="flex items-center gap-3 px-3 py-2.5 rounded-lg border border-transparent text-slate-300 hover:bg-slate-800/60 transition"
            >
              <span>LeadDesk</span>
            </a>
            <a
              routerLink="/memory"
              routerLinkActive="bg-sky-500/15 text-sky-300 border-sky-500/30"
              class="flex items-center gap-3 px-3 py-2.5 rounded-lg border border-transparent text-slate-300 hover:bg-slate-800/60 transition"
            >
              <span>Memory</span>
            </a>
            <a
              routerLink="/models"
              routerLinkActive="bg-sky-500/15 text-sky-300 border-sky-500/30"
              class="flex items-center gap-3 px-3 py-2.5 rounded-lg border border-transparent text-slate-300 hover:bg-slate-800/60 transition"
            >
              <span>AI Models</span>
            </a>
            <a
              routerLink="/login"
              routerLinkActive="bg-sky-500/15 text-sky-300 border-sky-500/30"
              class="flex items-center gap-3 px-3 py-2.5 rounded-lg border border-transparent text-slate-300 hover:bg-slate-800/60 transition"
            >
              <span>Account / Sign In</span>
            </a>
          </nav>
        </div>
        <div class="p-4 border-t border-jarvis-border text-xs text-slate-500">
          Local-First &bull; OpenJarvis + Ollama
        </div>
      </aside>

      <!-- Main Content -->
      <div class="flex-1 flex flex-col min-w-0">
        <header class="h-16 bg-jarvis-surface/80 backdrop-blur border-b border-jarvis-border px-6 flex items-center justify-between">
          <div class="flex items-center gap-3">
            <span class="text-sm font-medium text-slate-300">Central Intelligence Workspace</span>
          </div>
          <div class="flex items-center gap-3 text-xs">
            <span class="px-2.5 py-1 rounded-full bg-sky-500/10 text-sky-300 border border-sky-500/20">
              LeadDesk: System of Record
            </span>
          </div>
        </header>
        <main class="flex-1 p-6 overflow-y-auto">
          <router-outlet></router-outlet>
        </main>
      </div>
    </div>
  `,
})
export class AppComponent {}
