# Application template guidance

Read `README.md` and `ARCHITECTURE.md` before changing application code. They describe
the reusable platform modules in this template. Follow the active agent role and
the current requirement; this file never expands the scope of a task or overrides
test and runner restrictions.

Build each feature from the current requirement's observable behavior. Keep HTTP
handlers thin, put data changes and decisions in feature services, and keep UI
components focused on presentation. Reuse `backend/src/platform`,
`backend/src/database`, and `frontend/src/ui` where they fit. Add domain entities,
routes, labels, fixtures, and permission rules only after the current requirement
supplies them. Do not infer future requirements from this scaffold.
