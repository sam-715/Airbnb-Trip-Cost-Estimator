/*
 * Local demo seed script.
 *
 * Loads fictional sample listings into a LOCAL MongoDB instance so the
 * application can be demonstrated without the original AWS Academy servers.
 *
 * This script is a development/setup utility. It is NOT part of the
 * application request path and does not change any API behavior.
 *
 * Safeguards:
 *   - Refuses to run unless DEMO_MODE=true.
 *   - Refuses to run against any non-local MongoDB host. There is no override;
 *     this script only ever targets a local database.
 *   - Only ever writes documents tagged source: "Demo Data".
 *   - Idempotent: upserts keyed on the fictional listingId, so running it
 *     repeatedly never creates duplicates.
 */

const path = require('path');

// The seed script is a demo-only utility, so it defaults to the local demo
// environment file. Override with ENV_FILE if needed.
const envFile = process.env.ENV_FILE || '.env.demo';
require('dotenv').config({ path: path.join(__dirname, '..', envFile) });

const fs = require('fs');
const { MongoClient } = require('mongodb');
const { parseHost, isLocalHost } = require('../app/lib/host');

const DEMO_SOURCE = 'Demo Data';

function fail(message) {
  console.error(`\nSeed aborted: ${message}\n`);
  process.exit(1);
}

async function main() {
  if (process.env.DEMO_MODE !== 'true') {
    fail('DEMO_MODE must be set to "true" to seed demo data. ' +
      'This prevents seeding a real or production database.');
  }

  const mongoUrl = process.env.MONGO_URL;
  if (!mongoUrl) {
    fail('MONGO_URL is missing from .env');
  }

  if (!isLocalHost(mongoUrl)) {
    fail(
      `MONGO_URL points at a non-local host ("${parseHost(mongoUrl)}"). ` +
      'This seed script only writes to a local database and will not run ' +
      'against a remote or production instance.'
    );
  }

  const samplePath = path.join(__dirname, 'seed', 'listings.sample.json');
  const listings = JSON.parse(fs.readFileSync(samplePath, 'utf8'));

  // Defensive check: every sample record must be clearly tagged as demo data.
  const mislabelled = listings.filter(l => l.source !== DEMO_SOURCE);
  if (mislabelled.length > 0) {
    fail('Every sample listing must have source: "Demo Data". ' +
      'Refusing to seed data that could be mistaken for real listings.');
  }

  const client = new MongoClient(mongoUrl, { serverSelectionTimeoutMS: 5000 });

  try {
    await client.connect();
    const db = client.db('airbnb');
    const collection = db.collection('listings');

    let upserted = 0;
    let modified = 0;

    for (const listing of listings) {
      const result = await collection.updateOne(
        { listingId: listing.listingId, source: DEMO_SOURCE },
        { $set: listing },
        { upsert: true }
      );
      if (result.upsertedCount > 0) upserted += 1;
      else if (result.modifiedCount > 0) modified += 1;
    }

    const total = await collection.countDocuments({ source: DEMO_SOURCE });

    console.log(`\nDemo seed complete against host "${parseHost(mongoUrl)}".`);
    console.log(`  Inserted new:   ${upserted}`);
    console.log(`  Updated existing: ${modified}`);
    console.log(`  Total demo listings in database: ${total}\n`);
    console.log('These are fictional listings for demonstration only, ' +
      'tagged source: "Demo Data".');
  } finally {
    await client.close();
  }
}

main().catch(error => {
  console.error('\nSeed failed:', error.message, '\n');
  process.exit(1);
});
