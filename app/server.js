const path = require('path');

require('dotenv').config({
  path: path.join(__dirname, '../.env')
});

const express = require('express');
const { MongoClient } = require('mongodb');

const app = express();
const PORT = process.env.PORT || 3000;

const client = new MongoClient(process.env.MONGO_URL);

async function startServer() {
  try {
    await client.connect();
    await client.db('airbnb').command({ ping: 1 });

    console.log('Connected to MongoDB successfully!');

    app.get('/api/health', (req, res) => {
      res.json({ status: 'ok', database: 'connected' });
    });

    app.listen(PORT, () => {
      console.log(`App server running on port ${PORT}`);
    });
  } catch (error) {
    console.error('MongoDB connection failed:', error);
    process.exit(1);
  }
}

startServer();
