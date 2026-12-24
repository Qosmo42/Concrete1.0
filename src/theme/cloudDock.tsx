import { afterPatch, ConfirmModal, DialogButton, getReactInstance, showModal } from "@decky/ui";
import {
  cloneElement,
  isValidElement,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactElement,
  type ReactNode,
} from "react";
import { roleSelector, type RoleSelectors } from "./discovery";

type Props = {
  className?: string;
  children?: ReactNode;
  focusable?: boolean;
  onActivate?: (event?: unknown) => void;
};
type Fiber = {
  return?: Fiber;
  alternate?: Fiber;
  elementType?: { render?: (...args: unknown[]) => unknown };
  type?: { render?: (...args: unknown[]) => unknown };
  memoizedProps?: Props;
  stateNode?: { forceUpdate?: () => void; current?: Fiber };
};
function classMatcher(selector: string) {
  // Reuse one detached probe during this synchronous traversal only. Retain
  // exactly the browser's selector-matching semantics, without per-node DOM allocations.
  let probe: HTMLDivElement | undefined;
  return (className: string | undefined) => {
    if (!className) return false;
    probe ??= document.createElement("div");
    probe.className = className;
    return probe.matches(selector);
  };
}
function currentFiber(element: Element): Fiber | undefined {
  const fiber = getReactInstance(element) as Fiber | undefined;
  if (!fiber) return;
  let root = fiber;
  while (root.return) root = root.return;
  return root.stateNode?.current && root.stateNode.current !== root
    ? (fiber.alternate ?? fiber)
    : fiber;
}
function nativeAction(status: Element, selector: string): Props | undefined {
  const matches = classMatcher(selector);
  for (let fiber = currentFiber(status); fiber; fiber = fiber.return) {
    const props = fiber.memoizedProps;
    if (
      props &&
      typeof props.focusable === "boolean" &&
      typeof props.onActivate === "function" &&
      matches(props.className)
    )
      return props;
  }
  return undefined;
}

/** Insert only in the verified native AppButtons element. No transplanted DOM or nested React root. */
export function insertCloudControl(tree: unknown, buttons: string, control: ReactElement): unknown {
  const matches = classMatcher(buttons);
  const visit = (node: unknown): unknown => {
    if (!isValidElement<Props>(node)) return node;
    const children = Array.isArray(node.props.children)
      ? node.props.children
      : [node.props.children];
    if (matches(node.props.className)) {
      if (children.some((child) => isValidElement(child) && child.key === "ff-cloud")) return node;
      return cloneElement(node, undefined, [control, ...children]);
    }
    let changed = false;
    const next = children.map((child) => {
      const result = visit(child);
      if (result !== child) changed = true;
      return result as ReactNode;
    });
    return changed ? cloneElement(node, undefined, next) : node;
  };
  return visit(tree);
}

function CloudButton({ roles, owner }: { roles: RoleSelectors; owner: CloudDock }) {
  const ref = useRef<HTMLSpanElement>(null);
  const statusRef = useRef<HTMLElement | null>(null);
  const [text, setText] = useState("");
  const [actionable, setActionable] = useState(false);
  // The route-scoped owner is already disposed for any disabled setting.
  // Do not subscribe a possibly retained native React child to the global store.
  const active = useSyncExternalStore(owner.subscribe, owner.isActive);
  const cloudSel = roleSelector(roles, "detailCloud") || ":not(*)";
  const rootSel = roleSelector(roles, "detailRoot") || ":not(*)";
  useLayoutEffect(() => {
    if (!active || !ref.current) return;
    const root = ref.current.closest(rootSel);
    if (!root) return;
    const win = root.ownerDocument.defaultView!;
    function sync() {
      owner.measureStatus(readStatus);
    }
    function readStatus() {
      const status = root!.querySelector<HTMLElement>(`:scope > :is(${cloudSel})`);
      if (statusRef.current !== status) {
        statusRef.current?.removeAttribute("data-ff-cloud-source");
        statusRef.current = status;
      }
      const label = status?.textContent?.trim() || "";
      const action = status && nativeAction(status, cloudSel);
      // If the native action handler cannot be found, keep the original status
      // available instead of replacing a potentially actionable conflict.
      if (!status || !label || !action || !DialogButton) {
        setText("");
        setActionable(false);
        status?.removeAttribute("data-ff-cloud-source");
        return;
      }
      setText(label);
      setActionable(!!action.focusable);
      if (
        ref.current?.querySelector(".ff-cloud-button") &&
        status.getAttribute("data-ff-cloud-source") !== ""
      )
        status.setAttribute("data-ff-cloud-source", "");
    }
    // Native source focusability is reflected by its class, and native
    // cloud state by its text. Ignore our own button renders and unrelated
    // action-row updates. No polling or repeated fiber traversal on Home.
    const observer = new win.MutationObserver((records) => {
      if (
        records.some(
          (record) => record.target === root || !!statusRef.current?.contains(record.target),
        )
      )
        sync();
    });
    observer.observe(root, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ["class"],
    });
    sync();
    return () => {
      observer.disconnect();
      statusRef.current?.removeAttribute("data-ff-cloud-source");
      statusRef.current = null;
    };
  }, [active, cloudSel, rootSel, owner]);
  // Hide the source only after React has committed the genuine native button.
  useLayoutEffect(() => {
    if (active && text && ref.current?.querySelector(".ff-cloud-button"))
      statusRef.current?.setAttribute("data-ff-cloud-source", "");
    return () => statusRef.current?.removeAttribute("data-ff-cloud-source");
  }, [active, text, actionable]);
  const click = () => {
    const source = statusRef.current;
    const native = source && nativeAction(source, cloudSel);
    if (!native) return;
    if (native.focusable) {
      native.onActivate?.();
    } else {
      showModal(
        <ConfirmModal
          strTitle="Steam Cloud"
          strDescription={source.textContent?.trim() || text}
          strOKButtonText="Close"
          bAlertDialog
        />,
        ref.current ?? undefined,
      );
    }
  };
  if (!active) return null;
  return (
    <span ref={ref} className={active && text ? "ff-cloud-slot" : "ff-cloud-anchor"}>
      {active && text && (
        <DialogButton
          className={actionable ? "ff-cloud-button ff-cloud-warning" : "ff-cloud-button"}
          focusable
          onClick={click}
        >
          <svg
            viewBox="0 0 24 24"
            width="22"
            height="22"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            aria-hidden
          >
            <path d="M7 18H18A4 4 0 0 0 18 10H17A6 6 0 0 0 5 11A3.5 3.5 0 0 0 7 18Z" />
          </svg>
          <span className="ff-cloud-label">{text}</span>
        </DialogButton>
      )}
    </span>
  );
}

/** The Steam action row is a forwardRef. Patch its live type, preserving ref and native navigation context. */
export class CloudDock {
  private patches = new Map<object, { unpatch(): void }>();
  private observer: MutationObserver;
  private pending = 0;
  private disposed = false;
  private roots: readonly HTMLElement[] = [];
  private scanCount = 0;
  private statusSyncs = 0;
  private maxStatusSyncMs = 0;
  measureStatus(run: () => void) {
    if (this.disposed) return;
    this.statusSyncs++;
    const started = performance.now();
    try {
      run();
    } finally {
      this.maxStatusSyncMs = Math.max(this.maxStatusSyncMs, performance.now() - started);
    }
  }
  private listeners = new Set<() => void>();
  isActive = () => !this.disposed;
  subscribe = (listener: () => void) => {
    if (this.disposed) return () => {};
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  constructor(
    private doc: Document,
    private roles: RoleSelectors,
  ) {
    this.observer = new doc.defaultView!.MutationObserver((records) => {
      const row = roleSelector(this.roles, "detailActionRow") || ":not(*)";
      const buttons = roleSelector(this.roles, "detailButtons") || ":not(*)";
      const structural = [row, buttons].join(",");
      if (
        !records.some((record) =>
          [...record.addedNodes, ...record.removedNodes].some(
            (node) =>
              node.nodeType === 1 &&
              ((node as Element).matches(structural) ||
                (node as Element).querySelector(structural)),
          ),
        )
      )
        return;
      if (!this.pending)
        this.pending = doc.defaultView!.requestAnimationFrame(() => {
          this.pending = 0;
          this.scan();
        });
    });
  }
  setRoots(roots: readonly HTMLElement[]) {
    if (this.disposed) return;
    this.observer.disconnect();
    this.roots = roots;
    for (const root of roots) this.observer.observe(root, { childList: true, subtree: true });
    this.scan();
  }
  scan() {
    if (this.disposed || !DialogButton || !getReactInstance) return;
    const rowSel = roleSelector(this.roles, "detailActionRow");
    const buttonSel = roleSelector(this.roles, "detailButtons");
    const rootSel = roleSelector(this.roles, "detailRoot");
    if (!rowSel || !buttonSel || !rootSel) return;
    this.scanCount++;
    for (const row of this.roots.flatMap((root) => [...root.querySelectorAll(rowSel)])) {
      if (!row.closest(rootSel) || !row.querySelector(`:scope > :is(${buttonSel})`)) continue;
      for (let fiber = currentFiber(row); fiber; fiber = fiber.return) {
        const target = fiber.elementType ?? fiber.type;
        if (!target || typeof target.render !== "function") continue;
        if (this.patches.has(target)) break;
        const source = target.render.toString();
        // These two semantic prop names uniquely identify the verified B_r row,
        // independent of minified symbol names and CSS hashes.
        if (!source.includes("bShowStreamingSelector") || !source.includes("statusPanelType"))
          continue;
        try {
          const patch = afterPatch(target, "render", (_, result) =>
            this.disposed
              ? result
              : insertCloudControl(
                  result,
                  buttonSel,
                  <CloudButton key="ff-cloud" roles={this.roles} owner={this} />,
                ),
          );
          this.patches.set(target, patch);
          // The row may have mounted before the plugin observed it. Ask its nearest
          // owning class to render normally; future mounts use the patched type.
          for (let parent = fiber.return; parent; parent = parent.return) {
            if (typeof parent.stateNode?.forceUpdate === "function") {
              parent.stateNode.forceUpdate();
              break;
            }
          }
        } catch (error) {
          console.warn("[Frosted Fluorite] Native Cloud dock unavailable", error);
        }
        break;
      }
    }
  }
  report() {
    return {
      patchedRows: this.patches.size,
      activeRoots: this.roots.length,
      scans: this.scanCount,
      statusSyncs: this.statusSyncs,
      maxStatusSyncMs: Math.round(this.maxStatusSyncMs * 100) / 100,
      mountedButtons: this.doc.querySelectorAll(".ff-cloud-button").length,
      nativeFallbacks:
        this.doc.querySelectorAll(roleSelector(this.roles, "detailCloud") || ":not(*)").length -
        this.doc.querySelectorAll("[data-ff-cloud-source]").length,
    };
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.observer.disconnect();
    const oldRoots = this.roots;
    this.roots = [];
    try {
      if (this.pending) this.doc.defaultView?.cancelAnimationFrame(this.pending);
    } catch {
      /* destroyed native view */
    }
    this.pending = 0;
    for (const patch of this.patches.values())
      try {
        patch.unpatch();
      } catch {
        /* Steam replaced type */
      }
    this.patches.clear();
    for (const root of oldRoots)
      for (const source of root.querySelectorAll("[data-ff-cloud-source]"))
        source.removeAttribute("data-ff-cloud-source");
    for (const listener of this.listeners) {
      try {
        listener();
      } catch {
        /* native React tree may be destroyed */
      }
    }
    this.listeners.clear();
  }
}
