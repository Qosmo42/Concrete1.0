import { useState, useEffect, useRef } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Plus, Upload, History, Pencil, Archive } from "lucide-react";
import { Dataset } from "../types";
import { api, useData, number } from "../api/client";
import Card, { Notice } from "../components/NeonCard";
export default function DatasetsPage() {
  const [params, change] = useSearchParams(),
    [edit, open] = useState<Partial<Dataset> | null>(
      params.has("new") ? {} : null,
    ),
    [archive, setArchive] = useState(false),
    [term, search] = useState(""),
    [sort, order] = useState("recent"),
    [page, setPage] = useState(1),
    [err, msg] = useState("");
  const { data, error, refresh } = useData(
    "datasets?search=" +
      encodeURIComponent(term) +
      "&sort=" +
      sort +
      "&page=" +
      page,
  );
  const modal = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (edit) modal.current?.showModal();
    else modal.current?.close();
    msg("");
  }, [edit]);
  function close() {
    open(null);
    change({});
    setArchive(false);
  }
  return (
    <>
      <div className="row spread">
        <h1>Datasets</h1>
        <button onClick={() => open({})}>
          <Plus />
          New dataset
        </button>
      </div>
      <div className="row">
        <input
          aria-label="Search"
          placeholder="Search datasets"
          value={term}
          onChange={(e) => {
            search(e.target.value);
            setPage(1);
          }}
        />
        <select
          aria-label="Sort"
          value={sort}
          onChange={(e) => order(e.target.value)}
        >
          <option value="recent">Recently updated</option>
          <option value="name">Name</option>
          <option value="score">Highest score</option>
        </select>
      </div>
      <Notice text={error} />
      {data && !data.total && <p>No matching datasets.</p>}
      {data?.items.map((x: Dataset) => (
        <Card key={x.dataset_id}>
          <div className="row spread">
            <h2>{x.dataset_name}</h2>
            <strong className="cyan">{number(x.last_quality_score)}</strong>
          </div>
          <p>
            {x.description || x.schema_policy} ·{" "}
            {x.last_run_status || "Ready for upload"}
          </p>
          <div className="row">
            <Link className="btn" to={"/upload/" + x.dataset_id}>
              <Upload />
              Upload
            </Link>
            <Link to={"/history/" + x.dataset_id}>
              <History />
              History
            </Link>
            <button className="ghost" onClick={() => open(x)}>
              <Pencil />
              Edit
            </button>
            <button
              className="ghost"
              onClick={() => {
                setArchive(true);
                open(x);
              }}
            >
              <Archive />
              Archive
            </button>
          </div>
        </Card>
      ))}
      {data?.total > 20 && (
        <div className="row">
          <button disabled={page === 1} onClick={() => setPage(page - 1)}>
            Previous
          </button>
          {page}
          <button
            disabled={20 * page >= data.total}
            onClick={() => setPage(page + 1)}
          >
            Next
          </button>
        </div>
      )}
      <dialog ref={modal} onCancel={close}>
        {edit && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const form = new FormData(e.currentTarget);
              const b = Object.fromEntries(form);
              try {
                await api(
                  "datasets" + (edit.dataset_id ? "/" + edit.dataset_id : ""),
                  archive ? "DELETE" : edit.dataset_id ? "PATCH" : "POST",
                  archive ? {} : { ...b, notify: form.has("notify") },
                );
                close();
                setPage(1);
                search("");
                refresh();
              } catch (x: any) {
                msg(x.message);
              }
            }}
          >
            <h2>
              {archive
                ? "Archive " + edit.dataset_name + "?"
                : edit.dataset_id
                  ? "Edit dataset"
                  : "Create dataset"}
            </h2>
            {!archive && (
              <>
                <label>
                  Dataset name
                  <input
                    required
                    name="name"
                    maxLength={100}
                    defaultValue={edit.dataset_name}
                  />
                </label>
                <label>
                  Description
                  <input
                    name="description"
                    maxLength={500}
                    defaultValue={edit.description}
                  />
                </label>
                <label>
                  Schema policy
                  <select
                    name="schema_policy"
                    defaultValue={edit.schema_policy}
                  >
                    {["STRICT", "COMPATIBLE", "FLEXIBLE"].map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                </label>
                <label className="row">
                  <input
                    type="checkbox"
                    name="notify"
                    defaultChecked={!!edit.notification_email}
                  />
                  Email summaries
                </label>
              </>
            )}
            <Notice text={err} />
            <div className="row">
              <button>
                {archive
                  ? "Confirm archive"
                  : edit.dataset_id
                    ? "Save"
                    : "Create"}
              </button>
              <button type="button" className="ghost" onClick={close}>
                Cancel
              </button>
            </div>
          </form>
        )}
      </dialog>
    </>
  );
}
