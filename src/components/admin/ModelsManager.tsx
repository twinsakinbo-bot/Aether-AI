'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { adminRequest } from './api';
import { Modal } from './Modal';
import { CatalogSyncButton } from './CatalogSyncButton';
import { MODEL_TIERS, ModelFormModal, ModelFormValues } from './ModelFormModal';
import type { AdminModel, AdminProviderOption } from './types';
import {
  Badge,
  EmptyState,
  StatusMessage,
  Toggle,
  formatCompact,
  formatPrice,
  inputClass,
} from './ui';

/**
 * The catalogue table.
 *
 * Filters run in the browser over the list the server read, so typing in the
 * search box does not need a round trip. Writes go through the admin API and
 * then refresh the server-rendered list.
 */
export function ModelsManager({
  models,
  providers,
}: {
  models: AdminModel[];
  providers: AdminProviderOption[];
}) {
  const router = useRouter();

  const [search, setSearch] = useState('');
  const [providerFilter, setProviderFilter] = useState('all');
  const [tierFilter, setTierFilter] = useState('all');
  // The catalogue runs to hundreds of rows. Only a slice is rendered at a
  // time so the page stays light; the filters still run over every row.
  const [limit, setLimit] = useState(100);

  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [pendingEnabled, setPendingEnabled] = useState<Record<string, boolean>>({});
  const [pendingAuto, setPendingAuto] = useState<Record<string, boolean>>({});

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<AdminModel | null>(null);
  const [formKey, setFormKey] = useState(0);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [deleting, setDeleting] = useState<AdminModel | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return models.filter((model) => {
      if (
        providerFilter !== 'all' &&
        model.providerId !== providerFilter &&
        !model.offerings?.some((o) => o.providerId === providerFilter)
      ) {
        return false;
      }
      if (tierFilter !== 'all' && model.tier !== tierFilter) return false;
      if (!term) return true;
      return (
        model.slug.toLowerCase().includes(term) ||
        model.displayName.toLowerCase().includes(term) ||
        model.upstreamModel.toLowerCase().includes(term)
      );
    });
  }, [models, providerFilter, search, tierFilter]);

  const isEnabled = (model: AdminModel): boolean => pendingEnabled[model.id] ?? model.isEnabled;
  const isAuto = (model: AdminModel): boolean =>
    pendingAuto[model.id] ?? model.isAutoSelectable;

  const openCreate = () => {
    setEditing(null);
    setFormError(null);
    setFormKey((key) => key + 1);
    setFormOpen(true);
  };

  const openEdit = (model: AdminModel) => {
    setEditing(model);
    setFormError(null);
    setFormKey((key) => key + 1);
    setFormOpen(true);
  };

  const closeForm = () => {
    setFormOpen(false);
    setEditing(null);
    setFormError(null);
  };

  const saveModel = async (values: ModelFormValues) => {
    setSaving(true);
    setFormError(null);

    const body = {
      slug: values.slug,
      displayName: values.displayName,
      description: values.description || null,
      providerId: values.providerId,
      upstreamModel: values.upstreamModel,
      tier: values.tier,
      capabilities: values.capabilities.join(','),
      contextWindow: values.contextWindow,
      maxOutputTokens: values.maxOutputTokens,
      inputPricePerMillion: values.inputPricePerMillion,
      outputPricePerMillion: values.outputPricePerMillion,
      isFree: values.isFree,
      isEnabled: values.isEnabled,
      isAutoSelectable: values.isAutoSelectable,
      sortOrder: values.sortOrder,
    };

    const result = editing
      ? await adminRequest<unknown>(`/api/admin/models/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify(body),
        })
      : await adminRequest<unknown>('/api/admin/models', {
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
      text: editing ? `${values.displayName} updated.` : `${values.displayName} published.`,
    });
    router.refresh();
  };

  const toggle = async (
    model: AdminModel,
    field: 'isEnabled' | 'isAutoSelectable',
    next: boolean
  ) => {
    setMessage(null);

    const setter = field === 'isEnabled' ? setPendingEnabled : setPendingAuto;
    setter((prev) => ({ ...prev, [model.id]: next }));

    const result = await adminRequest<unknown>(`/api/admin/models/${model.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ [field]: next }),
    });

    if (!result.ok) {
      setter((prev) => {
        const nextState = { ...prev };
        delete nextState[model.id];
        return nextState;
      });
      setMessage({ tone: 'error', text: result.error });
      return;
    }

    setMessage({
      tone: 'success',
      text:
        field === 'isEnabled'
          ? `${model.displayName} ${next ? 'enabled' : 'disabled'}.`
          : `${model.displayName} ${next ? 'can' : 'cannot'} be selected automatically.`,
    });
    router.refresh();
  };

  const removeModel = async () => {
    if (!deleting) return;
    setDeleteBusy(true);

    const result = await adminRequest<unknown>(`/api/admin/models/${deleting.id}`, {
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
            className="inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-all duration-200 hover:brightness-110"
            style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            Add model
          </button>
          <CatalogSyncButton />
        </div>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center gap-2">
        <div className="relative flex-1 min-w-0">
          <Search
            className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            style={{ color: 'var(--text-muted)' }}
            aria-hidden="true"
          />
          <input
            type="search"
            aria-label="Search models"
            placeholder="Search by name, published id or upstream model"
            className={`${inputClass} pl-9`}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <select
          aria-label="Filter by provider"
          className={`${inputClass} sm:w-56`}
          value={providerFilter}
          onChange={(e) => setProviderFilter(e.target.value)}
        >
          <option value="all">All providers</option>
          {providers.map((provider) => (
            <option key={provider.id} value={provider.id}>
              {provider.displayName}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by tier"
          className={`${inputClass} sm:w-44`}
          value={tierFilter}
          onChange={(e) => setTierFilter(e.target.value)}
        >
          <option value="all">All tiers</option>
          {MODEL_TIERS.map((tier) => (
            <option key={tier} value={tier}>
              {tier}
            </option>
          ))}
        </select>
      </div>

      {message ? (
        <StatusMessage tone={message.tone}>{message.text}</StatusMessage>
      ) : null}

      {models.length === 0 ? (
        <EmptyState
          title="The catalogue is empty"
          body="Add a model by hand, or sync the live list from the providers you have connected."
          action={
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-all duration-200 hover:brightness-110"
              style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              Add model
            </button>
          }
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="No models match those filters"
          body="Clear the search box or pick a different provider and tier."
          action={
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setProviderFilter('all');
                setTierFilter('all');
              }}
              className="rounded-lg border px-3.5 py-2 text-sm font-medium transition-colors hover:bg-[var(--accent-subtle)]"
              style={{ borderColor: 'var(--border-color)', color: 'var(--text-primary)' }}
            >
              Clear filters
            </button>
          }
        />
      ) : (
        <div
          className="rounded-2xl border overflow-hidden"
          style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
        >
          <div className="overflow-x-auto">
            <table className="w-full md:min-w-[880px] text-sm">
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border-color)' }}>
                  <th
                    className="text-left font-mono uppercase tracking-wider text-[10px] px-3 sm:px-4 py-3 whitespace-nowrap"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    Model
                  </th>
                  <th
                    className="text-left font-mono uppercase tracking-wider text-[10px] px-4 py-3 whitespace-nowrap hidden lg:table-cell"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    Provider
                  </th>
                  <th
                    className="text-left font-mono uppercase tracking-wider text-[10px] px-4 py-3 whitespace-nowrap hidden xl:table-cell"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    Upstream
                  </th>
                  <th
                    className="text-left font-mono uppercase tracking-wider text-[10px] px-4 py-3 whitespace-nowrap hidden sm:table-cell"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    Tier
                  </th>
                  <th
                    className="text-left font-mono uppercase tracking-wider text-[10px] px-4 py-3 whitespace-nowrap hidden xl:table-cell"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    Capabilities
                  </th>
                  <th
                    className="text-left font-mono uppercase tracking-wider text-[10px] px-4 py-3 whitespace-nowrap hidden lg:table-cell"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    Context
                  </th>
                  <th
                    className="text-left font-mono uppercase tracking-wider text-[10px] px-4 py-3 whitespace-nowrap hidden xl:table-cell"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    Price / M
                  </th>
                  <th
                    className="text-left font-mono uppercase tracking-wider text-[10px] px-3 sm:px-4 py-3 whitespace-nowrap"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    Enabled
                  </th>
                  <th
                    className="text-left font-mono uppercase tracking-wider text-[10px] px-4 py-3 whitespace-nowrap hidden sm:table-cell"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    Auto
                  </th>
                  <th
                    className="text-right font-mono uppercase tracking-wider text-[10px] px-3 sm:px-4 py-3 whitespace-nowrap"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    Actions
                  </th>
                </tr>
              </thead>

              <tbody>
                {filtered.slice(0, limit).map((model) => {
                  const capabilities = (model.capabilities || '')
                    .split(',')
                    .map((c) => c.trim())
                    .filter(Boolean);

                  return (
                    <tr
                      key={model.id}
                      style={{ borderTop: '1px solid var(--border-subtle)' }}
                      className="align-middle"
                    >
                      <td className="px-3 sm:px-4 py-3 max-w-[180px] sm:max-w-none">
                        <div className="font-medium truncate">{model.displayName}</div>
                        <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                          <span
                            className="font-mono text-[11px] truncate max-w-[160px] sm:max-w-none"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            {model.slug}
                          </span>
                          <span className="sm:hidden">
                            <Badge tone="accent">{model.tier}</Badge>
                          </span>
                        </div>
                      </td>

                      <td className="px-4 py-3 hidden lg:table-cell">
                        <span className="text-[12px] whitespace-nowrap">
                          {model.provider.displayName}
                        </span>
                        {!model.provider.isEnabled ? (
                          <span className="ml-1.5">
                            <Badge>Disabled</Badge>
                          </span>
                        ) : null}
                      </td>

                      <td className="px-4 py-3 hidden xl:table-cell">
                        <span
                          className="font-mono text-[11px] block max-w-[200px] truncate"
                          style={{ color: 'var(--text-secondary)' }}
                          title={model.upstreamModel}
                        >
                          {model.upstreamModel}
                        </span>
                      </td>

                      <td className="px-4 py-3 hidden sm:table-cell">
                        <Badge tone="accent">{model.tier}</Badge>
                      </td>

                      <td className="px-4 py-3 hidden xl:table-cell">
                        <div className="flex flex-wrap gap-1">
                          {capabilities.length === 0 ? (
                            <span
                              className="font-mono text-[11px]"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              none
                            </span>
                          ) : (
                            capabilities.map((capability) => (
                              <span
                                key={capability}
                                className="font-mono text-[10px] px-1.5 py-0.5 rounded border"
                                style={{
                                  color: 'var(--text-muted)',
                                  borderColor: 'var(--border-color)',
                                }}
                              >
                                {capability}
                              </span>
                            ))
                          )}
                        </div>
                      </td>

                      <td className="px-4 py-3 hidden lg:table-cell">
                        <span className="font-mono text-[11px] tabular-nums whitespace-nowrap">
                          {formatCompact(model.contextWindow)}
                        </span>
                      </td>

                      <td className="px-4 py-3 hidden xl:table-cell">
                        <span className="font-mono text-[11px] tabular-nums whitespace-nowrap">
                          {model.isFree
                            ? 'Free'
                            : `${formatPrice(model.inputPricePerMillion)} / ${formatPrice(
                                model.outputPricePerMillion
                              )}`}
                        </span>
                      </td>

                      <td className="px-3 sm:px-4 py-3">
                        <Toggle
                          checked={isEnabled(model)}
                          onChange={() => toggle(model, 'isEnabled', !isEnabled(model))}
                          label={`${model.displayName} enabled`}
                        />
                      </td>

                      <td className="px-4 py-3 hidden sm:table-cell">
                        <Toggle
                          checked={isAuto(model)}
                          onChange={() => toggle(model, 'isAutoSelectable', !isAuto(model))}
                          label={`${model.displayName} auto selectable`}
                        />
                      </td>

                      <td className="px-3 sm:px-4 py-3">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => openEdit(model)}
                            aria-label={`Edit ${model.displayName}`}
                            className="rounded-lg p-2 transition-colors hover:bg-[var(--accent-subtle)]"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            <Pencil className="w-4 h-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleting(model)}
                            aria-label={`Delete ${model.displayName}`}
                            className="rounded-lg p-2 transition-colors hover:bg-[var(--accent-subtle)]"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            <Trash2 className="w-4 h-4" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div
            className="px-4 py-2.5 border-t flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono"
            style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
          >
            <span>
              {filtered.length} of {models.length} models
            </span>
            {filtered.length > limit ? (
              <button
                type="button"
                onClick={() => setLimit((value) => value + 100)}
                className="transition-colors hover:opacity-70"
                style={{ color: 'var(--accent)' }}
              >
                Show 100 more
              </button>
            ) : null}
          </div>
        </div>
      )}

      <ModelFormModal
        key={formKey}
        open={formOpen}
        model={editing}
        providers={providers}
        busy={saving}
        error={formError}
        onClose={closeForm}
        onSubmit={saveModel}
      />

      <Modal
        open={deleting !== null}
        title="Delete model"
        description={
          deleting ? `${deleting.displayName} will be removed from the catalogue.` : undefined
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
              onClick={removeModel}
              disabled={deleteBusy}
              className="rounded-lg px-4 py-2 text-sm font-medium transition-all duration-200 hover:brightness-110 disabled:opacity-60"
              style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
            >
              {deleteBusy ? 'Deleting...' : 'Delete model'}
            </button>
          </>
        }
      >
        <p className="text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
          Requests for <span className="font-mono">{deleting?.slug}</span> will start failing
          with a model not found error. Disable the model instead if you only want to take
          it out of rotation.
        </p>
      </Modal>
    </div>
  );
}
