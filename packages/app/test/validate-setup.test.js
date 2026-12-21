import { expect } from 'chai';

import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import validateSetup from 'wuffle/lib/validate-setup.js';


describe('setup validation', function() {

  let cwd, env, config, boardAssetsPath;

  beforeEach(async function() {
    cwd = await mkdtemp(path.join(tmpdir(), 'wuffle-validation-'));
    boardAssetsPath = path.join(cwd, 'index.html');

    env = {
      NODE_ENV: 'production',
      APP_ID: '123',
      BASE_URL: 'https://wuffle.example.com',
      GITHUB_CLIENT_ID: 'client',
      GITHUB_CLIENT_SECRET: 'secret',
      PRIVATE_KEY: 'key',
      SESSION_SECRET: 'session',
      WEBHOOK_SECRET: 'webhook'
    };

    config = {
      name: 'Test board',
      columns: [
        { name: 'Inbox', label: null },
        { name: 'In Progress', label: 'in progress' },
        { name: 'Needs Review', label: 'needs review' },
        { name: 'Done', label: null, closed: true }
      ]
    };

    await writeFile(path.join(cwd, 'package.json'), '{"type":"module"}');
    await writeFile(boardAssetsPath, '<html></html>');
    await writeConfig();
  });

  afterEach(async function() {
    await rm(cwd, { recursive: true, force: true });
  });

  function writeConfig(source = `export default ${JSON.stringify(config)};`) {
    return writeFile(path.join(cwd, 'wuffle.config.js'), source);
  }

  function validate(overrides = {}) {
    return validateSetup({
      env: { ...env, ...overrides },
      cwd,
      boardAssetsPath
    });
  }


  it('should accept a valid setup', async function() {
    expect(await validate()).to.eql([]);
  });


  describe('required configuration', function() {

    it('should allow missing credentials during first-time setup', async function() {
      const problems = await validate({
        NODE_ENV: 'development',
        APP_ID: undefined,
        PRIVATE_KEY: undefined
      });

      expect(problems).to.deep.include({
        type: 'WARN',
        message: 'Missing one of env.{PRIVATE_KEY,PRIVATE_KEY_PATH}'
      });
      expect(problems.some(problem => problem.type === 'ERROR')).to.be.false;
    });

    for (const [ mode, type ] of [
      [ 'production', 'ERROR' ],
      [ 'development', 'WARN' ]
    ]) {
      describe(`in ${mode}`, function() {

        for (const [ name, key ] of [
          [ 'app ID', 'APP_ID' ],
          [ 'base URL', 'BASE_URL' ],
          [ 'client ID', 'GITHUB_CLIENT_ID' ],
          [ 'client secret', 'GITHUB_CLIENT_SECRET' ],
          [ 'session secret', 'SESSION_SECRET' ],
          [ 'webhook secret', 'WEBHOOK_SECRET' ]
        ]) {
          it(`should report a missing ${name}`, async function() {
            const problems = await validate({ NODE_ENV: mode, [key]: undefined });

            expect(problems).to.deep.include({
              type,
              message: `Missing env.${key}`
            });
          });
        }

      });
    }

  });


  describe('private key', function() {

    it('should accept an inline key', async function() {
      expect(await validate()).to.eql([]);
    });


    it('should accept a key file path', async function() {
      const problems = await validate({
        PRIVATE_KEY: undefined,
        PRIVATE_KEY_PATH: '/configured/key.pem'
      });

      expect(problems).to.eql([]);
    });


    it('should accept both key sources', async function() {
      const problems = await validate({ PRIVATE_KEY_PATH: '/configured/key.pem' });

      expect(problems).to.eql([]);
    });


    it('should reject missing key sources in production', async function() {
      const problems = await validate({ PRIVATE_KEY: undefined });

      expect(problems).to.eql([
        { type: 'ERROR', message: 'Missing one of env.{PRIVATE_KEY,PRIVATE_KEY_PATH}' }
      ]);
    });

  });


  describe('base URL', function() {

    it('should accept a hostname starting with board', async function() {
      const problems = await validate({ BASE_URL: 'https://board.example.com' });

      expect(problems).to.eql([]);
    });


    it('should accept a local address with a port', async function() {
      const problems = await validate({ BASE_URL: 'http://localhost:3000' });

      expect(problems).to.eql([]);
    });


    it('should accept a path not ending in the board route', async function() {
      const problems = await validate({ BASE_URL: 'https://example.com/taskboard' });

      expect(problems).to.eql([]);
    });


    it('should reject the board route', async function() {
      const problems = await validate({ BASE_URL: 'https://example.com/board' });

      expect(problems).to.eql([
        { type: 'ERROR', message: 'env.BASE_URL must point to the root of the webapp' }
      ]);
    });


    it('should reject the board route with a trailing slash', async function() {
      const problems = await validate({ BASE_URL: 'https://example.com/board/' });

      expect(problems).to.eql([
        { type: 'ERROR', message: 'env.BASE_URL must point to the root of the webapp' }
      ]);
    });


    it('should reject a nested board route', async function() {
      const problems = await validate({ BASE_URL: 'https://example.com/team/board' });

      expect(problems).to.eql([
        { type: 'ERROR', message: 'env.BASE_URL must point to the root of the webapp' }
      ]);
    });


    it('should reject a missing protocol', async function() {
      const problems = await validate({ BASE_URL: 'example.com' });

      expect(problems).to.eql([
        { type: 'ERROR', message: 'env.BASE_URL must start with protocol (http/https)' }
      ]);
    });


    it('should reject a malformed URL', async function() {
      const problems = await validate({ BASE_URL: 'http://' });

      expect(problems).to.eql([
        { type: 'ERROR', message: 'env.BASE_URL must be a valid URL' }
      ]);
    });


    it('should reject a trailing slash', async function() {
      const problems = await validate({ BASE_URL: 'https://example.com/' });

      expect(problems).to.eql([
        { type: 'ERROR', message: 'env.BASE_URL must not end with trailing slash' }
      ]);
    });

  });


  describe('board configuration', function() {

    it('should prefer inline configuration over the file', async function() {
      await writeConfig('throw new Error("must not import");');

      const problems = await validate({ BOARD_CONFIG: JSON.stringify(config) });

      expect(problems).to.eql([]);
    });


    it('should report malformed inline JSON without falling back to the file', async function() {
      const problems = await validate({ BOARD_CONFIG: '{' });

      expect(problems).to.have.length(1);
      expect(problems[0].type).to.eql('ERROR');
      expect(problems[0].message).to.match(/^Failed to parse env.BOARD_CONFIG as JSON:/);
    });

    for (const [ mode, type ] of [
      [ 'production', 'ERROR' ],
      [ 'development', 'WARN' ]
    ]) {
      it(`should report a missing configuration in ${mode}`, async function() {
        await rm(path.join(cwd, 'wuffle.config.js'));

        const problems = await validate({ NODE_ENV: mode });

        expect(problems).to.deep.include({
          type,
          message: 'Board not configured via env.BOARD_CONFIG or wuffle.config.js'
        });
      });


      it(`should report a missing name in ${mode}`, async function() {
        const problems = await validate({
          NODE_ENV: mode,
          BOARD_CONFIG: JSON.stringify({ ...config, name: undefined })
        });

        expect(problems).to.deep.include({
          type,
          message: 'missing config.name'
        });
      });


      it(`should reject missing columns in ${mode}`, async function() {
        const problems = await validate({
          NODE_ENV: mode,
          BOARD_CONFIG: JSON.stringify({ ...config, columns: undefined })
        });

        expect(problems).to.deep.include({
          type: 'ERROR',
          message: 'missing config.columns'
        });
      });
    }


    it('should reject invalid allowed organizations', async function() {
      const problems = await validate({
        BOARD_CONFIG: JSON.stringify({ ...config, allowedOrgs: 'not-an-array' })
      });

      expect(problems).to.eql([
        { type: 'ERROR', message: 'config.allowedOrgs must be String[]' }
      ]);
    });


    it('should report invalid column mappings', async function() {
      const problems = await validate({
        BOARD_CONFIG: JSON.stringify({
          ...config,
          columns: [ { name: 'Inbox', label: null } ]
        })
      });

      expect(problems).to.eql([
        { type: 'ERROR', message: 'no column mapped to state IN_PROGRESS or called In Progress' }
      ]);
    });


    it('should propagate failures inside configuration modules', async function() {
      await writeConfig('throw new Error("configuration failed");');

      try {
        await validate();
        expect.fail('expected validation to reject');
      } catch (err) {
        expect(err.message).to.eql('configuration failed');
      }
    });

  });


  describe('board assets', function() {

    for (const [ mode, type ] of [
      [ 'production', 'ERROR' ],
      [ 'development', 'WARN' ]
    ]) {
      it(`should report missing assets in ${mode}`, async function() {
        await rm(boardAssetsPath);

        const problems = await validate({ NODE_ENV: mode });

        expect(problems).to.deep.include({
          type,
          message: 'board assets not found, please compile them via npm run build'
        });
      });
    }

  });


  describe('object storage', function() {

    for (const [ name, key ] of [
      [ 'an access key ID', 'AWS_ACCESS_KEY_ID' ],
      [ 'a secret access key', 'AWS_SECRET_ACCESS_KEY' ],
      [ 'a region', 'S3_REGION' ]
    ]) {
      it(`should require ${name} when enabled, even in development`, async function() {
        const problems = await validate({
          NODE_ENV: 'development',
          S3_BUCKET: 'bucket',
          AWS_ACCESS_KEY_ID: 'access',
          AWS_SECRET_ACCESS_KEY: 'secret',
          S3_REGION: 'region',
          [key]: undefined
        });

        expect(problems).to.deep.include({
          type: 'ERROR',
          message: `Missing env.${key}`
        });
      });
    }

  });


  it('should report all independent configuration problems', async function() {
    const problems = await validate({
      APP_ID: undefined,
      GITHUB_CLIENT_ID: undefined,
      BASE_URL: 'https://example.com/board'
    });

    expect(problems).to.have.deep.members([
      { type: 'ERROR', message: 'Missing env.APP_ID' },
      { type: 'ERROR', message: 'Missing env.GITHUB_CLIENT_ID' },
      { type: 'ERROR', message: 'env.BASE_URL must point to the root of the webapp' }
    ]);
  });

});
