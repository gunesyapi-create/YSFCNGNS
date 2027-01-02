
import * as THREE from "three";

import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { SSAOPass } from "three/addons/postprocessing/SSAOPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

// ============================================================
// GÜNEŞ OPEN WORLD
// BUILD 0.2.0
// THREE.JS | OPEN WORLD ENGINE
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

// ============================================================
// ERROR HANDLING
// ============================================================

let fatalError = false;

function showFatalError(message) {
  fatalError = true;

  console.error("GÜNEŞ ENGINE:", message);

  const loading = document.getElementById("loading");

  if (!loading) return;

  loading.classList.remove("hidden");

  let errorElement = document.getElementById("engineError");

  if (!errorElement) {
    errorElement = document.createElement("small");
    errorElement.id = "engineError";

    errorElement.style.color = "#ff5555";
    errorElement.style.maxWidth = "90vw";
    errorElement.style.textAlign = "center";
    errorElement.style.letterSpacing = "1px";

    loading.appendChild(errorElement);
  }

  errorElement.textContent = "ENGINE ERROR: " + message;
}

window.addEventListener("error", (event) => {
  showFatalError(
    event.message || "Bilinmeyen JavaScript hatası"
  );
});

window.addEventListener("unhandledrejection", (event) => {
  showFatalError(
    event.reason?.message ||
    String(event.reason || "Promise hatası")
  );
});

// ============================================================
// SCENE
// ============================================================

const scene = new THREE.Scene();

const daySky = new THREE.Color(0x91b9d8);
const nightSky = new THREE.Color(0x071322);
const currentSky = new THREE.Color();

scene.background = daySky.clone();

scene.fog = new THREE.FogExp2(
  daySky,
  0.00065
);

// ============================================================
// RENDERER
// ============================================================

let renderer;

try {
  renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: false,
    powerPreference: "high-performance"
  });
} catch (error) {
  showFatalError(
    "WebGL başlatılamadı. Tarayıcının WebGL desteğini kontrol et."
  );

  throw error;
}

renderer.setSize(
  window.innerWidth,
  window.innerHeight
);

renderer.setPixelRatio(
  Math.min(window.devicePixelRatio || 1, 2)
);

renderer.outputColorSpace = THREE.SRGBColorSpace;

renderer.toneMapping = THREE.ACESFilmicToneMapping;

renderer.toneMappingExposure = 1.08;

renderer.shadowMap.enabled = true;

renderer.shadowMap.type = THREE.PCFSoftShadowMap;

$("game").appendChild(renderer.domElement);

// ============================================================
// CAMERA
// ============================================================

const camera = new THREE.PerspectiveCamera(
  65,
  window.innerWidth / window.innerHeight,
  0.1,
  1800
);

camera.position.set(0, 5, 11);

// ============================================================
// ENVIRONMENT MAP
// ============================================================

const pmremGenerator = new THREE.PMREMGenerator(renderer);

const environmentScene = new RoomEnvironment();

const environmentTexture = pmremGenerator.fromScene(
  environmentScene,
  0.04
).texture;

scene.environment = environmentTexture;

pmremGenerator.dispose();

// ============================================================
// LIGHTING
// ============================================================

const hemisphereLight = new THREE.HemisphereLight(
  0xc6e2ff,
  0x414b42,
  1.8
);

scene.add(hemisphereLight);

const ambientLight = new THREE.AmbientLight(
  0xffffff,
  0.32
);

scene.add(ambientLight);

const sunLight = new THREE.DirectionalLight(
  0xffedcf,
  2.2
);

sunLight.position.set(150, 250, 100);

sunLight.castShadow = true;

sunLight.shadow.mapSize.set(2048, 2048);

sunLight.shadow.camera.left = -250;
sunLight.shadow.camera.right = 250;
sunLight.shadow.camera.top = 250;
sunLight.shadow.camera.bottom = -250;

sunLight.shadow.camera.near = 1;
sunLight.shadow.camera.far = 700;

sunLight.shadow.bias = -0.0002;
sunLight.shadow.normalBias = 0.025;

sunLight.target.position.set(0, 0, 0);

scene.add(sunLight);
scene.add(sunLight.target);

// ============================================================
// POST PROCESSING PIPELINE
// ============================================================

const composer = new EffectComposer(renderer);

const renderPass = new RenderPass(
  scene,
  camera
);

composer.addPass(renderPass);

const ssaoPass = new SSAOPass(
  scene,
  camera,
  window.innerWidth,
  window.innerHeight
);

ssaoPass.kernelRadius = 12;
ssaoPass.minDistance = 0.005;
ssaoPass.maxDistance = 0.12;

composer.addPass(ssaoPass);

const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(
    window.innerWidth,
    window.innerHeight
  ),
  0.42,
  0.45,
  0.85
);

composer.addPass(bloomPass);

const outputPass = new OutputPass();

composer.addPass(outputPass);

// ============================================================
// GRAPHICS PRESETS
// ============================================================

const presets = {
  ultra: {
    pixelRatio: 2,
    shadow: 2048,
    bloom: 0.42,
    exposure: 1.08,
    fog: 0.00065
  },

  extreme: {
    pixelRatio: 2,
    shadow: 4096,
    bloom: 0.5,
    exposure: 1.1,
    fog: 0.00055
  },

  cinematic: {
    pixelRatio: 1.75,
    shadow: 4096,
    bloom: 0.65,
    exposure: 1.12,
    fog: 0.00065
  },

  performance: {
    pixelRatio: 1,
    shadow: 1024,
    bloom: 0.2,
    exposure: 1,
    fog: 0.001
  }
};

let currentPreset = "ultra";

function setQuality(name, notify = true) {
  const preset = presets[name] || presets.ultra;

  currentPreset = name;

  const ratio = Math.min(
    window.devicePixelRatio || 1,
    preset.pixelRatio
  );

  renderer.setPixelRatio(ratio);
  composer.setPixelRatio(ratio);

  renderer.setSize(
    window.innerWidth,
    window.innerHeight
  );

  composer.setSize(
    window.innerWidth,
    window.innerHeight
  );

  sunLight.shadow.mapSize.set(
    preset.shadow,
    preset.shadow
  );

  if (sunLight.shadow.map) {
    sunLight.shadow.map.dispose();
    sunLight.shadow.map = null;
  }

  sunLight.castShadow = name !== "performance";

  sunLight.shadow.camera.updateProjectionMatrix();

  renderer.toneMappingExposure = preset.exposure;

  scene.fog.density = preset.fog;

  bloomPass.strength = preset.bloom;

  bloomPass.enabled = $("bloomToggle").checked;

  ssaoPass.enabled =
    $("ssaoToggle").checked &&
    name !== "performance";

  if (notify) {
    showToast(
      "GRAFİK MODU: " + name.toUpperCase()
    );
  }
}

$("quality").addEventListener("change", (event) => {
  setQuality(event.target.value);
});

$("ssaoToggle").addEventListener("change", (event) => {
  ssaoPass.enabled =
    event.target.checked &&
    currentPreset !== "performance";
});

$("bloomToggle").addEventListener("change", (event) => {
  bloomPass.enabled = event.target.checked;
});

$("distance").addEventListener("input", (event) => {
  camera.far = Number(event.target.value);
  camera.updateProjectionMatrix();
});

// ============================================================
// PBR MATERIALS
// ============================================================

const materials = {
  ground: new THREE.MeshStandardMaterial({
    color: 0x53614d,
    roughness: 1,
    metalness: 0
  }),

  road: new THREE.MeshStandardMaterial({
    color: 0x252a30,
    roughness: 0.93,
    metalness: 0.02
  }),

  sidewalk: new THREE.MeshStandardMaterial({
    color: 0x777b7d,
    roughness: 0.96
  }),

  whiteLine: new THREE.MeshStandardMaterial({
    color: 0xe4e0ce,
    roughness: 0.9
  }),

  yellowLine: new THREE.MeshStandardMaterial({
    color: 0xe5b53d,
    roughness: 0.9
  }),

  windows: new THREE.MeshStandardMaterial({
    color: 0x7eacc7,
    emissive: 0x24475d,
    emissiveIntensity: 0.3,
    metalness: 0.2,
    roughness: 0.18
  }),

  trunk: new THREE.MeshStandardMaterial({
    color: 0x62432e,
    roughness: 1
  }),

  leaves: new THREE.MeshStandardMaterial({
    color: 0x285c38,
    roughness: 0.9
  })
};

// ============================================================
// GROUND
// ============================================================

const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(1100, 1100),
  materials.ground
);

ground.rotation.x = -Math.PI / 2;
ground.position.y = -0.08;
ground.receiveShadow = true;

scene.add(ground);

// ============================================================
// CITY CONFIGURATION
// ============================================================

const ROAD_COORDS = [
  -360, -270, -180, -90,
  0, 90, 180, 270, 360
];

const ROAD_WIDTH = 18;

const buildingColliders = [];

const buildingMatrices = [];
const rooftopMatrices = [];
const windowMatrices = [];
const buildingColors = [];

const tempObject = new THREE.Object3D();

// ============================================================
// PROCEDURAL BUILDING GENERATION
// ============================================================

function addBuilding(x, z, width, depth, height) {
  const color = new THREE.Color().setHSL(
    random(0.52, 0.66),
    random(0.06, 0.19),
    random(0.35, 0.66)
  );

  tempObject.position.set(
    x,
    height / 2,
    z
  );

  tempObject.rotation.set(0, 0, 0);

  tempObject.scale.set(
    width,
    height,
    depth
  );

  tempObject.updateMatrix();

  buildingMatrices.push(
    tempObject.matrix.clone()
  );

  buildingColors.push(color);

  // Rooftop

  tempObject.position.set(
    x,
    height + 0.8,
    z
  );

  tempObject.scale.set(
    width * 0.22,
    1.6,
    depth * 0.22
  );

  tempObject.updateMatrix();

  rooftopMatrices.push(
    tempObject.matrix.clone()
  );

  // Collision bounds

  buildingColliders.push({
    minX: x - width / 2,
    maxX: x + width / 2,
    minZ: z - depth / 2,
    maxZ: z + depth / 2
  });

  // Front and rear windows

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
        tempObject.position.set(
          x + px,
          floor,
          z + side * (depth / 2 + 0.05)
        );

        tempObject.rotation.set(0, 0, 0);

        tempObject.scale.set(
          1.6,
          1.8,
          0.08
        );

        tempObject.updateMatrix();

        windowMatrices.push(
          tempObject.matrix.clone()
        );
      }
    }

    // Side windows

    for (
      let pz = -depth / 2 + 3;
      pz < depth / 2 - 2;
      pz += 5
    ) {
      for (const side of [-1, 1]) {
        tempObject.position.set(
          x + side * (width / 2 + 0.05),
          floor,
          z + pz
        );

        tempObject.rotation.set(
          0,
          Math.PI / 2,
          0
        );

        tempObject.scale.set(
          1.6,
          1.8,
          0.08
        );

        tempObject.updateMatrix();

        windowMatrices.push(
          tempObject.matrix.clone()
        );
      }
    }
  }
}

function createBuildings() {
  for (let i = 0; i < ROAD_COORDS.length - 1; i++) {
    for (let j = 0; j < ROAD_COORDS.length - 1; j++) {
      const centerX =
        (ROAD_COORDS[i] + ROAD_COORDS[i + 1]) / 2;

      const centerZ =
        (ROAD_COORDS[j] + ROAD_COORDS[j + 1]) / 2;

      const distance = Math.sqrt(
        centerX ** 2 + centerZ ** 2
      );

      const centrality = clamp(
        1 - distance / 450,
        0,
        1
      );

      const height = lerp(
        random(17, 38),
        random(65, 115),
        centrality
      );

      addBuilding(
        centerX + random(-4, 4),
        centerZ + random(-4, 4),
        random(34, 42),
        random(34, 42),
        height
      );
    }
  }
}

function createBuildingInstances() {
  const buildingMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.82,
    metalness: 0.08
  });

  const buildingMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    buildingMaterial,
    buildingMatrices.length
  );

  buildingMatrices.forEach((matrix, index) => {
    buildingMesh.setMatrixAt(index, matrix);
    buildingMesh.setColorAt(index, buildingColors[index]);
  });

  buildingMesh.instanceMatrix.needsUpdate = true;
  buildingMesh.castShadow = true;
  buildingMesh.receiveShadow = true;

  scene.add(buildingMesh);

  const rooftopMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    buildingMaterial,
    rooftopMatrices.length
  );

  rooftopMatrices.forEach((matrix, index) => {
    rooftopMesh.setMatrixAt(index, matrix);
  });

  rooftopMesh.instanceMatrix.needsUpdate = true;
  rooftopMesh.castShadow = true;

  scene.add(rooftopMesh);

  const windowMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    materials.windows,
    windowMatrices.length
  );

  windowMatrices.forEach((matrix, index) => {
    windowMesh.setMatrixAt(index, matrix);
  });

  windowMesh.instanceMatrix.needsUpdate = true;

  scene.add(windowMesh);
}

// ============================================================
// ROAD SYSTEM
// ============================================================

function createRoads() {
  const length = 820;

  const verticalRoadGeometry = new THREE.BoxGeometry(
    ROAD_WIDTH,
    0.12,
    length
  );

  const horizontalRoadGeometry = new THREE.BoxGeometry(
    length,
    0.12,
    ROAD_WIDTH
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
  const whiteMatrices = [];
  const yellowMatrices = [];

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

  for (const coordinate of ROAD_COORDS) {
    for (let p = -390; p <= 390; p += 16) {
      for (const side of [-1, 1]) {
        tempObject.position.set(
          coordinate + side * 5,
          0.1,
          p
        );

        tempObject.rotation.set(0, 0, 0);
        tempObject.scale.set(1, 1, 1);
        tempObject.updateMatrix();

        whiteMatrices.push(
          tempObject.matrix.clone()
        );

        tempObject.position.set(
          p,
          0.1,
          coordinate + side * 5
        );

        tempObject.rotation.set(
          0,
          Math.PI / 2,
          0
        );

        tempObject.updateMatrix();

        whiteMatrices.push(
          tempObject.matrix.clone()
        );
      }
    }

    for (let p = -390; p <= 390; p += 13) {
      tempObject.position.set(
        coordinate,
        0.1,
        p
      );

      tempObject.rotation.set(0, 0, 0);
      tempObject.updateMatrix();

      yellowMatrices.push(
        tempObject.matrix.clone()
      );

      tempObject.position.set(
        p,
        0.1,
        coordinate
      );

      tempObject.rotation.set(
        0,
        Math.PI / 2,
        0
      );

      tempObject.updateMatrix();

      yellowMatrices.push(
        tempObject.matrix.clone()
      );
    }
  }

  const whiteMesh = new THREE.InstancedMesh(
    whiteGeometry,
    materials.whiteLine,
    whiteMatrices.length
  );

  const yellowMesh = new THREE.InstancedMesh(
    yellowGeometry,
    materials.yellowLine,
    yellowMatrices.length
  );

  whiteMatrices.forEach((matrix, index) => {
    whiteMesh.setMatrixAt(index, matrix);
  });

  yellowMatrices.forEach((matrix, index) => {
    yellowMesh.setMatrixAt(index, matrix);
  });

  whiteMesh.instanceMatrix.needsUpdate = true;
  yellowMesh.instanceMatrix.needsUpdate = true;

  scene.add(whiteMesh);
  scene.add(yellowMesh);
}

// ============================================================
// TREES
// ============================================================

function createTrees() {
  const trunkMatrices = [];
  const crownMatrices = [];

  const trunkGeometry = new THREE.CylinderGeometry(
    0.25,
    0.38,
    4.5,
    7
  );

  const crownGeometry = new THREE.IcosahedronGeometry(
    2.5,
    2
  );

  for (const coordinate of ROAD_COORDS) {
    for (let p = -330; p <= 330; p += 55) {
      for (const side of [-1, 1]) {
        const x = coordinate + side * 15;
        const z = p + random(-4, 4);

        const scale = random(0.8, 1.2);

        tempObject.position.set(
          x,
          2.25,
          z
        );

        tempObject.rotation.set(
          0,
          random(0, 6),
          0
        );

        tempObject.scale.set(
          scale,
          scale,
          scale
        );

        tempObject.updateMatrix();

        trunkMatrices.push(
          tempObject.matrix.clone()
        );

        tempObject.position.set(
          x,
          6 * scale,
          z
        );

        tempObject.scale.set(
          scale,
          scale * random(0.9, 1.3),
          scale
        );

        tempObject.updateMatrix();

        crownMatrices.push(
          tempObject.matrix.clone()
        );
      }
    }
  }

  const trunks = new THREE.InstancedMesh(
    trunkGeometry,
    materials.trunk,
    trunkMatrices.length
  );

  const crowns = new THREE.InstancedMesh(
    crownGeometry,
    materials.leaves,
    crownMatrices.length
  );

  trunkMatrices.forEach((matrix, index) => {
    trunks.setMatrixAt(index, matrix);
  });

  crownMatrices.forEach((matrix, index) => {
    crowns.setMatrixAt(index, matrix);
  });

  trunks.instanceMatrix.needsUpdate = true;
  crowns.instanceMatrix.needsUpdate = true;

  trunks.castShadow = true;
  crowns.castShadow = true;

  scene.add(trunks);
  scene.add(crowns);
}

// ============================================================
// STREET LIGHTS
// ============================================================

function createStreetLights() {
  const poleMatrices = [];
  const headMatrices = [];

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
        tempObject.position.set(
          coordinate + side * 13,
          3.5,
          p
        );

        tempObject.rotation.set(0, 0, 0);
        tempObject.scale.set(1, 1, 1);
        tempObject.updateMatrix();

        poleMatrices.push(
          tempObject.matrix.clone()
        );

        tempObject.position.set(
          coordinate + side * 13 + side * 0.5,
          7,
          p
        );

        tempObject.rotation.set(
          0,
          side < 0 ? Math.PI : 0,
          0
        );

        tempObject.updateMatrix();

        headMatrices.push(
          tempObject.matrix.clone()
        );
      }
    }
  }

  const poles = new THREE.InstancedMesh(
    poleGeometry,
    poleMaterial,
    poleMatrices.length
  );

  const heads = new THREE.InstancedMesh(
    headGeometry,
    headMaterial,
    headMatrices.length
  );

  poleMatrices.forEach((matrix, index) => {
    poles.setMatrixAt(index, matrix);
  });

  headMatrices.forEach((matrix, index) => {
    heads.setMatrixAt(index, matrix);
  });

  poles.instanceMatrix.needsUpdate = true;
  heads.instanceMatrix.needsUpdate = true;

  poles.castShadow = true;

  scene.add(poles);
  scene.add(heads);
}

// ============================================================
// CREATE CITY
// ============================================================

createRoads();
createRoadMarkings();
createBuildings();
createBuildingInstances();
createTrees();
createStreetLights();

// ============================================================
// CHARACTER
// ============================================================

function createCharacter() {
  const group = new THREE.Group();

  const skinMaterial = new THREE.MeshStandardMaterial({
    color: 0xc99770,
    roughness: 0.75
  });

  const clothingMaterial = new THREE.MeshStandardMaterial({
    color: 0x202c43,
    roughness: 0.85
  });

  const pantsMaterial = new THREE.MeshStandardMaterial({
    color: 0x24252b,
    roughness: 0.9
  });

  const shoeMaterial = new THREE.MeshStandardMaterial({
    color: 0x111216,
    roughness: 0.8
  });

  const torso = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.43, 0.85, 5, 10),
    clothingMaterial
  );

  torso.position.y = 1.3;

  group.add(torso);

  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.27, 20, 16),
    skinMaterial
  );

  head.position.y = 2.15;

  group.add(head);

  const legs = [];
  const arms = [];

  const legGeometry = new THREE.CapsuleGeometry(
    0.13,
    0.55,
    3,
    8
  );

  const armGeometry = new THREE.CapsuleGeometry(
    0.115,
    0.58,
    3,
    8
  );

  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(
      legGeometry,
      pantsMaterial
    );

    leg.position.set(
      side * 0.19,
      0.54,
      0
    );

    group.add(leg);
    legs.push(leg);

    const shoe = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.15, 0.44),
      shoeMaterial
    );

    shoe.position.set(
      side * 0.19,
      0.13,
      -0.08
    );

    group.add(shoe);

    const arm = new THREE.Mesh(
      armGeometry,
      clothingMaterial
    );

    arm.position.set(
      side * 0.51,
      1.36,
      0
    );

    group.add(arm);
    arms.push(arm);
  }

  group.traverse((object) => {
    if (object.isMesh) {
      object.castShadow = true;
      object.receiveShadow = true;
    }
  });

  return {
    group,
    legs,
    arms
  };
}

const characterModel = createCharacter();

const player = characterModel.group;

player.position.set(0, 0, 0);

scene.add(player);

// ============================================================
// VEHICLE
// ============================================================

function createCar(color = 0x174c91) {
  const car = new THREE.Group();

  const bodyMaterial = new THREE.MeshPhysicalMaterial({
    color,
    metalness: 0.5,
    roughness: 0.24,
    clearcoat: 1,
    clearcoatRoughness: 0.1
  });

  const glassMaterial = new THREE.MeshPhysicalMaterial({
    color: 0x172c3d,
    metalness: 0.4,
    roughness: 0.12
  });

  const rubberMaterial = new THREE.MeshStandardMaterial({
    color: 0x141619,
    roughness: 0.94
  });

  const rimMaterial = new THREE.MeshStandardMaterial({
    color: 0xadb5bd,
    metalness: 0.9,
    roughness: 0.25
  });

  const body = new THREE.Mesh(
    new THREE.BoxGeometry(2.15, 0.62, 4.4),
    bodyMaterial
  );

  body.position.y = 0.85;

  car.add(body);

  const hood = new THREE.Mesh(
    new THREE.BoxGeometry(1.95, 0.18, 1.15),
    bodyMaterial
  );

  hood.position.set(0, 1.15, -1.38);

  car.add(hood);

  const cabin = new THREE.Mesh(
    new THREE.BoxGeometry(1.7, 0.85, 2.05),
    glassMaterial
  );

  cabin.position.set(0, 1.55, 0.15);

  car.add(cabin);

  const roof = new THREE.Mesh(
    new THREE.BoxGeometry(1.68, 0.12, 1.9),
    bodyMaterial
  );

  roof.position.set(0, 2, 0.15);

  car.add(roof);

  const wheels = [];

  for (const x of [-1.08, 1.08]) {
    for (const z of [-1.35, 1.35]) {
      const wheelGroup = new THREE.Group();

      wheelGroup.position.set(x, 0.45, z);

      const wheel = new THREE.Mesh(
        new THREE.CylinderGeometry(
          0.43,
          0.43,
          0.25,
          20
        ),
        rubberMaterial
      );

      wheel.rotation.z = Math.PI / 2;

      wheel.castShadow = true;

      wheelGroup.add(wheel);

      const rim = new THREE.Mesh(
        new THREE.CylinderGeometry(
          0.23,
          0.23,
          0.27,
          16
        ),
        rimMaterial
      );

      rim.rotation.z = Math.PI / 2;

      wheelGroup.add(rim);

      car.add(wheelGroup);

      wheels.push(wheelGroup);
    }
  }

  const frontLight = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xffffff,
    emissiveIntensity: 1.8
  });

  const rearLight = new THREE.MeshStandardMaterial({
    color: 0xaa1820,
    emissive: 0xff1728,
    emissiveIntensity: 1
  });

  for (const x of [-0.73, 0.73]) {
    const headlight = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.17, 0.09),
      frontLight
    );

    headlight.position.set(x, 0.98, -2.21);

    car.add(headlight);

    const backlight = new THREE.Mesh(
      new THREE.BoxGeometry(0.4, 0.16, 0.1),
      rearLight
    );

    backlight.position.set(x, 0.98, 2.21);

    car.add(backlight);
  }

  car.traverse((object) => {
    if (object.isMesh) {
      object.castShadow = true;
      object.receiveShadow = true;
    }
  });

  return {
    group: car,
    wheels
  };
}

const vehicleModel = createCar(0x174c91);

const vehicle = vehicleModel.group;

vehicle.position.set(6, 0, 4);

scene.add(vehicle);

// ============================================================
// PARKED VEHICLES
// ============================================================

const parkedColors = [
  0x9d2530,
  0xe4e5e6,
  0x20242a,
  0xc29a40,
  0x315c61,
  0x555b68
];

for (let i = 0; i < 12; i++) {
  const parked = createCar(
    parkedColors[i % parkedColors.length]
  );

  const roadIndex = i % ROAD_COORDS.length;

  parked.group.position.set(
    ROAD_COORDS[roadIndex] + 6.4,
    0,
    -300 + Math.floor(i / ROAD_COORDS.length) * 65
  );

  parked.group.rotation.y = 0;
  parked.group.scale.setScalar(0.87);

  scene.add(parked.group);
}

// ============================================================
// PLAYER STATE
// ============================================================

let isDriving = false;
let gameStarted = false;

let carSpeed = 0;
let playerStamina = 100;

let jumpVelocity = 0;
let grounded = true;
let jumpRequested = false;

const keys = {};

const mobileInput = {
  x: 0,
  y: 0,
  running: false
};

let cameraYaw = 0;
let cameraPitch = 0.3;
let cameraDistance = 9;

const cameraTarget = new THREE.Vector3();
const desiredCameraPosition = new THREE.Vector3();

const forwardVector = new THREE.Vector3();
const rightVector = new THREE.Vector3();
const moveVector = new THREE.Vector3();

// ============================================================
// COLLISION SYSTEM
// ============================================================

function isBlocked(x, z, padding = 0.7) {
  if (
    Math.abs(x) > 390 ||
    Math.abs(z) > 390
  ) {
    return true;
  }

  for (const box of buildingColliders) {
    if (
      x + padding > box.minX &&
      x - padding < box.maxX &&
      z + padding > box.minZ &&
      z - padding < box.maxZ
    ) {
      return true;
    }
  }

  return false;
}

// ============================================================
// NOTIFICATION SYSTEM
// ============================================================

let toastTimeout;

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
// VEHICLE INTERACTION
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

    carSpeed = 0;

    $("vehicleInfo").classList.remove("hidden");

    $("hint").textContent =
      "W/S SÜRÜŞ · A/D DÖNÜŞ · F ARAÇTAN İN";

    showToast("ARACA BİNDİN");

  } else {
    isDriving = false;
    carSpeed = 0;

    const exitX =
      vehicle.position.x +
      Math.cos(vehicle.rotation.y) * 3;

    const exitZ =
      vehicle.position.z -
      Math.sin(vehicle.rotation.y) * 3;

    if (!isBlocked(exitX, exitZ, 0.6)) {
      player.position.set(exitX, 0, exitZ);
    } else {
      player.position.set(
        vehicle.position.x + 3,
        0,
        vehicle.position.z
      );
    }

    player.visible = true;

    $("vehicleInfo").classList.add("hidden");

    $("hint").textContent =
      "WASD HAREKET · SHIFT KOŞ · F ARACA BİN";

    showToast("ARAÇTAN İNDİN");
  }
}

// ============================================================
// KEYBOARD INPUT
// ============================================================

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
    jumpRequested = true;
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
  Object.keys(keys).forEach((key) => {
    keys[key] = false;
  });

  mobileInput.running = false;
});

// ============================================================
// MOUSE CAMERA
// ============================================================

let mouseDragging = false;

let lastMouseX = 0;
let lastMouseY = 0;

renderer.domElement.addEventListener("pointerdown", (event) => {
  if (event.pointerType !== "mouse") return;

  mouseDragging = true;

  lastMouseX = event.clientX;
  lastMouseY = event.clientY;
});

window.addEventListener("pointerup", () => {
  mouseDragging = false;
});

window.addEventListener("pointermove", (event) => {
  if (!mouseDragging || !gameStarted) return;

  const dx = event.clientX - lastMouseX;
  const dy = event.clientY - lastMouseY;

  cameraYaw -= dx * 0.005;

  cameraPitch = clamp(
    cameraPitch - dy * 0.003,
    -0.15,
    0.55
  );

  lastMouseX = event.clientX;
  lastMouseY = event.clientY;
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

// ============================================================
// MOBILE JOYSTICK
// ============================================================

const joystick = $("joystick");
const stick = $("stick");

let joystickActive = false;
let joystickPointerId = null;

function updateJoystick(event) {
  const rect = joystick.getBoundingClientRect();

  const centerX = rect.left + rect.width / 2;
  const centerY = rect.top + rect.height / 2;

  const maxRadius = rect.width * 0.34;

  const dx = event.clientX - centerX;
  const dy = event.clientY - centerY;

  const distance = Math.sqrt(
    dx * dx + dy * dy
  );

  const scale = Math.min(
    1,
    maxRadius / Math.max(distance, 0.001)
  );

  mobileInput.x = (dx * scale) / maxRadius;
  mobileInput.y = (dy * scale) / maxRadius;

  stick.style.transform =
    `translate(${mobileInput.x * maxRadius}px, ${mobileInput.y * maxRadius}px)`;
}

joystick.addEventListener("pointerdown", (event) => {
  joystickActive = true;
  joystickPointerId = event.pointerId;

  joystick.setPointerCapture(event.pointerId);

  updateJoystick(event);
});

joystick.addEventListener("pointermove", (event) => {
  if (
    !joystickActive ||
    event.pointerId !== joystickPointerId
  ) {
    return;
  }

  updateJoystick(event);
});

function resetJoystick(event) {
  if (
    event &&
    event.pointerId !== joystickPointerId
  ) {
    return;
  }

  joystickActive = false;
  joystickPointerId = null;

  mobileInput.x = 0;
  mobileInput.y = 0;

  stick.style.transform = "translate(0px, 0px)";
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

$("mobileRun").addEventListener("pointerleave", () => {
  mobileInput.running = false;
});

$("mobileEnter").addEventListener("click", toggleVehicle);

// ============================================================
// PLAYER MOVEMENT
// ============================================================

function updatePlayer(delta, time) {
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

  forwardVector.set(
    -Math.sin(cameraYaw),
    0,
    -Math.cos(cameraYaw)
  );

  rightVector.set(
    Math.cos(cameraYaw),
    0,
    -Math.sin(cameraYaw)
  );

  moveVector.set(0, 0, 0);

  moveVector.addScaledVector(
    forwardVector,
    forwardInput
  );

  moveVector.addScaledVector(
    rightVector,
    strafeInput
  );

  const moving = moveVector.lengthSq() > 0.01;

  if (moving) {
    moveVector.normalize();

    const actualRun =
      running && playerStamina > 0;

    const movementSpeed = actualRun ? 12 : 6.5;

    const nextX =
      player.position.x +
      moveVector.x * movementSpeed * delta;

    const nextZ =
      player.position.z +
      moveVector.z * movementSpeed * delta;

    if (!isBlocked(nextX, player.position.z, 0.75)) {
      player.position.x = nextX;
    }

    if (!isBlocked(player.position.x, nextZ, 0.75)) {
      player.position.z = nextZ;
    }

    player.rotation.y = Math.atan2(
      -moveVector.x,
      -moveVector.z
    );

    characterModel.legs[0].rotation.x =
      Math.sin(time * 9) * 0.65;

    characterModel.legs[1].rotation.x =
      -Math.sin(time * 9) * 0.65;

    characterModel.arms[0].rotation.x =
      -Math.sin(time * 9) * 0.5;

    characterModel.arms[1].rotation.x =
      Math.sin(time * 9) * 0.5;

    if (actualRun) {
      playerStamina -= delta * 22;
    }

  } else {
    characterModel.legs.forEach((leg) => {
      leg.rotation.x = lerp(
        leg.rotation.x,
        0,
        delta * 8
      );
    });

    characterModel.arms.forEach((arm) => {
      arm.rotation.x = lerp(
        arm.rotation.x,
        0,
        delta * 8
      );
    });
  }

  if (!running || !moving) {
    playerStamina += delta * 12;
  }

  playerStamina = clamp(
    playerStamina,
    0,
    100
  );

  if (jumpRequested && grounded) {
    jumpVelocity = 7;
    grounded = false;
  }

  jumpRequested = false;

  if (!grounded || player.position.y > 0) {
    jumpVelocity -= 18 * delta;

    player.position.y +=
      jumpVelocity * delta;

    if (player.position.y <= 0) {
      player.position.y = 0;
      jumpVelocity = 0;
      grounded = true;
    }
  }

  $("stamina").style.width =
    playerStamina + "%";
}

// ============================================================
// VEHICLE PHYSICS
// ============================================================

function updateVehicle(delta) {
  const keyboardThrottle =
    (keys.KeyW ? 1 : 0) -
    (keys.KeyS ? 1 : 0);

  const keyboardSteering =
    (keys.KeyD ? 1 : 0) -
    (keys.KeyA ? 1 : 0);

  const throttle =
    Math.abs(mobileInput.y) > 0.15
      ? -mobileInput.y
      : keyboardThrottle;

  const steering =
    Math.abs(mobileInput.x) > 0.15
      ? mobileInput.x
      : keyboardSteering;

  carSpeed += throttle * 17 * delta;

  if (throttle === 0) {
    carSpeed *= Math.pow(0.982, delta * 60);
  }

  carSpeed = clamp(carSpeed, -12, 42);

  if (Math.abs(carSpeed) < 0.08) {
    carSpeed = 0;
  }

  const steeringPower = clamp(
    Math.abs(carSpeed) / 9,
    0.12,
    1
  );

  vehicle.rotation.y -=
    steering *
    1.8 *
    steeringPower *
    Math.sign(carSpeed || 1) *
    delta;

  forwardVector.set(
    -Math.sin(vehicle.rotation.y),
    0,
    -Math.cos(vehicle.rotation.y)
  );

  const nextX =
    vehicle.position.x +
    forwardVector.x * carSpeed * delta;

  const nextZ =
    vehicle.position.z +
    forwardVector.z * carSpeed * delta;

  if (!isBlocked(nextX, nextZ, 1.45)) {
    vehicle.position.x = nextX;
    vehicle.position.z = nextZ;
  } else {
    carSpeed *= -0.15;
  }

  vehicleModel.wheels.forEach((wheel) => {
    wheel.rotation.x -= carSpeed * delta * 1.7;
  });

  $("speed").textContent = String(
    Math.round(Math.abs(carSpeed) * 3.6)
  ).padStart(3, "0");
}

// ============================================================
// THIRD PERSON CAMERA
// ============================================================

function updateCamera(delta) {
  const target = isDriving ? vehicle : player;

  const distance =
    cameraDistance + (isDriving ? 2 : 0);

  const horizontalDistance =
    Math.cos(cameraPitch) * distance;

  const verticalDistance =
    Math.sin(cameraPitch) * distance;

  cameraTarget.set(
    target.position.x,
    target.position.y + (isDriving ? 1.4 : 1.2),
    target.position.z
  );

  desiredCameraPosition.set(
    target.position.x +
      Math.sin(cameraYaw) * horizontalDistance,

    target.position.y +
      3.1 +
      verticalDistance,

    target.position.z +
      Math.cos(cameraYaw) * horizontalDistance
  );

  camera.position.lerp(
    desiredCameraPosition,
    1 - Math.exp(-delta * 5)
  );

  camera.lookAt(cameraTarget);
}

// ============================================================
// DAY AND NIGHT
// ============================================================

let gameTime = 8;

function updateDayNight(delta) {
  gameTime += delta * 0.04;

  if (gameTime >= 24) {
    gameTime -= 24;
  }

  const angle =
    ((gameTime - 6) / 24) * Math.PI * 2;

  const sunHeight = Math.sin(angle);

  const daylight = clamp(
    (sunHeight + 0.15) / 0.5,
    0,
    1
  );

  const nightIntensity = 1 - daylight;

  sunLight.position.set(
    Math.cos(angle) * 300,
    Math.max(5, sunHeight * 350),
    160
  );

  sunLight.intensity =
    0.08 + daylight * 2.3;

  hemisphereLight.intensity =
    0.35 + daylight * 1.45;

  ambientLight.intensity =
    0.14 + daylight * 0.22;

  currentSky.copy(nightSky).lerp(
    daySky,
    daylight
  );

  scene.background.copy(currentSky);

  scene.fog.color.copy(currentSky);

  materials.windows.emissiveIntensity =
    0.2 + nightIntensity * 1.7;

  $("clock").textContent =
    String(Math.floor(gameTime)).padStart(2, "0") +
    ":" +
    String(
      Math.floor((gameTime % 1) * 60)
    ).padStart(2, "0");

  $("weather").textContent = "AÇIK HAVA";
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

  mapContext.clearRect(0, 0, width, height);

  mapContext.fillStyle = "#101c27";

  mapContext.fillRect(0, 0, width, height);

  const scale = 0.2;

  mapContext.strokeStyle = "#394550";
  mapContext.lineWidth = 4;

  for (const coordinate of ROAD_COORDS) {
    const mapX =
      centerX + (coordinate - focus.x) * scale;

    const mapY =
      centerY + (coordinate - focus.z) * scale;

    mapContext.beginPath();
    mapContext.moveTo(mapX, 0);
    mapContext.lineTo(mapX, height);
    mapContext.stroke();

    mapContext.beginPath();
    mapContext.moveTo(0, mapY);
    mapContext.lineTo(width, mapY);
    mapContext.stroke();
  }

  mapContext.save();

  mapContext.translate(centerX, centerY);

  mapContext.rotate(
    isDriving
      ? vehicle.rotation.y
      : player.rotation.y
  );

  mapContext.fillStyle = "#ffb43d";

  mapContext.beginPath();

  mapContext.moveTo(0, -9);
  mapContext.lineTo(6, 7);
  mapContext.lineTo(-6, 7);

  mapContext.closePath();
  mapContext.fill();

  mapContext.restore();

  if (!isDriving) {
    const carX =
      centerX +
      (vehicle.position.x - focus.x) * scale;

    const carY =
      centerY +
      (vehicle.position.z - focus.z) * scale;

    mapContext.fillStyle = "#49d9a5";

    mapContext.beginPath();

    mapContext.arc(
      carX,
      carY,
      3.5,
      0,
      Math.PI * 2
    );

    mapContext.fill();
  }
}

// ============================================================
// DISTRICT SYSTEM
// ============================================================

function updateDistrict() {
  const position = isDriving
    ? vehicle.position
    : player.position;

  const distance = Math.sqrt(
    position.x ** 2 +
    position.z ** 2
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
// SETTINGS
// ============================================================

$("settingsBtn").addEventListener("click", () => {
  $("settings").classList.toggle("hidden");
});

$("closeSettings").addEventListener("click", () => {
  $("settings").classList.add("hidden");
});

// ============================================================
// START GAME
// ============================================================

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

// ============================================================
// INITIAL GRAPHICS SETTINGS
// ============================================================

const isMobile =
  window.matchMedia("(pointer: coarse)").matches;

const initialQuality = isMobile
  ? "performance"
  : "ultra";

$("quality").value = initialQuality;

setQuality(initialQuality, false);

// ============================================================
// WINDOW RESIZE
// ============================================================

window.addEventListener("resize", () => {
  camera.aspect =
    window.innerWidth / window.innerHeight;

  camera.updateProjectionMatrix();

  renderer.setSize(
    window.innerWidth,
    window.innerHeight
  );

  composer.setSize(
    window.innerWidth,
    window.innerHeight
  );
});

// ============================================================
// MAIN GAME LOOP
// ============================================================

const clock = new THREE.Clock();

let elapsedTime = 0;
let minimapTimer = 0;
let districtTimer = 0;

function animate() {
  requestAnimationFrame(animate);

  if (fatalError) return;

  const delta = Math.min(
    clock.getDelta(),
    0.05
  );

  elapsedTime += delta;

  if (gameStarted) {
    if (isDriving) {
      updateVehicle(delta);
    } else {
      updatePlayer(delta, elapsedTime);
    }

    updateCamera(delta);

    updateDayNight(delta);

    minimapTimer += delta;
    districtTimer += delta;

    if (minimapTimer >= 0.15) {
      renderMinimap();
      minimapTimer = 0;
    }

    if (districtTimer >= 0.5) {
      updateDistrict();
      districtTimer = 0;
    }
  }

  composer.render();
}

// ============================================================
// INITIALIZATION
// ============================================================

function initializeGame() {
  try {
    renderMinimap();

    composer.render();

    animate();

    setTimeout(() => {
      if (fatalError) return;

      $("loading").classList.add("hidden");

      $("menu").classList.remove("hidden");
    }, 700);

  } catch (error) {
    showFatalError(error.message);
  }
}

initializeGame();

// ============================================================
// END OF GÜNEŞ OPEN WORLD
// BUILD 0.2.0
// ============================================================
