// Runtime validation coverage for API-backed todo operations.
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const serviceSource = readFileSync(
  resolve(dirname(fileURLToPath(import.meta.url)), '../../todo-list-ui/js/todoService.js'),
  'utf8'
);

function createService(hostname, fetchMock) {
  const storedValues = new Map();
  const localStorage = {
    getItem: vi.fn((key) => storedValues.get(key) ?? null),
    setItem: vi.fn((key, value) => storedValues.set(key, value))
  };
  const window = { location: { hostname } };
  const AppUtils = {
    createId: (prefix) => `${prefix}-test-id`,
    toDateInput: () => '2026-12-04'
  };

  runInNewContext(serviceSource, { window, localStorage, AppUtils, fetch: fetchMock });
  return { service: window.TodoService, localStorage };
}

function jsonResponse(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(body)
  };
}

describe('TodoService API integration', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('loads production todos from the API without saving them to localStorage', async () => {
    const todos = [{ id: 'todo-1', title: 'From MongoDB', status: 'active' }];
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(todos));
    const { service, localStorage } = createService('todo-list-ui-jco7.onrender.com', fetchMock);

    await expect(service.getTodos()).resolves.toMatchObject([{ id: 'todo-1', title: 'From MongoDB' }]);

    expect(fetchMock).toHaveBeenCalledWith(
      'https://backend-vpzh.onrender.com/api/todos',
      expect.any(Object)
    );
    expect(localStorage.setItem).not.toHaveBeenCalledWith('taskflow_todos_v1', expect.anything());
  });

  it('uses the local API for localhost and sends creates to the backend', async () => {
    const created = { id: 'mongo-todo-id', title: 'Created on the API', status: 'active' };
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(created, 201));
    const { service } = createService('127.0.0.1', fetchMock);

    await expect(service.createTodo({ title: created.title })).resolves.toMatchObject({ id: created.id });

    expect(fetchMock).toHaveBeenCalledWith(
      'http://localhost:3000/api/todos',
      expect.objectContaining({ method: 'POST' })
    );
  });

  it('surfaces network and API failures to callers', async () => {
    const networkFailure = vi.fn().mockRejectedValue(new TypeError('offline'));
    const networkService = createService('todo-list-ui-jco7.onrender.com', networkFailure).service;
    await expect(networkService.getTodos()).rejects.toThrow('Could not connect to the Todo API');

    const apiFailure = vi.fn().mockResolvedValue(jsonResponse({ error: 'Database unavailable.' }, 503));
    const apiService = createService('todo-list-ui-jco7.onrender.com', apiFailure).service;
    await expect(apiService.getTodos()).rejects.toThrow('Database unavailable.');
  });
});
