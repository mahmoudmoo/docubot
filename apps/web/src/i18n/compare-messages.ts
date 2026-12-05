export interface Messages {
  [key: string]: string | Messages;
}

/** Flattens nested messages into dotted key paths, e.g. `common.save`. */
export function flattenKeys(messages: Messages, prefix = ''): string[] {
  return Object.entries(messages).flatMap(([key, value]) => {
    const path = prefix ? `${prefix}.${key}` : key;
    return typeof value === 'string' ? [path] : flattenKeys(value, path);
  });
}

export interface MessageDiff {
  /** Keys present in the reference language but missing from the other. */
  missing: string[];
  /** Keys present in the other language but missing from the reference. */
  extra: string[];
}

/** Compares the key sets of two languages; both lists empty means they are in sync. */
export function compareMessages(reference: Messages, other: Messages): MessageDiff {
  const referenceKeys = new Set(flattenKeys(reference));
  const otherKeys = new Set(flattenKeys(other));
  return {
    missing: [...referenceKeys].filter((key) => !otherKeys.has(key)).sort(),
    extra: [...otherKeys].filter((key) => !referenceKeys.has(key)).sort(),
  };
}
