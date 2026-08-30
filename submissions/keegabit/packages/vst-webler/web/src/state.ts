import {
  WEBLER_PARAMETER_INDEX,
  WEBLER_PARAMETERS,
  type WeblerParameterId,
} from "../../contract/src/generated";
import type { SerializedWeblerState } from "./types.js";

export function defaultWeblerState(): SerializedWeblerState {
  return {
    schemaVersion: 1,
    parameters: Object.fromEntries(
      WEBLER_PARAMETERS.filter((parameter) => parameter.persisted).map((parameter) => [
        parameter.id,
        parameter.default,
      ]),
    ),
    presetId: "init",
  };
}

export function normalizeWeblerState(input: SerializedWeblerState): SerializedWeblerState {
  const state = defaultWeblerState();
  state.presetId = typeof input.presetId === "string" ? input.presetId : undefined;
  for (const [id, rawValue] of Object.entries(input.parameters ?? {})) {
    const index = WEBLER_PARAMETER_INDEX[id as WeblerParameterId];
    if (index === undefined) {
      if (Number.isFinite(rawValue)) state.parameters[id] = rawValue;
      continue;
    }
    const definition = WEBLER_PARAMETERS[index];
    if (!definition) continue;
    if (!definition.persisted) continue;
    const value = Number.isFinite(rawValue) ? rawValue : definition.default;
    state.parameters[id] = Math.max(definition.min, Math.min(definition.max, value));
  }
  return state;
}
