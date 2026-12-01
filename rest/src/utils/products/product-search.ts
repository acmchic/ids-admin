const MAX_WORDS = 10;

// "%", "_" and "\" typed by the user are plain text, not LIKE wildcards.
const like = (value: string) => `%${value.replace(/[\\%_]/g, "\\$&")}%`;

// Accepts a pasted storefront link: https://.../products/<slug>/<catalog-color>
function slugFromUrl(text: string) {
  const slug = /\/products\/([^/?#\s]+)/.exec(text)?.[1];
  if (!slug) return text;
  try {
    return decodeURIComponent(slug);
  } catch {
    return slug;
  }
}

/**
 * SQL for the product search box. Every word must be in the name or the slug,
 * in any order. Products containing the exact phrase come first.
 */
export function buildProductSearch(input: string) {
  const text = slugFromUrl(input.trim()).slice(0, 200);
  const words = text.split(/\s+/).filter(Boolean).slice(0, MAX_WORDS);
  if (!words.length) return { where: "", whereParams: [], rank: "", rankParams: [] };

  const phrase = like(words.join(" "));
  return {
    where: words.map(() => " AND (name LIKE ? OR slug LIKE ?)").join(""),
    whereParams: words.flatMap((word) => [like(word), like(word)]),
    rank: "(name LIKE ? OR slug LIKE ?) DESC, ",
    rankParams: [phrase, phrase],
  };
}
