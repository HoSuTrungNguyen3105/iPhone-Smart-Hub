/**
 * Widget thời tiết — gọi Open-Meteo (miễn phí, không cần API key).
 *
 * Đây là lời gọi mạng duy nhất của Phase 1. Nếu mất mạng hoặc bị chặn, widget
 * hiển thị trạng thái "không có dữ liệu" thay vì số liệu bịa.
 */
const CACHE_KEY = 'smart-hub.weather.v1';
const CACHE_TTL = 15 * 60 * 1000;

const CODES = {
  0: ['Trời quang', 'sun'],
  1: ['Ít mây', 'sun'],
  2: ['Có mây', 'cloud'],
  3: ['Nhiều mây', 'cloud'],
  45: ['Sương mù', 'cloud'],
  48: ['Sương mù đóng băng', 'cloud'],
  51: ['Mưa phùn nhẹ', 'cloud'],
  53: ['Mưa phùn', 'cloud'],
  55: ['Mưa phùn dày', 'cloud'],
  61: ['Mưa nhẹ', 'cloud'],
  63: ['Mưa vừa', 'cloud'],
  65: ['Mưa to', 'cloud'],
  71: ['Tuyết nhẹ', 'cloud'],
  73: ['Tuyết vừa', 'cloud'],
  75: ['Tuyết dày', 'cloud'],
  80: ['Mưa rào nhẹ', 'cloud'],
  81: ['Mưa rào', 'cloud'],
  82: ['Mưa rào mạnh', 'cloud'],
  95: ['Dông', 'cloud'],
  96: ['Dông kèm mưa đá', 'cloud'],
  99: ['Dông mạnh kèm mưa đá', 'cloud'],
};

export function describeCode(code) {
  return CODES[code] || ['Không xác định', 'cloud'];
}

function readCache(key) {
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (Date.now() - parsed.at > CACHE_TTL) return null;
    return parsed.value;
  } catch { return null; }
}

function writeCache(key, value) {
  try { sessionStorage.setItem(key, JSON.stringify({ at: Date.now(), value })); } catch { /* bỏ qua */ }
}

export async function getWeather({ lat, lon, label }) {
  const key = `${CACHE_KEY}:${lat.toFixed(2)}:${lon.toFixed(2)}`;
  const cached = readCache(key);
  if (cached) return { ...cached, cached: true };

  const url = new URL('https://api.open-meteo.com/v1/forecast');
  url.searchParams.set('latitude', String(lat));
  url.searchParams.set('longitude', String(lon));
  url.searchParams.set('current', 'temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m');
  url.searchParams.set('daily', 'temperature_2m_max,temperature_2m_min');
  url.searchParams.set('timezone', 'auto');
  url.searchParams.set('forecast_days', '1');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    const [text, iconName] = describeCode(json.current?.weather_code);
    const value = {
      label,
      temperature: Math.round(json.current?.temperature_2m),
      feelsLike: Math.round(json.current?.apparent_temperature),
      humidity: Math.round(json.current?.relative_humidity_2m),
      wind: Math.round(json.current?.wind_speed_10m),
      high: Math.round(json.daily?.temperature_2m_max?.[0]),
      low: Math.round(json.daily?.temperature_2m_min?.[0]),
      text,
      iconName,
      fetchedAt: new Date().toISOString(),
    };
    writeCache(key, value);
    return value;
  } finally {
    clearTimeout(timer);
  }
}

export async function geolocate() {
  if (!navigator.geolocation) throw new Error('Thiết bị không hỗ trợ định vị.');
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lon: pos.coords.longitude }),
      (err) => reject(err),
      { timeout: 9000, maximumAge: 10 * 60 * 1000 },
    );
  });
}
