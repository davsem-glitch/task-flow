/* Shared browser helpers used by TaskFlow. */
(function () {
  'use strict';

  function escapeHTML(value) {
    return String(value ?? '').replace(/[&<>"']/g, (character) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[character]);
  }

  function createId(prefix = 'item') {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      return `${prefix}-${window.crypto.randomUUID()}`;
    }
    return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }

  function toDateInput(date = new Date()) {
    const current = new Date(date);
    const year = current.getFullYear();
    const month = String(current.getMonth() + 1).padStart(2, '0');
    const day = String(current.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  function parseLocalDate(value) {
    if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
    const [year, month, day] = value.split('-').map(Number);
    const date = new Date(year, month - 1, day);
    return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day ? date : null;
  }

  function formatDate(value, options = { month: 'short', day: 'numeric' }) {
    const date = parseLocalDate(value);
    return date ? date.toLocaleDateString(undefined, options) : 'No due date';
  }

  function formatDueDate(value) {
    if (!value) return 'No due date';
    const today = toDateInput();
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const tomorrowValue = toDateInput(tomorrow);
    if (value === today) return 'Today';
    if (value === tomorrowValue) return 'Tomorrow';
    return formatDate(value, { month: 'short', day: 'numeric', year: 'numeric' });
  }

  function isOverdue(task) {
    if (!task || task.status === 'completed' || !task.dueDate) return false;
    const today = toDateInput();
    if (task.dueDate < today) return true;
    if (task.dueDate > today || !task.dueTime) return false;
    return task.dueTime < new Date().toTimeString().slice(0, 5);
  }

  function formatTime(value) {
    if (!value || !/^\d{2}:\d{2}$/.test(value)) return '';
    const [hours, minutes] = value.split(':').map(Number);
    const date = new Date();
    date.setHours(hours, minutes, 0, 0);
    return date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  }

  function safeParseJSON(value, fallback) {
    try {
      return value ? JSON.parse(value) : fallback;
    } catch (error) {
      console.warn('TaskFlow found invalid saved JSON. Default data will be used.', error);
      return fallback;
    }
  }

  window.AppUtils = {
    escapeHTML,
    createId,
    toDateInput,
    parseLocalDate,
    formatDate,
    formatDueDate,
    formatTime,
    isOverdue,
    safeParseJSON
  };
}());
