require('dotenv').config();

const cors = require('cors');
const express = require('express');
const mongoose = require('mongoose');
const todosRouter = require('./routes/todos');

if (!process.env.MONGODB_URI) {
  throw new Error('MONGODB_URI is required. Copy .env.example to .env and configure it.');
}

const app = express();
const defaultFrontendOrigins = [
  'http://127.0.0.1:5500',
  'https://todo-list-ui-jco7.onrender.com'
];

function normalizeOrigin(origin) {
  try {
    return new URL(origin).origin;
  } catch (_error) {
    return origin.trim().replace(/\/+$/, '');
  }
}

const configuredFrontendOrigins = (process.env.FRONTEND_ORIGIN || '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);
const allowedOrigins = [...new Set([
  ...defaultFrontendOrigins,
  ...configuredFrontendOrigins
].map(normalizeOrigin))];

app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(normalizeOrigin(origin))) return callback(null, true);
    callback(new Error('This frontend origin is not allowed by CORS.'));
  }
}));
app.use(express.json({ limit: '1mb' }));

app.get('/', (_req, res) => {
  res.json({
    name: 'TaskFlow Todo API',
    status: 'ok',
    health: '/api/health'
  });
});

app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    database: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected'
  });
});

app.use('/api/todos', todosRouter);

app.use((_req, res) => {
  res.status(404).json({ error: 'Route not found.' });
});

app.use((error, _req, res, _next) => {
  if (error.name === 'ValidationError') {
    return res.status(400).json({ error: error.message });
  }

  if (error.status === 400 && error.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Request body contains invalid JSON.' });
  }

  console.error('API request failed:', error);
  res.status(500).json({ error: 'Internal server error.' });
});

async function start() {
  await mongoose.connect(process.env.MONGODB_URI);
  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`Todo API listening on port ${port}`);
  });
}

start().catch((error) => {
  console.error('Could not start the Todo API:', error);
  process.exitCode = 1;
});
