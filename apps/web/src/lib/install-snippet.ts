/** Escapes a value for a double-quoted HTML attribute. */
function escapeAttribute(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

/**
 * The one-line embed code an owner pastes into their site. `origin` is where this web app is
 * served (it hosts `/widget.js`), so the snippet follows the deployment instead of a hard-coded
 * host. The result is only ever rendered as text; it is never assigned to `innerHTML`.
 */
export function buildEmbedSnippet(origin: string, publicKey: string): string {
  const src = `${origin.replace(/\/+$/, '')}/widget.js`;
  return `<script src="${escapeAttribute(src)}" data-bot="${escapeAttribute(publicKey)}" async></script>`;
}
