import { Classes, PortalProvider } from "@tap-daw/ui";
import { useState } from "react";
import { EnvelopeDeck } from "./components/EnvelopeDeck";
import { FilterPanel } from "./components/FilterPanel";
import { GlobalPanel } from "./components/GlobalPanel";
import { LfoDeck } from "./components/LfoDeck";
import { MatrixPage } from "./components/MatrixPage";
import { ModulationContextMenu } from "./components/ModulationContextMenu";
import { NoisePanel } from "./components/NoisePanel";
import { OscAPanel } from "./components/OscAPanel";
import { OscBPanel } from "./components/OscBPanel";
import { SirenHeader, type SirenPage } from "./components/SirenHeader";
import { SubPanel } from "./components/SubPanel";
import { SIREN_EDITOR_SIZE } from "./metadata";
import type { SirenLfoShapes, SirenModulationRoute } from "./modulation/modulationTypes";
import { SirenControlsProvider, type SirenControlValue } from "./state/SirenControls";

export interface SirenEditorProps {
  initialValues?: Partial<Record<string, SirenControlValue>>;
  initialRoutes?: readonly SirenModulationRoute[];
  initialLfoShapes?: SirenLfoShapes;
  onParameterChange?: (id: string, value: number) => void;
  onModulationChange?: (routes: readonly SirenModulationRoute[], lfoShapes: SirenLfoShapes) => void;
  getLfoPhases?: () => ArrayLike<number>;
  getAudioActive?: () => boolean;
  stateSyncTarget?: EventTarget;
  stateSyncEvent?: string;
}

export { SIREN_EDITOR_SIZE };

export function SirenEditor({
  initialValues,
  initialRoutes,
  initialLfoShapes,
  onParameterChange,
  onModulationChange,
  getLfoPhases,
  getAudioActive,
  stateSyncTarget,
  stateSyncEvent,
}: SirenEditorProps): React.JSX.Element {
  const [page, setPage] = useState<SirenPage>("Sound");
  return (
    <SirenControlsProvider
      initialValues={initialValues}
      initialRoutes={initialRoutes}
      initialLfoShapes={initialLfoShapes}
      onParameterChange={onParameterChange}
      onModulationChange={onModulationChange}
      getLfoPhases={getLfoPhases}
      getAudioActive={getAudioActive}
      stateSyncTarget={stateSyncTarget}
      stateSyncEvent={stateSyncEvent}
    >
      <PortalProvider portalClassName="siren-blueprint-portal">
        <ModulationContextMenu>
          <div className={`${Classes.DARK} siren-editor`}>
            <SirenHeader page={page} onPageChange={setPage} />
            {page === "Sound" && (
              <div className="siren-sound-page">
                <div className="siren-editor__synthesis">
                  <div className="siren-editor__sources">
                    <SubPanel />
                    <NoisePanel />
                  </div>
                  <OscAPanel />
                  <OscBPanel />
                  <FilterPanel />
                </div>
                <div className="siren-editor__modulators">
                  <EnvelopeDeck />
                  <LfoDeck />
                </div>
              </div>
            )}
            {page === "Matrix" && <MatrixPage />}
            {page === "Global" && <GlobalPanel />}
            {page === "FX" && (
              <main className="siren-page-placeholder">
                <span>{page.toUpperCase()}</span>
                <strong>{page} controls are coming next.</strong>
              </main>
            )}
          </div>
        </ModulationContextMenu>
      </PortalProvider>
    </SirenControlsProvider>
  );
}
