import "@tap-daw/vst-ui-kit/styles.css";
import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import { WEBLER_PARAMETERS, type WeblerParameterId } from "../../../contract/src/generated";
import { WeblerEditor } from "../WeblerEditor";
import "../styles.css";
import "./testbench.css";

function Testbench(): React.JSX.Element {
  const [values, setValues] = useState<Record<string, number>>(
    Object.fromEntries(WEBLER_PARAMETERS.map((parameter) => [parameter.id, parameter.default])),
  );
  const [presetId, setPresetId] = useState("init");
  return (
    <main className="webler-testbench">
      <WeblerEditor
        values={values}
        presetId={presetId}
        onParameterChange={(id: WeblerParameterId, value) => {
          setPresetId("custom");
          setValues((current) => ({ ...current, [id]: value }));
        }}
        onPresetChange={(id, next) => {
          setPresetId(id);
          setValues({ ...next });
        }}
      />
    </main>
  );
}

const root = document.getElementById("root");
if (!root) throw new Error("Missing #root element.");
createRoot(root).render(
  <StrictMode>
    <Testbench />
  </StrictMode>,
);
