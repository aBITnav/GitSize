import {
  CACHE_TTL_MS,
  extractRepoSummary,
  formatCompactNumber,
  formatRateLimitReset,
  getCacheKey,
  isCacheValid,
  parseGitHubRepoUrl,
} from './utils.js';

const TOKEN_STORAGE_KEY = 'githubToken';

const elements = {
  refreshBtn: document.getElementById('refresh-btn'),
  settingsBtn: document.getElementById('settings-btn'),
  tokenDot: document.getElementById('token-dot'),
  settingsPanel: document.getElementById('settings-panel'),
  tokenInput: document.getElementById('token-input'),
  saveTokenBtn: document.getElementById('save-token-btn'),
  clearTokenBtn: document.getElementById('clear-token-btn'),
  tokenStatus: document.getElementById('token-status'),
  loadingView: document.getElementById('loading-view'),
  statusView: document.getElementById('status-view'),
  statusTitle: document.getElementById('status-title'),
  statusMessage: document.getElementById('status-message'),
  statusTokenBtn: document.getElementById('status-token-btn'),
  retryBtn: document.getElementById('retry-btn'),
  repoView: document.getElementById('repo-view'),
  repoName: document.getElementById('repo-name'),
  privateBadge: document.getElementById('private-badge'),
  repoSize: document.getElementById('repo-size'),
  repoSizeRaw: document.getElementById('repo-size-raw'),
  repoLanguage: document.getElementById('repo-language'),
  repoStars: document.getElementById('repo-stars'),
  repoBranch: document.getElementById('repo-branch'),
  cloneCmd: document.getElementById('clone-cmd'),
  copyBtn: document.getElementById('copy-btn'),
  cacheInfo: document.getElementById('cache-info'),
};

let currentRepo = null;
let copyResetTimer = null;

function showView(viewName) {
  elements.loadingView.hidden = viewName !== 'loading';
  elements.statusView.hidden = viewName !== 'status';
  elements.repoView.hidden = viewName !== 'repo';
}

function showStatus({
  title,
  message,
  variant = 'info',
  showTokenAction = false,
  showRetryAction = false,
}) {
  elements.statusView.classList.remove('is-warning', 'is-error');
  if (variant === 'warning') {
    elements.statusView.classList.add('is-warning');
  } else if (variant === 'error') {
    elements.statusView.classList.add('is-error');
  }

  elements.statusTitle.textContent = title;
  elements.statusMessage.textContent = message;
  elements.statusTokenBtn.hidden = !showTokenAction;
  elements.retryBtn.hidden = !showRetryAction;
  showView('status');
}

function setSettingsOpen(open) {
  elements.settingsPanel.hidden = !open;
  elements.settingsBtn.setAttribute('aria-expanded', String(open));
  if (open) {
    elements.tokenInput.focus();
  }
}

function formatCacheAge(fetchedAt) {
  const ageMinutes = Math.floor((Date.now() - fetchedAt) / 60_000);
  if (ageMinutes < 1) {
    return 'Cached just now (10 min TTL)';
  }
  return `Cached ${ageMinutes}m ago (10 min TTL)`;
}

function renderRepo(summary, { fromCache = false, fetchedAt = Date.now() } = {}) {
  elements.repoName.textContent = summary.fullName;
  elements.privateBadge.hidden = !summary.isPrivate;
  elements.repoSize.textContent = summary.formattedSize;
  elements.repoSizeRaw.textContent = `${summary.sizeKb.toLocaleString()} KB`;

  elements.repoLanguage.textContent = summary.language;
  elements.repoLanguage.title = summary.language;

  elements.repoStars.textContent = formatCompactNumber(summary.stars);
  elements.repoStars.title = `${summary.stars.toLocaleString()} stars`;

  elements.repoBranch.textContent = summary.defaultBranch;
  elements.repoBranch.title = summary.defaultBranch;

  elements.cloneCmd.textContent = summary.cloneCommand;
  elements.copyBtn.textContent = 'Copy';
  elements.copyBtn.classList.remove('copied');

  elements.cacheInfo.textContent = fromCache
    ? formatCacheAge(fetchedAt)
    : 'Fetched live from GitHub API';

  elements.refreshBtn.hidden = false;
  showView('repo');
}

async function getStoredToken() {
  const result = await chrome.storage.local.get(TOKEN_STORAGE_KEY);
  const token = result[TOKEN_STORAGE_KEY];
  return typeof token === 'string' && token.trim() ? token.trim() : '';
}

function updateTokenUi(hasToken) {
  elements.tokenDot.hidden = !hasToken;
  elements.clearTokenBtn.hidden = !hasToken;
  elements.tokenInput.placeholder = hasToken
    ? 'Token saved (paste new token to replace)'
    : 'ghp_... or github_pat_...';
}

async function fetchRepoDetails(repoInfo, { bypassCache = false } = {}) {
  showView('loading');

  const cacheKey = getCacheKey(repoInfo.owner, repoInfo.repo);

  if (!bypassCache) {
    const cachedMap = await chrome.storage.local.get(cacheKey);
    const cachedEntry = cachedMap[cacheKey];
    if (isCacheValid(cachedEntry, Date.now(), CACHE_TTL_MS)) {
      renderRepo(cachedEntry.data, {
        fromCache: true,
        fetchedAt: cachedEntry.fetchedAt,
      });
      return;
    }
  }

  const token = await getStoredToken();
  const headers = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const apiUrl = `https://api.github.com/repos/${encodeURIComponent(repoInfo.owner)}/${encodeURIComponent(repoInfo.repo)}`;

  let response;
  try {
    response = await fetch(apiUrl, { headers });
  } catch {
    showStatus({
      title: 'Network Error',
      message: 'Could not reach api.github.com. Check your internet connection and try again.',
      variant: 'error',
      showRetryAction: true,
    });
    return;
  }

  if (response.status === 403) {
    const remaining = response.headers.get('X-RateLimit-Remaining');
    const resetHeader = response.headers.get('X-RateLimit-Reset');
    let bodyMessage = '';
    try {
      const errBody = await response.json();
      bodyMessage = errBody?.message || '';
    } catch {
      bodyMessage = '';
    }

    const isRateLimited =
      remaining === '0' || /rate limit/i.test(bodyMessage);

    if (isRateLimited) {
      const resetText = formatRateLimitReset(resetHeader);
      showStatus({
        title: 'GitHub API Rate Limit Reached',
        message: token
          ? `Rate limit exceeded. Limit resets ${resetText}.`
          : `Unauthenticated limit (60 req/hr) reached. Resets ${resetText}. Add a Personal Access Token for 5,000 req/hr.`,
        variant: 'warning',
        showTokenAction: !token,
        showRetryAction: true,
      });
    } else {
      showStatus({
        title: 'Access Forbidden (403)',
        message: bodyMessage || 'You do not have permission to view this repository.',
        variant: 'error',
        showTokenAction: true,
      });
    }
    return;
  }

  if (response.status === 401) {
    showStatus({
      title: 'Invalid GitHub Token',
      message: 'Your saved Personal Access Token was rejected by GitHub. Update or clear it in Token settings.',
      variant: 'error',
      showTokenAction: true,
    });
    return;
  }

  if (response.status === 404) {
    showStatus({
      title: 'Repository Not Found',
      message: token
        ? `GitHub returned 404 for ${repoInfo.fullName}. Check that the repo exists and your token has access.`
        : `GitHub returned 404 for ${repoInfo.fullName}. If this is a private repository, add a GitHub Personal Access Token.`,
      variant: 'error',
      showTokenAction: !token,
    });
    return;
  }

  if (!response.ok) {
    showStatus({
      title: `GitHub API Error (${response.status})`,
      message: 'Unexpected response from GitHub API. Please try again shortly.',
      variant: 'error',
      showRetryAction: true,
    });
    return;
  }

  let data;
  try {
    data = await response.json();
  } catch {
    showStatus({
      title: 'Invalid API Response',
      message: 'Could not parse repository metadata from GitHub.',
      variant: 'error',
      showRetryAction: true,
    });
    return;
  }

  const summary = extractRepoSummary(data, repoInfo);
  const now = Date.now();
  await chrome.storage.local.set({
    [cacheKey]: {
      data: summary,
      fetchedAt: now,
    },
  });

  renderRepo(summary, { fromCache: false, fetchedAt: now });
}

async function copyShallowCloneCommand() {
  const command = elements.cloneCmd.textContent;
  if (!command) {
    return;
  }

  try {
    await navigator.clipboard.writeText(command);
  } catch {
    const temp = document.createElement('textarea');
    temp.value = command;
    temp.style.position = 'fixed';
    temp.style.opacity = '0';
    document.body.appendChild(temp);
    temp.select();
    document.execCommand('copy');
    document.body.removeChild(temp);
  }

  elements.copyBtn.textContent = 'Copied!';
  elements.copyBtn.classList.add('copied');
  if (copyResetTimer) {
    clearTimeout(copyResetTimer);
  }
  copyResetTimer = setTimeout(() => {
    elements.copyBtn.textContent = 'Copy';
    elements.copyBtn.classList.remove('copied');
  }, 1800);
}

function showTokenFeedback(message) {
  elements.tokenStatus.textContent = message;
  elements.tokenStatus.hidden = false;
  setTimeout(() => {
    elements.tokenStatus.hidden = true;
  }, 2500);
}

async function init() {
  const existingToken = await getStoredToken();
  updateTokenUi(Boolean(existingToken));

  elements.settingsBtn.addEventListener('click', () => {
    setSettingsOpen(elements.settingsPanel.hidden);
  });

  elements.statusTokenBtn.addEventListener('click', () => {
    setSettingsOpen(true);
  });

  const handleSaveToken = async () => {
    const newToken = elements.tokenInput.value.trim();
    if (!newToken) {
      showTokenFeedback('Enter a token before saving.');
      return;
    }
    await chrome.storage.local.set({ [TOKEN_STORAGE_KEY]: newToken });
    elements.tokenInput.value = '';
    updateTokenUi(true);
    showTokenFeedback('Token saved locally.');
    if (currentRepo) {
      await fetchRepoDetails(currentRepo, { bypassCache: true });
    }
  };

  elements.saveTokenBtn.addEventListener('click', handleSaveToken);
  elements.tokenInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      handleSaveToken();
    }
  });

  elements.clearTokenBtn.addEventListener('click', async () => {
    await chrome.storage.local.remove(TOKEN_STORAGE_KEY);
    elements.tokenInput.value = '';
    updateTokenUi(false);
    showTokenFeedback('Token removed.');
    if (currentRepo) {
      await fetchRepoDetails(currentRepo, { bypassCache: true });
    }
  });

  elements.refreshBtn.addEventListener('click', async () => {
    if (currentRepo) {
      await fetchRepoDetails(currentRepo, { bypassCache: true });
    }
  });

  elements.retryBtn.addEventListener('click', async () => {
    if (currentRepo) {
      await fetchRepoDetails(currentRepo, { bypassCache: true });
    }
  });

  elements.copyBtn.addEventListener('click', copyShallowCloneCommand);

  const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const parsed = parseGitHubRepoUrl(activeTab?.url || '');

  if (!parsed) {
    elements.refreshBtn.hidden = true;
    showStatus({
      title: 'Not a GitHub Repository',
      message: 'Navigate to any GitHub repository page (root, files, issues, or pull requests) and click Git Size.',
      variant: 'info',
    });
    return;
  }

  currentRepo = parsed;
  await fetchRepoDetails(currentRepo);
}

init();
