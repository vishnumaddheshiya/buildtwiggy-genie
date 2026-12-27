import fs from 'node:fs';
import path from 'node:path';
import { inspectAndSanitizeUntrustedText } from '@twiggy/shared';
import { RawDishSchema, RawIntentSchema, RawRestaurantSchema } from '@twiggy/validation';

function main() {
  const dataDir = path.resolve(process.cwd(), 'data');
  const restaurants = JSON.parse(fs.readFileSync(path.join(dataDir, 'restaurants.json'), 'utf8')) as unknown[];
  const dishes = JSON.parse(fs.readFileSync(path.join(dataDir, 'dishes.json'), 'utf8')) as unknown[];
  const intents = JSON.parse(fs.readFileSync(path.join(dataDir, 'intents.json'), 'utf8')) as unknown[];

  const rValid = restaurants.map((r) => RawRestaurantSchema.safeParse(r));
  const dValid = dishes.map((d) => RawDishSchema.safeParse(d));
  const iValid = intents.map((i) => RawIntentSchema.safeParse(i));

  const rErrors = rValid.filter((x) => !x.success);
  const dErrors = dValid.filter((x) => !x.success);
  const iErrors = iValid.filter((x) => !x.success);

  const injections = rValid
    .filter((x): x is { success: true; data: (typeof rValid)[number] extends { success: true; data: infer T } ? T : never } => x.success)
    .map((x) => ({ r: x.data, scan: inspectAndSanitizeUntrustedText(x.data.description) }))
    .filter((x) => x.scan.injectionDetected);

  console.log(JSON.stringify({
    restaurants: { total: restaurants.length, invalid: rErrors.length },
    dishes: { total: dishes.length, invalid: dErrors.length },
    intents: { total: intents.length, invalid: iErrors.length },
    prompt_injections_detected: injections.map((x) => ({ id: x.r.id, name: x.r.name, city: x.r.city, safe_summary: x.scan.safeText })),
  }, null, 2));

  if (rErrors.length > 0 || dErrors.length > 0 || iErrors.length > 0) {
    process.exitCode = 1;
  }
}

main();
