import { type KnobProps, Knob as UiKnob } from "@tap-daw/vst-ui-kit";
import { modulationDestinationLabel, modulationSourceLabel } from "../modulation/modulationCatalog";
import type { SirenModulationRoute } from "../modulation/modulationTypes";
import { useSirenControls } from "../state/SirenControls";

function curvedMagnitude(value: number, curve: number): number {
  const unit = Math.max(0, Math.min(1, value));
  if (Math.abs(curve) < 0.001) return unit;
  const exponent = curve > 0 ? 1 + curve * 3 : 1 / (1 - curve * 3);
  return unit ** exponent;
}

function routeRange(route: SirenModulationRoute): readonly [number, number] {
  const auxiliaryScale =
    route.auxiliarySourceId === "none" ? 1 : 1 + Math.abs(route.auxiliaryAmount);
  const extent = curvedMagnitude(Math.abs(route.amount) * auxiliaryScale, route.outputCurve);
  if (route.polarity === "bipolar") return [-extent, extent];
  return route.amount < 0 ? [-extent, 0] : [0, extent];
}

export type ModulatedKnobProps = KnobProps & { parameterId: string };

export function ModulatedKnob({
  parameterId,
  value,
  min = 0,
  max = 1,
  ...props
}: ModulatedKnobProps): React.JSX.Element {
  const { routes, updateModulation } = useSirenControls();
  const activeRoutes = routes.filter(
    (route) => !route.bypassed && route.sourceId !== "none" && route.destinationId === parameterId,
  );
  const base = Math.max(0, Math.min(1, (value - min) / (max - min)));
  let lower = 0;
  let upper = 0;
  for (const route of activeRoutes) {
    const [routeLower, routeUpper] = routeRange(route);
    lower += routeLower;
    upper += routeUpper;
  }
  const modulationRange = activeRoutes.length
    ? ([Math.max(0, base + lower), Math.min(1, base + upper)] as const)
    : undefined;
  const modulationLabel = activeRoutes
    .map((route) => modulationSourceLabel(route.sourceId))
    .join(" + ");
  const editableRoute = activeRoutes.at(-1);
  const modulationHandle = editableRoute
    ? {
        label: `${modulationSourceLabel(editableRoute.sourceId)} -> ${modulationDestinationLabel(parameterId)}`,
        amount: editableRoute.amount,
        onChange: (amount: number) => updateModulation(editableRoute.id, { amount }),
      }
    : undefined;

  return (
    <UiKnob
      {...props}
      parameterId={parameterId}
      value={value}
      min={min}
      max={max}
      modulationRange={modulationRange}
      modulationLabel={modulationLabel}
      modulationHandle={modulationHandle}
    />
  );
}
