// Throwaway file for the DOC-2 negative CI experiment: `no-debugger` must fail the lint job.
export function lintGate(): number {
  debugger;
  return 1;
}
