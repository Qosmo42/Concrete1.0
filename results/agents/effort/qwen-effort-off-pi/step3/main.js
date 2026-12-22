import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

// Scene setup
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87CEEB);
scene.fog = new THREE.Fog(0x87CEEB, 50, 200);

// Day/Night state
let isDay = true;
let islandGroup = new THREE.Group();
scene.add(islandGroup);

// Animation variables
let waterfallTime = 0;
let cloudTime = 0;
let islandBobTime = 0;

const camera = new THREE.PerspectiveCamera(
    60,
    window.innerWidth / window.innerHeight,
    0.1,
    1000
);
camera.position.set(25, 15, 25);
camera.lookAt(0, 0, 0);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);

// Expose renderer for draw call checking
window.renderer = renderer;

// Lighting
const ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
scene.add(ambientLight);

const directionalLight = new THREE.DirectionalLight(0xffffff, 0.8);
directionalLight.position.set(15, 30, 15);
directionalLight.castShadow = true;
directionalLight.shadow.camera.left = -30;
directionalLight.shadow.camera.right = 30;
directionalLight.shadow.camera.top = 30;
directionalLight.shadow.camera.bottom = -30;
directionalLight.shadow.mapSize.width = 2048;
directionalLight.shadow.mapSize.height = 2048;
scene.add(directionalLight);

// Stars (for night mode)
const starsGeometry = new THREE.BufferGeometry();
const starsCount = 1000;
const positions = new Float32Array(starsCount * 3);
for (let i = 0; i < starsCount * 3; i += 3) {
    const radius = 100 + Math.random() * 100;
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.random() * Math.PI;
    positions[i] = radius * Math.sin(phi) * Math.cos(theta);
    positions[i + 1] = radius * Math.cos(phi);
    positions[i + 2] = radius * Math.sin(phi) * Math.sin(theta);
}
starsGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
const starsMaterial = new THREE.PointsMaterial({
    color: 0xFFFFFF,
    size: 0.5,
    transparent: true,
    opacity: 0
});
const stars = new THREE.Points(starsGeometry, starsMaterial);
scene.add(stars);

// Island base (rocky underside)
const islandGeometry = new THREE.ConeGeometry(8, 12, 8, 1);
const islandMaterial = new THREE.MeshStandardMaterial({
    color: 0x8B7355,
    roughness: 0.9,
    metalness: 0.1
});
const island = new THREE.Mesh(islandGeometry, islandMaterial);
island.position.y = -6;
island.castShadow = true;
island.receiveShadow = true;
islandGroup.add(island);

// Grassy top
const grassGeometry = new THREE.CylinderGeometry(8, 8, 1, 8);
const grassMaterial = new THREE.MeshStandardMaterial({
    color: 0x4A7C2F,
    roughness: 0.8,
    metalness: 0.0
});
const grass = new THREE.Mesh(grassGeometry, grassMaterial);
grass.position.y = 0.5;
grass.castShadow = true;
grass.receiveShadow = true;
islandGroup.add(grass);

// Pine trees
function createPineTree(x, z) {
    const tree = new THREE.Group();
    
    // Trunk
    const trunkGeometry = new THREE.CylinderGeometry(0.3, 0.4, 2, 6);
    const trunkMaterial = new THREE.MeshStandardMaterial({
        color: 0x4A3728,
        roughness: 0.9
    });
    const trunk = new THREE.Mesh(trunkGeometry, trunkMaterial);
    trunk.position.y = 1;
    trunk.castShadow = true;
    tree.add(trunk);
    
    // Foliage layers
    const foliageMaterial = new THREE.MeshStandardMaterial({
        color: 0x2D5016,
        roughness: 0.8
    });
    
    for (let i = 0; i < 3; i++) {
        const size = 2 - i * 0.5;
        const foliageGeometry = new THREE.ConeGeometry(size, 2, 6);
        const foliage = new THREE.Mesh(foliageGeometry, foliageMaterial);
        foliage.position.y = 2 + i * 1.2;
        foliage.castShadow = true;
        tree.add(foliage);
    }
    
    tree.position.set(x, 1, z);
    return tree;
}

islandGroup.add(createPineTree(-4, -3));
islandGroup.add(createPineTree(3, -4));
islandGroup.add(createPineTree(-2, 4));

// Cottage
function createCottage() {
    const cottage = new THREE.Group();
    
    // Base
    const baseGeometry = new THREE.BoxGeometry(3, 2, 2.5);
    const baseMaterial = new THREE.MeshStandardMaterial({
        color: 0xD2B48C,
        roughness: 0.7
    });
    const base = new THREE.Mesh(baseGeometry, baseMaterial);
    base.position.y = 1;
    base.castShadow = true;
    base.receiveShadow = true;
    cottage.add(base);
    
    // Roof
    const roofGeometry = new THREE.ConeGeometry(2.5, 1.5, 4);
    const roofMaterial = new THREE.MeshStandardMaterial({
        color: 0x8B4513,
        roughness: 0.8
    });
    const roof = new THREE.Mesh(roofGeometry, roofMaterial);
    roof.position.y = 2.75;
    roof.rotation.y = Math.PI / 4;
    roof.castShadow = true;
    cottage.add(roof);
    
    // Chimney
    const chimneyGeometry = new THREE.BoxGeometry(0.4, 1.2, 0.4);
    const chimneyMaterial = new THREE.MeshStandardMaterial({
        color: 0x696969,
        roughness: 0.9
    });
    const chimney = new THREE.Mesh(chimneyGeometry, chimneyMaterial);
    chimney.position.set(1, 3.2, 0.8);
    chimney.castShadow = true;
    cottage.add(chimney);
    
    // Door
    const doorGeometry = new THREE.BoxGeometry(0.6, 1.2, 0.1);
    const doorMaterial = new THREE.MeshStandardMaterial({
        color: 0x654321,
        roughness: 0.8
    });
    const door = new THREE.Mesh(doorGeometry, doorMaterial);
    door.position.set(0, 0.6, 1.26);
    cottage.add(door);
    
    // Windows (will glow at night)
    const windowMaterial = new THREE.MeshStandardMaterial({
        color: 0x87CEEB,
        emissive: 0x000000,
        emissiveIntensity: 0,
        roughness: 0.3
    });
    
    const windowGeometry = new THREE.BoxGeometry(0.5, 0.5, 0.1);
    
    const window1 = new THREE.Mesh(windowGeometry, windowMaterial);
    window1.position.set(-0.8, 1.2, 1.26);
    cottage.add(window1);
    
    const window2 = new THREE.Mesh(windowGeometry, windowMaterial);
    window2.position.set(0.8, 1.2, 1.26);
    cottage.add(window2);
    
    cottage.position.set(2, 1, 2);
    return cottage;
}

const cottage = createCottage();
islandGroup.add(cottage);

// Waterfall
function createWaterfall() {
    const waterfall = new THREE.Group();
    
    // Water stream
    const waterGeometry = new THREE.PlaneGeometry(1.5, 8, 1, 20);
    const waterMaterial = new THREE.MeshStandardMaterial({
        color: 0x4A90E2,
        transparent: true,
        opacity: 0.7,
        roughness: 0.1,
        metalness: 0.3
    });
    const water = new THREE.Mesh(waterGeometry, waterMaterial);
    water.position.set(-7.5, -3, 0);
    water.rotation.y = Math.PI / 2;
    waterfall.add(water);
    waterfall.userData.water = water;
    
    // Water pool at bottom
    const poolGeometry = new THREE.CylinderGeometry(2, 2, 0.3, 16);
    const poolMaterial = new THREE.MeshStandardMaterial({
        color: 0x4A90E2,
        transparent: true,
        opacity: 0.6,
        roughness: 0.1
    });
    const pool = new THREE.Mesh(poolGeometry, poolMaterial);
    pool.position.set(-7.5, -7, 0);
    waterfall.add(pool);
    
    return waterfall;
}

const waterfall = createWaterfall();
islandGroup.add(waterfall);

// Clouds
function createCloud(x, y, z) {
    const cloud = new THREE.Group();
    const cloudMaterial = new THREE.MeshStandardMaterial({
        color: 0xFFFFFF,
        roughness: 0.9,
        transparent: true,
        opacity: 0.8
    });
    
    // Multiple spheres to create cloud shape
    const positions = [
        [0, 0, 0, 1.5],
        [1.2, 0.3, 0, 1.2],
        [-1.2, 0.2, 0, 1.3],
        [0.5, 0.5, 0.5, 1],
        [-0.5, 0.4, -0.5, 1.1]
    ];
    
    positions.forEach(([px, py, pz, size]) => {
        const sphereGeometry = new THREE.SphereGeometry(size, 8, 8);
        const sphere = new THREE.Mesh(sphereGeometry, cloudMaterial);
        sphere.position.set(px, py, pz);
        cloud.add(sphere);
    });
    
    cloud.position.set(x, y, z);
    return cloud;
}

const clouds = [];
clouds.push(createCloud(-15, 12, -10));
clouds.push(createCloud(12, 15, -8));
clouds.push(createCloud(8, 10, 12));
clouds.forEach(cloud => scene.add(cloud));

// Controls
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.05;
controls.minDistance = 10;
controls.maxDistance = 50;
controls.maxPolarAngle = Math.PI / 2;

// Day/Night toggle
function toggleDayNight() {
    isDay = !isDay;
    
    if (isDay) {
        // Day mode
        scene.background = new THREE.Color(0x87CEEB);
        scene.fog.color = new THREE.Color(0x87CEEB);
        ambientLight.intensity = 0.6;
        directionalLight.intensity = 0.8;
        starsMaterial.opacity = 0;
        
        // Turn off window glow
        cottage.children.forEach(child => {
            if (child.material && child.material.emissive) {
                child.material.emissive.setHex(0x000000);
                child.material.emissiveIntensity = 0;
            }
        });
    } else {
        // Night mode
        scene.background = new THREE.Color(0x0a0a1a);
        scene.fog.color = new THREE.Color(0x0a0a1a);
        ambientLight.intensity = 0.2;
        directionalLight.intensity = 0.3;
        starsMaterial.opacity = 1;
        
        // Turn on window glow
        cottage.children.forEach(child => {
            if (child.material && child.material.emissive) {
                child.material.emissive.setHex(0xFFAA44);
                child.material.emissiveIntensity = 1.5;
            }
        });
    }
}

document.getElementById('dayNightButton').addEventListener('click', toggleDayNight);

// Animation loop
function animate() {
    requestAnimationFrame(animate);
    
    const deltaTime = 0.016; // ~60fps
    
    // Animate waterfall (flowing effect)
    waterfallTime += deltaTime;
    const water = waterfall.userData.water;
    if (water) {
        const positions = water.geometry.attributes.position;
        const originalPositions = water.geometry.attributes.position.array;
        for (let i = 0; i < positions.count; i++) {
            const y = originalPositions[i * 3 + 1];
            const waveOffset = Math.sin(y * 2 + waterfallTime * 3) * 0.1;
            positions.setZ(i, waveOffset);
        }
        positions.needsUpdate = true;
    }
    
    // Animate clouds (slow drift)
    cloudTime += deltaTime;
    clouds.forEach((cloud, index) => {
        cloud.position.x += Math.sin(cloudTime * 0.5 + index) * 0.005;
        cloud.position.z += Math.cos(cloudTime * 0.3 + index) * 0.003;
    });
    
    // Animate island (gentle bob)
    islandBobTime += deltaTime;
    islandGroup.position.y = Math.sin(islandBobTime * 0.5) * 0.3;
    islandGroup.rotation.y += 0.001;
    
    controls.update();
    renderer.render(scene, camera);
}

// Handle window resize
window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
});

animate();