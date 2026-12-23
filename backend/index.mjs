
const DEFAULT_ROOMS = [
  { id: "living", name: "Living Room", initialTemp: 20, insulation: 6, windowArea: 3 },
  { id: "bedroom", name: "Bedroom", initialTemp: 19, insulation: 7, windowArea: 2 },
  { id: "kitchen", name: "Kitchen", initialTemp: 21, insulation: 5, windowArea: 2 },
  { id: "study", name: "Study Room", initialTemp: 18, insulation: 4, windowArea: 3 },
];

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function normalizeRoom(room, index) {
  const normalized = {
    id: String(room.id ?? `room-${index + 1}`),
    name: String(room.name ?? `Room ${index + 1}`),
    initialTemp: Number(room.initialTemp ?? 20),
    insulation: Number(room.insulation ?? 5),
    windowArea: Number(room.windowArea ?? 2),
  };

  if (
    !Number.isFinite(normalized.initialTemp) ||
    normalized.initialTemp < -20 ||
    normalized.initialTemp > 50
  ) {
    throw new Error(`Invalid initial temperature for ${normalized.name}.`);
  }

  if (
    !Number.isFinite(normalized.insulation) ||
    normalized.insulation < 1 ||
    normalized.insulation > 10
  ) {
    throw new Error(`Insulation for ${normalized.name} must be between 1 and 10.`);
  }

  if (
    !Number.isFinite(normalized.windowArea) ||
    normalized.windowArea < 0 ||
    normalized.windowArea > 10
  ) {
    throw new Error(`Window area for ${normalized.name} must be between 0 and 10.`);
  }

  return normalized;
}

function predictRoom(room, outdoorTemp, hours, heatingOn) {
  let temp = room.initialTemp;

  const series = [
    {
      hour: 0,
      temperature: Number(temp.toFixed(2)),
    },
  ];

  for (let hour = 1; hour <= hours; hour++) {
    const insulation = clamp(room.insulation, 1, 10);
    const windowArea = clamp(room.windowArea, 0, 10);

    // Illustrative heat-loss model; not validated building physics.
    const lossRate =
      0.018 + (10 - insulation) * 0.004 + windowArea * 0.003;

    const heatLoss = (outdoorTemp - temp) * lossRate;
    const heatingGain = heatingOn ? 0.65 : 0;

    temp += heatLoss + heatingGain;

    series.push({
      hour,
      temperature: Number(temp.toFixed(2)),
    });
  }

  return {
    roomId: room.id,
    roomName: room.name,
    startingTemperature: room.initialTemp,
    finalTemperature: Number(temp.toFixed(2)),
    temperatureDrop: Number((room.initialTemp - temp).toFixed(2)),
    series,
  };
}

function runSimulation(input = {}) {
  const outdoorTemp = Number(input.outdoorTemp ?? -5);
  const hours = Number(input.hours ?? 12);

  const heatingOn =
    input.heatingOn === true ||
    input.heatingOn === "true" ||
    input.heatingOn === 1;

  if (
    !Number.isFinite(outdoorTemp) ||
    outdoorTemp < -60 ||
    outdoorTemp > 60
  ) {
    throw new Error("Outdoor temperature must be between -60 and 60.");
  }

  if (!Number.isInteger(hours) || hours < 1 || hours > 72) {
    throw new Error("Duration must be an integer between 1 and 72 hours.");
  }

  const sourceRooms =
    Array.isArray(input.rooms) && input.rooms.length > 0
      ? input.rooms
      : DEFAULT_ROOMS;

  if (sourceRooms.length > 20) {
    throw new Error("A maximum of 20 rooms is supported.");
  }

  const rooms = sourceRooms.map(normalizeRoom);

  const predictions = rooms.map((room) =>
    predictRoom(room, outdoorTemp, hours, heatingOn)
  );

  // Always calculate both scenarios independently.
  const withoutHeating = rooms.map((room) =>
    predictRoom(room, outdoorTemp, hours, false)
  );

  const withHeating = rooms.map((room) =>
    predictRoom(room, outdoorTemp, hours, true)
  );

  const averageFinalTemp =
    predictions.reduce((sum, room) => sum + room.finalTemperature, 0) /
    predictions.length;

  const coldestRoom = predictions.reduce((coldest, room) =>
    room.finalTemperature < coldest.finalTemperature ? room : coldest
  );

  const heatingComparison = rooms.map((room, index) => ({
    roomName: room.name,
    withHeating: withHeating[index].finalTemperature,
    withoutHeating: withoutHeating[index].finalTemperature,
    difference: Number(
      (
        withHeating[index].finalTemperature -
        withoutHeating[index].finalTemperature
      ).toFixed(2)
    ),
  }));

  return {
    success: true,
    model: "illustrative-thermal-loss-v1",
    inputs: {
      outdoorTemp,
      hours,
      heatingOn,
    },
    summary: {
      roomCount: predictions.length,
      averageFinalTemperature: Number(averageFinalTemp.toFixed(2)),
      coldestRoom: coldestRoom.roomName,
      coldestRoomTemperature: coldestRoom.finalTemperature,
    },
    rooms: predictions,
    heatingComparison,
    disclaimer:
      "Illustrative simulation only. Not validated building-physics, energy, or safety advice.",
  };
}

export const handler = async (event = {}) => {
  try {
    const method =
      event.requestContext?.http?.method ?? event.httpMethod ?? "POST";

    const headers = {
      "content-type": "application/json",
      "access-control-allow-origin": "*",
      "access-control-allow-methods": "GET,POST,OPTIONS",
      "access-control-allow-headers": "content-type",
    };

    if (method === "OPTIONS") {
      return {
        statusCode: 204,
        headers,
        body: "",
      };
    }

    let input = event;

    if (event.body) {
      input =
        typeof event.body === "string"
          ? JSON.parse(event.body)
          : event.body;
    }

    const result = runSimulation(input);

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify(result),
    };
  } catch (error) {
    return {
      statusCode: 400,
      headers: {
        "content-type": "application/json",
        "access-control-allow-origin": "*",
      },
      body: JSON.stringify({
        success: false,
        error: error.message || "Simulation failed.",
      }),
    };
  }
};

if (process.argv[1]?.endsWith("index.mjs")) {
  console.log(JSON.stringify(runSimulation(), null, 2));
}
