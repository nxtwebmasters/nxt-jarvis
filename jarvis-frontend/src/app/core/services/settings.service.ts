import { Injectable, computed, inject, signal } from '@angular/core';
import { ApiService } from './api.service';

export interface Settings {
  email: string;
  displayName: string;
  timezone: string;
  workdayStart: string;
  workdayEnd: string;
  workDays: string;
  dayStart: string;
  dayEnd: string;
  location: string | null;
  webLookups: boolean;
  /** Names and words the speech recogniser should expect. */
  vocabulary: string | null;
  /** The voice Jarvis speaks with; null for the standard one. */
  voice: string | null;
  defaultModel: string;
  voiceEnabled: boolean;
  quietHoursEnabled: boolean;
  quietHoursStart: string;
  quietHoursEnd: string;
}

@Injectable({ providedIn: 'root' })
export class SettingsService {
  private readonly api = inject(ApiService);
  readonly current = signal<Settings | null>(null);
  readonly timezone = computed(() => this.current()?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone);

  async load(): Promise<Settings> {
    const settings = await this.api.get<Settings>('/users/me/settings');
    this.current.set(settings);
    return settings;
  }

  async save(changes: Partial<Settings>): Promise<void> {
    this.current.set(await this.api.patch<Settings>('/users/me/settings', changes));
  }

  time(value: string): string {
    return this.format(value, { hour: 'numeric', minute: '2-digit' });
  }

  dateTime(value: string): string {
    return this.format(value, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  }

  /** "HH:mm" on the account's clock, for time inputs. */
  clock(value: string): string {
    return this.format(value, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  }

  /** The moment a wall-clock day and time happen in the account's timezone. */
  instant(day: string, clock: string): string {
    const wanted = Date.parse(`${day}T${clock}:00Z`);
    let guess = wanted;
    // Twice, because the first correction can cross a daylight-saving change.
    for (let i = 0; i < 2; i++) {
      const shown = new Intl.DateTimeFormat('sv-SE', {
        timeZone: this.timezone(),
        dateStyle: 'short',
        timeStyle: 'medium',
      }).format(guess);
      guess += wanted - Date.parse(`${shown.replace(' ', 'T')}Z`);
    }
    return new Date(guess).toISOString();
  }

  private format(value: string, options: Intl.DateTimeFormatOptions): string {
    return new Intl.DateTimeFormat('en-US', { ...options, timeZone: this.timezone() }).format(new Date(value));
  }
}
