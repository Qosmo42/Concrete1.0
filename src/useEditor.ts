import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { check } from "./domain/checks";
import { bookmarks, isRuleKey, savedTerms } from "./ruleLibrary";
import { useRuleSession } from "./useRuleSession";
import { canStoreProject, fitsFile, projectJSON } from "./domain/projectFile";
import { focusOf, indexProject, locate, type Focus, type Project } from "./domain/model";
import { download, resume, saveDraft, type Draft, type Snapshot } from "./storage";

export type Mode = "编写" | "全文预览" | "审校";
export type DialogName = "library" | "project" | "mechanic" | "phase" | "templates" | "byPlace" | "export" | "help"
  | "entities" | "tuning" | "instances" | "fromExcerpt" | "reuse" | "lesson" | "paste" | "transcribe" | "manuscript" | "new" | "addPhase" | "addMechanic" | "cases" | null;
export type Panel = "属性" | "注记";
type Mutation = (project: Project, focus: Focus) => void;
type Confirmation = { title: string; detail: string; accept?: () => void };
const snapshot = (draft: Draft) => ({ project: draft.project, focus: draft.focus });

export function useEditor() {
  const [initial] = useState(resume);
  const [draft, setDraft] = useState(initial.draft);
  const rules = useRuleSession();
  const [shelf, setShelf] = useState(() => bookmarks());
  const sharedWords = useMemo(() => savedTerms(shelf.items), [shelf]);
  const refreshShelf = useCallback(() => setShelf(bookmarks()), []);
  useEffect(() => {
    const sync = (event: StorageEvent) => { if (event.key === null || isRuleKey(event.key)) refreshShelf(); };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [refreshShelf]);
  const [warning, setWarning] = useState(initial.warning ?? "");
  const [notice, setNotice] = useState("");
  const [stored, setStored] = useState(!!initial.draft.revision);
  const [mode, setMode] = useState<Mode>("编写");
  const [panel, setPanel] = useState<Panel>("属性");
  const [{ dialog, preset }, setDialog] = useState<{ dialog: DialogName; preset?: string }>({ dialog: null });
  const open = useCallback((dialog: DialogName, preset?: string) => setDialog({ dialog, preset }), []);
  const [confirmation, confirm] = useState<Confirmation>();
  const [entityFocus, setEntityFocus] = useState("");
  const [drawer, setDrawer] = useState<"outline" | "details" | null>(null);
  const history = useRef({ past: [] as Snapshot[], future: [] as Snapshot[], last: "", at: 0 });
  const { project, focus } = draft;
  const selected = locate(project, focus);
  const index = useMemo(() => indexProject(project), [project]);
  const issues = useMemo(() => check(project, index), [project, index]);

  function persist(next: Draft) {
    try {
      const saved = saveDraft(next);
      setDraft(saved.draft);
      setStored(true);
      if (saved.conflict) setWarning("另一窗口更改过该草稿，当前内容已另存为新副本。");
    } catch {
      setDraft(next);
      setStored(false);
      setWarning("本地写入失败，请立即下载工程文件。检查浏览器存储权限或剩余空间。");
    }
  }

  useEffect(() => {
    if (!initial.draft.revision) persist(initial.draft);
  }, [initial]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 2700);
    return () => clearTimeout(timer);
  }, [notice]);
  useEffect(() => {
    if (stored) return;
    const prevent = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = true; };
    window.addEventListener("beforeunload", prevent);
    return () => window.removeEventListener("beforeunload", prevent);
  }, [stored]);

  function checkSize(candidate: Project, before?: Project) {
    if (canStoreProject(candidate, before)) return true;
    confirm({
      title: "工程将超出 4 MiB",
      detail: "这次更改未写入，原稿已保留。请缩短选文，或先备份工程，再移除不需要的对照资料。",
    });
    return false;
  }

  function change(fn: Mutation, group = "") {
    const h = history.current;
    const next = { ...draft, project: structuredClone(project), focus: { ...focus } };
    fn(next.project, next.focus);
    if (!checkSize(next.project, project)) return false;
    next.focus = focusOf(next.project, next.focus);
    if (!group || h.last !== group || Date.now() - h.at > 750) {
      h.past.push(snapshot(draft));
      if (h.past.length > 80) h.past.shift();
    }
    h.last = group;
    h.at = Date.now();
    h.future = [];
    persist(next);
    return true;
  }

  function travel(direction: "past" | "future") {
    const h = history.current;
    const next = h[direction].pop();
    if (!next) return;
    h[direction === "past" ? "future" : "past"].push(snapshot(draft));
    h.last = "";
    persist({ ...draft, ...next });
  }

  function switchDraft(next: Draft) {
    rules.reset();
    history.current = { past: [], future: [], last: "", at: 0 };
    setMode("编写");
    open(null);
    setPanel("属性");
    setDrawer(null);
    setWarning("");
    setNotice("");
    persist(next);
  }

  function select(pos: Partial<Focus>, showDetails = false, tab: Panel = "属性") {
    history.current.last = "";
    setDraft({ ...draft, focus: focusOf(project, pos) });
    setDrawer(showDetails && matchMedia("(max-width: 1020px)").matches ? "details" : null);
    setPanel(tab);
    setMode("编写");
    open(null);
  }

  function openEntities(id = "") {
    setEntityFocus(id);
    open("entities");
  }

  const filename = /^[a-z0-9]+(?:_[a-z0-9]+)*$/.test(project.duty) ? project.duty.slice(0, 80) : "mechanics";
  function saveFile() {
    const body = projectJSON(project);
    download(filename + ".mmw.json", body);
    if (!fitsFile(body)) setWarning("已下载原始备份。当前旧稿超过 4 MiB，请在这里缩减后重新下载，才可导入。");
    setNotice("已请求下载可编辑工程");
  }

  return {
    ...selected, project, focus, checkSize, id: draft.id, index, issues, mode, setMode, panel, setPanel, dialog, preset, open,
    drawer, setDrawer, confirmation, confirm, change, select, switchDraft, filename, saveFile, stored,
    entityFocus, openEntities, shelf, refreshShelf, sharedWords, rules,
    travel, undo: !!history.current.past.length, redo: !!history.current.future.length, warning, setWarning,
    notice, setNotice,
  };
}

export type Editor = ReturnType<typeof useEditor>;
