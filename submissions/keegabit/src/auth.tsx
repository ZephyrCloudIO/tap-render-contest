import { Button } from "@blueprintjs/core";
import { ClerkProvider, Show, SignInButton, SignUpButton, UserButton } from "@clerk/react";
import type { PropsWithChildren } from "react";

const clerkPublishableKey = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY;

export const isClerkEnabled =
  import.meta.env.VITE_CLERK_ENABLED === "true" && Boolean(clerkPublishableKey);

export function AppAuthProvider({ children }: PropsWithChildren): React.JSX.Element {
  if (!isClerkEnabled) return <>{children}</>;

  return <ClerkProvider publishableKey={clerkPublishableKey}>{children}</ClerkProvider>;
}

export function AuthControls({ enabled }: { enabled: boolean }): React.JSX.Element | null {
  if (!enabled) return null;

  return (
    <div className="auth-controls">
      <Show when="signed-out">
        <SignInButton>
          <Button size="small" text="Log in" />
        </SignInButton>
        <SignUpButton>
          <Button size="small" variant="minimal" text="Sign up" />
        </SignUpButton>
      </Show>
      <Show when="signed-in">
        <UserButton />
      </Show>
    </div>
  );
}
