"use client";

import { useActionState, useEffect, useRef } from "react";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import TextField from "@mui/material/TextField";
import { useT } from "next-i18next/client";
import { submitContactForm, type ContactFormState } from "../contact-actions";

const initialState: ContactFormState = { status: "idle" };

export function ContactForm() {
  const { t } = useT("contact");
  const formRef = useRef<HTMLFormElement>(null);
  const [state, formAction, isPending] = useActionState(
    submitContactForm,
    initialState,
  );
  const { status, values, errors } = state;

  useEffect(() => {
    if (state.status !== "invalid") return;
    formRef.current
      ?.querySelector<HTMLElement>('[aria-invalid="true"]')
      ?.focus();
  }, [state]);

  return (
    // noValidate: the server returns translated messages for every field.
    <form
      ref={formRef}
      action={formAction}
      noValidate
      className="flex flex-col gap-5"
    >
      <TextField
        id="contact-name"
        name="name"
        label={t("fields.name")}
        autoComplete="name"
        required
        defaultValue={values?.name}
        error={Boolean(errors?.name)}
        helperText={errors?.name?.[0]}
      />
      <TextField
        id="contact-email"
        name="email"
        type="email"
        label={t("fields.email")}
        autoComplete="email"
        required
        defaultValue={values?.email}
        error={Boolean(errors?.email)}
        helperText={errors?.email?.[0]}
      />
      <TextField
        id="contact-message"
        name="message"
        label={t("fields.message")}
        multiline
        minRows={4}
        required
        defaultValue={values?.message}
        error={Boolean(errors?.message)}
        helperText={errors?.message?.[0]}
      />
      <Button
        type="submit"
        variant="contained"
        size="large"
        disabled={isPending}
        className="self-start"
      >
        {isPending ? t("submitting") : t("submit")}
      </Button>
      <div aria-live="polite">
        {status === "sent" && (
          <Alert severity="success" role="presentation">
            {t("success")}
          </Alert>
        )}
        {status === "failed" && (
          <Alert severity="error" role="presentation">
            {t("failure")}
          </Alert>
        )}
      </div>
    </form>
  );
}
