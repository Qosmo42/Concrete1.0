# Thermal Twin AI

Thermal Twin AI is an intelligent thermal simulation platform that visualizes room environments in 3D, estimates temperature changes, and analyzes energy consumption and electricity costs to support smarter, energy-efficient decisions.

## Features

- **Interactive 3D Room Visualization** — Explore a virtual room environment.
- **Thermal Simulation** — Visualize room temperature information and simulation results.
- **Energy Insights** — Estimate energy consumption and electricity costs.
- **Energy Cost Estimator** — Calculate estimated electricity expenses based on appliance power, usage hours, and electricity rates.
- **AWS Lambda Backend API** — Supports backend requests for thermal simulation.

## Tech Stack

- React
- Vite
- JavaScript
- Three.js
- React Three Fiber
- AWS Lambda

## Getting Started

### Prerequisites

- Node.js
- npm

### Installation

Clone the repository:

```bash
git clone https://github.com/yaswand28/Thermal-Twin-AI.git
cd Thermal-Twin-AI
```

Install dependencies:

```bash
npm install
```

Start the development server:

```bash
npm run dev
```

Open the local URL shown in your terminal to access the application.

## Project Structure

```text
Thermal-Twin-AI/
├── backend/
│   └── index.mjs
├── public/
├── src/
│   ├── assets/
│   ├── App.css
│   ├── App.jsx
│   ├── EnergyCostEstimator.jsx
│   ├── index.css
│   └── main.jsx
├── index.html
├── package.json
└── vite.config.js
```

## Project Goal

Thermal Twin AI aims to help users understand room thermal conditions and energy usage through interactive 3D visualization and simulation-based insights.

## Future Improvements

- More accurate thermal predictions using real-world sensor data.
- Enhanced energy optimization recommendations.
- Integration with additional environmental data sources.

## License

No license has been specified yet.