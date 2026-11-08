const path = require('path');
require('dotenv').config({
  path: path.join(__dirname, '../.env')
});

const express = require('express');
const { MongoClient } = require('mongodb');

const app = express();
const PORT = process.env.PORT || 3000;

const client = new MongoClient(process.env.MONGO_URI);

async function startServer() {
  try {
    await client.connect();
    await client.db('airbnb').command({ ping: 1 });

    console.log('Connected to MongoDB!');

    const db = client.db('airbnb');

    app.get('/api/health', (req, res) => {
      res.json({ status: 'ok', database: 'connected' });
    });

    app.get('/api/listings', async (req, res) => {
      try {
        const listings = await db.collection('listings')
          .find({})
          .limit(20)
          .toArray();

        res.json(listings);
      } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Database error' });
      }
    });

    app.listen(PORT, () => {
      console.log(`App tier running on port ${PORT}`);
    });

  } catch (error) {
    console.error('MongoDB error:', error);
    process.exit(1);
  }
}

startServer();