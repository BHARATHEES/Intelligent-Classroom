export async function api(path, method = 'GET', body) {
  const r = await fetch(`/api/v1${path}`, { method, body: body && JSON.stringify(body),
    headers: { 'content-type': 'application/json', authorization: `Bearer ${sessionStorage.token}` } });
  const data = await r.json().catch(() => null);
  if (r.status === 401 && path !== '/auth/google') signOut();
  if (!r.ok) throw new Error(data?.error ?? 'Server unavailable');
  return data;
}

export function signOut() {
  sessionStorage.removeItem('token');
  sessionStorage.notice = 'You were signed out, possibly because your account joined a session on another device.';
  location.assign('/');
}
