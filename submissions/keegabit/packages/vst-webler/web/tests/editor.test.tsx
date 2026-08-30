import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { WEBLER_PARAMETERS, type WeblerParameterId } from "../../contract/src/generated";
import { routeWeblerParameterChange, WeblerEditor } from "../src/WeblerEditor";

describe("WeblerEditor parameter wiring", () => {
  it("renders exactly one visual control for every contract parameter", () => {
    const markup = renderToStaticMarkup(<WeblerEditor />);
    for (const parameter of WEBLER_PARAMETERS) {
      expect(
        markup.match(new RegExp(`data-parameter-id="${parameter.id.replace(".", "\\.")}"`, "g")),
      ).toHaveLength(1);
    }
  });

  it("routes and clamps every visual control through its stable parameter id", () => {
    for (const parameter of WEBLER_PARAMETERS) {
      const receiver = vi.fn();
      const raw = parameter.max + Math.max(1, parameter.max - parameter.min);
      const value = routeWeblerParameterChange(parameter.id as WeblerParameterId, raw, receiver);
      expect(value).toBe(parameter.max);
      expect(receiver).toHaveBeenCalledOnce();
      expect(receiver).toHaveBeenCalledWith(parameter.id, parameter.max);
    }
  });

  it("uses the compact stacked layout and a draggable arpeggiator range", () => {
    const markup = renderToStaticMarkup(<WeblerEditor />);

    expect(markup).toContain("webler-control-stack--arp-main");
    expect(markup).toContain("webler-control-stack--arp-timing");
    expect(markup).toContain("webler-dco-panel");
    expect(markup).toMatch(/class="vst-vertical-selector"[^>]*data-parameter-id="dco.pwmSource"/);
    expect(markup).toMatch(/class="vst-drag-value"[^>]*data-parameter-id="arp.range"/);
    expect(markup).toContain('aria-label="Attack"');
    expect(markup).toContain('class="vst-fader__label">A</span>');
  });

  it("ties each DCO status indicator to its waveform toggle", () => {
    const markup = renderToStaticMarkup(
      <WeblerEditor
        values={{
          "dco.pulseEnabled": 1,
          "dco.sawEnabled": 0,
          "dco.subEnabled": 1,
        }}
      />,
    );

    expect(markup).toMatch(/class="webler-dco-led is-on" data-wave-indicator="pulse"/);
    expect(markup).toMatch(/class="webler-dco-led" data-wave-indicator="saw"/);
    expect(markup).toMatch(/class="webler-dco-led is-on" data-wave-indicator="sub"/);
  });
});
