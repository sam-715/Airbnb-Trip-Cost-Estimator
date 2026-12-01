const path = require('path');
require('dotenv').config({
  path: path.join(__dirname, '../.env')
});

const express = require('express');
const { MongoClient, ObjectId } = require('mongodb');

const app = express();
const PORT = process.env.PORT || 3000;

if (!process.env.MONGO_URL) {
  throw new Error('MONGO_URL is missing from .env');
}

const client = new MongoClient(process.env.MONGO_URL, {
  serverSelectionTimeoutMS: 5000
});

const round = n => Math.round(n * 100) / 100;

// Estimated daily expenses per guest in USD.
const dailyCosts = {
  'new york': { food: 55, transport: 25 },
  'los angeles': { food: 50, transport: 25 },
  'san francisco': { food: 60, transport: 25 },
  'seattle': { food: 50, transport: 20 },
  'chicago': { food: 45, transport: 20 },
  'washington': { food: 50, transport: 20 },
  'boston': { food: 50, transport: 20 },
  'denver': { food: 45, transport: 15 }
};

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

async function startServer() {
  await client.connect();

  const db = client.db('airbnb');
  await db.command({ ping: 1 });

  console.log('Connected to MongoDB!');

  app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', database: 'connected' });
  });

  
  app.get('/api/destinations', async (req, res) => {
    try {
      const destinations = await db.collection('listings')
        .aggregate([
          {
            $match: {
              source: 'Inside Airbnb'
            }
          },
          {
            $group: {
              _id: '$location',
              total: { $sum: 1 }
            }
          },
          {
            $sort: { _id: 1 }
          }
        ])
        .toArray();

      res.json(destinations.map(item => ({
        location: item._id,
        total: item.total
      })));

    } catch (error) {
      console.error(error);
      res.status(500).json({
        error: 'Unable to grab destinations'
      });
    }
  });


  
  app.get('/api/listings', async (req, res) => {
    try {
      const city = String(req.query.city || '').trim();
      const guests = Number(req.query.guests || 1);

      if (!Number.isInteger(guests) || guests < 1) {
        return res.status(400).json({
          error: 'Invalid number of guests'
        });
      }

      const filter = {
        source: 'Inside Airbnb',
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
      res.status(500).json({
        error: 'Unable to retrieve listings'
      });
    }
  });


  app.get('/api/estimate', async (req, res) => {
    try {
      const { listingId, checkIn, checkOut } = req.query;
      const guests = Number(req.query.guests);
      const currency = String(req.query.currency || 'USD')
        .toUpperCase();

      if (!ObjectId.isValid(listingId || '')) {
        return res.status(400).json({
          error: 'Invalid listing ID'
        });
      }

      if (!Number.isInteger(guests) || guests < 1) {
        return res.status(400).json({
          error: 'Enter a valid number of guests'
        });
      }

      if (!['USD', 'EUR', 'GBP', 'CAD'].includes(currency)) {
        return res.status(400).json({
          error: 'Unsupported currency'
        });
      }

      const datePattern = /^\d{4}-\d{2}-\d{2}$/;

      if (!datePattern.test(checkIn || '') ||
          !datePattern.test(checkOut || '')) {
        return res.status(400).json({
          error: 'Enter valid dates'
        });
      }

      const start = Date.parse(checkIn + 'T00:00:00Z');
      const end = Date.parse(checkOut + 'T00:00:00Z');

      if (!Number.isFinite(start) || !Number.isFinite(end) ||
          new Date(start).toISOString().slice(0, 10) !== checkIn ||
          new Date(end).toISOString().slice(0, 10) !== checkOut) {
        return res.status(400).json({
          error: 'Invalid calendar dates'
        });
      }

      const nights = (end - start) / 86400000;
      const today = new Date().toISOString().slice(0, 10);

      if (checkIn < today || nights < 1 || nights > 30) {
        return res.status(400).json({
          error: 'Select future dates for 1–30 nights'
        });
      }

      const doc = await db.collection('listings')
          .findOne({
            _id: new ObjectId(listingId),
            source: 'Inside Airbnb'
          });

      if (!doc) {
        return res.status(404).json({
          error: 'Listing not found'
        });
      }

      const listing = normalizeListing(doc);

      if (guests > listing.maxGuests) {
        return res.status(400).json({
          error: `Maximum ${listing.maxGuests} guests allowed`
        });
      }

      if (!Number.isFinite(listing.nightlyRate) ||
          listing.nightlyRate < 0) {
        return res.status(422).json({
          error: 'Listing has an invalid nightly rate'
        });
      }

      const location = listing.location.toLowerCase().trim();

      const city = location.split(',')[0].trim();

      const costs = dailyCosts[city] || {
         food: 45,
          transport: 20
      };

      console.log(`Using daily costs for ${listing.location}:`, costs);

      const lodging = listing.nightlyRate * nights;
      const cleaning = listing.cleaningFee;
      const service = listing.serviceFee;
      const taxes = (lodging + cleaning + service) * listing.taxRate;
      const food = costs.food * guests * nights;
      const transport = costs.transport * guests * nights;

      const totalUSD =
        lodging + cleaning + service + taxes + food + transport;

      const rate = await exchangeRate(currency);
      const convert = value => round(value * rate);

      res.json({
        listing: listing.name,
        location: listing.location,
        nights,
        guests,
        currency,
        exchangeRate: rate,
        breakdown: {
          lodging: convert(lodging),
          cleaning: convert(cleaning),
          service: convert(service),
          taxes: convert(taxes),
          food: convert(food),
          transportation: convert(transport)
        },
        total: convert(totalUSD),
        perGuest: convert(totalUSD / guests),
        source: listing.source,
        dataCollected: listing.dataCollected,
        listingUrl: listing.listingUrl,
        feesEstimated: listing.feesEstimated,
        disclaimer:
          'Nightly rates are based on Inside Airbnb data. ' +
          'Cleaning fees, service fees, taxes, food and transportation ' +
          'are estimates. Prices and availability are not guaranteed.'
      });

    } catch (error) {
      console.error(error);
      res.status(503).json({
        error: 'Unable to calculate estimate right now'
      });
    }
  });

  app.listen(PORT, () => {
    console.log(`App tier running on port ${PORT}`);
  });
}

startServer().catch(error => {
  console.error('Startup failed:', error);
  process.exit(1);
});