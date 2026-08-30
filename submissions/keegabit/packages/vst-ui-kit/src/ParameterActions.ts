/**
 * Host-facing parameter metadata required by every user-editable Gridline WAM2 parameter.
 * Parameter IDs and defaults are serialized, so they are part of the plugin's public contract.
 */
export interface WamParameterActionDefinition {
  id: string;
  label: string;
  defaultValue: number;
  minValue: number;
  maxValue: number;
  automatable: true;
}

export interface ParameterContextAction {
  id: string;
  label: string;
  disabled?: boolean;
  danger?: boolean;
  action?: () => void;
  children?: readonly ParameterContextAction[];
}

/** The host binds a stable plugin parameter to one concrete DAW instance. */
export interface ParameterActionContext {
  pluginId: string;
  instanceId: string;
  parameter: WamParameterActionDefinition;
  getValue(): number;
  setValue(value: number): void;
  createAutomationClip(): void;
}

export type ParameterActionProvider = (
  context: ParameterActionContext,
) => ParameterContextAction | readonly ParameterContextAction[] | undefined;

export interface ParameterActionRegistry {
  actionsFor(context: ParameterActionContext): readonly ParameterContextAction[];
  register(provider: ParameterActionProvider): () => void;
}

export function createWamAutomationEvent(id: string, value: number, time: number) {
  return {
    type: "wam-automation" as const,
    time,
    data: { id, value, normalized: false as const },
  };
}

export const resetParameterActionProvider: ParameterActionProvider = (context) => ({
  id: "parameter.reset-default",
  label: `Reset ${context.parameter.label}`,
  disabled: Object.is(context.getValue(), context.parameter.defaultValue),
  action: () => context.setValue(context.parameter.defaultValue),
});

export const createAutomationClipActionProvider: ParameterActionProvider = (context) => ({
  id: "parameter.create-automation-clip",
  label: "Create automation clip",
  action: context.createAutomationClip,
});

const CORE_PARAMETER_ACTION_PROVIDERS = [
  resetParameterActionProvider,
  createAutomationClipActionProvider,
] as const;

/**
 * Creates the host extension point for parameter menus. Plugins never own these commands: they
 * emit a parameter-context request and the DAW resolves commands for the bound plugin instance.
 */
export function createParameterActionRegistry(
  additionalProviders: readonly ParameterActionProvider[] = [],
): ParameterActionRegistry {
  const providers = [...CORE_PARAMETER_ACTION_PROVIDERS, ...additionalProviders];
  return {
    actionsFor(context) {
      const actions = providers.flatMap((provider) => {
        const provided = provider(context);
        return provided ? (Array.isArray(provided) ? provided : [provided]) : [];
      });
      const ids = new Set<string>();
      for (const action of actions) {
        if (ids.has(action.id)) throw new Error(`Duplicate parameter action id: ${action.id}`);
        ids.add(action.id);
      }
      return actions;
    },
    register(provider) {
      providers.push(provider);
      return () => {
        const index = providers.lastIndexOf(provider);
        if (index >= CORE_PARAMETER_ACTION_PROVIDERS.length) providers.splice(index, 1);
      };
    },
  };
}
