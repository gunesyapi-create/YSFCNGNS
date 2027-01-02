
import * as THREE from "three";
import RAPIER from "rapier";

import {
  Fn,
  time,
  positionLocal,
  sin,
  cos,
  vec3,
  pass,
  mrt,
  normalView,
  screenUV,
  builtinAOContext
} from "three/tsl";

import { bloom } from "three/addons/tsl/display/BloomNode.js";
import { ao } from "three/addons/tsl/display/GTAONode.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

// ============================================================
// GÜNEŞ OPEN WORLD
// BUILD 0.3.0
// WEBGPU + WEBGL2 FALLBACK
// THREE.JS + TSL + RAPIER
// ============================================================

const $ = (id) => {
  const element = document.getElementById(id);

  if (!element) {
    throw new Error("HTML elementi bulunamadı: " + id);
  }

  return element;
};

const clamp = (v, min, max) =>
  Math.max(min, Math.min(max, v));

const lerp = (a, b, t) =>
  a + (b - a) * t;

const random = (min, max) =>
  min + Math.random() * (max - min);

const CONFIG = {
  version: "0.3.0",
  quality: "ultra",
  worldSize: 1100,
  roadWidth: 18,
  cityRadius: 360,
  fixedTimeStep: 1 / 60,
  trafficCount: 8,
  reflectionResolution: 128,
  waterResolution: 128
};

let renderer;
let physicsWorld;
let eventQueue;
let renderPipeline;
let reflectionCamera;
let reflectionTarget;
let gltfLoader;

let scene;
let camera;

let player;
let characterRig;
let vehicle;
let vehicleBody;
let vehicleCollider;
let vehicleBodyMesh;
let vehicleBodyGeometry;

let waterMesh;
let waterMaterial;

let bloomNode;
let aoNode;
let sceneColorNode;

let gameStarted = false;
let isDriving = false;
let fatalError = false;

let physicsAccumulator = 0;
let elapsedTime = 0;
let reflectionTimer = 0;
let trafficEnabled = true;
let reflectionsEnabled = true;
let shadowsEnabled = true;
let waterEnabled = true;
let bloomEnabled = true;
let aoEnabled = true;

let gameTime = 8;
let playerStamina = 100;
let playerHealth = 100;
let vehicleHealth = 100;

let vehicleEnginePower = 1;
let vehicleDamageLevel = 0;
let vehicleImpactSpeed = 0;

let carSpeed = 0;
let cameraYaw = 0;
let cameraPitch = 0.3;
let cameraDistance = 9;

let jumpVelocity = 0;
let grounded = true;
let jumpRequested = false;

const keys = {};

const mobileInput = {
  x: 0,
  y: 0,
  running: false
};

const buildingColliders = [];
const trafficVehicles = [];
const damageDents = [];

const ROAD_COORDS = [
  -360, -270, -180, -90,
  0, 90, 180, 270, 360
];

const sceneTarget = new THREE.Vector3();
const cameraDestination = new THREE.Vector3();

const forwardVector = new THREE.Vector3();
const rightVector = new THREE.Vector3();
const movementVector = new THREE.Vector3();

const temporaryObject = new THREE.Object3D();

const clock = new THREE.Clock();

let toastTimeout;

// ============================================================
// ERROR HANDLING
// ============================================================

function showFatalError(message) {
  fatalError = true;

  console.error("GÜNEŞ OPEN WORLD ERROR:", message);

  const loading = document.getElementById("loading");

  if (!loading) return;

  loading.classList.remove("hidden");

  $("loadingText").textContent =
    "ENGINE ERROR: " + message;

  $("loadingText").style.color = "#ff5555";
}

window.addEventListener("error", (event) => {
  showFatalError(
    event.message || "JavaScript error"
  );
});

window.addEventListener("unhandledrejection", (event) => {
  showFatalError(
    event.reason?.message ||
    String(event.reason)
  );
});

// ============================================================
// LOADING
// ============================================================

function setLoading(progress, message) {
  $("loadingProgress").style.width =
    clamp(progress, 0, 100) + "%";

  $("loadingText").textContent = message;
}

// ============================================================
// RENDERER INITIALIZATION
// ============================================================

async function initializeRenderer() {
  setLoading(5, "INITIALIZING WEBGPU");

  renderer = new THREE.WebGPURenderer({
    antialias: true,
    powerPreference: "high-performance"
  });

  renderer.setPixelRatio(
    Math.min(window.devicePixelRatio || 1, 2)
  );

  renderer.setSize(
    window.innerWidth,
    window.innerHeight
  );

  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;

  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  $("game").appendChild(renderer.domElement);

  try {
    await renderer.init();

  } catch (webgpuError) {
    console.warn(
      "WebGPU initialization failed. Trying WebGL 2.",
      webgpuError
    );

    renderer.dispose();

    renderer = new THREE.WebGPURenderer({
      antialias: true,
      forceWebGL: true,
      powerPreference: "high-performance"
    });

    renderer.setPixelRatio(
      Math.min(window.devicePixelRatio || 1, 1.5)
    );

    renderer.setSize(
      window.innerWidth,
      window.innerHeight
    );

    renderer.outputColorSpace = THREE.SRGBColorSpace;

    renderer.toneMapping = THREE.ACESFilmicToneMapping;

    $("game").replaceChildren(renderer.domElement);

    await renderer.init();
  }

  const usingWebGPU =
    renderer.backend?.isWebGPUBackend === true;

  console.info(
    "GÜNEŞ RENDERER:",
    usingWebGPU ? "WEBGPU" : "WEBGL 2"
  );

  $("engineStatus").textContent =
    usingWebGPU ? "WEBGPU RENDERER" : "WEBGL 2 FALLBACK";

  $("engineStatus").classList.remove("hidden");
}

// ============================================================
// SCENE INITIALIZATION
// ============================================================

function initializeScene() {
  scene = new THREE.Scene();

  scene.background = new THREE.Color(0x91b9d8);

  scene.fog = new THREE.FogExp2(
    0x91b9d8,
    0.00065
  );

  camera = new THREE.PerspectiveCamera(
    65,
    window.innerWidth / window.innerHeight,
    0.1,
    2000
  );

  camera.position.set(0, 6, 12);

  const pmrem = new THREE.PMREMGenerator(renderer);

  const environment = new RoomEnvironment();

  const environmentMap = pmrem.fromScene(
    environment,
    0.04
  ).texture;

  scene.environment = environmentMap;

  pmrem.dispose();
  environment.dispose();
}

// ============================================================
// LIGHTING
// ============================================================

const sun = new THREE.DirectionalLight(
  0xffedcf,
  2.5
);

const hemisphere = new THREE.HemisphereLight(
  0xc6e2ff,
  0x384437,
  1.5
);

const ambient = new THREE.AmbientLight(
  0xffffff,
  0.3
);

function initializeLighting() {
  sun.position.set(150, 250, 100);

  sun.castShadow = true;

  sun.shadow.mapSize.set(2048, 2048);

  sun.shadow.camera.left = -250;
  sun.shadow.camera.right = 250;
  sun.shadow.camera.top = 250;
  sun.shadow.camera.bottom = -250;

  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 800;

  sun.shadow.bias = -0.0002;
  sun.shadow.normalBias = 0.025;

  scene.add(sun);
  scene.add(sun.target);

  scene.add(hemisphere);
  scene.add(ambient);
}

// ============================================================
// PROCEDURAL TEXTURE GENERATOR
// ============================================================

function createCanvasTexture(drawFunction, repeatX = 1, repeatY = 1) {
  const canvas = document.createElement("canvas");

  canvas.width = 1024;
  canvas.height = 1024;

  const context = canvas.getContext("2d");

  drawFunction(context, canvas.width, canvas.height);

  const texture = new THREE.CanvasTexture(canvas);

  texture.colorSpace = THREE.SRGBColorSpace;

  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;

  texture.repeat.set(repeatX, repeatY);

  texture.anisotropy = 8;

  texture.needsUpdate = true;

  return texture;
}

// ============================================================
// ASPHALT TEXTURE
// ============================================================

function createAsphaltTexture() {
  return createCanvasTexture((ctx, width, height) => {
    ctx.fillStyle = "#292d32";

    ctx.fillRect(0, 0, width, height);

    for (let i = 0; i < 14000; i++) {
      const value = Math.floor(random(65, 115));

      const alpha = random(0.05, 0.2);

      ctx.fillStyle =
        `rgba(${value},${value},${value},${alpha})`;

      const x = random(0, width);
      const y = random(0, height);

      const size = random(1, 4);

      ctx.fillRect(x, y, size, size);
    }

    for (let i = 0; i < 70; i++) {
      ctx.strokeStyle = "rgba(8,8,8,0.17)";
      ctx.lineWidth = random(1, 3);

      ctx.beginPath();

      const x = random(0, width);
      const y = random(0, height);

      ctx.moveTo(x, y);
      ctx.lineTo(
        x + random(-40, 40),
        y + random(10, 100)
      );

      ctx.stroke();
    }
  }, 3, 3);
}

// ============================================================
// FACADE TEXTURE
// ============================================================

function createFacadeTexture() {
  return createCanvasTexture((ctx, width, height) => {
    ctx.fillStyle = "#777d84";

    ctx.fillRect(0, 0, width, height);

    const windowWidth = 50;
    const windowHeight = 60;

    for (let x = 25; x < width; x += 90) {
      for (let y = 20; y < height; y += 95) {
        ctx.fillStyle = "#343e4b";

        ctx.fillRect(
          x,
          y,
          windowWidth,
          windowHeight
        );

        const lightOn = Math.random() > 0.7;

        ctx.fillStyle = lightOn
          ? "#cfb980"
          : "#6a93ad";

        ctx.fillRect(
          x + 5,
          y + 5,
          windowWidth - 10,
          windowHeight - 10
        );

        ctx.fillStyle = "rgba(255,255,255,0.2)";

        ctx.fillRect(
          x + 7,
          y + 7,
          2,
          windowHeight - 14
        );
      }
    }

    ctx.fillStyle = "rgba(0,0,0,0.12)";

    for (let y = 0; y < height; y += 95) {
      ctx.fillRect(0, y, width, 4);
    }
  }, 2, 3);
}

// ============================================================
// MATERIAL LIBRARY
// ============================================================

let materials;

function initializeMaterials() {
  const asphaltTexture = createAsphaltTexture();

  const facadeTexture = createFacadeTexture();

  materials = {
    ground: new THREE.MeshStandardMaterial({
      color: 0x53614d,
      roughness: 1
    }),

    road: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: asphaltTexture,
      roughness: 0.94,
      metalness: 0.02
    }),

    sidewalk: new THREE.MeshStandardMaterial({
      color: 0x85898c,
      roughness: 0.92
    }),

    building: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: facadeTexture,
      roughness: 0.79,
      metalness: 0.08
    }),

    windows: new THREE.MeshStandardMaterial({
      color: 0x94c5e6,
      emissive: 0x24475d,
      emissiveIntensity: 0.25,
      metalness: 0.3,
      roughness: 0.16
    }),

    whiteLine: new THREE.MeshStandardMaterial({
      color: 0xe8e4d8
    }),

    yellowLine: new THREE.MeshStandardMaterial({
      color: 0xe5b53d
    }),

    treeTrunk: new THREE.MeshStandardMaterial({
      color: 0x62432e
    }),

    treeLeaves: new THREE.MeshStandardMaterial({
      color: 0x285c38,
      roughness: 0.9
    })
  };
}

// ============================================================
// PHYSICS INITIALIZATION
// ============================================================

async function initializePhysics() {
  setLoading(12, "INITIALIZING RAPIER PHYSICS");

  await RAPIER.init();

  physicsWorld = new RAPIER.World({
    x: 0,
    y: -9.81,
    z: 0
  });

  physicsWorld.timestep = CONFIG.fixedTimeStep;

  eventQueue = new RAPIER.EventQueue(true);

  const groundBody = physicsWorld.createRigidBody(
    RAPIER.RigidBodyDesc.fixed()
  );

  const groundCollider = RAPIER.ColliderDesc.cuboid(
    550,
    0.1,
    550
  ).setFriction(1.0);

  physicsWorld.createCollider(
    groundCollider,
    groundBody
  );

  console.info("RAPIER PHYSICS READY");
}

// ============================================================
// GROUND
// ============================================================

function createGround() {
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(1100, 1100),
    materials.ground
  );

  ground.rotation.x = -Math.PI / 2;

  ground.position.y = -0.08;

  ground.receiveShadow = true;

  scene.add(ground);
}

// ============================================================
// BUILDING GENERATOR
// ============================================================

const buildingGeometry = new THREE.BoxGeometry(1, 1, 1);

const rooftopGeometry = new THREE.BoxGeometry(1, 1, 1);

const windowGeometry = new THREE.BoxGeometry(1, 1, 1);

const buildingMatrices = [];
const rooftopMatrices = [];
const windowMatrices = [];
const buildingColors = [];

function addBuilding(x, z, width, depth, height) {
  const color = new THREE.Color().setHSL(
    random(0.53, 0.65),
    random(0.08, 0.2),
    random(0.43, 0.65)
  );

  temporaryObject.position.set(
    x,
    height / 2,
    z
  );

  temporaryObject.rotation.set(0, 0, 0);

  temporaryObject.scale.set(
    width,
    height,
    depth
  );

  temporaryObject.updateMatrix();

  buildingMatrices.push(
    temporaryObject.matrix.clone()
  );

  buildingColors.push(color);

  temporaryObject.position.set(
    x,
    height + 0.7,
    z
  );

  temporaryObject.scale.set(
    width * 0.2,
    1.4,
    depth * 0.2
  );

  temporaryObject.updateMatrix();

  rooftopMatrices.push(
    temporaryObject.matrix.clone()
  );

  buildingColliders.push({
    minX: x - width / 2,
    maxX: x + width / 2,
    minZ: z - depth / 2,
    maxZ: z + depth / 2
  });

  // RAPier building collision

  const collider = RAPIER.ColliderDesc.cuboid(
    width / 2,
    height / 2,
    depth / 2
  )
    .setTranslation(x, height / 2, z)
    .setFriction(0.85);

  physicsWorld.createCollider(collider);

  // Windows

  for (
    let floor = 4;
    floor < height - 2;
    floor += 4.5
  ) {
    for (
      let px = -width / 2 + 3;
      px < width / 2 - 2;
      px += 5
    ) {
      for (const side of [-1, 1]) {
        temporaryObject.position.set(
          x + px,
          floor,
          z + side * (depth / 2 + 0.05)
        );

        temporaryObject.rotation.set(0, 0, 0);

        temporaryObject.scale.set(
          1.7,
          1.8,
          0.08
        );

        temporaryObject.updateMatrix();

        windowMatrices.push(
          temporaryObject.matrix.clone()
        );
      }
    }
  }
}

function generateCity() {
  setLoading(20, "GENERATING PROCEDURAL CITY");

  createGround();

  for (let i = 0; i < ROAD_COORDS.length - 1; i++) {
    for (let j = 0; j < ROAD_COORDS.length - 1; j++) {
      const x =
        (ROAD_COORDS[i] + ROAD_COORDS[i + 1]) / 2;

      const z =
        (ROAD_COORDS[j] + ROAD_COORDS[j + 1]) / 2;

      const distance = Math.hypot(x, z);

      const centrality = clamp(
        1 - distance / 450,
        0,
        1
      );

      const height = lerp(
        random(18, 38),
        random(55, 105),
        centrality
      );

      addBuilding(
        x + random(-3, 3),
        z + random(-3, 3),
        random(32, 39),
        random(32, 39),
        height
      );
    }
  }

  createBuildingInstances();

  createRoads();
  createRoadMarkings();
  createTrees();
  createStreetLights();
}

// ============================================================
// BUILDING INSTANCING
// ============================================================

function createBuildingInstances() {
  const buildingMesh = new THREE.InstancedMesh(
    buildingGeometry,
    materials.building,
    buildingMatrices.length
  );

  buildingMatrices.forEach((matrix, index) => {
    buildingMesh.setMatrixAt(index, matrix);

    buildingMesh.setColorAt(
      index,
      buildingColors[index]
    );
  });

  buildingMesh.instanceMatrix.needsUpdate = true;

  buildingMesh.castShadow = true;
  buildingMesh.receiveShadow = true;

  buildingMesh.frustumCulled = true;

  scene.add(buildingMesh);

  const rooftops = new THREE.InstancedMesh(
    rooftopGeometry,
    materials.building,
    rooftopMatrices.length
  );

  rooftopMatrices.forEach((matrix, index) => {
    rooftops.setMatrixAt(index, matrix);
  });

  rooftops.instanceMatrix.needsUpdate = true;

  rooftops.castShadow = true;

  scene.add(rooftops);

  const windows = new THREE.InstancedMesh(
    windowGeometry,
    materials.windows,
    windowMatrices.length
  );

  windowMatrices.forEach((matrix, index) => {
    windows.setMatrixAt(index, matrix);
  });

  windows.instanceMatrix.needsUpdate = true;

  scene.add(windows);
}

// ============================================================
// ROAD NETWORK
// ============================================================

function createRoads() {
  const length = 820;

  const verticalRoadGeometry = new THREE.BoxGeometry(
    CONFIG.roadWidth,
    0.12,
    length
  );

  const horizontalRoadGeometry = new THREE.BoxGeometry(
    length,
    0.12,
    CONFIG.roadWidth
  );

  const verticalSidewalkGeometry = new THREE.BoxGeometry(
    3,
    0.22,
    length
  );

  const horizontalSidewalkGeometry = new THREE.BoxGeometry(
    length,
    0.22,
    3
  );

  for (const coordinate of ROAD_COORDS) {
    const verticalRoad = new THREE.Mesh(
      verticalRoadGeometry,
      materials.road
    );

    verticalRoad.position.set(
      coordinate,
      0.02,
      0
    );

    verticalRoad.receiveShadow = true;

    scene.add(verticalRoad);

    const horizontalRoad = new THREE.Mesh(
      horizontalRoadGeometry,
      materials.road
    );

    horizontalRoad.position.set(
      0,
      0.02,
      coordinate
    );

    horizontalRoad.receiveShadow = true;

    scene.add(horizontalRoad);

    for (const side of [-1, 1]) {
      const verticalSidewalk = new THREE.Mesh(
        verticalSidewalkGeometry,
        materials.sidewalk
      );

      verticalSidewalk.position.set(
        coordinate + side * 10.5,
        0.11,
        0
      );

      scene.add(verticalSidewalk);

      const horizontalSidewalk = new THREE.Mesh(
        horizontalSidewalkGeometry,
        materials.sidewalk
      );

      horizontalSidewalk.position.set(
        0,
        0.11,
        coordinate + side * 10.5
      );

      scene.add(horizontalSidewalk);
    }
  }
}

// ============================================================
// ROAD MARKINGS
// ============================================================

function createRoadMarkings() {
  const whiteGeometry = new THREE.BoxGeometry(
    0.16,
    0.035,
    5
  );

  const yellowGeometry = new THREE.BoxGeometry(
    0.18,
    0.04,
    5
  );

  const whiteMatrices = [];
  const yellowMatrices = [];

  for (const coordinate of ROAD_COORDS) {
    for (let p = -390; p <= 390; p += 16) {
      for (const side of [-1, 1]) {
        temporaryObject.position.set(
          coordinate + side * 5,
          0.1,
          p
        );

        temporaryObject.rotation.set(0, 0, 0);
        temporaryObject.scale.set(1, 1, 1);

        temporaryObject.updateMatrix();

        whiteMatrices.push(
          temporaryObject.matrix.clone()
        );

        temporaryObject.position.set(
          p,
          0.1,
          coordinate + side * 5
        );

        temporaryObject.rotation.set(
          0,
          Math.PI / 2,
          0
        );

        temporaryObject.updateMatrix();

        whiteMatrices.push(
          temporaryObject.matrix.clone()
        );
      }
    }

    for (let p = -390; p <= 390; p += 13) {
      temporaryObject.position.set(
        coordinate,
        0.1,
        p
      );

      temporaryObject.rotation.set(0, 0, 0);
      temporaryObject.updateMatrix();

      yellowMatrices.push(
        temporaryObject.matrix.clone()
      );

      temporaryObject.position.set(
        p,
        0.1,
        coordinate
      );

      temporaryObject.rotation.set(
        0,
        Math.PI / 2,
        0
      );

      temporaryObject.updateMatrix();

      yellowMatrices.push(
        temporaryObject.matrix.clone()
      );
    }
  }

  const white = new THREE.InstancedMesh(
    whiteGeometry,
    materials.whiteLine,
    whiteMatrices.length
  );

  const yellow = new THREE.InstancedMesh(
    yellowGeometry,
    materials.yellowLine,
    yellowMatrices.length
  );

  whiteMatrices.forEach((matrix, index) => {
    white.setMatrixAt(index, matrix);
  });

  yellowMatrices.forEach((matrix, index) => {
    yellow.setMatrixAt(index, matrix);
  });

  white.instanceMatrix.needsUpdate = true;
  yellow.instanceMatrix.needsUpdate = true;

  scene.add(white);
  scene.add(yellow);
}

// ============================================================
// VEGETATION
// ============================================================

function createTrees() {
  const trunkGeometry = new THREE.CylinderGeometry(
    0.25,
    0.38,
    4.5,
    8
  );

  const crownGeometry = new THREE.IcosahedronGeometry(
    2.5,
    2
  );

  const trunks = [];
  const crowns = [];

  for (const coordinate of ROAD_COORDS) {
    for (let p = -330; p <= 330; p += 55) {
      for (const side of [-1, 1]) {
        const x = coordinate + side * 15;
        const z = p + random(-5, 5);

        const scale = random(0.8, 1.2);

        temporaryObject.position.set(
          x,
          2.25,
          z
        );

        temporaryObject.rotation.set(
          0,
          random(0, 6),
          0
        );

        temporaryObject.scale.set(
          scale,
          scale,
          scale
        );

        temporaryObject.updateMatrix();

        trunks.push(
          temporaryObject.matrix.clone()
        );

        temporaryObject.position.set(
          x,
          6 * scale,
          z
        );

        temporaryObject.scale.set(
          scale,
          scale * random(0.9, 1.3),
          scale
        );

        temporaryObject.updateMatrix();

        crowns.push(
          temporaryObject.matrix.clone()
        );
      }
    }
  }

  const trunkMesh = new THREE.InstancedMesh(
    trunkGeometry,
    materials.treeTrunk,
    trunks.length
  );

  const crownMesh = new THREE.InstancedMesh(
    crownGeometry,
    materials.treeLeaves,
    crowns.length
  );

  trunks.forEach((matrix, index) => {
    trunkMesh.setMatrixAt(index, matrix);
  });

  crowns.forEach((matrix, index) => {
    crownMesh.setMatrixAt(index, matrix);
  });

  trunkMesh.instanceMatrix.needsUpdate = true;
  crownMesh.instanceMatrix.needsUpdate = true;

  trunkMesh.castShadow = true;
  crownMesh.castShadow = true;

  scene.add(trunkMesh);
  scene.add(crownMesh);
}

// ============================================================
// STREET LIGHTS
// ============================================================

function createStreetLights() {
  const poles = [];
  const heads = [];

  const poleGeometry = new THREE.CylinderGeometry(
    0.09,
    0.13,
    7,
    8
  );

  const headGeometry = new THREE.BoxGeometry(
    1.5,
    0.18,
    0.48
  );

  const poleMaterial = new THREE.MeshStandardMaterial({
    color: 0x323941,
    metalness: 0.75,
    roughness: 0.35
  });

  const headMaterial = new THREE.MeshStandardMaterial({
    color: 0xffe0a0,
    emissive: 0xffb957,
    emissiveIntensity: 0.7
  });

  for (const coordinate of ROAD_COORDS) {
    for (let p = -330; p <= 330; p += 65) {
      for (const side of [-1, 1]) {
        temporaryObject.position.set(
          coordinate + side * 13,
          3.5,
          p
        );

        temporaryObject.rotation.set(0, 0, 0);
        temporaryObject.scale.set(1, 1, 1);

        temporaryObject.updateMatrix();

        poles.push(
          temporaryObject.matrix.clone()
        );

        temporaryObject.position.set(
          coordinate + side * 13 + side * 0.5,
          7,
          p
        );

        temporaryObject.rotation.set(
          0,
          side < 0 ? Math.PI : 0,
          0
        );

        temporaryObject.updateMatrix();

        heads.push(
          temporaryObject.matrix.clone()
        );
      }
    }
  }

  const poleMesh = new THREE.InstancedMesh(
    poleGeometry,
    poleMaterial,
    poles.length
  );

  const headMesh = new THREE.InstancedMesh(
    headGeometry,
    headMaterial,
    heads.length
  );

  poles.forEach((matrix, index) => {
    poleMesh.setMatrixAt(index, matrix);
  });

  heads.forEach((matrix, index) => {
    headMesh.setMatrixAt(index, matrix);
  });

  poleMesh.instanceMatrix.needsUpdate = true;
  headMesh.instanceMatrix.needsUpdate = true;

  poleMesh.castShadow = true;

  scene.add(poleMesh);
  scene.add(headMesh);
}

// ============================================================
// PROCEDURAL CHARACTER MODEL
// ============================================================

function createLimb(material, length) {
  const pivot = new THREE.Group();

  const limb = new THREE.Mesh(
    new THREE.CapsuleGeometry(
      0.13,
      length,
      4,
      10
    ),
    material
  );

  limb.position.y = -length * 0.45;

  limb.castShadow = true;

  pivot.add(limb);

  return pivot;
}

function createCharacter() {
  const group = new THREE.Group();

  const skin = new THREE.MeshStandardMaterial({
    color: 0xc99770,
    roughness: 0.72
  });

  const clothes = new THREE.MeshStandardMaterial({
    color: 0x202c43,
    roughness: 0.8
  });

  const pants = new THREE.MeshStandardMaterial({
    color: 0x252932,
    roughness: 0.9
  });

  const shoes = new THREE.MeshStandardMaterial({
    color: 0x111216,
    roughness: 0.85
  });

  const torso = new THREE.Mesh(
    new THREE.CapsuleGeometry(
      0.42,
      0.75,
      5,
      12
    ),
    clothes
  );

  torso.position.y = 1.35;

  group.add(torso);

  const head = new THREE.Mesh(
    new THREE.SphereGeometry(
      0.27,
      24,
      20
    ),
    skin
  );

  head.position.y = 2.13;

  group.add(head);

  const leftArm = createLimb(clothes, 0.55);
  const rightArm = createLimb(clothes, 0.55);

  leftArm.position.set(-0.48, 1.66, 0);
  rightArm.position.set(0.48, 1.66, 0);

  const leftLeg = createLimb(pants, 0.65);
  const rightLeg = createLimb(pants, 0.65);

  leftLeg.position.set(-0.19, 0.9, 0);
  rightLeg.position.set(0.19, 0.9, 0);

  group.add(
    leftArm,
    rightArm,
    leftLeg,
    rightLeg
  );

  for (const side of [-1, 1]) {
    const shoe = new THREE.Mesh(
      new THREE.BoxGeometry(
        0.29,
        0.15,
        0.43
      ),
      shoes
    );

    shoe.position.set(
      side * 0.19,
      0.13,
      -0.08
    );

    group.add(shoe);
  }

  group.traverse((object) => {
    if (object.isMesh) {
      object.castShadow = true;
      object.receiveShadow = true;
    }
  });

  return {
    group,
    arms: [leftArm, rightArm],
    legs: [leftLeg, rightLeg]
  };
}

// ============================================================
// VEHICLE 3D MODEL
// ============================================================

function createVehicleModel(color = 0x174c91) {
  const group = new THREE.Group();

  const bodyGeometry = new THREE.BoxGeometry(
    2.15,
    0.7,
    4.4,
    14,
    5,
    24
  );

  const bodyMaterial = new THREE.MeshPhysicalMaterial({
    color,
    metalness: 0.55,
    roughness: 0.23,
    clearcoat: 1,
    clearcoatRoughness: 0.12
  });

  const bodyMesh = new THREE.Mesh(
    bodyGeometry,
    bodyMaterial
  );

  bodyMesh.position.y = 0.85;

  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;

  group.add(bodyMesh);

  const glassMaterial = new THREE.MeshPhysicalMaterial({
    color: 0x172c3d,
    metalness: 0.35,
    roughness: 0.12,
    transparent: true,
    opacity: 0.93
  });

  const cabin = new THREE.Mesh(
    new THREE.BoxGeometry(
      1.72,
      0.83,
      2.05
    ),
    glassMaterial
  );

  cabin.position.set(0, 1.52, 0.12);

  cabin.castShadow = true;

  group.add(cabin);

  const roof = new THREE.Mesh(
    new THREE.BoxGeometry(
      1.67,
      0.13,
      1.9
    ),
    bodyMaterial
  );

  roof.position.set(0, 2, 0.12);

  group.add(roof);

  const wheelMaterial = new THREE.MeshStandardMaterial({
    color: 0x111419,
    roughness: 0.95
  });

  const rimMaterial = new THREE.MeshStandardMaterial({
    color: 0xb7c3cf,
    metalness: 0.94,
    roughness: 0.22
  });

  const wheels = [];

  for (const x of [-1.08, 1.08]) {
    for (const z of [-1.4, 1.4]) {
      const wheel = new THREE.Group();

      wheel.position.set(
        x,
        0.43,
        z
      );

      const tire = new THREE.Mesh(
        new THREE.CylinderGeometry(
          0.42,
          0.42,
          0.28,
          24
        ),
        wheelMaterial
      );

      tire.rotation.z = Math.PI / 2;

      wheel.add(tire);

      const rim = new THREE.Mesh(
        new THREE.CylinderGeometry(
          0.24,
          0.24,
          0.3,
          20
        ),
        rimMaterial
      );

      rim.rotation.z = Math.PI / 2;

      wheel.add(rim);

      group.add(wheel);

      wheels.push(wheel);
    }
  }

  const headlightMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xffffff,
    emissiveIntensity: 1.8
  });

  const taillightMaterial = new THREE.MeshStandardMaterial({
    color: 0xc11925,
    emissive: 0xff1728,
    emissiveIntensity: 1.2
  });

  for (const x of [-0.73, 0.73]) {
    const headlight = new THREE.Mesh(
      new THREE.BoxGeometry(
        0.42,
        0.17,
        0.1
      ),
      headlightMaterial
    );

    headlight.position.set(
      x,
      0.97,
      -2.22
    );

    group.add(headlight);

    const taillight = new THREE.Mesh(
      new THREE.BoxGeometry(
        0.4,
        0.16,
        0.1
      ),
      taillightMaterial
    );

    taillight.position.set(
      x,
      0.97,
      2.22
    );

    group.add(taillight);
  }

  return {
    group,
    wheels,
    bodyMesh,
    bodyGeometry,
    bodyMaterial
  };
}

// ============================================================
// MESH DEFORMATION DATA
// ============================================================

let originalBodyPositions;

function initializeDeformation() {
  const positions =
    vehicleBodyGeometry.attributes.position;

  originalBodyPositions = new Float32Array(
    positions.array
  );
}

function deformVehicle(dent) {
  damageDents.push({
    x: dent.x,
    y: dent.y,
    z: dent.z,
    strength: dent.strength,
    radius: dent.radius
  });

  const geometry = vehicleBodyGeometry;

  const positions = geometry.attributes.position;

  for (let i = 0; i < positions.count; i++) {
    const offset = i * 3;

    const x = originalBodyPositions[offset];
    const y = originalBodyPositions[offset + 1];
    const z = originalBodyPositions[offset + 2];

    let deformation = 0;

    for (const currentDent of damageDents) {
      const dx = x - currentDent.x;
      const dy = y - currentDent.y;
      const dz = z - currentDent.z;

      const distanceSq =
        dx * dx + dy * dy + dz * dz;

      const weight = Math.exp(
        -distanceSq /
        (currentDent.radius * currentDent.radius)
      );

      deformation +=
        weight * currentDent.strength;
    }

    positions.array[offset] =
      x;

    positions.array[offset + 1] =
      y - deformation * 0.16;

    positions.array[offset + 2] =
      z + deformation * 0.12;
  }

  positions.needsUpdate = true;

  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
}

// ============================================================
// VEHICLE DAMAGE SYSTEM
// ============================================================

function damageVehicle(impactSpeed) {
  if (!vehicleBodyMesh || impactSpeed < 4) {
    return;
  }

  const damageAmount = clamp(
    (impactSpeed - 3) * 0.65,
    2,
    22
  );

  vehicleHealth = clamp(
    vehicleHealth - damageAmount,
    0,
    100
  );

  vehicleDamageLevel = 100 - vehicleHealth;

  vehicleEnginePower = lerp(
    1,
    0.35,
    vehicleDamageLevel / 100
  );

  deformVehicle({
    x: random(-0.5, 0.5),
    y: random(0, 0.2),
    z: impactSpeed > 10 ? -1.95 : 1.95,
    strength: damageAmount / 12,
    radius: 0.62
  });

  showToast(
    "ARAÇ HASARI: %" +
    Math.round(vehicleDamageLevel)
  );

  if (vehicleHealth < 30) {
    showToast("MEKANİK HASAR: MOTOR GÜCÜ AZALDI");
  }
}

// ============================================================
// VEHICLE PHYSICS
// ============================================================

function createVehiclePhysics() {
  const descriptor = RAPIER.RigidBodyDesc.dynamic()
    .setTranslation(6, 0.85, 4)
    .setLinearDamping(0.35)
    .setAngularDamping(2.5)
    .enabledRotations(false, true, false);

  vehicleBody = physicsWorld.createRigidBody(descriptor);

  const colliderDescriptor = RAPIER.ColliderDesc.cuboid(
    1.05,
    0.42,
    2.15
  )
    .setMass(1200)
    .setFriction(0.95)
    .setRestitution(0.05)
    .setActiveEvents(
      RAPIER.ActiveEvents.COLLISION_EVENTS
    );

  vehicleCollider = physicsWorld.createCollider(
    colliderDescriptor,
    vehicleBody
  );
}

// ============================================================
// WATER SHADER
// ============================================================

function createWater() {
  setLoading(45, "COMPILING WATER SHADER");

  const geometry = new THREE.PlaneGeometry(
    950,
    360,
    CONFIG.waterResolution,
    64
  );

  geometry.rotateX(-Math.PI / 2);

  waterMaterial = new THREE.MeshStandardNodeMaterial({
    color: 0x2c819e,
    metalness: 0.38,
    roughness: 0.16,
    transparent: true,
    opacity: 0.94
  });

  // TSL VERTEX DISPLACEMENT

  waterMaterial.positionNode = Fn(() => {
    const p = positionLocal.toVar();

    const waveA = sin(
      p.x.mul(0.075).add(time.mul(1.25))
    ).mul(0.16);

    const waveB = cos(
      p.y.mul(0.11).sub(time.mul(0.9))
    ).mul(0.11);

    const waveC = sin(
      p.x.add(p.y).mul(0.035).add(time.mul(0.6))
    ).mul(0.055);

    return vec3(
      p.x,
      p.y,
      p.z.add(waveA).add(waveB).add(waveC)
    );
  })();

  waterMesh = new THREE.Mesh(
    geometry,
    waterMaterial
  );

  waterMesh.position.set(
    0,
    0.05,
    500
  );

  waterMesh.receiveShadow = true;

  scene.add(waterMesh);
}

// ============================================================
// DYNAMIC REFLECTIONS
// ============================================================

function initializeReflections() {
  setLoading(50, "INITIALIZING DYNAMIC REFLECTIONS");

  try {
    reflectionTarget = new THREE.CubeRenderTarget(
      CONFIG.reflectionResolution,
      {
        generateMipmaps: true,
        minFilter: THREE.LinearMipmapLinearFilter
      }
    );

    reflectionCamera = new THREE.CubeCamera(
      0.1,
      1200,
      reflectionTarget
    );

    scene.add(reflectionCamera);

    vehicleBody.material.envMap = reflectionTarget.texture;
    vehicleBody.material.envMapIntensity = 1.15;

    waterMaterial.envMap = reflectionTarget.texture;
    waterMaterial.envMapIntensity = 1;

    vehicleBody.material.needsUpdate = true;
    waterMaterial.needsUpdate = true;

  } catch (error) {
    reflectionsEnabled = false;

    $("reflectionsToggle").checked = false;

    console.warn(
      "Dynamic reflections disabled:",
      error
    );
  }
}

function updateReflections(delta) {
  if (!reflectionsEnabled || !reflectionCamera) {
    return;
  }

  reflectionTimer += delta;

  if (reflectionTimer < 1.5) {
    return;
  }

  reflectionTimer = 0;

  const oldWaterVisibility = waterMesh.visible;
  const oldVehicleVisibility = vehicle.visible;

  waterMesh.visible = false;
  vehicle.visible = false;

  const position = isDriving
    ? vehicle.position
    : player.position;

  reflectionCamera.position.set(
    position.x,
    4,
    position.z
  );

  try {
    reflectionCamera.update(renderer, scene);
  } catch (error) {
    reflectionsEnabled = false;

    $("reflectionsToggle").checked = false;

    console.warn("Reflection update failed:", error);
  }

  waterMesh.visible = oldWaterVisibility;
  vehicle.visible = oldVehicleVisibility;
}

// ============================================================
// TRAFFIC AI
// ============================================================

function createTrafficCar(color) {
  const group = new THREE.Group();

  const paint = new THREE.MeshPhysicalMaterial({
    color,
    metalness: 0.4,
    roughness: 0.3,
    clearcoat: 0.8
  });

  const glass = new THREE.MeshPhysicalMaterial({
    color: 0x182c3b,
    roughness: 0.16
  });

  const body = new THREE.Mesh(
    new THREE.BoxGeometry(1.9, 0.62, 3.8),
    paint
  );

  body.position.y = 0.75;

  group.add(body);

  const cabin = new THREE.Mesh(
    new THREE.BoxGeometry(1.5, 0.65, 1.8),
    glass
  );

  cabin.position.set(0, 1.35, 0.1);

  group.add(cabin);

  const wheels = [];

  const wheelMaterial = new THREE.MeshStandardMaterial({
    color: 0x101216,
    roughness: 0.95
  });

  for (const x of [-0.95, 0.95]) {
    for (const z of [-1.25, 1.25]) {
      const wheel = new THREE.Mesh(
        new THREE.CylinderGeometry(
          0.34,
          0.34,
          0.2,
          16
        ),
        wheelMaterial
      );

      wheel.rotation.z = Math.PI / 2;

      wheel.position.set(
        x,
        0.38,
        z
      );

      group.add(wheel);

      wheels.push(wheel);
    }
  }

  return {
    group,
    wheels
  };
}

const trafficPath = [
  new THREE.Vector3(-360, 0, -6),
  new THREE.Vector3(360, 0, -6),
  new THREE.Vector3(360, 0, 354),
  new THREE.Vector3(-360, 0, 354)
];

let trafficRouteLength = 0;

function calculateTrafficRoute() {
  trafficRouteLength = 0;

  for (let i = 0; i < trafficPath.length; i++) {
    const next = (i + 1) % trafficPath.length;

    trafficRouteLength +=
      trafficPath[i].distanceTo(trafficPath[next]);
  }
}

function getTrafficPosition(distance) {
  let remaining =
    ((distance % trafficRouteLength) + trafficRouteLength) %
    trafficRouteLength;

  for (let i = 0; i < trafficPath.length; i++) {
    const next = (i + 1) % trafficPath.length;

    const start = trafficPath[i];
    const end = trafficPath[next];

    const length = start.distanceTo(end);

    if (remaining <= length) {
      const t = remaining / length;

      return {
        position: start.clone().lerp(end, t),
        direction: end.clone().sub(start).normalize()
      };
    }

    remaining -= length;
  }

  return {
    position: trafficPath[0].clone(),
    direction: new THREE.Vector3(1, 0, 0)
  };
}

function createTraffic() {
  calculateTrafficRoute();

  const colors = [
    0x9d2530,
    0xe4e5e6,
    0x20242a,
    0xc29a40,
    0x315c61,
    0x555b68
  ];

  for (let i = 0; i < CONFIG.trafficCount; i++) {
    const model = createTrafficCar(
      colors[i % colors.length]
    );

    scene.add(model.group);

    trafficVehicles.push({
      group: model.group,
      wheels: model.wheels,
      distance: (trafficRouteLength / CONFIG.trafficCount) * i,
      speed: random(10, 17),
      maximumSpeed: random(12, 19)
    });
  }
}

function updateTraffic(delta) {
  if (!trafficEnabled) return;

  for (let i = 0; i < trafficVehicles.length; i++) {
    const car = trafficVehicles[i];

    let speedFactor = 1;

    for (let j = 0; j < trafficVehicles.length; j++) {
      if (i === j) continue;

      const other = trafficVehicles[j];

      const rawDistance = other.distance - car.distance;

      const forwardDistance =
        ((rawDistance % trafficRouteLength) +
          trafficRouteLength) %
        trafficRouteLength;

      if (
        forwardDistance < 15 &&
        forwardDistance > 0.1
      ) {
        speedFactor = Math.min(
          speedFactor,
          clamp(forwardDistance / 15, 0.15, 1)
        );
      }
    }

    car.speed = lerp(
      car.speed,
      car.maximumSpeed * speedFactor,
      delta * 1.5
    );

    car.distance += car.speed * delta;

    const route = getTrafficPosition(car.distance);

    car.group.position.copy(route.position);

    car.group.rotation.y = Math.atan2(
      -route.direction.x,
      -route.direction.z
    );

    car.wheels.forEach((wheel) => {
      wheel.rotation.x -= car.speed * delta * 1.5;
    });
  }
}

// ============================================================
// CHARACTER AND PLAYER SETUP
// ============================================================

function initializePlayer() {
  characterRig = createCharacter();

  player = characterRig.group;

  player.position.set(0, 0, 9);

  scene.add(player);
}

function initializeVehicle() {
  const model = createVehicleModel(0x174c91);

  vehicle = model.group;

  vehicleBodyMesh = model.bodyMesh;

  vehicleBodyGeometry = model.bodyGeometry;

  vehicle.position.set(6, 0, 4);

  vehicleBody = model.bodyMaterial;

  scene.add(vehicle);

  initializeDeformation();

  createVehiclePhysics();

  // Keep references to the vehicle model parts.

  vehicle.userData.wheels = model.wheels;
  vehicle.userData.bodyMesh = model.bodyMesh;
}

// ============================================================
// PLAYER COLLISION
// ============================================================

function isPlayerBlocked(x, z) {
  for (const box of buildingColliders) {
    const padding = 0.6;

    if (
      x + padding > box.minX &&
      x - padding < box.maxX &&
      z + padding > box.minZ &&
      z - padding < box.maxZ
    ) {
      return true;
    }
  }

  return (
    Math.abs(x) > 390 ||
    Math.abs(z) > 390
  );
}

// ============================================================
// CHARACTER MOVEMENT
// ============================================================

function updatePlayer(delta) {
  const keyboardForward =
    (keys.KeyW ? 1 : 0) -
    (keys.KeyS ? 1 : 0);

  const keyboardStrafe =
    (keys.KeyD ? 1 : 0) -
    (keys.KeyA ? 1 : 0);

  const forwardInput =
    keyboardForward !== 0
      ? keyboardForward
      : -mobileInput.y;

  const strafeInput =
    keyboardStrafe !== 0
      ? keyboardStrafe
      : mobileInput.x;

  const running =
    keys.ShiftLeft ||
    keys.ShiftRight ||
    mobileInput.running;

  const forward = new THREE.Vector3(
    -Math.sin(cameraYaw),
    0,
    -Math.cos(cameraYaw)
  );

  const right = new THREE.Vector3(
    Math.cos(cameraYaw),
    0,
    -Math.sin(cameraYaw)
  );

  movementVector.set(0, 0, 0);

  movementVector.addScaledVector(
    forward,
    forwardInput
  );

  movementVector.addScaledVector(
    right,
    strafeInput
  );

  const moving = movementVector.lengthSq() > 0.01;

  if (moving) {
    movementVector.normalize();

    const actualRun =
      running && playerStamina > 0;

    const speed = actualRun ? 12 : 6.5;

    const nextX =
      player.position.x +
      movementVector.x * speed * delta;

    const nextZ =
      player.position.z +
      movementVector.z * speed * delta;

    if (!isPlayerBlocked(nextX, player.position.z)) {
      player.position.x = nextX;
    }

    if (!isPlayerBlocked(player.position.x, nextZ)) {
      player.position.z = nextZ;
    }

    player.rotation.y = Math.atan2(
      -movementVector.x,
      -movementVector.z
    );

    const animationSpeed = actualRun ? 12 : 8;

    const animationTime = elapsedTime * animationSpeed;

    characterRig.legs[0].rotation.x =
      Math.sin(animationTime) * 0.65;

    characterRig.legs[1].rotation.x =
      -Math.sin(animationTime) * 0.65;

    characterRig.arms[0].rotation.x =
      -Math.sin(animationTime) * 0.48;

    characterRig.arms[1].rotation.x =
      Math.sin(animationTime) * 0.48;

    if (actualRun) {
      playerStamina -= delta * 22;
    }

  } else {
    for (const limb of [
      ...characterRig.legs,
      ...characterRig.arms
    ]) {
      limb.rotation.x = lerp(
        limb.rotation.x,
        0,
        delta * 8
      );
    }
  }

  if (!running || !moving) {
    playerStamina += delta * 12;
  }

  playerStamina = clamp(playerStamina, 0, 100);

  // Jump

  if (jumpRequested && grounded) {
    jumpVelocity = 7;
    grounded = false;
  }

  jumpRequested = false;

  if (!grounded) {
    jumpVelocity -= 18 * delta;

    player.position.y += jumpVelocity * delta;

    if (player.position.y <= 0) {
      player.position.y = 0;
      jumpVelocity = 0;
      grounded = true;
    }
  }

  $("stamina").style.width =
    playerStamina + "%";

  $("health").style.width =
    playerHealth + "%";
}

// ============================================================
// VEHICLE ENTRY / EXIT
// ============================================================

function toggleVehicle() {
  if (!gameStarted) return;

  if (!isDriving) {
    const distance = player.position.distanceTo(
      vehicle.position
    );

    if (distance > 9) {
      showToast("YAKINDA BİR ARAÇ BULUNAMADI");
      return;
    }

    isDriving = true;

    player.visible = false;

    $("vehicleInfo").classList.remove("hidden");

    $("vehicleName").textContent = "SPORT COUPE";

    $("hint").textContent =
      "W/S SÜRÜŞ · A/D DÖNÜŞ · F ARAÇTAN İN";

    showToast("ARACA BİNDİN");

  } else {
    isDriving = false;

    carSpeed = 0;

    const offset = new THREE.Vector3(
      3,
      0,
      0
    ).applyQuaternion(vehicle.quaternion);

    const exitPosition = vehicle.position.clone().add(offset);

    player.position.set(
      exitPosition.x,
      0,
      exitPosition.z
    );

    player.visible = true;

    $("vehicleInfo").classList.add("hidden");

    $("hint").textContent =
      "WASD HAREKET · SHIFT KOŞ · F ARACA BİN";

    showToast("ARAÇTAN İNDİN");
  }
}

// ============================================================
// VEHICLE INPUT
// ============================================================

function updateVehiclePhysics(delta) {
  const throttle =
    (keys.KeyW ? 1 : 0) -
    (keys.KeyS ? 1 : 0);

  const steering =
    (keys.KeyD ? 1 : 0) -
    (keys.KeyA ? 1 : 0);

  const finalThrottle =
    Math.abs(mobileInput.y) > 0.15
      ? -mobileInput.y
      : throttle;

  const finalSteering =
    Math.abs(mobileInput.x) > 0.15
      ? mobileInput.x
      : steering;

  const rotation = vehicleBody.rotation();

  const quaternion = new THREE.Quaternion(
    rotation.x,
    rotation.y,
    rotation.z,
    rotation.w
  );

  const forward = new THREE.Vector3(
    0,
    0,
    -1
  ).applyQuaternion(quaternion);

  const right = new THREE.Vector3(
    1,
    0,
    0
  ).applyQuaternion(quaternion);

  const velocity = vehicleBody.linvel();

  const forwardSpeed =
    velocity.x * forward.x +
    velocity.z * forward.z;

  const lateralSpeed =
    velocity.x * right.x +
    velocity.z * right.z;

  const power = vehicleEnginePower;

  vehicleBody.resetForces(true);
  vehicleBody.resetTorques(true);

  const engineForce =
    finalThrottle * 14500 * power;

  vehicleBody.addForce({
    x: forward.x * engineForce,
    y: 0,
    z: forward.z * engineForce
  }, true);

  // Lateral tire grip

  vehicleBody.addForce({
    x: -right.x * lateralSpeed * 520,
    y: 0,
    z: -right.z * lateralSpeed * 520
  }, true);

  // Steering torque

  const steeringTorque =
    finalSteering *
    clamp(Math.abs(forwardSpeed), 0, 18) *
    260;

  vehicleBody.addTorque({
    x: 0,
    y: steeringTorque,
    z: 0
  }, true);

  // Braking

  if (
    keys.Space ||
    (Math.abs(finalThrottle) < 0.01 && Math.abs(forwardSpeed) > 0.1)
  ) {
    vehicleBody.addForce({
      x: -velocity.x * 750,
      y: 0,
      z: -velocity.z * 750
    }, true);
  }

  carSpeed = Math.abs(forwardSpeed);

  $("speed").textContent = String(
    Math.round(carSpeed * 3.6)
  ).padStart(3, "0");

  $("health").style.width =
    vehicleHealth + "%";
}

// ============================================================
// PHYSICS STEP
// ============================================================

function updatePhysics(delta) {
  physicsAccumulator += Math.min(delta, 0.05);

  while (physicsAccumulator >= CONFIG.fixedTimeStep) {
    vehicleImpactSpeed = vehicleBody
      ? Math.hypot(
          vehicleBody.linvel().x,
          vehicleBody.linvel().z
        )
      : 0;

    physicsWorld.step(eventQueue);

    physicsAccumulator -= CONFIG.fixedTimeStep;
  }

  eventQueue.drainCollisionEvents(
    (handle1, handle2, started) => {
      if (!started || !vehicleCollider) return;

      if (
        handle1 === vehicleCollider.handle ||
        handle2 === vehicleCollider.handle
      ) {
        damageVehicle(vehicleImpactSpeed);
      }
    }
  );
}

// ============================================================
// VEHICLE VISUAL SYNCHRONIZATION
// ============================================================

function syncVehicle() {
  const position = vehicleBody.translation();

  const rotation = vehicleBody.rotation();

  vehicle.position.set(
    position.x,
    position.y - 0.85,
    position.z
  );

  vehicle.quaternion.set(
    rotation.x,
    rotation.y,
    rotation.z,
    rotation.w
  );

  const velocity = vehicleBody.linvel();

  carSpeed = Math.hypot(
    velocity.x,
    velocity.z
  );

  for (const wheel of vehicle.userData.wheels) {
    wheel.rotation.x -= carSpeed / 60;
  }
}

// ============================================================
// THIRD PERSON CAMERA
// ============================================================

function updateCamera(delta) {
  const target = isDriving
    ? vehicle
    : player;

  const distance =
    cameraDistance + (isDriving ? 2.5 : 0);

  const horizontal =
    Math.cos(cameraPitch) * distance;

  const vertical =
    Math.sin(cameraPitch) * distance;

  sceneTarget.set(
    target.position.x,
    target.position.y + (isDriving ? 1.45 : 1.2),
    target.position.z
  );

  cameraDestination.set(
    target.position.x +
      Math.sin(cameraYaw) * horizontal,

    target.position.y +
      3 +
      vertical,

    target.position.z +
      Math.cos(cameraYaw) * horizontal
  );

  camera.position.lerp(
    cameraDestination,
    1 - Math.exp(-delta * 5)
  );

  camera.lookAt(sceneTarget);
}

// ============================================================
// DAY / NIGHT CYCLE
// ============================================================

function updateDayNight(delta) {
  gameTime += delta * 0.04;

  if (gameTime >= 24) {
    gameTime -= 24;
  }

  const angle =
    ((gameTime - 6) / 24) *
    Math.PI *
    2;

  const sunHeight = Math.sin(angle);

  const daylight = clamp(
    (sunHeight + 0.15) / 0.5,
    0,
    1
  );

  const nightFactor = 1 - daylight;

  sun.position.set(
    Math.cos(angle) * 300,
    Math.max(5, sunHeight * 350),
    160
  );

  sun.intensity =
    0.08 + daylight * 2.3;

  hemisphere.intensity =
    0.35 + daylight * 1.45;

  ambient.intensity =
    0.14 + daylight * 0.22;

  currentSky.copy(nightSky).lerp(
    daySky,
    daylight
  );

  scene.background.copy(currentSky);

  scene.fog.color.copy(currentSky);

  materials.windows.emissiveIntensity =
    0.2 + nightFactor * 1.7;

  $("clock").textContent =
    String(Math.floor(gameTime)).padStart(2, "0") +
    ":" +
    String(
      Math.floor((gameTime % 1) * 60)
    ).padStart(2, "0");
}

// ============================================================
// MINIMAP
// ============================================================

const minimap = $("minimap");

const mapContext = minimap.getContext("2d");

function renderMinimap() {
  const width = minimap.width;
  const height = minimap.height;

  const centerX = width / 2;
  const centerY = height / 2;

  const focus = isDriving
    ? vehicle.position
    : player.position;

  mapContext.clearRect(
    0,
    0,
    width,
    height
  );

  mapContext.fillStyle = "#101c27";

  mapContext.fillRect(
    0,
    0,
    width,
    height
  );

  const scale = 0.25;

  mapContext.strokeStyle = "#394550";
  mapContext.lineWidth = 4;

  for (const coordinate of ROAD_COORDS) {
    const x =
      centerX + (coordinate - focus.x) * scale;

    const y =
      centerY + (coordinate - focus.z) * scale;

    mapContext.beginPath();
    mapContext.moveTo(x, 0);
    mapContext.lineTo(x, height);
    mapContext.stroke();

    mapContext.beginPath();
    mapContext.moveTo(0, y);
    mapContext.lineTo(width, y);
    mapContext.stroke();
  }

  // Traffic markers

  for (const car of trafficVehicles) {
    const x =
      centerX + (car.group.position.x - focus.x) * scale;

    const y =
      centerY + (car.group.position.z - focus.z) * scale;

    if (
      x < 0 || x > width ||
      y < 0 || y > height
    ) continue;

    mapContext.fillStyle = "#e9a84b";

    mapContext.fillRect(x - 2, y - 2, 4, 4);
  }

  // Player marker

  mapContext.save();

  mapContext.translate(centerX, centerY);

  mapContext.rotate(
    isDriving
      ? vehicle.rotation.y
      : player.rotation.y
  );

  mapContext.fillStyle = "#ffb43d";

  mapContext.beginPath();

  mapContext.moveTo(0, -10);
  mapContext.lineTo(7, 8);
  mapContext.lineTo(-7, 8);

  mapContext.closePath();

  mapContext.fill();

  mapContext.restore();
}

// ============================================================
// DISTRICT SYSTEM
// ============================================================

function updateDistrict() {
  const position = isDriving
    ? vehicle.position
    : player.position;

  const distance = Math.hypot(
    position.x,
    position.z
  );

  if (distance < 100) {
    $("district").textContent = "MERKEZİ İŞ ALANI";
  } else if (distance < 230) {
    $("district").textContent = "ŞEHİR MERKEZİ";
  } else if (distance < 350) {
    $("district").textContent = "KENTSEL BÖLGE";
  } else {
    $("district").textContent = "ŞEHİR DIŞI";
  }
}

// ============================================================
// INPUT SYSTEM
// ============================================================

function initializeInput() {
  window.addEventListener("keydown", (event) => {
    const movementKeys = [
      "KeyW",
      "KeyA",
      "KeyS",
      "KeyD",
      "Space",
      "ShiftLeft",
      "ShiftRight"
    ];

    if (movementKeys.includes(event.code)) {
      event.preventDefault();
    }

    keys[event.code] = true;

    if (event.code === "Space" && !event.repeat) {
      if (!isDriving) {
        jumpRequested = true;
      }
    }

    if (event.code === "KeyF" && !event.repeat) {
      toggleVehicle();
    }

    if (event.code === "Escape") {
      $("settings").classList.add("hidden");
    }
  });

  window.addEventListener("keyup", (event) => {
    keys[event.code] = false;
  });

  window.addEventListener("blur", () => {
    for (const key of Object.keys(keys)) {
      keys[key] = false;
    }

    mobileInput.running = false;
  });

  let mouseDown = false;
  let previousX = 0;
  let previousY = 0;

  renderer.domElement.addEventListener("pointerdown", (event) => {
    if (event.pointerType !== "mouse") return;

    mouseDown = true;

    previousX = event.clientX;
    previousY = event.clientY;
  });

  window.addEventListener("pointerup", () => {
    mouseDown = false;
  });

  window.addEventListener("pointermove", (event) => {
    if (!mouseDown || !gameStarted) return;

    const dx = event.clientX - previousX;
    const dy = event.clientY - previousY;

    cameraYaw -= dx * 0.005;

    cameraPitch = clamp(
      cameraPitch - dy * 0.003,
      -0.15,
      0.55
    );

    previousX = event.clientX;
    previousY = event.clientY;
  });

  renderer.domElement.addEventListener("wheel", (event) => {
    cameraDistance = clamp(
      cameraDistance + event.deltaY * 0.01,
      5,
      17
    );
  });

  renderer.domElement.addEventListener("contextmenu", (event) => {
    event.preventDefault();
  });

  // Mobile joystick

  const joystick = $("joystick");
  const stick = $("stick");

  let joystickActive = false;
  let joystickId = null;

  function moveJoystick(event) {
    const rect = joystick.getBoundingClientRect();

    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;

    const radius = rect.width * 0.34;

    const dx = event.clientX - centerX;
    const dy = event.clientY - centerY;

    const distance = Math.hypot(dx, dy);

    const multiplier = Math.min(
      1,
      radius / Math.max(distance, 0.001)
    );

    mobileInput.x = dx * multiplier / radius;
    mobileInput.y = dy * multiplier / radius;

    stick.style.transform =
      `translate(${mobileInput.x * radius}px, ${mobileInput.y * radius}px)`;
  }

  joystick.addEventListener("pointerdown", (event) => {
    joystickActive = true;
    joystickId = event.pointerId;

    joystick.setPointerCapture(event.pointerId);

    moveJoystick(event);
  });

  joystick.addEventListener("pointermove", (event) => {
    if (
      !joystickActive ||
      joystickId !== event.pointerId
    ) return;

    moveJoystick(event);
  });

  function resetJoystick(event) {
    if (event && event.pointerId !== joystickId) return;

    joystickActive = false;
    joystickId = null;

    mobileInput.x = 0;
    mobileInput.y = 0;

    stick.style.transform = "translate(0,0)";
  }

  joystick.addEventListener("pointerup", resetJoystick);
  joystick.addEventListener("pointercancel", resetJoystick);

  $("mobileRun").addEventListener("pointerdown", (event) => {
    event.preventDefault();
    mobileInput.running = true;
  });

  $("mobileRun").addEventListener("pointerup", () => {
    mobileInput.running = false;
  });

  $("mobileRun").addEventListener("pointercancel", () => {
    mobileInput.running = false;
  });

  $("mobileEnter").addEventListener(
    "click",
    toggleVehicle
  );
}

// ============================================================
// GRAPHICS QUALITY
// ============================================================

const qualityPresets = {
  ultra: {
    pixelRatio: 2,
    shadow: 2048,
    exposure: 1.08,
    fog: 0.00065
  },

  extreme: {
    pixelRatio: 2,
    shadow: 4096,
    exposure: 1.12,
    fog: 0.0005
  },

  cinematic: {
    pixelRatio: 1.75,
    shadow: 4096,
    exposure: 1.15,
    fog: 0.0006
  },

  performance: {
    pixelRatio: 1,
    shadow: 1024,
    exposure: 1,
    fog: 0.001
  }
};

function applyQuality(name) {
  const preset =
    qualityPresets[name] ||
    qualityPresets.ultra;

  CONFIG.quality = name;

  renderer.setPixelRatio(
    Math.min(
      window.devicePixelRatio || 1,
      preset.pixelRatio
    )
  );

  renderer.setSize(
    window.innerWidth,
    window.innerHeight
  );

  sun.shadow.mapSize.set(
    preset.shadow,
    preset.shadow
  );

  if (sun.shadow.map) {
    sun.shadow.map.dispose();
    sun.shadow.map = null;
  }

  renderer.shadowMap.enabled = shadowsEnabled;

  sun.castShadow = shadowsEnabled;

  renderer.toneMappingExposure = preset.exposure;

  scene.fog.density = preset.fog;

  sun.shadow.camera.updateProjectionMatrix();

  showToast(
    "GRAPHICS: " + name.toUpperCase()
  );
}

// ============================================================
// SETTINGS
// ============================================================

function initializeSettings() {
  $("settingsBtn").addEventListener("click", () => {
    $("settings").classList.toggle("hidden");
  });

  $("closeSettings").addEventListener("click", () => {
    $("settings").classList.add("hidden");
  });

  $("quality").value = CONFIG.quality;

  $("quality").addEventListener("change", (event) => {
    applyQuality(event.target.value);
  });

  $("distance").addEventListener("input", (event) => {
    camera.far = Number(event.target.value);
    camera.updateProjectionMatrix();
  });

  $("bloomToggle").addEventListener("change", (event) => {
    bloomEnabled = event.target.checked;
    updatePostProcessing();
  });

  $("ssaoToggle").addEventListener("change", (event) => {
    aoEnabled = event.target.checked;

    if (aoNode) {
      aoNode.radius.value = aoEnabled ? 0.5 : 0;
    }
  });

  $("reflectionsToggle").addEventListener("change", (event) => {
    reflectionsEnabled = event.target.checked;
  });

  $("waterToggle").addEventListener("change", (event) => {
    waterEnabled = event.target.checked;

    if (waterMesh) {
      waterMesh.visible = waterEnabled;
    }
  });

  $("shadowsToggle").addEventListener("change", (event) => {
    shadowsEnabled = event.target.checked;

    renderer.shadowMap.enabled = shadowsEnabled;
    sun.castShadow = shadowsEnabled;
  });

  $("trafficToggle").addEventListener("change", (event) => {
    trafficEnabled = event.target.checked;

    trafficVehicles.forEach((car) => {
      car.group.visible = trafficEnabled;
    });
  });
}

// ============================================================
// POST PROCESSING
// ============================================================

function initializePostProcessing() {
  setLoading(70, "BUILDING RENDER PIPELINE");

  renderPipeline = new THREE.RenderPipeline(renderer);

  // Depth and normal pre-pass

  const prePass = pass(scene, camera);

  prePass.transparent = false;

  prePass.setMRT(
    mrt({
      output: normalView
    })
  );

  const depthNode = prePass.getTextureNode("depth");

  const normalNode = prePass.getTextureNode("output");

  // Ground Truth Ambient Occlusion

  aoNode = ao(
    depthNode,
    normalNode,
    camera
  );

  aoNode.radius.value = 0.5;

  const mainPass = pass(scene, camera);

  mainPass.contextNode = builtinAOContext(
    aoNode.getTextureNode().sample(screenUV).r
  );

  sceneColorNode = mainPass.getTextureNode("output");

  // Bloom

  bloomNode = bloom(
    sceneColorNode,
    0.42,
    0.35,
    0.85
  );

  updatePostProcessing(mainPass);
}

let mainScenePass;

function updatePostProcessing(passNode = mainScenePass) {
  if (passNode) {
    mainScenePass = passNode;
  }

  if (!renderPipeline || !sceneColorNode) return;

  renderPipeline.outputNode = bloomEnabled
    ? sceneColorNode.add(bloomNode)
    : sceneColorNode;
}

// ============================================================
// GLTF ASSET LOADER
// ============================================================

function initializeAssetLoader() {
  gltfLoader = new GLTFLoader();

  window.GUNES_ASSETS = {
    async loadGLB(path) {
      const result = await gltfLoader.loadAsync(path);

      const model = result.scene;

      model.traverse((object) => {
        if (object.isMesh) {
          object.castShadow = true;
          object.receiveShadow = true;
        }
      });

      scene.add(model);

      return result;
    }
  };
}

// ============================================================
// CLOCK AND HUD
// ============================================================

function updateHUD() {
  const position = isDriving
    ? vehicle.position
    : player.position;

  const distance = Math.hypot(
    position.x,
    position.z
  );

  if (distance < 100) {
    $("district").textContent = "MERKEZİ İŞ ALANI";
  } else if (distance < 230) {
    $("district").textContent = "ŞEHİR MERKEZİ";
  } else if (distance < 350) {
    $("district").textContent = "KENTSEL BÖLGE";
  } else {
    $("district").textContent = "ŞEHİR DIŞI";
  }

  $("money").textContent = "₺ 25.000";
}

// ============================================================
// TOAST
// ============================================================

function showToast(message) {
  const toast = $("toast");

  toast.textContent = message;

  toast.classList.add("show");

  clearTimeout(toastTimeout);

  toastTimeout = setTimeout(() => {
    toast.classList.remove("show");
  }, 2400);
}

// ============================================================
// START GAME
// ============================================================

function initializeStartButton() {
  $("startBtn").addEventListener("click", () => {
    if (gameStarted || fatalError) return;

    gameStarted = true;

    $("menu").classList.add("hidden");
    $("hud").classList.remove("hidden");

    if (
      window.matchMedia("(pointer: coarse)").matches
    ) {
      $("mobileControls").classList.remove("hidden");
    }

    showToast("GÜNEŞ CITY'YE HOŞ GELDİN");

    renderMinimap();
  });
}

// ============================================================
// RESIZE
// ============================================================

function initializeResize() {
  window.addEventListener("resize", () => {
    if (!renderer || !camera) return;

    camera.aspect =
      window.innerWidth / window.innerHeight;

    camera.updateProjectionMatrix();

    renderer.setSize(
      window.innerWidth,
      window.innerHeight
    );
  });
}

// ============================================================
// MAIN GAME LOOP
// ============================================================

let minimapTimer = 0;
let hudTimer = 0;

function animate() {
  if (fatalError) return;

  const delta = Math.min(
    clock.getDelta(),
    0.05
  );

  elapsedTime += delta;

  if (gameStarted) {
    if (isDriving) {
      updateVehiclePhysics(delta);

      updatePhysics(delta);

      syncVehicle();

    } else {
      updatePlayer(delta);
    }

    updateTraffic(delta);

    updateDayNight(delta);

    updateCamera(delta);

    updateReflections(delta);

    minimapTimer += delta;
    hudTimer += delta;

    if (minimapTimer >= 0.15) {
      renderMinimap();
      minimapTimer = 0;
    }

    if (hudTimer >= 0.5) {
      updateHUD();
      hudTimer = 0;
    }
  }

  renderPipeline.render();
}

// ============================================================
// ENGINE BOOT
// ============================================================

async function boot() {
  try {
    setLoading(2, "STARTING GÜNEŞ ENGINE");

    await initializeRenderer();

    setLoading(10, "INITIALIZING WORLD");

    initializeScene();

    initializeLighting();

    initializeMaterials();

    await initializePhysics();

    setLoading(20, "GENERATING CITY");

    generateCity();

    setLoading(38, "CREATING CHARACTER");

    initializePlayer();

    initializeVehicle();

    setLoading(45, "CREATING WATER");

    createWater();

    setLoading(50, "CREATING REFLECTION SYSTEM");

    initializeReflections();

    setLoading(57, "INITIALIZING TRAFFIC AI");

    createTraffic();

    setLoading(65, "INITIALIZING CHARACTER ANIMATION");

    initializeInput();

    setLoading(70, "INITIALIZING GRAPHICS");

    initializePostProcessing();

    setLoading(80, "LOADING ASSET SYSTEM");

    initializeAssetLoader();

    setLoading(90, "CONFIGURING GRAPHICS");

    const isMobile = window.matchMedia(
      "(pointer: coarse)"
    ).matches;

    CONFIG.quality = isMobile
      ? "performance"
      : "ultra";

    $("quality").value = CONFIG.quality;

    applyQuality(CONFIG.quality);

    initializeSettings();

    initializeStartButton();

    initializeResize();

    $("loadingText").textContent =
      "ENGINE READY";

    $("loadingProgress").style.width = "100%";

    renderMinimap();

    // Wait for WebGPU renderer initialization
    // before starting the animation loop.

    renderer.setAnimationLoop(animate);

    setTimeout(() => {
      if (fatalError) return;

      $("loading").classList.add("hidden");

      $("menu").classList.remove("hidden");
    }, 700);

    console.info(
      "GÜNEŞ OPEN WORLD BUILD " +
      CONFIG.version +
      " READY"
    );

  } catch (error) {
    showFatalError(
      error?.message || String(error)
    );

    console.error(error);
  }
}

// ============================================================
// START ENGINE
// ============================================================

boot();
