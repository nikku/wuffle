import { parseSearch, parseTemporalFilter } from '../../util/index.js';
import { issueIdent } from '../../util/index.js';
import { LinkTypes } from '../../links.js';

const CHILD_LINK_TYPES = {
  [ LinkTypes.CHILD_OF ]: true,
  [ LinkTypes.CLOSES ]: true
};

/**
 * @typedef { {
 *   defaultFilter?: string,
 *   treatBotsAsReviewers?: boolean
 * } } SearchConfig
 *
 * @typedef { import('../../util/search.js').SearchTerm } SearchTerm
 *
 * @typedef { import('../../types.js').GitHubUser } GitHubUser
 *
 * @typedef { (issue: any) => boolean } FilterFn
 */

/**
 * This app allows you to create a search filter from a given term.
 *
 * @constructor
 *
 * @param {SearchConfig} config
 * @param {import('../../types.js').Logger} logger
 */
export default function Search(config, logger) {

  const log = logger.child({
    name: 'wuffle:search'
  });

  const {
    treatBotsAsReviewers = false,
    defaultFilter = ''
  } = config;

  const defaultFilterTerm = defaultFilter ? parseSearch(defaultFilter) : null;

  if (defaultFilterTerm && referencesDefaultFilter(defaultFilterTerm)) {
    throw new Error('defaultFilter must not reference @defaultFilter');
  }

  /** @param {SearchTerm} term */
  function isDefaultFilterReference(term) {
    return term.qualifier === 'text' && !term.exact && term.value === '@defaultFilter';
  }

  /**
   * @param {SearchTerm} term
   * @return {boolean}
   */
  function referencesDefaultFilter(term) {
    return isDefaultFilterReference(term) ||
      (Array.isArray(term.value) && term.value.some(referencesDefaultFilter));
  }

  function filterNoop(issue) {
    return true;
  }

  function filterReject(issue) {
    return false;
  }

  function noopFilter(value) {
    return filterNoop;
  }

  function noneFilter(value) {
    return filterReject;
  }

  /**
   * @param { string } actual
   * @param { string } pattern
   * @param { boolean } [exact=false]
   *
   * @return { boolean }
   */
  function includes(actual, pattern, exact = false) {

    if (!pattern) {
      return false;
    }

    if (exact) {
      return actual === pattern;
    }

    return actual.toLowerCase().includes(pattern.toLowerCase());
  }

  function isPull(issue) {
    return issue.pull_request;
  }

  function isValidReview(review) {

    const {
      user,
      author_association
    } = review;

    if (!user) {
      return false;
    }

    if (user.type === 'Bot') {
      return treatBotsAsReviewers;
    }

    // backwards compatibility - we did not have that
    // data stored previously
    return author_association ? [ 'COLLABORATOR', 'MEMBER', 'OWNER' ].includes(author_association) : true;
  }

  function getEffectiveReviews(reviews) {
    const byReviewer = new Map();

    for (const review of reviews) {
      if (review.state === 'commented' || !isValidReview(review)) continue;

      byReviewer.set(review.user?.login, review);
    }

    return [ ...byReviewer.values() ];
  }

  function isApproved(issue) {
    return getEffectiveReviews(issue.reviews || []).some(
      r => r.state === 'approved'
    );
  }

  function isReviewed(issue) {
    return getEffectiveReviews(issue.reviews || []).length > 0;
  }

  const filters = {

    text: function textFilter(text, exact) {

      return function filterText(issue) {
        const issueText = `#${issue.number} ${issue.title}\n\n${issue.body}`;

        return includes(issueText, text);
      };

    },

    ref: function referenceFilter(text) {

      // links are bi-directional, so matching an issue's own
      // (access filtered) links finds everything it is linked to
      return function filterReferenced(issue) {
        const {
          key,
          links = []
        } = issue;

        return key === text || links.some(link => link.target.key === text);
      };
    },

    is: function isFilter(value) {

      switch (value) {
      case 'assigned':
        return function filterAssigned(issue) {
          return issue.assignees.length;
        };
      case 'unassigned':
        return function filterUnassigned(issue) {
          return issue.assignees.length === 0;
        };
      case 'closed':
        return function filterClosed(issue) {
          return issue.state === 'closed';
        };
      case 'approved':
        return function filterApproved(issue) {
          return (
            isPull(issue) && isApproved(issue)
          ) || (
            (issue.links || []).some(link => link.type === LinkTypes.CLOSED_BY && isApproved(link.target))
          );
        };
      case 'reviewed':
        return function filterReviewed(issue) {
          return (
            isPull(issue) && isReviewed(issue)
          ) || (
            (issue.links || []).some(link => link.type === LinkTypes.CLOSED_BY && isReviewed(link.target))
          );
        };
      case 'open':
        return function filterOpen(issue) {
          return issue.state === 'open';
        };
      case 'issue':
        return function filterIssue(issue) {
          return !isPull(issue);
        };
      case 'pull':
        return function filterPull(issue) {
          return isPull(issue);
        };
      case 'draft':
        return function filterDraft(issue) {
          return !!(isPull(issue) && issue.draft);
        };
      case 'milestoned':
        return function filterMilestoned(issue) {
          return !!issue.milestone;
        };
      case 'epic':
        return function filterEpic(issue) {
          const links = issue.links;

          return !links || !links.some(link => CHILD_LINK_TYPES[link.type]);
        };
      case 'referenced':
        return function filterReferenced(issue) {
          return (issue.links || []).length > 0;
        };
      default:
        return filterNoop;
      }
    },

    label: function labelFilter(name, exact) {
      return function filterLabel(issue) {

        const { labels } = issue;

        return (labels || []).some(label => includes(label.name, name, exact));
      };
    },

    repo: function repoFilter(name, exact) {

      return function filterRepoAndOwner(issue) {

        const { repository } = issue;

        return includes(`${repository.owner.login}/${repository.name}`, name, exact);
      };
    },

    column: function columnFilter(name, exact) {

      return function filterColumn(issue) {

        const { column } = issue;

        return !!column && includes(column, name, exact);
      };
    },

    milestone: function milestoneFilter(name, exact) {

      return function filterMilestone(issue) {

        const {
          milestone
        } = issue;

        return milestone && includes(milestone.title, name, exact);
      };
    },

    author: function authorFilter(name, exact) {

      return function filterAuthor(issue) {

        const {
          user
        } = issue;

        return user && includes(user.login, name, exact);
      };
    },

    assignee: function assigneeFilter(name, exact) {

      return function filterAssignee(issue) {

        const {
          assignees
        } = issue;

        return (assignees || []).some(assignee => includes(assignee.login, name, exact));
      };
    },

    reviewer: function reviewerFilter(name, exact) {

      return function filterReviewer(issue) {

        const {
          requested_reviewers,
          reviews
        } = issue;

        // issues do not have reviewers
        if (!requested_reviewers) {
          return false;
        }

        return (
          requested_reviewers.some(reviewer => includes(reviewer.login, name, exact))
        ) || (
          (reviews || []).some(review => includes(review.user.login, name, exact))
        );
      };
    },

    commented: function commentedFilter(name, exact) {

      return function filterCommented(issue) {

        const {
          comments
        } = issue;

        // issues do not have comments attached
        if (!Array.isArray(comments)) {
          return false;
        }

        return (
          comments.some(comment => includes(comment.user.login, name))
        );
      };
    },

    involves: function involvesFilter(name, exact) {

      const isAssigned = filters.assignee(name, exact);
      const isAuthor = filters.author(name, exact);
      const isReviewer = filters.reviewer(name, exact);
      const hasCommented = filters.commented(name, exact);

      return function filterInvolves(issue) {
        return (
          isAssigned(issue) ||
          isAuthor(issue) ||
          isReviewer(issue) ||
          hasCommented(issue)
        );
      };
    },

    created: temporalFilter(function(matchTemporal) {
      return function filterCreated(issue) {
        return matchTemporal(issue.created_at);
      };
    }),

    updated: temporalFilter(function(matchTemporal) {
      return function filterCreated(issue) {
        return matchTemporal(issue.updated_at);
      };
    }),

    'or': function orFilter(value, _exact, user) {

      const childTerms = /** @type {SearchTerm[]} */ (value);

      const filterFns = childTerms.map(childTerm => buildTermFn(childTerm, user));

      return (issue) => filterFns.some(
        filterFn => filterFn(issue)
      );
    },

    'and': function andFilter(value, _exact, user) {

      const childTerms = /** @type {SearchTerm[]} */ (value);

      const filterFns = childTerms.map(childTerm => buildTermFn(childTerm, user));

      return (issue) => filterFns.every(
        filterFn => filterFn(issue)
      );
    }
  };

  function temporalFilter(fn) {

    return function filterTemporal(value) {

      const filter = parseTemporalFilter(value);

      // ignore invalid temporal filters
      if (!filter) {
        return filterNoop;
      }

      const {
        date,
        qualifier
      } = filter;

      const dateString = new Date(date).toISOString();

      const matchTemporal = (otherDateString) => {

        switch (qualifier) {
        case '>': return otherDateString > dateString;
        case '>=': return otherDateString >= dateString;
        case '<': return otherDateString < dateString;
        case '<=': return otherDateString <= dateString;

        default: return true;
        }
      };

      return fn(matchTemporal);
    };
  }

  /**
   * @param {SearchTerm} term
   * @param {any} user
   *
   * @return {FilterFn}
   */
  function buildTermFn(term, user) {
    let {
      qualifier,
      value,
      negated,
      exact
    } = term;

    const wrap = (fn) => negated ? ((issue) => !fn(issue)) : fn;

    if (!value) {
      return noopFilter();
    }

    if (isDefaultFilterReference(term)) {
      return wrap(defaultFilterTerm ? buildTermFn(defaultFilterTerm, user) : filterNoop);
    }

    if (value === '@me') {
      if (!user) {
        return noneFilter();
      }

      value = qualifier === 'text' ? `@${ user.login }` : user.login;
      exact = true;
    }

    const factoryFn = filters[qualifier];

    if (!factoryFn) {
      return noopFilter();
    }

    return wrap(factoryFn(value, exact, user));
  }

  function buildFilterFn(search, user) {

    const term = search && parseSearch(search);

    if (!term) {
      return null;
    }

    return buildTermFn(term, user);
  }

  /**
   * Retrieve a filter function from the given search string.
   *
   * @param {string} search
   * @param {GitHubUser|null} [user]
   *
   * @return {FilterFn}
   */
  function getSearchFilter(search, user) {

    const filterFn = search
      ? buildFilterFn(search, user)
      : defaultFilterTerm && buildTermFn(defaultFilterTerm, user);

    return function(issue) {
      try {
        if (filterFn) {
          return filterFn(issue);
        }

        // no search, show all issues
        return true;
      } catch (err) {
        log.warn({ issue: issueIdent(issue), err }, 'filter failed');

        return false;
      }
    };
  }


  // api ///////////////////////

  this.getSearchFilter = getSearchFilter;

  this.buildFilterFn = buildFilterFn;
}