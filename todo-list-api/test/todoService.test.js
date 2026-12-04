// Runtime validation coverage for API-backed todo operations.
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import mongoose from 'mongoose';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const serviceSource = readFileSync(
  resolve(dirname(fileURLToPath(import.meta.url)), '../../todo-list-ui/js/todoService.js'),
  'utf8'
);

function createService(hostname, fetchMock, configuredApiUrl = '') {
  const storedValues = new Map();
  const localStorage = {
    getItem: vi.fn((key) => storedValues.get(key) ?? null),
    setItem: vi.fn((key, value) => storedValues.set(key, value))
  };
  const window = { location: { hostname }, TODO_API_BASE_URL: configuredApiUrl };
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
    const { service, localStorage } = createService(
      'task-flow.amplifyapp.com',
      fetchMock,
      'https://api.example.aws/api'
    );

    await expect(service.getTodos()).resolves.toMatchObject([{ id: 'todo-1', title: 'From MongoDB' }]);

    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.example.aws/api/todos',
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
    const networkService = createService(
      'task-flow.amplifyapp.com',
      networkFailure,
      'https://api.example.aws/api'
    ).service;
    await expect(networkService.getTodos()).rejects.toThrow('Could not connect to the Todo API');

    const apiFailure = vi.fn().mockResolvedValue(jsonResponse({ error: 'Database unavailable.' }, 503));
    const apiService = createService(
      'task-flow.amplifyapp.com',
      apiFailure,
      'https://api.example.aws/api'
    ).service;
    await expect(apiService.getTodos()).rejects.toThrow('Database unavailable.');
  });

  it('serves the Express welcome route through the Lambda adapter with CORS', async () => {
    process.env.MONGODB_URI = 'mongodb://unused-in-test';
    process.env.FRONTEND_ORIGIN = 'https://ui.example.test';
    const apiRequire = createRequire(import.meta.url);
    const handler = apiRequire('../lambda.js').handler;
    vi.spyOn(mongoose, 'connect').mockResolvedValue(mongoose);

    const response = await handler({
      version: '2.0',
      routeKey: 'GET /',
      rawPath: '/',
      rawQueryString: '',
      headers: { origin: 'https://ui.example.test' },
      requestContext: {
        http: { method: 'GET', path: '/', protocol: 'HTTP/1.1', sourceIp: '127.0.0.1' }
      },
      isBase64Encoded: false
    }, { callbackWaitsForEmptyEventLoop: true });

    expect(response.statusCode).toBe(200);
    expect(response.headers['access-control-allow-origin']).toBe('https://ui.example.test');
    expect(JSON.parse(response.body)).toMatchObject({ name: 'TaskFlow Todo API', status: 'ok' });
  });
});
