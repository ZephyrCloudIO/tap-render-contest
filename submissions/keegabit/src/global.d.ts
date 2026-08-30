declare module "*.css";

interface ImportMetaEnv {
  readonly PUBLIC_POSTHOG_KEY?: string;
  readonly PUBLIC_POSTHOG_HOST?: string;
  readonly PUBLIC_CLEAR_PIANO_ROLL_SELECTION_ON_BLUR?: string;
  readonly VITE_CLERK_ENABLED?: string;
  readonly VITE_CLERK_PUBLISHABLE_KEY?: string;
  readonly DEV?: boolean;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
