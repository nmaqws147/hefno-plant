/**
 * In-memory stand-in for the `@libsql/client` driver.
 *
 * This fakes the *driver*, not the data-access module: `api/_lib/booksDb.js`
 * still builds and executes its real SQL, which is what lets the tests assert
 * on security-critical clauses such as `published = 1`.
 *
 * Not a test file — CRA's testMatch only picks up `__tests__/` and `*.test.js`.
 *
 * Only the handful of statement shapes that booksDb issues are interpreted.
 * Anything unrecognised throws rather than silently returning nothing, so a
 * new query added to booksDb without teaching this fake fails loudly.
 */

const state = {
  rows: [],
  calls: [],
  failNext: false,
  seq: 0,
};

function normalize(sql) {
  return String(sql).replace(/\s+/g, ' ').trim();
}

const driver = {
  get rows() {
    return state.rows;
  },
  get calls() {
    return state.calls;
  },
  set failNext(v) {
    state.failNext = v;
  },

  reset() {
    state.rows = [];
    state.calls = [];
    state.failNext = false;
    state.seq = 0;
  },

  insert(row) {
    state.seq += 1;
    const now = new Date().toISOString();
    state.rows.push({
      id: `id-${state.seq}`,
      slug: `slug-${state.seq}`,
      title: '',
      description: '',
      author: '',
      category: '',
      cover_url: '',
      file_url: '',
      file_name: '',
      file_size: 0,
      file_type: '',
      published: 0,
      created_at: now,
      updated_at: now,
      ...row,
    });
    return state.rows[state.rows.length - 1];
  },

  async execute(query) {
    const sql = normalize(typeof query === 'string' ? query : query.sql);
    const args = (typeof query === 'object' && query && query.args) || [];
    state.calls.push({ sql, args });

    if (state.failNext) {
      state.failNext = false;
      throw new Error('simulated database failure');
    }

    if (/^CREATE TABLE/i.test(sql)) {
      return { rows: [], rowsAffected: 0 };
    }

    if (/^SELECT/i.test(sql)) {
      let out = state.rows.slice();
      if (/published\s*=\s*1/.test(sql)) {
        out = out.filter((r) => Number(r.published) === 1);
      }
      if (/slug\s*=\s*\?/.test(sql)) {
        out = out.filter((r) => r.slug === args[0]);
      } else if (/\bid\s*=\s*\?/.test(sql)) {
        out = out.filter((r) => r.id === args[0]);
      }
      return { rows: out, rowsAffected: out.length };
    }

    if (/^INSERT INTO books/i.test(sql)) {
      const match = sql.match(/INSERT INTO books \(([^)]+)\)/);
      if (!match) throw new Error(`fake driver cannot parse: ${sql}`);
      const cols = match[1].split(',').map((c) => c.trim());
      const row = {};
      cols.forEach((col, i) => {
        row[col] = args[i];
      });
      state.rows.push(row);
      return { rows: [], rowsAffected: 1 };
    }

    if (/^UPDATE books/i.test(sql)) {
      const id = args[args.length - 1];
      const row = state.rows.find((r) => r.id === id);
      if (!row) return { rows: [], rowsAffected: 0 };

      const setPart = sql.slice(sql.indexOf('SET') + 3, sql.indexOf('WHERE'));
      const cols = setPart
        .split(',')
        .map((part) => part.trim().split(/\s*=\s*/)[0].trim())
        .filter(Boolean);
      cols.forEach((col, i) => {
        row[col] = args[i];
      });
      return { rows: [row], rowsAffected: 1 };
    }

    if (/^DELETE FROM books/i.test(sql)) {
      const idx = state.rows.findIndex((r) => r.id === args[0]);
      if (idx > -1) state.rows.splice(idx, 1);
      return { rows: [], rowsAffected: idx > -1 ? 1 : 0 };
    }

    throw new Error(`fake driver does not understand: ${sql}`);
  },
};

module.exports = {
  makeFakeDriver: () => driver,
  __state: state,
};
