# TaskFlow Todo API

Express and MongoDB REST API for TaskFlow todos. It uses the same todo field names and returns `id` (instead of MongoDB's `_id`) for the existing frontend.

## Requirements

- Node.js 18 or newer
- A MongoDB database (MongoDB Atlas works)

## Run locally

From this directory:

```powershell
npm install
Copy-Item .env.example .env
```

Edit `.env` and set `MONGODB_URI` to your own MongoDB connection string. Never commit `.env` or share its password. Set `FRONTEND_ORIGIN` to the exact origin used by Live Server; its default is `http://127.0.0.1:5500`.

Start the API:

```powershell
npm run dev
```

The API listens on `http://localhost:3000`. Check `GET /api/health` to verify the server and database connection.

## Endpoints

| Method | Path | Result |
|---|---|---|
| GET | `/api/todos` | List todos |
| GET | `/api/todos/:id` | Get one todo |
| POST | `/api/todos` | Create a todo; returns `201` |
| PUT | `/api/todos/:id` | Update a todo |
| DELETE | `/api/todos/:id` | Delete a todo; returns `204` |
| PATCH | `/api/todos/category` | Rename/move todos to a category; body: `{"from":"Old","to":"New"}` |
| POST | `/api/todos/import` | Import legacy todos only when the database has no todos |
| GET | `/api/health` | Check API and database connection |

Example create request:

```json
{
  "title": "Finish homework",
  "description": "",
  "category": "Study",
  "priority": "high",
  "dueDate": "2026-12-10",
  "dueTime": "",
  "tags": [],
  "subtasks": [],
  "status": "active",
  "completedAt": null
}
```

This backend currently handles todos only. The frontend's categories and habits still use localStorage until their API endpoints are added and the frontend service is updated.

The frontend connects to `http://localhost:3000/api` by default. When its first request finds an empty API, it imports saved todos from that browser once; the original localStorage records remain as a backup. Start the frontend through Live Server at the origin listed in `FRONTEND_ORIGIN`.
