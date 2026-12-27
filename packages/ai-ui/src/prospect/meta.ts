import type { ProspectMeta } from "./meta-type";
import { META as LEADS } from "./leads";
import { META as ACTIONS } from "./actions";
import { META as LISTS } from "./lists";
import { META as VALI } from "./vali";

/** The prospecting tools' names in the chat, one file per tool file (apps/web/src/lib/ai/tools/prospect). */
const ALL: ProspectMeta[] = [LEADS, ACTIONS, LISTS, VALI];
const merge = (k: keyof ProspectMeta): Record<string, string> => Object.assign({}, ...ALL.map((m) => m[k]));

export const PROSPECT_RUNNING = merge("running");
export const PROSPECT_STEPS = merge("steps");
export const PROSPECT_TITLES = merge("titles");
