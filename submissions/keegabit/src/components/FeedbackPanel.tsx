import type { FormEvent } from "react";
import { useState } from "react";
import { posthog } from "../posthog";
import { APP_VERSION } from "../version";

type FeedbackType = "idea" | "bug" | "general";

interface FeedbackPanelProps {
  onClose: () => void;
}

const FEEDBACK_TYPES: Array<{ value: FeedbackType; label: string }> = [
  { value: "idea", label: "Idea" },
  { value: "bug", label: "Bug report" },
  { value: "general", label: "General feedback" },
];

export function FeedbackPanel({ onClose }: FeedbackPanelProps): React.JSX.Element {
  const [type, setType] = useState<FeedbackType>("general");
  const [message, setMessage] = useState("");
  const [submitted, setSubmitted] = useState(false);

  function submitFeedback(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const feedback = message.trim();
    if (!feedback) return;

    posthog?.capture("feedback_submitted", {
      feedback,
      feedback_type: type,
      app_version: APP_VERSION,
    });
    setSubmitted(true);
  }

  return (
    <aside className="feedback-panel" aria-label="Send feedback">
      <div className="feedback-panel-heading">
        <div>
          <span className="whats-new-kicker">FEEDBACK</span>
          <strong>{submitted ? "Thanks for sharing" : "Help shape Gridline"}</strong>
        </div>
        <button type="button" className="whats-new-dismiss" aria-label="Close feedback" onClick={onClose}>
          ×
        </button>
      </div>
      {submitted ? (
        <div className="feedback-confirmation">
          <p>Your feedback was sent to the Gridline team.</p>
          <button type="button" className="feedback-secondary-action" onClick={onClose}>
            Done
          </button>
        </div>
      ) : (
        <form className="feedback-form" onSubmit={submitFeedback}>
          <label>
            What kind of feedback is this?
            <select value={type} onChange={(event) => setType(event.target.value as FeedbackType)}>
              {FEEDBACK_TYPES.map((feedbackType) => (
                <option key={feedbackType.value} value={feedbackType.value}>
                  {feedbackType.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Tell us what you think
            <textarea
              maxLength={2_000}
              placeholder="What should we improve, add, or fix?"
              value={message}
              onChange={(event) => setMessage(event.target.value)}
            />
          </label>
          <div className="feedback-form-footer">
            <span>{message.length}/2000</span>
            <button type="submit" className="feedback-submit" disabled={!message.trim()}>
              Send feedback
            </button>
          </div>
        </form>
      )}
    </aside>
  );
}

interface FeedbackIntroProps {
  onDismiss: () => void;
  onLeaveFeedback: () => void;
}

export function FeedbackIntro({ onDismiss, onLeaveFeedback }: FeedbackIntroProps): React.JSX.Element {
  return (
    <div className="feedback-intro-backdrop" role="presentation">
      <section className="feedback-intro" role="dialog" aria-modal="true" aria-labelledby="feedback-intro-title">
        <span className="whats-new-kicker">WELCOME TO GRIDLINE</span>
        <h2 id="feedback-intro-title">Your feedback belongs at the top.</h2>
        <p>
          Use the Feedback button in the top bar whenever you have an idea, spot a problem, or want
          to tell us what is working.
        </p>
        <div className="feedback-intro-actions">
          <button type="button" className="feedback-secondary-action" onClick={onDismiss}>
            Not now
          </button>
          <button type="button" className="feedback-submit" onClick={onLeaveFeedback}>
            Leave feedback
          </button>
        </div>
      </section>
    </div>
  );
}
