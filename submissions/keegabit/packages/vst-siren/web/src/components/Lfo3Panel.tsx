import { LfoPanel } from "./LfoPanel";
export function Lfo3Panel({ hideHeader = false }: { hideHeader?: boolean }): React.JSX.Element {
  return <LfoPanel title="LFO 3" prefix="lfo_3" accent="#d598ff" hideHeader={hideHeader} />;
}
