/**
 * Pure helper utilities for Git Size Chrome Extension.
 * Compatible with browser ES modules and Node.js ESM tests.
 */

export const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes

const RESERVED_GITHUB_PATHS = new Set([
  'about',
  'account',
  'apps',
  'codespaces',
  'collections',
  'contact',
  'copilot',
  'customer-stories',
  'dashboard',
  'enterprise',
  'events',
  'explore',
  'features',
  'gist',
  'integrations',
  'issues',
  'login',
  'logout',
  'marketplace',
  'new',
  'notifications',
  'organizations',
  'orgs',
  'pricing',
  'pulls',
  'readme',
  'resources',
  'search',
  'security',
  'sessions',
  'settings',
  'signup',
  'site',
  'solutions',
  'sponsors',
  'stars',
  'team',
  'topics',
  'trending',
  'users',
  'watching',
]);

const VALID_OWNER_RE = /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?$/;
const VALID_REPO_RE = /^[a-zA-Z0-9._-]+$/;

/**
 * Parse a GitHub repository owner and name from any URL inside that repo.
 * Supports root repo URLs, /tree/..., /blob/..., /issues, /pulls, trailing slashes,
 * query strings, hash fragments, and optional .git suffixes.
 *
 * @param {string} tabUrl
 * @returns {{ owner: string, repo: string, fullName: string } | null}
 */
export function parseGitHubRepoUrl(tabUrl) {
  if (typeof tabUrl !== 'string' || tabUrl.trim() === '') {
    return null;
  }

  let parsed;
  try {
    parsed = new URL(tabUrl.trim());
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  if (host !== 'github.com' && host !== 'www.github.com') {
    return null;
  }

  const segments = parsed.pathname.split('/').filter(Boolean);
  if (segments.length < 2) {
    return null;
  }

  let owner;
  let rawRepo;
  try {
    owner = decodeURIComponent(segments[0]);
    rawRepo = decodeURIComponent(segments[1]);
  } catch {
    return null;
  }
  const repo = rawRepo.replace(/\.git$/i, '');

  if (RESERVED_GITHUB_PATHS.has(owner.toLowerCase())) {
    return null;
  }

  if (!VALID_OWNER_RE.test(owner)) {
    return null;
  }

  if (!repo || repo === '.' || repo === '..' || !VALID_REPO_RE.test(repo)) {
    return null;
  }

  return {
    owner,
    repo,
    fullName: `${owner}/${repo}`,
  };
}

/**
 * Format a repository size (in KB, as returned by GitHub REST API) into KB / MB / GB
 * with 2 decimal places.
 *
 * @param {number} sizeInKb
 * @returns {string}
 */
export function formatRepoSize(sizeInKb) {
  if (typeof sizeInKb !== 'number' || !Number.isFinite(sizeInKb) || sizeInKb < 0) {
    return 'N/A';
  }

  const KB_PER_MB = 1024;
  const KB_PER_GB = 1024 * 1024;

  if (sizeInKb >= KB_PER_GB) {
    const gb = Math.round((sizeInKb / KB_PER_GB) * 100) / 100;
    return `${gb.toFixed(2)} GB`;
  }

  if (sizeInKb >= KB_PER_MB) {
    const mb = Math.round((sizeInKb / KB_PER_MB) * 100) / 100;
    return `${mb.toFixed(2)} MB`;
  }

  const kb = Math.round(sizeInKb * 100) / 100;
  return `${kb.toFixed(2)} KB`;
}

/**
 * Build a copyable shallow git clone command for the given owner and repository.
 *
 * @param {string} owner
 * @param {string} repo
 * @returns {string}
 */
export function buildShallowCloneCommand(owner, repo) {
  if (typeof owner !== 'string' || typeof repo !== 'string') {
    throw new TypeError('Both owner and repo must be non-empty strings');
  }

  const cleanOwner = owner.trim();
  const cleanRepo = repo.trim().replace(/\.git$/i, '');

  if (!cleanOwner || !cleanRepo) {
    throw new TypeError('Both owner and repo must be non-empty strings');
  }

  return `git clone --depth 1 https://github.com/${cleanOwner}/${cleanRepo}.git`;
}

/**
 * Format a numeric count (e.g. GitHub stars) compactly.
 *
 * @param {number} count
 * @returns {string}
 */
export function formatCompactNumber(count) {
  if (typeof count !== 'number' || !Number.isFinite(count) || count < 0) {
    return '0';
  }
  if (count >= 1_000_000) {
    return `${(Math.round((count / 1_000_000) * 10) / 10).toFixed(1)}M`;
  }
  if (count >= 1_000) {
    return `${(Math.round((count / 1_000) * 10) / 10).toFixed(1)}k`;
  }
  return String(Math.round(count));
}

/**
 * Build a normalized storage cache key for a repository.
 *
 * @param {string} owner
 * @param {string} repo
 * @returns {string}
 */
export function getCacheKey(owner, repo) {
  return `repo:${String(owner).toLowerCase()}/${String(repo).toLowerCase()}`;
}

/**
 * Check whether a cached entry is still fresh within the TTL window.
 *
 * @param {{ fetchedAt?: number, data?: unknown } | null | undefined} entry
 * @param {number} [now=Date.now()]
 * @param {number} [ttlMs=CACHE_TTL_MS]
 * @returns {boolean}
 */
export function isCacheValid(entry, now = Date.now(), ttlMs = CACHE_TTL_MS) {
  if (!entry || typeof entry !== 'object' || !entry.data) {
    return false;
  }
  if (typeof entry.fetchedAt !== 'number' || !Number.isFinite(entry.fetchedAt)) {
    return false;
  }
  const age = now - entry.fetchedAt;
  return age >= 0 && age < ttlMs;
}

/**
 * Normalize the GitHub REST API repository payload into a compact summary object.
 *
 * @param {Record<string, any>} apiData
 * @param {{ owner: string, repo: string }} fallbackRepo
 */
export function extractRepoSummary(apiData, fallbackRepo) {
  const fullName =
    typeof apiData?.full_name === 'string' && apiData.full_name.includes('/')
      ? apiData.full_name
      : `${fallbackRepo.owner}/${fallbackRepo.repo}`;
  const [owner, repo] = fullName.split('/');
  const sizeKb = typeof apiData?.size === 'number' ? apiData.size : 0;

  return {
    owner,
    repo,
    fullName,
    sizeKb,
    formattedSize: formatRepoSize(sizeKb),
    language: apiData?.language || 'N/A',
    stars: typeof apiData?.stargazers_count === 'number' ? apiData.stargazers_count : 0,
    defaultBranch: apiData?.default_branch || 'main',
    isPrivate: Boolean(apiData?.private),
    cloneCommand: buildShallowCloneCommand(owner, repo),
  };
}

/**
 * Parse GitHub's X-RateLimit-Reset header (Unix epoch seconds) into a human-readable
 * wait string (e.g. "in 12 min" or "soon").
 *
 * @param {string | number | null | undefined} resetHeader
 * @param {number} [nowMs=Date.now()]
 * @returns {string}
 */
export function formatRateLimitReset(resetHeader, nowMs = Date.now()) {
  if (resetHeader === null || resetHeader === undefined || resetHeader === '') {
    return 'shortly';
  }
  const resetSeconds = Number(resetHeader);
  if (!Number.isFinite(resetSeconds) || resetSeconds <= 0) {
    return 'shortly';
  }
  const diffMs = resetSeconds * 1000 - nowMs;
  if (diffMs <= 0) {
    return 'shortly';
  }
  const minutes = Math.max(1, Math.ceil(diffMs / 60_000));
  return minutes === 1 ? 'in 1 minute' : `in ${minutes} minutes`;
}
