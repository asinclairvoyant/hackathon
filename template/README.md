# Web Template

This template is a single-port web application. The frontend is built with Vite and React, and the backend is an Express server that serves both `/api/*` routes and the compiled frontend from `frontend/dist`.

See `ARCHITECTURE.md` for the task-neutral module boundaries and implementation workflow.
The tests bundled with this template cover only its reusable components and infrastructure;
they do not encode or validate requirements of any particular task.
The scaffold and public component libraries are optional building blocks: reuse suitable pieces,
but no task must use every supplied module or component.

## Project Layout

- `frontend/`: React, Vite, Tailwind, Vitest, and frontend tests.
- `backend/`: Express, SQLite runtime helpers, backend Vitest tests, and Playwright E2E tests.
- `backend/src/app.js`: side-effect-free Express assembly: route registration, API 404, SPA hosting, and error handling.
- `backend/src/index.js`: waits for database initialization and the data-free compatibility seed entrypoint before listening.
- `backend/src/routes/`: generic health route and a registry for requirement-derived routes.
- `backend/src/core/serve_frontend.js`: compiled frontend hosting and SPA fallback.
- `backend/src/platform/`: task-neutral HTTP, validation, authorization, and pagination helpers.
- `backend/src/database/migration_runner.js` and `migrations/index.js`: one ordered, transactional migration path.
- `backend/test-e2e/seeds/*.json`: declarative E2E starting states; tests choose a file with `// ARC_BENCH_SEED: <name>.json`.
- `backend/src/database/seed_db.js`: generic JSON-to-database import adapter, never a store of scenario records.
- `frontend/src/ui/`: the single public set of accessible, task-neutral interface primitives.
- `frontend/src/hooks/`: reusable client state helpers.
- `frontend/src/permissions/`: display helpers for server-computed action results.

## Architecture for new requirements

Read only the requirement material provided for the current task. First identify its
observable states, user operations, data that must persist, and permission decisions.
Implement one coherent feature at a time. Keep route handlers as adapters that parse
requests and call feature services; put data rules and multi-record changes in those
services. Use database transactions for changes that must succeed or fail together.
Represent each persisted fact in one authoritative place so related pages and
operations cannot disagree after a reload.

When authorization is needed, express it as a decision about an actor, action,
and resource. Define the decision rules from the current requirement. Validate
untrusted input at the server boundary and collect field-level errors when the
required interaction calls for them. Use the same service
rules for every route that reaches the same operation.

Build pages from the provided UI primitives when useful. Keep their labels, state,
navigation, and data loading in the feature itself. Accessible names and visible
results must come from the requirement, not from the scaffold. Add a new shared
component after a second real use demonstrates that its behavior is generic.

Reusable modules already available:

- `backend/src/platform/http.js`: HTTP errors and a JSON error handler.
- `backend/src/platform/validation.js`: normalization and accumulated field errors.
- `backend/src/platform/authorization.js`: explicit actor/action/resource checks
  and caller-specified action results. Writes must still check authorization on the server.
- `backend/src/platform/cookies.js`: generic HTTP cookie encoding and reading.
- `backend/src/platform/pagination.js`: bounded list parameters.
- `backend/src/database/migrations/`: a transaction-safe migration runner. Add a
  migration only after a requirement defines the needed data; never edit an
  already-applied migration.
- `frontend/src/ui/`: buttons, fields, dialogs, tabs, list states, navigation,
  combobox, menu, and multi-select controls. Callers supply labels, options, and behavior.
- `frontend/src/hooks/useAsyncResource.ts`: loading, error, and refresh state;
  pass a changed `key` when the requested resource changes.
- `frontend/src/hooks/useFormState.ts`: submission, field errors, reset, and dirty state.
- `frontend/src/hooks/useUrlListState.ts`: caller-declared URL query state and
  abortable list loading; filter and sort semantics remain with the feature.

These are mechanisms, not a product model. There are no predeclared business tables,
routes, pages, roles, sample records, or feature-specific fixtures in this template.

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

The backend listens on `PORT` when set, otherwise it uses the template port configured by ARC. It does not accept requests until schema initialization and the data-free compatibility seed entrypoint succeed. Neither startup nor importing `app.js` embeds scenario records; isolated E2E tests control their own reset and JSON-seed lifecycle. After startup, the backend serves the compiled frontend and API routes from the same origin.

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
- `npm run db:seed` runs the compatibility seed entrypoint, which contains no scenario data.
- `npm run db:prepare:e2e` prepares an isolated E2E database.
- Migrations are registered in `backend/src/database/migrations/index.js`. Each migration has a stable ID and either an `up` function or a list of SQL `statements`; both use the same runner and history table.

## Optional Public Libraries and UI

`frontend/src/ui/index.ts` is the only public UI component entrypoint. It includes forms, dialogs, menus, tabs, feedback, file selection, and other neutral primitives in one visual style. The optional `useKeyboardShortcut` hook lives in `frontend/src/hooks/`. `radix-ui` supplies dialog behavior; `react-data-grid` and backend `papaparse` are available as public libraries when requirements call for them. None is mandatory or evidence that an application feature has been implemented.
