'use client';

import React from 'react';

import { VENDOR_LOGOS } from '@/lib/gateway/vendor-logos';
import { vendorHue, vendorInitials } from '@/lib/gateway/vendors';

/**
 * The mark of the company that makes a model.
 *
 * The maker is public knowledge and is shown as a logo, because a page of
 * three hundred models is unreadable without it. Which backend serves a
 * model is not public, and no mark here names one: these are all model
 * makers.
 *
 * A maker with no logo gets a monogram in a colour of its own, so the grid
 * still reads as a set of families rather than a wall of grey.
 *
 * The logos are files in the public folder rather than markup in the page.
 * A shape is drawn with a mask so it takes the colour of the text around it,
 * which a file loaded as an image cannot do on its own.
 */

/**
 * The makers whose catalogue name and logo name differ.
 *
 * A maker with no entry here and no logo gets a monogram, which is better
 * than the wrong logo.
 */
const MAKER_ALIASES: Record<string, string> = {
  'xai': 'Grok',
  'z.ai': 'Zhipu',
  'deepmind': 'Google',
  'liquid ai': 'Liquid',
  'nous': 'NousResearch',
  'nousresearch': 'NousResearch',
  'ai21': 'Ai21',
  'hugging face': 'HuggingFace',
  'minimax': 'Minimax',
  'stepfun': 'Stepfun',
  'kwaivgi': 'KwaiKAT',
  'alibabacloud': 'Alibaba',
  'moonshotai': 'Moonshot',
  'bytedance': 'ByteDance',
  'tencent': 'Tencent',
  'xiaomi': 'XiaomiMiMo',
  'inclusionai': 'Ollama',
};

/** The logos, keyed by the name the catalogue gives. */
const LOGOS_BY_LOWER_NAME = new Map(
  Object.entries(VENDOR_LOGOS).map(([name, logo]) => [name.toLowerCase(), logo])
);

/** The logo for a maker, or null when there is not one. */
export function makerLogo(vendor: string): { file: string; type: 'svg' | 'png' } | null {
  const name = vendor.trim();
  const direct = LOGOS_BY_LOWER_NAME.get(name.toLowerCase());
  if (direct) return direct;

  const alias = MAKER_ALIASES[name.toLowerCase()];
  if (alias) {
    const viaAlias = LOGOS_BY_LOWER_NAME.get(alias.toLowerCase());
    if (viaAlias) return viaAlias;
  }

  return null;
}

export interface VendorMarkProps {
  /** The name of the company that makes the model. */
  vendor: string;
  /** The size of the mark in pixels. */
  size?: number;
  className?: string;
}

export function VendorMark({ vendor, size = 28, className = '' }: VendorMarkProps) {
  const logo = makerLogo(vendor);

  if (logo?.type === 'svg') {
    const url = `/vendors/${logo.file}`;
    return (
      <span
        className={`inline-block shrink-0 ${className}`}
        style={{
          width: size,
          height: size,
          backgroundColor: 'currentColor',
          WebkitMaskImage: `url("${url}")`,
          maskImage: `url("${url}")`,
          WebkitMaskSize: 'contain',
          maskSize: 'contain',
          WebkitMaskRepeat: 'no-repeat',
          maskRepeat: 'no-repeat',
          WebkitMaskPosition: 'center',
          maskPosition: 'center',
        }}
        role="img"
        aria-label={vendor}
      />
    );
  }

  if (logo?.type === 'png') {
    // A picture cannot be masked, so it sits on a light tile. Most of them
    // are a company's own favicon, drawn for a light background.
    const inset = Math.round(size * 0.78);
    return (
      <span
        className={`inline-flex items-center justify-center shrink-0 rounded-lg overflow-hidden ${className}`}
        style={{
          width: size,
          height: size,
          background: 'rgba(255, 255, 255, 0.92)',
        }}
        role="img"
        aria-label={vendor}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={`/vendors/${logo.file}`}
          alt=""
          width={inset}
          height={inset}
          style={{ objectFit: 'contain' }}
        />
      </span>
    );
  }

  const hue = vendorHue(vendor);
  return (
    <span
      className={`inline-flex items-center justify-center shrink-0 rounded-lg font-semibold ${className}`}
      style={{
        width: size,
        height: size,
        fontSize: Math.round(size * 0.38),
        background: `hsl(${hue} 62% 22%)`,
        color: `hsl(${hue} 80% 72%)`,
        boxShadow: `inset 0 0 0 1px hsl(${hue} 60% 40% / 0.35)`,
      }}
      role="img"
      aria-label={vendor}
    >
      {vendorInitials(vendor)}
    </span>
  );
}
