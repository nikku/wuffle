import { expect } from 'chai';
import sinon from 'sinon';

import RefreshCache from 'wuffle/lib/apps/user-access/RefreshCache.js';


describe('apps/user-access/RefreshCache', function() {

  let clock, cache;

  beforeEach(function() {
    clock = sinon.useFakeTimers({ now: 1000000, toFake: [ 'Date' ] });

    cache = new RefreshCache({ staleAfter: 100, maxAge: 200 });
  });

  afterEach(function() {
    clock.restore();
  });


  it('should deduplicate concurrent fetches', async function() {

    // given
    const fetch = sinon.stub().resolves('A');

    // when
    const values = await Promise.all([
      cache.get('a', fetch),
      cache.get('a', fetch)
    ]);

    // then
    expect(values).to.eql([ 'A', 'A' ]);
    expect(fetch).to.have.been.calledOnce;
  });


  it('should not cache failures', async function() {

    // given
    const error = await cache.get('a', () => Promise.reject(new Error('failed'))).catch(err => err);

    // when
    const value = await cache.get('a', () => 'A');

    // then
    expect(error).to.have.property('message', 'failed');
    expect(value).to.eql('A');
  });


  it('should refresh only once at a time', async function() {

    // given
    await cache.get('a', () => 'A');

    clock.tick(100);

    const refresh = sinon.stub().returns(new Promise(() => {}));

    // when
    await cache.get('a', refresh);
    await cache.get('a', refresh);
    await flush();

    // then
    expect(refresh).to.have.been.calledOnce;
  });


  describe('should share pending refresh after expiry', function() {

    async function expectShared(evict) {

      // given
      await cache.get('a', () => 'A');

      // refresh as soon as stale, still pending at max age
      clock.tick(100);

      const refresh = deferred();

      await cache.get('a', () => refresh.promise);

      clock.tick(100);

      if (evict) {
        cache.evict();
      }

      // when
      const fetch = sinon.stub().resolves('C');
      const value = cache.get('a', fetch);

      refresh.resolve('B');

      // then
      expect(await value).to.eql('B');
      expect(fetch).not.to.have.been.called;
    }


    it('on access', function() {
      return expectShared(false);
    });


    it('on eviction', function() {
      return expectShared(true);
    });

  });


  it('should drop value on failed refresh', async function() {

    // given
    await cache.get('a', () => 'A');

    clock.tick(100);

    // when
    await cache.get('a', () => Promise.reject(new Error('failed')));
    await flush();

    // then
    expect(await cache.get('a', () => 'B')).to.eql('B');
  });


  it('should not restore removed entry on refresh', async function() {

    // given
    await cache.get('a', () => 'A');

    clock.tick(100);

    await cache.get('a', () => 'B');

    // when
    cache.remove('a');
    await flush();

    // then
    expect(await cache.get('a', () => 'C')).to.eql('C');
  });

});


// helpers //////////////

function flush() {
  return new Promise(resolve => setImmediate(resolve));
}

function deferred() {

  /** @type {(value: any) => void} */
  let resolve = () => {};

  const promise = new Promise(r => resolve = r);

  return { promise, resolve };
}
