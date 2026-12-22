import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

// Scene setup
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87CEEB);
scene.fog = new THREE.Fog(0x87CEEB, 50, 200);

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
scene.add(island);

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
scene.add(grass);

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

scene.add(createPineTree(-4, -3));
scene.add(createPineTree(3, -4));
scene.add(createPineTree(-2, 4));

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
    
    cottage.position.set(2, 1, 2);
    return cottage;
}

scene.add(createCottage());

// Waterfall
function createWaterfall() {
    const waterfall = new THREE.Group();
    
    // Water stream
    const waterGeometry = new THREE.PlaneGeometry(1.5, 8);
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

scene.add(createWaterfall());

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

scene.add(createCloud(-15, 12, -10));
scene.add(createCloud(12, 15, -8));
scene.add(createCloud(8, 10, 12));

// Controls
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.05;
controls.minDistance = 10;
controls.maxDistance = 50;
controls.maxPolarAngle = Math.PI / 2;

// Animation loop
function animate() {
    requestAnimationFrame(animate);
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