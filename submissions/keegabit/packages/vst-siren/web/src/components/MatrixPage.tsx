import { Button } from "@tap-daw/ui";
import { useSirenControls } from "../state/SirenControls";
import { MatrixRouteRow } from "./MatrixRouteRow";

const matrixColumns = [
  { id: "source", label: "Source" },
  { id: "source-curve", label: "Curve" },
  { id: "amount", label: "Amount" },
  { id: "destination", label: "Destination" },
  { id: "type", label: "Type" },
  { id: "mod", label: "Mod" },
  { id: "aux-source", label: "Aux Source" },
  { id: "output-curve", label: "Curve" },
  { id: "output", label: "Output" },
] as const;

const emptyRowIds = [
  "empty-a",
  "empty-b",
  "empty-c",
  "empty-d",
  "empty-e",
  "empty-f",
  "empty-g",
  "empty-h",
];

export function MatrixPage(): React.JSX.Element {
  const { routes, addModulationRoute, updateModulation, removeModulation } = useSirenControls();
  const emptyRowCount = Math.max(4, 8 - routes.length);
  const activeRouteCount = routes.filter(
    (route) => !route.bypassed && route.sourceId !== "none" && route.destinationId !== "none",
  ).length;

  return (
    <main className="siren-matrix-page">
      <div className="siren-matrix-page__intro">
        <div>
          <span>MODULATION ROUTING</span>
          <strong>Matrix</strong>
        </div>
        <p>Right-click a Sound control or add a route here, then choose its source and target.</p>
        <div className="siren-matrix-page__actions">
          <span>{activeRouteCount} active routes</span>
          <Button
            icon="plus"
            text="Add Route"
            disabled={routes.length >= 16}
            title={routes.length >= 16 ? "The Matrix supports up to 16 routes" : "Add route"}
            onPointerDown={(event) => event.preventDefault()}
            onClick={addModulationRoute}
          />
        </div>
      </div>
      <table className="siren-matrix-table" aria-label="Siren modulation matrix">
        <thead>
          <tr className="siren-matrix-header">
            {matrixColumns.map((column) => (
              <th key={column.id} scope="col">
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {routes.map((route) => (
            <MatrixRouteRow
              key={route.id}
              route={route}
              onChange={(next) => updateModulation(route.id, next)}
              onRemove={() => removeModulation(route.id)}
            />
          ))}
          {emptyRowIds.slice(0, emptyRowCount).map((rowId) => (
            <tr key={rowId} className="siren-matrix-row is-empty">
              {matrixColumns.map((column) => (
                <td key={column.id}>
                  {["source", "destination", "aux-source"].includes(column.id) ? "---" : ""}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}
