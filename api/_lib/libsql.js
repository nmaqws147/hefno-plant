/**
 * Thin seam over the libsql driver.
 *
 * Exists solely so tests can substitute an in-memory driver. `booksDb` requires
 * this rather than `@libsql/client` directly, which lets a test mock a module
 * path that actually resolves from `src/` (the package itself only lives in
 * `api/node_modules`, so `jest.mock('@libsql/client')` from a CRA test would
 * not resolve to the same module id as the production require).
 *
 * Production behaviour is unchanged: this module is a pass-through.
 */
module.exports = require('@libsql/client');
