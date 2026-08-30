import { Button } from "@tap-daw/ui";
import { MODULATION_DESTINATIONS, MODULATION_SOURCES } from "../modulation/modulationCatalog";
import type { SirenModulationRoute } from "../state/SirenControls";
import { MatrixAmountSlider } from "./MatrixAmountSlider";
import { MatrixMenuSelect } from "./MatrixMenuSelect";

interface CurveButtonProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
}

function CurveButton({ label, value, onChange }: CurveButtonProps): React.JSX.Element {
  const controlY = 15 - value * 12;
  const nextValue = value === 0 ? 0.75 : value > 0 ? -0.75 : 0;
  return (
    <Button
      className="siren-matrix-curve"
      aria-label={label}
      title={`${label}: ${value === 0 ? "linear" : value > 0 ? "convex" : "concave"}`}
      variant="minimal"
      onPointerDown={(event) => event.preventDefault()}
      onClick={() => onChange(nextValue)}
    >
      <svg viewBox="0 0 32 30" aria-hidden="true">
        <path d={`M 3 27 Q 16 ${controlY} 29 3`} />
      </svg>
    </Button>
  );
}

interface MatrixRouteRowProps {
  route: SirenModulationRoute;
  onChange: (next: Partial<SirenModulationRoute>) => void;
  onRemove: () => void;
}

export function MatrixRouteRow({
  route,
  onChange,
  onRemove,
}: MatrixRouteRowProps): React.JSX.Element {
  return (
    <tr className={`siren-matrix-row${route.bypassed ? " is-bypassed" : ""}`}>
      <td>
        <MatrixMenuSelect
          label="Modulation source"
          value={route.sourceId}
          options={MODULATION_SOURCES}
          onChange={(sourceId) => onChange({ sourceId })}
        />
      </td>
      <td>
        <CurveButton
          label="Source curve"
          value={route.sourceCurve}
          onChange={(sourceCurve) => onChange({ sourceCurve })}
        />
      </td>
      <td>
        <MatrixAmountSlider
          label="Modulation amount"
          value={route.amount}
          onChange={(amount) => onChange({ amount })}
        />
      </td>
      <td>
        <MatrixMenuSelect
          label="Modulation destination"
          value={route.destinationId}
          groups={MODULATION_DESTINATIONS}
          allowNone
          onChange={(destinationId) => onChange({ destinationId })}
        />
      </td>
      <td>
        <Button
          className="siren-matrix-type"
          aria-label={`Use ${route.polarity === "bipolar" ? "unipolar" : "bipolar"} modulation`}
          title={route.polarity}
          variant="minimal"
          onPointerDown={(event) => event.preventDefault()}
          onClick={() =>
            onChange({ polarity: route.polarity === "bipolar" ? "unipolar" : "bipolar" })
          }
        >
          {route.polarity === "bipolar" ? "↔" : "→"}
        </Button>
      </td>
      <td>
        <Button
          className="siren-matrix-remove"
          aria-label="Remove modulation route"
          variant="minimal"
          onPointerDown={(event) => event.preventDefault()}
          onClick={onRemove}
        >
          ×
        </Button>
      </td>
      <td>
        <MatrixMenuSelect
          label="Auxiliary modulation source"
          value={route.auxiliarySourceId}
          options={MODULATION_SOURCES}
          onChange={(auxiliarySourceId) => onChange({ auxiliarySourceId })}
        />
      </td>
      <td>
        <CurveButton
          label="Output curve"
          value={route.outputCurve}
          onChange={(outputCurve) => onChange({ outputCurve })}
        />
      </td>
      <td>
        <MatrixAmountSlider
          label="Auxiliary output amount"
          value={route.auxiliaryAmount}
          accent="#f5a45d"
          onChange={(auxiliaryAmount) => onChange({ auxiliaryAmount })}
        />
      </td>
    </tr>
  );
}
