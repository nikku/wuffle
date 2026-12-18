/**
 * Validate the `env.BASE_URL` configuration value.
 *
 * @param {string} [baseUrl]
 *
 * @return {string|undefined} the problem with the configured URL, if any
 */
export function getBaseUrlProblem(baseUrl) {

  if (!baseUrl) {
    return;
  }

  if (!baseUrl.startsWith('http')) {
    return 'env.BASE_URL must start with protocol (http/https)';
  }

  let url;

  try {
    url = new URL(baseUrl);
  } catch {
    return 'env.BASE_URL must be a valid URL';
  }

  // the board must be served from the root, so a URL such as
  // https://example.com/board is rejected; a host such as
  // https://board.example.com is fine
  if (url.pathname.replace(/\/+$/, '').endsWith('/board')) {
    return 'env.BASE_URL must point to the root of the webapp';
  }

  if (baseUrl.endsWith('/')) {
    return 'env.BASE_URL must not end with trailing slash';
  }
}