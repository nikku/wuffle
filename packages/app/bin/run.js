#!/usr/bin/env node

import 'dotenv/config';

import {
  run as probotRun,
  isProduction,
  isSetup,
  validateAppManifest
} from '../lib/probot/index.js';

import fs from 'node:fs';
import path from 'node:path';

import { getLog } from '../lib/log.js';

import {
  getPackageVersion,
  relativePath
} from '../lib/util/index.js';

import validateSetup from '../lib/validate-setup.js';

const version = getPackageVersion();

const IS_PROD = isProduction();

const IS_SETUP = !IS_PROD && !isSetup();

/**
 * @param {import('pino').Logger} log
 *
 * @return {Promise<void>}
 */
async function validate(log) {

  log.info('Validating setup');

  const problems = await validateSetup({
    env: process.env,
    cwd: process.cwd(),
    boardAssetsPath: projectPath('../public/index.html')
  });

  function isFatal(problem) {
    return problem.type === 'ERROR';
  }

  const fatal = problems.some(isFatal);

  if (problems.length) {

    for (const problem of problems) {
      log[isFatal(problem) ? 'error' : 'warn'](problem.message);
    }

    if (!IS_SETUP) {
      log[fatal ? 'error' : 'warn']('Please refer to https://wuffle.dev for configuration and setup instructions');
    }

    if (fatal) {
      log.error('Exiting due to error(s)');
      process.exit(1);
    }
  }
}

/**
 * @param { import('pino').Logger } log
 */
async function performSetup(log) {

  log.warn('Running first time setup');

  const configPath = path.resolve('wuffle.config.js');

  if (!process.env.BOARD_CONFIG && !fs.existsSync(configPath)) {
    fs.copyFileSync(projectPath('../wuffle.config.example.js'), configPath);

    log.info('Created board config: wuffle.config.js');
  }

  const manifestPath = path.resolve('app.yml');

  if (!fs.existsSync(manifestPath)) {
    fs.copyFileSync(projectPath('../app.yml'), manifestPath);

    log.info('Created GitHub App manifest: app.yml');
  }

  log.info('Validating GitHub App manifest');

  const errors = validateAppManifest();

  if (errors.length) {
    for (const error of errors) {
      log.error(error.message);
    }

    log.warn('Please correct above errors and restart');

    process.exit(1);
  }
}

async function start() {

  const { default: app } = await import('../index.js');

  await probotRun(app);
}

/**
 * @param { import('pino').Logger } log
 */
async function open(log) {

  const url = process.env.BASE_URL || 'http://localhost:3000';

  if (IS_SETUP) {
    log.warn('GitHub App is not configured yet');
    log.warn(`Visit ${url} to continue the setup`);
  } else {
    log.info(`Wuffle started on ${url}`);
  }
}

/**
 * @param { import('pino').Logger } log
 */
async function run(log) {

  log.info(`Running Wuffle v${version} in ${process.cwd()}`);

  try {
    if (IS_SETUP) {
      await performSetup(log);
    }

    await validate(log);
    await start(log);
    await open(log);

  } catch (err) {
    log.error(err);

    process.exit(1);
  }
}

function projectPath(file) {
  return relativePath(file, import.meta.url);
}

async function createLog() {

  const rootLog = await getLog();

  return rootLog.child({
    name: 'wuffle:run'
  });
}


createLog().then(run).catch(err => {
  console.error(err);

  process.exit(2);
});
