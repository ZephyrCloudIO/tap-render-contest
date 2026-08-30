import { EnvelopePanel } from "./EnvelopePanel";

export function Env2Panel({ hideHeader = false }: { hideHeader?: boolean }): React.JSX.Element {
  return <EnvelopePanel title="ENV 2" prefix="env_2" accent="#70a7ff" hideHeader={hideHeader} />;
}
