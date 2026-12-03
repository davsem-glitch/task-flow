const mongoose = require('mongoose');

const subtaskSchema = new mongoose.Schema({
  id: { type: String, required: true, trim: true },
  title: { type: String, required: true, trim: true, maxlength: 120 },
  completed: { type: Boolean, default: false }
}, { _id: false });

const todoSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, maxlength: 120 },
  description: { type: String, trim: true, maxlength: 500, default: '' },
  category: { type: String, trim: true, maxlength: 30, default: 'Personal' },
  priority: { type: String, enum: ['high', 'medium', 'low'], default: 'medium' },
  dueDate: { type: String, match: /^(?:\d{4}-\d{2}-\d{2})?$/, default: '' },
  dueTime: { type: String, match: /^(?:(?:[01]\d|2[0-3]):[0-5]\d)?$/, default: '' },
  tags: { type: [String], default: [] },
  subtasks: { type: [subtaskSchema], default: [] },
  status: { type: String, enum: ['active', 'completed'], default: 'active' },
  createdAt: { type: Number, default: Date.now },
  completedAt: { type: Number, default: null }
}, { versionKey: false });

todoSchema.set('toJSON', {
  transform(_document, result) {
    result.id = result._id.toString();
    delete result._id;
    return result;
  }
});

module.exports = mongoose.model('Todo', todoSchema);
