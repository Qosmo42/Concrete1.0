"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import type { BackendKind, CreateTripInput, OpenedTrip } from "@/lib/types";
import { ApiError } from "@/lib/api/errors";
import { createTrip, openCreatedTrip } from "@/lib/api/client";

type FormValues = {
  leg1Train: string;
  leg1From: string;
  leg1Date: string;
  leg1Time: string;
  changeStation: string;
  leg2Train: string;
  leg2To: string;
  leg2Date: string;
  leg2Time: string;
};

type FieldKey = keyof FormValues;
type FieldErrors = Partial<Record<FieldKey, { code: string; message: string }>>;

const EMPTY_VALUES: FormValues = {
  leg1Train: "",
  leg1From: "",
  leg1Date: "",
  leg1Time: "",
  changeStation: "",
  leg2Train: "",
  leg2To: "",
  leg2Date: "",
  leg2Time: "",
};

/** Maps API 422 `field` names (legs[0].trainNo, leg2Train, changeStation...) to form fields. */
function mapServerField(field?: string): FieldKey | null {
  if (!field) return null;
  const raw = field.trim();
  const lower = raw.toLowerCase();
  if (lower.includes("change")) return "changeStation";
  const legMatch = /legs?(?:\.|\s*\[?\s*)(\d)/i.exec(raw);
  const isLeg1 = lower.includes("leg1") || lower.includes("first") || legMatch?.[1] === "0";
  const isLeg2 = lower.includes("leg2") || lower.includes("second") || legMatch?.[1] === "1";
  if (lower.includes("train")) return isLeg2 && !isLeg1 ? "leg2Train" : "leg1Train";
  if (lower.includes("from") || lower.includes("origin") || lower.includes("boarding")) {
    return isLeg2 && !isLeg1 ? "changeStation" : "leg1From";
  }
  if (lower.includes("to") || lower.includes("destination")) {
    return isLeg2 || !isLeg1 ? "leg2To" : "changeStation";
  }
  if (lower.includes("date")) return isLeg2 && !isLeg1 ? "leg2Date" : "leg1Date";
  if (lower.includes("time")) return isLeg2 && !isLeg1 ? "leg2Time" : "leg1Time";
  return null;
}

interface FieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: { code: string; message: string };
  type?: "text" | "date" | "time";
  placeholder?: string;
  hint?: string;
  inputMode?: "text" | "numeric";
  wide?: boolean;
}

function Field({ id, label, value, onChange, error, type = "text", placeholder, hint, inputMode, wide }: FieldProps) {
  const errorId = `${id}-error`;
  const hintId = hint ? `${id}-hint` : undefined;
  const describedBy = [error ? errorId : null, hintId].filter(Boolean).join(" ") || undefined;
  return (
    <div className={`field${wide ? " field--wide" : ""}`}>
      <label className="field__label" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        name={id}
        className="field__input"
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        autoComplete="off"
        inputMode={inputMode}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
      />
      {hint && !error && (
        <p className="field__hint" id={hintId}>
          {hint}
        </p>
      )}
      {error && (
        <p className="field__error" id={errorId}>
          <span className="field__code">422 · {error.code}</span> {error.message}
        </p>
      )}
    </div>
  );
}

interface CreateTripFormProps {
  backend: BackendKind;
  onCreated: (trip: OpenedTrip) => void;
}

export function CreateTripForm({ backend, onCreated }: CreateTripFormProps) {
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState<FormValues>(EMPTY_VALUES);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const update = <K extends FieldKey>(key: K, value: FormValues[K]) => {
    setValues((current) => {
      const next: FormValues = { ...current, [key]: value };
      if (key === "leg1Date" && (current.leg2Date === "" || current.leg2Date === current.leg1Date)) {
        next.leg2Date = value;
      }
      return next;
    });
    setFieldErrors((current) => {
      if (!(key in current)) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
    setFormError(null);
    setNotice(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    setFieldErrors({});
    setFormError(null);
    setNotice(null);
    setSubmitting(true);

    const change = values.changeStation.trim();
    const input: CreateTripInput = {
      legs: [
        {
          trainNo: values.leg1Train.trim(),
          from: values.leg1From.trim(),
          to: change,
          departureDate: values.leg1Date.trim(),
          departureTime: values.leg1Time.trim(),
        },
        {
          trainNo: values.leg2Train.trim(),
          from: change,
          to: values.leg2To.trim(),
          departureDate: values.leg2Date.trim(),
          departureTime: values.leg2Time.trim(),
        },
      ],
      changeStation: change,
    };

    try {
      const created = await createTrip(input);
      let opened: OpenedTrip;
      try {
        opened = await openCreatedTrip(created, `${input.legs[0].trainNo} → ${input.legs[1].trainNo}`);
      } catch (loadError) {
        setFormError(
          `Trip ${created.id} was created, but its first decision couldn't be loaded (${
            loadError instanceof Error ? loadError.message : "unknown error"
          }). You can try again.`
        );
        return;
      }
      setSubmitting(false);
      onCreated(opened);
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.status === 422) {
          const key = mapServerField(error.field);
          if (key) {
            setFieldErrors({ [key]: { code: error.code, message: error.message } });
            setFormError("Some fields need attention — see the message under the highlighted field.");
          } else {
            setFormError(`${error.code}${error.field ? ` (${error.field})` : ""}: ${error.message}`);
          }
        } else if (error.code === "DEMO_MODE") {
          setNotice(error.message);
        } else {
          setFormError(`${error.code}: ${error.message}`);
        }
      } else {
        setFormError(error instanceof Error ? error.message : "Something went wrong. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const hasErrors = Object.keys(fieldErrors).length > 0;

  return (
    <section className="section create-trip" aria-labelledby="create-trip-title">
      <button
        type="button"
        className="disclosure"
        aria-expanded={open}
        aria-controls="create-trip-panel"
        onClick={() => setOpen((current) => !current)}
      >
        <span className="disclosure__icon" aria-hidden="true">
          {open ? "−" : "+"}
        </span>
        <span className="disclosure__text">
          <span id="create-trip-title" className="disclosure__title">
            Create a trip
          </span>
          <span className="disclosure__sub">Both trains, the change station, dates and times</span>
        </span>
      </button>

      {open && (
        <div id="create-trip-panel" className="create-trip__panel card">
          {backend === "mock" && (
            <p className="mode-note">
              Demo mode — presets only. You can try the form to see validation, but creating a live trip needs the
              Fog Mode API.
            </p>
          )}

          <form noValidate onSubmit={handleSubmit} aria-label="Create a trip">
            {formError && (
              <p className="alert" role="alert">
                {formError}
              </p>
            )}
            {hasErrors && (
              <p className="sr-only" role="alert">
                Some fields need attention.
              </p>
            )}

            <fieldset className="fieldset">
              <legend>Leg 1 — first train</legend>
              <div className="form-grid">
                <Field
                  id="trip-leg1-train"
                  label="Train no. or name"
                  value={values.leg1Train}
                  onChange={(value) => update("leg1Train", value)}
                  error={fieldErrors.leg1Train}
                  placeholder="e.g. 12952"
                  hint="Number or name, e.g. 12952."
                />
                <Field
                  id="trip-leg1-from"
                  label="From (origin)"
                  value={values.leg1From}
                  onChange={(value) => update("leg1From", value)}
                  error={fieldErrors.leg1From}
                  placeholder="e.g. FZR"
                  hint="Name or code, e.g. NDLS."
                />
                <Field
                  id="trip-leg1-date"
                  label="Departure date"
                  type="date"
                  value={values.leg1Date}
                  onChange={(value) => update("leg1Date", value)}
                  error={fieldErrors.leg1Date}
                />
                <Field
                  id="trip-leg1-time"
                  label="Departure time (IST)"
                  type="time"
                  value={values.leg1Time}
                  onChange={(value) => update("leg1Time", value)}
                  error={fieldErrors.leg1Time}
                />
              </div>
            </fieldset>

            <fieldset className="fieldset">
              <legend>Change of train</legend>
              <div className="form-grid">
                <Field
                  id="trip-change-station"
                  label="Change station"
                  value={values.changeStation}
                  onChange={(value) => update("changeStation", value)}
                  error={fieldErrors.changeStation}
                  placeholder="e.g. NDLS"
                  hint="Where leg 1 ends and leg 2 begins."
                  wide
                />
              </div>
            </fieldset>

            <fieldset className="fieldset">
              <legend>Leg 2 — connecting train</legend>
              <div className="form-grid">
                <Field
                  id="trip-leg2-train"
                  label="Train no. or name"
                  value={values.leg2Train}
                  onChange={(value) => update("leg2Train", value)}
                  error={fieldErrors.leg2Train}
                  placeholder="e.g. 12002"
                  hint="Number or name, e.g. 12002."
                />
                <Field
                  id="trip-leg2-to"
                  label="To (destination)"
                  value={values.leg2To}
                  onChange={(value) => update("leg2To", value)}
                  error={fieldErrors.leg2To}
                  placeholder="e.g. BPL"
                  hint="Name or code, e.g. BPL."
                />
                <Field
                  id="trip-leg2-date"
                  label="Departure date"
                  type="date"
                  value={values.leg2Date}
                  onChange={(value) => update("leg2Date", value)}
                  error={fieldErrors.leg2Date}
                />
                <Field
                  id="trip-leg2-time"
                  label="Departure time (IST)"
                  type="time"
                  value={values.leg2Time}
                  onChange={(value) => update("leg2Time", value)}
                  error={fieldErrors.leg2Time}
                  hint="After midnight? Pick the next day's date."
                />
              </div>
            </fieldset>

            {notice && (
              <p className="notice" role="status">
                {notice}
              </p>
            )}

            <div className="form-actions">
              <button type="submit" className="primary-button" disabled={submitting}>
                {submitting ? "Checking…" : "Create trip"}
              </button>
              <span className="form-actions__note">No account, no sign-in — these details are only used for this trip.</span>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}
