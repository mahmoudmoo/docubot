// Throwaway file for the DOC-2 negative CI experiment: untested code must fail the unit job's coverage gate.
export function coverageGate(input: number): string {
  const doubled = input * 2;
  const tripled = input * 3;
  const sum = doubled + tripled;
  const label = sum > 10 ? 'big' : 'small';
  const parts: string[] = [];
  parts.push(label);
  parts.push(String(doubled));
  parts.push(String(tripled));
  parts.push(String(sum));
  const joined = parts.join('-');
  const upper = joined.toUpperCase();
  return upper;
}

export function coverageGateTwo(values: number[]): number {
  let total = 0;
  for (const value of values) {
    total += value;
  }
  const average = values.length > 0 ? total / values.length : 0;
  return average;
}
