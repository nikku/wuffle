import { expect } from 'chai';
import sinon from 'sinon';

import { bootstrap } from '../../helpers/index.js';

import UserAccessModule from 'wuffle/lib/apps/user-access/index.js';


const MINUTES = 1000 * 60;

const PRIVATE_ISSUE = {
  key: 'private',
  repository: {
    name: 'secret',
    owner: { login: 'acme' },
    private: true
  }
};

const USER = {
  login: 'walt',
  access_token: 'TOKEN'
};


describe('apps/user-access', function() {

  let clock, webhookEvents, github, userAccess;

  beforeEach(async function() {
    clock = sinon.useFakeTimers({ now: 1000000, toFake: [ 'Date' ] });

    github = createGitHub({
      installations: [ { id: 1 } ],
      repositories: [ { full_name: 'acme/secret' } ]
    });

    const app = await bootstrap({
      additionalModules: [
        UserAccessModule,
        {
          githubClient: [ 'value', {
            getUserScoped: async (user) => {
              expect(user).to.eql(USER);

              return github.octokit;
            }
          } ]
        }
      ]
    });

    userAccess = await app.get('userAccess');
    webhookEvents = await app.get('webhookEvents');
  });

  afterEach(function() {
    clock.restore();
  });


  async function canRead(issue = PRIVATE_ISSUE) {
    const filter = await userAccess.getReadFilter(USER);

    await flush();

    return filter(issue);
  }


  it('should grant access to visible private repository', async function() {
    expect(await canRead()).to.be.true;
  });


  it('should cache access', async function() {

    // given
    await canRead();

    // when
    clock.tick(10 * MINUTES);

    await canRead();

    // then
    expect(github.fetches()).to.eql(1);
  });


  it('should refresh access in the background', async function() {

    // given
    await canRead();

    github.revoke();

    clock.tick(15 * MINUTES);

    // assume
    // stale access is served while refreshing
    expect(await canRead()).to.be.true;

    // then
    expect(await canRead()).to.be.false;
  });


  it('should not serve access older than one hour', async function() {

    // given
    await canRead();

    github.revoke();

    clock.tick(60 * MINUTES);

    // then
    expect(await canRead()).to.be.false;
  });


  describe('webhooks', function() {

    async function expectRevokedOn(event) {

      // given
      await canRead();

      github.revoke();

      // when
      await webhookEvents.emit(event);

      // then
      expect(await canRead()).to.be.false;
    }


    it('should invalidate on <organization.member_removed>', function() {
      return expectRevokedOn({
        name: 'organization',
        payload: {
          action: 'member_removed',
          membership: { user: { login: USER.login } }
        }
      });
    });


    it('should invalidate on <member>', function() {
      return expectRevokedOn({
        name: 'member',
        payload: {
          member: { login: USER.login }
        }
      });
    });


    it('should invalidate on <installation_repositories.removed>', function() {
      return expectRevokedOn({
        name: 'installation_repositories',
        payload: {
          action: 'removed',
          installation: { id: 1 }
        }
      });
    });


    it('should invalidate on <github_app_authorization.revoked>', function() {
      return expectRevokedOn({
        name: 'github_app_authorization',
        payload: {
          action: 'revoked',
          sender: { login: USER.login }
        }
      });
    });


    it('should not invalidate other users', async function() {

      // given
      await canRead();

      github.revoke();

      // when
      await webhookEvents.emit({
        name: 'organization',
        payload: {
          action: 'member_removed',
          membership: { user: { login: 'other' } }
        }
      });

      // then
      expect(await canRead()).to.be.true;
    });

  });

});


// helpers //////////////

function flush() {
  return new Promise(resolve => setImmediate(resolve));
}

function createGitHub({ installations, repositories }) {

  let fetches = 0;

  const listInstallations = {};
  const listRepositories = {};

  const octokit = {
    rest: {
      apps: {
        listInstallationsForAuthenticatedUser: listInstallations,
        listInstallationReposForAuthenticatedUser: listRepositories
      }
    },
    async paginate(endpoint, params) {

      if (endpoint === listInstallations) {
        fetches++;

        return installations;
      }

      if (endpoint === listRepositories) {
        expect(params).to.include({ installation_id: 1 });

        return repositories;
      }

      throw new Error('unexpected endpoint');
    }
  };

  return {
    octokit,
    fetches: () => fetches,
    revoke() {
      repositories = [];
    }
  };
}
