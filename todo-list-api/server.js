require('dotenv').config();

const express = require('express');
const mongoose = require('mongoose');
const app = require('./app');

if (!process.env.MONGODB_URI) {
  throw new Error('MONGODB_URI is required. Copy .env.example to .env and configure it.');
}

async function start() {
  await mongoose.connect(process.env.MONGODB_URI);
  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`Todo API listening on port ${port}`);
  });
}

if (require.main === module) {
  start().catch((error) => {
    console.error('Could not start the Todo API:', error);
    process.exitCode = 1;
  });
}

module.exports = start;
