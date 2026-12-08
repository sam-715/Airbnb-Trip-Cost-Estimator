/*
 * Pure calculation and validation helpers for the trip cost estimator.
 *
 * These functions contain no I/O: no database, no network, no environment.
 * The route handlers in server.js call them, and the unit tests exercise them
 * directly. Keeping the logic here means there is a single source of truth for
 * the cost math.
 */

'use strict';

const round = n => Math.round(n * 100) / 100;

// Per-day food and local transit estimates by city (USD).
const dailyCosts = {
  'new york': {
    food: 87,
    transport: 12,
    foodVerified: true,
    transportVerified: true,
    transportProvider: 'MTA',
    transportType: '4 subway or local bus rides',
    transportSource: 'https://www.mta.info/fares'
  },

  'chicago': {
    food: 87,
    transport: 5,
    foodVerified: true,
    transportVerified: false,
    transportProvider: 'CTA',
    transportType: '1-day transit pass',
    transportSource: 'https://www.transitchicago.com/fares/'
  },

  'seattle': {
    food: 87,
    transport: 6,
    foodVerified: true,
    transportVerified: true,
    transportProvider: 'King County Metro',
    transportType: 'Bus day pass',
    transportSource:
      'https://kingcounty.gov/en/dept/metro/fares-and-payment/ways-to-pay/transit-go-ticket'
  },

  'san francisco': {
    food: 87,
    transport: 5.70,
    foodVerified: false,
    transportVerified: true,
    transportProvider: 'SFMTA',
    transportType: 'Muni day pass',
    transportSource:
      'https://www.sfmta.com/getting-around/muni/fares'
  },

  'denver': {
    food: 87,
    transport: 5.50,
    foodVerified: true,
    transportVerified: true,
    transportProvider: 'RTD',
    transportType: 'Local day pass',
    transportSource:
      'https://www.rtd-denver.com/fares-passes/fares'
  },

  'boston': {
    food: 87,
    transport: 9.60,
    foodVerified: true,
    transportVerified: false,
    transportProvider: 'MBTA',
    transportType: '4 subway rides',
    transportSource:
      'https://www.mbta.com/fares/subway-fares'
  },

  'los angeles': {
    food: 87,
    transport: 5,
    foodVerified: false,
    transportVerified: true,
    transportProvider: 'LA Metro',
    transportType: 'Daily fare cap',
    transportSource:
      'https://www.metro.net/fares/fare-capping/'
  },

  'washington': {
    food: 87,
    transport: 9,
    foodVerified: false,
    transportVerified: true,
    transportProvider: 'WMATA',
    transportType: '4 regular Metrobus rides',
    transportSource:
      'https://www.wmata.com/pay.html'
  }
};

const foodSource = {
  provider: 'U.S. General Services Administration',
  type: 'FY 2027 meal budgeting benchmark',
  url: 'https://www.gsa.gov/travel/plan-book/per-diem-rates',
  effectiveFrom: '2026-10-01',
  effectiveUntil: '2027-09-30'
};

// Shape a raw listing document into the response format, filling defaults.
function normalizeListing(doc) {
  const nightlyRate = Number(
    doc.nightlyRate ?? doc.nightlyPrice ?? doc.price
  );

  return {
    id: String(doc._id),
    listingId: doc.listingId,
    name: doc.name || 'Airbnb Listing',
    location: doc.location || doc.city || 'Unknown',
    nightlyRate,
    cleaningFee: Number(doc.cleaningFee ?? 45),
    serviceFee: Number(doc.serviceFee ?? 40),
    taxRate: Number(doc.taxRate ?? 0.08),
    maxGuests: Number(doc.maxGuests ?? 4),
    source: doc.source || 'Sample Data',
    sourceListingId: doc.sourceListingId || null,
    dataCollected: doc.dataCollected || null,
    feesEstimated: doc.feesEstimated ?? true,
    listingUrl: doc.sourceListingId
      ? `https://www.airbnb.com/rooms/${doc.sourceListingId}`
      : null
  };
}

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

// The city key used to look up daily costs: the part of the location before
// the first comma, lowercased and trimmed.
function cityKey(location) {
  return String(location).toLowerCase().trim().split(',')[0].trim();
}

/*
 * Validate a check-in/check-out pair and return the number of nights.
 *
 * Mirrors the original route logic exactly. Returns:
 *   { ok: true, nights }                when valid
 *   { ok: false, reason: '<code>' }     when invalid
 *
 * Reason codes: 'format', 'calendar', 'range'.
 * `today` is injectable so tests are not time-dependent.
 */
function validateDateRange(checkIn, checkOut, today = new Date().toISOString().slice(0, 10)) {
  if (!DATE_PATTERN.test(checkIn || '') || !DATE_PATTERN.test(checkOut || '')) {
    return { ok: false, reason: 'format' };
  }

  const start = Date.parse(checkIn + 'T00:00:00Z');
  const end = Date.parse(checkOut + 'T00:00:00Z');

  if (!Number.isFinite(start) || !Number.isFinite(end) ||
      new Date(start).toISOString().slice(0, 10) !== checkIn ||
      new Date(end).toISOString().slice(0, 10) !== checkOut) {
    return { ok: false, reason: 'calendar' };
  }

  const nights = (end - start) / 86400000;

  if (checkIn < today || nights < 1 || nights > 30) {
    return { ok: false, reason: 'range' };
  }

  return { ok: true, nights };
}

/*
 * Compute the cost breakdown for a trip, in the target currency.
 *
 * Inputs:
 *   listing  - normalized listing (nightlyRate, cleaningFee, serviceFee, taxRate)
 *   nights   - integer number of nights
 *   guests   - integer number of guests
 *   costs    - daily cost entry for the city (food, transport, ...)
 *   rate     - exchange rate from USD to the target currency (USD = 1)
 *
 * Food: full daily meal budget per guest for interior days, 75% on arrival and
 * departure (encoded as nights + 0.5). Transport: one daily budget per guest
 * per travel day (nights + 1 days).
 */
function calculateEstimate({ listing, nights, guests, costs, rate }) {
  const convert = value => round(value * rate);

  const lodging = listing.nightlyRate * nights;
  const cleaning = listing.cleaningFee;
  const service = listing.serviceFee;
  const taxes = (lodging + cleaning + service) * listing.taxRate;
  const travelDays = nights + 1;
  const food = costs.food * guests * (nights + 0.5);
  const transport = costs.transport * guests * travelDays;

  const totalUSD = lodging + cleaning + service + taxes + food + transport;

  return {
    travelDays,
    breakdown: {
      lodging: convert(lodging),
      cleaning: convert(cleaning),
      service: convert(service),
      taxes: convert(taxes),
      food: convert(food),
      transportation: convert(transport)
    },
    total: convert(totalUSD),
    perGuest: convert(totalUSD / guests)
  };
}

module.exports = {
  round,
  dailyCosts,
  foodSource,
  normalizeListing,
  cityKey,
  validateDateRange,
  calculateEstimate
};
