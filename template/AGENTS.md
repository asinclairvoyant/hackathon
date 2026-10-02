# Application template guidance

Read `README.md` and `ARCHITECTURE.md` before changing application code. They describe
the reusable platform modules in this template. Follow the active agent role and
the current requirement; this file never expands the scope of a task or overrides
test and runner restrictions.

Build each feature from the current requirement's observable behavior. Keep HTTP
handlers thin, put data changes and decisions in feature services, and keep UI
components focused on presentation. Reuse `backend/src/platform`,
`backend/src/database`, `frontend/src/ui`, and `frontend/src/hooks` where they fit.
Register new HTTP routes through `backend/src/routes/index.js`; keep `app.js` free of
database initialization and seed side effects. Add schema migrations only through
`backend/src/database/migrations/index.js` and its single transaction runner.
For acceptance tests, keep starting records in `backend/test-e2e/seeds/*.json`.
`backend/src/database/seed_db.js` may translate that JSON into the chosen schema,
but must not contain scenario-specific records.
Import shared UI components through `frontend/src/ui`; do not create a parallel
component library just because an optional public package is present.
The scaffold and public component libraries are optional building blocks; using every supplied
module or component is not required.
For selectable controls, check the supplied combobox, menu, and multi-select
patterns before writing new keyboard and focus handling. For forms and lists,
consider the state hooks; for permissions, compute action results from the same
server decision function used to guard writes. Add domain entities, routes,
labels, fixtures, and permission rules only after the current requirement supplies
them. Do not infer future requirements from this scaffold.
