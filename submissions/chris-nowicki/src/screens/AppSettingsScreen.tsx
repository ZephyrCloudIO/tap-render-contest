import { useApp } from "../AppContext";
import type { TempUnit } from "../types";
import { ScreenHeader } from "../components/ScreenHeader";

export function AppSettingsScreen() {
  const { goBack, setTempUnit, tempUnit } = useApp();

  function selectTempUnit(unit: TempUnit) {
    setTempUnit(unit);
  }

  return (
    <div className="screen app-settings-screen">
      <ScreenHeader title="Settings" onBack={goBack} />

      <div className="settings-hero">
        <p className="settings-eyebrow">Dialed to your setup</p>
        <p className="settings-intro">Choose how recipes read.</p>
      </div>

      <section className="settings-panel" aria-labelledby="temperature-heading">
        <div className="settings-panel-heading">
          <div>
            <p className="settings-kicker">Display</p>
            <h3 id="temperature-heading">Temperature</h3>
          </div>
          <span className="settings-value">°{tempUnit}</span>
        </div>
        <div className="unit-picker" role="group" aria-label="Temperature unit">
          {(["F", "C"] as TempUnit[]).map((unit) => (
            <button
              key={unit}
              type="button"
              className={tempUnit === unit ? "active" : ""}
              onClick={() => selectTempUnit(unit)}
              aria-pressed={tempUnit === unit}
            >
              °{unit}
              <span>{unit === "F" ? "Fahrenheit" : "Celsius"}</span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
