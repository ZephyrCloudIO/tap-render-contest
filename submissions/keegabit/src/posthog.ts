const posthogKey = import.meta.env.PUBLIC_POSTHOG_KEY;
const posthogHost = import.meta.env.PUBLIC_POSTHOG_HOST;

if ((!posthogKey || !posthogHost) && import.meta.env.DEV) {
  const missingVariable = posthogKey ? "PUBLIC_POSTHOG_HOST" : "PUBLIC_POSTHOG_KEY";
  console.error(
    `${missingVariable} variable required by PostHog is missing or un-configured, this causes events to be silently missed. This error stops appearing once ${missingVariable} is configured`,
  );
}

interface AnalyticsClient {
  capture(event: string, properties?: Record<string, unknown>): unknown;
}

let clientPromise: Promise<AnalyticsClient | null> | null = null;

function initializePosthog(): Promise<AnalyticsClient | null> {
  if (!posthogKey || !posthogHost) return Promise.resolve(null);
  clientPromise ??= import("posthog-js")
    .then(({ default: posthogClient }) =>
      posthogClient.init(posthogKey, {
        api_host: posthogHost,
        capture_exceptions: {
          capture_unhandled_errors: true,
          capture_unhandled_rejections: true,
          capture_console_errors: false,
        },
      }),
    )
    .catch((error: unknown) => {
      if (import.meta.env.DEV) console.error("PostHog failed to initialize", error);
      return null;
    });
  return clientPromise;
}

const posthog =
  posthogKey && posthogHost
    ? {
        capture(event: string, properties?: Record<string, unknown>): void {
          void initializePosthog().then((client) => client?.capture(event, properties));
        },
      }
    : null;

if (posthog && typeof window !== "undefined") {
  const initialize = () => void initializePosthog();
  if ("requestIdleCallback" in window) window.requestIdleCallback(initialize, { timeout: 5_000 });
  else globalThis.setTimeout(initialize, 1_000);
}

export { posthog };
