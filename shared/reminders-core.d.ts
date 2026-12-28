export class BadInput extends Error {}
export const TZ: string, PRIORITIES: string[], STATES: string[], DEFAULT_PING: Record<string, string>, LEVEL: Record<string, string>;
export type Reminder = {
  id: string; text: string; when: string; priority: "low" | "normal" | "high" | "critical"; context: string; notes: string;
  ping: string; escalate: { after: string; ping: string } | null; repeat: string | null; state: "open" | "snoozed" | "done" | "dropped";
  also?: string[]; snoozed_until: string | null; closed_at: string | null; key: string | null; created_by: string; created_at: string; updated_at: string;
  log: { at: string; by: string; what: string }[];
};
export type Shown = Reminder & { when_central: string; overdue: boolean; last_ping: string | null; next_ping: string | null; next_ping_central: string | null };
export function parseWhen(v: unknown, now: number): number;
export function wall(ms: number): { y: number; m: number; d: number; min: number; s: number; wd: number };
export function fromWall(y: number, m: number, d: number, min: number): number;
export function create(input: any, o: { now: number; by: string; id: string }): Reminder;
export function change(r: Reminder, input: any, o: { now: number; by: string }): Reminder;
export function nextPing(r: Reminder, last: number | null): number | null;
export function nextOccurrence(r: Reminder, after: number): number | null;
export function sameWords(a: string, b: string): boolean;
export function alike(a: Reminder, b: Reminder, now: number): boolean;
export function twinOf(r: Reminder, list: Reminder[], now: number): { r: Reminder; same: boolean } | null;
export function merge(r: Reminder, into: Reminder, o: { now: number; by: string }): Reminder;
export function view(r: Reminder, last: number | null, now: number): Shown;
export function messages(due: Reminder[], open: number, origin: string, now: number): any[];
export function say(ms: number): string;
export const MARK: Record<string, string>;
