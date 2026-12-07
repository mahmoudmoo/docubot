/** One rendered chat message, kept per tab so the transcript survives page navigations. */
export interface StoredMessage {
  role: 'user' | 'assistant';
  text: string;
  messageId?: string;
  sources?: string[];
  feedback?: 'UP' | 'DOWN' | 'NONE';
  /** Set on the fallback answer that offered the email form (one per conversation). */
  lead?: { conversationId: string; sent: boolean };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Per-bot persistence on the host page. Storage can be unavailable (privacy modes, sandboxed
 * iframes, full quota), so every access is guarded and the widget then simply forgets.
 *
 * - `localStorage` `docubot:<key>:visitor`: the anonymous visitor id (random UUID, no PII). It
 *   is the visitor's only claim to their conversations, so it never leaves this origin except
 *   in our API requests.
 * - `sessionStorage` `docubot:<key>:conversation` / `:transcript`: the current conversation of
 *   this tab, so moving to another page of the site continues it.
 */
export class WidgetStorage {
  constructor(private readonly botKey: string) {}

  /** The visitor id, created on first use. */
  visitorId(): string {
    const key = this.key('visitor');
    const existing = read(localStorageOrNull(), key);
    if (existing !== null && UUID.test(existing)) {
      return existing;
    }
    const created = crypto.randomUUID();
    write(localStorageOrNull(), key, created);
    return created;
  }

  conversationId(): string | undefined {
    return read(sessionStorageOrNull(), this.key('conversation')) ?? undefined;
  }

  setConversationId(id: string | undefined): void {
    write(sessionStorageOrNull(), this.key('conversation'), id);
  }

  transcript(): StoredMessage[] {
    const raw = read(sessionStorageOrNull(), this.key('transcript'));
    if (raw === null) {
      return [];
    }
    try {
      const parsed = JSON.parse(raw) as unknown;
      return Array.isArray(parsed) ? parsed.filter(isStoredMessage) : [];
    } catch {
      return [];
    }
  }

  setTranscript(messages: readonly StoredMessage[]): void {
    write(sessionStorageOrNull(), this.key('transcript'), JSON.stringify(messages));
  }

  private key(name: string): string {
    return `docubot:${this.botKey}:${name}`;
  }
}

function isStoredMessage(value: unknown): value is StoredMessage {
  if (typeof value !== 'object' || value === null) return false;
  const { role, text, lead } = value as Partial<StoredMessage>;
  return (
    (role === 'user' || role === 'assistant') &&
    typeof text === 'string' &&
    (lead === undefined || typeof lead.conversationId === 'string')
  );
}

function localStorageOrNull(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function sessionStorageOrNull(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

function read(storage: Storage | null, key: string): string | null {
  try {
    return storage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function write(storage: Storage | null, key: string, value: string | undefined): void {
  try {
    if (value === undefined) {
      storage?.removeItem(key);
    } else {
      storage?.setItem(key, value);
    }
  } catch {
    // Quota or privacy mode: the widget keeps working without persistence.
  }
}
