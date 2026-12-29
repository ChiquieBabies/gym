// Date, time and weather for the start screen.
// Time is always shown in Los Angeles time; weather is for El Segundo, CA (Open-Meteo, no key needed).
const TZ = 'America/Los_Angeles';
const URL_ = 'https://api.open-meteo.com/v1/forecast?latitude=33.9192&longitude=-118.4165'
  + '&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m'
  + '&daily=temperature_2m_max,temperature_2m_min'
  + '&temperature_unit=fahrenheit&wind_speed_unit=mph&timezone=America%2FLos_Angeles&forecast_days=1';
const KEY = 'gym.weather';

export const laDay = d => d.toLocaleDateString('en-US', { timeZone: TZ, weekday: 'long' });
export const laDate = d => d.toLocaleDateString('en-US', { timeZone: TZ, month: 'long', day: 'numeric', year: 'numeric' });
export const laTime = d => d.toLocaleTimeString('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit', second: '2-digit' }) + ' PT';

const CODES = {
  0: ['Clear', '☀️'], 1: ['Mostly clear', '🌤️'], 2: ['Partly cloudy', '⛅'], 3: ['Overcast', '☁️'],
  45: ['Fog', '🌫️'], 48: ['Fog', '🌫️'], 51: ['Light drizzle', '🌦️'], 53: ['Drizzle', '🌦️'], 55: ['Heavy drizzle', '🌧️'],
  61: ['Light rain', '🌦️'], 63: ['Rain', '🌧️'], 65: ['Heavy rain', '🌧️'], 80: ['Showers', '🌦️'], 81: ['Showers', '🌧️'],
  82: ['Heavy showers', '⛈️'], 95: ['Thunderstorm', '⛈️'], 96: ['Thunderstorm', '⛈️'], 99: ['Thunderstorm', '⛈️'],
};

export function cachedWeather() {
  try { return JSON.parse(localStorage.getItem(KEY)); } catch (e) { return null; }
}

export async function loadWeather() {
  const cached = cachedWeather();
  if (cached && Date.now() - cached.at < 15 * 60 * 1000) return cached;
  try {
    const r = await fetch(URL_, { cache: 'no-store' });
    if (!r.ok) throw new Error(r.status);
    const j = await r.json();
    const w = {
      at: Date.now(),
      temp: Math.round(j.current.temperature_2m),
      feels: Math.round(j.current.apparent_temperature),
      wind: Math.round(j.current.wind_speed_10m),
      code: j.current.weather_code,
      hi: Math.round(j.daily.temperature_2m_max[0]),
      lo: Math.round(j.daily.temperature_2m_min[0]),
    };
    localStorage.setItem(KEY, JSON.stringify(w));
    return w;
  } catch (e) {
    return cached ? { ...cached, stale: true } : null;
  }
}

export function weatherHTML(w) {
  if (!w) return '<p class="w-place">El Segundo</p><p class="w-muted">Loading weather…</p>';
  const [label, icon] = CODES[w.code] || ['', '🌡️'];
  return `
    <p class="w-place">El Segundo</p>
    <div class="w-main"><span class="w-icon">${icon}</span><span class="w-temp">${w.temp}°</span></div>
    <p class="w-desc">${label} · H ${w.hi}° L ${w.lo}°</p>
    <p class="w-muted">Feels like ${w.feels}° · Wind ${w.wind} mph${w.stale ? ' · offline, last update' : ''}</p>`;
}
