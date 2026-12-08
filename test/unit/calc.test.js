'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');

const {
  round,
  dailyCosts,
  normalizeListing,
  cityKey,
  validateDateRange,
  calculateEstimate
} = require('../../app/lib/calc');

const { isLocalHost, parseHost } = require('../../app/lib/host');

// A fixed "today" so the date tests never depend on the wall clock.
const TODAY = '2026-01-01';

function sampleListing(overrides = {}) {
  return normalizeListing({
    _id: 'abc123',
    listingId: 'demo-sea-001',
    name: 'Capitol Hill Studio',
    location: 'Seattle, WA',
    nightlyRate: 112,
    cleaningFee: 45,
    serviceFee: 38,
    taxRate: 0.08,
    maxGuests: 2,
    source: 'Demo Data',
    ...overrides
  });
}

test('validateDateRange: counts nights between two dates', () => {
  const result = validateDateRange('2026-06-01', '2026-06-05', TODAY);
  assert.equal(result.ok, true);
  assert.equal(result.nights, 4);
});

test('validateDateRange: single-night trip is valid', () => {
  const result = validateDateRange('2026-06-01', '2026-06-02', TODAY);
  assert.equal(result.ok, true);
  assert.equal(result.nights, 1);
});

test('validateDateRange: rejects malformed date format', () => {
  const result = validateDateRange('06-01-2026', '2026-06-05', TODAY);
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'format');
});

test('validateDateRange: rejects an impossible calendar date', () => {
  // 2026-02-30 matches the pattern but is not a real date.
  const result = validateDateRange('2026-02-30', '2026-03-05', TODAY);
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'calendar');
});

test('validateDateRange: rejects check-in in the past', () => {
  const result = validateDateRange('2025-06-01', '2025-06-05', TODAY);
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'range');
});

test('validateDateRange: rejects check-out on or before check-in', () => {
  const result = validateDateRange('2026-06-05', '2026-06-01', TODAY);
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'range');
});

test('validateDateRange: rejects stays longer than 30 nights', () => {
  const result = validateDateRange('2026-06-01', '2026-07-05', TODAY);
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'range');
});

test('validateDateRange: allows exactly 30 nights', () => {
  const result = validateDateRange('2026-06-01', '2026-07-01', TODAY);
  assert.equal(result.ok, true);
  assert.equal(result.nights, 30);
});

test('cityKey: extracts the lowercased city before the comma', () => {
  assert.equal(cityKey('Seattle, WA'), 'seattle');
  assert.equal(cityKey('New York, NY'), 'new york');
  assert.equal(cityKey('  Chicago, IL '), 'chicago');
});

test('round: rounds to two decimal places', () => {
  assert.equal(round(42.476), 42.48);
  assert.equal(round(42.474), 42.47);
  assert.equal(round(100), 100);
});

test('normalizeListing: fills defaults and builds no URL without a source id', () => {
  const listing = sampleListing();
  assert.equal(listing.nightlyRate, 112);
  assert.equal(listing.maxGuests, 2);
  assert.equal(listing.source, 'Demo Data');
  assert.equal(listing.listingUrl, null);
});

test('normalizeListing: builds an Airbnb URL when sourceListingId is present', () => {
  const listing = sampleListing({ sourceListingId: '987654' });
  assert.equal(listing.listingUrl, 'https://www.airbnb.com/rooms/987654');
});

// Known-good scenario: Seattle, 4 nights, 2 guests, USD.
// Hand calculation:
//   lodging = 112 * 4            = 448
//   cleaning                      = 45
//   service                       = 38
//   taxes = (448+45+38) * 0.08    = 42.48
//   food  = 87 * 2 * (4 + 0.5)    = 783
//   transport = 6 * 2 * (4 + 1)   = 60
//   total = 1416.48 ; perGuest = 708.24
test('calculateEstimate: accommodation, fees and taxes (USD)', () => {
  const listing = sampleListing();
  const result = calculateEstimate({
    listing,
    nights: 4,
    guests: 2,
    costs: dailyCosts['seattle'],
    rate: 1
  });

  assert.equal(result.breakdown.lodging, 448);
  assert.equal(result.breakdown.cleaning, 45);
  assert.equal(result.breakdown.service, 38);
  assert.equal(result.breakdown.taxes, 42.48);
});

test('calculateEstimate: food uses full days plus half for arrival/departure', () => {
  const listing = sampleListing();
  const result = calculateEstimate({
    listing,
    nights: 4,
    guests: 2,
    costs: dailyCosts['seattle'],
    rate: 1
  });
  // 87 * 2 * (4 + 0.5) = 783
  assert.equal(result.breakdown.food, 783);
});

test('calculateEstimate: transportation is per guest per travel day', () => {
  const listing = sampleListing();
  const result = calculateEstimate({
    listing,
    nights: 4,
    guests: 2,
    costs: dailyCosts['seattle'],
    rate: 1
  });
  // travelDays = nights + 1 = 5 ; 6 * 2 * 5 = 60
  assert.equal(result.travelDays, 5);
  assert.equal(result.breakdown.transportation, 60);
});

test('calculateEstimate: total and per-guest cost (USD)', () => {
  const listing = sampleListing();
  const result = calculateEstimate({
    listing,
    nights: 4,
    guests: 2,
    costs: dailyCosts['seattle'],
    rate: 1
  });
  assert.equal(result.total, 1416.48);
  assert.equal(result.perGuest, 708.24);
});

test('calculateEstimate: converts every amount with the exchange rate and rounds', () => {
  const listing = sampleListing();
  const rate = 0.92039; // USD -> EUR, as a fixed value
  const result = calculateEstimate({
    listing,
    nights: 4,
    guests: 2,
    costs: dailyCosts['seattle'],
    rate
  });

  assert.equal(result.total, round(1416.48 * rate));     // 1303.71
  assert.equal(result.perGuest, round(708.24 * rate));   // 651.86
  assert.equal(result.breakdown.lodging, round(448 * rate));
});

test('calculateEstimate: different cities use different transit costs', () => {
  const listing = sampleListing({ location: 'New York, NY', maxGuests: 4 });
  const result = calculateEstimate({
    listing,
    nights: 2,
    guests: 1,
    costs: dailyCosts['new york'],
    rate: 1
  });
  // New York transport = 12/day ; 12 * 1 * (2 + 1) = 36
  assert.equal(result.breakdown.transportation, 36);
});

test('parseHost: pulls the host out of a connection string', () => {
  assert.equal(parseHost('mongodb://user:pass@localhost:27017/airbnb'), 'localhost');
  assert.equal(parseHost('mongodb://appuser:pw@203.0.113.10:27017/airbnb'), '203.0.113.10');
  assert.equal(parseHost('mongodb://mongo:27017/?authSource=admin'), 'mongo');
});

test('isLocalHost: accepts local hosts and rejects remote ones', () => {
  assert.equal(isLocalHost('mongodb://localhost:27017'), true);
  assert.equal(isLocalHost('mongodb://127.0.0.1:27017'), true);
  assert.equal(isLocalHost('mongodb://mongo:27017'), true);
  assert.equal(isLocalHost('mongodb://user:pw@203.0.113.10:27017/airbnb'), false);
  assert.equal(isLocalHost('mongodb://user:pw@db.example.com:27017/airbnb'), false);
});
