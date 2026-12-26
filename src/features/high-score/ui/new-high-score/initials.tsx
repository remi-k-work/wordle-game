// react
import { useState } from "react";

// services, features, and other libraries
import { useAtomSet, useAtomValue } from "@effect/atom-react";
import { highScoreIsSubmittingAtom, highScoreMachineSendAtom } from "@/state/production";
import { sanitizePlayerInitials } from "@/features/high-score/domain/helpers";
import { useGT } from "gt-react";

// components
import { Button } from "@base-ui/react/button";
import { Input } from "@base-ui/react/input";
import { T } from "gt-react";

// assets
import { SpinnerIcon } from "@/assets/icons/spinner";
import { PaperAirplaneIcon } from "@heroicons/react/24/outline";

// types
import type { SubmitEvent } from "react";

// constants
import { PLAYER_NAME_LENGTH } from "@/features/high-score/domain/constants";

export function Initials() {
  const highScoreMachineEvent = useAtomSet(highScoreMachineSendAtom);
  const [initials, setInitials] = useState("");
  const gt = useGT();

  const isSubmitting = useAtomValue(highScoreIsSubmittingAtom);
  const canSubmit = initials.length === PLAYER_NAME_LENGTH && !isSubmitting;

  // A single submit path: the button's `type="submit"` and the Enter key in the
  // input both reach `onSubmit`, so the dispatch and its guard live in one place
  const submitInitials = (ev: SubmitEvent) => {
    ev.preventDefault();
    if (!canSubmit) return;
    highScoreMachineEvent({ type: "initialsSubmitted", playerName: initials });
  };

  return (
    <form className="flex gap-4" onSubmit={submitInitials}>
      <Input
        className="input text-center text-2xl"
        size={5}
        maxLength={PLAYER_NAME_LENGTH}
        placeholder="AAA"
        aria-label={gt("Enter your arcade initials")}
        value={initials}
        onChange={(ev) => setInitials(sanitizePlayerInitials(ev.target.value))}
        disabled={isSubmitting}
      />

      <Button type="submit" className="button" disabled={!canSubmit}>
        {isSubmitting ? <SpinnerIcon className="size-11" /> : <PaperAirplaneIcon className="size-11" />}
        <T>Submit</T>
      </Button>
    </form>
  );
}
