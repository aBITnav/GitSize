import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  CACHE_TTL_MS,
  buildShallowCloneCommand,
  extractRepoSummary,
  formatCompactNumber,
  formatRateLimitReset,
  formatRepoSize,
  getCacheKey,
  isCacheValid,
  parseGitHubRepoUrl,
} from '../utils.js';

describe('parseGitHubRepoUrl', () => {
  it('parses root GitHub repository URLs', () => {
    assert.deepEqual(parseGitHubRepoUrl('https://github.com/aBITnav/GitSize'), {
      owner: 'aBITnav',
      repo: 'GitSize',
      fullName: 'aBITnav/GitSize',
    });
  });

  it('handles trailing slashes, query strings, and hash fragments', () => {
    assert.deepEqual(
      parseGitHubRepoUrl('https://github.com/aBITnav/GitSize/?tab=readme-ov-file#instructions'),
      {
        owner: 'aBITnav',
        repo: 'GitSize',
        fullName: 'aBITnav/GitSize',
      },
    );
  });

  it('parses nested pages inside a repository (/tree, /blob, /issues, /pulls)', () => {
    const urls = [
      'https://github.com/facebook/react/tree/main/packages/react',
      'https://github.com/facebook/react/blob/main/README.md#L1-L20',
      'https://github.com/facebook/react/issues?q=is%3Aopen',
      'https://github.com/facebook/react/issues/12345',
      'https://github.com/facebook/react/pulls',
      'https://github.com/facebook/react/pull/999/files',
      'https://github.com/facebook/react/releases/tag/v19.0.0',
    ];

    for (const url of urls) {
      assert.deepEqual(parseGitHubRepoUrl(url), {
        owner: 'facebook',
        repo: 'react',
        fullName: 'facebook/react',
      });
    }
  });

  it('handles www.github.com and optional .git suffix', () => {
    assert.deepEqual(parseGitHubRepoUrl('https://www.github.com/vercel/next.js.git'), {
      owner: 'vercel',
      repo: 'next.js',
      fullName: 'vercel/next.js',
    });
  });

  it('returns null for non-GitHub URLs, user profiles, and reserved GitHub routes', () => {
    const invalidUrls = [
      '',
      '   ',
      null,
      undefined,
      'not-a-valid-url',
      'chrome://extensions',
      'https://gitlab.com/owner/repo',
      'https://github.com/',
      'https://github.com/aBITnav',
      'https://github.com/settings/tokens',
      'https://github.com/topics/chrome-extension',
      'https://github.com/orgs/github/repositories',
      'https://github.com/marketplace/actions',
      'https://github.com/%E0%A4%A/repo',
      'javascript:alert(1)',
    ];

    for (const url of invalidUrls) {
      assert.equal(parseGitHubRepoUrl(url), null, `Expected null for ${String(url)}`);
    }
  });
});

describe('formatRepoSize', () => {
  it('formats sizes under 1024 KB in KB with 2 decimal places', () => {
    assert.equal(formatRepoSize(0), '0.00 KB');
    assert.equal(formatRepoSize(42), '42.00 KB');
    assert.equal(formatRepoSize(512.345), '512.35 KB');
    assert.equal(formatRepoSize(1023), '1023.00 KB');
  });

  it('formats megabyte sizes in MB with 2 decimal places', () => {
    assert.equal(formatRepoSize(1024), '1.00 MB');
    assert.equal(formatRepoSize(1536), '1.50 MB');
    assert.equal(formatRepoSize(15176), '14.82 MB');
  });

  it('formats gigabyte sizes in GB with 2 decimal places', () => {
    assert.equal(formatRepoSize(1024 * 1024), '1.00 GB');
    assert.equal(formatRepoSize(2.5 * 1024 * 1024), '2.50 GB');
  });

  it('returns N/A for negative or invalid values', () => {
    assert.equal(formatRepoSize(-1), 'N/A');
    assert.equal(formatRepoSize(Number.NaN), 'N/A');
    assert.equal(formatRepoSize(Number.POSITIVE_INFINITY), 'N/A');
    assert.equal(formatRepoSize(null), 'N/A');
    assert.equal(formatRepoSize('100'), 'N/A');
  });
});

describe('buildShallowCloneCommand', () => {
  it('builds a shallow git clone command', () => {
    assert.equal(
      buildShallowCloneCommand('aBITnav', 'GitSize'),
      'git clone --depth 1 https://github.com/aBITnav/GitSize.git',
    );
  });

  it('trims whitespace and avoids duplicate .git suffix', () => {
    assert.equal(
      buildShallowCloneCommand(' aBITnav ', ' GitSize.git '),
      'git clone --depth 1 https://github.com/aBITnav/GitSize.git',
    );
  });

  it('throws TypeError when owner or repo is missing', () => {
    assert.throws(() => buildShallowCloneCommand('', 'GitSize'), TypeError);
    assert.throws(() => buildShallowCloneCommand('aBITnav', ''), TypeError);
    assert.throws(() => buildShallowCloneCommand(null, 'GitSize'), TypeError);
  });
});

describe('formatCompactNumber', () => {
  it('formats counts across ones, thousands, and millions', () => {
    assert.equal(formatCompactNumber(0), '0');
    assert.equal(formatCompactNumber(42), '42');
    assert.equal(formatCompactNumber(1000), '1.0k');
    assert.equal(formatCompactNumber(1250), '1.3k');
    assert.equal(formatCompactNumber(1_540_000), '1.5M');
    assert.equal(formatCompactNumber(-10), '0');
    assert.equal(formatCompactNumber(Number.NaN), '0');
  });
});

describe('cache helpers', () => {
  it('builds lowercase cache keys', () => {
    assert.equal(getCacheKey('aBITnav', 'GitSize'), 'repo:abitnav/gitsize');
  });

  it('validates 10-minute TTL window accurately', () => {
    assert.equal(CACHE_TTL_MS, 10 * 60 * 1000);
    const now = 1_700_000_000_000;
    const validEntry = { data: { sizeKb: 100 }, fetchedAt: now - 5 * 60 * 1000 };
    const expiredEntry = { data: { sizeKb: 100 }, fetchedAt: now - CACHE_TTL_MS };
    const futureEntry = { data: { sizeKb: 100 }, fetchedAt: now + 1000 };

    assert.equal(isCacheValid(validEntry, now), true);
    assert.equal(isCacheValid(expiredEntry, now), false);
    assert.equal(isCacheValid(futureEntry, now), false);
    assert.equal(isCacheValid(null, now), false);
    assert.equal(isCacheValid({ fetchedAt: now }, now), false);
  });
});

describe('extractRepoSummary', () => {
  it('normalizes a GitHub API repo payload', () => {
    const summary = extractRepoSummary(
      {
        full_name: 'aBITnav/GitSize',
        size: 2048,
        language: 'JavaScript',
        stargazers_count: 15,
        default_branch: 'main',
        private: false,
      },
      { owner: 'aBITnav', repo: 'GitSize' },
    );

    assert.deepEqual(summary, {
      owner: 'aBITnav',
      repo: 'GitSize',
      fullName: 'aBITnav/GitSize',
      sizeKb: 2048,
      formattedSize: '2.00 MB',
      language: 'JavaScript',
      stars: 15,
      defaultBranch: 'main',
      isPrivate: false,
      cloneCommand: 'git clone --depth 1 https://github.com/aBITnav/GitSize.git',
    });
  });

  it('fills sensible defaults when optional API fields are null', () => {
    const summary = extractRepoSummary(
      {
        size: 0,
        language: null,
        private: true,
      },
      { owner: 'org', repo: 'secret-repo' },
    );

    assert.equal(summary.fullName, 'org/secret-repo');
    assert.equal(summary.formattedSize, '0.00 KB');
    assert.equal(summary.language, 'N/A');
    assert.equal(summary.stars, 0);
    assert.equal(summary.defaultBranch, 'main');
    assert.equal(summary.isPrivate, true);
  });
});

describe('formatRateLimitReset', () => {
  it('formats remaining minutes until rate-limit reset', () => {
    const now = 1_700_000_000_000;
    const inOneMin = Math.floor((now + 45_000) / 1000);
    const inTwelveMin = Math.floor((now + 12 * 60_000) / 1000);

    assert.equal(formatRateLimitReset(String(inOneMin), now), 'in 1 minute');
    assert.equal(formatRateLimitReset(String(inTwelveMin), now), 'in 12 minutes');
    assert.equal(formatRateLimitReset(String(Math.floor((now - 5000) / 1000)), now), 'shortly');
    assert.equal(formatRateLimitReset(null, now), 'shortly');
  });
});
