'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  BookOpen,
  Check,
  KeyRound,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import { createApiKey, fetchApiKeys, revokeApiKey, updateApiKeyBudget } from './api';
import { formatCompact, formatDay, formatNumber, formatRelativeTime } from './format';
import { KeyStateBadge } from './StatusBadge';
import { CopyButton } from './CopyButton';
import { WarningNote } from './CodeBlock';
import { useDashboardSession } from './DashboardSessionProvider';
import type { ApiKeyRecord, CreatedApiKey } from './types';

function parseBudgetFromOverride(override: string | null): number | null {
  if (!override) return null;
  if (override.startsWith('budget:')) {
    const num = parseInt(override.slice('budget:'.length), 10);
    return Number.isFinite(num) && num > 0 ? num : null;
  }
  const match = override.match(/:budget:(\d+)/);
  if (match) {
    const num = parseInt(match[1], 10);
    return Number.isFinite(num) && num > 0 ? num : null;
  }
  return null;
}

function formatBudgetText(budget: number | null): string {
  if (!budget) return 'Account limit';
  if (budget >= 1_000_000) return `${budget / 1_000_000}M / mo`;
  return `${budget.toLocaleString()} / mo`;
}

const BUDGET_CHOICES = [
  { value: '0', label: 'Account ceiling' },
  { value: '1000000', label: '1M tokens / mo' },
  { value: '5000000', label: '5M tokens / mo' },
  { value: '10000000', label: '10M tokens / mo' },
  { value: '25000000', label: '25M tokens / mo' },
  { value: '50000000', label: '50M tokens / mo' },
];

type KeyQuickLang = 'curl' | 'js' | 'python';

const KEY_NAME_PRESETS = ['Production', 'Local dev', 'CI / Staging', 'AI Agent'];

/**
 * API key management.
 *
 * The plaintext secret exists in the browser for as long as the reveal panel
 * is open, and nowhere else. It is never sent back to the server.
 */
export function ApiKeysManager() {
  const session = useDashboardSession();
  const token = session.status === 'ready' ? session.token : null;

  const [keys, setKeys] = useState<ApiKeyRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [budgetOption, setBudgetOption] = useState<string>('0');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  /** The plaintext key, held only while the reveal panel is open. */
  const [created, setCreated] = useState<CreatedApiKey | null>(null);
  const [quickLang, setQuickLang] = useState<KeyQuickLang>('curl');

  const [editingBudgetId, setEditingBudgetId] = useState<string | null>(null);
  const [editingBudgetValue, setEditingBudgetValue] = useState<string>('0');
  const [savingBudgetId, setSavingBudgetId] = useState<string | null>(null);

  const [confirmRevokeId, setConfirmRevokeId] = useState<string | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const list = await fetchApiKeys(token);
      setKeys(list);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Your API keys could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreate = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!token || creating) return;

    setCreating(true);
    setCreateError(null);
    try {
      const budgetNum = budgetOption !== '0' ? parseInt(budgetOption, 10) : null;
      const result = await createApiKey(token, name.trim(), budgetNum);
      setCreated(result);
      setName('');
      setBudgetOption('0');
      await load();
    } catch (err: unknown) {
      setCreateError(err instanceof Error ? err.message : 'The key could not be created.');
    } finally {
      setCreating(false);
    }
  };

  const handleRevoke = async (id: string) => {
    if (!token) return;
    setRevokingId(id);
    setError(null);
    try {
      await revokeApiKey(token, id);
      setConfirmRevokeId(null);
      if (editingBudgetId === id) setEditingBudgetId(null);
      await load();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'The key could not be revoked.');
    } finally {
      setRevokingId(null);
    }
  };

  const startEditingBudget = (key: ApiKeyRecord) => {
    const budget = parseBudgetFromOverride(key.planOverride);
    setEditingBudgetId(key.id);
    setEditingBudgetValue(budget ? String(budget) : '0');
    setError(null);
  };

  const handleSaveBudget = async (id: string) => {
    if (!token || savingBudgetId) return;
    setSavingBudgetId(id);
    setError(null);
    try {
      const budgetNum = editingBudgetValue !== '0' ? parseInt(editingBudgetValue, 10) : null;
      const updated = await updateApiKeyBudget(token, id, budgetNum);
      setKeys((prev) =>
        prev.map((row) =>
          row.id === id ? { ...row, planOverride: updated.planOverride } : row
        )
      );
      setEditingBudgetId(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'The key budget could not be updated.');
    } finally {
      setSavingBudgetId(null);
    }
  };

  const dismissCreated = () => {
    // Drop the plaintext from memory as soon as the user says they saved it.
    setCreated(null);
  };

  const origin =
    typeof window !== 'undefined'
      ? window.location.origin
      : process.env.NEXT_PUBLIC_SITE_URL || 'https://obasi-ai.vercel.app';

  const quickSnippet = created
    ? {
        curl: `curl ${origin}/api/v1/chat/completions \\\n  -H "Authorization: Bearer ${created.key}" \\\n  -H "Content-Type: application/json" \\\n  -d '{"model":"aether-llama-3-3-70b","messages":[{"role":"user","content":"Hello"}]}'`,
        js: `import OpenAI from "openai";\n\nconst client = new OpenAI({\n  baseURL: "${origin}/api/v1",\n  apiKey: "${created.key}",\n});\n\nconst res = await client.chat.completions.create({\n  model: "aether-llama-3-3-70b",\n  messages: [{ role: "user", content: "Hello" }],\n});`,
        python: `from openai import OpenAI\n\nclient = OpenAI(\n    base_url="${origin}/api/v1",\n    api_key="${created.key}",\n)\n\nres = client.chat.completions.create(\n    model="aether-llama-3-3-70b",\n    messages=[{"role": "user", "content": "Hello"}],\n)`,
      }[quickLang]
    : '';

  const activeCount = keys.filter((k) => !k.revokedAt).length;

  return (
    <div className="space-y-6">
      {/* ------------------------------------------------- the new key panel */}
      {created && (
        <section
          className="aether-card p-5 sm:p-6"
          style={{
            borderColor: 'var(--accent)',
          }}
          aria-labelledby="new-key-heading"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 id="new-key-heading" className="font-display text-base font-medium">
                Copy your new key
              </h2>
              <p className="text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
                Secret credential for <span className="font-mono font-medium">{created.name}</span>
              </p>
            </div>
            <button
              type="button"
              onClick={dismissCreated}
              className="p-1.5 rounded-lg transition-colors hover:bg-[var(--surface-raised)]"
              style={{ color: 'var(--text-muted)' }}
              aria-label="Close"
            >
              <X className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
            </button>
          </div>

          <div className="mt-3">
            <WarningNote>
              This is the only time the full key is shown. Aether stores a hash of it, so the key
              cannot be retrieved later. Save it before closing this panel.
            </WarningNote>
          </div>

          <div
            className="mt-4 rounded-xl border p-3 flex flex-col sm:flex-row sm:items-center gap-3"
            style={{ borderColor: 'var(--border-color)', background: 'var(--bg-main)' }}
          >
            <code className="font-mono text-[13px] break-all flex-1" style={{ color: 'var(--text-primary)' }}>
              {created.key}
            </code>
            <CopyButton value={created.key} className="shrink-0 self-start sm:self-auto" />
          </div>

          {/* Ready-to-run snippet with the newly minted key */}
          <div
            className="mt-4 rounded-xl border overflow-hidden"
            style={{ borderColor: 'var(--border-color)', background: 'var(--bg-code)' }}
          >
            <div
              className="flex items-center justify-between gap-2 px-3 py-2 border-b"
              style={{ borderColor: 'var(--border-color)', background: 'var(--bg-code-header)' }}
            >
              <div className="flex items-center gap-1" role="tablist" aria-label="Snippet language">
                {(
                  [
                    { id: 'curl', label: 'cURL' },
                    { id: 'js', label: 'JS / TS' },
                    { id: 'python', label: 'Python' },
                  ] as const
                ).map((item) => {
                  const selected = quickLang === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      onClick={() => setQuickLang(item.id)}
                      className="px-2.5 h-7 rounded-md text-xs font-medium transition-colors"
                      style={{
                        background: selected ? 'var(--bg-surface)' : 'transparent',
                        color: selected ? 'var(--accent)' : 'var(--text-muted)',
                      }}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
              <CopyButton value={quickSnippet} />
            </div>
            <pre
              className="px-3.5 py-3 text-xs leading-relaxed font-mono overflow-x-auto"
              style={{ color: 'var(--text-primary)' }}
            >
              <code>{quickSnippet}</code>
            </pre>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={dismissCreated}
              className="btn btn-primary btn-sm"
            >
              <Check className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
              Done saving key
            </button>
            <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Test immediately against any model in the catalog
            </span>
          </div>
        </section>
      )}

      {/* --------------------------------------------------------- create key */}
      <section
        className="aether-card p-5 sm:p-6"
        aria-labelledby="create-key-heading"
      >
        <div className="flex items-center gap-2 mb-1">
          <KeyRound className="w-4 h-4" strokeWidth={1.5} style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
          <h2 id="create-key-heading" className="font-display text-base font-medium">
            Create a key
          </h2>
        </div>
        <p className="text-sm leading-relaxed mb-4" style={{ color: 'var(--text-secondary)' }}>
          One bearer key authorizes gateway requests across endpoints. The free tier includes
          ten million sign-up tokens plus one million daily tokens.
        </p>

        <div className="flex flex-wrap items-center gap-1.5 mb-3">
          <span className="text-xs mr-1" style={{ color: 'var(--text-muted)' }}>
            Presets
          </span>
          {KEY_NAME_PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => setName(preset)}
              className="px-2.5 h-7 rounded-lg border text-xs font-medium transition-colors hover:border-[var(--border-strong)]"
              style={{
                borderColor: name === preset ? 'var(--accent)' : 'var(--border-color)',
                background: name === preset ? 'var(--accent-subtle)' : 'var(--bg-main)',
                color: name === preset ? 'var(--accent)' : 'var(--text-secondary)',
              }}
            >
              {preset}
            </button>
          ))}
        </div>

        <form onSubmit={handleCreate} className="flex flex-col sm:flex-row gap-2">
          <label htmlFor="key-name" className="sr-only">
            Key name
          </label>
          <input
            id="key-name"
            type="text"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={80}
            placeholder="Production backend"
            className="flex-1 h-10 rounded-lg border px-3 text-sm outline-none transition-colors focus:border-[var(--accent)]"
            style={{
              borderColor: 'var(--border-color)',
              background: 'var(--bg-main)',
              color: 'var(--text-primary)',
            }}
          />
          <div className="flex items-center gap-2">
            <label htmlFor="key-budget" className="sr-only">
              Monthly token budget
            </label>
            <select
              id="key-budget"
              value={budgetOption}
              onChange={(e) => setBudgetOption(e.target.value)}
              title="Optional per-key monthly spending cap"
              className="h-10 rounded-lg border px-3 text-xs outline-none transition-colors cursor-pointer"
              style={{
                borderColor: 'var(--border-color)',
                background: 'var(--bg-main)',
                color: 'var(--text-primary)',
              }}
            >
              {BUDGET_CHOICES.map((choice) => (
                <option key={choice.value} value={choice.value}>
                  Cap: {choice.label}
                </option>
              ))}
            </select>
            <button
              type="submit"
              disabled={creating}
              className="btn btn-primary btn-lg whitespace-nowrap"
            >
              {creating ? (
                <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.5} aria-hidden="true" />
              ) : (
                <Plus className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
              )}
              Create key
            </button>
          </div>
        </form>

        {createError && (
          <p
            className="mt-3 flex items-start gap-2 text-xs"
            style={{ color: 'var(--danger)' }}
            role="alert"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.5} style={{ color: 'var(--danger)' }} aria-hidden="true" />
            {createError}
          </p>
        )}
      </section>

      {/* --------------------------------------------------------- key list */}
      <section
        className="aether-card p-5 sm:p-6"
        aria-labelledby="keys-heading"
      >
        <div className="flex items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-3">
            <h2 id="keys-heading" className="font-display text-base font-medium">
              Your keys
            </h2>
            {!loading && keys.length > 0 && (
              <span
                className="text-xs font-mono tabular-nums"
                style={{ color: 'var(--text-muted)' }}
              >
                {activeCount} active
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => void load()}
            className="btn btn-sm"
            aria-label="Refresh keys"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} strokeWidth={1.5} style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
            Refresh
          </button>
        </div>

        {error && (
          <p
            className="mb-4 flex items-start gap-2 rounded-lg border px-3 py-2.5 text-xs"
            style={{
              borderColor: 'color-mix(in srgb, var(--danger) 35%, transparent)',
              background: 'var(--danger-subtle)',
              color: 'var(--text-primary)',
            }}
            role="alert"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.5} style={{ color: 'var(--danger)' }} aria-hidden="true" />
            {error}
          </p>
        )}

        {loading && keys.length === 0 ? (
          <div className="flex items-center justify-center gap-2 py-12 text-sm" style={{ color: 'var(--text-muted)' }}>
            <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.5} aria-hidden="true" />
            Loading keys
          </div>
        ) : keys.length === 0 ? (
          <div
            className="rounded-xl border border-dashed px-6 py-12 text-center"
            style={{ borderColor: 'var(--border-color)' }}
          >
            <KeyRound className="w-5 h-5 mx-auto mb-3" strokeWidth={1.5} style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
            <h3 className="font-display text-base font-medium mb-1">No API keys yet</h3>
            <p className="text-sm max-w-sm mx-auto leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              Create a key above to send requests. Free tier accounts start with ten million
              sign-up tokens plus one million daily tokens.
            </p>
          </div>
        ) : (
          <>
            {/* desktop table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full min-w-[920px] text-sm">
                <thead>
                  <tr style={{ color: 'var(--text-muted)' }}>
                    <th className="text-left text-xs font-medium pb-3 pr-4">Name</th>
                    <th className="text-left text-xs font-medium pb-3 pr-4">Prefix</th>
                    <th className="text-left text-xs font-medium pb-3 pr-4">Month usage &amp; cap</th>
                    <th className="text-left text-xs font-medium pb-3 pr-4">Created</th>
                    <th className="text-left text-xs font-medium pb-3 pr-4">Last used</th>
                    <th className="text-right text-xs font-medium pb-3 pr-4">Requests</th>
                    <th className="text-left text-xs font-medium pb-3 pr-4">Status</th>
                    <th className="text-right text-xs font-medium pb-3">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {keys.map((key) => {
                    const budget = parseBudgetFromOverride(key.planOverride);
                    const ratio = budget ? Math.min(1, key.monthlyTokensUsed / budget) : 0;
                    const barColor =
                      ratio >= 0.95
                        ? 'var(--danger)'
                        : ratio >= 0.8
                          ? 'var(--warning)'
                          : 'var(--accent)';
                    const isEditing = editingBudgetId === key.id;
                    const hasCustomOption =
                      budget !== null &&
                      !BUDGET_CHOICES.some((choice) => choice.value === String(budget));

                    return (
                      <tr key={key.id} style={{ borderTop: '1px solid var(--border-subtle)' }}>
                        <td className="py-3 pr-4 font-medium">{key.name}</td>
                        <td className="py-3 pr-4 font-mono text-xs" style={{ color: 'var(--text-secondary)' }}>
                          {key.keyPrefix}
                        </td>
                        <td className="py-3 pr-4 text-xs min-w-[205px]">
                          {isEditing ? (
                            <div className="flex items-center gap-1.5">
                              <select
                                aria-label={`Monthly token cap for ${key.name}`}
                                value={editingBudgetValue}
                                onChange={(e) => setEditingBudgetValue(e.target.value)}
                                className="h-8 rounded-lg border px-2 text-xs outline-none cursor-pointer"
                                style={{
                                  borderColor: 'var(--border-color)',
                                  background: 'var(--bg-main)',
                                  color: 'var(--text-primary)',
                                }}
                              >
                                {hasCustomOption && budget && (
                                  <option value={String(budget)}>{formatBudgetText(budget)}</option>
                                )}
                                {BUDGET_CHOICES.map((choice) => (
                                  <option key={choice.value} value={choice.value}>
                                    {choice.label}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                onClick={() => void handleSaveBudget(key.id)}
                                disabled={savingBudgetId === key.id}
                                className="btn btn-primary btn-sm px-2"
                                aria-label={`Save cap for ${key.name}`}
                              >
                                {savingBudgetId === key.id ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.5} aria-hidden="true" />
                                ) : (
                                  <Check className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingBudgetId(null)}
                                className="btn btn-sm px-2"
                                aria-label="Cancel cap edit"
                              >
                                <X className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                              </button>
                            </div>
                          ) : (
                            <div className="space-y-1.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-mono tabular-nums" style={{ color: 'var(--text-primary)' }}>
                                  {formatCompact(key.monthlyTokensUsed)}
                                  <span style={{ color: 'var(--text-muted)' }}>
                                    {' '}
                                    / {budget ? formatBudgetText(budget) : 'Account limit'}
                                  </span>
                                </span>
                                {!key.revokedAt && (
                                  <button
                                    type="button"
                                    onClick={() => startEditingBudget(key)}
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-medium transition-colors hover:bg-[var(--surface-raised)]"
                                    style={{ color: 'var(--accent)' }}
                                    aria-label={`Edit monthly cap for ${key.name}`}
                                  >
                                    <Pencil className="w-3 h-3" strokeWidth={1.5} aria-hidden="true" />
                                    Cap
                                  </button>
                                )}
                              </div>
                              {budget && (
                                <div
                                  className="h-1 w-full rounded-full overflow-hidden"
                                  style={{ background: 'var(--border-subtle)' }}
                                >
                                  <div
                                    className="h-full rounded-full transition-[width] duration-200"
                                    style={{
                                      width: `${Math.round(ratio * 100)}%`,
                                      background: barColor,
                                    }}
                                  />
                                </div>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="py-3 pr-4 text-xs" style={{ color: 'var(--text-secondary)' }}>
                          {formatDay(key.createdAt.slice(0, 10))}
                        </td>
                        <td className="py-3 pr-4 text-xs" style={{ color: 'var(--text-secondary)' }}>
                          {formatRelativeTime(key.lastUsedAt)}
                        </td>
                        <td className="py-3 pr-4 text-right text-xs tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                          {formatNumber(key._count.requests)}
                        </td>
                        <td className="py-3 pr-4">
                          <KeyStateBadge revoked={Boolean(key.revokedAt)} />
                        </td>
                        <td className="py-3 text-right">
                          {key.revokedAt ? (
                            <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                              Revoked
                            </span>
                          ) : confirmRevokeId === key.id ? (
                            <span className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setConfirmRevokeId(null)}
                                className="btn btn-sm"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleRevoke(key.id)}
                                disabled={revokingId === key.id}
                                className="px-3 h-8 rounded-lg text-xs font-medium text-white bg-[var(--danger)] transition-opacity hover:opacity-90 disabled:opacity-60"
                              >
                                {revokingId === key.id ? 'Revoking' : 'Confirm revoke'}
                              </button>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmRevokeId(key.id)}
                              className="btn btn-sm"
                            >
                              <Trash2 className="w-4 h-4" strokeWidth={1.5} style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
                              Revoke key
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* mobile cards */}
            <ul className="md:hidden space-y-3">
              {keys.map((key) => {
                const budget = parseBudgetFromOverride(key.planOverride);
                const ratio = budget ? Math.min(1, key.monthlyTokensUsed / budget) : 0;
                const barColor =
                  ratio >= 0.95
                    ? 'var(--danger)'
                    : ratio >= 0.8
                      ? 'var(--warning)'
                      : 'var(--accent)';
                const isEditing = editingBudgetId === key.id;
                const hasCustomOption =
                  budget !== null &&
                  !BUDGET_CHOICES.some((choice) => choice.value === String(budget));

                return (
                  <li
                    key={key.id}
                    className="rounded-xl border p-4"
                    style={{ borderColor: 'var(--border-color)' }}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="font-medium truncate">{key.name}</p>
                          {budget && (
                            <span
                              className="inline-flex items-center px-1.5 py-0.5 rounded text-xs font-mono border"
                              style={{
                                borderColor: 'var(--border-color)',
                                background: 'var(--bg-main)',
                                color: 'var(--accent)',
                              }}
                            >
                              {formatBudgetText(budget)}
                            </span>
                          )}
                        </div>
                        <p className="font-mono text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                          {key.keyPrefix}
                        </p>
                      </div>
                      <KeyStateBadge revoked={Boolean(key.revokedAt)} />
                    </div>

                    <div
                      className="mt-3 rounded-lg border px-3 py-2 text-xs"
                      style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-main)' }}
                    >
                      {isEditing ? (
                        <div className="flex items-center gap-1.5">
                          <select
                            aria-label={`Monthly token cap for ${key.name}`}
                            value={editingBudgetValue}
                            onChange={(e) => setEditingBudgetValue(e.target.value)}
                            className="flex-1 h-8 rounded-lg border px-2 text-xs outline-none cursor-pointer"
                            style={{
                              borderColor: 'var(--border-color)',
                              background: 'var(--bg-surface)',
                              color: 'var(--text-primary)',
                            }}
                          >
                            {hasCustomOption && budget && (
                              <option value={String(budget)}>{formatBudgetText(budget)}</option>
                            )}
                            {BUDGET_CHOICES.map((choice) => (
                              <option key={choice.value} value={choice.value}>
                                {choice.label}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => void handleSaveBudget(key.id)}
                            disabled={savingBudgetId === key.id}
                            className="btn btn-primary btn-sm px-2.5"
                            aria-label={`Save cap for ${key.name}`}
                          >
                            {savingBudgetId === key.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.5} aria-hidden="true" />
                            ) : (
                              'Save'
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingBudgetId(null)}
                            className="btn btn-sm px-2"
                            aria-label="Cancel cap edit"
                          >
                            <X className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono tabular-nums" style={{ color: 'var(--text-primary)' }}>
                              {formatCompact(key.monthlyTokensUsed)} used
                              <span style={{ color: 'var(--text-muted)' }}>
                                {' '}
                                / {budget ? formatBudgetText(budget) : 'Account limit'}
                              </span>
                            </span>
                            {!key.revokedAt && (
                              <button
                                type="button"
                                onClick={() => startEditingBudget(key)}
                                className="inline-flex items-center gap-1 text-[11px] font-medium"
                                style={{ color: 'var(--accent)' }}
                              >
                                <Pencil className="w-3 h-3" strokeWidth={1.5} aria-hidden="true" />
                                Edit cap
                              </button>
                            )}
                          </div>
                          {budget && (
                            <div
                              className="h-1 w-full rounded-full overflow-hidden"
                              style={{ background: 'var(--border-subtle)' }}
                            >
                              <div
                                className="h-full rounded-full transition-[width] duration-200"
                                style={{
                                  width: `${Math.round(ratio * 100)}%`,
                                  background: barColor,
                                }}
                              />
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    <dl className="grid grid-cols-3 gap-2 mt-3 text-xs">
                      <div>
                        <dt className="text-xs" style={{ color: 'var(--text-muted)' }}>
                          Created
                        </dt>
                        <dd className="mt-0.5 tabular-nums">{formatDay(key.createdAt.slice(0, 10))}</dd>
                      </div>
                      <div>
                        <dt className="text-xs" style={{ color: 'var(--text-muted)' }}>
                          Last used
                        </dt>
                        <dd className="mt-0.5">{formatRelativeTime(key.lastUsedAt)}</dd>
                      </div>
                      <div>
                        <dt className="text-xs" style={{ color: 'var(--text-muted)' }}>
                          Requests
                        </dt>
                        <dd className="mt-0.5 tabular-nums">{formatNumber(key._count.requests)}</dd>
                      </div>
                    </dl>

                    <div className="mt-3">
                      {key.revokedAt ? (
                        <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                          Revoked
                        </span>
                      ) : confirmRevokeId === key.id ? (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setConfirmRevokeId(null)}
                            className="btn btn-sm"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleRevoke(key.id)}
                            disabled={revokingId === key.id}
                            className="px-3 h-8 rounded-lg text-xs font-medium text-white bg-[var(--danger)] transition-opacity hover:opacity-90 disabled:opacity-60"
                          >
                            {revokingId === key.id ? 'Revoking' : 'Confirm revoke'}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmRevokeId(key.id)}
                          className="btn btn-sm"
                        >
                          <Trash2 className="w-4 h-4" strokeWidth={1.5} style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
                          Revoke key
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </section>

      {/* ---------------------------------------------------------- explainer */}
      <section
        className="aether-card p-5 sm:p-6"
        aria-labelledby="key-facts-heading"
      >
        <h2 id="key-facts-heading" className="font-display text-base font-medium mb-3">
          About your keys
        </h2>
        <ul className="space-y-2.5 text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
          <li>
            Each key authorizes requests to <code className="font-mono text-xs">POST /api/v1/chat/completions</code> and <code className="font-mono text-xs">POST /api/v1/messages</code>.
          </li>
          <li>
            Usage meters against your account ceiling, with optional per-key monthly token caps editable in the table above.
          </li>
          <li>
            Aether stores a hash of each key so the full secret is revealed once at creation.
          </li>
          <li>
            Revoking a key takes effect immediately and rejects further requests with HTTP 401.
          </li>
        </ul>
        <Link
          href="/docs"
          className="inline-flex items-center gap-2 mt-4 text-sm font-medium transition-colors hover:opacity-80"
          style={{ color: 'var(--accent)' }}
        >
          <BookOpen className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
          Read API docs
        </Link>
      </section>
    </div>
  );
}
