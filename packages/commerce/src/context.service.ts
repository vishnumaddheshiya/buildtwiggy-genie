import { resolveUserCoordinates } from '@twiggy/shared';

export interface SuggestionContext {
  city: string;
  local_hour: number;
  meal_window: 'breakfast' | 'lunch' | 'evening_snacks' | 'dinner' | 'late_night';
  weather: {
    source: 'open-meteo' | 'unavailable';
    temperature_c: number | null;
    condition: string | null;
    is_rainy: boolean;
  };
  suggested_cuisines: string[];
  suggestion_hint: string;
}

const WEATHER_CODE_LABELS: Record<number, string> = {
  0: 'Clear sky',
  1: 'Mainly clear',
  2: 'Partly cloudy',
  3: 'Overcast',
  45: 'Foggy',
  51: 'Light drizzle',
  53: 'Drizzle',
  55: 'Heavy drizzle',
  61: 'Light rain',
  63: 'Moderate rain',
  65: 'Heavy rain',
  80: 'Rain showers',
  95: 'Thunderstorm',
};

export async function getTimeAndWeatherContext(
  city: string,
  lat?: number | null,
  lng?: number | null
): Promise<SuggestionContext> {
  // Compute IST hour (UTC+5:30) cleanly
  const now = new Date();
  const istMinutes = now.getUTCHours() * 60 + now.getUTCMinutes() + 330;
  const localHour = Math.floor((istMinutes % 1440) / 60);

  const mealWindow: SuggestionContext['meal_window'] =
    localHour >= 6 && localHour < 11
      ? 'breakfast'
      : localHour >= 11 && localHour < 16
        ? 'lunch'
        : localHour >= 16 && localHour < 19
          ? 'evening_snacks'
          : localHour >= 19 && localHour < 23
            ? 'dinner'
            : 'late_night';

  const coords = resolveUserCoordinates(city, lat, lng);
  let weather: SuggestionContext['weather'] = {
    source: 'unavailable',
    temperature_c: null,
    condition: null,
    is_rainy: false,
  };

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 2500);
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${coords.lat}&longitude=${coords.lng}&current=temperature_2m,weather_code`;
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timeout);
    if (res.ok) {
      const data = (await res.json()) as {
        current?: { temperature_2m?: number; weather_code?: number };
      };
      const code = data.current?.weather_code;
      const temp = data.current?.temperature_2m;
      if (typeof temp === 'number') {
        const isRainy = typeof code === 'number' && [51, 53, 55, 61, 63, 65, 80, 81, 82, 95].includes(code);
        weather = {
          source: 'open-meteo',
          temperature_c: temp,
          condition: (typeof code === 'number' && WEATHER_CODE_LABELS[code]) || 'Mild',
          is_rainy: isRainy,
        };
      }
    }
  } catch {
    // Graceful offline/timeout fallback: never invent fake weather
  }

  let suggestedCuisines: string[];
  let hint: string;

  if (weather.is_rainy) {
    suggestedCuisines = ['Street Food', 'Chinese', 'South Indian'];
    hint = `It's rainy (${weather.temperature_c}°C) in ${city} — warm, crispy dishes or hot soup pair great right now.`;
  } else if (weather.temperature_c !== null && weather.temperature_c >= 32) {
    suggestedCuisines = ['Healthy', 'Desserts', 'South Indian'];
    hint = `It's warm (${weather.temperature_c}°C) in ${city} — light bowls, cool desserts, or refreshing South Indian options fit well.`;
  } else if (mealWindow === 'breakfast') {
    suggestedCuisines = ['South Indian', 'Healthy'];
    hint = `Good morning in ${city} — dosa, idli, upma, or healthy bowls are great for breakfast.`;
  } else if (mealWindow === 'lunch') {
    suggestedCuisines = ['North Indian', 'Biryani', 'Healthy'];
    hint = `Lunchtime in ${city} — hearty biryani, North Indian thali, or a light healthy bowl.`;
  } else if (mealWindow === 'evening_snacks') {
    suggestedCuisines = ['Street Food', 'Desserts', 'Chinese'];
    hint = `Evening snack time in ${city} — chaat, noodles, or something sweet.`;
  } else {
    suggestedCuisines = ['North Indian', 'Biryani', 'Chinese'];
    hint = `Dinner time in ${city} — comfort curries, biryani, or stir-fried noodles.`;
  }

  return {
    city,
    local_hour: localHour,
    meal_window: mealWindow,
    weather,
    suggested_cuisines: suggestedCuisines,
    suggestion_hint: hint,
  };
}
