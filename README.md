# Announcements Board REST API (production-ready)

A pure JSON REST API for an announcements board, built as a Node.js course assignment.
This version extends the previous one with security, logging, photo uploads and tests.

Anonymous visitors can browse and view announcements. Registered users can create announcements (optionally with a photo) and edit or delete only their own.

## What is new in this version

- **Security**: helmet (secure HTTP headers), CORS (only origins from `ALLOWED_ORIGINS`), rate limiting on auth routes (10 requests per IP per 15 minutes, then `429`)
- **Logging**: pino + pino-http. Every HTTP request is logged; controllers log registration, login, logout, failed logins, announcement create/update/delete and photo uploads. Tokens and passwords are redacted from logs
- **Photos**: `POST` and `PATCH /announcements` accept `multipart/form-data` with an optional `image` file. Multer stores it temporarily in `uploads/`, it is uploaded to Cloudinary, the local file is deleted, and only the image URL is saved in the database (`imageUrl`, optional). When a photo is replaced or the announcement is deleted, the old image is removed from Cloudinary
- **Tests**: Vitest + Supertest (unit and integration tests)

## Tech stack

| Technology | Purpose |
| --- | --- |
| Node.js 22 + TypeScript | Runtime and language |
| Express 5 | Web framework |
| Prisma 7 + PostgreSQL 16 | ORM and database |
| Zod | Input validation |
| bcrypt, jsonwebtoken | Password hashing, JWT authentication |
| helmet, cors, express-rate-limit | Security |
| pino, pino-http, pino-pretty | Logging |
| multer, Cloudinary | Photo uploads |
| Vitest, Supertest | Testing |
| @asteasolutions/zod-to-openapi + swagger-ui-express | API documentation |
| Docker | Local PostgreSQL |

## Getting started

### 1. Install dependencies

```bash
npm install
```

### 2. Start PostgreSQL in Docker

```bash
docker run --name postgres-hw -e POSTGRES_USER=user -e POSTGRES_PASSWORD=password -e POSTGRES_DB=announcements -p 5432:5432 -v postgres-hw-data:/var/lib/postgresql/data -d postgres:16
```

Next time just run `docker start postgres-hw`.

### 3. Configure environment variables

Copy `.env.example` to `.env` and fill in real values:

| Variable | Description |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string |
| `JWT_SECRET` | Long random string used to sign tokens |
| `ALLOWED_ORIGINS` | Comma-separated list of origins allowed by CORS |
| `TEST_DATABASE_URL` | Separate database used only by tests |
| `CLOUDINARY_CLOUD_NAME` | Cloudinary cloud name |
| `CLOUDINARY_API_KEY` | Cloudinary API key |
| `CLOUDINARY_API_SECRET` | Cloudinary API secret |

Cloudinary credentials are available in the Cloudinary console (Dashboard or Settings > API Keys) after creating a free account.

### 4. Apply migrations and generate Prisma Client

```bash
npm run prisma:migrate
npm run prisma:generate
```

### 5. (Optional) Add demo data

```bash
npm run seed
```

Creates a demo user (`ivan_petrenko` / `secret123`) and 12 announcements.

### 6. Run the server

```bash
npm run dev
```

- API: http://localhost:3000
- Documentation: http://localhost:3000/api-docs

### 7. Run the tests

```bash
npm test
```

`npm test` starts Vitest in watch mode; use `npm test -- --run` to run once. Integration tests need the database to be running.

Tests use a **separate database** (`TEST_DATABASE_URL`), so they can never touch real data. Create it once and apply migrations to it:

```powershell
docker exec -it postgres-hw psql -U user -d announcements -c "CREATE DATABASE announcements_test;"
$env:DATABASE_URL = "postgresql://user:password@localhost:5432/announcements_test?schema=public"
npx prisma migrate deploy
Remove-Item Env:DATABASE_URL
```

Run `npx prisma migrate deploy` against the test database again after adding new migrations. If `DATABASE_URL` in test mode does not point to a `*_test` database, the tests refuse to start. In test mode the server does not start, logs are silent and rate limiting is disabled.

## Endpoints

### Auth (rate limited: 10 requests per IP per 15 minutes)

| Method | Path | Description | Auth |
| --- | --- | --- | --- |
| POST | `/auth/register` | Register a new user | No |
| POST | `/auth/login` | Log in | No |
| POST | `/auth/refresh` | Get a new token pair (rotation) | No |
| POST | `/auth/logout` | Log out (refresh token is deleted) | Yes |
| GET | `/auth/me` | Current user profile | Yes |

### Announcements

| Method | Path | Description | Auth |
| --- | --- | --- | --- |
| GET | `/announcements` | List with search, sorting and pagination | No |
| GET | `/announcements/:id` | One announcement with author | No |
| POST | `/announcements` | Create, optional photo (JSON or multipart/form-data) | Yes |
| PATCH | `/announcements/:id` | Partial update and/or new photo (owner only) | Yes |
| DELETE | `/announcements/:id` | Delete (owner only) | Yes |

Protected routes require the header `Authorization: Bearer <accessToken>`.

### Photo upload

Send `multipart/form-data` with the usual fields and an optional `image` file:

```bash
curl -X POST http://localhost:3000/announcements \
  -H "Authorization: Bearer <accessToken>" \
  -F "title=Bike with photo" \
  -F "description=Mountain bike in great condition" \
  -F "price=8500" \
  -F "category=sale" \
  -F "image=@photo.jpg"
```

Rules: images only, max 5 MB. `PATCH` accepts fields and/or a new photo (at least one of them).

## Validation rules

**POST /auth/register**

| Field | Rules |
| --- | --- |
| `username` | string, 3-30 characters |
| `email` | valid email |
| `password` | string, at least 6 characters |
| `name` | string, at least 2 characters |

**POST /announcements**

| Field | Rules |
| --- | --- |
| `title` | string, 5-50 characters |
| `description` | string, at least 10 characters |
| `price` | number > 0 (a numeric string is accepted in form data) |
| `category` | one of `sale`, `service`, `job`, `other` |
| `image` | optional image file, max 5 MB |

## Status codes

| Code | When |
| --- | --- |
| 200 / 201 / 204 | Success |
| 400 | Validation failed, wrong file type or file too large |
| 401 | Missing, invalid or expired token; invalid credentials |
| 403 | Someone else's announcement, or request from an origin not allowed by CORS |
| 404 | Record or route not found |
| 409 | Username or email already taken |
| 429 | Too many requests to auth routes |

## Project structure

```
├── prisma/
│   ├── schema.prisma          # User, RefreshToken, Announcement (with optional imageUrl)
│   ├── client.ts              # Prisma Client with PostgreSQL adapter
│   └── migrations/
├── src/
│   ├── controllers/           # Route handlers (business logic + event logging)
│   ├── middleware/
│   │   ├── authenticate.ts    # JWT access token check
│   │   ├── validate.ts        # validateBody / validateParams / validateQuery
│   │   ├── rateLimiter.ts     # Rate limit for auth routes
│   │   └── upload.ts          # Multer: temporary image storage in uploads/
│   ├── routes/                # Express routers + OpenAPI path registration
│   ├── validators/            # Zod schemas for requests and responses
│   ├── cloudinary.ts          # Upload to Cloudinary + delete the local file
│   ├── logger.ts              # Shared pino logger
│   └── openapi.ts             # OpenAPI registry and bearerAuth scheme
├── tests/
│   └── auth.test.ts           # Vitest unit + integration tests
├── uploads/                   # Temporary files (emptied automatically)
├── app.ts                     # Express app (exported for tests)
├── vitest.config.ts
├── seed-announcements.ts
├── test.http
├── .env.example
└── prisma.config.ts
```

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start with hot reload (`tsx --watch`) |
| `npm start` | Start without watch mode |
| `npm test` | Run tests with Vitest |
| `npm run prisma:migrate` | Create and apply migrations |
| `npm run prisma:generate` | Generate Prisma Client |
| `npm run seed` | Add demo user and announcements |

## License

ISC