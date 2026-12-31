# api_phoenix

## Description

api_phoenix is a RESTful API built with Node.js, Express, and MongoDB. It provides endpoints for managing assets, projects, tasks, and transactions with JWT authentication and GitHub OAuth support.

## Features

- 🔐 JWT Authentication
- 🔑 GitHub OAuth Integration
- 🛡️ Security middleware (Helmet, CORS, XSS protection, Rate limiting)
- 🐳 Docker support for development and production
- 📊 RESTful API design

## Technologies Used

- Node.js
- Express
- MongoDB with Mongoose
- JSON Web Tokens (JWT)
- Passport.js (GitHub OAuth)
- bcryptjs
- Helmet, CORS, XSS-Clean
- Docker

## Installation

1. Clone the repository:

   ```bash
   git clone https://github.com/Monnyka/api_phoenix.git
   cd api_phoenix
   ```

2. Install dependencies:

   ```bash
   npm install
   ```

3. Set up environment variables:

   Create `src/config/.env` with the following variables:

   ```env
   PORT=3000
   MONGOURL=your_mongo_connection_string
   DBNAME=phoenix
   JWT_SECRET=your_jwt_secret
   JWT_LIFETIME=30d
   GITHUB_CLIENT_ID=your_github_client_id
   GITHUB_CLIENT_SECRET=your_github_client_secret
   GITHUB_CALLBACK_URL=your_callback_url
   SESSION_SECRET=your_session_secret
   REFRESH_TOKEN_SECRET=your_refresh_token_secret
   REFRESH_TOKEN_LIFETIME=7d
   ```

## Usage

### Local Development

Start the server with hot-reload:

```bash
npm run dev
```

Or start in production mode:

```bash
npm start
```

The API will be running on port 3000 (or the port specified in your `.env` file).

### Docker

For Docker setup instructions, see [DOCKER.md](DOCKER.md).

Quick start with Docker:

```bash
# Development mode with hot-reload
npm run docker:dev

# Production mode
npm run docker:prod
```

## API Endpoints

| Resource       | Base URL              | Authentication |
| -------------- | --------------------- | -------------- |
| Authentication | `/api/v1/auth`        | No             |
| Profile        | `/api/v1/profile`     | Yes (JWT)      |
| Tasks          | `/api/v1/tasks`       | Yes (JWT)      |
| Projects       | `/api/v1/projects`    | Yes (JWT)      |
| Assets         | `/api/v1/assets`      | Yes (JWT)      |
| Transactions   | `/api/v1/transactions`| Yes (JWT)      |
| Posters        | `/api/v1/posters`     | Yes (JWT, role `Admin` or `media`) |

## Poster scanner

Downloads posters and fanart, writes Plex `.nfo` files and renames videos for
movie folders (named like `ADN-735`) under `MEDIA_ROOT`.

**Setup**

- Local: set `MEDIA_ROOT=/path/to/movies` in `src/config/.env`.
- Docker: set `MEDIA_HOST_PATH=/path/to/movies` in the shell or in a `.env` file
  next to `docker-compose.yml`. The container runs as uid 1001, which needs
  write access to that folder.

Users get access through their `role` (`Admin` or `media`), set in the database.

**Endpoints** (paths are relative to `MEDIA_ROOT`)

| Method and path              | Purpose |
| ---------------------------- | ------- |
| `GET /browse?path=`          | List subfolders |
| `POST /scan`                 | Start a scan. Body: `directory`, `createNfo`, `updateNfo`, `rename`, `preview` |
| `GET /scan?since=0`          | Status and log lines. Pass the returned `next` as `since` |
| `POST /scan/stop`            | Stop the running scan |

`preview` is on unless the body sends `"preview": false`. It only affects
renaming: posters and `.nfo` files are still written. Renames are recorded in
`MEDIA_ROOT/.rename-log.tsv` (old path, tab, new path). One scan runs at a time,
and its log is kept in memory until the next scan or a restart.

## Available Scripts

| Script              | Description                          |
| ------------------- | ------------------------------------ |
| `npm start`         | Start the server                     |
| `npm run dev`       | Start with nodemon (hot-reload)      |
| `npm run docker:dev`| Run in Docker development mode       |
| `npm run docker:prod`| Run in Docker production mode       |
| `npm run docker:logs`| View Docker container logs          |

## Git Workflow

1. Create a feature branch:

   ```bash
   git switch -c feature-name
   ```

2. Switch to master branch:

   ```bash
   git switch master
   ```

3. Merge feature branch to master:

   ```bash
   git merge feature-name
   ```

## License

ISC
