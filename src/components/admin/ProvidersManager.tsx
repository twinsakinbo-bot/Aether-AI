'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertTriangle, Pencil, Plus, Trash2 } from 'lucide-react';
import { adminRequest } from './api';
import { Modal } from './Modal';
import { CatalogSyncButton } from './CatalogSyncButton';
import { ProviderFormModal, ProviderFormValues } from './ProviderFormModal';
import { ProviderMark } from './ProviderMark';
import type { AdminProvider } from './types';
import { Badge, EmptyState, StatusMessage, Toggle } from './ui';

/**
 * The provider table.
 *
 * Reads come from the server so the table always shows the stored state.
 * Writes go through the admin API with the signed-in admin's bearer token.
 * Toggles update the row straight away and go back to the server value when
 * the request fails.
 */
export function ProvidersManager({ providers }: { providers: AdminProvider[] }) {
  const router = useRouter();

  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [pendingEnabled, setPendingEnabled] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setPendingEnabled({});
  }, [providers]);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<AdminProvider | null>(null);
  const [formKey, setFormKey] = useState(0);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [deleting, setDeleting] = useState<AdminProvider | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const isEnabled = (provider: AdminProvider): boolean =>
    pendingEnabled[provider.id] ?? provider.isEnabled;

  const openCreate = () => {
    setEditing(null);
    setFormError(null);
    setFormKey((key) => key + 1);
    setFormOpen(true);
  };

  const openEdit = (provider: AdminProvider) => {
    setEditing(provider);
    setFormError(null);
    setFormKey((key) => key + 1);
    setFormOpen(true);
  };

  const closeForm = () => {
    setFormOpen(false);
    setEditing(null);
    setFormError(null);
  };

  const saveProvider = async (values: ProviderFormValues) => {
    setSaving(true);
    setFormError(null);

    const body = {
      name: values.name,
      displayName: values.displayName,
      type: values.type,
      apiUrl: values.apiUrl.trim() || null,
      logoUrl: values.logoUrl?.trim() || null,
      model: values.model,
      // An empty string keeps the stored key. The key is write only.
      apiKey: values.apiKey,
      priority: values.priority,
      isEnabled: values.isEnabled,
    };

    const result = editing
      ? await adminRequest<unknown>(`/api/admin/providers/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify(body),
        })
      : await adminRequest<unknown>('/api/admin/providers', {
          method: 'POST',
          body: JSON.stringify(body),
        });

    if (!result.ok) {
      setFormError(result.error);
      setSaving(false);
      return;
    }

    setSaving(false);
    closeForm();
    setMessage({
      tone: 'success',
      text: editing ? `${values.displayName} updated.` : `${values.displayName} added.`,
    });
    router.refresh();
  };

  const toggleEnabled = async (provider: AdminProvider) => {
    const next = !isEnabled(provider);
    if (next && !provider.hasApiKey) {
      setMessage({
        tone: 'error',
        text: `Cannot enable ${provider.displayName} because it has no API key configured. Click Edit to add an API key first.`,
      });
      openEdit(provider);
      return;
    }
    setMessage(null);
    setPendingEnabled((prev) => ({ ...prev, [provider.id]: next }));

    const result = await adminRequest<unknown>(`/api/admin/providers/${provider.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isEnabled: next }),
    });

    if (!result.ok) {
      setPendingEnabled((prev) => {
        const nextState = { ...prev };
        delete nextState[provider.id];
        return nextState;
      });
      setMessage({ tone: 'error', text: result.error });
      return;
    }

    setMessage({
      tone: 'success',
      text: `${provider.displayName} ${next ? 'enabled' : 'disabled'}.`,
    });
    router.refresh();
  };

  const removeProvider = async () => {
    if (!deleting) return;
    setDeleteBusy(true);

    const result = await adminRequest<unknown>(`/api/admin/providers/${deleting.id}`, {
      method: 'DELETE',
    });

    setDeleteBusy(false);

    if (!result.ok) {
      setDeleting(null);
      setMessage({ tone: 'error', text: result.error });
      return;
    }

    setMessage({ tone: 'success', text: `${deleting.displayName} deleted.` });
    setDeleting(null);
    router.refresh();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors hover:opacity-90"
            style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
          >
            <Plus className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
            Add provider
          </button>
          <CatalogSyncButton />
        </div>
      </div>

      {message ? (
        <StatusMessage tone={message.tone}>{message.text}</StatusMessage>
      ) : null}

      {providers.some((p) => !p.hasApiKey) ? (
        <div
          className="rounded-xl border p-3.5 text-xs flex items-center justify-between gap-3"
          style={{
            borderColor: 'color-mix(in srgb, var(--warning) 35%, var(--border-color))',
            background: 'var(--warning-subtle)',
            color: 'var(--text-secondary)',
          }}
        >
          <div className="flex items-start sm:items-center gap-2.5">
            <AlertTriangle
              className="w-4 h-4 shrink-0 mt-0.5 sm:mt-0"
              style={{ color: 'var(--warning)' }}
              strokeWidth={1.5}
              aria-hidden="true"
            />
            <span>
              <span className="font-medium text-[var(--text-primary)]">Unconfigured provider:</span>{' '}
              {providers.filter((p) => !p.hasApiKey).map((p) => p.displayName).join(', ')}{' '}
              {providers.filter((p) => !p.hasApiKey).length === 1 ? 'is' : 'are'} missing an API key. Providers without an API key cannot fetch models or serve completions.
            </span>
          </div>
        </div>
      ) : null}

      {providers.length === 0 ? (
        <EmptyState
          title="No providers yet"
          body="Add a provider to give the gateway somewhere to send requests."
          action={
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors hover:opacity-90"
              style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
            >
              <Plus className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
              Add provider
            </button>
          }
        />
      ) : (
        <div
          className="rounded-2xl border overflow-hidden"
          style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
        >
          <div className="overflow-x-auto">
            <table className="w-full md:min-w-[820px] text-sm">
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border-color)' }}>
                  <th
                    className="text-left text-xs font-medium px-3 sm:px-4 py-3 whitespace-nowrap"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    Provider
                  </th>
                  <th
                    className="text-left text-xs font-medium px-4 py-3 whitespace-nowrap hidden md:table-cell"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    Type
                  </th>
                  <th
                    className="text-left text-xs font-medium px-4 py-3 whitespace-nowrap hidden md:table-cell"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    Default model
                  </th>
                  <th
                    className="text-left text-xs font-medium px-4 py-3 whitespace-nowrap hidden lg:table-cell"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    Priority
                  </th>
                  <th
                    className="text-left text-xs font-medium px-4 py-3 whitespace-nowrap hidden lg:table-cell"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    Models
                  </th>
                  <th
                    className="text-left text-xs font-medium px-4 py-3 whitespace-nowrap hidden sm:table-cell"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    Key
                  </th>
                  <th
                    className="text-left text-xs font-medium px-3 sm:px-4 py-3 whitespace-nowrap"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    Enabled
                  </th>
                  <th
                    className="text-right text-xs font-medium px-3 sm:px-4 py-3 whitespace-nowrap"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    Actions
                  </th>
                </tr>
              </thead>

              <tbody>
                {providers.map((provider) => (
                  <tr
                    key={provider.id}
                    style={{ borderTop: '1px solid var(--border-subtle)' }}
                    className="align-middle"
                  >
                    <td className="px-3 sm:px-4 py-3 max-w-[180px] sm:max-w-none">
                      <div className="flex items-center gap-2.5">
                        <ProviderMark
                          name={provider.name}
                          displayName={provider.displayName}
                          apiUrl={provider.apiUrl}
                          logoUrl={provider.logoUrl}
                          size={28}
                        />
                        <div className="min-w-0">
                          <div className="font-medium truncate">{provider.displayName}</div>
                          <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                            <span
                              className="font-mono text-[11px] truncate"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              {provider.name}
                            </span>
                            <span className="sm:hidden">
                              {provider.hasApiKey ? (
                                <Badge tone="success">Key set</Badge>
                              ) : (
                                <Badge tone="error">Missing key</Badge>
                              )}
                            </span>
                          </div>
                        </div>
                      </div>
                    </td>

                    <td className="px-4 py-3 hidden md:table-cell">
                      <span className="font-mono text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                        {provider.type}
                      </span>
                    </td>

                    <td className="px-4 py-3 hidden md:table-cell">
                      <span
                        className="font-mono text-[11px] block max-w-[220px] truncate"
                        style={{ color: 'var(--text-secondary)' }}
                        title={provider.model}
                      >
                        {provider.model}
                      </span>
                    </td>

                    <td className="px-4 py-3 hidden lg:table-cell">
                      <span className="font-mono text-[11px] tabular-nums">
                        {provider.priority}
                      </span>
                    </td>

                    <td className="px-4 py-3 hidden lg:table-cell">
                      <div className="font-mono text-[11px] tabular-nums">
                        {provider.modelCount > 0 ? (
                          <span>{provider.modelCount}</span>
                        ) : (
                          <span style={{ color: (provider.offeringCount ?? 0) > 0 ? 'var(--accent)' : 'var(--text-muted)' }}>
                            0
                          </span>
                        )}
                        {(provider.offeringCount ?? 0) > provider.modelCount ? (
                          <div
                            className="text-[10px] tracking-tight mt-0.5"
                            style={{ color: 'var(--text-muted)' }}
                            title={`${provider.modelCount} primary, ${(provider.offeringCount ?? 0) - provider.modelCount} fallback`}
                          >
                            +{(provider.offeringCount ?? 0) - provider.modelCount} fallback
                          </div>
                        ) : (provider.offeringCount ?? 0) > 0 && provider.modelCount === 0 ? (
                          <div
                            className="text-[10px] tracking-tight mt-0.5"
                            style={{ color: 'var(--accent)' }}
                            title={`Active fallback provider for ${provider.offeringCount} ${provider.offeringCount === 1 ? 'model' : 'models'}`}
                          >
                            {provider.offeringCount} fallback
                          </div>
                        ) : null}
                      </div>
                    </td>

                    <td className="px-4 py-3 hidden sm:table-cell">
                      {provider.hasApiKey ? (
                        <Badge tone="success">Key set</Badge>
                      ) : (
                        <Badge tone="error">Missing key</Badge>
                      )}
                      {provider.isSystem ? (
                        <span className="ml-1.5">
                          <Badge>Seeded</Badge>
                        </span>
                      ) : null}
                    </td>

                    <td className="px-3 sm:px-4 py-3">
                      <div className="flex items-center gap-2">
                        <Toggle
                          checked={isEnabled(provider)}
                          onChange={() => toggleEnabled(provider)}
                          label={`${provider.displayName} enabled`}
                        />
                        {!provider.hasApiKey && !isEnabled(provider) ? (
                          <span
                            className="text-[10px] font-mono hidden xl:inline"
                            style={{ color: 'var(--warning)' }}
                          >
                            Needs key
                          </span>
                        ) : null}
                      </div>
                    </td>

                    <td className="px-3 sm:px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(provider)}
                          aria-label={`Edit ${provider.displayName}`}
                          className="rounded-lg p-2 transition-colors hover:bg-[var(--accent-subtle)]"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          <Pencil className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
                        </button>
                        {provider.isSystem ? (
                          <span
                            className="hidden sm:inline px-2 text-[10px] font-mono"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            Seeded
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setDeleting(provider)}
                            aria-label={`Delete ${provider.displayName}`}
                            className="rounded-lg p-2 transition-colors hover:bg-[var(--accent-subtle)]"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            <Trash2 className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ProviderFormModal
        key={formKey}
        open={formOpen}
        provider={editing}
        busy={saving}
        error={formError}
        onClose={closeForm}
        onSubmit={saveProvider}
      />

      <Modal
        open={deleting !== null}
        title="Delete provider"
        description={
          deleting
            ? `${deleting.displayName} will be removed from the registry. Its catalogue entries go with it.`
            : undefined
        }
        onClose={() => setDeleting(null)}
        footer={
          <>
            <button
              type="button"
              onClick={() => setDeleting(null)}
              className="rounded-lg border px-3.5 py-2 text-sm font-medium transition-colors hover:bg-[var(--accent-subtle)]"
              style={{ borderColor: 'var(--border-color)', color: 'var(--text-secondary)' }}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={removeProvider}
              disabled={deleteBusy}
              className="rounded-lg px-4 py-2 text-sm font-medium transition-colors hover:opacity-90 disabled:opacity-60"
              style={{
                background: 'var(--accent)',
                color: 'var(--accent-contrast)',
              }}
            >
              {deleteBusy ? 'Deleting' : 'Delete provider'}
            </button>
          </>
        }
      >
        <p className="text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
          This cannot be undone. Disable the provider instead if you only want to stop it
          being used.
        </p>
      </Modal>
    </div>
  );
}
