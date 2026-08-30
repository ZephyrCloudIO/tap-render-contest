import { EnvelopePanel } from "./EnvelopePanel";

export function Env3Panel({ hideHeader = false }: { hideHeader?: boolean }): React.JSX.Element {
  return <EnvelopePanel title="ENV 3" prefix="env_3" accent="#e39cff" hideHeader={hideHeader} />;
}
