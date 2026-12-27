import 'dotenv/config';
import path from 'node:path';
import { importDatasetToPostgres } from '@twiggy/commerce';
import { prisma } from '@twiggy/database';

async function main() {
  const dataDir = path.resolve(process.cwd(), 'data');
  console.log(`Seeding PostgreSQL from ${dataDir}...`);

  const report = await importDatasetToPostgres(prisma, dataDir);
  console.log('\n=== SEED REPORT ===');
  console.log(`Restaurants: ${report.restaurantsImported}/${report.restaurantsParsed} imported`);
  console.log(`Dishes:      ${report.dishesImported}/${report.dishesParsed} imported`);
  console.log(`Final DB:    ${report.finalCounts.restaurants} restaurants, ${report.finalCounts.dishes} dishes`);
  console.log(`Failures:    ${report.failures.length}`);
  console.log(`Injections flagged (preserved verbatim in DB, sanitized at read boundary): ${report.injectionWarnings.length}`);

  if (report.injectionWarnings.length > 0) {
    for (const w of report.injectionWarnings) {
      console.log(`  - [${w.id}] ${w.name}`);
    }
  }
  if (report.failures.length > 0) {
    console.error('Import failures:', JSON.stringify(report.failures, null, 2));
    process.exitCode = 1;
  }
  if (report.finalCounts.restaurants !== 120 || report.finalCounts.dishes !== 3000) {
    console.error('WARNING: Final record counts do not match expected 120 restaurants / 3000 dishes.');
    process.exitCode = 1;
  }
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
