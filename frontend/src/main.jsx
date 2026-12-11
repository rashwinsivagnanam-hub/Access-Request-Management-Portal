import React, { useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';

async function api(path, { token, method = 'GET', body } = {}) {
  const res = await fetch('/api' + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.message || 'Cannot reach the server.'), { status: res.status });
  return data;
}
const values = (form) => Object.fromEntries(new FormData(form));

function Auth({ onLogin }) {
  const [register, setRegister] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault(); setBusy(true); setError('');
    try {
      onLogin(await api(`/auth/${register ? 'register' : 'login'}`, { method: 'POST', body: values(e.target) }));
    } catch (err) { setError(err.message); setBusy(false); }
  }
  return (
    <main className="narrow">
      <h1>Access Request Portal</h1>
      <form className="panel" onSubmit={submit}>
        <h2>{register ? 'Create account' : 'Sign in'}</h2>
        {register && <label>Name<input name="name" required maxLength="100" /></label>}
        <label>Email<input name="email" type="email" required /></label>
        <label>Password<input name="password" type="password" required minLength={register ? 8 : undefined} /></label>
        {error && <p role="alert" className="error">{error}</p>}
        <button disabled={busy}>{register ? 'Create account' : 'Sign in'}</button>
        <button type="button" className="link" onClick={() => { setRegister(!register); setError(''); }}>
          {register ? 'I already have an account' : 'Create a requester account'}
        </button>
      </form>
    </main>
  );
}

function Dashboard({ token, user, onLogout }) {
  const approver = user.role === 'APPROVER';
  const [items, setItems] = useState(null);
  const [filter, setFilter] = useState(approver ? 'PENDING' : 'ALL');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const call = useCallback(async (path, options) => {
    try { return await api(path, { ...options, token }); }
    catch (e) { if (e.status === 401) onLogout(); throw e; }
  }, [token, onLogout]);

  const load = useCallback(async () => {
    try { setItems(await call(approver ? '/requests' : '/requests/my')); }
    catch (e) { setError(e.message); }
  }, [approver, call]);
  useEffect(() => { load(); }, [load]);

  async function act(path, method, body) {
    setBusy(true); setError('');
    try { await call(path, { method, body }); return true; }
    catch (e) { setError(e.message); return false; }
    finally { await load(); setBusy(false); }
  }
  async function create(e) {
    e.preventDefault();
    const form = e.target;
    if (await act('/requests', 'POST', values(form))) form.reset();
  }
  function decide(e, id) {
    e.preventDefault();
    const action = e.nativeEvent.submitter.value;
    act(`/requests/${id}/${action}`, 'PATCH', values(e.target));
  }

  const pending = items?.some((r) => r.status === 'PENDING');
  const shown = items?.filter((r) => filter === 'ALL' || r.status === filter);

  return (
    <main>
      <header>
        <div><h1>{approver ? 'Review requests' : 'My access'}</h1><p>{user.name}, {user.role.toLowerCase()}</p></div>
        <button className="link" onClick={onLogout}>Sign out</button>
      </header>
      {error && <p role="alert" className="error">{error}</p>}

      {!approver && items && (pending
        ? <p className="panel">You have a pending request. You can send another once it is decided.</p>
        : <form className="panel" onSubmit={create}>
            <h2>New request</h2>
            <label>Resource<input name="resourceName" required maxLength="150" placeholder="GitHub repository" /></label>
            <label>Access type<select name="accessType"><option>READ</option><option>WRITE</option><option>ADMIN</option></select></label>
            <label>Reason<textarea name="reason" required maxLength="1000" /></label>
            <button disabled={busy}>Send request</button>
          </form>)}

      <nav>
        {['ALL', 'PENDING', 'APPROVED', 'REJECTED'].map((s) => (
          <button key={s} className="link" aria-pressed={filter === s} onClick={() => setFilter(s)}>{s.toLowerCase()}</button>
        ))}
        <button className="link refresh" onClick={() => { setError(''); load(); }}>Refresh</button>
      </nav>

      {!items && <p>Loading requests…</p>}
      {shown?.length === 0 && <p>No requests to show here.</p>}
      {shown?.map((r) => (
        <article key={r._id} className={r.status}>
          <div className="row"><h3>{r.resourceName}</h3><strong>{r.status.toLowerCase()}</strong></div>
          <p className="meta">
            {r.accessType.toLowerCase()} access, requested {new Date(r.createdAt).toLocaleString()}
            {approver && ` by ${r.requesterId?.name} (${r.requesterId?.email})`}
          </p>
          <p>{r.reason}</p>
          {r.status !== 'PENDING' && (
            <p className="meta">
              Decided by {r.approvedBy?.name} on {new Date(r.updatedAt).toLocaleString()}
              {r.approverRemarks && `: ${r.approverRemarks}`}
            </p>
          )}
          {approver && r.status === 'PENDING' && (
            <form onSubmit={(e) => decide(e, r._id)}>
              <label>Remarks (required to reject)<input name="remarks" maxLength="1000" /></label>
              <div className="row start">
                <button value="approve" disabled={busy}>Approve</button>
                <button value="reject" className="danger" disabled={busy}>Reject</button>
              </div>
            </form>
          )}
        </article>
      ))}
    </main>
  );
}

function App() {
  const [auth, setAuth] = useState(() => {
    try { return JSON.parse(sessionStorage.getItem('auth')); } catch { return null; }
  });
  const login = (data) => { sessionStorage.setItem('auth', JSON.stringify(data)); setAuth(data); };
  const logout = useCallback(() => { sessionStorage.removeItem('auth'); setAuth(null); }, []);
  return auth ? <Dashboard {...auth} onLogout={logout} /> : <Auth onLogin={login} />;
}

createRoot(document.getElementById('root')).render(<App />);
