let counter = 0;

/** Monotonic number for unique test values (emails, names) within one test file. */
export function nextSequence(): number {
  counter += 1;
  return counter;
}
