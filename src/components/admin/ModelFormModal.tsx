'use client';

import React, { useState } from 'react';
import { Modal } from './Modal';
import type { AdminModel, AdminProviderOption } from './types';
import { Field, StatusMessage, Toggle, inputClass } from './ui';

/**
 * The add/edit model form.
 *
 * The published id is fixed once a model exists, because callers have it in
 * their code. Everything else can be changed at any time.
 */

export interface ModelFormValues {
  slug: string;
  displayName: string;
  description: string;
  providerId: string;
  upstreamModel: string;
  tier: string;
  capabilities: string[];
  contextWindow: number;
  maxOutputTokens: number;
  inputPricePerMillion: number;
  outputPricePerMillion: number;
  isFree: boolean;
  isEnabled: boolean;
  isAutoSelectable: boolean;
  sortOrder: number;
}

export const MODEL_TIERS = ['fast', 'balanced', 'quality', 'vision', 'reasoning'];
export const MODEL_CAPABILITIES = [
  'chat',
  'vision',
  'tools',
  'reasoning',
  'image',
  'speech',
  'transcription',
  'video',
];

const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{1,62}[a-z0-9]$/;

export function initialModelValues(
  model: AdminModel | null,
  providers: AdminProviderOption[]
): ModelFormValues {
  const capabilities = (model?.capabilities || '')
    .split(',')
    .map((c) => c.trim())
    .filter(Boolean);

  return {
    slug: model?.slug ?? '',
    displayName: model?.displayName ?? '',
    description: model?.description ?? '',
    providerId: model?.providerId ?? providers[0]?.id ?? '',
    upstreamModel: model?.upstreamModel ?? '',
    tier: model?.tier ?? 'balanced',
    capabilities: capabilities.length > 0 ? capabilities : ['chat'],
    contextWindow: model?.contextWindow ?? 128000,
    maxOutputTokens: model?.maxOutputTokens ?? 4096,
    inputPricePerMillion: model?.inputPricePerMillion ?? 0,
    outputPricePerMillion: model?.outputPricePerMillion ?? 0,
    isFree: model?.isFree ?? true,
    isEnabled: model?.isEnabled ?? true,
    isAutoSelectable: model?.isAutoSelectable ?? true,
    sortOrder: model?.sortOrder ?? 100,
  };
}

export function ModelFormModal({
  open,
  model,
  providers,
  busy,
  error,
  onClose,
  onSubmit,
}: {
  open: boolean;
  model: AdminModel | null;
  providers: AdminProviderOption[];
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onSubmit: (values: ModelFormValues) => void;
}) {
  const [values, setValues] = useState<ModelFormValues>(() =>
    initialModelValues(model, providers)
  );
  const [localError, setLocalError] = useState<string | null>(null);

  const update = <K extends keyof ModelFormValues>(key: K, value: ModelFormValues[K]) => {
    setValues((prev) => ({ ...prev, [key]: value }));
  };

  const toggleCapability = (capability: string) => {
    setValues((prev) => ({
      ...prev,
      capabilities: prev.capabilities.includes(capability)
        ? prev.capabilities.filter((c) => c !== capability)
        : [...prev.capabilities, capability],
    }));
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    setLocalError(null);

    const slug = values.slug.trim().toLowerCase();
    if (!model && !SLUG_PATTERN.test(slug)) {
      setLocalError('The published id must be 3 to 64 lowercase letters, digits or dashes.');
      return;
    }
    if (!values.displayName.trim()) {
      setLocalError('A display name is required.');
      return;
    }
    if (!values.providerId) {
      setLocalError('Choose the provider that serves this model.');
      return;
    }
    if (!values.upstreamModel.trim()) {
      setLocalError('The upstream model id is required.');
      return;
    }
    if (!Number.isFinite(values.contextWindow) || values.contextWindow <= 0) {
      setLocalError('The context window must be a number above zero.');
      return;
    }
    if (!Number.isFinite(values.maxOutputTokens) || values.maxOutputTokens <= 0) {
      setLocalError('The maximum output tokens must be a number above zero.');
      return;
    }
    if (
      !Number.isFinite(values.inputPricePerMillion) ||
      !Number.isFinite(values.outputPricePerMillion) ||
      values.inputPricePerMillion < 0 ||
      values.outputPricePerMillion < 0
    ) {
      setLocalError('The prices must be numbers of zero or more.');
      return;
    }
    if (!Number.isFinite(values.sortOrder)) {
      setLocalError('The sort order must be a valid integer.');
      return;
    }
    if (values.capabilities.length === 0) {
      setLocalError('Choose at least one capability.');
      return;
    }

    onSubmit({
      ...values,
      slug,
      displayName: values.displayName.trim(),
      description: values.description.trim(),
      upstreamModel: values.upstreamModel.trim(),
      contextWindow: Math.trunc(values.contextWindow),
      maxOutputTokens: Math.trunc(values.maxOutputTokens),
      inputPricePerMillion: values.inputPricePerMillion,
      outputPricePerMillion: values.outputPricePerMillion,
      sortOrder: Math.trunc(values.sortOrder),
    });
  };

  const editing = model !== null;

  return (
    <Modal
      open={open}
      title={editing ? `Edit ${model.displayName}` : 'Add model'}
      description={
        editing
          ? 'The published id cannot be changed once a model is live.'
          : 'The model is published under an id you choose.'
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
            className="rounded-lg px-4 py-2 text-sm font-medium transition-colors hover:opacity-90 disabled:opacity-60"
            style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
          >
            {busy ? 'Saving' : editing ? 'Save changes' : 'Add model'}
          </button>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {localError || error ? (
          <StatusMessage tone="error">{localError ?? error}</StatusMessage>
        ) : null}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field
            label="Published id"
            htmlFor="model-slug"
            hint={editing ? 'Fixed once the model is published.' : 'What callers send as the model.'}
          >
            <input
              id="model-slug"
              name="slug"
              type="text"
              autoComplete="off"
              spellCheck={false}
              disabled={editing}
              className={`${inputClass} font-mono`}
              value={values.slug}
              onChange={(e) => update('slug', e.target.value)}
              placeholder="aether-llama-3-3-70b"
            />
          </Field>

          <Field label="Display name" htmlFor="model-display-name">
            <input
              id="model-display-name"
              name="displayName"
              type="text"
              autoComplete="off"
              className={inputClass}
              value={values.displayName}
              onChange={(e) => update('displayName', e.target.value)}
              placeholder="Llama 3.3 70B"
            />
          </Field>
        </div>

        <Field label="Description" htmlFor="model-description">
          <textarea
            id="model-description"
            name="description"
            rows={2}
            className={`${inputClass} resize-y`}
            value={values.description}
            onChange={(e) => update('description', e.target.value)}
            placeholder="A short line about what this model is good at."
          />
        </Field>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Provider" htmlFor="model-provider">
            <select
              id="model-provider"
              name="providerId"
              className={inputClass}
              value={values.providerId}
              onChange={(e) => update('providerId', e.target.value)}
            >
              <option value="">Choose a provider</option>
              {providers.map((provider) => (
                <option key={provider.id} value={provider.id}>
                  {provider.displayName}
                  {provider.isEnabled ? '' : ' (disabled)'}
                </option>
              ))}
            </select>
          </Field>

          <Field label="Upstream model" htmlFor="model-upstream" hint="The id the provider knows.">
            <input
              id="model-upstream"
              name="upstreamModel"
              type="text"
              autoComplete="off"
              spellCheck={false}
              className={`${inputClass} font-mono text-xs`}
              value={values.upstreamModel}
              onChange={(e) => update('upstreamModel', e.target.value)}
              placeholder="meta-llama/llama-3.3-70b-instruct"
            />
          </Field>
        </div>

        <Field label="Tier" htmlFor="model-tier" hint="Tier drives automatic model selection.">
          <select
            id="model-tier"
            name="tier"
            className={inputClass}
            value={values.tier}
            onChange={(e) => update('tier', e.target.value)}
          >
            {MODEL_TIERS.map((tier) => (
              <option key={tier} value={tier}>
                {tier}
              </option>
            ))}
          </select>
        </Field>

        <fieldset>
          <legend className="text-[11px] font-medium mb-2 text-[var(--text-secondary)]">
            Capabilities
          </legend>
          <div className="flex flex-wrap gap-2">
            {MODEL_CAPABILITIES.map((capability) => {
              const checked = values.capabilities.includes(capability);
              return (
                <label
                  key={capability}
                  className="inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs cursor-pointer transition-colors"
                  style={{
                    borderColor: checked ? 'var(--accent)' : 'var(--border-color)',
                    background: checked ? 'var(--accent-subtle)' : 'transparent',
                    color: checked ? 'var(--accent)' : 'var(--text-secondary)',
                  }}
                >
                  <input
                    type="checkbox"
                    name="capabilities"
                    value={capability}
                    checked={checked}
                    onChange={() => toggleCapability(capability)}
                    className="accent-[var(--accent)]"
                  />
                  {capability}
                </label>
              );
            })}
          </div>
        </fieldset>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Context window" htmlFor="model-context">
            <input
              id="model-context"
              name="contextWindow"
              type="number"
              min={1}
              step={1000}
              className={`${inputClass} font-mono`}
              value={Number.isFinite(values.contextWindow) ? values.contextWindow : ''}
              onChange={(e) => update('contextWindow', Number.parseInt(e.target.value, 10))}
            />
          </Field>

          <Field label="Max output tokens" htmlFor="model-output">
            <input
              id="model-output"
              name="maxOutputTokens"
              type="number"
              min={1}
              step={256}
              className={`${inputClass} font-mono`}
              value={Number.isFinite(values.maxOutputTokens) ? values.maxOutputTokens : ''}
              onChange={(e) => update('maxOutputTokens', Number.parseInt(e.target.value, 10))}
            />
          </Field>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Input price per million" htmlFor="model-input-price">
            <input
              id="model-input-price"
              name="inputPricePerMillion"
              type="number"
              min={0}
              step={0.0001}
              className={`${inputClass} font-mono`}
              value={Number.isFinite(values.inputPricePerMillion) ? values.inputPricePerMillion : ''}
              onChange={(e) => update('inputPricePerMillion', Number.parseFloat(e.target.value))}
            />
          </Field>

          <Field label="Output price per million" htmlFor="model-output-price">
            <input
              id="model-output-price"
              name="outputPricePerMillion"
              type="number"
              min={0}
              step={0.0001}
              className={`${inputClass} font-mono`}
              value={Number.isFinite(values.outputPricePerMillion) ? values.outputPricePerMillion : ''}
              onChange={(e) => update('outputPricePerMillion', Number.parseFloat(e.target.value))}
            />
          </Field>
        </div>

        <Field label="Sort order" htmlFor="model-sort-order" hint="Lower numbers appear first.">
          <input
            id="model-sort-order"
            name="sortOrder"
            type="number"
            step={1}
            className={`${inputClass} font-mono`}
            value={Number.isFinite(values.sortOrder) ? values.sortOrder : ''}
            onChange={(e) => update('sortOrder', Number.parseInt(e.target.value, 10))}
          />
        </Field>

        <div className="flex flex-wrap gap-x-6 gap-y-3 pt-1">
          <div className="flex items-center gap-2.5">
            <Toggle
              checked={values.isEnabled}
              onChange={() => update('isEnabled', !values.isEnabled)}
              label="Model enabled"
            />
            <span className="text-sm">Enabled</span>
          </div>
          <div className="flex items-center gap-2.5">
            <Toggle
              checked={values.isAutoSelectable}
              onChange={() => update('isAutoSelectable', !values.isAutoSelectable)}
              label="Auto selectable"
            />
            <span className="text-sm">Auto selectable</span>
          </div>
          <div className="flex items-center gap-2.5">
            <Toggle
              checked={values.isFree}
              onChange={() => update('isFree', !values.isFree)}
              label="Free to use"
            />
            <span className="text-sm">Free to use</span>
          </div>
        </div>
      </form>
    </Modal>
  );
}
