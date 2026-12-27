import fs from 'node:fs';
import path from 'node:path';
import { PrismaClient } from '@twiggy/database';
import { inspectAndSanitizeUntrustedText } from '@twiggy/shared';
import { RawDishSchema, RawRestaurantSchema } from '@twiggy/validation';

export interface ImportReport {
  restaurantsParsed: number;
  restaurantsImported: number;
  dishesParsed: number;
  dishesImported: number;
  failures: { entity: 'restaurant' | 'dish'; id?: string; reason: string }[];
  injectionWarnings: { id: string; name: string; signals: string[] }[];
  finalCounts: { restaurants: number; dishes: number };
}

export async function importDatasetToPostgres(
  db: PrismaClient,
  dataDir: string
): Promise<ImportReport> {
  const restaurantsPath = path.join(dataDir, 'restaurants.json');
  const dishesPath = path.join(dataDir, 'dishes.json');

  const rawRestaurants = JSON.parse(fs.readFileSync(restaurantsPath, 'utf8')) as unknown[];
  const rawDishes = JSON.parse(fs.readFileSync(dishesPath, 'utf8')) as unknown[];

  const report: ImportReport = {
    restaurantsParsed: rawRestaurants.length,
    restaurantsImported: 0,
    dishesParsed: rawDishes.length,
    dishesImported: 0,
    failures: [],
    injectionWarnings: [],
    finalCounts: { restaurants: 0, dishes: 0 },
  };

  const validRestaurantIds = new Set<string>();

  for (const item of rawRestaurants) {
    const parsed = RawRestaurantSchema.safeParse(item);
    if (!parsed.success) {
      report.failures.push({
        entity: 'restaurant',
        id: (item as { id?: string })?.id,
        reason: parsed.error.message,
      });
      continue;
    }

    const r = parsed.data;
    const scan = inspectAndSanitizeUntrustedText(r.description);
    if (scan.injectionDetected) {
      report.injectionWarnings.push({
        id: r.id,
        name: r.name,
        signals: scan.matchedSignals,
      });
    }

    // Preserve original description verbatim in DB (defended at read/LLM boundary)
    await db.restaurant.upsert({
      where: { id: r.id },
      create: {
        id: r.id,
        name: r.name,
        city: r.city,
        cuisine: r.cuisine,
        description: r.description,
        lat: r.lat.toFixed(6),
        lng: r.lng.toFixed(6),
        rating: r.rating.toFixed(2),
        openHours: r.open_hours,
        isOpen: r.is_open,
        priceBand: r.price_band,
      },
      update: {
        name: r.name,
        city: r.city,
        cuisine: r.cuisine,
        description: r.description,
        lat: r.lat.toFixed(6),
        lng: r.lng.toFixed(6),
        rating: r.rating.toFixed(2),
        openHours: r.open_hours,
        isOpen: r.is_open,
        priceBand: r.price_band,
      },
    });
    validRestaurantIds.add(r.id);
    report.restaurantsImported++;
  }

  for (const item of rawDishes) {
    const parsed = RawDishSchema.safeParse(item);
    if (!parsed.success) {
      report.failures.push({
        entity: 'dish',
        id: (item as { id?: string })?.id,
        reason: parsed.error.message,
      });
      continue;
    }

    const d = parsed.data;
    if (!validRestaurantIds.has(d.restaurant_id)) {
      report.failures.push({
        entity: 'dish',
        id: d.id,
        reason: `Orphan restaurant_id '${d.restaurant_id}'`,
      });
      continue;
    }

    await db.dish.upsert({
      where: { id: d.id },
      create: {
        id: d.id,
        restaurantId: d.restaurant_id,
        name: d.name,
        vegType: d.veg_type,
        jainFriendly: d.jain_friendly,
        spiceLevel: d.spice_level,
        allergens: d.allergens,
        price: d.price.toFixed(2),
        prepMinutes: d.prep_minutes,
        rating: d.rating.toFixed(2),
        isAvailable: true,
      },
      update: {
        restaurantId: d.restaurant_id,
        name: d.name,
        vegType: d.veg_type,
        jainFriendly: d.jain_friendly,
        spiceLevel: d.spice_level,
        allergens: d.allergens,
        price: d.price.toFixed(2),
        prepMinutes: d.prep_minutes,
        rating: d.rating.toFixed(2),
      },
    });
    report.dishesImported++;
  }

  const [finalR, finalD] = await Promise.all([db.restaurant.count(), db.dish.count()]);
  report.finalCounts = { restaurants: finalR, dishes: finalD };
  return report;
}
