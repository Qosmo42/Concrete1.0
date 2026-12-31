# CircuitLoft

CircuitLoft is an open-source 3D electronics workbench, circuit simulator, and PCB editor. Build a circuit on a virtual breadboard, inspect it in the schematic editor, or lay it out as a PCB.

[Live Demo](https://amirmahdi-abd.github.io/circuitloft/)

![CircuitLoft's 3D workbench showing a breadboard amplifier wired to a virtual oscilloscope, power supply, and signal source](docs/images/circuitloft-3d-workbench.jpg)

*The analog BJT amplifier running in the live 3D demo.*

## Quick Preview

https://github.com/user-attachments/assets/c6ff0c4a-53c7-48a7-bf42-54c49a29738e

*A short walkthrough of the interactive 3D workbench in action.*

## Features

- **A live 3D breadboard workbench.** Wire up circuits alongside components such as an Arduino Uno, 7-segment display, RGB LED, temperature sensor, and op-amp, driven by real-time Modified Nodal Analysis (MNA) in the browser with WebGL 2. A `Code: Uno / ESP32` option also sits right in the top toolbar.
- **Live V/I overlay and thermal view.** Toggle a translucent X-ray overlay to inspect circuit activity across the workbench, or switch to a FLIR-style infrared thermal simulation with a temperature scale bar to watch heat build up on components.
- **140+ commercial parts with editable datasheets.** Browse a categorized parts library with IEEE schematic symbols and physical package previews. Open any component to view and edit parameters—nominal value, tolerance, ESR, leakage resistance, voltage and current ratings, parasitics, thermal resistance, and noise specs—directly in a table.
- **Hands-on 3D bench instruments.** Inspect and tweak a 4-channel digital oscilloscope (with live waveforms, trigger controls, and `Vpp` / `Freq` / `Vavg` / `Vrms` readouts), a MATRX triple DC power supply, an APS-500X multi-waveform AC source, and a ROLLS RM198 True-RMS multimeter right on the bench.
- **3D optics and live actuators.** Go past simple blinking LEDs—run DC, stepper, and tilt motors or a spinning cooling fan straight off your breadboard, and test a real-time candle raytracing scene casting shadows on a panel.
- **2D schematic capture with live badges.** Switch to a dedicated 2D schematic editor where voltage, current, and power annotations appear directly on the nodes while transient simulations run.
- **In-schematic scope and Bode plot analyzer.** Open a digital oscilloscope and circuit analyzer right over the schematic to inspect shaded multi-channel waveforms, cursors, and AC sweep frequency-response (magnitude and phase) plots.
- **Altium-style PCB designer and footprint library.** Route boards with copper ground pours, silkscreen layers, and FR-4 / ENIG gold stackup settings, backed by a parts library that pairs each 2D footprint with an interactive 3D model.
- **Photorealistic 3D PCB and copper X-ray.** Orbit around the finished board with selectable soldermask finishes and ENIG gold pads, then toggle X-ray mode to inspect the routed copper traces underneath.
- **Bilingual English and Persian UI.** Switch between English and Persian directly from the language menu.

## Planned Tracks

Development is expanding beyond the core electronics workbench toward:

- Digital systems
- Power electronics
- RF and telecommunications

## Why I built CircuitLoft

CircuitLoft is my first open-source project. I started it during my electrical engineering studies to help students across all electrical engineering specializations get more hands-on practice with the concepts they learn in class.

## Project status and roadmap

Electronics is the current focus, and the workbench and labs are still in development. The next step is to improve the electronics experience and add more hands-on experiments. From there, I plan to build out the tracks for digital and embedded systems, power electronics, and telecommunications and RF, and gradually extend the project to other specializations. There’s still a long way to go before CircuitLoft can offer a useful set of labs across the whole field.

## Get started

Use Node.js 24 LTS with npm and a browser with WebGL 2 support. The included GLB models are ready to use.

```bash
git clone [https://github.com/Amirmahdi-ABD/circuitloft.git](https://github.com/Amirmahdi-ABD/circuitloft.git)
cd circuitloft
npm ci
npm run dev
```

Open `http://localhost:5173`. In Windows PowerShell, use `npm.cmd ci` and `npm.cmd run dev` if `npm` is blocked by the PowerShell execution policy.

To try a complete circuit, open the Labs panel, choose an introductory electronics lab, and use its auto-build option. Start simulation and inspect the circuit with the virtual bench instruments. Use the language menu to switch between English and Persian.

## Build and test

```bash
npm run typecheck
npm test
npm run build
npm run preview
```

Vite writes the static site to `dist/`. `npm run preview` serves that build at `http://localhost:4173`. You can deploy `dist/` to a static web host at the site root or under a subdirectory. The optional `VITE_ISSUES_URL` build variable overrides the feedback dialog's issue tracker URL.

See `Contributing` for the branch workflow, `LICENSE` for the source code license, and `Third-party notices` for models, brands, and dependencies.

## Acknowledgments

Thank you to the professors and students who helped build and shape CircuitLoft, especially my fellow students at my university. I’m grateful for the time and ideas you shared along the way.
