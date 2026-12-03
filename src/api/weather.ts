// 오늘 날씨. Open-Meteo(open-meteo.com)는 키 없이 비상업적 용도로 무료이고 출처 표시(CC BY 4.0)가 필요함.
// ponytail: 위치 권한 없이 서울(안암) 고정. 내 위치를 쓰려면 expo-location 을 붙이고 좌표만 바꿈.
const URL =
  'https://api.open-meteo.com/v1/forecast?latitude=37.59&longitude=127.03' +
  '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max' +
  '&timezone=Asia%2FSeoul&forecast_days=1';

export type Weather = {
  code: number; // WMO 날씨 코드
  max: number; // °C
  min: number;
  rain: number; // 강수 확률 %
  wind: number; // km/h
};

/** 못 불러오면 null. 날씨가 없어도 인사는 해야 하므로 던지지 않음. */
export async function getWeather(): Promise<Weather | null> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 4000);
  try {
    const res = await fetch(URL, { signal: abort.signal });
    if (!res.ok) return null;
    const d = (await res.json()).daily;
    const w = {
      code: d.weather_code[0],
      max: d.temperature_2m_max[0],
      min: d.temperature_2m_min[0],
      rain: d.precipitation_probability_max[0] ?? 0,
      wind: d.wind_speed_10m_max[0],
    };
    return [w.code, w.max, w.min, w.wind].every(Number.isFinite) ? w : null;
  } catch (e) {
    console.warn('날씨를 불러오지 못함', e);
    return null;
  } finally {
    clearTimeout(timer);
  }
}
