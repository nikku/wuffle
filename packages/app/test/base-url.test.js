import { expect } from 'chai';

import { getBaseUrlProblem } from 'wuffle/lib/base-url.js';


describe('base-url', function() {

  function expectProblem(baseUrl, message) {
    expect(getBaseUrlProblem(baseUrl)).to.eql(message);
  }

  it('should accept <undefined>', function() {
    expectProblem(undefined, undefined);
  });


  it('should accept root URL', function() {
    expectProblem('https://wuffle.example.com', undefined);
  });


  it('should accept localhost URL', function() {
    expectProblem('http://localhost:3000', undefined);
  });


  it('should accept host starting with board', function() {
    expectProblem('https://board.myproject.com', undefined);
  });


  it('should accept sub-path not ending with /board', function() {
    expectProblem('https://example.com/taskboard', undefined);
  });


  it('should reject URL pointing to /board', function() {
    expectProblem(
      'https://example.com/board',
      'env.BASE_URL must point to the root of the webapp'
    );
  });


  it('should reject URL pointing to /board/', function() {
    expectProblem(
      'https://example.com/board/',
      'env.BASE_URL must point to the root of the webapp'
    );
  });


  it('should reject URL without protocol', function() {
    expectProblem(
      'example.com',
      'env.BASE_URL must start with protocol (http/https)'
    );
  });


  it('should reject URL with trailing slash', function() {
    expectProblem(
      'https://example.com/',
      'env.BASE_URL must not end with trailing slash'
    );
  });


  it('should reject invalid URL', function() {
    expectProblem(
      'http://',
      'env.BASE_URL must be a valid URL'
    );
  });

});