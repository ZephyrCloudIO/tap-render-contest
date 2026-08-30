import { OverlayToaster, Position, type Toaster } from "@blueprintjs/core";

let toaster: Promise<Toaster> | undefined;

function getToaster(): Promise<Toaster> {
  toaster ??= OverlayToaster.create({
    maxToasts: 4,
    position: Position.TOP_RIGHT,
  });
  return toaster;
}

export function showErrorToast(message: string, key?: string): void {
  void getToaster().then((instance) => {
    instance.show(
      {
        icon: "error",
        intent: "danger",
        message,
        timeout: 8_000,
      },
      key,
    );
  });
}
