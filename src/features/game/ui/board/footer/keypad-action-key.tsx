// services, features, and other libraries
import { cn } from "@/lib/utils";

// components
import { Button } from "@base-ui/react/button";

// assets
import { BackspaceIcon, PaperAirplaneIcon } from "@heroicons/react/24/outline";

// types
import type { ComponentType } from "react";
type KeypadAction = "BACKSPACE" | "ENTER";

interface KeypadActionKeyProps {
  action: KeypadAction;
  position: "area" | "pool";
  disabled?: boolean;
  onPressed?: (pressedKey: string) => void;
}

// constants
const ACTION_CHROME: Record<
  KeypadAction,
  Record<"area" | "pool", { Icon: ComponentType<{ className?: string }>; rootClasses: string; iconClasses: string }>
> = {
  BACKSPACE: {
    area: { Icon: BackspaceIcon, rootClasses: cn("button bg-destructive max-md:hidden max-md:p-1 md:[grid-area:back]"), iconClasses: "size-9 md:size-11" },
    pool: { Icon: BackspaceIcon, rootClasses: cn("button min-h-9.5 flex-initial basis-12 bg-destructive p-0 md:hidden"), iconClasses: "size-8" },
  },
  ENTER: {
    area: { Icon: PaperAirplaneIcon, rootClasses: cn("button bg-secondary max-md:hidden max-md:p-1 md:[grid-area:enter]"), iconClasses: "size-9 md:size-11" },
    pool: { Icon: PaperAirplaneIcon, rootClasses: cn("button min-h-9.5 flex-initial basis-12 bg-secondary p-0 md:hidden"), iconClasses: "size-8" },
  },
};

export function KeypadActionKey({ action, position, disabled = false, onPressed }: KeypadActionKeyProps) {
  const { Icon, rootClasses, iconClasses } = ACTION_CHROME[action][position];
  const handlePressed = onPressed && (() => onPressed(action));

  return (
    <Button tabIndex={-1} className={rootClasses} disabled={disabled} onClick={handlePressed}>
      <Icon className={iconClasses} />
    </Button>
  );
}
