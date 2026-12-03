const express = require('express');
const mongoose = require('mongoose');
const Todo = require('../models/Todo');

const router = express.Router();
const writableFields = [
  'title',
  'description',
  'category',
  'priority',
  'dueDate',
  'dueTime',
  'tags',
  'subtasks',
  'status',
  'createdAt',
  'completedAt'
];

const asyncRoute = (handler) => (req, res, next) => {
  Promise.resolve(handler(req, res, next)).catch(next);
};

function requireObjectBody(req, res, next) {
  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
    return res.status(400).json({ error: 'Request body must be a JSON object.' });
  }
  next();
}

function validateTodoId(req, res, next) {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ error: 'Invalid todo ID.' });
  }
  next();
}

function pickWritableFields(body) {
  return Object.fromEntries(writableFields
    .filter((field) => Object.prototype.hasOwnProperty.call(body, field))
    .map((field) => [field, body[field]]));
}

router.post('/import', requireObjectBody, asyncRoute(async (req, res) => {
  const { todos } = req.body;
  if (!Array.isArray(todos) || todos.length > 500) {
    return res.status(400).json({ error: 'Provide between 1 and 500 todos to import.' });
  }
  if (todos.length === 0 || todos.some((todo) => !todo || typeof todo !== 'object' || Array.isArray(todo))) {
    return res.status(400).json({ error: 'The import must contain at least one valid todo object.' });
  }
  if (await Todo.exists({})) {
    return res.status(409).json({ error: 'Todos already exist; legacy import is only allowed into an empty database.' });
  }

  const imported = await Todo.insertMany(todos.map(pickWritableFields), { ordered: true });
  res.status(201).json(imported);
}));

router.get('/', asyncRoute(async (_req, res) => {
  const todos = await Todo.find().sort({ createdAt: -1 });
  res.json(todos);
}));

router.patch('/category', requireObjectBody, asyncRoute(async (req, res) => {
  const { from, to } = req.body;
  if (typeof from !== 'string' || typeof to !== 'string' || !from.trim() || !to.trim() || to.length > 30) {
    return res.status(400).json({ error: 'Provide valid source and destination category names.' });
  }

  const result = await Todo.updateMany(
    { category: from },
    { $set: { category: to } },
    { runValidators: true }
  );
  res.json({ updated: result.modifiedCount });
}));

router.get('/:id', validateTodoId, asyncRoute(async (req, res) => {
  const todo = await Todo.findById(req.params.id);
  if (!todo) return res.status(404).json({ error: 'Todo not found.' });
  res.json(todo);
}));

router.post('/', requireObjectBody, asyncRoute(async (req, res) => {
  const todo = await Todo.create(pickWritableFields(req.body));
  res.status(201).json(todo);
}));

router.put('/:id', validateTodoId, requireObjectBody, asyncRoute(async (req, res) => {
  const todo = await Todo.findByIdAndUpdate(
    req.params.id,
    pickWritableFields(req.body),
    { new: true, runValidators: true }
  );
  if (!todo) return res.status(404).json({ error: 'Todo not found.' });
  res.json(todo);
}));

router.delete('/:id', validateTodoId, asyncRoute(async (req, res) => {
  const todo = await Todo.findByIdAndDelete(req.params.id);
  if (!todo) return res.status(404).json({ error: 'Todo not found.' });
  res.status(204).end();
}));

module.exports = router;
