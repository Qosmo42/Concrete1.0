import { definePlugin } from "@decky/api";
import { Preferences } from "./components/Preferences";
import { store } from "./store";
import { engine } from "./theme/engine";
import logo from "virtual:ff-wordmark";

export default definePlugin(() => {
  store.activate();
  engine.start(logo);
  void store.load();
  return {
    name: "Frosted Fluorite",
    titleView: <div>Frosted Fluorite</div>,
    content: <Preferences />,
    icon: (
      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" aria-hidden>
        <path d="M12 2 21 8v8l-9 6-9-6V8l9-6Z" fill="#8171c5" stroke="#d1c5ff" strokeWidth="1.2" />
        <path d="m3 8 9 5 9-5M12 13v9M12 2v11" stroke="#e8e1ff" strokeWidth="1.2" />
      </svg>
    ),
    onDismount() {
      store.dispose();
      engine.dispose();
    },
  };
});
