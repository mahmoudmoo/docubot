import { afterEach, describe, expect, it, vi } from 'vitest';

import { HOST_ATTRIBUTE, init, type WidgetInstance } from './index';

describe('init', () => {
  let instance: WidgetInstance | undefined;

  afterEach(() => {
    instance?.destroy();
    instance = undefined;
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  it('mounts a host element with a closed shadow root on document.body', () => {
    const attachShadow = vi.spyOn(HTMLElement.prototype, 'attachShadow');

    instance = init({ botKey: 'bot_123' });

    expect(document.body.querySelector(`[${HOST_ATTRIBUTE}]`)).toBe(instance.host);
    expect(attachShadow).toHaveBeenCalledWith({ mode: 'closed' });
    // A closed root is not reachable from the host page.
    expect(instance.host.shadowRoot).toBeNull();
  });

  it('mounts into a custom container', () => {
    const container = document.createElement('section');
    document.body.append(container);

    instance = init({ botKey: 'bot_123', container });

    expect(container.contains(instance.host)).toBe(true);
  });

  it('returns the existing instance when called twice', () => {
    instance = init({ botKey: 'bot_123' });

    expect(init({ botKey: 'bot_123' })).toBe(instance);
    expect(document.querySelectorAll(`[${HOST_ATTRIBUTE}]`)).toHaveLength(1);
  });

  it.each([
    ['empty', ''],
    ['containing markup', '<img src=x onerror=alert(1)>'],
    ['too long', 'a'.repeat(129)],
  ])('throws for a botKey that is %s', (_label, botKey) => {
    expect(() => init({ botKey })).toThrow('valid botKey');
    expect(document.querySelector(`[${HOST_ATTRIBUTE}]`)).toBeNull();
  });

  it('destroy removes the widget and allows mounting again', () => {
    const first = init({ botKey: 'bot_123' });
    first.destroy();
    first.destroy();

    expect(document.querySelector(`[${HOST_ATTRIBUTE}]`)).toBeNull();

    instance = init({ botKey: 'bot_456' });
    expect(instance).not.toBe(first);
  });

  it('destroying a stale instance does not unregister the current one', () => {
    const first = init({ botKey: 'bot_123' });
    first.destroy();
    instance = init({ botKey: 'bot_456' });

    first.destroy();

    expect(init({ botKey: 'bot_456' })).toBe(instance);
  });
});
