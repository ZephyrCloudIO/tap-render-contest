import { LfoPanel } from "./LfoPanel";
export function Lfo2Panel({ hideHeader = false }: { hideHeader?: boolean }): React.JSX.Element {
  return <LfoPanel title="LFO 2" prefix="lfo_2" accent="#74a9ff" hideHeader={hideHeader} />;
}
