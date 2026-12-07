/**
 * The widget's only stylesheet, applied inside the shadow root. The host page's selectors cannot
 * reach shadow content, and ours cannot leak out. Colours and fonts are set explicitly on
 * `.root` because inherited properties (color, font) would otherwise flow in from the host
 * element. Directional values use logical properties: `.root[dir]` follows the page direction
 * (bubble at the bottom end corner — left on RTL pages); the panel follows the UI language.
 */
export const WIDGET_CSS = `
:host { all: initial; }
.root {
  --db-accent: #4F46E5;
  --db-text: #111827;
  --db-muted: #6B7280;
  --db-border: #E5E7EB;
  --db-surface: #F3F4F6;
  position: fixed;
  inset-block-end: 20px;
  inset-inline-end: 20px;
  z-index: 2147483000;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 12px;
  color: var(--db-text);
  font: 400 14px/1.5 "DocuBot Inter", "DocuBot Plex Arabic", system-ui, -apple-system, "Segoe UI", Tahoma, sans-serif;
  -webkit-font-smoothing: antialiased;
}
*, *::before, *::after { box-sizing: border-box; }
button, input { font: inherit; color: inherit; }
button { cursor: pointer; }
:focus-visible { outline: 2px solid var(--db-accent); outline-offset: 2px; }
.sr-only {
  position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0;
  overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0;
}
.bubble {
  width: 60px; height: 60px; border: 0; border-radius: 50%;
  background: var(--db-accent); color: #fff;
  display: grid; place-items: center;
  box-shadow: 0 8px 24px rgb(17 24 39 / 0.25);
  transition: transform 0.15s ease;
}
.bubble:hover { transform: scale(1.05); }
.bubble svg { width: 26px; height: 26px; }
.panel {
  width: 360px; height: 520px; max-height: calc(100vh - 110px);
  display: flex; flex-direction: column; overflow: hidden;
  background: #fff; border-radius: 16px;
  box-shadow: 0 16px 48px rgb(17 24 39 / 0.22);
  animation: db-in 0.18s ease-out;
}
.panel[hidden] { display: none; }
@keyframes db-in { from { opacity: 0; transform: translateY(8px); } }
.header {
  display: flex; align-items: center; gap: 12px;
  padding-block: 12px; padding-inline: 16px 12px;
  background: var(--db-accent); color: #fff;
}
.titles { flex: 1; min-width: 0; }
.title { margin: 0; font-size: 15px; font-weight: 600; line-height: 1.3; }
.subtitle { margin: 0; font-size: 12px; }
.close {
  width: 32px; height: 32px; border: 0; border-radius: 8px;
  display: grid; place-items: center;
  background: rgb(255 255 255 / 0.18); color: #fff;
}
.close svg { width: 16px; height: 16px; }
.messages {
  flex: 1; overflow-y: auto; padding: 16px;
  display: flex; flex-direction: column; gap: 10px;
}
.messages > :first-child { margin-block-start: auto; }
.msg {
  max-width: 85%; padding: 10px 12px; border-radius: 14px;
  white-space: pre-wrap; overflow-wrap: anywhere;
}
.msg.bot { align-self: flex-start; background: var(--db-surface); border-end-start-radius: 4px; }
.msg.user { align-self: flex-end; background: var(--db-accent); color: #fff; border-end-end-radius: 4px; }
.msg.error { background: #FEF2F2; color: #991B1B; }
.meta { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-block-start: 6px; font-size: 12px; color: var(--db-muted); }
.sources { flex-basis: 100%; }
.rate {
  min-width: 32px; height: 28px; border: 1px solid var(--db-border); border-radius: 8px;
  background: #fff; font-size: 14px; line-height: 1;
}
.rate[aria-pressed="true"] { border-color: var(--db-accent); background: #EEF2FF; }
.retry {
  margin-block-start: 6px; padding: 4px 10px; border: 1px solid currentColor;
  border-radius: 8px; background: transparent;
}
.lead { display: flex; flex-direction: column; gap: 6px; margin-block-start: 8px; white-space: normal; }
.lead label { font-size: 12px; color: var(--db-muted); }
.lead-input {
  width: 100%; height: 40px; padding: 0 12px;
  border: 1px solid var(--db-border); border-radius: 10px; background: #fff; text-align: start;
}
.lead-input:focus { border-color: var(--db-accent); outline: none; box-shadow: 0 0 0 2px rgb(79 70 229 / 0.25); }
.lead-input[aria-invalid="true"] { border-color: #DC2626; }
.lead-error { margin: 0; font-size: 12px; color: #B91C1C; }
.lead-error[hidden] { display: none; }
.lead-send {
  height: 40px; border: 0; border-radius: 10px;
  background: var(--db-accent); color: #fff; font-weight: 600;
}
.lead-send:disabled { opacity: 0.6; cursor: default; }
.lead-done { margin: 8px 0 0; font-weight: 600; white-space: normal; }
.chips { display: flex; flex-wrap: wrap; gap: 8px; padding: 0 16px 12px; }
.chips[hidden] { display: none; }
.chip {
  min-height: 32px; padding: 4px 12px; border-radius: 999px;
  border: 1px solid var(--db-accent); background: #fff; color: var(--db-text); font-size: 13px;
}
.chip:hover { background: #EEF2FF; }
.composer { display: flex; gap: 8px; padding: 10px 12px; border-block-start: 1px solid var(--db-border); }
.input {
  flex: 1; min-width: 0; height: 44px; padding: 0 12px;
  border: 1px solid var(--db-border); border-radius: 10px; background: #fff;
}
.input:focus { border-color: var(--db-accent); outline: none; box-shadow: 0 0 0 2px rgb(79 70 229 / 0.25); }
.send {
  width: 44px; height: 44px; border: 0; border-radius: 10px;
  display: grid; place-items: center; background: var(--db-accent); color: #fff;
}
.send:disabled { opacity: 0.6; cursor: default; }
.send svg { width: 18px; height: 18px; }
[dir="rtl"] .send svg { transform: scaleX(-1); }
.footer { padding: 0 0 8px; text-align: center; font-size: 11px; color: var(--db-muted); }
@media (max-width: 479px) {
  .root.open { inset: 0; gap: 0; }
  .root.open .bubble { display: none; }
  .panel { width: 100vw; height: 100%; max-height: none; border-radius: 0; }
}
@media (prefers-reduced-motion: reduce) {
  .panel { animation: none; }
  .bubble { transition: none; }
  .bubble:hover { transform: none; }
}
`;
