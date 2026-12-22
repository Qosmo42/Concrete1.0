"use client";

import { useState, type ComponentType, type ReactNode } from "react";
import ClimatePanel from "../climate/ClimatePanel";
import ForestPanel from "../forest/ForestPanel";
import BufferPanel from "./BufferPanel";
import { BufferIcon, ClockIcon, RouteIcon, RulerIcon, ThermometerIcon, TreeIcon } from "./icons";
import IsochronePanel from "./IsochronePanel";
import MeasurePanel from "./MeasurePanel";
import RoutePanel from "./RoutePanel";
import type { PanelProps, PickOwner } from "./shared";

type Menu = { id: PickOwner; label: string; icon: ReactNode };

const FOREST: Menu = { id: "forest", label: "Forest", icon: <TreeIcon /> };

const TOOLS: (Menu & { Panel: ComponentType<PanelProps> })[] = [
  { id: "climate", label: "Climate", icon: <ThermometerIcon />, Panel: ClimatePanel },
  { id: "measure", label: "Measure", icon: <RulerIcon />, Panel: MeasurePanel },
  { id: "route", label: "Directions", icon: <RouteIcon />, Panel: RoutePanel },
  { id: "buffer", label: "Buffer", icon: <BufferIcon />, Panel: BufferPanel },
  { id: "isochrone", label: "Isochrone", icon: <ClockIcon size={18} />, Panel: IsochronePanel },
];

export default function MapSidebar(props: Omit<PanelProps, "active">) {
  const [tool, setTool] = useState<PickOwner>("forest");
  const [collapsed, setCollapsed] = useState(false);

  const choose = (id: PickOwner) => {
    setCollapsed(id === tool && !collapsed);
    if (id === tool) return;
    props.setPickOwner(null);
    setTool(id);
  };

  return (
    <aside className={`sidebar ${collapsed ? "collapsed" : ""}`} aria-label="Map menu">
      <button
        type="button"
        className="sidebar-handle"
        aria-label={collapsed ? "Expand panel" : "Collapse panel"}
        aria-expanded={!collapsed}
        onClick={() => setCollapsed(!collapsed)}
      />
      <nav className="tabs" aria-label="Choose a menu">
        {[FOREST, ...TOOLS].map(({ id, label, icon }) => (
          <button
            key={id}
            type="button"
            aria-expanded={tool === id && !collapsed}
            className={`tab-btn ${tool === id ? "active" : ""}`}
            onClick={() => choose(id)}
          >
            {icon}
            <span>{label}</span>
          </button>
        ))}
      </nav>

      <ForestPanel {...props} active={tool === "forest"} />
      <div className="sidebar-body" hidden={tool === "forest"}>
        {TOOLS.map(({ id, Panel }) => (
          <div key={id} className="tool-panel" hidden={tool !== id}>
            <Panel {...props} active={tool === id} />
          </div>
        ))}
      </div>
    </aside>
  );
}
