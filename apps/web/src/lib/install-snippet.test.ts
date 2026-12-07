import { describe, expect, it } from 'vitest';

import { buildEmbedSnippet } from './install-snippet';

describe('buildEmbedSnippet', () => {
  it('builds the one-line script tag from the origin and the bot key', () => {
    expect(buildEmbedSnippet('https://docubot-web.vercel.app', 'bot_abc123')).toBe(
      '<script src="https://docubot-web.vercel.app/widget.js" data-bot="bot_abc123" async></script>',
    );
  });

  it('does not double the slash when the origin ends with one', () => {
    expect(buildEmbedSnippet('http://localhost:3000/', 'bot_x')).toContain(
      'src="http://localhost:3000/widget.js"',
    );
  });

  it('escapes attribute-breaking characters so the snippet cannot be injected into', () => {
    const snippet = buildEmbedSnippet('https://a.test', 'x" onload="alert(1)');
    expect(snippet).toContain('data-bot="x&quot; onload=&quot;alert(1)"');
    expect(snippet).not.toContain('" onload=');
  });
});
