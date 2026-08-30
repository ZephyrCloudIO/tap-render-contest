const DECIBEL_MARKS = ["3", "0", "-3", "-6", "-9", "-12", "-15", "-18", "-21", "-24"];

interface MasterMeterProps {
  leftLevel: number;
  rightLevel: number;
}

/** A dedicated, two-channel output meter placed ahead of the mixer inserts. */
export function MasterMeter({ leftLevel, rightLevel }: MasterMeterProps): React.JSX.Element {
  return (
    <section className="master-output-meter" aria-label="Master output level">
      <strong>MASTER</strong>
      <div className="master-meter-scale" aria-hidden="true">
        {DECIBEL_MARKS.map((mark) => (
          <span key={mark}>{mark}</span>
        ))}
      </div>
      <div className="master-meter-rails">
        <div
          className="master-meter-lane"
          role="meter"
          aria-label="Master left audio level"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(leftLevel * 100)}
        >
          <span style={{ height: `${leftLevel * 100}%` }} />
        </div>
        <div
          className="master-meter-lane"
          role="meter"
          aria-label="Master right audio level"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(rightLevel * 100)}
        >
          <span style={{ height: `${rightLevel * 100}%` }} />
        </div>
      </div>
    </section>
  );
}
