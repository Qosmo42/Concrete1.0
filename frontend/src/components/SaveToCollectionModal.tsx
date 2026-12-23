import { useEffect, useState } from "react";
import { FolderPlus, Plus } from "lucide-react";
import { api, errorMessage, type Collection } from "../lib/api";
import { useToast } from "./Toast";
import { Button, Field, Modal } from "./ui";

/** Modal that saves a request into an existing collection or a brand-new one. */
export function SaveToCollectionModal({
  open,
  onClose,
  defaultName,
  defaultCollectionId,
  onSave,
}: {
  open: boolean;
  onClose: () => void;
  defaultName: string;
  defaultCollectionId?: number | null;
  onSave: (collectionId: number, name: string) => Promise<void>;
}) {
  const toast = useToast();
  const [collections, setCollections] = useState<Collection[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selected, setSelected] = useState<number | null>(defaultCollectionId ?? null);
  const [name, setName] = useState(defaultName);
  const [newName, setNewName] = useState("");
  const [creating, setCreating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setName(defaultName);
    setFormError(null);
    setNewName("");
    setLoading(true);
    api
      .listCollections()
      .then((result) => {
        setCollections(result.items);
        setSelected((current) => {
          if (defaultCollectionId && result.items.some((item) => item.id === defaultCollectionId)) return defaultCollectionId;
          if (current && result.items.some((item) => item.id === current)) return current;
          return result.items[0]?.id ?? null;
        });
        setLoadError(null);
      })
      .catch((error) => setLoadError(errorMessage(error)))
      .finally(() => setLoading(false));
  }, [open, defaultName, defaultCollectionId]);

  const createCollection = async () => {
    const trimmed = newName.trim();
    if (!trimmed) {
      setFormError("Enter a name for the new collection.");
      return;
    }
    setCreating(true);
    setFormError(null);
    try {
      const created = await api.createCollection({ name: trimmed, description: "" });
      setCollections((current) => [...current, created].sort((a, b) => a.name.localeCompare(b.name)));
      setSelected(created.id);
      setNewName("");
      toast.success("Collection created", created.name);
    } catch (error) {
      setFormError(errorMessage(error));
    } finally {
      setCreating(false);
    }
  };

  const submit = async () => {
    if (!selected) {
      setFormError("Choose a collection, or create one first.");
      return;
    }
    if (!name.trim()) {
      setFormError("Give the saved request a name.");
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      await onSave(selected, name.trim());
      onClose();
    } catch (error) {
      setFormError(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={saving ? () => undefined : onClose}
      title="Save request to collection"
      description="Saved requests keep their structure, but secrets are masked before they are stored."
      size="md"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button variant="primary" onClick={submit} loading={saving} disabled={loading || collections.length === 0}>
            Save request
          </Button>
        </>
      }
    >
      {loadError ? <p className="mb-4 rounded-lg border border-rose-500/30 bg-rose-500/8 px-3 py-2 text-[12.5px] text-rose-200">{loadError}</p> : null}
      <div className="space-y-4">
        <Field label="Request name">
          <input className="input" value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. List customers" autoFocus />
        </Field>

        <div>
          <span className="label">Collection</span>
          {loading ? (
            <p className="text-[12.5px] text-mist-500">Loading collections…</p>
          ) : collections.length === 0 ? (
            <p className="rounded-lg border border-ink-750/80 bg-ink-925/70 px-3 py-2.5 text-[12.5px] text-mist-400">
              You don't have any collections yet. Create one below to save this request.
            </p>
          ) : (
            <div className="scroll-thin max-h-52 space-y-1.5 overflow-y-auto pr-1">
              {collections.map((collection) => (
                <label
                  key={collection.id}
                  className={
                    "flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2.5 transition-colors " +
                    (selected === collection.id ? "border-signal-400/50 bg-signal-400/8" : "border-ink-750/80 bg-ink-925/60 hover:border-ink-600")
                  }
                >
                  <input
                    type="radio"
                    name="collection"
                    className="h-4 w-4 accent-signal-400"
                    checked={selected === collection.id}
                    onChange={() => setSelected(collection.id)}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-medium text-mist-100">{collection.name}</span>
                    <span className="block text-[11.5px] text-mist-500">
                      {collection.request_count} {collection.request_count === 1 ? "request" : "requests"}
                    </span>
                  </span>
                </label>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-dashed border-ink-700 bg-ink-925/50 p-3.5">
          <p className="label flex items-center gap-1.5">
            <FolderPlus className="h-3.5 w-3.5 text-signal-300" />
            New collection
          </p>
          <div className="flex gap-2">
            <input
              className="input"
              placeholder="e.g. Payments — core flows"
              value={newName}
              onChange={(event) => setNewName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  void createCollection();
                }
              }}
            />
            <Button onClick={createCollection} loading={creating} icon={Plus} disabled={!newName.trim()}>
              Create
            </Button>
          </div>
        </div>

        {formError ? <p className="text-[12.5px] text-rose-300">{formError}</p> : null}
      </div>
    </Modal>
  );
}
