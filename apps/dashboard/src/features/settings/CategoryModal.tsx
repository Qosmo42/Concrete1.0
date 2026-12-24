/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { useState, type FormEvent } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button, Checkbox, Field, IconButton, Input, Modal, Textarea } from "@openmodmail/ui";
import { createCategory, updateCategory } from "../../api/admin";
import { qk } from "../../api/queryKeys";
import type { Category, CategoryFormField } from "../../api/types";
import { errorMessage } from "../../components/QueryState";
import { useApiMutation } from "../../lib/useApiMutation";
import { MAX_FORM_FIELDS, formFieldsProblem, slugKey } from "./validation";
import styles from "../../components/shared.module.css";

export function CategoryModal({
  category,
  onClose,
}: {
  category: Category | null;
  onClose: () => void;
}) {
  const [name, setName] = useState(category?.name ?? "");
  const [description, setDescription] = useState(category?.description ?? "");
  const [fields, setFields] = useState<CategoryFormField[]>(category?.formFields ?? []);
  const [touched, setTouched] = useState(false);

  const m = useApiMutation(
    async (): Promise<void> => {
      const body = {
        name: name.trim(),
        description: description.trim(),
        formFields: fields.map((f) => ({ ...f, label: f.label.trim() })),
      };
      if (category) await updateCategory(category.id, body);
      else await createCategory(body);
    },
    {
      success: category ? "Category saved" : "Category created",
      invalidate: [qk.categories],
      onSuccess: onClose,
      toastError: false,
    },
  );

  const nameErr = name.trim() ? null : "Give the category a name.";
  const fieldsErr = formFieldsProblem(fields);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (!nameErr && !fieldsErr) m.mutate();
  };
  const setField = (i: number, patch: Partial<CategoryFormField>) =>
    setFields((fs) => fs.map((f, j) => (j === i ? { ...f, ...patch } : f)));

  return (
    <Modal
      open
      onClose={onClose}
      title={category ? `Edit ${category.name}` : "New category"}
      dismissible={!m.isPending}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={m.isPending}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="category-form" loading={m.isPending}>
            {category ? "Save" : "Create"}
          </Button>
        </>
      }
    >
      <form id="category-form" className={styles.form} onSubmit={submit} noValidate>
        <Field label="Name" required error={touched ? nameErr : null}>
          <Input
            value={name}
            maxLength={40}
            onChange={(e) => setName(e.target.value)}
            data-autofocus
          />
        </Field>
        <Field label="Description" hint="Shown to people choosing a category in Discord.">
          <Textarea
            rows={2}
            maxLength={200}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </Field>
        <fieldset className={styles.group}>
          <legend>Thread form questions</legend>
          <p
            className="text-sm"
            style={{ margin: "0 0 var(--space-3)", color: "var(--text-secondary)" }}
          >
            Optional. Asked in a Discord pop-up before the ticket opens (up to {MAX_FORM_FIELDS}).
          </p>
          {fields.map((f, i) => (
            <div key={i} className={styles.formRow}>
              <Field label={`Question ${i + 1}`}>
                <Input
                  value={f.label}
                  maxLength={80}
                  onChange={(e) =>
                    setField(i, { label: e.target.value, key: slugKey(e.target.value) })
                  }
                />
              </Field>
              <Checkbox
                label="Required"
                checked={f.required}
                onChange={(e) => setField(i, { required: e.target.checked })}
              />
              <IconButton
                label={`Remove question ${i + 1}`}
                icon={<Trash2 size={16} />}
                onClick={() => setFields((fs) => fs.filter((_, j) => j !== i))}
              />
            </div>
          ))}
          {fields.length < MAX_FORM_FIELDS && (
            <Button
              variant="secondary"
              leftIcon={<Plus size={14} />}
              onClick={() => setFields((fs) => [...fs, { key: "", label: "", required: false }])}
            >
              Add question
            </Button>
          )}
          {touched && fieldsErr && (
            <p role="alert" className="text-sm" style={{ color: "var(--danger)" }}>
              {fieldsErr}
            </p>
          )}
        </fieldset>
        {m.isError && (
          <p role="alert" className="text-sm" style={{ color: "var(--danger)" }}>
            {errorMessage(m.error)}
          </p>
        )}
      </form>
    </Modal>
  );
}
