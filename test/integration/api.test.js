'use strict';

// Mark this as a test process BEFORE importing the app, so server.js does not
// load any developer .env file. This keeps tests isolated from real
// credentials and from the normal local demo database.
process.env.NODE_ENV = 'test';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { MongoClient, ObjectId } = require('mongodb');

const { createApp } = require('../../app/server');

/*
 * Integration tests exercise the real Express routes against an ISOLATED test
 * database. The database name is a dedicated test database (never "airbnb"),
 * so these tests cannot touch the original AWS database or the normal local
 * demo database. The collection is dropped before seeding.
 *
 * The exchange-rate function is mocked, so tests are deterministic and need no
 * internet access.
 */

const TEST_DB = 'airbnb_integration_test';
// Use TEST_MONGO_URL only (never the app's MONGO_URL), so tests cannot connect
// to the original AWS database or the normal local demo database. Defaults to
// the local Docker MongoDB used for development and CI.
const MONGO_URL =
  process.env.TEST_MONGO_URL ||
  'mongodb://appuser:localdevpassword@localhost:27017/?authSource=admin';

// Deterministic mock: USD = 1, one fixed foreign rate, everything else fails
// the way the real function would for an unsupported symbol.
const MOCK_RATES = { USD: 1, EUR: 0.9 };
async function mockGetRate(currency) {
  if (currency === 'USD') return 1;
  const rate = MOCK_RATES[currency];
  if (!rate) throw new Error('Invalid exchange rate');
  return rate;
}

// A far-future, valid date range (well within the 1-30 night window).
function futureDates() {
  const base = new Date();
  base.setUTCFullYear(base.getUTCFullYear() + 1);
  const checkIn = base.toISOString().slice(0, 10);
  const out = new Date(base);
  out.setUTCDate(out.getUTCDate() + 4);
  const checkOut = out.toISOString().slice(0, 10);
  return { checkIn, checkOut };
}

const demoDocs = [
  {
    listingId: 'demo-sea-001',
    name: 'DEMO — Capitol Hill Compact Studio',
    location: 'Seattle, WA',
    nightlyRate: 112,
    cleaningFee: 45,
    serviceFee: 38,
    taxRate: 0.08,
    maxGuests: 2,
    source: 'Demo Data'
  },
  {
    listingId: 'demo-sea-003',
    name: 'DEMO — Queen Anne Hillside House',
    location: 'Seattle, WA',
    nightlyRate: 223,
    cleaningFee: 72,
    serviceFee: 55,
    taxRate: 0.08,
    maxGuests: 7,
    source: 'Demo Data'
  },
  {
    listingId: 'demo-ny-001',
    name: 'DEMO — Cozy Studio near Central Park',
    location: 'New York, NY',
    nightlyRate: 128,
    cleaningFee: 55,
    serviceFee: 42,
    taxRate: 0.08,
    maxGuests: 2,
    source: 'Demo Data'
  },
  {
    // A record tagged as a real Inside Airbnb listing. In demo mode the API
    // must NOT return this, which proves demo/real separation.
    listingId: 'real-ny-999',
    name: 'Real Inside Airbnb Listing',
    location: 'New York, NY',
    nightlyRate: 150,
    cleaningFee: 50,
    serviceFee: 40,
    taxRate: 0.08,
    maxGuests: 4,
    source: 'Inside Airbnb'
  }
];

let client;
let server;
let baseUrl;
let seattleStudioId; // maxGuests 2
let seattleHouseId;  // maxGuests 7

before(async () => {
  client = new MongoClient(MONGO_URL, { serverSelectionTimeoutMS: 5000 });
  await client.connect();

  const db = client.db(TEST_DB);
  assert.notEqual(db.databaseName, 'airbnb', 'tests must not use the demo db');

  const listings = db.collection('listings');
  await listings.deleteMany({});
  const insert = await listings.insertMany(demoDocs.map(d => ({ ...d })));
  seattleStudioId = String(insert.insertedIds[0]);
  seattleHouseId = String(insert.insertedIds[1]);

  const app = createApp({ db, getRate: mockGetRate, demoMode: true });
  server = http.createServer(app);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  baseUrl = `http://127.0.0.1:${port}`;
});

after(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
  if (client) {
    await client.db(TEST_DB).dropDatabase();
    await client.close();
  }
});

async function get(pathAndQuery) {
  const res = await fetch(baseUrl + pathAndQuery);
  const body = await res.json().catch(() => null);
  return { status: res.status, body };
}

test('GET /api/health reports ok', async () => {
  const { status, body } = await get('/api/health');
  assert.equal(status, 200);
  assert.deepEqual(body, { status: 'ok', database: 'connected' });
});

test('GET /api/destinations returns only demo cities with counts', async () => {
  const { status, body } = await get('/api/destinations');
  assert.equal(status, 200);
  const byLocation = Object.fromEntries(body.map(d => [d.location, d.total]));
  assert.equal(byLocation['Seattle, WA'], 2);
  assert.equal(byLocation['New York, NY'], 1); // the real listing is excluded
  // The Inside Airbnb record must not appear as its own destination here.
  assert.equal(body.every(d => d.total > 0), true);
});

test('GET /api/listings returns demo listings sorted by price', async () => {
  const { status, body } = await get('/api/listings?city=Seattle,%20WA&guests=1');
  assert.equal(status, 200);
  assert.equal(body.length, 2);
  assert.ok(body[0].nightlyRate <= body[1].nightlyRate);
  assert.equal(body.every(l => l.source === 'Demo Data'), true);
});

test('GET /api/listings never returns Inside Airbnb records in demo mode', async () => {
  const { body } = await get('/api/listings?guests=1');
  assert.equal(body.some(l => l.source === 'Inside Airbnb'), false);
  assert.equal(body.some(l => l.name === 'Real Inside Airbnb Listing'), false);
});

test('GET /api/listings filters by guest capacity', async () => {
  const two = await get('/api/listings?city=Seattle,%20WA&guests=2');
  assert.equal(two.body.length, 2);

  const seven = await get('/api/listings?city=Seattle,%20WA&guests=7');
  assert.equal(seven.body.length, 1);
  assert.equal(seven.body[0].maxGuests, 7);

  const eight = await get('/api/listings?city=Seattle,%20WA&guests=8');
  assert.equal(eight.body.length, 0);
});

test('GET /api/estimate computes a USD estimate with demo labeling', async () => {
  const { checkIn, checkOut } = futureDates();
  const { status, body } = await get(
    `/api/estimate?listingId=${seattleStudioId}&checkIn=${checkIn}&checkOut=${checkOut}&guests=2&currency=USD`
  );
  assert.equal(status, 200);
  assert.equal(body.nights, 4);
  assert.equal(body.exchangeRate, 1);
  assert.equal(body.total, 1416.48);
  assert.equal(body.perGuest, 708.24);
  assert.equal(body.source, 'Demo Data');
  assert.match(body.disclaimer, /fictional demo data/);
});

test('GET /api/estimate converts a foreign currency with the mocked rate', async () => {
  const { checkIn, checkOut } = futureDates();
  const { status, body } = await get(
    `/api/estimate?listingId=${seattleStudioId}&checkIn=${checkIn}&checkOut=${checkOut}&guests=2&currency=EUR`
  );
  assert.equal(status, 200);
  assert.equal(body.exchangeRate, 0.9);
  assert.equal(body.total, Math.round(1416.48 * 0.9 * 100) / 100); // 1274.83
});

test('GET /api/estimate rejects an invalid listing ID', async () => {
  const { checkIn, checkOut } = futureDates();
  const { status, body } = await get(
    `/api/estimate?listingId=not-an-id&checkIn=${checkIn}&checkOut=${checkOut}&guests=2&currency=USD`
  );
  assert.equal(status, 400);
  assert.equal(body.error, 'Invalid listing ID');
});

test('GET /api/estimate returns 404 for a nonexistent listing', async () => {
  const { checkIn, checkOut } = futureDates();
  const missing = new ObjectId().toString();
  const { status, body } = await get(
    `/api/estimate?listingId=${missing}&checkIn=${checkIn}&checkOut=${checkOut}&guests=2&currency=USD`
  );
  assert.equal(status, 404);
  assert.equal(body.error, 'Listing not found');
});

test('GET /api/estimate hides Inside Airbnb records in demo mode (404)', async () => {
  // The real listing exists in the collection but must be invisible here.
  const db = client.db(TEST_DB);
  const real = await db.collection('listings').findOne({ source: 'Inside Airbnb' });
  const { checkIn, checkOut } = futureDates();
  const { status, body } = await get(
    `/api/estimate?listingId=${real._id}&checkIn=${checkIn}&checkOut=${checkOut}&guests=2&currency=USD`
  );
  assert.equal(status, 404);
  assert.equal(body.error, 'Listing not found');
});

test('GET /api/estimate rejects an unsupported currency', async () => {
  const { checkIn, checkOut } = futureDates();
  const { status, body } = await get(
    `/api/estimate?listingId=${seattleStudioId}&checkIn=${checkIn}&checkOut=${checkOut}&guests=2&currency=JPY`
  );
  assert.equal(status, 400);
  assert.equal(body.error, 'Unsupported currency');
});

test('GET /api/estimate rejects malformed dates', async () => {
  const { status, body } = await get(
    `/api/estimate?listingId=${seattleStudioId}&checkIn=06-01-2027&checkOut=2027-06-05&guests=2&currency=USD`
  );
  assert.equal(status, 400);
  assert.equal(body.error, 'Enter valid dates');
});

test('GET /api/estimate rejects past dates', async () => {
  const { status, body } = await get(
    `/api/estimate?listingId=${seattleStudioId}&checkIn=2000-01-01&checkOut=2000-01-05&guests=2&currency=USD`
  );
  assert.equal(status, 400);
  assert.equal(body.error, 'Select future dates for 1\u201330 nights');
});

test('GET /api/estimate rejects guests above the listing maximum', async () => {
  const { checkIn, checkOut } = futureDates();
  const { status, body } = await get(
    `/api/estimate?listingId=${seattleStudioId}&checkIn=${checkIn}&checkOut=${checkOut}&guests=99&currency=USD`
  );
  assert.equal(status, 400);
  assert.equal(body.error, 'Maximum 2 guests allowed');
});
