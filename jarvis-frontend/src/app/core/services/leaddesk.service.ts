import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';

@Injectable({ providedIn: 'root' })
export class LeadDeskUiService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiBaseUrl}/integrations/leaddesk`;

  private headers(): HttpHeaders {
    return new HttpHeaders({ Authorization: `Bearer ${localStorage.getItem('jarvis_access_token') || ''}` });
  }

  getStatus(): Observable<any> {
    return this.http.get(`${this.base}/status`, { headers: this.headers() });
  }

  saveConfig(payload: { apiUrl?: string; extensionToken: string; orgId?: string }): Observable<any> {
    return this.http.put(`${this.base}/config`, payload, { headers: this.headers() });
  }

  listTasks(): Observable<any> {
    return this.http.get(`${this.base}/tasks`, { headers: this.headers() });
  }

  createTask(payload: { title: string; priority: string; status?: string }): Observable<any> {
    return this.http.post(`${this.base}/tasks`, payload, { headers: this.headers() });
  }

  listFollowUps(): Observable<any> {
    return this.http.get(`${this.base}/followups`, { headers: this.headers() });
  }
}
