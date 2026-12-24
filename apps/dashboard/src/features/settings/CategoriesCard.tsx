/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Badge, Button, Card, ConfirmDialog, IconButton, Skeleton, Table } from "@openmodmail/ui";
import { deleteCategory } from "../../api/admin";
import { qk } from "../../api/queryKeys";
import type { Category } from "../../api/types";
import { useAuth } from "../../auth/context";
import { ErrorBlock } from "../../components/QueryState";
import { useApiMutation } from "../../lib/useApiMutation";
import { CategoryModal } from "./CategoryModal";
import { useCategories } from "./hooks";
import styles from "../../components/shared.module.css";

export function CategoriesCard() {
  const { can } = useAuth();
  const manage = can("settings.manage");
  const q = useCategories();
  const [editing, setEditing] = useState<Category | "new" | null>(null);
  const [target, setTarget] = useState<Category | null>(null);
  const remove = useApiMutation((id: string) => deleteCategory(id), {
    success: "Category deleted",
    invalidate: [qk.categories],
    onSuccess: () => setTarget(null),
    onError: () => setTarget(null),
  });

  return (
    <Card padded={false}>
      <div className={styles.toolbar} style={{ padding: "var(--space-4) var(--space-4) 0" }}>
        <h2 className="text-md" style={{ margin: 0, flex: 1 }}>
          Thread categories
        </h2>
        {manage && (
          <Button
            variant="secondary"
            leftIcon={<Plus size={14} />}
            onClick={() => setEditing("new")}
          >
            New category
          </Button>
        )}
      </div>
      {q.isPending ? (
        <Skeleton width="100%" height={120} />
      ) : q.isError ? (
        <ErrorBlock error={q.error} onRetry={() => void q.refetch()} />
      ) : (
        <Table caption="Thread categories">
          <thead>
            <tr>
              <th>Name</th>
              <th>Form questions</th>
              <th>
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {q.data.map((c) => (
              <tr key={c.id}>
                <td>
                  <span className={styles.personName}>{c.name}</span>
                  {c.description && <span className={styles.sub}>{c.description}</span>}
                </td>
                <td>
                  {c.formFields.length > 0 ? (
                    <Badge>{c.formFields.length} questions</Badge>
                  ) : (
                    "None"
                  )}
                </td>
                <td>
                  <div className={styles.rowActions}>
                    <IconButton
                      label={`Edit ${c.name}`}
                      icon={<Pencil size={16} />}
                      disabled={!manage}
                      onClick={() => setEditing(c)}
                    />
                    <IconButton
                      label={`Delete ${c.name}`}
                      icon={<Trash2 size={16} />}
                      disabled={!manage}
                      onClick={() => setTarget(c)}
                    />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      {editing !== null && (
        <CategoryModal
          key={editing === "new" ? "new" : editing.id}
          category={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
      <ConfirmDialog
        open={target !== null}
        danger
        title={`Delete ${target?.name ?? "category"}?`}
        description="Existing threads keep their history but lose this category."
        confirmLabel="Delete category"
        loading={remove.isPending}
        onConfirm={() => target && remove.mutate(target.id)}
        onCancel={() => setTarget(null)}
      />
    </Card>
  );
}
