import { useState, type ComponentType } from "react";
import { fireEvent, render, screen, cleanup } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Episode } from "@/lib/radio";
const { save } = vi.hoisted(() => ({ save: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({ createFileRoute: () => (options: unknown) => ({ options }), Link: () => null }));
vi.mock("@/components/radio-context", () => ({ useRadio: () => {
  const [queue, update] = useState<Episode[]>(["First", "Second", "Third"].map((title, i) => ({ id: String(i), title, stationId: "morning", duration: 100, sample: false, audioStatus: "ready", publisher: "Show" }) as Episode));
  return { queue, setQueue: (q: Episode[]) => { save(q); update(q); }, recent: [], downloads: {}, speed: 1, current: null };
} }));
import { Route } from "@/routes/_authenticated/queue";
const Queue = Route.options.component as ComponentType;
beforeEach(() => {
  save.mockClear();
  vi.stubGlobal("DOMMatrixReadOnly", class { m42 = 0; });
  class PointerEvent extends MouseEvent { pointerId = 1; }
  vi.stubGlobal("PointerEvent", PointerEvent);
  HTMLElement.prototype.setPointerCapture = vi.fn();
  HTMLElement.prototype.hasPointerCapture = vi.fn().mockReturnValue(true);
  HTMLElement.prototype.releasePointerCapture = vi.fn();
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    const index = Array.from(document.querySelectorAll("[data-queue-id]")).indexOf(this);
    return { top: 200 + index * 100, bottom: 300 + index * 100, left: 0, right: 600, width: 600, height: 100, x: 0, y: 200 + index * 100, toJSON: () => ({}) };
  });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
const ids = () => Array.from(document.querySelectorAll("[data-queue-id]")).map(row => row.getAttribute("data-queue-id"));
describe("Queue drag placement", () => {
  it("previews the new order without saving until drop, then saves once", () => {
    render(<Queue />);
    const handle = screen.getByRole("button", { name: "Drag to reorder First" });
    fireEvent.pointerDown(handle, { button: 0, clientX: 20, clientY: 240 });
    expect(document.querySelector(".queue-drag-ghost")).not.toBeNull();
    fireEvent.pointerMove(document.querySelector(".queue-list")!, { clientX: 20, clientY: 450 });
    expect(ids()).toEqual(["1", "2", "0"]);
    expect(save).not.toHaveBeenCalled();
    fireEvent.pointerUp(document.querySelector(".queue-list")!, { clientX: 20, clientY: 450 });
    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0]?.[0].map((item: Episode) => item.id)).toEqual(["1", "2", "0"]);
    expect(document.querySelector(".queue-drag-ghost")).toBeNull();
  });
  it("cancels a drag without saving or changing the original queue", () => {
    render(<Queue />);
    const handle = screen.getByRole("button", { name: "Drag to reorder First" });
    fireEvent.pointerDown(handle, { button: 0, clientY: 240 });
    fireEvent.pointerMove(document.querySelector(".queue-list")!, { clientY: 450 });
    fireEvent.pointerCancel(document.querySelector(".queue-list")!);
    expect(ids()).toEqual(["0", "1", "2"]);
    expect(save).not.toHaveBeenCalled();
    expect(document.querySelector(".queue-drag-ghost")).toBeNull();
  });
});
