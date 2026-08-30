import { SegmentedTabs } from "@tap-daw/ui";
import { useState } from "react";
import { Env1Panel } from "./Env1Panel";
import { Env2Panel } from "./Env2Panel";
import { Env3Panel } from "./Env3Panel";

const envelopeTabs = ["ENV 1", "ENV 2", "ENV 3"] as const;
type EnvelopeTab = (typeof envelopeTabs)[number];

export function EnvelopeDeck(): React.JSX.Element {
  const [active, setActive] = useState<EnvelopeTab>("ENV 1");
  return (
    <section className="siren-module-deck siren-module-deck--envelopes" aria-label="Envelopes">
      <SegmentedTabs value={active} items={envelopeTabs} onChange={setActive} />
      {active === "ENV 1" && <Env1Panel hideHeader />}
      {active === "ENV 2" && <Env2Panel hideHeader />}
      {active === "ENV 3" && <Env3Panel hideHeader />}
    </section>
  );
}
