# Web Template

This template is a single-port web application. The frontend is built with Vite and React, and the backend is an Express server that serves both `/api/*` routes and the compiled frontend from `frontend/dist`.

The [architecture guide](ARCHITECTURE.md) is general-purpose and not tailored to any particular task. Application-specific behavior must come from the supplied requirements.
The scaffold and public component libraries are optional building blocks: reuse suitable pieces,
but no task must use every supplied module or component.

## Project Layout

- `frontend/`: React, Vite, Tailwind, Vitest, and frontend tests. `src/components/` contains reusable UI primitives; `src/features/` is reserved for application features.
- `frontend/src/components/`: optional neutral dialog, menu, tabs, toast, file picker, loading/empty states, and basic form controls. Interactive primitives use the public `radix-ui` package.
- `frontend/src/hooks/`: optional keyboard shortcut helper; `frontend/src/api/` includes a typed request wrapper and user-facing error normalization.
- `backend/`: Express, SQLite runtime helpers, backend Vitest tests, and Playwright E2E tests.
- `backend/src/database/migrations.js`: optional ordered SQLite migrations; no application tables or business data are bundled.
- `backend/src/app.js`: Express app composition. Generic routes live in `src/routes/`; static frontend hosting and SPA fallback live in `src/core/serve_frontend.js`.
- `backend/src/domain/` and `backend/src/services/`: reserved for application-specific logic created during implementation.
- `backend/src/index.js`: Backend process entrypoint.

## Prerequisites

- Node.js and npm.
- A shell environment that can install npm dependencies in both `frontend` and `backend`.

## Install Dependencies

Install each package independently:

```bash
cd backend
npm install

cd ../frontend
npm install
```

## Build and Run

The production-style runtime is backend-led. Build the frontend first, then start the backend:

```bash
cd frontend
npm run build

cd ../backend
npm run start
```

The backend listens on `PORT` when set, otherwise it uses the template port configured by ARC. After startup, the backend serves the compiled frontend and API routes from the same origin.

Health check:

```bash
curl http://127.0.0.1:<port>/api/health
```

## Development Commands

Backend development server:

```bash
cd backend
npm run dev
```

Frontend development server:

```bash
cd frontend
npm run dev
```

The Vite dev server proxies `/api` to the configured backend port.

## Tests

Frontend unit/integration tests:

```bash
cd frontend
npm run test
```

Backend unit/integration tests:

```bash
cd backend
npm run test
```

Backend E2E tests use Playwright and live under `backend/test-e2e`:

```bash
cd backend
npm run test:e2e
```

Run backend Vitest tests followed by E2E tests:

```bash
cd backend
npm run test:all
```

## Database Notes

- Runtime database helpers live under `backend/src/database`.
- The default database file is `database.db`, unless `ARC_DB_FILE` or `DATABASE_FILE` is set.
- Test helpers create isolated SQLite files under `.arc-test-db`.
- `npm run db:seed` runs the template seed entrypoint.
- `npm run db:prepare:e2e` prepares an isolated E2E database.
- `applyMigrations(database, [{ id, statements: [sql, ...] }])` is available for schema changes; the default migration list is empty. Application code can instead use its own idempotent schema path.

## Optional Public Libraries

`radix-ui` provides accessible, unstyled interaction primitives; `react-data-grid` provides a generic grid; backend `papaparse` handles CSV. These packages are available, not mandatory. Check the supplied requirements and observable accessibility behavior before choosing one. Neither a package nor these neutral wrappers implement an application feature on their own.
