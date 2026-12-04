/*
 * TaskFlow data service.
 * Todos use the REST API; categories and habits remain in localStorage.
 */
(function () {
  'use strict';

  const isLocalDevelopment = ['localhost', '127.0.0.1'].includes(window.location.hostname);
  const defaultApiBaseUrl = isLocalDevelopment
    ? 'http://localhost:3000/api'
    : '';
  const API_BASE_URL = (window.TODO_API_BASE_URL || defaultApiBaseUrl).replace(/\/+$/, '');
  if (!API_BASE_URL) {
    throw new Error('TODO_API_BASE_URL is not configured for this deployment.');
  }
  const TODO_MIGRATION_KEY = 'taskflow_todos_api_migrated_v1';
  const KEYS = {
    todos: 'taskflow_todos_v1',
    categories: 'taskflow_categories_v1',
    habits: 'taskflow_habits_v1'
  };

  function dateAfterDays(days) {
    const date = new Date();
    date.setDate(date.getDate() + days);
    return AppUtils.toDateInput(date);
  }

  // Keep the four starter examples from the original project for a first launch.
  const defaultTodos = [
    { id: 'seed-1', title: 'Finish the project proposal', description: 'Review the outline and prepare the final document.', category: 'Work', priority: 'high', dueDate: dateAfterDays(0), status: 'active', createdAt: Date.now() - 500000 },
    { id: 'seed-2', title: 'Practice JavaScript fundamentals', description: 'Spend 30 minutes reviewing arrays and functions.', category: 'Study', priority: 'medium', dueDate: dateAfterDays(1), status: 'active', createdAt: Date.now() - 400000 },
    { id: 'seed-3', title: 'Plan the week ahead', description: 'Write down the most important goals for this week.', category: 'Personal', priority: 'low', dueDate: dateAfterDays(3), status: 'completed', completedAt: Date.now() - 172800000, createdAt: Date.now() - 300000 },
    { id: 'seed-4', title: 'Read 10 pages of a book', description: 'A small step toward building a daily reading habit.', category: 'Personal', priority: 'low', dueDate: '', status: 'active', createdAt: Date.now() - 200000 }
  ];

  const defaultCategories = [
    { id: 'cat-work', name: 'Work', color: '#5793d3' },
    { id: 'cat-personal', name: 'Personal', color: '#8b79d9' },
    { id: 'cat-study', name: 'Study', color: '#e3a04f' },
    { id: 'cat-shopping', name: 'Shopping', color: '#d8799b' },
    { id: 'cat-health', name: 'Health', color: '#39a982' }
  ];

  function readCollection(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (raw === null) return fallback.map((item) => ({ ...item }));
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) throw new TypeError(`Saved ${key} data is not a list.`);
      return parsed;
    } catch (error) {
      console.warn(`Could not load ${key}. Using safe defaults.`, error);
      return fallback.map((item) => ({ ...item }));
    }
  }

  function writeCollection(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (error) {
      console.error(`Could not save ${key}:`, error);
      throw new Error('Your browser could not save this change. Check available storage space.');
    }
  }

  function normalizeTodo(todo) {
    const item = todo && typeof todo === 'object' ? todo : {};
    return {
      id: String(item.id || AppUtils.createId('task')),
      title: String(item.title || 'Untitled task'),
      description: String(item.description || ''),
      category: String(item.category || 'Personal'),
      priority: ['high', 'medium', 'low'].includes(item.priority) ? item.priority : 'medium',
      dueDate: typeof item.dueDate === 'string' ? item.dueDate : '',
      dueTime: typeof item.dueTime === 'string' ? item.dueTime : '',
      tags: Array.isArray(item.tags) ? item.tags.map(String).filter(Boolean) : [],
      subtasks: Array.isArray(item.subtasks) ? item.subtasks.map((subtask) => {
        const entry = subtask && typeof subtask === 'object' ? subtask : {};
        return {
          id: String(entry.id || AppUtils.createId('subtask')),
          title: String(entry.title || ''),
          completed: Boolean(entry.completed)
        };
      }).filter((subtask) => subtask.title) : [],
      status: item.status === 'completed' ? 'completed' : 'active',
      createdAt: Number(item.createdAt) || Date.now(),
      completedAt: Number(item.completedAt) || null
    };
  }

  function normalizeCategory(category) {
    const item = category && typeof category === 'object' ? category : {};
    return {
      id: String(item.id || AppUtils.createId('category')),
      name: String(item.name || 'New category').trim(),
      color: /^#[0-9a-f]{6}$/i.test(item.color || '') ? item.color : '#8b79d9'
    };
  }

  function normalizeHabit(habit) {
    const item = habit && typeof habit === 'object' ? habit : {};
    return {
      id: String(item.id || AppUtils.createId('habit')),
      name: String(item.name || 'New habit'),
      completions: Array.isArray(item.completions) ? [...new Set(item.completions.filter((date) => /^\d{4}-\d{2}-\d{2}$/.test(date)))].sort() : [],
      createdAt: Number(item.createdAt) || Date.now()
    };
  }

  let tasks = readCollection(KEYS.todos, defaultTodos).map(normalizeTodo);
  let categories = readCollection(KEYS.categories, defaultCategories).map(normalizeCategory);
  let habits = readCollection(KEYS.habits, []).map(normalizeHabit);

  // Migrate older tasks' custom categories into the category list rather than losing them.
  const knownNames = new Set(categories.map((category) => category.name.toLowerCase()));
  tasks.forEach((task) => {
    if (!knownNames.has(task.category.toLowerCase())) {
      const color = defaultCategories.find((category) => category.name.toLowerCase() === task.category.toLowerCase())?.color || '#8b79d9';
      categories.push({ id: AppUtils.createId('category'), name: task.category, color });
      knownNames.add(task.category.toLowerCase());
    }
  });

  function persistCategories() { writeCollection(KEYS.categories, categories); }
  function persistHabits() { writeCollection(KEYS.habits, habits); }

  async function apiRequest(path, options = {}) {
    const requestOptions = { ...options, headers: { ...(options.headers || {}) } };
    if (options.body !== undefined) requestOptions.headers['Content-Type'] = 'application/json';

    let response;
    try {
      response = await fetch(`${API_BASE_URL}${path}`, requestOptions);
    } catch (_error) {
      throw new Error(`Could not connect to the Todo API at ${API_BASE_URL}. Make sure the backend is running.`);
    }

    const responseText = response.status === 204 ? '' : await response.text();
    let result = null;
    if (responseText) {
      try {
        result = JSON.parse(responseText);
      } catch (_error) {
        result = { error: responseText };
      }
    }

    if (!response.ok) {
      const error = new Error(result?.error || `Todo API request failed (${response.status}).`);
      error.status = response.status;
      throw error;
    }
    return result;
  }

  function todoPayload(todo) {
    const { id, ...payload } = normalizeTodo(todo);
    return payload;
  }

  function readSavedTodosForMigration() {
    try {
      const raw = localStorage.getItem(KEYS.todos);
      if (raw === null) return [];
      const saved = JSON.parse(raw);
      if (!Array.isArray(saved)) throw new TypeError('Saved todo data is not a list.');
      return saved.map(normalizeTodo);
    } catch (error) {
      console.warn('Could not read saved todos for API migration.', error);
      return [];
    }
  }

  function migrationAlreadyChecked() {
    try {
      return localStorage.getItem(TODO_MIGRATION_KEY) === 'true';
    } catch (error) {
      console.warn('Could not check the todo migration status.', error);
      return true;
    }
  }

  function markMigrationChecked() {
    try {
      localStorage.setItem(TODO_MIGRATION_KEY, 'true');
    } catch (error) {
      console.warn('Could not save the todo migration status.', error);
    }
  }

  function syncCategoriesFromTodos(todoList) {
    const knownNames = new Set(categories.map((category) => category.name.toLowerCase()));
    let changed = false;
    todoList.forEach((task) => {
      if (!knownNames.has(task.category.toLowerCase())) {
        const color = defaultCategories.find((category) => category.name.toLowerCase() === task.category.toLowerCase())?.color || '#8b79d9';
        categories.push({ id: AppUtils.createId('category'), name: task.category, color });
        knownNames.add(task.category.toLowerCase());
        changed = true;
      }
    });
    if (changed) persistCategories();
  }

  async function updateTodoCategory(from, to) {
    await apiRequest('/todos/category', {
      method: 'PATCH',
      body: JSON.stringify({ from, to })
    });
    tasks = tasks.map((task) => task.category === from ? { ...task, category: to } : task);
  }

  const service = {
    async getTodos() {
      let remoteTodos = await apiRequest('/todos');
      if (!Array.isArray(remoteTodos)) throw new Error('The Todo API returned an invalid todo list.');

      if (!migrationAlreadyChecked()) {
        if (remoteTodos.length === 0) {
          const savedTodos = readSavedTodosForMigration();
          if (savedTodos.length) {
            try {
              await apiRequest('/todos/import', {
                method: 'POST',
                body: JSON.stringify({ todos: savedTodos.map(todoPayload) })
              });
            } catch (error) {
              if (error.status !== 409) throw error;
            }
            remoteTodos = await apiRequest('/todos');
          }
        }
        markMigrationChecked();
      }

      tasks = remoteTodos.map(normalizeTodo);
      syncCategoriesFromTodos(tasks);
      return tasks.map((task) => ({ ...task, tags: [...task.tags], subtasks: task.subtasks.map((item) => ({ ...item })) }));
    },
    async getTodoById(id) {
      try {
        return normalizeTodo(await apiRequest(`/todos/${encodeURIComponent(id)}`));
      } catch (error) {
        if (error.status === 404) return null;
        throw error;
      }
    },
    async createTodo(todo) {
      const created = normalizeTodo(await apiRequest('/todos', {
        method: 'POST',
        body: JSON.stringify(todoPayload({ ...todo, createdAt: Date.now() }))
      }));
      tasks.unshift(created);
      return { ...created };
    },
    async updateTodo(id, changes) {
      const updated = normalizeTodo(await apiRequest(`/todos/${encodeURIComponent(id)}`, {
        method: 'PUT',
        body: JSON.stringify(changes)
      }));
      tasks = tasks.map((task) => task.id === id ? updated : task);
      return { ...updated };
    },
    async deleteTodo(id) {
      try {
        await apiRequest(`/todos/${encodeURIComponent(id)}`, { method: 'DELETE' });
      } catch (error) {
        if (error.status === 404) return false;
        throw error;
      }
      tasks = tasks.filter((task) => task.id !== id);
      return true;
    },

    async getCategories() { return categories.map((category) => ({ ...category })); },
    async createCategory(data) {
      const name = String(data.name || '').trim();
      if (!name) throw new Error('Enter a category name.');
      if (categories.some((item) => item.name.toLowerCase() === name.toLowerCase())) throw new Error('A category with this name already exists.');
      const category = normalizeCategory({ ...data, id: AppUtils.createId('category'), name });
      categories.push(category);
      persistCategories();
      return { ...category };
    },
    async updateCategory(id, data) {
      const index = categories.findIndex((item) => item.id === id);
      if (index < 0) throw new Error('This category could not be found.');
      const name = String(data.name || '').trim();
      if (!name) throw new Error('Enter a category name.');
      if (categories.some((item) => item.id !== id && item.name.toLowerCase() === name.toLowerCase())) throw new Error('A category with this name already exists.');
      const oldName = categories[index].name;
      await updateTodoCategory(oldName, name);
      categories[index] = normalizeCategory({ ...categories[index], ...data, id, name });
      persistCategories();
      return { ...categories[index] };
    },
    async deleteCategory(id) {
      const category = categories.find((item) => item.id === id);
      if (!category) return false;
      // Tasks stay safe and are moved to Personal when their category is removed.
      const remaining = categories.filter((item) => item.id !== id);
      const fallback = remaining.find((item) => item.name === 'Personal')?.name || remaining[0]?.name || 'Personal';
      await updateTodoCategory(category.name, fallback);
      categories = remaining;
      persistCategories();
      return true;
    },

    async getHabits() { return habits.map((habit) => ({ ...habit, completions: [...habit.completions] })); },
    async createHabit(data) {
      const name = String(data.name || '').trim();
      if (!name) throw new Error('Enter a habit name.');
      if (habits.some((item) => item.name.toLowerCase() === name.toLowerCase())) throw new Error('This habit already exists.');
      const habit = normalizeHabit({ id: AppUtils.createId('habit'), name, createdAt: Date.now(), completions: [] });
      habits.push(habit);
      persistHabits();
      return { ...habit };
    },
    async updateHabit(id, changes) {
      const index = habits.findIndex((habit) => habit.id === id);
      if (index < 0) throw new Error('This habit could not be found.');
      habits[index] = normalizeHabit({ ...habits[index], ...changes, id });
      persistHabits();
      return { ...habits[index] };
    },
    async deleteHabit(id) {
      const before = habits.length;
      habits = habits.filter((habit) => habit.id !== id);
      if (before === habits.length) return false;
      persistHabits();
      return true;
    }
  };

  window.TodoService = service;
}());
