// react
import { useEffect, useRef } from "react";

// services, features, and other libraries
import { Effect } from "effect";
import { SonarPing } from "@/services/sonar-ping";
import { RuntimeClient } from "@/lib/runtime-client";

// Starts the sonar ping animation while enabled; the effect cleanup interrupts
// the fiber, which stops the animations and clears the tile's inline styles
export function useSonarPing(isEnabled: boolean) {
  const scope = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = scope.current;
    if (!isEnabled || !node) return;

    const fiber = RuntimeClient.runFork(
      Effect.flatMap(SonarPing, (sonarPing) => sonarPing.play(node)).pipe(Effect.catch((error) => Effect.logWarning("Sonar ping animation failed.", error)))
    );

    return () => fiber.interruptUnsafe();
  }, [isEnabled]);

  return scope;
}
