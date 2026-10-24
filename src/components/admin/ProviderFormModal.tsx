'use client';

import React, { useState } from 'react';
import { Modal } from './Modal';
import { ProviderMark } from './ProviderMark';
import type { AdminProvider } from './types';
import { Field, StatusMessage, Toggle, inputClass } from './ui';

export interface ProviderFormValues {
  name: string;
  displayName: string;
  type: string;
  apiUrl: string;
  model: string;
  apiKey: string;
  priority: number;
  isEnabled: boolean;
  logoUrl?: string;
}

const NAME_PATTERN = /^[a-z0-9][a-z0-9_-]{1,48}[a-z0-9]$/;

export function initialProviderValues(provider: AdminProvider | null): ProviderFormValues {
  return {
    name: provider?.name ?? '',
    displayName: provider?.displayName ?? '',
    type: provider?.type ?? 'openai-compatible',
    apiUrl: provider?.apiUrl ?? '',
    model: provider?.model ?? '',
    apiKey: '',
    priority: provider?.priority ?? 100,
    // A new provider defaults to disabled until an API key is configured.
    isEnabled: provider ? provider.isEnabled : false,
    logoUrl: provider?.logoUrl ?? '',
  };
}

export function ProviderFormModal({
  open,
  provider,
  busy,
  error,
  onClose,
  onSubmit,
}: {
  open: boolean;
  provider: AdminProvider | null;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onSubmit: (values: ProviderFormValues) => void;
}) {
  const [values, setValues] = useState<ProviderFormValues>(() => initialProviderValues(provider));
  const [localError, setLocalError] = useState<string | null>(null);

  const update = <K extends keyof ProviderFormValues>(key: K, value: ProviderFormValues[K]) => {
    setValues((prev) => ({ ...prev, [key]: value }));
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    setLocalError(null);

    const name = values.name.trim().toLowerCase();
    if (!NAME_PATTERN.test(name)) {
      setLocalError('The name must be 3 to 50 lowercase letters, digits, dashes or underscores.');
      return;
    }
    if (!values.displayName.trim()) {
      setLocalError('A display name is required.');
      return;
    }
    if (!values.model.trim()) {
      setLocalError('A default model is required.');
      return;
    }
    const apiUrl = values.apiUrl.trim();
    if (apiUrl && !/^https?:\/\//i.test(apiUrl)) {
      setLocalError('The API URL must start with http:// or https://');
      return;
    }
    if (!Number.isFinite(values.priority) || values.priority < 0) {
      setLocalError('The priority must be a number of zero or more.');
      return;
    }

    const hasKey = values.apiKey.trim().length > 0 || (provider !== null && Boolean(provider?.hasApiKey));
    if (values.isEnabled && !hasKey) {
      setLocalError(
        'An API key is required to enable this provider. Please enter an API key, or disable the provider to save without one.'
      );
      return;
    }

    onSubmit({
      ...values,
      name,
      displayName: values.displayName.trim(),
      apiUrl,
      model: values.model.trim(),
      priority: Math.trunc(values.priority),
      logoUrl: values.logoUrl?.trim() || undefined,
    });
  };

  const editing = provider !== null;

  return (
    <Modal
      open={open}
      title={editing ? `Edit ${provider.displayName}` : 'Add provider'}
      description={
        editing
          ? 'Lower priority numbers are tried first. Leave the API key empty to keep the stored key.'
          : 'The provider is added to the registry and can be given a key straight after.'
      }
      onClose={onClose}
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border px-3.5 py-2 text-sm font-medium transition-colors hover:bg-[var(--accent-subtle)]"
            style={{ borderColor: 'var(--border-color)', color: 'var(--text-secondary)' }}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={busy}
            className="rounded-lg px-4 py-2 text-sm font-medium transition-all duration-200 hover:brightness-110 disabled:opacity-60"
            style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
          >
            {busy ? 'Saving...' : editing ? 'Save changes' : 'Add provider'}
          </button>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {localError || error ? (
          <StatusMessage tone="error">{localError ?? error}</StatusMessage>
        ) : null}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Name" htmlFor="provider-name" hint="Lowercase slug used in the registry.">
            <input
              id="provider-name"
              name="name"
              type="text"
              autoComplete="off"
              spellCheck={false}
              className={`${inputClass} font-mono`}
              value={values.name}
              onChange={(e) => update('name', e.target.value)}
              placeholder="groq"
            />
          </Field>

          <Field label="Display name" htmlFor="provider-display-name">
            <input
              id="provider-display-name"
              name="displayName"
              type="text"
              autoComplete="off"
              className={inputClass}
              value={values.displayName}
              onChange={(e) => update('displayName', e.target.value)}
              placeholder="Groq"
            />
          </Field>
        </div>

        <Field label="Type" htmlFor="provider-type">
          <select
            id="provider-type"
            name="type"
            className={inputClass}
            value={values.type}
            onChange={(e) => update('type', e.target.value)}
          >
            <option value="openai-compatible">openai-compatible</option>
            <option value="vercel-gateway">vercel-gateway</option>
          </select>
        </Field>

        <Field
          label="Base URL"
          htmlFor="provider-api-url"
          hint="The provider's base URL, ending at the version. The chat and models endpoints are built from it."
        >
          <input
            id="provider-api-url"
            name="apiUrl"
            type="url"
            autoComplete="off"
            spellCheck={false}
            className={`${inputClass} font-mono text-xs`}
            value={values.apiUrl}
            onChange={(e) => update('apiUrl', e.target.value)}
            placeholder="https://api.groq.com/openai/v1"
          />
        </Field>

        <Field
          label="Logo URL"
          htmlFor="provider-logo-url"
          hint="Optional custom image URL. If left empty, Aether automatically looks up the icon from the LobeHub library or domain favicon."
        >
          <div className="flex items-center gap-3">
            <ProviderMark
              name={values.name}
              displayName={values.displayName}
              apiUrl={values.apiUrl}
              logoUrl={values.logoUrl}
              size={36}
            />
            <input
              id="provider-logo-url"
              name="logoUrl"
              type="url"
              autoComplete="off"
              spellCheck={false}
              className={`${inputClass} font-mono text-xs flex-1`}
              value={values.logoUrl ?? ''}
              onChange={(e) => update('logoUrl', e.target.value)}
              placeholder="https://.../logo.svg"
            />
          </div>
        </Field>

        <Field
          label="Default model"
          htmlFor="provider-model"
          hint="The fallback for this backend. A published model carries its own upstream model, so this is only used if one does not."
        >
          <input
            id="provider-model"
            name="model"
            type="text"
            autoComplete="off"
            spellCheck={false}
            className={`${inputClass} font-mono text-xs`}
            value={values.model}
            onChange={(e) => update('model', e.target.value)}
            placeholder="llama-3.3-70b-versatile"
          />
        </Field>

        <Field
          label="API key"
          htmlFor="provider-api-key"
          hint={
            editing && provider.hasApiKey
              ? 'A key is stored on the server. Leave this blank to keep the current key.'
              : 'Stored on the server and never sent back to the browser.'
          }
        >
          <input
            id="provider-api-key"
            name="apiKey"
            type="password"
            autoComplete="off"
            spellCheck={false}
            className={`${inputClass} font-mono text-xs`}
            value={values.apiKey}
            onChange={(e) => update('apiKey', e.target.value)}
            placeholder={
              editing && provider.hasApiKey
                ? 'Leave blank to keep the current key'
                : 'Paste the provider API key'
            }
          />
        </Field>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
          <Field
            label="Priority"
            htmlFor="provider-priority"
            hint="Lower numbers win the models they share with other providers."
          >
            <input
              id="provider-priority"
              name="priority"
              type="number"
              min={0}
              step={1}
              className={`${inputClass} font-mono`}
              value={values.priority}
              onChange={(e) => update('priority', Number.parseInt(e.target.value, 10))}
            />
          </Field>

          <div className="flex flex-col gap-1 pb-2">
            <div className="flex items-center gap-3">
              <Toggle
                checked={values.isEnabled}
                onChange={() => update('isEnabled', !values.isEnabled)}
                label="Provider enabled"
              />
              <span className="text-sm font-medium">Enabled</span>
            </div>
            {!values.apiKey.trim() && !(editing && provider?.hasApiKey) ? (
              <span className="text-[11px]" style={{ color: 'var(--amber-400, #f59e0b)' }}>
                API key required to enable
              </span>
            ) : null}
          </div>
        </div>
      </form>
    </Modal>
  );
}
