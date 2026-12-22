package com.modernairliners;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashSet;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.*;

class AssetIntegrityTest {
    private static final Path RESOURCES = Path.of("src/main/resources");

    @Test
    void allAirlinersHaveValidPhysicsModelsAudioAndRecipes() throws IOException {
        JsonObject sounds = readJson(RESOURCES.resolve("assets/modern_airliners/sounds.json"));
        for (String soundKey : new String[]{"jet_start", "turbofan_twin", "turbofan_quad", "supersonic_jet", "thrust_reverser"}) {
            assertTrue(sounds.has(soundKey), "Missing sounds.json key: " + soundKey);
            Path ogg = RESOURCES.resolve("assets/modern_airliners/sounds/" + soundKey + ".ogg");
            assertTrue(Files.isRegularFile(ogg), "Missing OGG audio: " + ogg);
            byte[] header = Files.readAllBytes(ogg);
            assertTrue(header.length > 256, "OGG file too small: " + ogg);
            assertEquals('O', (char) header[0]);
            assertEquals('g', (char) header[1]);
            assertEquals('g', (char) header[2]);
            assertEquals('S', (char) header[3]);
        }

        for (AirlinerSpec spec : AirlinerSpec.values()) {
            String id = spec.id();

            // 1. Aircraft flight data JSON (pure civilian: 0 weapon slots, >= 8 seats, >= 8 bounding boxes)
            Path dataPath = RESOURCES.resolve("data/modern_airliners/aircraft/" + id + ".json");
            assertTrue(Files.isRegularFile(dataPath), "Missing aircraft data JSON: " + dataPath);
            JsonObject data = readJson(dataPath);
            JsonArray slots = data.getAsJsonArray("inventorySlots");
            assertNotNull(slots, "Missing inventorySlots in " + id);
            for (JsonElement el : slots) {
                String type = el.getAsJsonObject().get("type").getAsString();
                assertNotEquals("weapon", type, "Civilian airliner must not have weapon slots: " + id);
            }
            assertTrue(data.getAsJsonArray("passengerPositions").size() >= 8, "Too few passenger seats in " + id);
            assertTrue(data.getAsJsonArray("boundingBoxes").size() >= 8, "Too few boundingBoxes in " + id);
            assertTrue(data.getAsJsonArray("trails").size() >= 2, "Missing trails in " + id);

            // 2. BBModel mesh validation: strictly 4-vertex quad faces, >= 2500 faces, 1024x1024 texture, compact bounds & required bones
            Path bbPath = RESOURCES.resolve("assets/modern_airliners/objects/" + id + ".bbmodel");
            assertTrue(Files.isRegularFile(bbPath), "Missing bbmodel: " + bbPath);
            JsonObject bb = readJson(bbPath);
            JsonArray elements = bb.getAsJsonArray("elements");
            assertTrue(elements.size() >= 10, "Too few mesh elements in " + id);
            int totalFaces = 0;
            double minX = Double.POSITIVE_INFINITY;
            double maxX = Double.NEGATIVE_INFINITY;
            double minZ = Double.POSITIVE_INFINITY;
            double maxZ = Double.NEGATIVE_INFINITY;
            for (JsonElement elemEl : elements) {
                JsonObject elem = elemEl.getAsJsonObject();
                assertEquals("mesh", elem.get("type").getAsString(), "Expected mesh element in " + id);
                JsonObject verts = elem.getAsJsonObject("vertices");
                for (var vEntry : verts.entrySet()) {
                    JsonArray v = vEntry.getValue().getAsJsonArray();
                    double vx = v.get(0).getAsDouble() / 16.0;
                    double vz = v.get(2).getAsDouble() / 16.0;
                    minX = Math.min(minX, vx);
                    maxX = Math.max(maxX, vx);
                    minZ = Math.min(minZ, vz);
                    maxZ = Math.max(maxZ, vz);
                }
                JsonObject faces = elem.getAsJsonObject("faces");
                assertTrue(faces.size() > 0, "Empty mesh element in " + id);
                totalFaces += faces.size();
                for (var entry : faces.entrySet()) {
                    JsonObject face = entry.getValue().getAsJsonObject();
                    assertEquals(4, face.getAsJsonArray("vertices").size(), "Non-quad face in " + id);
                }
            }
            assertTrue(totalFaces >= 2500, "Expected >= 2500 quad faces in " + id + ", got " + totalFaces);

            double[] bounds = switch (spec) {
                case GULFSTREAM_G650 -> new double[]{12.8, 15.2, 12.8, 15.2};
                case COMAC_C919 -> new double[]{16.0, 19.0, 14.8, 17.5};
                case AIRBUS_A350_900 -> new double[]{24.5, 27.5, 23.8, 26.8};
                case BOEING_747_8 -> new double[]{28.5, 31.5, 25.5, 28.5};
                case CONCORDE -> new double[]{23.5, 26.5, 9.4, 11.4};
            };
            double length = maxZ - minZ;
            double wingspan = maxX - minX;
            assertTrue(length >= bounds[0] && length <= bounds[1],
                    "Length " + length + "m out of bounds [" + bounds[0] + ", " + bounds[1] + "] for " + id);
            assertTrue(wingspan >= bounds[2] && wingspan <= bounds[3],
                    "Wingspan " + wingspan + "m out of bounds [" + bounds[2] + ", " + bounds[3] + "] for " + id);

            double pilotZ = data.getAsJsonArray("passengerPositions").get(0).getAsJsonArray()
                    .get(0).getAsJsonObject().get("z").getAsDouble();
            double minZoom = (pilotZ - minZ) + 8.0;
            assertTrue(spec.cameraZoom() >= minZoom,
                    "cameraZoom " + spec.cameraZoom() + " < required " + minZoom + " for " + id);

            Path texturePath = RESOURCES.resolve("assets/modern_airliners/textures/entity/" + id + ".png");
            assertTrue(Files.isRegularFile(texturePath), "Missing entity texture: " + texturePath);
            byte[] pngHeader = Files.readAllBytes(texturePath);
            assertTrue(pngHeader.length >= 24, "Invalid PNG file: " + texturePath);
            int texW = ByteBuffer.wrap(pngHeader, 16, 4).getInt();
            int texH = ByteBuffer.wrap(pngHeader, 20, 4).getInt();
            assertEquals(1024, texW, "Expected 1024px texture width for " + id);
            assertEquals(1024, texH, "Expected 1024px texture height for " + id);

            Set<String> boneNames = new HashSet<>();
            collectBoneNames(bb.getAsJsonArray("outliner"), boneNames);
            assertTrue(boneNames.contains("fuselage"), "Missing 'fuselage' bone in " + id);
            assertTrue(boneNames.contains("glass"), "Missing 'glass' bone in " + id);
            assertTrue(boneNames.contains("cockpit_glow"), "Missing 'cockpit_glow' bone in " + id);
            assertTrue(boneNames.contains("gear_nose"), "Missing 'gear_nose' bone in " + id);
            assertTrue(boneNames.contains("gear_left"), "Missing 'gear_left' bone in " + id);
            assertTrue(boneNames.contains("gear_right"), "Missing 'gear_right' bone in " + id);
            assertTrue(boneNames.contains("rudder"), "Missing 'rudder' bone in " + id);
            assertTrue(boneNames.contains("elevator_left"), "Missing 'elevator_left' bone in " + id);
            assertTrue(boneNames.contains("elevator_right"), "Missing 'elevator_right' bone in " + id);
            assertTrue(boneNames.contains("aileron_left"), "Missing 'aileron_left' bone in " + id);
            assertTrue(boneNames.contains("aileron_right"), "Missing 'aileron_right' bone in " + id);
            assertUnitAxis(spec.rudderHingeAxis(), id + " rudderHingeAxis");
            assertUnitAxis(spec.elevatorLeftHingeAxis(), id + " elevatorLeftHingeAxis");
            assertUnitAxis(spec.elevatorRightHingeAxis(), id + " elevatorRightHingeAxis");
            assertUnitAxis(spec.aileronLeftHingeAxis(), id + " aileronLeftHingeAxis");
            assertUnitAxis(spec.aileronRightHingeAxis(), id + " aileronRightHingeAxis");
            assertTrue(boneNames.contains("nav_lights"), "Missing 'nav_lights' bone in " + id);
            assertTrue(boneNames.contains("strobe_lights"), "Missing 'strobe_lights' bone in " + id);
            if (spec.hasDroopNose()) {
                assertTrue(boneNames.contains("droop_nose"), "Missing Concorde 'droop_nose' bone");
            }
            if (spec.hasAfterburner()) {
                assertTrue(boneNames.contains("afterburner"), "Missing Concorde 'afterburner' bone");
            }

            // 3. Recipe & item model
            Path recipePath = RESOURCES.resolve("data/modern_airliners/recipe/" + id + ".json");
            assertTrue(Files.isRegularFile(recipePath), "Missing recipe: " + recipePath);
            Path itemModelPath = RESOURCES.resolve("assets/modern_airliners/models/item/" + id + ".json");
            assertTrue(Files.isRegularFile(itemModelPath), "Missing item model: " + itemModelPath);
        }

        // 4. Crafting components
        for (String comp : new String[]{"turbofan_engine", "composite_airframe", "avionics_suite"}) {
            assertTrue(Files.isRegularFile(RESOURCES.resolve("data/modern_airliners/recipe/" + comp + ".json")));
            assertTrue(Files.isRegularFile(RESOURCES.resolve("assets/modern_airliners/models/item/" + comp + ".json")));
            assertTrue(Files.isRegularFile(RESOURCES.resolve("assets/modern_airliners/textures/item/" + comp + ".png")));
        }

        // 5. Localization parity across en_us, zh_cn, zh_tw
        JsonObject en = readJson(RESOURCES.resolve("assets/modern_airliners/lang/en_us.json"));
        JsonObject zhCn = readJson(RESOURCES.resolve("assets/modern_airliners/lang/zh_cn.json"));
        JsonObject zhTw = readJson(RESOURCES.resolve("assets/modern_airliners/lang/zh_tw.json"));
        assertEquals(en.keySet(), zhCn.keySet(), "en_us and zh_cn keys must match");
        assertEquals(en.keySet(), zhTw.keySet(), "en_us and zh_tw keys must match");
    }

    @Test
    void screenHandlerAllowsPassengersAndLargeAirlinerRange() {
        // Delegates from ModernAirlinerScreenHandler.isWithinInteractionRange to avoid loading modCompileOnly superclass.
        // Seated passengers must stay valid even far beyond the vanilla 8-block limit.
        assertTrue(AirlinerSpec.isWithinInteractionRange(true, 9.5, 16.0));
        assertTrue(AirlinerSpec.isWithinInteractionRange(true, 40.0, 32.0));

        // Ground players must stay valid within max(12.0, cullingRadius).
        assertTrue(AirlinerSpec.isWithinInteractionRange(false, 11.9, 8.0));
        assertFalse(AirlinerSpec.isWithinInteractionRange(false, 12.1, 8.0));
        assertTrue(AirlinerSpec.isWithinInteractionRange(false, 15.9, 16.0));
        assertFalse(AirlinerSpec.isWithinInteractionRange(false, 16.1, 16.0));
        assertTrue(AirlinerSpec.isWithinInteractionRange(false, 31.9, 32.0));
        assertFalse(AirlinerSpec.isWithinInteractionRange(false, 32.1, 32.0));
    }

    @Test
    void allAirlinersHaveStableEngineSpoolAndTakeoffPhysics() throws IOException {
        for (AirlinerSpec spec : AirlinerSpec.values()) {
            float rx = spec.engineReactionSpeed();
            assertTrue(rx >= 60.0f && rx <= 200.0f,
                    "engineReactionSpeed must be in ticks (60-200) for realistic jet spool-up: " + spec.id());
            double thrustScale = spec.thrustAccelerationScale();
            assertTrue(thrustScale > 0.02 && thrustScale <= 0.20,
                    "thrustAccelerationScale must be damped for progressive acceleration: " + spec.id());

            JsonObject props = readJson(RESOURCES.resolve("data/modern_airliners/aircraft/" + spec.id() + ".json"))
                    .getAsJsonObject("properties");
            double engineSpeed = props.get("engineSpeed").getAsDouble();
            double friction = props.get("friction").getAsDouble();
            double hDecay = props.get("horizontalDecay").getAsDouble();
            double vDecay = props.get("verticalDecay").getAsDouble();
            double groundFriction = props.get("groundFriction").getAsDouble();
            double lift = props.get("lift").getAsDouble();
            double groundPitch = props.get("groundPitch").getAsDouble();
            assertTrue(groundPitch > 0.0, "groundPitch must be positive for runway liftoff: " + spec.id());

            // 1. Verify low-throttle (10%) engine power converges smoothly without oscillation or blowup.
            double factor = 1.0 / rx;
            double epLow = 0.0;
            for (int t = 0; t < 200; t++) {
                double next = epLow * (1.0 - factor) + 0.10 * factor;
                assertTrue(Double.isFinite(next) && next >= epLow - 1e-9 && next <= 0.10 + 1e-6,
                        "Engine power unstable at 10% throttle for " + spec.id() + ": " + next);
                epLow = next;
            }

            // 2. Simulate full-throttle runway roll -> liftoff -> long progressive climb-out to cruise.
            double ep = 0.0;
            double vx = 0.0;
            double vy = 0.0;
            double pitch = -groundPitch;
            boolean onGround = true;
            int liftoffTick = -1;
            double kmhAt5s = 0.0;
            double kmhAt15s = 0.0;
            for (int t = 1; t <= 1600; t++) {
                ep = ep * (1.0 - factor) + 1.0 * factor;
                assertTrue(Double.isFinite(ep) && ep >= 0.0 && ep <= 1.0 + 1e-6, "ep out of bounds: " + ep);
                if (!onGround && t > liftoffTick + 50) {
                    pitch *= 0.94;
                }
                double rad = Math.toRadians(pitch);
                double fx = Math.cos(rad);
                double fy = -Math.sin(rad);
                double spd = Math.hypot(vx, vy);
                double dot = Math.max(0.0, fx * vx + fy * vy);
                double align = spd > 1e-9 ? Math.clamp((fx * vx + fy * vy) / spd, 0.0, 1.0) : 0.0;
                double liftEff = Math.min(1.0, dot * lift * 10.0 * (1.0 - Math.abs(fy))) * align;
                double gravity = (1.0 - liftEff) * 0.04;

                // Match AircraftEntity.convertPower(forward): redirect velocity smoothly toward nose vector.
                if (spd > 1e-9) {
                    double cDot = Math.abs((fx * vx + fy * vy) / spd);
                    double lf = lift * Math.min(1.0, dot * lift * 10.0) * align;
                    double nx = (vx / spd) * (1.0 - lf) + fx * lf;
                    double ny = (vy / spd) * (1.0 - lf) + fy * lf;
                    double scale = spd * (cDot * friction + (1.0 - friction));
                    vx = nx * scale;
                    vy = ny * scale;
                }

                double drag = onGround
                        ? (groundFriction * Math.clamp(gravity / 0.04, 0.0, 1.0) + (1.0 - Math.clamp(gravity / 0.04, 0.0, 1.0))) * 0.5 + 0.5
                        : (1.0 - friction);
                vx *= drag * hDecay;
                vy = vy * drag * vDecay - gravity;

                double thrust = (ep * ep) * engineSpeed * 1.25;
                double maxBps = engineSpeed * 500.0;
                double fwdBps = Math.max(0.0, fx * vx + fy * vy) * 20.0;
                thrust *= Math.clamp((1.0 - fwdBps / maxBps) / 0.25, 0.0, 1.0);
                if (onGround) {
                    thrust *= 0.75;
                }
                thrust *= thrustScale;
                vx += fx * thrust;
                vy += fy * thrust;

                if (onGround) {
                    if (vy > 0.001) {
                        onGround = false;
                        liftoffTick = t;
                    } else {
                        vy = 0.0;
                    }
                }
                double kmh = Math.hypot(vx, vy) * 72.0;
                assertTrue(Double.isFinite(kmh) && kmh < 950.0, "Speed runaway for " + spec.id() + ": " + kmh + " km/h");
                if (t == 100) {
                    kmhAt5s = kmh;
                } else if (t == 300) {
                    kmhAt15s = kmh;
                }
            }
            assertTrue(liftoffTick >= 100 && liftoffTick <= 300,
                    "Expected realistic 5-15s runway takeoff roll for " + spec.id() + ", got " + liftoffTick + " ticks");
            double cruiseKmh = Math.hypot(vx, vy) * 72.0;
            assertTrue(kmhAt5s < 60.0, "Should still be rolling slowly at 5s for " + spec.id() + ", got " + kmhAt5s);
            assertTrue(kmhAt15s < cruiseKmh * 0.75, "Should still be accelerating toward cruise at 15s for " + spec.id());
            double expectedMin = spec == AirlinerSpec.CONCORDE ? 750.0 : 400.0;
            double expectedMax = spec == AirlinerSpec.CONCORDE ? 900.0 : 560.0;
            assertTrue(cruiseKmh >= expectedMin && cruiseKmh <= expectedMax,
                    "Expected high-speed cruise [" + expectedMin + "," + expectedMax + "] km/h for " + spec.id() + ", got " + cruiseKmh);
        }
    }

    private static void collectBoneNames(JsonArray nodes, Set<String> names) {
        for (JsonElement node : nodes) {
            if (node.isJsonObject()) {
                JsonObject obj = node.getAsJsonObject();
                if (obj.has("name")) {
                    names.add(obj.get("name").getAsString());
                }
                if (obj.has("children")) {
                    collectBoneNames(obj.getAsJsonArray("children"), names);
                }
            }
        }
    }

    private static void assertUnitAxis(float[] axis, String label) {
        assertEquals(3, axis.length, label + " must have 3 components");
        double len = Math.sqrt(axis[0] * axis[0] + axis[1] * axis[1] + axis[2] * axis[2]);
        assertEquals(1.0, len, 1e-3, label + " must be a unit vector");
    }

    private static JsonObject readJson(Path path) throws IOException {
        return JsonParser.parseString(Files.readString(path, StandardCharsets.UTF_8)).getAsJsonObject();
    }
}
