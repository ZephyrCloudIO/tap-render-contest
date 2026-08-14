import { useEffect, useState } from "react";
import { useApp } from "../AppContext";
import { ensureAidenProfile, getBean, updateBean } from "../storage";
import { createFallbackResearch } from "../research";
import type { ResearchOutcome } from "../research";
import type { BeanResearchResult } from "../types";
import { ScreenHeader } from "../components/ScreenHeader";

interface Props {
  beanId: string;
}

type ResearchStatus = "loading" | "done";

export function ResearchingScreen({ beanId }: Props) {
  const { navigate, goBack } = useApp();
  const bean = getBean(beanId);

  const [status, setStatus] = useState<ResearchStatus>("loading");
  const [research, setResearch] = useState<BeanResearchResult | null>(null);

  function applyResearch(outcome: ResearchOutcome) {
    setResearch(outcome.result);
    const updatedBean = updateBean(beanId, {
      roast: outcome.result.roast,
      origin: outcome.result.origin,
      process: outcome.result.process,
      tastingNotes: outcome.result.tastingNotes,
      description: outcome.result.description,
    });
    if (updatedBean) ensureAidenProfile(updatedBean);
    setStatus("done");
  }

  useEffect(() => {
    if (!bean) return;
    // Build the roast-level starting point immediately.
    applyResearch(createFallbackResearch(bean.roast));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [beanId]);

  if (!bean) return <div className="screen"><p>Bean not found.</p></div>;

  const goToAidenSetup = () => navigate({ id: "aiden-profile", beanId });

  return (
    <div className="screen research-screen">
      <ScreenHeader title="Starting recipe" context={`${bean.name} · ${bean.roaster}`} onBack={goBack} />

      {status === "loading" && (
        <div className="research-loading">
          <div className="research-orbit" aria-hidden="true">
            <span className="research-bean">◆</span>
            <span className="research-orbit-dot" />
          </div>
          <p className="research-loading-kicker">Building your starting point</p>
          <h3>Setting your first recipe…</h3>
        </div>
      )}

      {status === "done" && research && (
        <>
          <div className="research-fallback-card card">
            <span className="source-pill fallback">Roast-level starting point</span>
            <h3>Your starting point is ready</h3>
            <p>{research.description}</p>
          </div>

          <div className="card honesty-note">
            <p>
              <strong>Note:</strong> Grind numbers are a smart starting guess based on public specs.
              They vary unit-to-unit. The taste loop is how we close that gap.
            </p>
          </div>

          <button className="cta-btn" onClick={goToAidenSetup}>Set up Aiden →</button>
        </>
      )}
    </div>
  );
}
