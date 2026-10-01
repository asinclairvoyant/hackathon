# General-Purpose Application Architecture

**适用范围：通用脚手架，不针对任何具体任务。** This guide is task-agnostic. It does not define a page, data model, API, business rule, or expected behavior for any particular application or benchmark. The supplied requirements remain the sole authority for application behavior.

The scaffold and public component libraries are optional building blocks. Prefer suitable existing
pieces, but no task must use every supplied module or component.

## Module Boundaries

- `backend/src/app.js` assembles middleware, route registration, and frontend hosting. Keep feature-specific request handling in `backend/src/routes/` rather than expanding the entrypoint.
- `backend/src/routes/` translates HTTP requests and responses. Put reusable application workflows in `backend/src/services/`, and deterministic rules or state transformations in `backend/src/domain/` when the requirements call for them.
- `backend/src/database/` owns SQLite connections, transactions, schema initialization, and seed entrypoints. Keep storage details out of frontend components.
- `frontend/src/api/` handles HTTP communication. `frontend/src/components/` contains reusable, application-neutral UI primitives; `frontend/src/features/` holds requirement-specific screens and interactions created during implementation.

These directories are extension points, not a prescribed business model. Create only the modules needed by the supplied requirements; do not add placeholder product behavior.

## State and Changes

- Decide which layer owns each piece of application state. Persist only what must survive a reload or later session; compute derived values from a single authoritative source where practical.
- For a change that touches several records or must succeed as one unit, validate it and save it within a transaction. A failed change should leave the previously persisted state intact.
- Keep the same business rule from being independently reimplemented in multiple layers. Share a pure rule where feasible, or make one layer authoritative and have others consume its result.
- Choose storage representation from the actual requirements and scale. This guide does not prescribe a particular schema, document format, command model, or history mechanism.

## Reusable Libraries and UI

- Prefer existing general-purpose packages and the supplied UI primitives when they fit the required behavior. A package is an implementation aid, not evidence that an acceptance requirement is satisfied.
- Optional UI wrappers live in `frontend/src/components/`; optional keyboard shortcuts are in `frontend/src/hooks/`. Use only the pieces a requirement actually needs. The `radix-ui`, `react-data-grid`, and `papaparse` dependencies are public packages, not prebuilt application behavior.
- Optional database migrations are in `backend/src/database/migrations.js`; the starter registers no application-specific migrations.
- Check keyboard behavior, accessible names and roles, error states, and persistence against the supplied requirements before adopting a UI package. Use a small adapter or another implementation when a package's defaults conflict with those requirements.
- Keep reusable components free of application-specific names, fixture values, workflows, and assumptions.

## Tests and Evolution

- Add focused tests for state transformations, transactional failure behavior, and interfaces affected by a change. Keep browser tests centered on observable behavior and accessibility.
- Before extending an existing feature, inspect its current public interface and tests so later work preserves earlier behavior.
- Favor small, cohesive modules. Refactor when an entrypoint or screen begins to own unrelated concerns, while preserving the required behavior.

No application-specific implementation is included in this architecture guide. Any concrete routes, entities, screens, or rules must be derived during the run from the provided requirements.
