# TaskFlow — Todo List & Productivity Workspace

TaskFlow is an upgraded version of the original Todo List project. It uses **HTML, CSS, and vanilla JavaScript**. Todos are stored through the Node.js API in MongoDB; categories, habits, and theme preferences remain in localStorage.

## Project structure

```text
todo-list-ui/
├── index.html
├── css/
│   └── style.css
├── js/
│   ├── app.js             # UI rendering, events, and application state
│   ├── todoService.js     # API-backed todo service and local category/habit storage
│   └── utils.js           # shared date, ID, and HTML helpers
└── README.md
```

## Features

- Task CRUD: create, edit, delete, complete, and restore tasks
- Task details: description, category, high/medium/low priority, due date/time, tags, and subtasks
- Search title, description, category, and tags
- Filter by task status, category, and priority; sort by due date, creation date, priority, or title
- Views: Overview, All Tasks, My Day, Upcoming, Completed, Overdue, Categories, Calendar, Habits, and Settings
- Dashboard: total, pending, completed, overdue, overall completion, today's progress, weekly activity chart, and upcoming tasks
- Category management: create, rename, recolor, and delete categories
- Calendar: weekly view with category filtering and task markers; select a date to add a task
- Habit tracker: create, edit, delete, check in daily, and track current streaks
- Pomodoro focus timer: 25 minutes with start, pause/resume, and reset
- Neon navy-and-cyan dark theme by default, with a switchable light theme saved in localStorage
- Confirmation dialogs, success/error toast messages, form validation, keyboard shortcuts, and responsive mobile navigation
- Todos survive page refreshes through MongoDB; categories, habits, and theme preferences use localStorage

## Run locally

1. Configure MongoDB in `todo-list-api/.env` using the API README. Keep that file private.
2. In a terminal, run the API from `todo-list-api`:

   ```powershell
   npm run dev
   ```

3. Start VS Code **Live Server** from this folder's `index.html`, using `http://127.0.0.1:5500` (the default allowed CORS origin).
4. Check `http://localhost:3000/api/health` to confirm the API and database are connected.

The frontend uses `http://localhost:3000/api` on `localhost` and `127.0.0.1`. On AWS Amplify, `TODO_API_BASE_URL` configures the API endpoint at build time through `amplify.yml`. Todos load from and save to the API; localStorage is read only for a one-time migration of older saved todos. Google Fonts require an internet connection.

## Deploy on AWS Amplify Hosting

Connect this repository to Amplify. In the monorepo settings set `AMPLIFY_MONOREPO_APP_ROOT` to `todo-list-ui`; the root `amplify.yml` builds and publishes that folder. After deploying the API with AWS SAM, set Amplify environment variable `TODO_API_BASE_URL` to the API Gateway `ApiUrl` output plus `/api`, then redeploy. This is a public API URL, not a secret. After Amplify creates its site URL, update the API stack's `FrontendOrigin` parameter to that exact origin and redeploy the API.

## Data storage and existing data

The todo service continues using the original key `taskflow_todos_v1`, so tasks saved by the earlier TaskFlow version can still be loaded. On a clean first launch, it also starts with the four sample tasks from the original project. Existing tasks are normalized to include optional fields such as tags, due time, and subtasks. Categories and habits are stored separately under `taskflow_categories_v1` and `taskflow_habits_v1`. The selected theme remains under `taskflow_theme_v1`.

Todos are loaded from and saved to the API. On the first load, if MongoDB has no todos, saved todos in this browser are imported once. The existing localStorage todo data is left in place as a backup. If MongoDB already contains todos, the local data is not imported. Categories, habits, and theme preference continue to be specific to this browser.

If the API is unavailable, the UI still loads local categories and habits, but Todo data cannot load or be saved until the backend is running. The task list shows a loading state while the API request is pending, distinguishes request failures from a genuinely empty list, and provides a retry action. Keep `npm run dev` open in a separate terminal while using the frontend locally.

## Main JavaScript responsibilities

- `js/utils.js`: date formatting, local date parsing, safe HTML escaping, ID generation, and overdue checks.
- `js/todoService.js`: todo API requests and local category/habit data access.
- `js/app.js`: app state, rendering, forms, filters, navigation, calendar, habits, Pomodoro timer, and theme behavior. It calls `TodoService` rather than reading or writing localStorage directly.

## Todo API

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/todos` | Get all todos |
| GET | `/api/todos/:id` | Get one todo |
| POST | `/api/todos` | Create a todo |
| PUT | `/api/todos/:id` | Update a todo |
| DELETE | `/api/todos/:id` | Delete a todo |
| PATCH | `/api/todos/category` | Rename/move a category on existing todos |

The backend source is in `../todo-list-api`. It currently provides todo endpoints only; categories and habits continue to use localStorage. Database credentials belong only in the backend `.env`, never in browser JavaScript or Git.
