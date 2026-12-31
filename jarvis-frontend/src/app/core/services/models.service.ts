import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';

export interface ModelRecommendation {
  name: string;
  profile: string;
  params: string;
  quantization: string;
  min_ram_gb: number;
  context_window: number;
  tool_calling: boolean;
  suitable: boolean;
  installed: boolean;
  reason: string;
}

export interface ModelsListResponse {
  success: boolean;
  data: {
    health: {
      status: 'up' | 'down' | 'degraded';
      ollamaStatus: 'up' | 'down';
      openjarvisSdkInstalled: boolean;
      installedModels: string[];
      error?: string;
    };
    models: Array<{ name: string; size?: number; modified_at?: string }>;
  };
}

export interface RecommendationsResponse {
  success: boolean;
  data: {
    hardware: {
      platform: string;
      cpu_count: number;
      total_ram_gb: number;
      gpu_acceleration: string;
    };
    recommendations: ModelRecommendation[];
  };
}

export interface RoutingConfigResponse {
  success: boolean;
  data: {
    profiles: Record<string, string>;
    operations: Record<string, string>;
  };
}

@Injectable({ providedIn: 'root' })
export class ModelsService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiBaseUrl}/models`;

  listModels(): Observable<ModelsListResponse> {
    return this.http.get<ModelsListResponse>(this.base);
  }

  getRecommendations(): Observable<RecommendationsResponse> {
    return this.http.get<RecommendationsResponse>(`${this.base}/recommendations`);
  }

  getRouting(): Observable<RoutingConfigResponse> {
    return this.http.get<RoutingConfigResponse>(`${this.base}/routing`);
  }

  pullModel(name: string): Observable<any> {
    return this.http.post(`${this.base}/pull`, { name, confirmed: true });
  }

  deleteModel(name: string): Observable<any> {
    return this.http.delete(`${this.base}/${encodeURIComponent(name)}`);
  }

  testInference(model?: string): Observable<any> {
    return this.http.post(`${this.base}/test`, { model });
  }
}
