/**
 * DropGrid API Client — Bearer JWT Authentication.
 */

const TOKEN_KEY = 'dropgrid_token';
const USER_KEY = 'dropgrid_user';
const BACKEND_URL_KEY = 'dropgrid_backend_url';

export function getAuthToken() {
  return typeof window !== 'undefined' ? localStorage.getItem(TOKEN_KEY) || '' : '';
}

export function setSession(token, user) {
  if (typeof window === 'undefined') return;
  if (token) localStorage.setItem(TOKEN_KEY, token);
  if (user) localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function clearSession() {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

export function getSavedUser() {
  if (typeof window === 'undefined') return null;
  const raw = localStorage.getItem(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    clearSession();
    return null;
  }
}

export function getBackendHost() {
  if (typeof window !== 'undefined') {
    const saved = localStorage.getItem(BACKEND_URL_KEY);
    if (saved && saved.trim()) return saved.trim().replace(/\/+$/, '');
  }
  const isCapacitor =
    typeof window !== 'undefined' &&
    (window.location.protocol === 'capacitor:' ||
      (window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()));

  if (isCapacitor) {
    return 'http://192.168.137.1:8000';
  }
  return '';
}

export function setBackendHost(url) {
  if (typeof window === 'undefined') return;
  if (url && url.trim()) {
    localStorage.setItem(BACKEND_URL_KEY, url.trim().replace(/\/+$/, ''));
  } else {
    localStorage.removeItem(BACKEND_URL_KEY);
  }
}

export function getApiBase() {
  const host = getBackendHost();
  return host ? `${host}/api` : '/api';
}

export function getMediaUrl(path) {
  if (!path) return '';
  if (path.startsWith('http://') || path.startsWith('https://')) return path;
  const host = getBackendHost();
  return host ? `${host}${path}` : path;
}

async function request(path, options = {}, { auth = true } = {}) {
  const headers = { ...(options.headers || {}) };
  if (options.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  if (auth) {
    const token = getAuthToken();
    if (token) headers['Authorization'] = `Bearer ${token}`;
  }

  const res = await fetch(`${getApiBase()}${path}`, { ...options, headers });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || `Request failed (${res.status})`);
  }
  return res.json();
}

export const api = {
  // Public Directory & Auth
  getOrgDirectory: () => request('/hubs/directory', {}, { auth: false }),
  login: (username, password) =>
    request('/auth/login', { method: 'POST', body: JSON.stringify({ username, password }) }, { auth: false }),
  register: (payload) =>
    request('/auth/register', { method: 'POST', body: JSON.stringify(payload) }, { auth: false }),

  // Hubs & Analytics
  getHubs: () => request('/hubs'),
  createHub: (hubData) => request('/hubs', { method: 'POST', body: JSON.stringify(hubData) }),
  getHubAgents: (hubId) => request(`/hubs/${hubId}/agents`),
  getAnalytics: (hubId = null) => request(hubId ? `/hubs/analytics?hub_id=${hubId}` : '/hubs/analytics'),

  // Orders & Routing
  getOrders: (hubId = null) => request(hubId ? `/orders?hub_id=${hubId}` : '/orders'),
  getOrderDetail: (id, userLat = null, userLon = null) => {
    const q = userLat != null && userLon != null ? `?user_lat=${userLat}&user_lon=${userLon}` : '';
    return request(`/orders/${id}${q}`);
  },
  getStandaloneRoute: (startLat, startLon, endLat, endLon) =>
    request(`/route?start_lat=${startLat}&start_lon=${startLon}&end_lat=${endLat}&end_lon=${endLon}`),
  createOrder: (payload) => request('/orders', { method: 'POST', body: JSON.stringify(payload) }),
  assignOrder: (orderId, agentId) =>
    request(`/orders/${orderId}/assign`, { method: 'POST', body: JSON.stringify({ agent_id: agentId }) }),
  deliverOrder: (orderId, payload) =>
    request(`/orders/${orderId}/deliver`, { method: 'POST', body: JSON.stringify(payload) }),

  // Cadastre
  getCadastre: (hubId = null) => request(hubId ? `/cadastre?hub_id=${hubId}` : '/cadastre'),
  matchCadastre: (query, hubId = null) =>
    request('/cadastre/match', { method: 'POST', body: JSON.stringify({ query, hub_id: hubId }) }),

  // Approvals
  getPendingApprovals: (hubId = null) =>
    request(hubId ? `/approvals/pending?hub_id=${hubId}` : '/approvals/pending'),
  approveOrder: (orderId) => request(`/approvals/${orderId}/approve`, { method: 'POST' }),
  rejectOrder: (orderId, reason = '') =>
    request(`/approvals/${orderId}/reject?reason=${encodeURIComponent(reason)}`, { method: 'POST' }),

  // Customer Public 1-Click Pin-Share
  getPublicPinShare: (token) => request(`/public/pin-share/${token}`, {}, { auth: false }),
  submitPublicPinShare: (token, payload) =>
    request(`/public/pin-share/${token}`, { method: 'POST', body: JSON.stringify(payload) }, { auth: false }),
};
