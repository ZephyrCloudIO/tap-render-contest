import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

interface IframeRenderAdapterProps {
  title: string;
  children: ReactNode;
}

/** Renders React children into a same-origin iframe while mirroring the host stylesheets. */
export function IframeRenderAdapter({
  title,
  children,
}: IframeRenderAdapterProps): React.JSX.Element {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [target, setTarget] = useState<HTMLElement | null>(null);

  const prepareFrame = useCallback(() => {
    const frame = frameRef.current;
    const frameDocument = frame?.contentDocument;
    if (!frameDocument) return;
    frameDocument.documentElement.lang = document.documentElement.lang;
    frameDocument.documentElement.style.cssText = "width: 100%; height: 100%; overflow: hidden;";
    frameDocument.head.replaceChildren(
      ...Array.from(document.querySelectorAll("style, link[rel='stylesheet']")).map((node) =>
        node.cloneNode(true),
      ),
    );
    frameDocument.body.className = "iframe-render-adapter-body";
    frameDocument.body.style.cssText =
      "box-sizing: border-box; width: 100%; height: 100%; margin: 0; overflow: hidden;";
    setTarget(frameDocument.body);
  }, []);

  useEffect(() => {
    prepareFrame();
  }, [prepareFrame]);

  return (
    <iframe
      ref={frameRef}
      className="iframe-render-adapter"
      title={title}
      scrolling="no"
      onLoad={prepareFrame}
    >
      {target && createPortal(children, target)}
    </iframe>
  );
}
