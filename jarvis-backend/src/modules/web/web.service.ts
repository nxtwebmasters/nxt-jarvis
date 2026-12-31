import net from 'net';
import { AppError } from '../../common/errors/app-error';
import { logger } from '../../infrastructure/logger/logger';
import { UsersService } from '../users/users.service';

// Node drops a connection attempt after 250 ms by default, which is too short for distant servers.
net.setDefaultAutoSelectFamilyAttemptTimeout(2_500);

const HEADERS = { 'User-Agent': 'jarvis-local-assistant/1.0' };

const WEATHER: Array<[number, string]> = [
  [0, 'clear'], [2, 'partly cloudy'], [3, 'cloudy'], [48, 'foggy'], [57, 'drizzle'], [67, 'rain'],
  [77, 'snow'], [82, 'rain showers'], [86, 'snow showers'], [99, 'thunderstorms'],
];
const describe = (code: number) => WEATHER.find(([max]) => code <= max)?.[1] ?? 'unknown';

async function getJson(url: string, params: Record<string, string>): Promise<any> {
  // These normally answer within a second, so a second try beats waiting longer on a stalled connection.
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const res = await fetch(`${url}?${new URLSearchParams(params)}`, { headers: HEADERS, signal: AbortSignal.timeout(3_500) });
      if (res.ok) return await res.json();
      logger.warn('Internet lookup refused', { host: new URL(url).host, status: res.status });
      break;
    } catch (err: any) {
      logger.warn('Internet lookup failed', { host: new URL(url).host, attempt, error: err?.cause?.code ?? err?.name });
    }
  }
  throw new AppError('INTERNET_UNAVAILABLE', 'I could not reach the internet to look that up. Check your connection and try again.', 503);
}

const COMMON = new Set('the a an of in on is are was were who what when where which how many much does did do to and for'.split(' '));

/** The few sentences that bear on the question. This computer reads about 100 words of context a second. */
export function bestSentences(question: string, articles: Article[], limit = 650): Article[] {
  const wanted = question.toLowerCase().match(/[\p{L}\d]+/gu)?.filter((w) => !COMMON.has(w)) ?? [];
  const recent = /\b(?:current|now|latest|present|president|minister|ceo|king|queen|captain|coach|governor|mayor)\b/i.test(question);
  const scored = articles.flatMap((article, rank) =>
    // An initial or a short abbreviation ("M. A.", "Gen.") does not end a sentence.
    article.text.split(/(?<=[^\s.]{4}[.!?])\s+(?=\p{Lu})/u).map((text, position) => {
      const has = text.toLowerCase();
      const score =
        wanted.filter((w) => has.includes(w)).length +
        (recent && /\b(?:current|incumbent|serving|since)\b/i.test(text) ? 2 : 0) +
        (position === 0 ? 1 : 0) - rank * 0.5;
      return { rank, position, text: text.slice(0, 350), score };
    })
  );
  let used = 0;
  const kept = scored
    .sort((a, b) => b.score - a.score || a.position - b.position)
    .filter((s) => used + s.text.length <= limit && (used += s.text.length))
    .sort((a, b) => a.rank - b.rank || a.position - b.position);
  return articles
    .map((article, rank) => ({ ...article, text: kept.filter((s) => s.rank === rank).map((s) => s.text).join(' ') }))
    .filter((a) => a.text);
}

export interface Article {
  title: string;
  text: string;
  url: string;
}

/**
 * The only code that contacts the internet on the user's behalf, and only while they have lookups turned on.
 * It sends the question or town name and nothing else: no memories, tasks or account details.
 */
export class WebService {
  static async isEnabled(userId: string): Promise<boolean> {
    return Boolean((await UsersService.getSettings(userId)).webLookups);
  }

  static async search(question: string): Promise<Article[]> {
    const query = question
      .replace(/^(?:please\s+)?(?:tell me (?:about\s+)?|do you know\s+|search (?:the (?:web|internet) )?(?:for )?|look up\s+|google\s+)/i, '')
      .replace(/^(?:who|what|when|where|which)(?:'s|\s+(?:is|are|was|were|did|does))?\s+(?:the\s+)?/i, '')
      .replace(/[?!.]+$/, '')
      .slice(0, 200);
    const data = await getJson('https://en.wikipedia.org/w/api.php', {
      action: 'query', format: 'json', generator: 'search', gsrsearch: query, gsrlimit: '3',
      prop: 'extracts', exintro: '1', explaintext: '1', exlimit: '3',
    });
    const pages = Object.values(data?.query?.pages ?? {}) as any[];
    const articles = pages
      .filter((p) => p.extract)
      .sort((a, b) => a.index - b.index)
      .map((p) => ({
        title: p.title,
        text: p.extract.replace(/\s+/g, ' ').slice(0, 5000),
        url: `https://en.wikipedia.org/wiki/${encodeURIComponent(p.title.replace(/ /g, '_'))}`,
      }));
    return bestSentences(question, articles);
  }

  static async weather(userId: string, dayOffset: number, place?: string) {
    const settings = await UsersService.getSettings(userId);
    if (!settings.webLookups) {
      throw new AppError('LOOKUPS_OFF', 'I need the internet for the weather. Turn on **Internet lookups** in **Settings** and enter your town.', 409);
    }
    const town = place ?? settings.location;
    if (!town) throw new AppError('NO_LOCATION', 'Which town are you in? Enter it in **Settings**, or ask "what\'s the weather in Lahore?".', 409);
    const found = await getJson('https://geocoding-api.open-meteo.com/v1/search', { name: town, count: '1' });
    const spot = found?.results?.[0];
    if (!spot) throw new AppError('NO_LOCATION', `I could not find a place called "${town}".`, 404);
    const data = await getJson('https://api.open-meteo.com/v1/forecast', {
      latitude: String(spot.latitude), longitude: String(spot.longitude), current: 'temperature_2m,weather_code',
      daily: 'temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code', timezone: 'auto', forecast_days: '7',
    });
    const d = data.daily;
    return {
      place: spot.name as string,
      day: d.time[dayOffset] as string,
      now: dayOffset === 0 ? { temperature: Math.round(data.current.temperature_2m), sky: describe(data.current.weather_code) } : null,
      high: Math.round(d.temperature_2m_max[dayOffset]),
      low: Math.round(d.temperature_2m_min[dayOffset]),
      rain: d.precipitation_probability_max[dayOffset] as number,
      sky: describe(d.weather_code[dayOffset]),
    };
  }
}
