/** UTC ISO-8601 timestamp, for example `2026-11-30T14:03:22.123Z`. */
export type Timestamp = string;

/**
 * Format an explicit instant. The caller supplies the clock value, so this
 * helper never reads the system clock and stays trivially testable.
 */
export function toIsoTimestamp(now: Date): Timestamp {
  return now.toISOString();
}
