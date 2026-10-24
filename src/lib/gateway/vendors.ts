/**
 * The makers of models, and the marks that stand for them.
 *
 * The maker is public knowledge. Which backend serves a model is not, and
 * nothing here names a backend: these are the companies whose names are on
 * the models themselves.
 */

/**
 * The initials shown on a mark when there is no logo for the maker.
 *
 * Two letters read better than one, and they are taken from the words in the
 * name rather than from its first two characters.
 */
export function vendorInitials(vendor: string): string {
  const words = vendor
    .replace(/[^\p{L}\p{N} ]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);

  if (words.length === 0) return '?';
  if (words.length === 1) {
    const word = words[0];
    // A name like "xAI" is two letters already.
    return word.length <= 2 ? word.toUpperCase() : word.slice(0, 2).toUpperCase();
  }
  return (words[0][0] + words[1][0]).toUpperCase();
}

/**
 * A stable colour per maker, so the grid reads as a set of families.
 *
 * The same maker is the same colour on every card and in every page.
 */
export function vendorHue(vendor: string): number {
  let hash = 0;
  const name = vendor.toLowerCase();
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return hash % 360;
}
