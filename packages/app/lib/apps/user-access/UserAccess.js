import RefreshCache from './RefreshCache.js';

// refresh access in the background after 15 minutes
const STALE_AFTER = 1000 * 60 * 15;

// never serve access information older than 1 hour
const MAX_AGE = 1000 * 60 * 60;


/**
 * This component provides the functionality to filter
 * issues based on user views.
 *
 * @constructor
 *
 * @param {import('../../types.js').Logger} logger
 * @param {import('../github-client/GithubClient.js').default} githubClient
 * @param {import('../../events.js').default} events
 * @param {import('../webhook-events/WebhookEvents.js').default} webhookEvents
 */
export default function UserAccess(
    logger,
    githubClient,
    events,
    webhookEvents
) {

  const log = logger.child({
    name: 'wuffle:user-access'
  });

  const cache = new RefreshCache({
    staleAfter: STALE_AFTER,
    maxAge: MAX_AGE
  });

  function getIssueRepository(issue) {
    const {
      key,
      repository
    } = issue;

    if (!repository) {
      throw new Error(`missing repository meta-data for issue (key=${ key })`);
    }

    return repository;
  }

  async function fetchUserInstallations(user) {

    const octokit = await githubClient.getUserScoped(user);

    return octokit.paginate(
      octokit.rest.apps.listInstallationsForAuthenticatedUser
    );
  }

  async function fetchUserRepositories(user) {
    const installations = await fetchUserInstallations(user);

    const repositoriesByInstallation = await Promise.all(
      installations.map(installation => fetchUserRepositoriesForInstallation(user, installation))
    );

    return repositoriesByInstallation.flat();
  }

  async function fetchUserRepositoriesForInstallation(user, installation) {

    const octokit = await githubClient.getUserScoped(user);

    return octokit.paginate(
      octokit.rest.apps.listInstallationReposForAuthenticatedUser,
      {
        installation_id: installation.id,
        per_page: 100
      },
      response => response.data
    );
  }

  function fetchUserVisibleRepositoryNames(user) {
    return fetchUserRepositories(user).then(repositories => repositories.map(repo => {
      return repo.full_name;
    }));
  }

  /**
   * Show publicly accessible issues only.
   */
  function filterPublic(issue) {
    return !getIssueRepository(issue).private;
  }

  /**
   * Filter issues and PRs that are member of the given
   * repositories.
   */
  async function createMemberFilter(repositories) {

    const repositoryMap = repositories.reduce((map, repo) => {

      map[repo] = true;

      return map;
    }, {});

    return function filterPrivate(issue) {

      if (filterPublic(issue)) {
        return true;
      }

      const repository = getIssueRepository(issue);

      return fullName(repository) in repositoryMap;
    };
  }

  function createReadFilter(user) {

    const {
      login
    } = user;

    const t = Date.now();

    log.debug({ login }, 'creating read filter');

    return fetchUserVisibleRepositoryNames(user).then(repositoryNames => {

      log.debug({
        login,
        repositories: repositoryNames
      }, 'creating member filter');

      return createMemberFilter(repositoryNames);
    }).then(filter => {
      log.info({ login, t: Date.now() - t }, 'created read filter');

      return filter;
    }, err => {
      log.warn({ login, t: Date.now() - t, err }, 'failed to create read filter');

      throw err;
    });

  }

  function getReadFilter(user) {

    if (!user) {
      return Promise.resolve(filterPublic);
    }

    const {
      login
    } = user;

    return cache.get(login, () => createReadFilter(user));
  }

  function canWrite(user, repoAndOwner) {

    const {
      login
    } = user;

    const {
      repo,
      owner
    } = repoAndOwner;

    return githubClient.getOrgScoped(owner)
      .then(octokit => {
        return octokit.rest.repos.getCollaboratorPermissionLevel({
          repo,
          owner,
          username: login
        });
      }).then(res => {
        const {
          permission
        } = res.data;

        return (
          permission === 'write' ||
          permission === 'admin'
        );
      }).catch(err => {
        log.warn({ login, owner, repo, err }, 'failed to determine write status');

        return false;
      });
  }


  // api ////////////////////

  this.getReadFilter = getReadFilter;

  this.canWrite = canWrite;


  // behavior ///////////////

  if (process.env.NODE_ENV !== 'test') {

    events.once('wuffle.start', function() {
      setInterval(() => {
        cache.evict();
      }, 1000 * 60 * 15);
    });
  }


  // https://developer.github.com/v3/activity/events/types/#githubappauthorizationevent

  webhookEvents.on([
    'github_app_authorization.revoked'
  ], (context) => {

    const {
      sender: {
        login
      }
    } = context.payload;

    cache.remove(login);
  });


  // https://developer.github.com/v3/activity/events/types/#installationrepositoriesevent
  // https://developer.github.com/v3/activity/events/types/#installationevent

  webhookEvents.on([
    'installation.created',
    'installation.deleted',
    'installation_repositories.added',
    'installation_repositories.removed'
  ], function(context) {
    cache.clear();
  });


  // https://developer.github.com/v3/activity/events/types/#memberevent

  webhookEvents.on([
    'member'
  ], function(context) {

    const {
      member
    } = context.payload;

    const login = member?.login;

    if (login) {
      cache.remove(login);
    }
  });


  // https://docs.github.com/en/webhooks/webhook-events-and-payloads#organization

  webhookEvents.on([
    'organization.member_removed'
  ], function(context) {

    const {
      membership
    } = context.payload;

    const login = membership?.user?.login;

    if (login) {
      cache.remove(login);
    }
  });

}


// helpers //////////////

function fullName(repository) {
  return `${repository.owner.login}/${repository.name}`;
}