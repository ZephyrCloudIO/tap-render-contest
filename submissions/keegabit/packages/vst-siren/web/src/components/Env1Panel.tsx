import { EnvelopePanel } from "./EnvelopePanel";

export function Env1Panel({ hideHeader = false }: { hideHeader?: boolean }): React.JSX.Element {
  return <EnvelopePanel title="ENV 1" prefix="amp" accent="#56e0d4" hideHeader={hideHeader} />;
}
