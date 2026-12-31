import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';

export interface DependencyHealth {
  status: 'up' | 'down' | 'degraded';
  latencyMs?: number;
  details?: Record<string, unknown>;
}

export interface SystemHealthResponse {
  success: boolean;
  data: {
    status: 'ok' | 'degraded';
    service: string;
    timestamp: string;
    uptimeSeconds: number;
    system: {
      platform: string;
      arch: string;
      cpuCount: number;
      totalMemoryMb: number;
      freeMemoryMb: number;
    };
    dependencies: {
      database: DependencyHealth;
      aiService: DependencyHealth;
      ollama: DependencyHealth;
      leadDesk: DependencyHealth;
    };
  };
}

@Injectable({ providedIn: 'root' })
export class HealthService {
  private readonly http = inject(HttpClient);

  getSystemHealth(): Observable<SystemHealthResponse> {
    return this.http.get<SystemHealthResponse>(`${environment.apiBaseUrl}/system/health`);
  }
}
