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

Edit `.env` and set `MONGODB_URI` to your own MongoDB connection string. Never commit `.env` or share its password. `FRONTEND_ORIGIN` accepts comma-separated origins; the server allows the local Live Server origin and the deployed TaskFlow UI by default.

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
| GET | `/` | API welcome/status response |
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

## Deploy API on AWS Lambda + API Gateway

The `template.yaml` deploys the existing Express routes through AWS Lambda and an API Gateway HTTP API. This gives the browser a public HTTPS API URL. Install AWS SAM CLI, create the Secrets Manager secret described below, then from this directory run:

```powershell
.\prepare-aws.ps1
sam build --template-file template.yaml
sam deploy --guided --template-file .aws-sam\build\template.yaml
```

The preparation script copies only the Lambda source, routes, models, and package manifests into `.aws-package/`; it deliberately excludes `.env`.

Before deploying, create an AWS Secrets Manager secret named `taskflow/mongodb-uri` with the MongoDB Atlas connection string as its secret value. The AWS identity deploying the stack must be allowed to read that secret. The template injects the secret into Lambda as `MONGODB_URI`; do not commit `.env` or put credentials in the template. For the first deployment, `FrontendOrigin` can keep its default. After Amplify creates the UI, update the stack's `FrontendOrigin` to the exact Amplify site origin and redeploy.

Copy the `ApiUrl` output after deployment. Check `<ApiUrl>/api/health` for `{"status":"ok","database":"connected"}` and `<ApiUrl>/` for the welcome response. Ensure MongoDB Atlas Network Access permits the Lambda's outbound connections. Lambda outbound addresses are not fixed by default; for production, use a controlled egress IP setup rather than opening Atlas to every IP.
