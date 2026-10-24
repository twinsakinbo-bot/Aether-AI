/**
 * Writes the maker logos into the public folder.
 *
 * The logos come from four places, in order of how good they look:
 *
 *   1. The icon packages in the repository, which hold clean single colour
 *      shapes for the AI companies.
 *   2. The online brand libraries, for the companies they do not cover.
 *   3. The company's own site, which often has an SVG favicon.
 *   4. The favicon service, which has something for everything.
 *
 * They are served as files rather than bundled into the page, because a
 * catalogue page loads a lot of them and a hundred kilobytes of path data in
 * the script is a hundred kilobytes every visitor downloads.
 *
 * The result is written as a manifest the page imports, so it knows which
 * logos are shapes and which are pictures.
 *
 * Run with: node scripts/generate-vendor-logos.mjs
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const lobeDir = join(root, 'node_modules', '@lobehub', 'icons', 'es');
const outDir = join(root, 'public', 'vendors');

/**
 * Every maker the catalogue can produce, with where to look for its logo.
 *
 * `local` is a folder in the icon package. `cdn` is a brand library. `site`
 * is the company's own domain, which is tried for an SVG favicon and then
 * for a picture.
 *
 * A maker with no entry here and no logo gets a monogram, which is better
 * than the wrong logo. The list is meant to grow: when a new provider is
 * added and its models carry a maker nobody has a picture for, that maker
 * gets a line here and a picture the next time the generator runs.
 */
const MAKERS = {
  OpenAI: { local: 'OpenAI' },
  Anthropic: { local: 'Anthropic' },
  Google: { local: 'Google' },
  Gemini: { local: 'Gemini' },
  Meta: { local: 'Meta' },
  Mistral: { local: 'Mistral' },
  DeepSeek: { local: 'DeepSeek' },
  Grok: { local: 'Grok' },
  Qwen: { local: 'Qwen' },
  Cohere: { local: 'Cohere' },
  Nvidia: { local: 'Nvidia', cdn: ['nvidia'] },
  Microsoft: { local: 'Microsoft' },
  Moonshot: { local: 'Moonshot' },
  Kimi: { local: 'Kimi' },
  Minimax: { local: 'Minimax' },
  ByteDance: { local: 'ByteDance' },
  Doubao: { local: 'Doubao' },
  Yuanbao: { local: 'Yuanbao' },
  Baidu: { local: 'Baidu' },
  Tencent: { local: 'Tencent' },
  Hunyuan: { local: 'Hunyuan' },
  Alibaba: { local: 'Alibaba' },
  Ai21: { local: 'Ai21' },
  HuggingFace: { local: 'HuggingFace' },
  Perplexity: { local: 'Perplexity' },
  Recraft: { local: 'Recraft' },
  Ideogram: { local: 'Ideogram' },
  Stability: { local: 'Stability' },
  NousResearch: { local: 'NousResearch' },
  Inflection: { local: 'Inflection' },
  Arcee: { local: 'Arcee' },
  Zhipu: { local: 'Zhipu' },
  Stepfun: { local: 'Stepfun' },
  IBM: { local: 'IBM' },
  Liquid: { local: 'Liquid' },
  Venice: { local: 'Venice' },
  GiteeAI: { local: 'GiteeAI' },
  Upstage: { local: 'Upstage' },
  TII: { local: 'TII' },
  Fal: { local: 'Fal' },
  Sakana: { local: 'Sakana' },
  KwaiKAT: { local: 'KwaiKAT' },
  XiaomiMiMo: { local: 'XiaomiMiMo' },
  Ollama: { local: 'Ollama' },
  Amazon: { cdn: ['amazon-com'], site: 'amazon.com' },
  Meituan: { cdn: ['meituan'], site: 'meituan.com' },
  Poolside: { local: 'Poolside', site: 'poolside.ai' },
  Fireworks: { local: 'Fireworks', site: 'fireworks.ai' },
  Morph: { local: 'Morph', site: 'morphllm.com' },
  Inception: { local: 'Inception', site: 'inceptionai.ai' },
  SenseNova: { local: 'Sensenova', site: 'sensecore.cn' },
  QuiverAI: { site: 'quiverai.com' },
  Callstack: { site: 'callstack.com' },
  'Thinking Machines': { site: 'thinkingmachines.ai' },
  Reflection: { site: 'reflection.ai' },
  ScaleDown: { site: 'scaledown.ai' },
  Stealth: { cdn: ['stealth'], site: 'stealth.ai' },
  Mixedbread: { site: 'mixedbread.ai' },
  'Inference Net': { site: 'inference.net' },
  Elorian: { site: 'elorian.ai' },
  Interfaze: { site: 'interfaze.ai' },
  Writer: { site: 'writer.com' },
  Snowflake: { cdn: ['snowflake'], site: 'snowflake.com' },
  Databricks: { cdn: ['databricks'], site: 'databricks.com' },
  Adept: { site: 'adept.ai' },
  'AI Singapore': { site: 'aisingapore.org' },
  BigCode: { cdn: ['bigcode'], site: 'bigcode-project.org' },
  Zyphra: { site: 'zyphra.com' },
  '01.AI': { site: '01.ai' },
};

/** The brand libraries, as name and address. */
const CDN_SOURCES = [
  (slug) => `https://cdn.simpleicons.org/${slug}`,
  (slug) => `https://cdn.worldvectorlogo.com/logos/${slug}.svg`,
];

/**
 * Pulls the path data out of a compiled icon.
 *
 * The compiled component holds the shape as a `d` attribute on a path
 * element, and the view box as a `viewBox` attribute.
 */
function readLocalIcon(name) {
  const file = join(lobeDir, name, 'components', 'Mono.mjs');
  if (!existsSync(file)) return null;

  const source = readFileSync(file, 'utf8');
  const viewBox = source.match(/viewBox:\s*"([^"]+)"/);
  if (!viewBox) return null;

  const paths = [...source.matchAll(/d:\s*"([^"]+)"/g)].map((m) => m[1]);
  if (paths.length === 0) return null;

  const body = paths
    .map((d) => `  <path d="${d}" fill="currentColor" fill-rule="evenodd"/>`)
    .join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox[1]}" width="24" height="24" fill="currentColor" fill-rule="evenodd">\n${body}\n</svg>\n`;
}

/** The icon a site asks for, when it is a shape rather than a picture. */
async function siteSvg(domain) {
  try {
    const res = await fetch(`https://${domain}`, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; AetherLogoBot/1.0)' },
      redirect: 'follow',
    });
    if (!res.ok) return null;
    const html = await res.text();

    const links = [...html.matchAll(/<link[^>]+rel=["'][^"']*icon[^"']*["'][^>]*>/gi)].map(
      (m) => m[0]
    );
    const hrefs = links
      .map((tag) => tag.match(/href=["']([^"']+)["']/i)?.[1])
      .filter(Boolean);

    // A picture is a picture. The shape is only worth taking when it is one.
    for (const href of hrefs) {
      if (!/\.svg(\?|$)/i.test(href)) continue;
      const url = new URL(href, `https://${domain}`).toString();
      const svg = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; AetherLogoBot/1.0)' },
      });
      if (!svg.ok) continue;
      const body = await svg.text();
      if (body.includes('<svg')) return body;
    }
    return null;
  } catch {
    return null;
  }
}

/** The site's own picture, from the favicon service. */
async function favicon(domain) {
  try {
    const res = await fetch(
      `https://www.google.com/s2/favicons?domain=${domain}&sz=256`,
      { redirect: 'follow' }
    );
    if (!res.ok) return null;
    const type = res.headers.get('content-type') || '';
    if (!type.startsWith('image/')) return null;
    return Buffer.from(await res.arrayBuffer());
  } catch {
    return null;
  }
}

async function main() {
  mkdirSync(outDir, { recursive: true });

  const manifest = {};
  const missing = [];

  for (const [maker, source] of Object.entries(MAKERS)) {
    const file = `${maker.replace(/[^\w.-]/g, '-')}`;

    // 1. The icon package.
    if (source.local) {
      const svg = readLocalIcon(source.local);
      if (svg) {
        writeFileSync(join(outDir, `${file}.svg`), svg, 'utf8');
        manifest[maker] = { file: `${file}.svg`, type: 'svg' };
        continue;
      }
    }

    // 2. The brand libraries.
    let done = false;
    for (const slug of source.cdn || []) {
      for (const build of CDN_SOURCES) {
        const url = build(slug);
        try {
          const res = await fetch(url, { redirect: 'follow' });
          if (!res.ok) continue;
          const body = await res.text();
          if (!body.includes('<svg')) continue;
          writeFileSync(join(outDir, `${file}.svg`), body, 'utf8');
          manifest[maker] = { file: `${file}.svg`, type: 'svg' };
          done = true;
          break;
        } catch {
          // A missing library is not a reason to stop.
        }
      }
      if (done) break;
    }
    if (done) continue;

    // 2b. A shape from elsewhere, for the makers whose own site is out of
    //     reach.
    if (source.svg) {
      try {
        const res = await fetch(source.svg, { redirect: 'follow' });
        const body = res.ok ? await res.text() : '';
        if (body.includes('<svg')) {
          writeFileSync(join(outDir, `${file}.svg`), body, 'utf8');
          manifest[maker] = { file: `${file}.svg`, type: 'svg' };
          continue;
        }
      } catch {
        // Fall through to the site.
      }
    }

    if (!source.site) {
      missing.push(maker);
      continue;
    }

    // 3. The company's own shape.
    const own = await siteSvg(source.site);
    if (own) {
      writeFileSync(join(outDir, `${file}.svg`), own, 'utf8');
      manifest[maker] = { file: `${file}.svg`, type: 'svg' };
      continue;
    }

    // 4. The site's own picture.
    const picture = await favicon(source.site);
    if (picture) {
      writeFileSync(join(outDir, `${file}.png`), picture);
      manifest[maker] = { file: `${file}.png`, type: 'png' };
      continue;
    }

    missing.push(maker);
  }

  console.log(`${Object.keys(manifest).length} logos written to public/vendors`);
  if (missing.length) console.log(`no logo found for: ${missing.join(', ')}`);

  // The page imports the manifest, so it knows which logos are shapes and
  // which are pictures.
  const ts = `/**
 * The maker logos, and where each one lives.
 *
 * Written by \`scripts/generate-vendor-logos.mjs\`. Do not edit by hand.
 */
export interface VendorLogo {
  /** The file name in the public folder. */
  file: string;
  /** A shape is drawn with a mask, a picture is drawn as an image. */
  type: 'svg' | 'png';
}

export const VENDOR_LOGOS: Record<string, VendorLogo> = ${JSON.stringify(
    manifest,
    null,
    2
  )};
`;
  writeFileSync(join(root, 'src', 'lib', 'gateway', 'vendor-logos.ts'), ts, 'utf8');
  console.log('manifest written to src/lib/gateway/vendor-logos.ts');
}

main();
