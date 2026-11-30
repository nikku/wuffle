/**
 * @typedef { {
 *   value: Promise<any>,
 *   created: number,
 *   pending: boolean,
 *   refresh?: CacheEntry
 * } } CacheEntry
 */

/**
 * A cache whose entries are served for up to `maxAge` and refreshed
 * in the background once they are older than `staleAfter`.
 */
export default class RefreshCache {

  /**
   * @param { { staleAfter: number, maxAge: number } } options
   */
  constructor({ staleAfter, maxAge }) {

    /**
     * @type { Map<string, CacheEntry> }
     */
    this._cache = new Map();

    this._staleAfter = staleAfter;
    this._maxAge = maxAge;
  }

  /**
   * @param {string} key
   * @param {(key: string) => any} fn
   *
   * @return {Promise<any>}
   */
  get(key, fn) {

    const now = Date.now();

    let entry = this._expire(key, this._cache.get(key), now);

    if (!entry) {
      entry = this._fetch(key, fn);

      this._cache.set(key, entry);

      return entry.value;
    }

    // only refresh settled entries
    if (!entry.pending && now - entry.created >= this._staleAfter) {
      this._refresh(key, entry, fn);
    }

    return entry.value;
  }

  /**
   * Refresh entry in the background, serving
   * the current value until the refresh completes.
   *
   * @param {string} key
   * @param {CacheEntry} entry
   * @param {(key: string) => any} fn
   */
  _refresh(key, entry, fn) {

    // refresh only once at a time
    if (entry.refresh) {
      return;
    }

    entry.refresh = this._fetch(key, fn, entry);
  }

  /**
   * Replace an expired entry with its pending refresh, if any.
   *
   * @param {string} key
   * @param {CacheEntry|undefined} entry
   * @param {number} now
   *
   * @return {CacheEntry|undefined}
   */
  _expire(key, entry, now) {

    if (!entry || now - entry.created < this._maxAge) {
      return entry;
    }

    if (entry.refresh) {
      this._cache.set(key, entry.refresh);
    } else {
      this._cache.delete(key);
    }

    return entry.refresh;
  }

  /**
   * Fetch a new entry, optionally replacing a stale one once it resolves.
   *
   * @param {string} key
   * @param {(key: string) => any} fn
   * @param {CacheEntry} [stale]
   *
   * @return {CacheEntry}
   */
  _fetch(key, fn, stale) {

    const entry = {
      value: Promise.resolve().then(() => fn(key)),
      created: Date.now(),
      pending: true
    };

    entry.value.then(() => {
      entry.pending = false;

      // replace stale entry, unless invalidated in the meantime
      if (stale && this._cache.get(key) === stale) {
        this._cache.set(key, entry);
      }
    }, () => {
      entry.pending = false;

      // fail closed: do not cache failures, nor keep stale values
      const current = this._cache.get(key);

      if (current === entry || current === stale) {
        this._cache.delete(key);
      }
    });

    return entry;
  }

  /**
   * @param {string} key
   */
  remove(key) {
    this._cache.delete(key);
  }

  clear() {
    this._cache.clear();
  }

  /**
   * Remove entries that are too old to be served.
   *
   * @param {number} [now]
   */
  evict(now = Date.now()) {

    for (const [ key, entry ] of this._cache) {
      this._expire(key, entry, now);
    }
  }

}
