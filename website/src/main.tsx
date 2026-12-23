import { createRoot, hydrateRoot } from "react-dom/client";
import { createAgent, registerTools } from "@ui-sdk/react/agent";
import { App } from "./App";
import "./style.css";
const agent = createAgent();
const dispose = registerTools(agent, {
  allow: (step) =>
    step.action !== "press" ||
    confirm("Allow the agent to press this control?"),
});
if (import.meta.hot) import.meta.hot.dispose(dispose);
if (import.meta.env.DEV) Object.assign(window, { agent });
const root = document.getElementById("root")!;
const url =
  location.pathname.replace(/(index\.html|\/*)$/, "").replace(/\/$/, "") + "/";
const app = <App url={url} article={root.querySelector(".prose")?.innerHTML} />;
if (root.hasChildNodes()) hydrateRoot(root, app);
else createRoot(root).render(app);
