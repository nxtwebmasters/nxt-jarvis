import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';

export interface MemoryItem {
  id: string;
  category: 'SHORT_TERM' | 'LONG_TERM' | 'PROJECT' | 'OPERATIONAL_REF';
  content: string;
  source?: string;
  importance: number;
  externalRef?: string;
  createdAt: string;
  score?: number;
}

@Injectable({ providedIn: 'root' })
export class MemoryService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiBaseUrl}/memory`;

  private headers(): HttpHeaders {
    return new HttpHeaders({ Authorization: `Bearer ${localStorage.getItem('jarvis_access_token') || ''}` });
  }

  list(category?: string): Observable<{ success: boolean; data: { memories: MemoryItem[] } }> {
    const q = category ? `?category=${encodeURIComponent(category)}` : '';
    return this.http.get<{ success: boolean; data: { memories: MemoryItem[] } }>(`${this.base}${q}`, {
      headers: this.headers(),
    });
  }

  search(query: string): Observable<{ success: boolean; data: { mode: string; results: MemoryItem[] } }> {
    return this.http.get<{ success: boolean; data: { mode: string; results: MemoryItem[] } }>(
      `${this.base}/search?query=${encodeURIComponent(query)}`,
      { headers: this.headers() }
    );
  }

  create(payload: { category: string; content: string; importance: number }): Observable<unknown> {
    return this.http.post(this.base, payload, { headers: this.headers() });
  }

  update(id: string, content: string): Observable<unknown> {
    return this.http.patch(`${this.base}/${id}`, { content }, { headers: this.headers() });
  }

  remove(id: string): Observable<unknown> {
    return this.http.delete(`${this.base}/${id}`, { headers: this.headers() });
  }
}
