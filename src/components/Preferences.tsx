import {
  ButtonItem,
  DropdownItem,
  PanelSection,
  PanelSectionRow,
  SliderField,
  TextField,
  ToggleField,
} from "@decky/ui";
import { callable, toaster } from "@decky/api";
import { useEffect, useRef, useState } from "react";
import { DEFAULTS, type Settings } from "../settings";
import { store, useSaveStatus, useSettings } from "../store";
import { engine, type CompatibilityReport } from "../theme/engine";
import type { DiagnosticMode } from "../theme/diagnostics";

type Page = "main" | "home" | "appearance" | "details" | "notifications" | "advanced";
const saveDiagnostics = callable<[object], string>("save_diagnostics");
const choices = <T extends string | number>(entries: readonly (readonly [T, string])[]) =>
  entries.map(([data, label]) => ({ data, label }));

function Choice<K extends keyof Settings>({
  name,
  label,
  options,
  description,
}: {
  name: K;
  label: string;
  options: { data: unknown; label: string }[];
  description?: string;
}) {
  const value = useSettings()[name];
  return (
    <PanelSectionRow>
      <DropdownItem
        label={label}
        description={description}
        rgOptions={options}
        selectedOption={value}
        onChange={(option) => store.update({ [name]: option.data } as Partial<Settings>)}
      />
    </PanelSectionRow>
  );
}

function Toggle<K extends keyof Settings>({
  name,
  label,
  description,
}: {
  name: K;
  label: string;
  description?: string;
}) {
  const value = useSettings()[name];
  return (
    <PanelSectionRow>
      <ToggleField
        label={label}
        description={description}
        checked={value === true}
        onChange={(checked) => store.update({ [name]: checked } as Partial<Settings>)}
      />
    </PanelSectionRow>
  );
}

function Slider<K extends keyof Settings>({
  name,
  label,
  min,
  max,
  step = 1,
  suffix = "",
  description,
}: {
  name: K;
  label: string;
  min: number;
  max: number;
  step?: number;
  suffix?: string;
  description?: string;
}) {
  const value = useSettings()[name];
  return (
    <PanelSectionRow>
      <SliderField
        label={label}
        description={description}
        value={typeof value === "number" ? value : min}
        min={min}
        max={max}
        step={step}
        showValue
        valueSuffix={suffix}
        resetValue={Number(DEFAULTS[name])}
        onChange={(next) => store.update({ [name]: next } as Partial<Settings>, true)}
      />
    </PanelSectionRow>
  );
}

function SectionLink({ children, onClick }: { children: string; onClick: () => void }) {
  return (
    <PanelSectionRow>
      <ButtonItem layout="below" onClick={onClick}>
        {children}
      </ButtonItem>
    </PanelSectionRow>
  );
}

function HomeSettings() {
  return (
    <PanelSection title="Steam Home">
      <Toggle
        name="home"
        label="Theme native carousel"
        description="Uses Big Art while active. Your Steam preference stays unchanged."
      />
      <Choice
        name="feed"
        label="Home feed"
        options={choices([
          ["page", "Down to open"],
          ["hidden", "Hidden"],
        ])}
        description="What's New, Friends and Recommended"
      />
      <Slider name="carouselGap" label="Cover spacing" min={4} max={28} step={2} suffix=" px" />
      <Toggle name="reflection" label="Subtle cover reflection" />
      <Toggle name="shine" label="Quick shine on focus" />
      <Toggle name="branding" label="Bazzite wordmark" />
    </PanelSection>
  );
}

function LookSettings() {
  const settings = useSettings();
  return (
    <PanelSection title="Glass and focus">
      <Choice
        name="accent"
        label="Accent color"
        options={choices([
          ["violet", "Bazzite violet"],
          ["blue", "Ice blue"],
          ["teal", "Teal"],
          ["emerald", "Emerald"],
          ["rose", "Rose"],
          ["amber", "Amber"],
          ["custom", "Custom"],
        ])}
      />
      {settings.accent === "custom" && <CustomColor />}
      <Slider name="tint" label="Color tint" min={0} max={65} step={5} suffix="%" />
      <Slider name="opacity" label="Panel opacity" min={30} max={100} step={5} suffix="%" />
      <Slider name="blur" label="Frost strength" min={0} max={36} step={2} suffix=" px" />
      <Slider name="radius" label="Corner radius" min={0} max={28} step={2} suffix=" px" />
      <Slider name="focusScale" label="Cover zoom" min={100} max={110} suffix="%" />
      <Slider
        name="animation"
        label="Transition duration"
        min={0}
        max={400}
        step={20}
        suffix=" ms"
      />
      <Toggle
        name="reducedEffects"
        label="Reduced effects"
        description="Disable blur and visual animations."
      />
    </PanelSection>
  );
}

function CustomColor() {
  const settings = useSettings();
  const [text, setText] = useState(settings.customAccent);
  return (
    <PanelSectionRow>
      <TextField
        label="Hex color"
        value={text}
        placeholder="#a18bff"
        onChange={(event) => {
          const value = event.target.value.slice(0, 7);
          setText(value);
          if (/^#[0-9a-f]{6}$/i.test(value)) store.update({ customAccent: value });
        }}
        description="Use a six-digit hex value."
      />
    </PanelSectionRow>
  );
}

function NotificationSettings() {
  return (
    <PanelSection title="Notifications">
      <Toggle name="notifications" label="Frosted notifications" />
      <Choice
        name="notificationPosition"
        label="Position"
        options={choices([
          ["bottom-center", "Bottom center"],
          ["top-center", "Top center"],
          ["top-left", "Top left"],
          ["top-right", "Top right"],
          ["bottom-left", "Bottom left"],
          ["bottom-right", "Bottom right"],
          ["steam", "Steam default"],
        ])}
        description="Positioning is applied only to compatible native toast hosts."
      />
      <Slider name="notificationSize" label="Size" min={80} max={125} step={5} suffix="%" />
      <Slider name="notificationOpacity" label="Opacity" min={55} max={100} step={5} suffix="%" />
      <SectionLink
        onClick={() =>
          toaster.toast({ title: "Frosted Fluorite", body: "Notification preview", duration: 3500 })
        }
      >
        Preview notification
      </SectionLink>
    </PanelSection>
  );
}

function Advanced() {
  const [report, setReport] = useState<CompatibilityReport>();
  const [mode, setMode] = useState(() => engine.getDiagnosticMode());
  const [message, setMessage] = useState("");
  const [trailerMessage, setTrailerMessage] = useState("");
  const [homeMessage, setHomeMessage] = useState("");
  return (
    <>
      <PanelSection title="Session coverage">
        <small>
          These switches control section-specific styling. The base palette stays active until the
          theme is disabled.
        </small>
        <Toggle name="library" label="Library" />
        <Toggle name="menus" label="Steam menu, power and dialogs" />
        <Toggle name="qam" label="Quick Access Menu" />
        <Toggle name="settings" label="Settings, downloads and controls" />
        <Toggle name="keyboard" label="On-screen keyboard" />
      </PanelSection>
      <PanelSection title="Temporary performance investigation">
        <PanelSectionRow>
          <DropdownItem
            label="Diagnostic mode"
            description="Normal uses native frost. Other modes are temporary A/B tests; they never save to your settings."
            rgOptions={choices([
              ["normal", "Normal (native frost)"],
              ["legacy-frost", "Previous frost (0.5.7)"],
              ["visible-scrims", "Skip blur on closed menus"],
              ["overlay-only", "Frost active overlays only"],
              ["content-frost", "Content frost (no backdrop filters)"],
              ["no-palette", "Skip native palette"],
              ["no-keepalive", "Pause periodic refresh"],
              ["fast-keepalive", "Previous full refresh (every 2.5s)"],
              ["no-global-watchers", "Pause power/toast watchers"],
              ["no-backdrops", "Disable backdrop filters"],
              ["clean-css-only", "Clean details CSS only (skip layout/Cloud runtime)"],
              ["static-css", "Static theme CSS (pause automatic runtime and palette)"],
            ])}
            selectedOption={mode}
            onChange={(option) => {
              const next = option.data as DiagnosticMode;
              engine.setDiagnosticMode(next);
              setMode(next);
            }}
          />
        </PanelSectionRow>
        <PanelSectionRow>
          <small>
            Content frost blurs the native page only when a menu is open, without theme backdrop
            filters. Compare appearance and navigation; other modes may temporarily alter coverage.
          </small>
        </PanelSectionRow>
      </PanelSection>
      <PanelSection title="Home transition investigation">
        <PanelSectionRow>
          <small>
            Start once and reproduce the flash twice in Normal mode. Switch to Static theme CSS and
            repeat, then disable the theme and repeat with native Big Art Mode on. Save within two
            minutes. Static mode temporarily changes coverage and does not save settings. No game
            names, IDs, raw script names or URLs are saved.
          </small>
        </PanelSectionRow>
        <PanelSectionRow>
          <ButtonItem
            onClick={() => {
              setHomeMessage(
                engine.beginHomeTransition()
                  ? "Capture started. Close the menu and reproduce."
                  : "Could not find Steam's main window.",
              );
            }}
          >
            Start Home transition capture
          </ButtonItem>
        </PanelSectionRow>
        <PanelSectionRow>
          <ButtonItem
            onClick={() => {
              const next = engine.finishHomeTransition();
              void saveDiagnostics(next)
                .then((path) => setHomeMessage(`Saved ${next.events.length} events: ${path}`))
                .catch(() => setHomeMessage("Could not save Home transition capture"));
            }}
          >
            Save Home transition capture
          </ButtonItem>
        </PanelSectionRow>
        {homeMessage && (
          <PanelSectionRow>
            <small>{homeMessage}</small>
          </PanelSectionRow>
        )}
      </PanelSection>
      <PanelSection title="TrailerHero investigation">
        <PanelSectionRow>
          <small>
            Start capture, close this menu, visit the same game with Clean game details on and off
            for at least 10 seconds each, then return here and save. Captures stop automatically
            after 150 seconds. No game names, IDs, media URLs, or raw status text are saved.
          </small>
        </PanelSectionRow>
        <PanelSectionRow>
          <ButtonItem
            onClick={() => {
              engine.beginTrailerCapture();
              setTrailerMessage("Capture started. Close the menu and reproduce the issue.");
            }}
          >
            Start TrailerHero capture
          </ButtonItem>
        </PanelSectionRow>
        <PanelSectionRow>
          <ButtonItem
            onClick={() => {
              const next = engine.finishTrailerCapture();
              void saveDiagnostics(next)
                .then((path) => setTrailerMessage(`Saved ${next.samples.length} samples: ${path}`))
                .catch(() => setTrailerMessage("Could not save TrailerHero capture"));
            }}
          >
            Save TrailerHero capture
          </ButtonItem>
        </PanelSectionRow>
        {trailerMessage && (
          <PanelSectionRow>
            <small>{trailerMessage}</small>
          </PanelSectionRow>
        )}
      </PanelSection>
      <PanelSection title="Compatibility">
        <SectionLink onClick={() => setReport(engine.report())}>Refresh compatibility</SectionLink>
        {report && (
          <PanelSectionRow>
            <small>
              {report.documents} themed windows ·{" "}
              {report.targets.reduce((sum, target) => sum + target.paletteEdits, 0)} native color
              edits · {report.mappingCount} mapped roles · Native Steam Home
            </small>
          </PanelSectionRow>
        )}
        <PanelSectionRow>
          <ButtonItem
            onClick={() => {
              const next = engine.report();
              setReport(next);
              void saveDiagnostics(next)
                .then((path) => setMessage("Saved: " + path))
                .catch(() => setMessage("Could not save diagnostics"));
            }}
          >
            Save compatibility report
          </ButtonItem>
        </PanelSectionRow>
        {message && (
          <PanelSectionRow>
            <small>{message}</small>
          </PanelSectionRow>
        )}
        <PanelSectionRow>
          <small>
            Each save creates a separate timestamped report with class-match counts, Steam build
            stamp, and runtime timings, not game titles or account identifiers.
          </small>
        </PanelSectionRow>
      </PanelSection>
    </>
  );
}

export function Preferences() {
  const settings = useSettings();
  const status = useSaveStatus();
  const [page, setPage] = useState<Page>("main");
  const [confirmReset, setConfirmReset] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const doc = panel.current?.ownerDocument;
    return doc ? engine.registerDocument(doc, "qam") : undefined;
  }, [page]);
  if (page !== "main")
    return (
      <>
        <PanelSection>
          <div ref={panel}>
            <SectionLink onClick={() => setPage("main")}>Back to Frosted Fluorite</SectionLink>
          </div>
        </PanelSection>
        {page === "home" && <HomeSettings />}
        {page === "appearance" && <LookSettings />}
        {page === "notifications" && <NotificationSettings />}
        {page === "advanced" && <Advanced />}
        {page === "details" && (
          <PanelSection title="Game pages and launching">
            <Toggle name="gameDetails" label="Frosted game details" />
            <Toggle
              name="cleanDetails"
              label="Clean game details"
              description="Artwork-led first screen; scroll down for information and community tabs."
            />
            {settings.gameDetails && settings.cleanDetails && (
              <>
                <Toggle
                  name="showGameLogo"
                  label="Show game artwork logo"
                  description="Place the game's native logo near the lower-left corner of the clean hero."
                />
                {settings.showGameLogo && (
                  <Slider
                    name="gameLogoSize"
                    label="Game details logo size"
                    min={60}
                    max={150}
                    step={5}
                    suffix="%"
                    description="Scales relative to the screen, preserving the logo's aspect ratio."
                  />
                )}
              </>
            )}
            <Toggle name="launch" label="Frosted launch screen" />
            <Toggle
              name="hideLaunchController"
              label="Hide launch controller illustration"
              description="Removes the controller preview from the normal Steam launch screen, without changing launch status or cancellation."
            />
            <Toggle
              name="cinematicLaunch"
              label="Cinematic launch artwork"
              description="Frosted layout with artwork and native launch status. Requires Frosted launch screen."
            />
            {settings.launch && settings.cinematicLaunch && (
              <>
                <Toggle name="showLaunchLogo" label="Show cinematic launch logo" />
                {settings.showLaunchLogo && (
                  <Slider
                    name="launchLogoSize"
                    label="Cinematic launch logo size"
                    min={60}
                    max={150}
                    step={5}
                    suffix="%"
                    description="Scales the centered logo relative to the screen."
                  />
                )}
              </>
            )}
          </PanelSection>
        )}
      </>
    );
  return (
    <>
      <PanelSection title="Frosted Fluorite">
        <Toggle
          name="enabled"
          label="Enable theme"
          description="Restore Steam's appearance instantly by switching this off."
        />
        <PanelSectionRow>
          <div ref={panel}>
            <small>{status} · 0.5.25</small>
          </div>
        </PanelSectionRow>
        <SectionLink onClick={() => setPage("home")}>Home and carousel</SectionLink>
        <SectionLink onClick={() => setPage("appearance")}>Glass and colors</SectionLink>
        <SectionLink onClick={() => setPage("details")}>Game pages and launch</SectionLink>
        <SectionLink onClick={() => setPage("notifications")}>Notifications</SectionLink>
        <SectionLink onClick={() => setPage("advanced")}>Advanced and compatibility</SectionLink>
      </PanelSection>
      <PanelSection title="Reset">
        <PanelSectionRow>
          <ButtonItem
            layout="below"
            onClick={() => {
              if (confirmReset) {
                store.reset();
                setConfirmReset(false);
              } else setConfirmReset(true);
            }}
          >
            {confirmReset ? "Confirm reset appearance" : "Reset to defaults"}
          </ButtonItem>
        </PanelSectionRow>
        {confirmReset && (
          <SectionLink onClick={() => setConfirmReset(false)}>Cancel reset</SectionLink>
        )}
        {!settings.enabled && (
          <PanelSectionRow>
            <small>Theme disabled. Steam is using its own appearance.</small>
          </PanelSectionRow>
        )}
      </PanelSection>
    </>
  );
}
