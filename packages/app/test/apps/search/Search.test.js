import { expect } from 'chai';

import Search from 'wuffle/lib/apps/search/Search.js';
import SearchModule from 'wuffle/lib/apps/search/index.js';

import { bootstrap } from '../../helpers/index.js';

import { LinkTypes } from 'wuffle/lib/links.js';

function createSearch(config = {}) {

  const logger = {
    child() { return this; },
    warn() {},
    info() {},
    debug() {}
  };

  // @ts-ignore-error mocked logger
  return new Search(config, logger);
}


function createIssue(overrides = {}) {
  return {
    number: 1,
    title: 'Test issue',
    state: 'open',
    assignees: [],
    labels: [],
    links: [],
    ...overrides
  };
}


describe('apps/search - Search', function() {

  describe('is:referenced', function() {

    let search;

    beforeEach(function() {
      search = createSearch();
    });


    it('should match issue linked from another issue', function() {

      // given
      const filter = search.getSearchFilter('is:referenced');

      const issue = createIssue({
        links: [
          { type: LinkTypes.LINKED_BY, target: createIssue({ number: 2 }) }
        ]
      });

      // when + then
      expect(filter(issue)).to.be.true;
    });


    it('should match issue closed by PR', function() {

      // given
      const filter = search.getSearchFilter('is:referenced');

      const issue = createIssue({
        links: [
          { type: LinkTypes.CLOSED_BY, target: createIssue({ number: 2 }) }
        ]
      });

      // when + then
      expect(filter(issue)).to.be.true;
    });


    it('should match PR closing another issue', function() {

      // given
      const filter = search.getSearchFilter('is:referenced');

      const issue = createIssue({
        links: [
          { type: LinkTypes.CLOSES, target: createIssue({ number: 2 }) }
        ]
      });

      // when + then
      expect(filter(issue)).to.be.true;
    });


    it('should match issue required by another item', function() {

      // given
      const filter = search.getSearchFilter('is:referenced');

      const issue = createIssue({
        links: [
          { type: LinkTypes.REQUIRED_BY, target: createIssue({ number: 2 }) }
        ]
      });

      // when + then
      expect(filter(issue)).to.be.true;
    });


    it('should match issue depending on another issue', function() {

      // given
      const filter = search.getSearchFilter('is:referenced');

      const issue = createIssue({
        links: [
          { type: LinkTypes.DEPENDS_ON, target: createIssue({ number: 2 }) }
        ]
      });

      // when + then
      expect(filter(issue)).to.be.true;
    });


    it('should match child of epic', function() {

      // given
      const filter = search.getSearchFilter('is:referenced');

      const issue = createIssue({
        links: [
          { type: LinkTypes.CHILD_OF, target: createIssue({ number: 2 }) }
        ]
      });

      // when + then
      expect(filter(issue)).to.be.true;
    });


    it('should match epic', function() {

      // given
      const filter = search.getSearchFilter('is:referenced');

      const issue = createIssue({
        links: [
          { type: LinkTypes.PARENT_OF, target: createIssue({ number: 2 }) }
        ]
      });

      // when + then
      expect(filter(issue)).to.be.true;
    });


    it('should NOT match issue with no links', function() {

      // given
      const filter = search.getSearchFilter('is:referenced');

      const issue = createIssue({ links: [] });

      // when + then
      expect(filter(issue)).to.be.false;
    });


    it('should support negation', function() {

      // given
      const filter = search.getSearchFilter('-is:referenced');

      const linked = createIssue({
        links: [
          { type: LinkTypes.LINKED_BY, target: createIssue({ number: 2 }) }
        ]
      });

      const unlinked = createIssue({ links: [] });

      // when + then
      expect(filter(linked)).to.be.false;
      expect(filter(unlinked)).to.be.true;
    });

  });


  describe('ref', function() {

    let search, store;

    beforeEach(async function() {
      const app = await bootstrap({
        additionalModules: [ SearchModule ]
      });

      search = await app.get('search');
      store = await app.get('store');

      await storeIssue({
        key: 'nikku/public#1',
        body: ''
      });
      await storeIssue({
        key: 'nikku/public#2',
        body: 'Closes #1'
      });
      await storeIssue({
        key: 'nikku/public#3',
        body: ''
      });
      await storeIssue({
        key: 'nikku/secret#1',
        body: 'Closes nikku/public#1',
        repository: {
          private: true
        }
      });
    });


    function storeIssue({ key, body, repository = {} }) {
      const [ name, number ] = key.split('/')[1].split('#');

      return store.updateIssue({
        id: key,
        key,
        number: Number(number),
        title: key,
        body,
        state: 'open',
        labels: [],
        assignees: [],
        pull_request: false,
        repository: {
          id: name,
          name,
          owner: { login: 'nikku' },
          ...repository
        }
      });
    }

    /**
     * Search issues like the board does: access filtered,
     * with links to inaccessible issues removed.
     *
     * @param {string} term
     * @param {(issue: any) => boolean} [canAccess]
     */
    function find(term, canAccess = () => true) {
      const searchFilter = search.getSearchFilter(term);

      return store.getIssues()
        .filter(canAccess)
        .map(issue => ({
          ...issue,
          links: store.getIssueLinks(issue).filter(link => canAccess(link.target))
        }))
        .filter(searchFilter)
        .map(issue => issue.key)
        .sort();
    }

    const publicOnlyFilter = issue => !issue.repository.private;


    it('should find issue and issues linking to it', function() {
      expect(find('ref:nikku/public#1')).to.eql([
        'nikku/public#1',
        'nikku/public#2',
        'nikku/secret#1'
      ]);
    });


    it('should find issue and issues it links to', function() {
      expect(find('ref:nikku/public#2')).to.eql([
        'nikku/public#1',
        'nikku/public#2'
      ]);
    });


    it('should find private issue and its links', function() {
      expect(find('ref:nikku/secret#1')).to.eql([
        'nikku/public#1',
        'nikku/secret#1'
      ]);
    });


    it('should not reveal links of inaccessible issue', function() {
      expect(find('ref:nikku/secret#1', publicOnlyFilter)).to.be.empty;
    });


    it('should hide inaccessible linking issues', function() {
      expect(find('ref:nikku/public#1', publicOnlyFilter)).to.eql([
        'nikku/public#1',
        'nikku/public#2'
      ]);
    });

  });


  describe('column', function() {

    let search;

    beforeEach(function() {
      search = createSearch();
    });


    it('should match column', function() {

      // given
      const filter = search.getSearchFilter('column:inbox');

      // when + then
      expect(filter(createIssue({ column: 'Inbox' }))).to.be.true;
      expect(filter(createIssue({ column: 'Backlog' }))).to.be.false;
    });


    it('should match column with spaces', function() {

      // given
      const filter = search.getSearchFilter('column:"Needs Review"');

      // when + then
      expect(filter(createIssue({ column: 'Needs Review' }))).to.be.true;
      expect(filter(createIssue({ column: 'In Review' }))).to.be.false;
    });


    it('should support negation', function() {

      // given
      const filter = search.getSearchFilter('-column:Done');

      // when + then
      expect(filter(createIssue({ column: 'Done' }))).to.be.false;
      expect(filter(createIssue({ column: 'Inbox' }))).to.be.true;
    });

  });


  describe('is:draft', function() {

    let search;

    beforeEach(function() {
      search = createSearch();
    });


    it('should match draft PR', function() {

      // given
      const filter = search.getSearchFilter('is:draft');

      const pull = createIssue({ pull_request: true, draft: true });

      // when + then
      expect(filter(pull)).to.be.true;
    });


    it('should NOT match ready PR', function() {

      // given
      const filter = search.getSearchFilter('is:draft');

      const pull = createIssue({ pull_request: true, draft: false });

      // when + then
      expect(filter(pull)).to.be.false;
    });


    it('should NOT match issue', function() {

      // given
      const filter = search.getSearchFilter('is:draft');

      const issue = createIssue();

      // when + then
      expect(filter(issue)).to.be.false;
    });


    it('should support negation', function() {

      // given
      const filter = search.getSearchFilter('-is:draft');

      const draft = createIssue({ pull_request: true, draft: true });
      const ready = createIssue({ pull_request: true, draft: false });

      // when + then
      expect(filter(draft)).to.be.false;
      expect(filter(ready)).to.be.true;
    });

  });


  describe('is:approved', function() {

    const botReview = { user: { login: 'copilot[bot]', type: 'Bot' }, author_association: 'COLLABORATOR', state: 'approved' };
    const collaboratorReview = { user: { login: 'nikku', type: 'User' }, author_association: 'COLLABORATOR', state: 'approved' };
    const nonCollaboratorReview = { user: { login: 'outsider', type: 'User' }, author_association: 'NONE', state: 'approved' };


    it('should NOT count bot approvals', function() {

      // given
      const search = createSearch();
      const filter = search.getSearchFilter('is:approved');

      const pr = createIssue({ pull_request: true, reviews: [ botReview ] });

      // when + then
      expect(filter(pr)).to.be.false;
    });


    it('should NOT count non-collaborator approvals', function() {

      // given
      const search = createSearch();
      const filter = search.getSearchFilter('is:approved');

      const pr = createIssue({ pull_request: true, reviews: [ nonCollaboratorReview ] });

      // when + then
      expect(filter(pr)).to.be.false;
    });


    it('should count collaborator approvals', function() {

      // given
      const search = createSearch();
      const filter = search.getSearchFilter('is:approved');

      const pr = createIssue({ pull_request: true, reviews: [ collaboratorReview ] });

      // when + then
      expect(filter(pr)).to.be.true;
    });


    it('should NOT count approval superseded by changes_requested', function() {

      // given
      const search = createSearch();
      const filter = search.getSearchFilter('is:approved');

      const pr = createIssue({
        pull_request: true,
        reviews: [
          { ...collaboratorReview, state: 'approved' },
          { ...collaboratorReview, state: 'changes_requested' }
        ]
      });

      // when + then
      expect(filter(pr)).to.be.false;
    });


    it('should count approval after changes_requested', function() {

      // given
      const search = createSearch();
      const filter = search.getSearchFilter('is:approved');

      const pr = createIssue({
        pull_request: true,
        reviews: [
          { ...collaboratorReview, state: 'changes_requested' },
          { ...collaboratorReview, state: 'approved' }
        ]
      });

      // when + then
      expect(filter(pr)).to.be.true;
    });


    describe('with treatBotsAsReviewers=true', function() {

      it('should count bot approvals', function() {

        // given
        const search = createSearch({ treatBotsAsReviewers: true });
        const filter = search.getSearchFilter('is:approved');

        const pr = createIssue({ pull_request: true, reviews: [ botReview ] });

        // when + then
        expect(filter(pr)).to.be.true;
      });

    });


    describe('via CLOSED_BY link', function() {

      it('should match issue if closing PR is approved', function() {

        // given
        const search = createSearch();
        const filter = search.getSearchFilter('is:approved');

        const issue = createIssue({
          links: [
            {
              type: LinkTypes.CLOSED_BY,
              target: createIssue({ pull_request: true, reviews: [ collaboratorReview ] })
            }
          ]
        });

        // when + then
        expect(filter(issue)).to.be.true;
      });


      it('should NOT match issue if closing PR is not approved', function() {

        // given
        const search = createSearch();
        const filter = search.getSearchFilter('is:approved');

        const issue = createIssue({
          links: [
            {
              type: LinkTypes.CLOSED_BY,
              target: createIssue({ pull_request: true, reviews: [] })
            }
          ]
        });

        // when + then
        expect(filter(issue)).to.be.false;
      });


      it('should match issue if ONE closing PR is approved', function() {

        // given
        const search = createSearch();
        const filter = search.getSearchFilter('is:approved');

        const issue = createIssue({
          links: [
            {
              type: LinkTypes.CLOSED_BY,
              target: createIssue({
                pull_request: true,
                reviews: [ collaboratorReview ]
              })
            },
            {
              type: LinkTypes.CLOSED_BY,
              target: createIssue({ pull_request: true, reviews: [] })
            }
          ]
        });

        // when + then
        expect(filter(issue)).to.be.true;
      });


      it('should NOT match issue with no CLOSED_BY links', function() {

        // given
        const search = createSearch();
        const filter = search.getSearchFilter('is:approved');

        const issue = createIssue({ links: [] });

        // when + then
        expect(filter(issue)).to.be.false;
      });

    });

  });


  describe('is:reviewed', function() {

    const botReview = { user: { login: 'copilot[bot]', type: 'Bot' }, author_association: 'COLLABORATOR', state: 'changes_requested' };
    const collaboratorReview = { user: { login: 'nikku', type: 'User' }, author_association: 'COLLABORATOR', state: 'changes_requested' };
    const nonCollaboratorReview = { user: { login: 'outsider', type: 'User' }, author_association: 'NONE', state: 'changes_requested' };


    it('should NOT count bot reviews', function() {

      // given
      const search = createSearch();
      const filter = search.getSearchFilter('is:reviewed');

      const pr = createIssue({ pull_request: true, reviews: [ botReview ] });

      // when + then
      expect(filter(pr)).to.be.false;
    });


    it('should NOT count non-collaborator reviews', function() {

      // given
      const search = createSearch();
      const filter = search.getSearchFilter('is:reviewed');

      const pr = createIssue({ pull_request: true, reviews: [ nonCollaboratorReview ] });

      // when + then
      expect(filter(pr)).to.be.false;
    });


    it('should count collaborator reviews', function() {

      // given
      const search = createSearch();
      const filter = search.getSearchFilter('is:reviewed');

      const pr = createIssue({ pull_request: true, reviews: [ collaboratorReview ] });

      // when + then
      expect(filter(pr)).to.be.true;
    });


    it('should NOT count comment-only review', function() {

      // given
      const search = createSearch();
      const filter = search.getSearchFilter('is:reviewed');

      const pr = createIssue({
        pull_request: true,
        reviews: [ { ...collaboratorReview, state: 'commented' } ]
      });

      // when + then
      expect(filter(pr)).to.be.false;
    });


    it('should count approval', function() {

      // given
      const search = createSearch();
      const reviewedFilter = search.getSearchFilter('is:reviewed');

      const pr = createIssue({
        pull_request: true,
        reviews: [ { ...collaboratorReview, state: 'approved' } ]
      });

      // when + then
      expect(reviewedFilter(pr)).to.be.true;
    });


    describe('with treatBotsAsReviewers=true', function() {

      it('should count bot reviews', function() {

        // given
        const search = createSearch({ treatBotsAsReviewers: true });
        const filter = search.getSearchFilter('is:reviewed');

        const pr = createIssue({ pull_request: true, reviews: [ botReview ] });

        // when + then
        expect(filter(pr)).to.be.true;
      });

    });


    describe('via CLOSED_BY link', function() {

      it('should match issue if closing PR is reviewed', function() {

        // given
        const search = createSearch();
        const filter = search.getSearchFilter('is:reviewed');

        const issue = createIssue({
          links: [
            {
              type: LinkTypes.CLOSED_BY,
              target: createIssue({
                pull_request: true,
                reviews: [ collaboratorReview ]
              })
            }
          ]
        });

        // when + then
        expect(filter(issue)).to.be.true;
      });


      it('should NOT match issue if closing PR is not reviewed', function() {

        // given
        const search = createSearch();
        const filter = search.getSearchFilter('is:reviewed');

        const issue = createIssue({
          links: [
            {
              type: LinkTypes.CLOSED_BY,
              target: createIssue({ pull_request: true, reviews: [] })
            }
          ]
        });

        // when + then
        expect(filter(issue)).to.be.false;
      });


      it('should match issue if ONE some closing PR is reviewed', function() {

        // given
        const search = createSearch();
        const filter = search.getSearchFilter('is:reviewed');

        const issue = createIssue({
          links: [
            {
              type: LinkTypes.CLOSED_BY,
              target: createIssue({ pull_request: true, reviews: [ collaboratorReview ] })
            },
            {
              type: LinkTypes.CLOSED_BY,
              target: createIssue({ pull_request: true, reviews: [] })
            }
          ]
        });

        // when + then
        expect(filter(issue)).to.be.true;
      });


      it('should NOT match issue with no CLOSED_BY links', function() {

        // given
        const search = createSearch();
        const filter = search.getSearchFilter('is:reviewed');

        const issue = createIssue({ links: [] });

        // when + then
        expect(filter(issue)).to.be.false;
      });

    });

  });


  describe('assignee', function() {

    const user = { login: 'nikku', last_checked: 0, access_token: 'token', avatar_url: 'url' };
    const anotherUser = { login: 'outsider', last_checked: 0, access_token: 'token', avatar_url: 'url' };


    it('should support assignee filter', function() {

      // given
      const search = createSearch();
      const filter = search.getSearchFilter('assignee:nikku');

      const issue = createIssue({ assignees: [ user ] });
      const anotherAssigneeIssue = createIssue({ assignees: [ anotherUser ] });

      // when + then
      expect(filter(issue)).to.be.true;
      expect(filter(anotherAssigneeIssue)).to.be.false;
    });


    it('should support assignee:@me filter', function() {

      // given
      const search = createSearch();
      const filter = search.getSearchFilter('assignee:@me', user);

      const issue = createIssue({ assignees: [ user ] });
      const anotherAssigneeIssue = createIssue({ assignees: [ anotherUser ] });

      // when + then
      expect(filter(issue)).to.be.true;
      expect(filter(anotherAssigneeIssue)).to.be.false;
    });


    it('should filter out if no user is provided for assignee:@me filter', function() {

      // given
      const search = createSearch();
      const filter = search.getSearchFilter('assignee:@me');

      const issue = createIssue({ assignees: [ user ] });
      const anotherAssigneeIssue = createIssue({ assignees: [ anotherUser ] });

      // when + then
      expect(filter(issue)).to.be.false;
      expect(filter(anotherAssigneeIssue)).to.be.false;
    });

  });


  describe('OR', function() {

    const collaboratorReview = { user: { login: 'nikku', type: 'User' }, author_association: 'COLLABORATOR', state: 'changes_requested' };


    it('should join terms', function() {

      // given
      const search = createSearch();
      const filter = search.getSearchFilter('!is:reviewed OR is:pull');

      const pr = createIssue({ pull_request: true, reviews: [ collaboratorReview ] });

      // when + then
      expect(filter(pr)).to.be.true;
    });

  });


  describe('AND', function() {

    const collaboratorReview = { user: { login: 'nikku', type: 'User' }, author_association: 'COLLABORATOR', state: 'changes_requested' };


    it('should join terms', function() {

      // given
      const search = createSearch();
      const filter = search.getSearchFilter('is:reviewed AND !is:pull');

      const pr = createIssue({ pull_request: true, reviews: [ collaboratorReview ] });

      // when + then
      expect(filter(pr)).to.be.false;
    });

  });


  describe('user and default filter', function() {

    const openIssue = createIssue({ state: 'open' });
    const closedIssue = createIssue({ state: 'closed' });


    describe('no default filter', function() {

      it('should handle no user search', function() {

        // given
        const search = createSearch();
        const filter = search.getSearchFilter('');

        // when + then
        expect(filter(openIssue)).to.be.true;
        expect(filter(closedIssue)).to.be.true;
      });


      it('should apply user search', function() {

        // given
        const search = createSearch();
        const filter = search.getSearchFilter('is:closed');

        // when + then
        expect(filter(openIssue)).to.be.false;
        expect(filter(closedIssue)).to.be.true;
      });

    });


    describe('with default filter', function() {

      it('should apply default filter if no user search', function() {

        // given
        const search = createSearch({ defaultFilter: 'is:open' });
        const filter = search.getSearchFilter('');

        // when + then
        expect(filter(openIssue)).to.be.true;
        expect(filter(closedIssue)).to.be.false;
      });


      it('should apply user search over default filter', function() {

        // given
        const search = createSearch({ defaultFilter: 'is:open' });
        const filter = search.getSearchFilter('is:closed');

        // when + then
        // user filter wins over default filter
        expect(filter(openIssue)).to.be.false;
        expect(filter(closedIssue)).to.be.true;
      });


      it('should combine @defaultFilter with user search', function() {

        // given
        const search = createSearch({ defaultFilter: 'is:open' });
        const filter = search.getSearchFilter('@defaultFilter is:issue');
        const openPull = { ...openIssue, pull_request: true };

        // when + then
        expect(filter(openIssue)).to.be.true;
        expect(filter(openPull)).to.be.false;
        expect(filter(closedIssue)).to.be.false;
      });


      it('should negate the entire @defaultFilter', function() {

        // given
        const search = createSearch({ defaultFilter: 'is:open label:foo' });
        const filter = search.getSearchFilter('!@defaultFilter');
        const openFooIssue = { ...openIssue, labels: [ { name: 'foo' } ] };

        // when + then
        expect(filter(openFooIssue)).to.be.false;
        expect(filter(openIssue)).to.be.true;
        expect(filter(closedIssue)).to.be.true;
      });


      it('should reject a self-referencing default filter', function() {
        expect(() => createSearch({ defaultFilter: 'is:open OR !@defaultFilter' }))
          .to.throw('defaultFilter must not reference @defaultFilter');
      });

    });


    it('should treat an unconfigured @defaultFilter as unrestricted', function() {

      // given
      const search = createSearch();
      const filter = search.getSearchFilter('@defaultFilter is:open');

      // when + then
      expect(filter(openIssue)).to.be.true;
      expect(filter(closedIssue)).to.be.false;
    });

  });


  describe('@me', function() {

    it('should search mentions of the current user', function() {

      // given
      const user = { login: 'walt', last_checked: 0, access_token: 'token', avatar_url: 'url' };
      const search = createSearch();
      const filter = search.getSearchFilter('@me', user);

      const mentioning = createIssue({ body: 'cc @walt' });
      const notMentioning = createIssue({ body: 'walter' });

      // when + then
      expect(filter(mentioning)).to.be.true;
      expect(filter(notMentioning)).to.be.false;
    });

  });

});
