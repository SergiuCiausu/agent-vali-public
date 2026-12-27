import { ulid } from "ulid";

export type RecordId = string;
export type RunId = string;

export const newRecordId = (): RecordId => ulid();
export const newRunId = (): RunId => `run_${ulid()}`;

export const nowIso = (): string => new Date().toISOString();
