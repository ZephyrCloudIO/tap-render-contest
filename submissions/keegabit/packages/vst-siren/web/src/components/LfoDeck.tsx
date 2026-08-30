import { SegmentedTabs } from "@tap-daw/ui";
import { useState } from "react";
import { useSirenControls } from "../state/SirenControls";
import { Lfo1Panel } from "./Lfo1Panel";
import { Lfo2Panel } from "./Lfo2Panel";
import { Lfo3Panel } from "./Lfo3Panel";
import { Lfo4Panel } from "./Lfo4Panel";
import { LfoSourceContextMenu } from "./LfoSourceContextMenu";

const lfoTabs = ["LFO 1", "LFO 2", "LFO 3", "LFO 4"] as const;
type LfoTab = (typeof lfoTabs)[number];

export function LfoDeck(): React.JSX.Element {
  const [active, setActive] = useState<LfoTab>("LFO 1");
  const { routes } = useSirenControls();
  const sourceIdFor = (tab: LfoTab) => `lfo_${lfoTabs.indexOf(tab) + 1}`;
  return (
    <LfoSourceContextMenu>
      <section className="siren-module-deck siren-module-deck--lfos" aria-label="LFOs">
        <SegmentedTabs
          value={active}
          items={lfoTabs}
          onChange={setActive}
          getItemAttributes={(item) => ({ "data-modulation-source-id": sourceIdFor(item) })}
          renderItem={(item) => {
            const routeCount = routes.filter(
              (route) => route.sourceId === sourceIdFor(item),
            ).length;
            return (
              <>
                {item}
                {routeCount > 0 && <span className="siren-lfo-route-count">{routeCount}</span>}
              </>
            );
          }}
        />
        {active === "LFO 1" && <Lfo1Panel hideHeader />}
        {active === "LFO 2" && <Lfo2Panel hideHeader />}
        {active === "LFO 3" && <Lfo3Panel hideHeader />}
        {active === "LFO 4" && <Lfo4Panel hideHeader />}
      </section>
    </LfoSourceContextMenu>
  );
}
