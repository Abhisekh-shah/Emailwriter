import axios from 'axios';
import { useCallback, useEffect, useState } from 'react';
import './App.css';

const API = 'http://localhost:5000/api';

const CONTEXT_META = {
  'Cold Outreach':    { color: 'blue',   icon: '→' },
  'Follow-up':        { color: 'green',  icon: '↺' },
  'Property Pitch':   { color: 'purple', icon: '⌂' },
  'Interview Request':{ color: 'amber',  icon: '✦' },
};

function timeAgo(dateStr) {
  const diff = Date.now() - new Date(dateStr).getTime();
  const m = Math.floor(diff / 60000);
  const h = Math.floor(diff / 3600000);
  const d = Math.floor(diff / 86400000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  if (h < 24) return `${h}h ago`;
  return `${d}d ago`;
}

function ContextBadge({ value }) {
  const meta = CONTEXT_META[value] || { color: 'blue', icon: '·' };
  return (
    <span className={`badge badge-${meta.color}`}>
      {meta.icon} {value}
    </span>
  );
}

function Toast({ message, type, onClose }) {
  useEffect(() => {
    const t = setTimeout(onClose, 3000);
    return () => clearTimeout(t);
  }, [onClose]);
  return (
    <div className={`toast toast-${type}`}>
      <span>{message}</span>
      <button className="toast-close" onClick={onClose}>✕</button>
    </div>
  );
}

// ── Auth Screen ───────────────────────────────────────────────────────────────

function AuthScreen({ onAuth, showToast }) {
  const [mode, setMode] = useState('login'); // 'login' | 'register'
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleChange = (e) => {
    setError('');
    setForm(prev => ({ ...prev, [e.target.name]: e.target.value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const payload = mode === 'register'
        ? { name: form.name, email: form.email, password: form.password }
        : { email: form.email, password: form.password };
      const res = await axios.post(`${API}/auth/${mode}`, payload);
      onAuth(res.data.token, res.data.user);
      showToast(`Welcome${mode === 'register' ? ', ' + res.data.user.name : ' back'}!`);
    } catch (err) {
      setError(err.response?.data?.error || 'Something went wrong. Try again.');
    } finally {
      setLoading(false);
    }
  };

  const toggle = () => {
    setMode(m => m === 'login' ? 'register' : 'login');
    setError('');
    setForm({ name: '', email: '', password: '' });
  };

  return (
    <div className="auth-wrap">
      <div className="auth-card">
        <div className="auth-brand">
          <div className="brand-logo">✦</div>
          <div className="brand-text">
            <span className="brand-name">NicheWriter <em>AI</em></span>
            <span className="brand-sub">High-converting emails for real estate &amp; recruiting</span>
          </div>
        </div>

        <h2 className="auth-title">{mode === 'login' ? 'Sign in to your account' : 'Create your account'}</h2>

        <form onSubmit={handleSubmit} className="auth-form">
          {mode === 'register' && (
            <div className="field">
              <label>Full Name</label>
              <input
                type="text"
                name="name"
                value={form.name}
                onChange={handleChange}
                placeholder="John Doe"
                required
                autoFocus
              />
            </div>
          )}
          <div className="field">
            <label>Email</label>
            <input
              type="email"
              name="email"
              value={form.email}
              onChange={handleChange}
              placeholder="you@example.com"
              required
              autoFocus={mode === 'login'}
            />
          </div>
          <div className="field">
            <label>Password</label>
            <input
              type="password"
              name="password"
              value={form.password}
              onChange={handleChange}
              placeholder={mode === 'register' ? 'Min. 6 characters' : '••••••••'}
              required
            />
          </div>

          {error && <p className="auth-error">{error}</p>}

          <button type="submit" className="generate-btn" disabled={loading}>
            {loading
              ? <><span className="spinner" /> {mode === 'login' ? 'Signing in…' : 'Creating account…'}</>
              : mode === 'login' ? 'Sign In' : 'Create Account'
            }
          </button>
        </form>

        <p className="auth-switch">
          {mode === 'login' ? "Don't have an account?" : 'Already have an account?'}
          {' '}
          <button type="button" className="auth-switch-btn" onClick={toggle}>
            {mode === 'login' ? 'Sign up' : 'Sign in'}
          </button>
        </p>
      </div>
    </div>
  );
}

// ── Main App ──────────────────────────────────────────────────────────────────

function App() {
  const [token, setToken] = useState(() => localStorage.getItem('nw_token'));
  const [currentUser, setCurrentUser] = useState(() => {
    try { return JSON.parse(localStorage.getItem('nw_user')); } catch { return null; }
  });

  const [formData, setFormData] = useState({
    recipientName: '',
    context: '',
    tone: 'Professional',
    length: 'Medium',
    details: '',
    aiModel: 'gemini',
  });
  const [generatedEmail, setGeneratedEmail] = useState('');
  const [editedEmail, setEditedEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [history, setHistory] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [toast, setToast] = useState(null);
  const [activeRecord, setActiveRecord] = useState(null);
  const [suggestingDetails, setSuggestingDetails] = useState(false);

  const showToast = useCallback((message, type = 'success') => {
    setToast({ message, type });
  }, []);

  const authHeaders = useCallback(() => ({
    headers: { Authorization: `Bearer ${token}` }
  }), [token]);

  const handleAuth = (newToken, user) => {
    localStorage.setItem('nw_token', newToken);
    localStorage.setItem('nw_user', JSON.stringify(user));
    setToken(newToken);
    setCurrentUser(user);
    setFormData({ recipientName: '', context: '', tone: 'Professional', length: 'Medium', details: '', aiModel: 'gemini' });
    setGeneratedEmail('');
    setEditedEmail('');
    setHistory([]);
    setTotalCount(0);
    setActiveRecord(null);
  };

  const handleLogout = () => {
    localStorage.removeItem('nw_token');
    localStorage.removeItem('nw_user');
    setToken(null);
    setCurrentUser(null);
    setHistory([]);
    setGeneratedEmail('');
    setEditedEmail('');
  };

  const fetchHistory = useCallback(async () => {
    if (!token) return;
    try {
      const res = await axios.get(`${API}/history`, authHeaders());
      setHistory(res.data.emails);
      setTotalCount(res.data.total);
    } catch (err) {
      if (err.response?.status === 401) handleLogout();
    }
  
  }, [token]);

  useEffect(() => { fetchHistory(); }, [fetchHistory]);

  const handleChange = (e) => {
    setFormData(prev => ({ ...prev, [e.target.name]: e.target.value }));
  };

  const handleSuggestDetails = async (retryWithModel) => {
    if (!formData.context) {
      showToast('Select an Email Context first.', 'error');
      return;
    }
    const activeModel = retryWithModel ?? formData.aiModel;
    setSuggestingDetails(true);
    try {
      const res = await axios.post(`${API}/suggest-details`, {
        context: formData.context,
        tone: formData.tone,
        recipientName: formData.recipientName,
        aiModel: activeModel,
      }, authHeaders());
      setFormData(prev => ({ ...prev, details: res.data.details }));
      showToast('Key details generated — edit as needed.');
    } catch (err) {
      if (err.response?.status === 401) { handleLogout(); return; }
      if (err.response?.status === 429 && !retryWithModel) {
        const fallback = activeModel === 'gemini' ? 'gpt' : 'gemini';
        const fallbackLabel = fallback === 'gpt' ? 'GPT-4o Mini' : 'Gemini Flash';
        setFormData(prev => ({ ...prev, aiModel: fallback }));
        showToast(`Rate limit hit — switching to ${fallbackLabel} and retrying…`, 'error');
        setSuggestingDetails(false);
        return handleSuggestDetails(fallback);
      }
      const msg = err.response?.data?.error || 'Failed to generate details.';
      showToast(msg, 'error');
    } finally {
      setSuggestingDetails(false);
    }
  };

  // Typing animation
  useEffect(() => {
    if (!generatedEmail) return;
    setEditedEmail('');
    let i = 0;
    const interval = setInterval(() => {
      i += 6;
      if (i >= generatedEmail.length) {
        setEditedEmail(generatedEmail);
        clearInterval(interval);
      } else {
        setEditedEmail(generatedEmail.slice(0, i));
      }
    }, 16);
    return () => clearInterval(interval);
  }, [generatedEmail]);

  const handleSubmit = async (e, retryWithModel) => {
    if (e) e.preventDefault();
    const activeModel = retryWithModel ?? formData.aiModel;
    setLoading(true);
    if (!retryWithModel) {
      setGeneratedEmail('');
      setEditedEmail('');
      setActiveRecord(null);
    }
    try {
      const res = await axios.post(`${API}/generate`, { ...formData, aiModel: activeModel }, authHeaders());
      setGeneratedEmail(res.data.generatedEmail);
      setLoading(false);
      await fetchHistory();
      showToast('Email generated!');
    } catch (err) {
      if (err.response?.status === 401) { handleLogout(); return; }
      if (err.response?.status === 429 && !retryWithModel) {
        const fallback = activeModel === 'gemini' ? 'gpt' : 'gemini';
        const fallbackLabel = fallback === 'gpt' ? 'GPT-4o Mini' : 'Gemini Flash';
        setFormData(prev => ({ ...prev, aiModel: fallback }));
        showToast(`Rate limit hit — switching to ${fallbackLabel} and retrying…`, 'error');
        setLoading(false);
        return handleSubmit(null, fallback);
      }
      const msg = err.response?.data?.error || 'Failed to generate. Check the backend is running.';
      showToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id, e) => {
    e.stopPropagation();
    try {
      await axios.delete(`${API}/history/${id}`, authHeaders());
      setHistory(prev => prev.filter(h => h._id !== id));
      setTotalCount(prev => prev - 1);
      if (activeRecord?._id === id) setActiveRecord(null);
      showToast('Deleted.');
    } catch {
      showToast('Delete failed.', 'error');
    }
  };

  const handleReuseForm = (item) => {
    setFormData(prev => ({
      ...prev,
      recipientName: item.recipientName,
      context: item.context,
      tone: item.tone,
      details: item.details,
    }));
    setActiveRecord(null);
    setGeneratedEmail('');
    setEditedEmail('');
    showToast('Form pre-filled from history.');
  };

  const handleSelectRecord = (item) => {
    setActiveRecord(prev => {
      if (prev?._id === item._id) return null;
      setEditedEmail(item.generatedEmail);
      return item;
    });
  };

  const copyToClipboard = () => {
    navigator.clipboard.writeText(editedEmail);
    setCopied(true);
    showToast('Copied to clipboard!');
    setTimeout(() => setCopied(false), 2000);
  };

  const hasEmail = !!(activeRecord || generatedEmail || editedEmail);
  const displayMeta = activeRecord ?? (hasEmail ? { ...formData } : null);

  if (!token) {
    return (
      <>
        {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
        <AuthScreen onAuth={handleAuth} showToast={showToast} />
      </>
    );
  }

  return (
    <div className="app">
      {toast && (
        <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />
      )}

      {/* ── Header ── */}
      <header className="app-header">
        <div className="brand">
          <div className="brand-logo">✦</div>
          <div className="brand-text">
            <span className="brand-name">NicheWriter <em>AI</em></span>
            <span className="brand-sub">High-converting emails for real estate &amp; recruiting</span>
          </div>
        </div>
        <div className="header-right">
          <div className="stat-chip">
            <span className="stat-dot" />
            <span><strong>{totalCount}</strong> emails generated</span>
          </div>
          <div className="user-chip">
            <div className="user-avatar">{currentUser?.name?.[0]?.toUpperCase()}</div>
            <span className="user-name">{currentUser?.name}</span>
            <button className="logout-btn" onClick={handleLogout} title="Sign out">→|</button>
          </div>
        </div>
      </header>

      {/* ── Main grid ── */}
      <main className="main-grid">

        {/* Left: Compose form */}
        <div className="card form-card">
          <div className="card-header">
            <h2>Compose</h2>
            <span className="ai-badge">✦ AI-Powered</span>
          </div>

          <form onSubmit={handleSubmit} className="form">
            <div className="field">
              <label>AI Model</label>
              <div className="model-toggle">
                {[
                  { value: 'gemini', label: 'Gemini Flash', hint: 'Google' },
                  { value: 'gpt',    label: 'GPT-4o Mini',  hint: 'OpenAI' },
                ].map(({ value, label, hint }) => (
                  <button
                    key={value}
                    type="button"
                    className={`model-btn ${formData.aiModel === value ? 'model-btn--active' : ''}`}
                    onClick={() => setFormData(prev => ({ ...prev, aiModel: value }))}
                  >
                    <span className="model-label">{label}</span>
                    <span className="model-hint">{hint}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="field">
              <label>Recipient Name</label>
              <input
                type="text"
                name="recipientName"
                value={formData.recipientName}
                onChange={handleChange}
                placeholder="e.g. Sarah Jenkins"
                required
              />
            </div>

            <div className="field-row">
              <div className="field">
                <label>Email Context</label>
                <select name="context" value={formData.context} onChange={handleChange} required>
                  <option value="">Select purpose</option>
                  <option>Cold Outreach</option>
                  <option>Follow-up</option>
                  <option>Property Pitch</option>
                
                </select>
              </div>
              <div className="field">
                <label>Tone</label>
                <select name="tone" value={formData.tone} onChange={handleChange}>
                  <option>Professional</option>
                  <option>Friendly</option>
                  <option>Urgent</option>
                
                </select>
              </div>
            </div>

            <div className="field">
              <label>Email Length</label>
              <div className="length-toggle">
                {[
                  { value: 'Short',  hint: '~50 words' },
                  { value: 'Medium', hint: '~100 words' },
                  { value: 'Long',   hint: '~200 words' },
                ].map(({ value, hint }) => (
                  <button
                    key={value}
                    type="button"
                    className={`length-btn ${formData.length === value ? 'length-btn--active' : ''}`}
                    onClick={() => setFormData(prev => ({ ...prev, length: value }))}
                  >
                    <span className="length-label">{value}</span>
                    <span className="length-hint">{hint}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="field">
              <div className="field-label-row">
                <label>Key Details</label>
                <button
                  type="button"
                  className="suggest-btn"
                  onClick={() => handleSuggestDetails()}
                  disabled={suggestingDetails || !formData.context}
                  title={!formData.context ? 'Select Email Context first' : 'Auto-generate key details'}
                >
                  {suggestingDetails
                    ? <><span className="spinner spinner-sm" /> Generating…</>
                    : <>✦ Suggest</>
                  }
                </button>
              </div>
              <textarea
                name="details"
                value={formData.details}
                onChange={handleChange}
                placeholder="e.g. '3-bed on Oak St, $420k, motivated seller' or '5 yrs Java, open to remote'"
                required
                rows={4}
              />
            </div>

            <button type="submit" className="generate-btn" disabled={loading}>
              {loading
                ? <><span className="spinner" /> Generating…</>
                : <><span className="btn-icon">✦</span> Generate Email</>
              }
            </button>
          </form>
        </div>

        {/* Right: Result panel */}
        <div className="card result-card">
          <div className="card-header">
            <h2>{activeRecord ? 'History Record' : 'Generated Email'}</h2>
            {displayMeta?.context && (
              <div className="result-badges">
                <ContextBadge value={displayMeta.context} />
                <span className="badge badge-neutral">{displayMeta.tone}</span>
              </div>
            )}
          </div>

          {!hasEmail && !loading && (
            <div className="empty-state">
              <div className="empty-glyph">✦</div>
              <p className="empty-title">Your email will appear here</p>
              <p className="empty-sub">Fill in the form and hit Generate.</p>
            </div>
          )}

          {loading && (
            <div className="empty-state">
              <div className="dots">
                <span /><span /><span />
              </div>
              <p className="thinking-label">AI is writing your email…</p>
            </div>
          )}

          {hasEmail && !loading && (
            <div className="email-output">
              {activeRecord && (
                <div className="record-bar">
                  <span>To: <strong>{activeRecord.recipientName}</strong></span>
                  <span className="record-time">{timeAgo(activeRecord.createdAt)}</span>
                </div>
              )}
              <textarea
                className="email-body"
                value={editedEmail}
                onChange={(e) => setEditedEmail(e.target.value)}
                spellCheck
              />
              <div className="action-row">
                <button className="btn btn-primary" onClick={copyToClipboard}>
                  {copied ? '✓ Copied' : '⎘ Copy'}
                </button>
                {!activeRecord && (
                  <button
                    className="btn btn-ghost"
                    onClick={() => handleSubmit()}
                    disabled={loading}
                  >
                    ↺ Regenerate
                  </button>
                )}
                {activeRecord && (
                  <button
                    className="btn btn-ghost"
                    onClick={() => handleReuseForm(activeRecord)}
                  >
                    ↺ Reuse &amp; Edit
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </main>

      {/* ── History section ── */}
      {history.length > 0 && (
        <section className="history-section">
          <div className="history-heading">
            <h2>Recent Emails</h2>
            <span className="history-count">{history.length} saved</span>
          </div>
          <div className="history-grid">
            {history.map(item => (
              <div
                key={item._id}
                className={`history-card ${activeRecord?._id === item._id ? 'history-card--active' : ''}`}
                onClick={() => handleSelectRecord(item)}
              >
                <div className="hcard-top">
                  <div className="avatar">{item.recipientName[0].toUpperCase()}</div>
                  <div className="hcard-info">
                    <strong>{item.recipientName}</strong>
                    <span>{timeAgo(item.createdAt)}</span>
                  </div>
                  <button
                    className="delete-btn"
                    onClick={(e) => handleDelete(item._id, e)}
                    title="Delete"
                  >✕</button>
                </div>
                <div className="hcard-body">
                  <ContextBadge value={item.context} />
                  <p className="hcard-preview">{item.generatedEmail.slice(0, 90)}…</p>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

export default App;
