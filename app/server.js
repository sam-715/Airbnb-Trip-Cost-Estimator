require('dotenv').config();
const express = require('express');
const app = express();

app.get('/api/health', (req, res) => res.json({ status: 'ok' }));

app.listen(process.env.PORT || 3000, () =>
  console.log(`App tier running on port ${process.env.PORT || 3000}`));
