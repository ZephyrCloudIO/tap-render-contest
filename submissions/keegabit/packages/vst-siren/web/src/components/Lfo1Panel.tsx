import { LfoPanel } from "./LfoPanel";
export function Lfo1Panel({ hideHeader = false }: { hideHeader?: boolean }): React.JSX.Element {
  return <LfoPanel title="LFO 1" prefix="lfo_1" accent="#5eead4" hideHeader={hideHeader} />;
}
