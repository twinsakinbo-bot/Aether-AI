/**
 * Shown while the browser is handing the server an admin token.
 *
 * The session lives in the browser, so the first render of an admin page has
 * no token to check. `AdminSessionSync` mirrors the token into a cookie and
 * refreshes the route, and this placeholder holds the space until then.
 */
export function AdminSessionPending() {
  return (
    <div
      className="rounded-2xl border p-8 text-center"
      style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
    >
      <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
        Checking your admin session.
      </p>
    </div>
  );
}
