const { put, head, BlobNotFoundError, BlobPreconditionFailedError } = require('@vercel/blob');

const DB_PATHNAME = 'pos-data.json';

// Paste your Vercel Blob "BLOB_READ_WRITE_TOKEN" here if you can't set it as
// an environment variable in the Vercel dashboard. If the env var IS set
// (e.g. because you connected the Blob store to this project from the
// Storage tab, which does this automatically), that takes priority.
const TOKEN = process.env.BLOB_READ_WRITE_TOKEN || 'vercel_blob_rw_uFU2m7ez38J8JSZK_8B2vCWIyQqJ9yfb5xwt8FScpiMi45z';

function defaultState() {
  return {
    items: [],
    sales: [],
    materials: [],
    settings: [],
    orders: [],
    nextIds: { items: 1, sales: 1, materials: 1, orders: 1 },
  };
}

// Reads the current database file + its ETag (for conditional writes).
// If the file doesn't exist yet (first run), returns a fresh empty database.
// Any OTHER kind of failure (network hiccup, corrupted JSON, etc.) is
// re-thrown rather than silently treated as "empty" — treating a transient
// read failure as "there's no data yet" is dangerous, because the next
// write would then have no ETag to condition on and would unconditionally
// overwrite (and wipe) whatever real data was actually there.
async function readState() {
  let meta;
  try {
    meta = await head(DB_PATHNAME, { token: TOKEN });
  } catch (err) {
    if (err instanceof BlobNotFoundError) {
      return { state: defaultState(), etag: null };
    }
    throw err;
  }

  const res = await fetch(meta.url, {
    headers: { Authorization: `Bearer ${TOKEN}` },
    cache: 'no-store',
  });
  if (!res.ok) throw new Error(`Blob fetch failed with status ${res.status}`);
  const text = await res.text();
  const state = JSON.parse(text);

  // Fill in any fields that might be missing (e.g. after adding new stores).
  const merged = { ...defaultState(), ...state };
  merged.nextIds = { ...defaultState().nextIds, ...(state.nextIds || {}) };
  return { state: merged, etag: meta.etag };
}

async function writeState(state, etag) {
  const options = {
    access: 'private',
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: 'application/json',
    token: TOKEN,
  };
  if (etag) options.ifMatch = etag;
  return put(DB_PATHNAME, JSON.stringify(state), options);
}

// Applies `mutationFn(state)` to the current database and saves it back.
// mutationFn should mutate `state` in place and may `return` a value (e.g.
// a new record's id) which gets passed back to the caller.
// If another request wrote to the database in between our read and write
// (a real risk with two devices ringing up sales at the same moment), the
// write is rejected and we automatically retry with a fresh read.
async function mutate(mutationFn, retries = 5) {
  let lastErr = null;
  for (let attempt = 0; attempt < retries; attempt++) {
    const { state, etag } = await readState();
    const result = mutationFn(state);
    try {
      await writeState(state, etag);
      return { state, result };
    } catch (err) {
      lastErr = err;
      if (err instanceof BlobPreconditionFailedError && attempt < retries - 1) {
        continue; // someone else wrote first — retry with a fresh copy
      }
      throw err;
    }
  }
  throw lastErr || new Error('Could not save changes after multiple attempts.');
}

module.exports = { readState, writeState, mutate, defaultState, TOKEN };
