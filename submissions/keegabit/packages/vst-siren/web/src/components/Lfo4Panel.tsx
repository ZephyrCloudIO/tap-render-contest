import { LfoPanel } from "./LfoPanel";
export function Lfo4Panel({ hideHeader = false }: { hideHeader?: boolean }): React.JSX.Element {
  return <LfoPanel title="LFO 4" prefix="lfo_4" accent="#ff9daf" hideHeader={hideHeader} />;
}
