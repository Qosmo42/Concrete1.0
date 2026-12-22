import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { flushSync } from "react-dom";
import { createEventInput } from "../../shared/contract.ts";
import type { Granularity } from "../../shared/contract.ts";
import { ApiError, createEvent } from "../lib/api.ts";
import { rememberCreated } from "../lib/identity.ts";
import { Button } from "../ui/Button.tsx";
import { Field, TextInput } from "../ui/Field.tsx";
import { Card, Notice, Page } from "../ui/Surface.tsx";
import { checkEvent, focusFirstError } from "./new/checkEvent.ts";
import { EventFields } from "./new/EventFields.tsx";
import type { EventFieldsValue } from "./new/EventFields.tsx";

const EMPTY: EventFieldsValue = {
  title: "",
  description: "",
  location: "",
  duration: null,
  dates: [],
};

export function NewEventPage() {
  const form = useRef<HTMLFormElement>(null);
  const [value, setValue] = useState(EMPTY);
  const [granularity, setGranularity] = useState<Granularity>("day");
  const [hostName, setHostName] = useState("");
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<ApiError | null>(null);

  const input = { ...value, granularity, hostName };
  const problems = checkEvent(createEventInput, input, granularity);
  const errors = { ...failure?.fields, ...(tried ? problems : {}) };

  useEffect(() => {
    document.title = "New event · Cally";
    // Coming back with the Back button can restore this page as it was left: still creating.
    const wake = () => setBusy(false);
    window.addEventListener("pageshow", wake);
    return () => window.removeEventListener("pageshow", wake);
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    flushSync(() => {
      setTried(true);
      setFailure(null);
    });
    if (Object.keys(problems).length > 0) {
      focusFirstError(form.current);
      return;
    }
    setBusy(true);
    try {
      // Stay busy after this: the page is on its way to the event.
      location.assign(rememberCreated(await createEvent(input)));
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      flushSync(() => {
        setBusy(false);
        setFailure(error);
      });
      focusFirstError(form.current);
    }
  }

  return (
    <Page width="narrow">
      <div className="page-intro">
        <h1>What are you planning?</h1>
        <p>A rough idea is enough. You can change the details and dates later.</p>
      </div>
      <form ref={form} noValidate onSubmit={(event) => void submit(event)}>
        <Card className="form-stack">
          <EventFields
            value={value}
            onChange={setValue}
            errors={errors}
            granularity={granularity}
            onGranularityChange={setGranularity}
          />
          <Field
            label="Your name"
            hint="So your friends know who is asking."
            error={errors["hostName"]}
          >
            {(control) => (
              <TextInput
                {...control}
                required
                autoComplete="given-name"
                value={hostName}
                onChange={(event) => setHostName(event.target.value)}
              />
            )}
          </Field>
          <Notice tone="alert">
            {failure && `Your event was not created. ${failure.message} Nothing you typed is lost.`}
          </Notice>
          <Button type="submit" variant="primary" busy={busy}>
            Create event
          </Button>
        </Card>
      </form>
    </Page>
  );
}
