
import React, {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  ChevronRight,
  Clock,
  Flame,
  House,
  Lightbulb,
  LoaderCircle,
  ShieldCheck,
  Snowflake,
  Thermometer,
  Wind,
  Zap,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import {
  Environment,
  PointerLockControls,
} from "@react-three/drei";
import * as THREE from "three";
import "./App.css";

const API_URL =
  "https://q8nkds2nkvx2pstz.lgs.lambda-web.eu-north-1.on.aws";

const INITIAL_ROOMS = [
  {
    id: 1,
    name: "Living Room",
    icon: "🛋️",
    temp: 20,
    insulation: 70,
    window: false,
  },
  {
    id: 2,
    name: "Bedroom",
    icon: "🛏️",
    temp: 19,
    insulation: 85,
    window: false,
  },
  {
    id: 3,
    name: "Kitchen",
    icon: "🍳",
    temp: 22,
    insulation: 55,
    window: true,
  },
  {
    id: 4,
    name: "Study Room",
    icon: "📚",
    temp: 18,
    insulation: 40,
    window: false,
  },
];

const ROOM_NAMES = INITIAL_ROOMS.map((room) => room.name);

function formatTemp(value) {
  return typeof value === "number" && Number.isFinite(value)
    ? `${value.toFixed(1)}°C`
    : "Not available";
}

function getThermalColor(temp) {
  if (!Number.isFinite(temp)) return "#64748b";
  if (temp < 15) return "#329cff";
  if (temp < 18) return "#4f70ff";
  if (temp <= 21) return "#a855f7";
  if (temp <= 24) return "#ff8a45";
  return "#ff4545";
}

async function requestSimulation(outdoorTemp, hours, heatingOn, rooms) {
  const response = await fetch(`${API_URL}/simulate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      outdoorTemp,
      hours,
      heatingOn,
      rooms: rooms.map((room) => ({
        name: room.name,
        startTemp: room.temp,
        insulation: room.insulation / 100,
        windowArea: room.window ? 4 : 2,
      })),
    }),
  });

  let data;

  try {
    data = await response.json();
  } catch {
    throw new Error("The simulation API returned an invalid response.");
  }

  if (!response.ok || data?.success === false) {
    throw new Error(
      data?.error || `Simulation request failed (${response.status}).`
    );
  }

  if (!Array.isArray(data?.rooms)) {
    throw new Error("The API response does not contain room simulation data.");
  }

  return data;
}

function RoomBox({
  position,
  scale,
  color,
  roughness = 0.8,
  emissive = "#000000",
  opacity = 1,
}) {
  return (
    <mesh position={position} castShadow receiveShadow>
      <boxGeometry args={scale} />
      <meshStandardMaterial
        color={color}
        roughness={roughness}
        emissive={emissive}
        transparent={opacity < 1}
        opacity={opacity}
      />
    </mesh>
  );
}

function RoomFurniture({ roomName, thermalColor }) {
  if (roomName === "Bedroom") {
    return (
      <group>
        <RoomBox
          position={[1.2, 0.3, -2.5]}
          scale={[2.3, 0.5, 1.7]}
          color="#303c50"
        />
        <RoomBox
          position={[1.2, 0.58, -2.5]}
          scale={[2.2, 0.15, 1.6]}
          color="#d5dce7"
        />
        <RoomBox
          position={[1.2, 0.68, -2.5]}
          scale={[2.1, 0.08, 1.2]}
          color={thermalColor}
          opacity={0.65}
        />
        <RoomBox
          position={[0.5, 0.83, -3.1]}
          scale={[0.65, 0.15, 0.4]}
          color="#f3f4f6"
        />
        <RoomBox
          position={[2.6, 0.48, -2.5]}
          scale={[0.5, 0.8, 0.5]}
          color="#775c49"
        />
      </group>
    );
  }

  if (roomName === "Kitchen") {
    return (
      <group>
        <RoomBox
          position={[0, 0.45, -3.4]}
          scale={[3.5, 0.8, 0.65]}
          color="#d6d0c5"
        />
        <RoomBox
          position={[0, 0.9, -3.4]}
          scale={[3.65, 0.12, 0.76]}
          color="#394552"
        />
        {[-1.1, 0, 1.1].map((x) => (
          <RoomBox
            key={x}
            position={[x, 0.48, -3.03]}
            scale={[0.78, 0.55, 0.04]}
            color="#8b9aa8"
          />
        ))}
        <RoomBox
          position={[2.4, 0.85, -2.5]}
          scale={[0.75, 1.7, 0.75]}
          color="#9aa7b4"
        />
      </group>
    );
  }

  if (roomName === "Study Room") {
    return (
      <group>
        <RoomBox
          position={[1.3, 0.7, -3.2]}
          scale={[2.5, 0.14, 1]}
          color="#936b4c"
        />
        <RoomBox
          position={[0.25, 0.35, -3.1]}
          scale={[0.12, 0.7, 0.12]}
          color="#4c3d32"
        />
        <RoomBox
          position={[2.35, 0.35, -3.1]}
          scale={[0.12, 0.7, 0.12]}
          color="#4c3d32"
        />
        <RoomBox
          position={[1.3, 1.15, -3.63]}
          scale={[1.05, 0.72, 0.12]}
          color="#202c3a"
        />
        <RoomBox
          position={[1.3, 1.15, -3.54]}
          scale={[0.9, 0.55, 0.03]}
          color="#5eb7dc"
          emissive="#164c71"
        />
      </group>
    );
  }

  return (
    <group>
      <RoomBox
        position={[1.25, 0.45, -2.85]}
        scale={[2.5, 0.85, 0.85]}
        color="#455e65"
      />
      <RoomBox
        position={[1.25, 0.92, -2.82]}
        scale={[2.42, 0.18, 0.78]}
        color="#b4c5c2"
      />
      <RoomBox
        position={[0.3, 0.65, -2.36]}
        scale={[0.13, 0.5, 0.12]}
        color="#263b43"
      />
      <RoomBox
        position={[2.2, 0.65, -2.36]}
        scale={[0.13, 0.5, 0.12]}
        color="#263b43"
      />
      <RoomBox
        position={[-1.5, 0.4, -1.8]}
        scale={[1.1, 0.12, 0.7]}
        color="#9a7757"
      />
      <RoomBox
        position={[-1.5, 0.2, -1.8]}
        scale={[0.08, 0.4, 0.08]}
        color="#5d4635"
      />
      <RoomBox
        position={[-1.5, 0.2, -1.3]}
        scale={[0.08, 0.4, 0.08]}
        color="#5d4635"
      />
      <RoomBox
        position={[1.2, 0.7, -2.5]}
        scale={[0.01, 0.01, 0.01]}
        color={thermalColor}
      />
    </group>
  );
}

function FirstPersonMovement() {
  const { camera } = useThree();
  const keys = useRef({});
  const direction = useMemo(() => new THREE.Vector3(), []);
  const forward = useMemo(() => new THREE.Vector3(), []);
  const right = useMemo(() => new THREE.Vector3(), []);

  useEffect(() => {
    const onDown = (event) => {
      const key = event.key.toLowerCase();
      if (["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(key)) {
        keys.current[key] = true;
      }
    };

    const onUp = (event) => {
      keys.current[event.key.toLowerCase()] = false;
    };

    const onBlur = () => {
      keys.current = {};
    };

    window.addEventListener("keydown", onDown);
    window.addEventListener("keyup", onUp);
    window.addEventListener("blur", onBlur);

    return () => {
      window.removeEventListener("keydown", onDown);
      window.removeEventListener("keyup", onUp);
      window.removeEventListener("blur", onBlur);
    };
  }, []);

  useFrame((_, delta) => {
    direction.set(0, 0, 0);
    camera.getWorldDirection(forward);
    forward.y = 0;
    forward.normalize();
    right.crossVectors(forward, camera.up).negate().normalize();

    if (keys.current.w || keys.current.arrowup) direction.add(forward);
    if (keys.current.s || keys.current.arrowdown) direction.sub(forward);
    if (keys.current.d || keys.current.arrowright) direction.add(right);
    if (keys.current.a || keys.current.arrowleft) direction.sub(right);

    if (direction.lengthSq() > 0) {
      direction.normalize().multiplyScalar(2.4 * Math.min(delta, 0.05));
      camera.position.add(direction);
    }

    camera.position.x = THREE.MathUtils.clamp(camera.position.x, -4.05, 4.05);
    camera.position.z = THREE.MathUtils.clamp(camera.position.z, -4.05, 4.05);
    camera.position.y = 1.65;
  });

  return null;
}

function RoomScene({ room, temperature }) {
  const thermalColor = getThermalColor(temperature);

  return (
    <>
      <color attach="background" args={["#111b28"]} />
      <fog attach="fog" args={["#111b28", 10, 20]} />
      <ambientLight intensity={0.85} />
      <directionalLight
        position={[-3, 6, 4]}
        intensity={2}
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
      />
      <pointLight
        position={[0, 2.5, -2.8]}
        intensity={1.1}
        color={thermalColor}
        distance={8}
      />
      <Suspense fallback={null}>
        <Environment preset="apartment" />
      </Suspense>

      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0, 0]}
        receiveShadow
      >
        <planeGeometry args={[9, 9]} />
        <meshStandardMaterial color="#665f57" roughness={0.92} />
      </mesh>

      {Array.from({ length: 18 }, (_, index) => (
        <mesh
          key={index}
          rotation={[-Math.PI / 2, 0, 0]}
          position={[-4.25 + index * 0.5, 0.008, 0]}
        >
          <planeGeometry args={[0.018, 8.5]} />
          <meshStandardMaterial color="#292d34" />
        </mesh>
      ))}

      <RoomBox
        position={[0, 1.5, -4.45]}
        scale={[9, 3, 0.25]}
        color="#c4c8ce"
      />
      <RoomBox
        position={[-4.45, 1.5, 0]}
        scale={[0.25, 3, 9]}
        color="#8e9aa7"
      />
      <RoomBox
        position={[4.45, 1.5, 0]}
        scale={[0.25, 3, 9]}
        color="#8e9aa7"
      />
      <RoomBox
        position={[0, 3.05, 0]}
        scale={[9, 0.12, 9]}
        color="#313b49"
      />

      <RoomBox
        position={[-1.7, 2, -4.29]}
        scale={[2.15, 1.25, 0.035]}
        color="#8ad8f7"
        roughness={0.18}
        emissive="#164c71"
      />
      <RoomBox
        position={[-1.7, 2, -4.22]}
        scale={[0.07, 1.38, 0.07]}
        color="#edf5ff"
      />
      <RoomBox
        position={[-1.7, 2, -4.22]}
        scale={[2.2, 0.07, 0.07]}
        color="#edf5ff"
      />

      <mesh position={[1.5, 1.55, -4.29]}>
        <planeGeometry args={[3.4, 2.7]} />
        <meshBasicMaterial
          color={thermalColor}
          transparent
          opacity={0.12}
        />
      </mesh>

      <RoomFurniture
        roomName={room.name}
        thermalColor={thermalColor}
      />

      <RoomBox
        position={[3.2, 1.55, -4.25]}
        scale={[0.75, 0.55, 0.07]}
        color="#192633"
      />
      <mesh position={[3.2, 1.55, -4.205]}>
        <planeGeometry args={[0.6, 0.38]} />
        <meshBasicMaterial color={thermalColor} />
      </mesh>

      <FirstPersonMovement />
      <PointerLockControls />
    </>
  );
}

function FirstPersonRoom({ room, temperature, heating }) {
  const [locked, setLocked] = useState(false);
  const validTemp =
    typeof temperature === "number" && Number.isFinite(temperature);
  const thermalColor = getThermalColor(temperature);

  useEffect(() => {
    const updateLock = () => {
      setLocked(Boolean(document.pointerLockElement));
    };

    document.addEventListener("pointerlockchange", updateLock);
    return () => document.removeEventListener("pointerlockchange", updateLock);
  }, []);

  return (
    <section
      className="panel thermal-view-panel"
      style={{ marginBottom: 22, padding: 0, overflow: "hidden" }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          padding: "20px 22px 14px",
        }}
      >
        <div>
          <div className="eyebrow">INTERACTIVE DIGITAL TWIN</div>
          <h2 style={{ margin: "5px 0 0" }}>First-person room view</h2>
          <p className="panel-subtitle" style={{ marginTop: 6 }}>
            Explore the room in 3D and inspect the thermal overlay.
          </p>
        </div>
        <div style={{ textAlign: "right", flexShrink: 0 }}>
          <strong
            style={{
              display: "block",
              fontSize: 25,
              color: thermalColor,
            }}
          >
            {validTemp ? formatTemp(temperature) : "Not available"}
          </strong>
          <span style={{ fontSize: 10, letterSpacing: 1.2, color: "#93a4b8" }}>
            {heating ? "HEATING SCENARIO ON" : "HEATING SCENARIO OFF"}
          </span>
        </div>
      </div>

      <div
        style={{
          position: "relative",
          height: 390,
          background: "#111b28",
        }}
      >
        <Canvas
          shadows
          camera={{ position: [0, 1.65, 3.6], fov: 76 }}
          dpr={[1, 1.7]}
        >
          <RoomScene room={room} temperature={temperature} />
        </Canvas>

        {!locked && (
          <button
            onClick={() => {
              const canvas = document.querySelector(
                ".thermal-view-panel canvas"
              );
              canvas?.requestPointerLock?.();
            }}
            style={{
              position: "absolute",
              left: "50%",
              top: "50%",
              transform: "translate(-50%, -50%)",
              border: "1px solid rgba(255,255,255,.28)",
              borderRadius: 12,
              background: "rgba(9,17,27,.9)",
              color: "#fff",
              padding: "13px 18px",
              fontWeight: 700,
              cursor: "pointer",
              boxShadow: "0 12px 40px #0008",
            }}
          >
            Enter room · Click to explore
          </button>
        )}

        <div
          style={{
            position: "absolute",
            left: 14,
            bottom: 14,
            background: "rgba(8,15,24,.82)",
            border: "1px solid #344456",
            borderRadius: 10,
            padding: "10px 12px",
            color: "#dce7f3",
            fontSize: 11,
            pointerEvents: "none",
          }}
        >
          <strong style={{ display: "block", fontSize: 12, marginBottom: 4 }}>
            {room.name.toUpperCase()}
          </strong>
          W A S D · Move around
          <br />
          Mouse · Look around · ESC to exit
        </div>

        <div
          style={{
            position: "absolute",
            right: 14,
            top: 14,
            display: "flex",
            alignItems: "center",
            gap: 7,
            background: "rgba(8,15,24,.82)",
            border: "1px solid #344456",
            borderRadius: 9,
            padding: "8px 10px",
            color: "#dce7f3",
            fontSize: 10,
            letterSpacing: 1,
            pointerEvents: "none",
          }}
        >
          <span
            style={{
              width: 7,
              height: 7,
              borderRadius: "50%",
              background: thermalColor,
              boxShadow: `0 0 12px ${thermalColor}`,
            }}
          />
          THERMAL LAYER
        </div>
      </div>

      <div
        style={{
          display: "flex",
          gap: 8,
          flexWrap: "wrap",
          padding: "14px 18px 18px",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {INITIAL_ROOMS.map((item) => (
            <button
              key={item.id}
              onClick={() =>
                window.dispatchEvent(
                  new CustomEvent("thermal-room-select", {
                    detail: item.id,
                  })
                )
              }
              style={{
                border: `1px solid ${item.id === room.id ? thermalColor : "#344456"}`,
                background:
                  item.id === room.id ? `${thermalColor}20` : "#172230",
                color: item.id === room.id ? "#fff" : "#aebdcd",
                borderRadius: 9,
                padding: "8px 11px",
                fontSize: 12,
                cursor: "pointer",
              }}
            >
              {item.name}
            </button>
          ))}
        </div>
        <span style={{ fontSize: 11, color: "#8293a8" }}>
          Thermal color is an illustrative visual layer.
        </span>
      </div>
    </section>
  );
}

function App() {
  const [page, setPage] = useState("overview");
  const [outdoorTemp, setOutdoorTemp] = useState(2);
  const [duration, setDuration] = useState(12);
  const [heating, setHeating] = useState(false);
  const [rooms, setRooms] = useState(INITIAL_ROOMS);
  const [selectedRoom, setSelectedRoom] = useState(1);
  const [apiData, setApiData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState("");
  const [simulated, setSimulated] = useState(false);
  const [heaterWatts, setHeaterWatts] = useState(2000);
  const [usageHours, setUsageHours] = useState(5);
  const [electricityRate, setElectricityRate] = useState(8);

  const activeRoom =
    rooms.find((room) => room.id === selectedRoom) || rooms[0];

  const activeResult = apiData?.rooms?.find(
    (room) => room.name === activeRoom.name
  );

  const finalTemp =
    typeof activeResult?.finalTemp === "number" &&
    Number.isFinite(activeResult.finalTemp)
      ? activeResult.finalTemp
      : null;

  const chartData = (activeResult?.hourly || [])
    .filter(
      (point) =>
        typeof point.temperature === "number" &&
        Number.isFinite(point.temperature)
    )
    .map((point) => ({
      hour: `H${point.hour}`,
      temperature: point.temperature,
    }));

  const coldestResult = apiData?.rooms?.length
    ? apiData.rooms.reduce((coldest, item) =>
        typeof item.finalTemp === "number" &&
        (typeof coldest.finalTemp !== "number" ||
          item.finalTemp < coldest.finalTemp)
          ? item
          : coldest
      )
    : null;

  const coldestRoom = coldestResult
    ? {
        ...rooms.find((room) => room.name === coldestResult.name),
        finalTemp: coldestResult.finalTemp,
      }
    : null;

  const heatLossRoom = [...rooms].sort((a, b) => {
    const scoreA = (a.window ? 40 : 0) + (100 - a.insulation);
    const scoreB = (b.window ? 40 : 0) + (100 - b.insulation);
    return scoreB - scoreA;
  })[0];

  const lowestInsulationRoom = [...rooms].sort(
    (a, b) => a.insulation - b.insulation
  )[0];

  const energyKwh = (heaterWatts * usageHours) / 1000;
  const dailyCost = energyKwh * electricityRate;
  const monthlyCost = dailyCost * 30;

  const executeSimulation = useCallback(
    async (overrides = {}) => {
      const settings = {
        outdoorTemp,
        duration,
        heating,
        rooms,
        ...overrides,
      };

      setLoading(true);
      setApiError("");

      try {
        const result = await requestSimulation(
          settings.outdoorTemp,
          settings.duration,
          settings.heating,
          settings.rooms
        );

        setApiData(result);
        setSimulated(true);
      } catch (error) {
        setApiError(
          error?.message || "Unable to connect to the simulation API."
        );
        setApiData(null);
        setSimulated(false);
      } finally {
        setLoading(false);
      }
    },
    [outdoorTemp, duration, heating, rooms]
  );

  useEffect(() => {
    const handleRoomSelect = (event) => setSelectedRoom(event.detail);
    window.addEventListener("thermal-room-select", handleRoomSelect);

    return () =>
      window.removeEventListener("thermal-room-select", handleRoomSelect);
  }, []);

  useEffect(() => {
    executeSimulation({
      outdoorTemp: 2,
      duration: 12,
      heating: false,
      rooms: INITIAL_ROOMS,
    });
    // Initial API request only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const updateRoom = (id, changes) => {
    setRooms((current) =>
      current.map((room) =>
        room.id === id ? { ...room, ...changes } : room
      )
    );
    setSimulated(false);
  };

  const resetSimulation = () => {
    setOutdoorTemp(2);
    setDuration(12);
    setHeating(false);
    setRooms(INITIAL_ROOMS);
    setSelectedRoom(1);
    setApiData(null);
    setApiError("");
    setSimulated(false);

    executeSimulation({
      outdoorTemp: 2,
      duration: 12,
      heating: false,
      rooms: INITIAL_ROOMS,
    });
  };

  const navigate = (nextPage) => setPage(nextPage);

  const pageTitle =
    page === "overview"
      ? "Home Overview"
      : page === "simulation"
        ? "Thermal Simulation"
        : "Energy Insights";

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">
            <Snowflake size={24} />
          </div>
          <div>
            <h2>Thermal Twin</h2>
            <span>AI SIMULATOR</span>
          </div>
        </div>

        <div className="nav-label">WORKSPACE</div>

        <button
          className={`nav-item ${page === "overview" ? "active" : ""}`}
          onClick={() => navigate("overview")}
        >
          <House size={18} />
          <span>Home Overview</span>
        </button>

        <button
          className={`nav-item ${page === "simulation" ? "active" : ""}`}
          onClick={() => navigate("simulation")}
        >
          <Activity size={18} />
          <span>Thermal Simulation</span>
        </button>

        <button
          className={`nav-item ${page === "energy" ? "active" : ""}`}
          onClick={() => navigate("energy")}
        >
          <ShieldCheck size={18} />
          <span>Energy Insights</span>
        </button>

        <div className="sidebar-bottom">
          <div
            className="status-dot"
            style={{
              background: loading
                ? "#f59e0b"
                : apiError
                  ? "#ef4444"
                  : apiData
                    ? "#34d399"
                    : "#64748b",
            }}
          />
          <div>
            <strong>Simulation Engine</strong>
            <p>
              {loading
                ? "Connecting..."
                : apiError
                  ? "Connection error"
                  : apiData
                    ? "AWS API connected"
                    : "Waiting for API"}
            </p>
          </div>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div className="breadcrumb">
            Workspace <ChevronRight size={14} />
            <strong>{pageTitle}</strong>
          </div>

          <div className="live-status">
            <span
              className="status-dot"
              style={{
                background: loading
                  ? "#f59e0b"
                  : apiError
                    ? "#ef4444"
                    : apiData
                      ? "#34d399"
                      : "#64748b",
              }}
            />
            {loading
              ? "CONNECTING TO AWS"
              : apiError
                ? "API ERROR"
                : apiData
                  ? "AWS SIMULATION"
                  : "NOT CONNECTED"}
          </div>
        </header>

        {page === "overview" && (
          <>
            <section className="welcome-section">
              <div>
                <div className="eyebrow">
                  YOUR HOME, DIGITALLY RECREATED
                </div>
                <h1>
                  Understand your home's <span>thermal future.</span>
                </h1>
                <p>
                  Simulate winter conditions, explore room-by-room heat loss,
                  and discover which spaces need attention first.
                </p>
              </div>

              <div className="weather-card">
                <div className="weather-icon">
                  <Snowflake size={27} />
                </div>
                <div>
                  <span>OUTDOOR CONDITIONS</span>
                  <strong>{outdoorTemp}°C</strong>
                  <p>Configured scenario</p>
                </div>
              </div>
            </section>

            <section className="metric-grid">
              <div className="metric-card">
                <div className="metric-top">
                  <span>ROOMS MONITORED</span>
                  <House size={18} />
                </div>
                <strong className="metric-number">
                  {String(rooms.length).padStart(2, "0")}
                </strong>
                <p>Spaces in your digital home</p>
              </div>

              <div className="metric-card">
                <div className="metric-top">
                  <span>COLDEST ROOM</span>
                  <Snowflake size={18} />
                </div>
                <strong className="metric-number">
                  {formatTemp(coldestRoom?.finalTemp)}
                </strong>
                <p>{coldestRoom?.name || "Awaiting API results"}</p>
              </div>

              <div className="metric-card">
                <div className="metric-top">
                  <span>HEATING STATUS</span>
                  <Flame size={18} />
                </div>
                <strong className="metric-number">
                  {heating ? "Active" : "Off"}
                </strong>
                <p>
                  {heating
                    ? "Heating scenario enabled"
                    : "No heating applied"}
                </p>
              </div>

              <div className="metric-card">
                <div className="metric-top">
                  <span>SIMULATION PERIOD</span>
                  <Clock size={18} />
                </div>
                <strong className="metric-number">{duration}h</strong>
                <p>Configured forecast period</p>
              </div>
            </section>

            <section className="dashboard-grid">
              <div className="panel controls-panel">
                <div className="panel-heading">
                  <div>
                    <div className="eyebrow">SCENARIO BUILDER</div>
                    <h2>Configure your environment</h2>
                  </div>
                  <div className="heading-icon">
                    <Zap size={19} />
                  </div>
                </div>

                <div className="control-group">
                  <div className="control-label">
                    <span><Wind size={16} /> Outdoor temperature</span>
                    <strong>{outdoorTemp}°C</strong>
                  </div>
                  <input
                    type="range"
                    min="-15"
                    max="15"
                    value={outdoorTemp}
                    onChange={(event) => {
                      setOutdoorTemp(Number(event.target.value));
                      setSimulated(false);
                    }}
                  />
                  <div className="range-labels">
                    <span>-15°C</span>
                    <span>15°C</span>
                  </div>
                </div>

                <div className="control-group">
                  <div className="control-label">
                    <span><Clock size={16} /> Duration</span>
                    <strong>{duration} hours</strong>
                  </div>
                  <input
                    type="range"
                    min="1"
                    max="24"
                    value={duration}
                    onChange={(event) => {
                      setDuration(Number(event.target.value));
                      setSimulated(false);
                    }}
                  />
                  <div className="range-labels">
                    <span>1 hour</span>
                    <span>24 hours</span>
                  </div>
                </div>

                <div className="heating-control">
                  <div className="heating-icon"><Flame size={20} /></div>
                  <div className="heating-copy">
                    <strong>Heating system</strong>
                    <p>Simulate indoor heating</p>
                  </div>
                  <button
                    className={`toggle ${heating ? "toggle-on" : ""}`}
                    onClick={() => {
                      setHeating((value) => !value);
                      setSimulated(false);
                    }}
                    aria-label="Toggle heating"
                  >
                    <span />
                  </button>
                </div>

                <div className="room-section-title">
                  <h3>Room configuration</h3>
                  <span>{rooms.length} ROOMS</span>
                </div>

                <div className="room-list">
                  {rooms.map((room) => (
                    <button
                      key={room.id}
                      className={`room-row ${
                        selectedRoom === room.id ? "room-selected" : ""
                      }`}
                      onClick={() => setSelectedRoom(room.id)}
                    >
                      <span className="room-emoji">{room.icon}</span>
                      <span className="room-info">
                        <strong>{room.name}</strong>
                        <small>{room.insulation}% insulation</small>
                      </span>
                      <span className="room-temp">{room.temp}°C</span>
                    </button>
                  ))}
                </div>

                <button
                  className="primary-button"
                  onClick={() => executeSimulation()}
                  disabled={loading}
                >
                  {loading ? (
                    <LoaderCircle size={17} />
                  ) : (
                    <Activity size={17} />
                  )}
                  {loading ? "Running Simulation..." : "Run Simulation"}
                </button>

                <button
                  className="reset-button"
                  onClick={resetSimulation}
                  disabled={loading}
                >
                  Reset to defaults
                </button>

                {apiError && (
                  <div
                    className="success-message"
                    role="alert"
                    style={{ color: "#ef4444" }}
                  >
                    <AlertTriangle size={16} />
                    {apiError}
                  </div>
                )}
              </div>

              <div className="right-column">
                <div className="panel room-details">
                  <div className="panel-heading">
                    <div>
                      <div className="eyebrow">HOME SUMMARY</div>
                      <h2>Room status</h2>
                      <p className="panel-subtitle">
                        Select a room to inspect its simulated conditions.
                      </p>
                    </div>
                    <Thermometer size={21} />
                  </div>

                  {rooms.map((room) => {
                    const result = apiData?.rooms?.find(
                      (item) => item.name === room.name
                    );

                    return (
                      <button
                        key={room.id}
                        className="room-row"
                        onClick={() => {
                          setSelectedRoom(room.id);
                          navigate("simulation");
                        }}
                        style={{
                          width: "100%",
                          textAlign: "left",
                          marginBottom: 8,
                        }}
                      >
                        <span className="room-emoji">{room.icon}</span>
                        <span className="room-info">
                          <strong>{room.name}</strong>
                          <small>
                            {room.window ? "Window flagged" : "Window closed"}
                          </small>
                        </span>
                        <span className="room-temp">
                          {formatTemp(result?.finalTemp)}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="insight-card">
                  <div className="insight-icon"><Activity size={21} /></div>
                  <div>
                    <span className="eyebrow">SIMULATION INSIGHT</span>
                    <h3>
                      {coldestRoom
                        ? `${coldestRoom.name} may need more attention.`
                        : "Your insights will appear after simulation."}
                    </h3>
                    <p>
                      {coldestRoom
                        ? `The API estimates ${formatTemp(coldestRoom.finalTemp)} after ${duration} hours.`
                        : "Run a simulation to receive room temperature estimates."}
                    </p>
                  </div>
                </div>

                <div className="panel room-details">
                  <div className="panel-heading">
                    <div>
                      <div className="eyebrow">NEXT STEP</div>
                      <h2>Explore your thermal model</h2>
                    </div>
                    <ChevronRight size={21} />
                  </div>
                  <p className="panel-subtitle">
                    Change insulation and window settings, compare heating
                    scenarios, and view the 3D room before reviewing energy
                    costs.
                  </p>
                  <button
                    className="primary-button"
                    onClick={() => navigate("simulation")}
                  >
                    <Activity size={17} />
                    Open Thermal Simulation
                  </button>
                </div>
              </div>
            </section>
          </>
        )}

        {page === "simulation" && (
          <>
            <section className="welcome-section">
              <div>
                <div className="eyebrow">THERMAL MODEL WORKSPACE</div>
                <h1>
                  Explore your home's <span>thermal behavior.</span>
                </h1>
                <p>
                  Modify room properties, explore a first-person 3D room,
                  and run the AWS simulation for updated estimates.
                </p>
              </div>
              <div className="weather-card">
                <div className="weather-icon"><Thermometer size={27} /></div>
                <div>
                  <span>SELECTED ROOM</span>
                  <strong>{activeRoom.name}</strong>
                  <p>{activeRoom.insulation}% insulation</p>
                </div>
              </div>
            </section>

            <FirstPersonRoom
              room={activeRoom}
              temperature={finalTemp}
              heating={heating}
            />

            <section className="dashboard-grid">
              <div className="panel controls-panel">
                <div className="panel-heading">
                  <div>
                    <div className="eyebrow">ROOM PROPERTIES</div>
                    <h2>{activeRoom.icon} {activeRoom.name}</h2>
                  </div>
                  <Thermometer size={21} />
                </div>

                <div className="property-control">
                  <div className="control-label">
                    <span>Starting temperature</span>
                    <strong>{activeRoom.temp}°C</strong>
                  </div>
                  <input
                    type="range"
                    min="10"
                    max="30"
                    value={activeRoom.temp}
                    onChange={(event) =>
                      updateRoom(activeRoom.id, {
                        temp: Number(event.target.value),
                      })
                    }
                  />
                </div>

                <div className="property-control">
                  <div className="control-label">
                    <span>Insulation quality</span>
                    <strong>{activeRoom.insulation}%</strong>
                  </div>
                  <input
                    type="range"
                    min="10"
                    max="100"
                    value={activeRoom.insulation}
                    onChange={(event) =>
                      updateRoom(activeRoom.id, {
                        insulation: Number(event.target.value),
                      })
                    }
                  />
                  <div className="range-labels">
                    <span>Low</span>
                    <span>High</span>
                  </div>
                </div>

                <div className="window-control">
                  <div>
                    <strong>Window condition</strong>
                    <p>Configure the room's window setting.</p>
                  </div>
                  <div className="window-buttons">
                    <button
                      className={!activeRoom.window ? "window-active" : ""}
                      onClick={() =>
                        updateRoom(activeRoom.id, { window: false })
                      }
                    >
                      Closed
                    </button>
                    <button
                      className={activeRoom.window ? "window-active" : ""}
                      onClick={() =>
                        updateRoom(activeRoom.id, { window: true })
                      }
                    >
                      Open
                    </button>
                  </div>
                </div>

                <div className="control-group">
                  <div className="control-label">
                    <span><Wind size={16} /> Outdoor temperature</span>
                    <strong>{outdoorTemp}°C</strong>
                  </div>
                  <input
                    type="range"
                    min="-15"
                    max="15"
                    value={outdoorTemp}
                    onChange={(event) => {
                      setOutdoorTemp(Number(event.target.value));
                      setSimulated(false);
                    }}
                  />
                </div>

                <div className="control-group">
                  <div className="control-label">
                    <span><Clock size={16} /> Simulation duration</span>
                    <strong>{duration} hours</strong>
                  </div>
                  <input
                    type="range"
                    min="1"
                    max="24"
                    value={duration}
                    onChange={(event) => {
                      setDuration(Number(event.target.value));
                      setSimulated(false);
                    }}
                  />
                </div>

                <div className="heating-control">
                  <div className="heating-icon"><Flame size={20} /></div>
                  <div className="heating-copy">
                    <strong>Heating system</strong>
                    <p>Compare indoor heating conditions</p>
                  </div>
                  <button
                    className={`toggle ${heating ? "toggle-on" : ""}`}
                    onClick={() => {
                      setHeating((value) => !value);
                      setSimulated(false);
                    }}
                    aria-label="Toggle heating"
                  >
                    <span />
                  </button>
                </div>

                <button
                  className="primary-button"
                  onClick={() => executeSimulation()}
                  disabled={loading}
                >
                  {loading ? <LoaderCircle size={17} /> : <Activity size={17} />}
                  {loading ? "Running Simulation..." : "Run Simulation"}
                </button>

                {apiError && (
                  <div
                    className="success-message"
                    role="alert"
                    style={{ color: "#ef4444" }}
                  >
                    <AlertTriangle size={16} />
                    {apiError}
                  </div>
                )}
              </div>

              <div className="right-column">
                <div className="panel chart-panel">
                  <div className="panel-heading chart-heading">
                    <div>
                      <div className="eyebrow">PREDICTED TEMPERATURE</div>
                      <h2>{activeRoom.name}</h2>
                      <p className="panel-subtitle">
                        AWS-estimated indoor temperature over time.
                      </p>
                    </div>
                    <div className="temperature-summary">
                      <strong>{formatTemp(finalTemp)}</strong>
                      <span>At {duration} hours</span>
                    </div>
                  </div>

                  <div className="chart-legend">
                    <span className="legend-dot" />
                    <span>Estimated temperature (°C)</span>
                  </div>

                  <div className="chart-container">
                    {chartData.length > 0 ? (
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart
                          data={chartData}
                          margin={{ top: 10, right: 8, left: -18, bottom: 0 }}
                        >
                          <defs>
                            <linearGradient
                              id="temperatureFill"
                              x1="0"
                              y1="0"
                              x2="0"
                              y2="1"
                            >
                              <stop
                                offset="0%"
                                stopColor="#67e8c2"
                                stopOpacity={0.28}
                              />
                              <stop
                                offset="100%"
                                stopColor="#67e8c2"
                                stopOpacity={0.01}
                              />
                            </linearGradient>
                          </defs>
                          <CartesianGrid
                            stroke="#26323e"
                            strokeDasharray="3 5"
                            vertical={false}
                          />
                          <XAxis
                            dataKey="hour"
                            stroke="#7d8b9a"
                            tickLine={false}
                            axisLine={false}
                          />
                          <YAxis
                            stroke="#7d8b9a"
                            tickLine={false}
                            axisLine={false}
                          />
                          <Tooltip
                            contentStyle={{
                              background: "#141d27",
                              border: "1px solid #354454",
                              borderRadius: 10,
                              color: "#fff",
                            }}
                            formatter={(value) => [
                              `${value}°C`,
                              "Temperature",
                            ]}
                          />
                          <Area
                            type="monotone"
                            dataKey="temperature"
                            stroke="#67e8c2"
                            strokeWidth={3}
                            fill="url(#temperatureFill)"
                            activeDot={{ r: 5, fill: "#67e8c2" }}
                          />
                        </AreaChart>
                      </ResponsiveContainer>
                    ) : (
                      <div style={{ padding: "2rem", textAlign: "center" }}>
                        {loading
                          ? "Loading simulation data..."
                          : "Temperature data is unavailable. Run the simulation to request updated estimates."}
                      </div>
                    )}
                  </div>

                  <div className="chart-footer">
                    <div>
                      <span>Starting temperature</span>
                      <strong>{activeRoom.temp}°C</strong>
                    </div>
                    <div>
                      <span>Outdoor temperature</span>
                      <strong>{outdoorTemp}°C</strong>
                    </div>
                    <div>
                      <span>Window status</span>
                      <strong>{activeRoom.window ? "Open" : "Closed"}</strong>
                    </div>
                  </div>

                  {simulated && !apiError && (
                    <div className="success-message">
                      <CheckCircle2 size={16} />
                      AWS simulation updated.
                    </div>
                  )}
                </div>

                <div className="panel room-details">
                  <div className="panel-heading">
                    <div>
                      <div className="eyebrow">HEAT-LOSS CHECK</div>
                      <h2>Room recommendations</h2>
                    </div>
                    <Lightbulb size={21} />
                  </div>
                  <div className="chart-footer">
                    <div>
                      <span>Potential heat-loss priority</span>
                      <strong>{heatLossRoom?.name || "Not available"}</strong>
                      <p>
                        {heatLossRoom
                          ? `${heatLossRoom.window ? "Window is flagged as open" : "Window is configured closed"}; insulation is ${heatLossRoom.insulation}%.`
                          : "Room details are unavailable."}
                      </p>
                    </div>
                    <div>
                      <span>Lowest insulation</span>
                      <strong>{lowestInsulationRoom?.name || "Not available"}</strong>
                      <p>
                        {lowestInsulationRoom
                          ? `${lowestInsulationRoom.insulation}% configured insulation. Try adjusting the value and running another simulation.`
                          : "Room details are unavailable."}
                      </p>
                    </div>
                  </div>
                  <p className="panel-subtitle">
                    These are rule-based suggestions from configured room
                    settings, not measured building heat loss.
                  </p>
                </div>

                {Array.isArray(apiData?.heatingComparison) && (
                  <div className="panel room-details">
                    <div className="panel-heading">
                      <div>
                        <div className="eyebrow">SCENARIO COMPARISON</div>
                        <h2>Heating ON vs OFF</h2>
                      </div>
                      <Flame size={21} />
                    </div>
                    {apiData.heatingComparison.map((item) => (
                      <div className="chart-footer" key={item.room}>
                        <div>
                          <span>{item.room} · Heating OFF</span>
                          <strong>{formatTemp(item.withoutHeating)}</strong>
                        </div>
                        <div>
                          <span>Heating ON</span>
                          <strong>{formatTemp(item.withHeating)}</strong>
                        </div>
                        <div>
                          <span>Difference</span>
                          <strong>{formatTemp(item.difference)}</strong>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          </>
        )}

        {page === "energy" && (
          <>
            <section className="welcome-section">
              <div>
                <div className="eyebrow">ENERGY INSIGHTS</div>
                <h1>
                  Understand your <span>heating costs.</span>
                </h1>
                <p>
                  Estimate electricity usage and cost from your heater's
                  rated power, daily usage, and electricity tariff.
                </p>
              </div>
              <div className="weather-card">
                <div className="weather-icon"><Zap size={27} /></div>
                <div>
                  <span>DAILY ENERGY USE</span>
                  <strong>{energyKwh.toFixed(2)} kWh</strong>
                  <p>Calculated from your inputs</p>
                </div>
              </div>
            </section>

            <section className="metric-grid">
              <div className="metric-card">
                <div className="metric-top">
                  <span>DAILY ENERGY</span>
                  <Zap size={18} />
                </div>
                <strong className="metric-number">
                  {energyKwh.toFixed(2)}
                </strong>
                <p>kWh per day at configured usage</p>
              </div>

              <div className="metric-card">
                <div className="metric-top">
                  <span>DAILY COST</span>
                  <Activity size={18} />
                </div>
                <strong className="metric-number">
                  ₹{dailyCost.toFixed(2)}
                </strong>
                <p>Estimated electricity cost</p>
              </div>

              <div className="metric-card">
                <div className="metric-top">
                  <span>MONTHLY COST</span>
                  <BarChart3 size={18} />
                </div>
                <strong className="metric-number">
                  ₹{monthlyCost.toFixed(2)}
                </strong>
                <p>30-day estimate at the same usage</p>
              </div>

              <div className="metric-card">
                <div className="metric-top">
                  <span>HEATER POWER</span>
                  <Flame size={18} />
                </div>
                <strong className="metric-number">
                  {heaterWatts.toLocaleString("en-IN")} W
                </strong>
                <p>Configured rated power</p>
              </div>
            </section>

            <section className="dashboard-grid">
              <div className="panel controls-panel">
                <div className="panel-heading">
                  <div>
                    <div className="eyebrow">ENERGY CALCULATOR</div>
                    <h2>Configure heater usage</h2>
                  </div>
                  <div className="heading-icon"><Zap size={19} /></div>
                </div>

                <div className="control-group">
                  <div className="control-label">
                    <span><Flame size={16} /> Heater power</span>
                    <strong>{heaterWatts.toLocaleString("en-IN")} W</strong>
                  </div>
                  <input
                    type="range"
                    min="500"
                    max="5000"
                    step="100"
                    value={heaterWatts}
                    onChange={(event) =>
                      setHeaterWatts(Number(event.target.value))
                    }
                  />
                  <div className="range-labels">
                    <span>500 W</span>
                    <span>5000 W</span>
                  </div>
                </div>

                <div className="control-group">
                  <div className="control-label">
                    <span><Clock size={16} /> Daily usage</span>
                    <strong>{usageHours} hours</strong>
                  </div>
                  <input
                    type="range"
                    min="1"
                    max="24"
                    value={usageHours}
                    onChange={(event) =>
                      setUsageHours(Number(event.target.value))
                    }
                  />
                  <div className="range-labels">
                    <span>1 hour</span>
                    <span>24 hours</span>
                  </div>
                </div>

                <div className="control-group">
                  <div className="control-label">
                    <span><Zap size={16} /> Electricity tariff</span>
                    <strong>₹{electricityRate.toFixed(2)}/kWh</strong>
                  </div>
                  <input
                    type="range"
                    min="1"
                    max="20"
                    step="0.5"
                    value={electricityRate}
                    onChange={(event) =>
                      setElectricityRate(Number(event.target.value))
                    }
                  />
                  <div className="range-labels">
                    <span>₹1/kWh</span>
                    <span>₹20/kWh</span>
                  </div>
                </div>

                <p className="panel-subtitle">
                  Energy (kWh) = heater power (W) ÷ 1000 × hours.
                  Actual consumption may vary with thermostat cycling,
                  room conditions, and appliance efficiency.
                </p>
              </div>

              <div className="right-column">
                <div className="panel room-details">
                  <div className="panel-heading">
                    <div>
                      <div className="eyebrow">COST BREAKDOWN</div>
                      <h2>Estimated electricity cost</h2>
                    </div>
                    <BarChart3 size={21} />
                  </div>
                  <div className="chart-footer">
                    <div>
                      <span>Daily usage</span>
                      <strong>{energyKwh.toFixed(2)} kWh</strong>
                    </div>
                    <div>
                      <span>Daily cost</span>
                      <strong>₹{dailyCost.toFixed(2)}</strong>
                    </div>
                    <div>
                      <span>Monthly cost</span>
                      <strong>₹{monthlyCost.toFixed(2)}</strong>
                    </div>
                  </div>
                  <p className="panel-subtitle">
                    The monthly estimate assumes the same usage every day
                    for 30 days. It is independent of the thermal simulation
                    toggle and does not represent a utility bill.
                  </p>
                </div>

                <div className="insight-card">
                  <div className="insight-icon"><Lightbulb size={21} /></div>
                  <div>
                    <span className="eyebrow">ENERGY TIP</span>
                    <h3>Test different usage schedules.</h3>
                    <p>
                      Reducing daily heater runtime lowers the calculated
                      energy use and cost in direct proportion, assuming
                      the rated power and tariff remain unchanged.
                    </p>
                  </div>
                </div>

                <div className="panel room-details">
                  <div className="panel-heading">
                    <div>
                      <div className="eyebrow">THERMAL DATA</div>
                      <h2>Simulation status</h2>
                    </div>
                    <Thermometer size={21} />
                  </div>
                  <div className="chart-footer">
                    <div>
                      <span>Selected room</span>
                      <strong>{activeRoom.name}</strong>
                    </div>
                    <div>
                      <span>API temperature</span>
                      <strong>{formatTemp(finalTemp)}</strong>
                    </div>
                  </div>
                  <button
                    className="primary-button"
                    onClick={() => navigate("simulation")}
                  >
                    <Activity size={17} />
                    Open Thermal Simulation
                  </button>
                </div>
              </div>
            </section>
          </>
        )}

        <footer className="disclaimer">
          <ShieldCheck size={16} />
          <span>
            Prototype simulation only. Temperature values are shown only when
            returned by the API. Energy costs are illustrative estimates,
            not measured consumption or a validated building-physics model.
          </span>
        </footer>
      </main>
    </div>
  );
}

export default App;
