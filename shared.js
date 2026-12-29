// ==========================================
// SHARED CORE: AUTH, RBAC, SHELL, DATA CACHE, UTILS
// ==========================================
document.addEventListener('contextmenu', function(e) { e.preventDefault(); });
document.addEventListener('keydown', function(e) {
  if (e.key === 'F12' || e.keyCode === 123) { e.preventDefault(); }
  if (e.ctrlKey && e.shiftKey && (e.key === 'I' || e.key === 'i' || e.keyCode === 73)) { e.preventDefault(); }
  if (e.ctrlKey && e.shiftKey && (e.key === 'J' || e.key === 'j' || e.keyCode === 74)) { e.preventDefault(); }
  if (e.ctrlKey && e.shiftKey && (e.key === 'C' || e.key === 'c' || e.keyCode === 67)) { e.preventDefault(); }
  if (e.ctrlKey && (e.key === 'U' || e.key === 'u' || e.keyCode === 85)) { e.preventDefault(); }
});

// ==========================================
// SUPER ADMIN IN-APP DEV CONSOLE (Alt + D)
// ==========================================
window.__devConsoleLogs = [];

(function initDevConsoleInterceptor() {
  const pushLog = (level, args) => {
    const time = new Date().toLocaleTimeString('en-US', { hour12: false });
    const msg = args.map(a => {
      if (a instanceof Error) return a.stack || a.message;
      if (typeof a === 'object') {
        try { return JSON.stringify(a, null, 2); } catch (e) { return String(a); }
      }
      return String(a);
    }).join(' ');
    window.__devConsoleLogs.push({ time, level, msg });
    if (window.__devConsoleLogs.length > 200) window.__devConsoleLogs.shift();
    if (typeof renderDevConsoleLogs === 'function') renderDevConsoleLogs();
  };

  const origError = console.error;
  console.error = function(...args) { pushLog('ERROR', args); origError.apply(console, args); };

  const origWarn = console.warn;
  console.warn = function(...args) { pushLog('WARN', args); origWarn.apply(console, args); };

  window.addEventListener('error', (e) => {
    pushLog('UNCAUGHT', [`${e.message} (${e.filename}:${e.lineno}:${e.colno})`, e.error || '']);
  });

  window.addEventListener('unhandledrejection', (e) => {
    pushLog('PROMISE', [e.reason || 'Unhandled Promise Rejection']);
  });
})();

const PROXY_URL = 'https://script.google.com/macros/s/AKfycbxQM4srD1CF0Zj63_CTwBraMp31MyWC1j9RRHoIe9d_RiVmROrYwI-9dO7NNgfa1fe5/exec';
const SHEET_ID = '1deeBJssfGAT46PbP7HQTe3wQefj-roBfPboOEATy1Kk';
const CACHE_VER = '_v13';
const REPO_BASE = '/zoho-desk-reports';

window.allGlobalTickets = [];
window.exactStatsData = null;
window.sharedAdminConfig = { devRoles: { dev: [], qa: [] }, customResolvedTimes: {}, roles: {}, users: {} };
window.currentUser = null;

const state = {
  reports: { isHistoryMode: false, activePriority: null, historyData: [], departmentFilter: 'All', timeframeFilter: 'All', currentFiltered: [], selectedCols: [] },
  agents: { map: {}, currentId: null, currentTickets: [], filteredTickets: [], selectedCols: [] },
  tickets: { activeTickets: [], currentFiltered: [], filterType: null, filterValue: null, selectedCols: [], roleFilter: 'All' },
  critical: { baseData: [], filteredData: [], selectedCols: [] },
  ai: { data: [], selectedCols: [] },
  anomaly: { data: [], currentFiltered: [], filterType: 'All' },
  executive: { currentDept: 'All', payloadArray: [], roleFilter: 'All' },
  sla: { baseSupport: [], sec1: [], sec2: [], sec3: [], filteredSec1: [], filteredSec2: [], filteredSec3: [], expanded: { sec1: false, sec2: false, sec3: false } }
};

const ALL_COLS = {
  col_id: 'Ticket #',
  col_subject: 'Subject',
  col_client: 'Client Name',
  col_classification: 'Classification',
  col_priority: 'Priority',
  col_dept: 'Department',
  col_status: 'Status',
  col_assignee: 'Assignee',
  col_created: 'Created Date',
  col_updated: 'Last Updated',
  col_closed: 'Closed Date',
  col_cust_responded: 'Customer Responded Time',
  col_responded: 'Agent Responded Time',
  col_resolution: 'Resolution (Hrs)',
  col_resolved: 'Issue Resolved Time',
  col_module: 'Module'
};

const tableDateFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: 'numeric' });
const csvDateFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', month: 'numeric', day: 'numeric', year: 'numeric' });

// ==========================================
// RBAC & CURRENT USER HELPERS
// ==========================================
function loadCurrentUserFromStorage() {
  try {
    const raw = localStorage.getItem('desk_current_user');
    window.currentUser = raw ? JSON.parse(raw) : null;
  } catch (e) {
    window.currentUser = null;
  }
  return window.currentUser;
}

window.currentUserHasAccess = function(pageKey) {
  const user = window.currentUser || loadCurrentUserFromStorage();
  if (!user) return false;
  if (user.isSuperAdmin) return true;
  if (Array.isArray(user.allowedPages)) {
    return user.allowedPages.includes(pageKey);
  }
  return pageKey === 'portal';
};

function enforcePageAccess() {
  const page = window.PAGE_ID || 'portal';
  if (page === 'portal') return true;
  if (!window.currentUserHasAccess(page)) {
    window.location.href = getRouteUrl('portal');
    return false;
  }
  return true;
}

// ==========================================
// DYNAMIC BASE PATH & ROUTE HELPERS
// ==========================================
function getBaseUrl() {
  const path = window.location.pathname;
  const idx = path.indexOf(REPO_BASE);
  if (idx !== -1) {
    return window.location.origin + path.substring(0, idx + REPO_BASE.length) + '/';
  }
  const page = window.PAGE_ID || 'portal';
  return page === 'portal' ? './' : '../';
}

function getRouteUrl(pageKey) {
  const base = getBaseUrl();
  if (pageKey === 'portal') return base;
  if (pageKey === 'analytics') return base + 'analytics';
  if (pageKey === 'executive') return base + 'executive';
  if (pageKey === 'critical') return base + 'critical';
  if (pageKey === 'admin') return base + 'admin';
  return base;
}

function goToSubViewOnPortal(subView) {
  sessionStorage.setItem('sandbox_current_view', subView);
  window.location.href = getRouteUrl('portal') + '#' + subView;
}

function goToDashboardHome(e) {
  sessionStorage.setItem('sandbox_current_view', 'dashboard');
  if ((window.PAGE_ID || 'portal') === 'portal' && typeof navigateTo === 'function') {
    if (e) e.preventDefault();
    navigateTo('dashboard');
  }
}

function openExecutivePage() {
  if (window.currentUserHasAccess('executive')) {
    window.location.href = getRouteUrl('executive');
  } else {
    alert('You do not have access to Executive Reports.');
  }
}

function openAdminPage() {
  if (window.currentUserHasAccess('admin')) {
    window.location.href = getRouteUrl('admin');
  } else {
    alert('You do not have access to the Admin Console.');
  }
}

// ==========================================
// SHARED ADMIN CONFIG HELPERS (Drive-Synced)
// ==========================================

function getSharedAdminConfig() {
  if (window.sharedAdminConfig && typeof window.sharedAdminConfig === 'object') {
    return {
      devRoles: window.sharedAdminConfig.devRoles || { dev: [], qa: [] },
      customResolvedTimes: window.sharedAdminConfig.customResolvedTimes || {},
      roles: window.sharedAdminConfig.roles || {},
      users: (window.sharedAdminConfig.users && !Array.isArray(window.sharedAdminConfig.users))
        ? window.sharedAdminConfig.users
        : {}
    };
  }
  return {
    devRoles: JSON.parse(localStorage.getItem('sandbox_dev_roles') || '{"dev":[], "qa":[]}'),
    customResolvedTimes: JSON.parse(localStorage.getItem('sandbox_custom_resolved_times') || '{}'),
    roles: {},
    users: {}
  };
}

function getSharedDevRoles() {
  if (window.sharedAdminConfig && window.sharedAdminConfig.devRoles) {
    return window.sharedAdminConfig.devRoles;
  }
  return JSON.parse(localStorage.getItem('sandbox_dev_roles') || '{"dev":[], "qa":[]}');
}

function getSharedResolvedTimes() {
  if (window.sharedAdminConfig && window.sharedAdminConfig.customResolvedTimes) {
    return window.sharedAdminConfig.customResolvedTimes;
  }
  return JSON.parse(localStorage.getItem('sandbox_custom_resolved_times') || '{}');
}

async function persistSharedAdminConfig(updatedConfig, statusBadgeId = null) {
  window.sharedAdminConfig = updatedConfig;
  localStorage.setItem('sandbox_dev_roles', JSON.stringify(updatedConfig.devRoles || { dev: [], qa: [] }));
  localStorage.setItem('sandbox_custom_resolved_times', JSON.stringify(updatedConfig.customResolvedTimes || {}));
  localStorage.setItem('sandbox_admin_config_cache' + CACHE_VER, JSON.stringify(updatedConfig));

  const statusEl = statusBadgeId ? document.getElementById(statusBadgeId) : document.getElementById('roleSaveStatus');
  if (statusEl) {
    statusEl.innerText = 'Saving to Drive...';
    statusEl.style.color = 'var(--accent)';
    statusEl.style.display = 'inline';
  }

  const user = window.currentUser || loadCurrentUserFromStorage();
  const reqEmail = user ? user.email : '';

  try {
    const res = await fetch(PROXY_URL, {
      method: 'POST',
      credentials: 'omit',
      body: JSON.stringify({ action: 'saveAdminConfig', email: reqEmail, config: updatedConfig })
    });
    const result = await res.json();
    if (result.error) throw new Error(result.error);
    if (result.config) {
      window.sharedAdminConfig = result.config;
      localStorage.setItem('sandbox_admin_config_cache' + CACHE_VER, JSON.stringify(result.config));
    }
    if (statusEl) {
      statusEl.innerText = 'Synced to Drive!';
      statusEl.style.color = '#34C759';
      setTimeout(() => { statusEl.style.display = 'none'; }, 2200);
    }
  } catch (err) {
    if (statusEl) {
      statusEl.innerText = 'Save failed: ' + err.message;
      statusEl.style.color = '#FF3B30';
    }
  }
}

// ==========================================
// INJECT UNIVERSAL SHELL (MODALS, LOGIN, HEADER, FOOTER)
// ==========================================
function injectUniversalShell() {
  const page = window.PAGE_ID || 'portal';
  const defaultTitles = {
    portal: 'Support Portal',
    analytics: 'Analytics & Trends',
    executive: 'Executive Reports',
    critical: 'Critical Reports',
    admin: 'Admin Console'
  };
  const initialTitle = defaultTitles[page] || 'Support Portal';

  const shellTop = `
  <!-- STATS HISTORY MODAL (Alt + C) -->
  <div id="statsModal" class="modal-overlay">
    <div class="modal-content animate-in" style="max-width: 100%; width: 95vw;">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom: 25px;">
        <h3 style="margin:0;">7-Day Ticket Volumes</h3>
        <button class="icon-btn" onclick="document.getElementById('statsModal').style.display='none'">
          <svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"></path></svg>
        </button>
      </div>
      <div class="table-container glass-panel" style="max-height: 60vh; overflow-y: auto;">
        <table style="min-width: 1500px;">
          <thead>
            <tr>
              <th rowspan="2" style="background-color: var(--th-bg); position: sticky; top: 0; z-index: 2;">Date</th>
              <th colspan="3" style="text-align:center; border-left: 1px solid var(--glass-border); background-color: var(--th-bg); position: sticky; top: 0; z-index: 2;">Support</th>
              <th colspan="3" style="text-align:center; border-left: 1px solid var(--glass-border); background-color: var(--th-bg); position: sticky; top: 0; z-index: 2;">Services</th>
              <th colspan="3" style="text-align:center; border-left: 1px solid var(--glass-border); background-color: var(--th-bg); position: sticky; top: 0; z-index: 2;">Development</th>
              <th colspan="3" style="text-align:center; border-left: 1px solid var(--glass-border); background-color: var(--th-bg); position: sticky; top: 0; z-index: 2;">Production</th>
              <th colspan="3" style="text-align:center; border-left: 1px solid var(--glass-border); background-color: var(--th-bg); position: sticky; top: 0; z-index: 2;">IT Requests</th>
              <th colspan="3" style="text-align:center; border-left: 1px solid var(--glass-border); background-color: var(--th-bg); position: sticky; top: 0; z-index: 2;">Project Management</th>
              <th colspan="3" style="text-align:center; border-left: 1px solid var(--glass-border); background-color: var(--th-bg); position: sticky; top: 0; z-index: 2;">Specialist Team</th>
              <th colspan="3" style="text-align:center; border-left: 1px solid var(--glass-border); background-color: var(--th-bg); position: sticky; top: 0; z-index: 2;">Billing</th>
              <th colspan="3" style="text-align:center; border-left: 1px solid var(--glass-border); background-color: var(--th-bg); position: sticky; top: 0; z-index: 2;">Concierge Services</th>
              <th colspan="3" style="text-align:center; border-left: 1px solid var(--glass-border); background-color: var(--th-bg); position: sticky; top: 0; z-index: 2;">SalesHelp</th>
              <th rowspan="2" style="background-color: var(--th-bg); position: sticky; top: 0; z-index: 2; border-left: 1px solid var(--glass-border);">Action</th>
            </tr>
            <tr>
              ${Array(10).fill('<th style="border-left: 1px solid var(--glass-border); background-color: var(--th-bg); position: sticky; top: 38px; z-index: 2;" title="Total Open">O</th><th style="background-color: var(--th-bg); position: sticky; top: 38px; z-index: 2;" title="Yesterday New">N</th><th style="background-color: var(--th-bg); position: sticky; top: 38px; z-index: 2;" title="Yesterday Closed">C</th>').join('')}
            </tr>
          </thead>
          <tbody id="statsTableBody">
            <tr><td colspan="32" style="text-align:center; padding:30px;">Loading historical data from Drive...</td></tr>
          </tbody>
        </table>
      </div>
    </div>
  </div>

  <!-- LOGIN VIEW -->
  <div id="view-login" class="page-view active">
    <div class="login-card glass-panel animate-in delay-1">
      <h2>Staff Login</h2>
      <p>Authorized accounts only.</p>
      <div class="otp-group">
        <label>Email Address</label>
        <input type="email" id="emailInput" placeholder="name@mindmatrix.net">
        <button class="btn-login" onclick="requestOTP()">Send OTP</button>
      </div>
      <div class="otp-group" id="otpStep2" style="display: none;">
        <label>One-Time Password</label>
        <input type="text" id="otpInput" placeholder="Enter 6-digit code">
        <button class="btn-login" onclick="verifyOTP()">Login securely</button>
      </div>
      <div class="divider">OR</div>
      <div style="display: flex; justify-content: center; width: 100%;">
        <div id="g_id_onload" data-client_id="801862906305-d2sbfbbcpih507cc8bot5sav1nlt8606.apps.googleusercontent.com" data-context="signin" data-ux_mode="popup" data-callback="handleGoogleLogin" data-auto_prompt="false"></div>
        <div class="g_id_signin" data-type="standard" data-shape="rectangular" data-theme="outline" data-text="signin_with" data-size="large" data-logo_alignment="left"></div>
      </div>
      <p id="loginError" style="color: #FF3B30; margin-top: 20px; font-size: 0.9rem; display: none; font-weight: 500;"></p>
    </div>
  </div>

  <!-- SUPER ADMIN DEV CONSOLE MODAL (Alt + D) -->
  <div id="devConsoleModal" class="modal-overlay" onclick="if(event.target===this) closeDevConsole()">
    <div class="modal-content animate-in" style="max-width: 900px; width: 95vw; text-align: left; padding: 24px 28px; max-height: 85vh; display: flex; flex-direction: column;">
      <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid var(--glass-border); padding-bottom:12px; margin-bottom:14px;">
        <div>
          <h3 style="margin:0; font-size:1.15rem;">Developer Console <span style="font-size:0.75rem; color:var(--text-muted); font-weight:500;">(Super Admin Only)</span></h3>
          <p id="devConsoleCount" style="margin:3px 0 0 0; font-size:0.8rem; color:var(--text-muted);">0 logs captured</p>
        </div>
        <div style="display:flex; gap:8px; align-items:center;">
          <button class="btn-action" onclick="copyDevConsoleLogs()" style="height:34px; background:var(--accent); font-size:0.8rem;">Copy All</button>
          <button class="btn-action btn-clear" onclick="clearDevConsoleLogs()" style="height:34px; font-size:0.8rem;">Clear</button>
          <button class="icon-btn" onclick="closeDevConsole()" title="Close" style="width:34px; height:34px;">
            <svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"></path></svg>
          </button>
        </div>
      </div>
      <div id="devConsoleBody" style="overflow-y:auto; max-height:60vh; background:rgba(2,6,23,0.85); color:#f8fafc; font-family:monospace; font-size:0.82rem; padding:14px; border-radius:10px; border:1px solid var(--glass-border); white-space:pre-wrap; word-break:break-word;"></div>
    </div>
  </div>`;

  document.body.insertAdjacentHTML('afterbegin', shellTop);

  const headerMount = document.getElementById('appHeader');
  if (headerMount) {
    const portalHomeUrl = getRouteUrl('portal');
    const analyticsUrl = getRouteUrl('analytics');

    const backButtonsHtml = page === 'portal'
      ? `
        <button class="btn-back" id="globalBackBtn" style="display:none;" onclick="navigateTo('dashboard')">← Dashboard</button>
        <button class="btn-back" id="backToAgentsBtn" style="display:none;" onclick="showAgentsList()">← All Agents</button>
        <button class="btn-back" id="backToSupportBtn" style="display:none;" onclick="navigateTo('tickets', 'department', 'Support')">← Support Tickets</button>
      `
      : ``;

    const anomalyBtn = page === 'portal'
      ? `<button class="icon-btn nav-link" onclick="navigateTo('anomaly')" data-tooltip="Anomaly Engine">`
      : `<button class="icon-btn nav-link" onclick="goToSubViewOnPortal('anomaly')" data-tooltip="Anomaly Engine">`;

    const reportsBtn = page === 'portal'
      ? `<button class="icon-btn nav-link" onclick="navigateTo('reports')" data-tooltip="Reports & Critical">`
      : `<button class="icon-btn nav-link" onclick="goToSubViewOnPortal('reports')" data-tooltip="Reports & Critical">`;

    const agentsBtn = page === 'portal'
      ? `<button class="icon-btn nav-link" onclick="navigateTo('agents')" data-tooltip="Support Agents">`
      : `<button class="icon-btn nav-link" onclick="goToSubViewOnPortal('agents')" data-tooltip="Support Agents">`;

    const analyticsNav = window.currentUserHasAccess('analytics')
      ? `<a class="icon-btn nav-link ${page === 'analytics' ? 'active-nav' : ''}" href="${analyticsUrl}" data-tooltip="Analytics & Trends">
          <svg fill="none" stroke="#38bdf8" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M11 3.055A9.001 9.001 0 1020.945 13H11V3.055z"></path><path stroke-linecap="round" stroke-linejoin="round" d="M20.488 9H15V3.512A9.025 9.025 0 0120.488 9z"></path></svg>
        </a>`
      : '';

    const execNav = window.currentUserHasAccess('executive')
      ? `<button class="icon-btn nav-link ${page === 'executive' ? 'active-nav' : ''}" onclick="openExecutivePage()" data-tooltip="Executive Reports">
          <svg fill="none" stroke="#34C759" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"></path></svg>
        </button>`
      : '';

    const adminNav = window.currentUserHasAccess('admin')
      ? `<button class="icon-btn nav-link ${page === 'admin' ? 'active-nav' : ''}" onclick="openAdminPage()" data-tooltip="Admin Console">
          <svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"></path><path stroke-linecap="round" stroke-linejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"></path></svg>
        </button>`
      : '';

    headerMount.outerHTML = `
    <div class="header-container animate-in">
      <div class="title-group">
        ${backButtonsHtml}
        <div style="display: flex; flex-direction: column; justify-content: center;">
          <h1 id="globalPageTitle" style="display: flex; align-items: center; gap: 10px; margin: 0;">
            <a href="${portalHomeUrl}" onclick="goToDashboardHome(event)" style="display:inline-flex; align-items:center;" title="Go to Support Portal"><img src="https://www.google.com/s2/favicons?domain=mindmatrix.net&sz=128" alt="Mindmatrix" class="brand-logo"></a>
            <span id="headerTitleText">${initialTitle}</span>
          </h1>
          <div id="lastUpdatedText" style="font-size: 0.75rem; color: var(--text-muted); margin-top: 4px; font-weight: 500;"></div>
          <div id="agentHeaderInfo" class="agent-header-info" style="display:none;"></div>
        </div>
      </div>

      <div class="header-actions" id="headerActionsBar">
        <a class="icon-btn nav-link ${page === 'portal' ? 'active-nav' : ''}" href="${portalHomeUrl}" onclick="goToDashboardHome(event)" data-tooltip="Support Portal">
          <svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6"></path></svg>
        </a>
        ${analyticsNav}
        ${execNav}
        ${anomalyBtn}
          <svg fill="none" stroke="#FF3B30" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"></path></svg>
        </button>
        ${reportsBtn}
          <svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"></path></svg>
        </button>
        ${agentsBtn}
          <svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z"></path></svg>
        </button>
        ${adminNav}
        <button class="icon-btn theme-toggle" onclick="toggleTheme()" data-tooltip="Toggle Theme">
          <span id="themeIcon">☀️</span>
        </button>
        <button class="icon-btn logout-btn" onclick="logout()" data-tooltip="Logout">
          <svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"></path></svg>
        </button>
      </div>
    </div>`;
  }

  const footerMount = document.getElementById('appFooter');
  if (footerMount) {
    footerMount.outerHTML = `<footer>Powered by Lumera AI | &copy; 2026 Mindmatrix | v2.4.0</footer>`;
  }
}

// ==========================================
// DATE, COLUMN & CSV HELPERS
// ==========================================
function getMidnightET(year, month, day) {
  const shiftM = String(month).padStart(2, '0'); const shiftD = String(day).padStart(2, '0');
  const t4 = new Date(`${year}-${shiftM}-${shiftD}T00:00:00-04:00`); const t5 = new Date(`${year}-${shiftM}-${shiftD}T00:00:00-05:00`);
  const fmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', hour12: false });
  return (fmt.format(t4) === '24' || fmt.format(t4) === '0' || fmt.format(t4) === '00') ? t4 : t5;
}

function getETMidnightForOffset(daysOffset) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const y = parseInt(parts.find(p => p.type === 'year').value, 10);
  const m = parseInt(parts.find(p => p.type === 'month').value, 10) - 1;
  const d = parseInt(parts.find(p => p.type === 'day').value, 10);
  const dummy = new Date(Date.UTC(y, m, d + daysOffset));
  return getMidnightET(dummy.getUTCFullYear(), dummy.getUTCMonth() + 1, dummy.getUTCDate());
}

function getBusinessDaysSince(dateStamp) {
  let start = new Date(dateStamp); let end = new Date(); let bDays = 0;
  while (start < end) {
    start.setDate(start.getDate() + 1); let dayOfWeek = start.getDay();
    if (dayOfWeek !== 0 && dayOfWeek !== 6) { bDays++; }
  }
  return bDays;
}

function getRoleForAssignee(assigneeName) {
  const roles = getSharedDevRoles();
  if (!assigneeName || assigneeName === 'Unassigned') return 'Other';
  const name = assigneeName.toLowerCase().trim();
  const isDev = (roles.dev || []).some(n => name.includes(n.toLowerCase().trim()));
  if (isDev) return 'Dev';
  const isQa = (roles.qa || []).some(n => name.includes(n.toLowerCase().trim()));
  if (isQa) return 'QA';
  return 'Other';
}

function initColumns(viewPrefix, defaultCols) {
  let savedCols = JSON.parse(localStorage.getItem(`sandbox_${viewPrefix}_columns_v2`));
  if (!savedCols) {
    savedCols = defaultCols;
    localStorage.setItem(`sandbox_${viewPrefix}_columns_v2`, JSON.stringify(savedCols));
  }
  state[viewPrefix].selectedCols = savedCols;

  const drop = document.getElementById(`${viewPrefix}ColsDropdown`);
  if (drop) {
    drop.innerHTML = '';
    Object.keys(ALL_COLS).forEach(cId => {
      const isChecked = savedCols.includes(cId) ? 'checked' : '';
      drop.innerHTML += `<label><input type="checkbox" value="${cId}" ${isChecked} onchange="updateCols('${viewPrefix}')"> ${ALL_COLS[cId]}</label>`;
    });
    const lbl = document.getElementById(`${viewPrefix}ColsLabel`);
    if (lbl) lbl.innerText = `${savedCols.length} Columns`;
  }
}

function initAllColumns() {
  initColumns('reports', ['col_id', 'col_subject', 'col_priority', 'col_status', 'col_assignee', 'col_responded', 'col_created', 'col_classification']);
  initColumns('agents', ['col_id', 'col_subject', 'col_client', 'col_priority', 'col_status', 'col_created', 'col_updated', 'col_closed', 'col_classification']);
  initColumns('tickets', ['col_id', 'col_subject', 'col_client', 'col_priority', 'col_dept', 'col_assignee', 'col_status', 'col_created', 'col_classification', 'col_module']);
  initColumns('critical', ['col_created', 'col_client', 'col_id', 'col_subject', 'col_status', 'col_priority', 'col_resolved', 'col_responded', 'col_classification']);
  initColumns('ai', ['col_id', 'col_subject', 'col_client', 'col_dept', 'col_assignee', 'col_status', 'col_created', 'col_updated', 'col_classification']);
}

function updateCols(viewPrefix) {
  const checked = Array.from(document.querySelectorAll(`#${viewPrefix}ColsDropdown input:checked`)).map(c => c.value);
  if (checked.length === 0) { alert("Please select at least one column."); return; }
  localStorage.setItem(`sandbox_${viewPrefix}_columns_v2`, JSON.stringify(checked));
  state[viewPrefix].selectedCols = checked;
  document.getElementById(`${viewPrefix}ColsLabel`).innerText = `${checked.length} Columns`;

  if (viewPrefix === 'reports' && typeof renderReportsView === 'function') renderReportsView();
  if (viewPrefix === 'agents' && typeof renderAgentTable === 'function') renderAgentTable();
  if (viewPrefix === 'tickets' && typeof renderTicketsTable === 'function') renderTicketsTable();
  if (viewPrefix === 'critical' && typeof renderCriticalView === 'function') renderCriticalView();
  if (viewPrefix === 'ai' && typeof renderAiTable === 'function') renderAiTable();
}

function renderColHeader(c) { return `<th>${ALL_COLS[c]}</th>`; }
function renderColData(c, t) {
  let val = '-';
  switch (c) {
    case 'col_id': val = `<a href="https://helpdesk.mindmatrix.net/agent/mindmatrixinc/all/tickets/details/${t.id}" target="_blank" class="ticket-link">#${t.ticketNumber}</a>`; break;
    case 'col_subject': val = `<strong>${t.subject}</strong>`; break;
    case 'col_client': val = t.clientName; break;
    case 'col_dept': val = `<span class="dept-badge">${t.department ? (t.department.name || t.department) : 'General'}</span>`; break;
    case 'col_assignee': val = t.assignee ? (t.assignee.fullName || t.assignee) : 'Unassigned'; break;
    case 'col_priority': {
      const p = t.priority || '-'; const pl = p.toLowerCase(); let bg = '#94a3b8'; let tc = '#fff';
      if (pl.includes('low')) { bg = '#34C759'; tc = '#1d1d1f'; }
      else if (pl.includes('medium')) { bg = '#FFCC00'; tc = '#1d1d1f'; }
      else if (pl.includes('high')) { bg = '#FF9500'; }
      else if (pl.includes('urgent')) { bg = '#FF3B30'; tc = '#fff'; }
      else if (pl.includes('critical')) { bg = '#FF3B30'; }
      val = p !== '-' ? `<span class="priority-badge" style="background-color:${bg};color:${tc}">${p}</span>` : '-';
      break;
    }
    case 'col_status': val = t.status || '-'; break;
    case 'col_created': val = t.createdTime ? tableDateFmt.format(new Date(t.createdTime)) : '-'; break;
    case 'col_updated': val = t.modifiedTime ? tableDateFmt.format(new Date(t.modifiedTime)) : '-'; break;
    case 'col_closed': val = t.closedTime ? tableDateFmt.format(new Date(t.closedTime)) : '-'; break;
    case 'col_cust_responded': val = t.customerResponseTime ? tableDateFmt.format(new Date(t.customerResponseTime)) : '-'; break;
    case 'col_responded': val = t.agentRespondedTime ? tableDateFmt.format(new Date(t.agentRespondedTime)) : '-'; break;
    case 'col_resolution': val = `<strong>${t.resolutionTime || '-'}</strong>`; break;
    case 'col_classification': val = t.classification || '-'; break;
    case 'col_resolved': {
      let customResolvedTimes = getSharedResolvedTimes();
      val = customResolvedTimes[t.id] || '-';
      break;
    }
    case 'col_module':
      val = (t.module && t.module.trim() !== '' && t.module !== 'N/A' && t.module !== 'General') ? t.module : 'No Module Selected';
      break;
  }
  return `<td>${val}</td>`;
}

function getCsvVal(c, t) {
  switch (c) {
    case 'col_id': return t.ticketNumber || '';
    case 'col_subject': return `"${(t.subject || "").replace(/"/g, '""')}"`;
    case 'col_client': return `"${(t.clientName || "").replace(/"/g, '""')}"`;
    case 'col_dept': return t.department ? (t.department.name || t.department) : 'General';
    case 'col_assignee': return t.assignee ? (t.assignee.fullName || t.assignee) : 'Unassigned';
    case 'col_priority': return t.priority || '-';
    case 'col_status': return t.status || '-';
    case 'col_created': return t.createdTime ? csvDateFmt.format(new Date(t.createdTime)) : '-';
    case 'col_updated': return t.modifiedTime ? csvDateFmt.format(new Date(t.modifiedTime)) : '-';
    case 'col_closed': return t.closedTime ? csvDateFmt.format(new Date(t.closedTime)) : '-';
    case 'col_cust_responded': return t.customerResponseTime ? `"${csvDateFmt.format(new Date(t.customerResponseTime))}"` : '-';
    case 'col_responded': return t.agentRespondedTime ? `"${csvDateFmt.format(new Date(t.agentRespondedTime))}"` : '-';
    case 'col_resolution': return t.resolutionTime || '-';
    case 'col_classification': return `"${(t.classification || "").replace(/"/g, '""')}"`;
    case 'col_resolved': {
      let customResolvedTimes = getSharedResolvedTimes();
      return `"${(customResolvedTimes[t.id] || '-').replace(/"/g, '""')}"`;
    }
    case 'col_module': {
      let mVal = (t.module && t.module.trim() !== '' && t.module !== 'N/A' && t.module !== 'General') ? t.module : 'No Module Selected';
      return `"${mVal.replace(/"/g, '""')}"`;
    }
  }
  return '-';
}

function unifiedExportCSV(filename, data, cols) {
  let csv = "\uFEFF" + cols.map(c => ALL_COLS[c]).join(",") + "\n";
  data.forEach(t => {
    let row = [];
    cols.forEach(c => row.push(getCsvVal(c, t)));
    csv += row.join(",") + "\n";
  });
  const b = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const u = URL.createObjectURL(b);
  const l = document.createElement("a"); l.href = u; l.download = filename;
  document.body.appendChild(l); l.click(); document.body.removeChild(l); URL.revokeObjectURL(u);
}

// ==========================================
// THEME & SERVER-VALIDATED AUTHENTICATION
// ==========================================
function initTheme() {
  if (localStorage.getItem('theme') === 'light') {
    document.body.classList.add('light-mode');
    const icon = document.getElementById('themeIcon');
    if (icon) icon.textContent = '🌙';
  }
}

function toggleTheme() {
  const isLight = document.body.classList.toggle('light-mode');
  const icon = document.getElementById('themeIcon');
  if (icon) icon.textContent = isLight ? '🌙' : '☀️';
  localStorage.setItem('theme', isLight ? 'light' : 'dark');
  if (typeof window.onThemeToggled === 'function') window.onThemeToggled();
}

function checkSession() {
  const authExpiry = localStorage.getItem('sandbox_auth_expiry');
  loadCurrentUserFromStorage();
  if (authExpiry && Date.now() < parseInt(authExpiry) && window.currentUser) {
    loadSecureApp();
  } else {
    showLoginScreen();
  }
}

function showLoginScreen() {
  localStorage.removeItem('sandbox_auth_expiry');
  localStorage.removeItem('desk_current_user');
  window.currentUser = null;
  sessionStorage.removeItem('sandbox_current_view');
  document.getElementById('view-secure-app').classList.remove('active');
  document.getElementById('view-login').classList.add('active');
  renderGoogleButton();
}

function logout() {
  localStorage.removeItem('sandbox_auth_expiry');
  localStorage.removeItem('desk_current_user');
  localStorage.removeItem('sandbox_zoho_tickets_cache' + CACHE_VER);
  localStorage.removeItem('sandbox_zoho_data_timestamp' + CACHE_VER);
  localStorage.removeItem('sandbox_zoho_exact_stats' + CACHE_VER);
  localStorage.removeItem('sandbox_admin_config_cache' + CACHE_VER);
  sessionStorage.removeItem('sandbox_current_view');
  window.location.href = getRouteUrl('portal');
}

function renderGoogleButton() {
  if (typeof google !== 'undefined' && google.accounts && google.accounts.id) {
    google.accounts.id.initialize({
      client_id: "801862906305-d2sbfbbcpih507cc8bot5sav1nlt8606.apps.googleusercontent.com",
      callback: handleGoogleLogin,
      context: "signin",
      ux_mode: "popup"
    });
    const btnContainer = document.querySelector('.g_id_signin');
    if (btnContainer) {
      btnContainer.innerHTML = '';
      google.accounts.id.renderButton(btnContainer, {
        type: 'standard',
        shape: 'rectangular',
        theme: 'outline',
        text: 'signin_with',
        size: 'large',
        logo_alignment: 'left'
      });
    }
  }
}

async function handleGoogleLogin(response) {
  const errEl = document.getElementById('loginError');
  try {
    let base64Url = response.credential.split('.')[1];
    let base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
    let jsonPayload = decodeURIComponent(atob(base64).split('').map(c => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2)).join(''));
    const payload = JSON.parse(jsonPayload);

    const res = await fetch(PROXY_URL, {
      method: 'POST',
      credentials: 'omit',
      body: JSON.stringify({ action: 'verifyGoogleEmail', email: payload.email, name: payload.name || '' })
    });
    const result = await res.json();
    if (result.success) {
      if (result.currentUser) {
        window.currentUser = result.currentUser;
        localStorage.setItem('desk_current_user', JSON.stringify(result.currentUser));
      }
      if (result.adminConfig) {
        window.sharedAdminConfig = result.adminConfig;
        localStorage.setItem('sandbox_admin_config_cache' + CACHE_VER, JSON.stringify(result.adminConfig));
      }
      loadSecureApp();
    } else {
      errEl.textContent = result.error || 'Access restricted. Email not on the approved list.';
      errEl.style.display = 'block';
    }
  } catch (err) {
    errEl.textContent = 'SSO Error: Could not securely verify your account.';
    errEl.style.display = 'block';
  }
}

let pendingEmail = "";
async function requestOTP() {
  const email = document.getElementById('emailInput').value.trim().toLowerCase();
  const btn = document.querySelector('button[onclick="requestOTP()"]');
  const errEl = document.getElementById('loginError');
  errEl.style.display = 'none';
  if (!email || !email.includes('@')) {
    errEl.textContent = 'Please enter a valid work email address.';
    errEl.style.display = 'block';
    return;
  }
  btn.textContent = "Sending..."; btn.disabled = true;
  try {
    const res = await fetch(PROXY_URL, { method: 'POST', credentials: 'omit', body: JSON.stringify({ action: 'sendOtp', email: email }) });
    const result = await res.json();
    if (result.error) {
      errEl.textContent = result.error;
      errEl.style.display = 'block';
      btn.textContent = "Send OTP";
      btn.disabled = false;
      return;
    }
    pendingEmail = email;
    document.getElementById('otpStep2').style.display = 'block';
    btn.textContent = "OTP Sent!";
  } catch (err) {
    errEl.textContent = 'Failed to request OTP.';
    errEl.style.display = 'block';
    btn.textContent = "Send OTP";
    btn.disabled = false;
  }
}

async function verifyOTP() {
  const otp = document.getElementById('otpInput').value.trim();
  const btn = document.querySelector('button[onclick="verifyOTP()"]');
  const errEl = document.getElementById('loginError');
  if (!otp) return; btn.textContent = "Verifying..."; btn.disabled = true;
  try {
    const res = await fetch(PROXY_URL, { method: 'POST', credentials: 'omit', body: JSON.stringify({ action: 'verifyOtp', email: pendingEmail, otp: otp }) });
    const result = await res.json();
    if (result.error) {
      errEl.textContent = result.error;
      errEl.style.display = 'block';
      btn.textContent = "Login securely";
      btn.disabled = false;
      return;
    }
    // Store minimal currentUser fallback if OTP flow doesn't return one
    const userObj = result.currentUser || { email: pendingEmail, name: pendingEmail.split('@')[0], isSuperAdmin: false, role: 'basic', allowedPages: ['portal'] };
    window.currentUser = userObj;
    localStorage.setItem('desk_current_user', JSON.stringify(userObj));
    loadSecureApp();
  } catch (err) {
    btn.textContent = "Login securely";
    btn.disabled = false;
  }
}

function loadSecureApp() {
  localStorage.setItem('sandbox_auth_expiry', Date.now() + (48 * 60 * 60 * 1000));
  if (!enforcePageAccess()) return;

  document.getElementById('view-login').classList.remove('active');
  document.getElementById('view-secure-app').classList.add('active');

  if (typeof window.onPageBoot === 'function') {
    window.onPageBoot();
  }
  fetchGlobalData();
}

// ==========================================
// SHARED DATA FETCH & 15-MIN LOCAL CACHE
// ==========================================
async function fetchGlobalData(forceLive = false, pin = '') {
  const lastUpdatedEl = document.getElementById('lastUpdatedText');
  if (forceLive && lastUpdatedEl) lastUpdatedEl.textContent = "⏱️ Forcing live sync...";

  const skel = document.getElementById('dashboardSkeleton');
  if (skel) skel.style.display = 'block';

  try {
    const now = Date.now();
    const cacheTimestamp = localStorage.getItem('sandbox_zoho_data_timestamp' + CACHE_VER);
    const cachedTickets = localStorage.getItem('sandbox_zoho_tickets_cache' + CACHE_VER);
    const cachedStats = localStorage.getItem('sandbox_zoho_exact_stats' + CACHE_VER);
    const cachedAdminCfg = localStorage.getItem('sandbox_admin_config_cache' + CACHE_VER);

    let lastUpdateMs = null;

    if (!forceLive && cacheTimestamp && cachedTickets && (now - parseInt(cacheTimestamp) < 15 * 60 * 1000)) {
      window.allGlobalTickets = JSON.parse(cachedTickets);
      window.exactStatsData = cachedStats ? JSON.parse(cachedStats) : null;
      if (cachedAdminCfg) {
        window.sharedAdminConfig = JSON.parse(cachedAdminCfg);
      }
      lastUpdateMs = parseInt(cacheTimestamp);
    } else {
      const fetchUrl = forceLive ? `${PROXY_URL}?refresh=true&pin=${encodeURIComponent(pin)}` : PROXY_URL;
      const response = await fetch(fetchUrl, { method: 'GET', credentials: 'omit' });
      const rawText = await response.text();

      let result;
      try { result = JSON.parse(rawText); } catch (e) { throw new Error("HIDDEN GOOGLE ERROR: " + rawText.substring(0, 300).replace(/</g, '&lt;')); }
      if (result.error) throw new Error(result.error);

      window.exactStatsData = result.exactStats;
      if (result.adminConfig) {
        window.sharedAdminConfig = result.adminConfig;
        localStorage.setItem('sandbox_admin_config_cache' + CACHE_VER, JSON.stringify(result.adminConfig));
        localStorage.setItem('sandbox_dev_roles', JSON.stringify(result.adminConfig.devRoles || { dev: [], qa: [] }));
        localStorage.setItem('sandbox_custom_resolved_times', JSON.stringify(result.adminConfig.customResolvedTimes || {}));
      }

      lastUpdateMs = result.lastUpdated || now;
      window.allGlobalTickets = (result.data || []).map(t => {
        var cf = t.customFields || t.cf || {};
        var cName = (t['cf_client_name_1'] || cf['cf_client_name_1'] || '').toString();
        if (!cName || cName.trim() === "") cName = 'Unknown';

        var clsName = (t['classification'] || t['cf_classification'] || cf['classification'] || cf['cf_classification'] || '').toString();
        if (!clsName || clsName.trim() === "") clsName = 'N/A';

        var modName = (t['module'] || t['cf_module'] || cf['module'] || cf['cf_module'] || '').toString();
        if (!modName || modName.trim() === "") modName = 'N/A';

        let fullName = t.assignee ? (`${t.assignee.firstName || ''} ${t.assignee.lastName || ''}`).trim() : 'Unassigned';
        var rawAgentTime = t.agentRespondedTime || t.agentResponseTime || (t.lastThread && t.lastThread.direction === 'out' ? t.lastThread.createdTime : null) || null;

        return {
          id: t.id, ticketNumber: t.ticketNumber, subject: t.subject, description: t.description || '',
          status: t.status, priority: t.priority,
          department: t.department ? { name: t.department.name } : null,
          assignee: t.assignee ? { id: t.assignee.id, firstName: t.assignee.firstName, lastName: t.assignee.lastName, fullName: fullName } : null,
          createdTime: t.createdTime, closedTime: t.closedTime, modifiedTime: t.modifiedTime,
          agentRespondedTime: rawAgentTime,
          customerResponseTime: t.customerResponseTime || null,
          lastThreadDirection: (t.lastThread && t.lastThread.direction) ? t.lastThread.direction : null,
          threadCount: t.threadCount !== undefined ? parseInt(t.threadCount, 10) : null,
          clientName: cName, classification: clsName, module: modName
        };
      });

      Object.keys(localStorage).forEach(key => {
        if (key.startsWith('sandbox_zoho_') && !key.endsWith(CACHE_VER) && !key.includes('_columns')) localStorage.removeItem(key);
      });

      localStorage.setItem('sandbox_zoho_tickets_cache' + CACHE_VER, JSON.stringify(window.allGlobalTickets));
      if (window.exactStatsData) localStorage.setItem('sandbox_zoho_exact_stats' + CACHE_VER, JSON.stringify(window.exactStatsData));
      localStorage.setItem('sandbox_zoho_data_timestamp' + CACHE_VER, lastUpdateMs.toString());
    }

    if (forceLive) {
        window.location.reload();
        return;
      }

    if (lastUpdateMs && lastUpdatedEl) {
      const formatter = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true });
      lastUpdatedEl.innerHTML = `⏱️ Last updated: ${formatter.format(new Date(lastUpdateMs))} ET`;
    }

    if (skel) skel.style.display = 'none';
    initAllColumns();

    if (typeof window.onGlobalDataReady === 'function') {
      window.onGlobalDataReady();
    }
  } catch (err) {
    if (forceLive) { alert(err.message); return; }
    if (skel) skel.style.display = 'none';
    if (typeof window.onGlobalDataError === 'function') {
      window.onGlobalDataError(err);
    } else {
      console.error(err);
    }
  }
}

async function openStatsModal() {
  document.getElementById('statsModal').style.display = 'flex';
  document.getElementById('statsTableBody').innerHTML = '<tr><td colspan="32" style="text-align:center; padding:30px; font-weight:500;">Connecting to Google Drive...</td></tr>';
  try {
    const res = await fetch(`${PROXY_URL}?action=getStatsHistory`);
    const data = await res.json();
    if (data.error) throw new Error(data.error);
    renderStatsTable(data.history);
  } catch (err) {
    document.getElementById('statsTableBody').innerHTML = `<tr><td colspan="32" style="color:#FF3B30; text-align:center; padding:30px;">Backend history not found. (${err.message})</td></tr>`;
  }
}

function renderStatsTable(history) {
  const tb = document.getElementById('statsTableBody');
  tb.innerHTML = '';
  if (!history || history.length === 0) { tb.innerHTML = `<tr><td colspan="32" style="text-align:center; padding:30px;">No historical data available yet.</td></tr>`; return; }

  const depts = ["Support", "Services", "Development", "Production", "IT Requests", "Project Management", "Specialist Team", "Billing", "Concierge Services", "SalesHelp"];

  history.forEach((record) => {
    const stats = record.stats || {};
    let rowHtml = `<td><strong>${record.date}</strong></td>`;
    let cpStr = "";

    depts.forEach(d => {
      const s = stats[d] || { totalOpen: 0, yesterdayNew: 0, yesterdayClosed: 0 };
      rowHtml += `<td style="border-left: 1px solid var(--glass-border);">${s.totalOpen}</td><td>${s.yesterdayNew}</td><td>${s.yesterdayClosed}</td>`;
      cpStr += `${s.totalOpen}\t${s.yesterdayNew}\t${s.yesterdayClosed}\t`;
    });

    cpStr = cpStr.replace(/\t$/, '');
    rowHtml += `<td style="border-left: 1px solid var(--glass-border);"><button class="btn-action btn-copy" onclick="copyStatsRow(this, '${cpStr}')">Copy</button></td>`;

    const tr = document.createElement('tr');
    tr.innerHTML = rowHtml;
    tb.appendChild(tr);
  });
}

function copyStatsRow(btn, dataStr) {
  navigator.clipboard.writeText(dataStr).then(() => {
    const originalText = btn.innerText;
    btn.innerText = 'Copied!';
    btn.style.backgroundColor = '#34C759';
    setTimeout(() => { btn.innerText = originalText; btn.style.backgroundColor = 'var(--accent)'; }, 2000);
  });
}

function openDevConsole() {
  const user = window.currentUser || loadCurrentUserFromStorage();
  if (!user || !user.isSuperAdmin) return;
  renderDevConsoleLogs();
  const modal = document.getElementById('devConsoleModal');
  if (modal) modal.style.display = 'flex';
}

function closeDevConsole() {
  const modal = document.getElementById('devConsoleModal');
  if (modal) modal.style.display = 'none';
}

function renderDevConsoleLogs() {
  const body = document.getElementById('devConsoleBody');
  const countEl = document.getElementById('devConsoleCount');
  const logs = window.__devConsoleLogs || [];
  if (countEl) countEl.textContent = `${logs.length} ${logs.length === 1 ? 'log' : 'logs'} captured`;
  if (!body) return;
  if (logs.length === 0) {
    body.innerHTML = `<span style="color:#94a3b8;">No errors or warnings captured on this page.</span>`;
    return;
  }
  const colorMap = { ERROR: '#f87171', UNCAUGHT: '#fb7185', PROMISE: '#f472b6', WARN: '#fbbf24' };
  body.innerHTML = logs.map(l => {
    const col = colorMap[l.level] || '#e2e8f0';
    return `<div style="margin-bottom:8px; padding-bottom:8px; border-bottom:1px solid rgba(255,255,255,0.08);"><span style="color:#64748b;">[${l.time}]</span> <strong style="color:${col};">[${l.level}]</strong> ${l.msg.replace(/</g, '&lt;')}</div>`;
  }).join('');
}

function clearDevConsoleLogs() {
  window.__devConsoleLogs = [];
  renderDevConsoleLogs();
}

function copyDevConsoleLogs() {
  const text = (window.__devConsoleLogs || []).map(l => `[${l.time}] [${l.level}] ${l.msg}`).join('\n');
  navigator.clipboard.writeText(text || 'No logs').then(() => {
    const countEl = document.getElementById('devConsoleCount');
    if (countEl) countEl.textContent = 'Copied to clipboard!';
    setTimeout(renderDevConsoleLogs, 1500);
  });
}

document.addEventListener('keydown', (e) => {
  const ae = localStorage.getItem('sandbox_auth_expiry');
  const isAuthed = ae && Date.now() < parseInt(ae);
  if (!isAuthed) return;

  if (e.altKey && (e.key === 'r' || e.key === 'R')) {
  e.preventDefault();
  const pin = prompt('Enter Admin PIN to force live sync:');
  if (pin && pin.trim()) {
    fetchGlobalData(true, pin.trim());
  }
}

  if (e.altKey && (e.key === 'c' || e.key === 'C')) {
    e.preventDefault();
    openStatsModal();
  }
  if (e.altKey && (e.key === 'a' || e.key === 'A')) {
    e.preventDefault();
    openAdminPage();
  }
  if (e.altKey && (e.key === 'e' || e.key === 'E')) {
    e.preventDefault();
    openExecutivePage();
  }
  if (e.altKey && (e.key === 'd' || e.key === 'D')) {
    e.preventDefault();
    openDevConsole();
  }
  if (e.key === 'Enter' && document.activeElement && document.activeElement.id === 'aiSearchInput') {
    if (typeof runAiSearch === 'function') runAiSearch();
  }
});

document.addEventListener('click', (e) => {
  if (!e.target.closest('.custom-select') && !e.target.closest('.tag-input-container')) {
    document.querySelectorAll('.select-dropdown, .tag-dropdown').forEach(el => el.classList.remove('active'));
  }
});

function toggleDropdown(id) {
  document.querySelectorAll('.select-dropdown, .tag-dropdown').forEach(el => {
    if (el.id !== id) el.classList.remove('active');
  });
  const target = document.getElementById(id);
  if (target) target.classList.toggle('active');
}

// Auto-boot shared shell & session on DOM ready
document.addEventListener('DOMContentLoaded', () => {
  loadCurrentUserFromStorage();
  injectUniversalShell();
  initTheme();
  if (typeof window.initPageSpecificPlugins === 'function') {
    window.initPageSpecificPlugins();
  }
  checkSession();
});
