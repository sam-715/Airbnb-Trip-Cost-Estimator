const path = require('path');

// Load environment variables.
//
// Precedence and isolation rules:
//   1. Under test (NODE_ENV=test), do not read any .env file. Tests supply
//      their own configuration, so importing this module never pulls in a
//      developer's .env (which may hold production/AWS credentials).
//   2. If MONGO_URL is already present in the environment, the configuration
//      was supplied by the caller (for example `npm run demo`, which passes
//      --env-file=.env.demo, or CI). In that case we also do NOT read a .env
//      file, so demo mode can never fall back to a default .env.
//   3. Otherwise, load the file named by ENV_FILE (default: .env).
if (process.env.NODE_ENV !== 'test' && !process.env.MONGO_URL) {
  const envFile = process.env.ENV_FILE || '.env';
  require('dotenv').config({
    path: path.join(__dirname, '..', envFile)
  });
}

const express = require('express');
const { MongoClient, ObjectId } = require('mongodb');

const {
  foodSource,
  dailyCosts,
  normalizeListing,
  cityKey,
  validateDateRange,
  calculateEstimate
} = require('./lib/calc');

const { isLocalHost, parseHost } = require('./lib/host');

const PORT = process.env.PORT || 3000;

// Demo mode. When DEMO_MODE=true the app reads fictional "Demo Data" listings
// instead of "Inside Airbnb" snapshots. When unset or false, behavior is
// unchanged from the original project.
const DEMO_MODE = process.env.DEMO_MODE === 'true';

const SUPPORTED_CURRENCIES = ['USD', 'EUR', 'GBP', 'CAD'];

// Fetch a live USD -> currency exchange rate from the Frankfurter API.
async function exchangeRate(currency) {
  if (currency === 'USD') return 1;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);

  try {
    const response = await fetch(
      `https://api.frankfurter.dev/v1/latest?base=USD&symbols=${currency}`,
      { signal: controller.signal }
    );

    if (!response.ok) throw new Error('Exchange API failed');

    const data = await response.json();
    const rate = data.rates?.[currency];

    if (!Number.isFinite(rate) || rate <= 0) {
      throw new Error('Invalid exchange rate');
    }

    return rate;
  } finally {
    clearTimeout(timeout);
  }
}

/*
 * Build the Express app against an already-connected database and an
 * exchange-rate function. Keeping this separate from the connection logic lets
 * integration tests run the real routes against an isolated database and a
 * mocked rate function, with no network access.
 */
function createApp({ db, getRate = exchangeRate, demoMode = DEMO_MODE } = {}) {
  const listingSource = demoMode ? 'Demo Data' : 'Inside Airbnb';
  const app = express();

  app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', database: 'connected' });
  });

  app.get('/api/destinations', async (req, res) => {
    try {
      const destinations = await db.collection('listings')
        .aggregate([
          { $match: { source: listingSource } },
          { $group: { _id: '$location', total: { $sum: 1 } } },
          { $sort: { _id: 1 } }
        ])
        .toArray();

      res.json(destinations.map(item => ({
        location: item._id,
        total: item.total
      })));
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: 'Unable to grab destinations' });
    }
  });

  app.get('/api/listings', async (req, res) => {
    try {
      const city = String(req.query.city || '').trim();
      const guests = Number(req.query.guests || 1);

      if (!Number.isInteger(guests) || guests < 1) {
        return res.status(400).json({ error: 'Invalid number of guests' });
      }

      const filter = {
        source: listingSource,
        nightlyRate: { $gt: 0 },
        maxGuests: { $gte: guests }
      };

      if (city) {
        filter.location = city;
      }

      const docs = await db.collection('listings')
        .find(filter)
        .sort({ nightlyRate: 1 })
        .limit(1000)
        .toArray();

      res.json(docs.map(normalizeListing));
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: 'Unable to retrieve listings' });
    }
  });

  app.get('/api/estimate', async (req, res) => {
    try {
      const { listingId, checkIn, checkOut } = req.query;
      const guests = Number(req.query.guests);
      const currency = String(req.query.currency || 'USD').toUpperCase();

      if (!ObjectId.isValid(listingId || '')) {
        return res.status(400).json({ error: 'Invalid listing ID' });
      }

      if (!Number.isInteger(guests) || guests < 1) {
        return res.status(400).json({ error: 'Enter a valid number of guests' });
      }

      if (!SUPPORTED_CURRENCIES.includes(currency)) {
        return res.status(400).json({ error: 'Unsupported currency' });
      }

      const dateCheck = validateDateRange(checkIn, checkOut);

      if (!dateCheck.ok) {
        const message = dateCheck.reason === 'format'
          ? 'Enter valid dates'
          : dateCheck.reason === 'calendar'
            ? 'Invalid calendar dates'
            : 'Select future dates for 1\u201330 nights';
        return res.status(400).json({ error: message });
      }

      const nights = dateCheck.nights;

      const doc = await db.collection('listings').findOne({
        _id: new ObjectId(listingId),
        source: listingSource
      });

      if (!doc) {
        return res.status(404).json({ error: 'Listing not found' });
      }

      const listing = normalizeListing(doc);

      if (guests > listing.maxGuests) {
        return res.status(400).json({
          error: `Maximum ${listing.maxGuests} guests allowed`
        });
      }

      if (!Number.isFinite(listing.nightlyRate) || listing.nightlyRate < 0) {
        return res.status(422).json({
          error: 'Listing has an invalid nightly rate'
        });
      }

      const costs = dailyCosts[cityKey(listing.location)];

      if (!costs) {
        return res.status(422).json({
          error: 'Travel cost data is unavailable for this city'
        });
      }

      const rate = await getRate(currency);

      const { travelDays, breakdown, total, perGuest } = calculateEstimate({
        listing,
        nights,
        guests,
        costs,
        rate
      });

      res.json({
        listing: listing.name,
        location: listing.location,
        nights,
        guests,
        currency,
        exchangeRate: rate,
        breakdown,
        total,
        perGuest,
        source: listing.source,
        dataCollected: listing.dataCollected,
        listingUrl: listing.listingUrl,
        feesEstimated: listing.feesEstimated,
        travelDays,
        travelCosts: {
          foodPerDayUSD: costs.food,
          transportationPerDayUSD: costs.transport,

          food: {
            provider: foodSource.provider,
            type: foodSource.type,
            url: foodSource.url,
            verified: costs.foodVerified,
            effectiveFrom: foodSource.effectiveFrom,
            effectiveUntil: foodSource.effectiveUntil
          },

          transportation: {
            provider: costs.transportProvider,
            type: costs.transportType,
            url: costs.transportSource,
            verified: costs.transportVerified
          }
        },
        disclaimer:
          (demoMode
            ? 'Accommodation listings are fictional demo data, not real ' +
              'listings or live prices. '
            : 'Accommodation prices are based on Inside Airbnb data. ') +
          'Food uses GSA-based budgeting benchmarks. ' +
          'Transportation is based on local public transit fares. ' +
          'Some expense rates are provisional. ' +
          'Cleaning fees, service fees and taxes are estimated. ' +
          'Actual prices and availability may vary.'
      });
    } catch (error) {
      console.error(error);
      res.status(503).json({ error: 'Unable to calculate estimate right now' });
    }
  });

  return app;
}

// Connect to MongoDB and start listening. Used when run directly.
async function startServer() {
  if (!process.env.MONGO_URL) {
    throw new Error('MONGO_URL is missing from .env');
  }

  // In demo mode, refuse to connect to anything other than a local host, even
  // if MONGO_URL was already set in the shell. This stops the demo from ever
  // reaching a remote or AWS database. Non-demo startup is unaffected.
  if (DEMO_MODE && !isLocalHost(process.env.MONGO_URL)) {
    throw new Error(
      `Demo mode refuses to connect to a non-local host ` +
      `("${parseHost(process.env.MONGO_URL)}"). Point MONGO_URL at a local ` +
      `MongoDB (see .env.demo) or disable DEMO_MODE.`
    );
  }

  const client = new MongoClient(process.env.MONGO_URL, {
    serverSelectionTimeoutMS: 5000
  });

  await client.connect();

  const db = client.db('airbnb');
  await db.command({ ping: 1 });

  console.log('Connected to MongoDB!');

  const app = createApp({ db });

  app.listen(PORT, () => {
    console.log(`App tier running on port ${PORT}`);
  });
}

// Only auto-start when run as the entry point, so tests can import createApp
// and exchangeRate without opening a database connection or a listener.
if (require.main === module) {
  startServer().catch(error => {
    console.error('Startup failed:', error);
    process.exit(1);
  });
}

module.exports = { createApp, exchangeRate, startServer };
