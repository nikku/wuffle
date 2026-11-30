import { expect } from 'chai';

import express from 'express';

import { bootstrap } from '../../helpers/index.js';

import AuthRoutesModule from 'wuffle/lib/apps/auth-routes/index.js';


describe('apps/auth-routes', function() {

  let server, baseUrl, originalBaseUrl;

  beforeEach(async function() {

    originalBaseUrl = process.env.BASE_URL;

    process.env.BASE_URL = 'http://localhost:3000';

    const router = express.Router();

    await bootstrap({
      additionalModules: [
        {
          router: [ 'value', router ],
          securityContext: [ 'value', {} ]
        },
        AuthRoutesModule
      ]
    });

    await new Promise(resolve => {
      server = express().use(router).listen(0, resolve);
    });

    baseUrl = `http://localhost:${server.address().port}`;
  });

  afterEach(function() {
    server.close();

    if (originalBaseUrl === undefined) {
      delete process.env.BASE_URL;
    } else {
      process.env.BASE_URL = originalBaseUrl;
    }
  });


  async function logoutFrom(referer) {
    const response = await fetch(`${baseUrl}/wuffle/logout`, {
      headers: { referer },
      redirect: 'manual'
    });

    return response.headers.get('location');
  }


  describe('redirect', function() {

    it('should redirect to app page', async function() {
      expect(await logoutFrom('http://localhost:3000/board?s=foo')).to.eql('http://localhost:3000/board?s=foo');
    });


    it('should NOT redirect to other origin', async function() {
      expect(await logoutFrom('http://localhost:3000.attacker.net/')).to.eql('http://localhost:3000/board');
    });

  });

});
