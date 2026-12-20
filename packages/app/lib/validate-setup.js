import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import Columns from './columns.js';

/**
 * Validate application setup without logging,
 * writing files or starting the app. Configuration modules execute on import.
 *
 * @param {Object} options
 * @param {NodeJS.ProcessEnv} options.env
 * @param {string} options.cwd
 * @param {string | URL} options.boardAssetsPath Package asset location, not relative to cwd.
 *
 * @return {Promise<Array<{ type: 'ERROR' | 'WARN', message: string }>>}
 */
export default async function validateSetup({
  env,
  cwd,
  boardAssetsPath
}) {
  const isProduction = env.NODE_ENV === 'production';
  const isFirstTimeSetup = !isProduction && !(env.APP_ID && (env.PRIVATE_KEY || env.PRIVATE_KEY_PATH));
  const configurationProblem = isProduction ? error : warning;

  const problems = await Promise.all([
    !isProduction ? warning('Not running in production mode') : null,
    checkEnv('APP_ID', isProduction),
    checkEnv('BASE_URL', isProduction),
    checkEnv('GITHUB_CLIENT_ID', isProduction),
    checkEnv('GITHUB_CLIENT_SECRET', isProduction),
    checkEnv([ 'PRIVATE_KEY', 'PRIVATE_KEY_PATH' ], !isFirstTimeSetup),
    checkEnv('SESSION_SECRET', isProduction),
    checkEnv('WEBHOOK_SECRET', isProduction),
    checkDumpConfig(),
    checkConfig(),
    checkBoardAssets(),
    checkBaseUrl()
  ]);

  return problems.flat().filter(problem => problem !== undefined && problem !== null);

  function checkEnv(key, required = false) {
    const keys = Array.isArray(key) ? key : [ key ];

    if (!keys.some(key => env[key])) {
      return (required ? error : warning)(
        Array.isArray(key)
          ? `Missing one of env.{${keys.join(',')}}`
          : `Missing env.${key}`
      );
    }
  }

  function checkDumpConfig() {
    if (env.S3_BUCKET) {
      return [
        checkEnv('AWS_ACCESS_KEY_ID', true),
        checkEnv('AWS_SECRET_ACCESS_KEY', true),
        checkEnv('S3_BUCKET', true),
        checkEnv('S3_REGION', true)
      ];
    }
  }

  function checkBaseUrl() {
    const baseUrl = env.BASE_URL;

    if (!baseUrl) {
      return;
    }

    if (!baseUrl.startsWith('http')) {
      return error('env.BASE_URL must start with protocol (http/https)');
    }

    let url;

    try {
      url = new URL(baseUrl);
    } catch {
      return error('env.BASE_URL must be a valid URL');
    }

    // Reject the board route, not a hostname containing "board".
    if (url.pathname.replace(/\/+$/, '').endsWith('/board')) {
      return error('env.BASE_URL must point to the root of the webapp');
    }

    if (baseUrl.endsWith('/')) {
      return error('env.BASE_URL must not end with trailing slash');
    }
  }

  function checkBoardAssets() {
    if (!fs.existsSync(boardAssetsPath)) {
      return configurationProblem('board assets not found, please compile them via npm run build');
    }
  }

  async function checkConfig() {
    let config;

    if (env.BOARD_CONFIG) {
      try {
        config = JSON.parse(env.BOARD_CONFIG);
      } catch (err) {

        return configurationProblem(`Failed to parse env.BOARD_CONFIG as JSON: ${err.message}`);
      }
    }

    if (!config) {
      const configUrl = pathToFileURL(path.resolve(cwd, 'wuffle.config.js'));

      try {
        const module = await import(configUrl.href);

        config = module.default || module;
      } catch (err) {

        // A missing entry point is an expected configuration problem.
        // Dependency/import failures must remain visible to the caller.
        if (err.code === 'ERR_MODULE_NOT_FOUND' && err.url === configUrl.href) {
          return configurationProblem('Board not configured via env.BOARD_CONFIG or wuffle.config.js');
        }

        throw err;
      }
    }

    return [
      checkConfigName(config),
      checkConfigColumns(config)
    ];
  }

  function checkConfigName(config) {
    if (!config.name) {
      return configurationProblem('missing config.name');
    }

    if (config.allowedOrgs && !Array.isArray(config.allowedOrgs)) {
      return configurationProblem('config.allowedOrgs must be String[]');
    }
  }

  function checkConfigColumns(config) {
    if (!config.columns) {
      return error('missing config.columns');
    }

    try {
      new Columns(config.columns);
    } catch (err) {
      return error(err.message);
    }
  }
}

/**
 * @param {string} message
 */
function error(message) {
  return { type: /** @type {const} */ ('ERROR'), message };
}

/**
 * @param {string} message
 */
function warning(message) {
  return { type: /** @type {const} */ ('WARN'), message };
}
