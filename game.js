
import * as THREE from "three";

import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { SSAOPass } from "three/addons/postprocessing/SSAOPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

// ======================================================
// GÜNEŞ OPEN WORLD
// BUILD 0.1.0
// THREE.JS PROCEDURAL OPEN WORLD ENGINE
// ======================================================

const $ = (id) => document.getElementById(id);

const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

const lerp = (a, b, t) => a + (b - a) * t;

const random = (min, max) => min + Math.random() * (max - min);

const scene = new THREE.Scene();

scene.background = new THREE.Color(0x91b9d8);
scene.fog = new THREE.FogExp2(0x91b9d8, 0.00075);

// ======================================================
// RENDERER
// ======================================================

const renderer = new THREE.WebGLRenderer({
  antialias: true,
  powerPreference: "high-performance"
});

renderer.setSize(window.innerWidth, window.innerHeight);

renderer.setPixelRatio(
  Math.min(window.devicePixelRatio, 1.5)
);

renderer.outputColorSpace = THREE.SRGBColorSpace;

renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

renderer.info.autoReset = true;

$("game").appendChild(renderer.domElement);

// ======================================================
// CAMERA
// ======================================================

const camera = new THREE.PerspectiveCamera(
  65,
  window.innerWidth / window.innerHeight,
  0.1,
  1800
);

camera.position.set(0, 5, 11);

// ======================================================
// ENVIRONMENT MAP
// ======================================================

const pmremGenerator = new THREE.PMREMGenerator(renderer);

const environment = new RoomEnvironment();

scene.environment = pmremGenerator.fromScene(
  environment,
  0.04
).texture;

environment.dispose();
pmremGenerator.dispose();

// ======================================================
// POST PROCESSING
// ======================================================

const composer = new EffectComposer(renderer);

const renderPass = new RenderPass(scene, camera);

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
  0.35,
  0.45,
  0.85
);

composer.addPass(bloomPass);

const outputPass = new OutputPass();

composer.addPass(outputPass);

// ======================================================
// GRAPHIC PRESETS
// ======================================================

const presets = {
  ultra: {
    pixelRatio: 1.5,
    shadow: 2048,
    bloom: 0.35,
    exposure: 1.05,
    fog: 0.00075
  },

  extreme: {
    pixelRatio: 2,
    shadow: 4096,
    bloom: 0.45,
    exposure: 1.08,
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

function setQuality(name) {
  const preset = presets[name] || presets.ultra;

  currentPreset = name;

  renderer.setPixelRatio(
    Math.min(
      window.devicePixelRatio,
      preset.pixelRatio
    )
  );

  composer.setPixelRatio(
    Math.min(
      window.devicePixelRatio,
      preset.pixelRatio
    )
  );

  composer.setSize(
    window.innerWidth,
    window.innerHeight
  );

  renderer.shadowMap.enabled = true;

  sunLight.shadow.mapSize.set(
    preset.shadow,
    preset.shadow
  );

  if (sunLight.shadow.map) {
    sunLight.shadow.map.dispose();
    sunLight.shadow.map = null;
  }

  bloomPass.strength = preset.bloom;

  renderer.toneMappingExposure = preset.exposure;

  scene.fog.density = preset.fog;

  const performanceMode = name === "performance";

  sunLight.castShadow = !performanceMode;

  ssaoPass.enabled =
    $("ssaoToggle").checked &&
    !performanceMode;

  bloomPass.enabled = $("bloomToggle").checked;

  showToast("GRAFİK MODU: " + name.toUpperCase());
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

setQuality("ultra");

// ======================================================
// LIGHTING
// ======================================================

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

scene.add(sunLight);

scene.add(sunLight.target);

// ======================================================
// MATERIALS
// ======================================================

const materials = {
  ground: new THREE.MeshStandardMaterial({
    color: 0x53614d,
    roughness: 1
  }),

  road: new THREE.MeshStandardMaterial({
    color: 0x252a30,
    roughness: 0.94
  }),

  sidewalk: new THREE.MeshStandardMaterial({
    color: 0x777b7d,
    roughness: 0.94
  }),

  whiteLine: new THREE.MeshStandardMaterial({
    color: 0xe4e0ce,
    roughness: 0.9
  }),

  yellowLine: new THREE.MeshStandardMaterial({
    color: 0xe5b53d,
    roughness: 0.9
  }),

  window: new THREE.MeshStandardMaterial({
    color: 0x7eacc7,
    emissive: 0x24475d,
    emissiveIntensity: 0.28,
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

// ======================================================
// GROUND
// ======================================================

const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(1100, 1100),
  materials.ground
);

ground.rotation.x = -Math.PI / 2;
ground.position.y = -0.08;
ground.receiveShadow = true;

scene.add(ground);

// ======================================================
// PROCEDURAL CITY GENERATION
// ======================================================

const ROAD_COORDS = [
  -360, -270, -180, -90,
  0, 90, 180, 270, 360
];

const ROAD_WIDTH = 18;

const buildingColliders = [];

const windowMatrices = [];

const treePositions = [];

const lampPositions = [];

const tempObject = new THREE.Object3D();

const buildingGeometry = new THREE.BoxGeometry(1, 1, 1);

function addBuilding(x, z, width, depth, height) {
  const color = new THREE.Color().setHSL(
    random(0.52, 0.66),
    random(0.06, 0.19),
    random(0.35, 0.66)
  );

  const wallMaterial = new THREE.MeshStandardMaterial({
    color,
    roughness: 0.82,
    metalness: 0.08
  });

  const building = new THREE.Mesh(
    buildingGeometry,
    wallMaterial
  );

  building.scale.set(width, height, depth);

  building.position.set(
    x,
    height / 2,
    z
  );

  building.castShadow = true;
  building.receiveShadow = true;

  scene.add(building);

  buildingColliders.push({
    minX: x - width / 2,
    maxX: x + width / 2,
    minZ: z - depth / 2,
    maxZ: z + depth / 2
  });

  // Rooftop structure

  const rooftop = new THREE.Mesh(
    new THREE.BoxGeometry(
      width * 0.24,
      1.5,
      depth * 0.24
    ),
    wallMaterial
  );

  rooftop.position.set(
    x,
    height + 0.75,
    z
  );

  rooftop.castShadow = true;

  scene.add(rooftop);

  // Window generation

  for (let floor = 3.5; floor < height - 2; floor += 4.5) {
    for (
      let px = -width / 2 + 3;
      px < width / 2 - 2;
      px += 5
    ) {
      for (const side of [-1, 1]) {
        tempObject.position.set(
          x + px,
          floor,
          z + side * (depth / 2 + 0.035)
        );

        tempObject.rotation.set(0, 0, 0);

        tempObject.scale.set(1.55, 1.8, 0.08);

        tempObject.updateMatrix();

        windowMatrices.push(tempObject.matrix.clone());
      }
    }

    for (
      let pz = -depth / 2 + 3;
      pz < depth / 2 - 2;
      pz += 5
    ) {
      for (const side of [-1, 1]) {
        tempObject.position.set(
          x + side * (width / 2 + 0.035),
          floor,
          z + pz
        );

        tempObject.rotation.set(0, Math.PI / 2, 0);

        tempObject.scale.set(1.55, 1.8, 0.08);

        tempObject.updateMatrix();

        windowMatrices.push(tempObject.matrix.clone());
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

      const centrality = Math.max(
        0,
        1 - Math.sqrt(centerX ** 2 + centerZ ** 2) / 460
      );

      const width = random(25, 43);
      const depth = random(25, 42);

      const height = lerp(
        random(17, 38),
        random(65, 115),
        centrality
      );

      const offsetX = random(-7, 7);
      const offsetZ = random(-7, 7);

      addBuilding(
        centerX + offsetX,
        centerZ + offsetZ,
        width,
        depth,
        height
      );

      // Smaller secondary building

      if (Math.random() > 0.45) {
        const secondaryHeight = random(12, 34);

        addBuilding(
          centerX + random(-22, 22),
          centerZ + random(-22, 22),
          random(12, 20),
          random(12, 20),
          secondaryHeight
        );
      }
    }
  }
}

function createWindowInstances() {
  if (windowMatrices.length === 0) return;

  const geometry = new THREE.BoxGeometry(1, 1, 1);

  const mesh = new THREE.InstancedMesh(
    geometry,
    materials.window,
    windowMatrices.length
  );

  windowMatrices.forEach((matrix, index) => {
    mesh.setMatrixAt(index, matrix);
  });

  mesh.instanceMatrix.needsUpdate = true;
  mesh.frustumCulled = true;

  scene.add(mesh);
}

// ======================================================
// ROADS AND SIDEWALKS
// ======================================================

function createRoads() {
  const roadLength = 820;

  const roadGeometry = new THREE.BoxGeometry(
    ROAD_WIDTH,
    0.12,
    roadLength
  );

  const horizontalGeometry = new THREE.BoxGeometry(
    roadLength,
    0.12,
    ROAD_WIDTH
  );

  const sidewalkGeometry = new THREE.BoxGeometry(
    3,
    0.22,
    roadLength
  );

  const horizontalSidewalkGeometry = new THREE.BoxGeometry(
    roadLength,
    0.22,
    3
  );

  const roadMaterial = materials.road;
  const sidewalkMaterial = materials.sidewalk;

  for (const coordinate of ROAD_COORDS) {
    const verticalRoad = new THREE.Mesh(
      roadGeometry,
      roadMaterial
    );

    verticalRoad.position.set(
      coordinate,
      0.02,
      0
    );

    verticalRoad.receiveShadow = true;

    scene.add(verticalRoad);

    const horizontalRoad = new THREE.Mesh(
      horizontalGeometry,
      roadMaterial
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
        sidewalkGeometry,
        sidewalkMaterial
      );

      verticalSidewalk.position.set(
        coordinate + side * 10.5,
        0.11,
        0
      );

      scene.add(verticalSidewalk);

      const horizontalSidewalk = new THREE.Mesh(
        horizontalSidewalkGeometry,
        sidewalkMaterial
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

// ======================================================
// ROAD MARKINGS
// ======================================================

function createRoadMarkings() {
  const whiteGeometry = new THREE.BoxGeometry(
    0.18,
    0.035,
    6
  );

  const yellowGeometry = new THREE.BoxGeometry(
    0.24,
    0.04,
    5
  );

  const whiteMatrices = [];
  const yellowMatrices = [];

  for (const coordinate of ROAD_COORDS) {
    for (let p = -390; p <= 390; p += 16) {
      for (const side of [-1, 1]) {
        tempObject.position.set(
          coordinate + side * 5,
          0.10,
          p
        );

        tempObject.rotation.set(0, 0, 0);
        tempObject.scale.set(1, 1, 1);
        tempObject.updateMatrix();

        whiteMatrices.push(tempObject.matrix.clone());

        tempObject.position.set(
          p,
          0.10,
          coordinate + side * 5
        );

        tempObject.rotation.set(0, Math.PI / 2, 0);
        tempObject.updateMatrix();

        whiteMatrices.push(tempObject.matrix.clone());
      }
    }

    for (let p = -390; p <= 390; p += 14) {
      tempObject.position.set(
        coordinate,
        0.10,
        p
      );

      tempObject.rotation.set(0, 0, 0);
      tempObject.scale.set(1, 1, 1);
      tempObject.updateMatrix();

      yellowMatrices.push(tempObject.matrix.clone());

      tempObject.position.set(
        p,
        0.10,
        coordinate
      );

      tempObject.rotation.set(0, Math.PI / 2, 0);
      tempObject.updateMatrix();

      yellowMatrices.push(tempObject.matrix.clone());
    }
  }

  const whiteMesh = new THREE.InstancedMesh(
    whiteGeometry,
    materials.whiteLine,
    whiteMatrices.length
  );

  whiteMatrices.forEach((matrix, index) => {
    whiteMesh.setMatrixAt(index, matrix);
  });

  const yellowMesh = new THREE.InstancedMesh(
    yellowGeometry,
    materials.yellowLine,
    yellowMatrices.length
  );

  yellowMatrices.forEach((matrix, index) => {
    yellowMesh.setMatrixAt(index, matrix);
  });

  whiteMesh.instanceMatrix.needsUpdate = true;
  yellowMesh.instanceMatrix.needsUpdate = true;

  scene.add(whiteMesh);
  scene.add(yellowMesh);
}

// ======================================================
// TREES
// ======================================================

function createTrees() {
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

  const trunkMatrices = [];
  const crownMatrices = [];

  for (const coordinate of ROAD_COORDS) {
    for (let p = -330; p <= 330; p += 45) {
      for (const side of [-1, 1]) {
        const x = coordinate + side * 15;
        const z = p + random(-7, 7);

        if (Math.abs(x) > 390 || Math.abs(z) > 390) {
          continue;
        }

        const scale = random(0.8, 1.3);

        tempObject.position.set(
          x,
          2.25,
          z
        );

        tempObject.rotation.set(0, random(0, 6), 0);
        tempObject.scale.set(scale, scale, scale);
        tempObject.updateMatrix();

        trunkMatrices.push(tempObject.matrix.clone());

        tempObject.position.set(
          x,
          6 * scale,
          z
        );

        tempObject.rotation.set(0, random(0, 6), 0);

        tempObject.scale.set(
          scale,
          scale * random(0.9, 1.3),
          scale
        );

        tempObject.updateMatrix();

        crownMatrices.push(tempObject.matrix.clone());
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

  trunks.castShadow = true;
  crowns.castShadow = true;

  scene.add(trunks);
  scene.add(crowns);
}

// ======================================================
// STREET LIGHTS
// ======================================================

function createStreetLights() {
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

  const poles = [];
  const heads = [];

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

        poles.push(tempObject.matrix.clone());

        tempObject.position.set(
          coordinate + side * 13 + side * 0.5,
          7,
          p
        );

        tempObject.rotation.set(0, side < 0 ? Math.PI : 0, 0);
        tempObject.updateMatrix();

        heads.push(tempObject.matrix.clone());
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

  poleMesh.castShadow = true;

  scene.add(poleMesh);
  scene.add(headMesh);
}

// ======================================================
// BUILD CITY
// ======================================================

createRoads();
createRoadMarkings();
createBuildings();
createWindowInstances();
createTrees();
createStreetLights();

// ======================================================
// CHARACTER MODEL
// ======================================================

function createCharacter() {
  const character = new THREE.Group();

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

  const shoesMaterial = new THREE.MeshStandardMaterial({
    color: 0x111216,
    roughness: 0.8
  });

  const torso = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.43, 0.85, 5, 10),
    clothingMaterial
  );

  torso.position.y = 1.3;
  torso.castShadow = true;

  character.add(torso);

  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.27, 20, 16),
    skinMaterial
  );

  head.position.y = 2.15;
  head.castShadow = true;

  character.add(head);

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

  const legs = [];
  const arms = [];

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

    character.add(leg);
    legs.push(leg);

    const shoe = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.15, 0.44),
      shoesMaterial
    );

    shoe.position.set(
      side * 0.19,
      0.13,
      -0.08
    );

    character.add(shoe);

    const arm = new THREE.Mesh(
      armGeometry,
      clothingMaterial
    );

    arm.position.set(
      side * 0.51,
      1.36,
      0
    );

    arm.rotation.z = side * -0.13;

    character.add(arm);

    arms.push(arm);
  }

  character.traverse((object) => {
    if (object.isMesh) {
      object.castShadow = true;
      object.receiveShadow = true;
    }
  });

  return {
    group: character,
    legs,
    arms
  };
}

const characterModel = createCharacter();

const player = characterModel.group;

player.position.set(0, 0, 0);

scene.add(player);

// ======================================================
// VEHICLE MODEL
// ======================================================

function createCar(color = 0x192b48) {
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
    roughness: 0.12,
    transparent: true,
    opacity: 0.9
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
  body.castShadow = true;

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
  cabin.castShadow = true;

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

  const frontLights = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xffffff,
    emissiveIntensity: 1.8
  });

  for (const x of [-0.73, 0.73]) {
    const headlight = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.17, 0.09),
      frontLights
    );

    headlight.position.set(
      x,
      0.98,
      -2.21
    );

    car.add(headlight);
  }

  const rearLightMaterial = new THREE.MeshStandardMaterial({
    color: 0xaa1820,
    emissive: 0xff1728,
    emissiveIntensity: 1
  });

  for (const x of [-0.73, 0.73]) {
    const rearLight = new THREE.Mesh(
      new THREE.BoxGeometry(0.4, 0.16, 0.1),
      rearLightMaterial
    );

    rearLight.position.set(
      x,
      0.98,
      2.21
    );

    car.add(rearLight);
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

// ======================================================
// PARKED VEHICLES
// ======================================================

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

  parked.group.position.set(
    random(-350, 350),
    0,
    random(-350, 350)
  );

  parked.group.rotation.y = Math.random() > 0.5
    ? Math.PI / 2
    : -Math.PI / 2;

  parked.group.scale.setScalar(0.87);

  scene.add(parked.group);
}

// ======================================================
// PLAYER STATE
// ======================================================

let isDriving = false;

let carSpeed = 0;

let playerStamina = 100;

let jumpVelocity = 0;

let grounded = true;

const keys = {};

const playerPosition = player.position;

const mobileInput = {
  x: 0,
  y: 0,
  running: false
};

let cameraYaw = 0;
let cameraDistance = 9;

const cameraTarget = new THREE.Vector3();

const desiredCameraPosition = new THREE.Vector3();

const forwardVector = new THREE.Vector3();

const rightVector = new THREE.Vector3();

const moveVector = new THREE.Vector3();

// ======================================================
// COLLISION DETECTION
// ======================================================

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

// ======================================================
// INTERACTION
// ======================================================

function toggleVehicle() {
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

    vehicle.visible = true;

    carSpeed = 0;

    $("vehicleInfo").classList.remove("hidden");

    $("hint").textContent =
      "W/S SÜRÜŞ   ·   A/D DÖNÜŞ   ·   F ARAÇTAN İN";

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

    player.position.set(
      exitX,
      0,
      exitZ
    );

    player.visible = true;

    $("vehicleInfo").classList.add("hidden");

    $("hint").textContent =
      "WASD HAREKET   ·   SHIFT KOŞ   ·   F ARACA BİN";

    showToast("ARAÇTAN İNDİN");
  }
}

// ======================================================
// KEYBOARD CONTROLS
// ======================================================

window.addEventListener("keydown", (event) => {
  if (
    [
      "KeyW",
      "KeyA",
      "KeyS",
      "KeyD",
      "Space",
      "ShiftLeft",
      "ShiftRight"
    ].includes(event.code)
  ) {
    event.preventDefault();
  }

  keys[event.code] = true;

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

// ======================================================
// MOUSE CAMERA
// ======================================================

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
  if (!mouseDragging) return;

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

let cameraPitch = 0.3;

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

// ======================================================
// MOBILE JOYSTICK
// ======================================================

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

  const distance = Math.sqrt(dx * dx + dy * dy);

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

$("mobileRun").addEventListener("pointerdown", () => {
  mobileInput.running = true;
});

$("mobileRun").addEventListener("pointerup", () => {
  mobileInput.running = false;
});

$("mobileRun").addEventListener("pointercancel", () => {
  mobileInput.running = false;
});

$("mobileEnter").addEventListener("click", toggleVehicle);

// ======================================================
// PLAYER MOVEMENT
// ======================================================

function updatePlayer(delta, time) {
  const forward = (
    keys.KeyW ||
    mobileInput.y < -0.15
  ) ? 1 : 0;

  const backward = (
    keys.KeyS ||
    mobileInput.y > 0.15
  ) ? 1 : 0;

  const left = (
    keys.KeyA ||
    mobileInput.x < -0.15
  ) ? 1 : 0;

  const right = (
    keys.KeyD ||
    mobileInput.x > 0.15
  ) ? 1 : 0;

  const running =
    keys.ShiftLeft ||
    keys.ShiftRight ||
    mobileInput.running;

  const inputX =
    right - left - mobileInput.x * 0;

  const inputZ = backward - forward;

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
    -inputZ
  );

  moveVector.addScaledVector(
    rightVector,
    inputX
  );

  if (mobileInput.x !== 0 || mobileInput.y !== 0) {
    moveVector.set(
      rightVector.x * mobileInput.x +
      forwardVector.x * (-mobileInput.y),

      0,

      rightVector.z * mobileInput.x +
      forwardVector.z * (-mobileInput.y)
    );
  }

  if (moveVector.lengthSq() > 0) {
    moveVector.normalize();

    const staminaAvailable = playerStamina > 0;

    const actualRun = running && staminaAvailable;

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

  if (!running || moveVector.lengthSq() === 0) {
    playerStamina += delta * 12;
  }

  playerStamina = clamp(playerStamina, 0, 100);

  if (keys.Space && grounded) {
    jumpVelocity = 7;
    grounded = false;
  }

  if (!grounded || player.position.y > 0) {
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

  if (moveVector.lengthSq() === 0) {
    player.rotation.y = lerp(
      player.rotation.y,
      cameraYaw,
      delta * 0.2
    );
  }
}

// ======================================================
// VEHICLE PHYSICS
// ======================================================

function updateVehicle(delta) {
  const throttle =
    (keys.KeyW ? 1 : 0) -
    (keys.KeyS ? 1 : 0);

  const steering =
    (keys.KeyD ? 1 : 0) -
    (keys.KeyA ? 1 : 0);

  const mobileThrottle = -mobileInput.y;

  const finalThrottle =
    Math.abs(mobileThrottle) > 0.15
      ? mobileThrottle
      : throttle;

  const finalSteering =
    Math.abs(mobileInput.x) > 0.15
      ? mobileInput.x
      : steering;

  const acceleration = 17;

  carSpeed += finalThrottle * acceleration * delta;

  if (finalThrottle === 0) {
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

  vehicle.rotation.y +=
    finalSteering *
    1.8 *
    steeringPower *
    Math.sign(carSpeed || 1) *
    delta;

  const direction = new THREE.Vector3(
    -Math.sin(vehicle.rotation.y),
    0,
    -Math.cos(vehicle.rotation.y)
  );

  const nextX =
    vehicle.position.x +
    direction.x * carSpeed * delta;

  const nextZ =
    vehicle.position.z +
    direction.z * carSpeed * delta;

  if (
    !isBlocked(nextX, nextZ, 1.45)
  ) {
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

// ======================================================
// CAMERA FOLLOW SYSTEM
// ======================================================

function updateCamera(delta) {
  const target = isDriving ? vehicle : player;

  const distance = cameraDistance + (
    isDriving ? 2 : 0
  );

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

// ======================================================
// DAY AND NIGHT CYCLE
// ======================================================

let gameTime = 8;

let windowNightIntensity = 0;

const dayColor = new THREE.Color(0x91b9d8);
const nightColor = new THREE.Color(0x071322);

const currentSkyColor = new THREE.Color();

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

  windowNightIntensity = 1 - daylight;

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

  currentSkyColor.copy(nightColor).lerp(
    dayColor,
    daylight
  );

  scene.background.copy(currentSkyColor);

  scene.fog.color.copy(currentSkyColor);

  materials.window.emissiveIntensity =
    0.2 + windowNightIntensity * 1.7;

  $("clock").textContent =
    String(Math.floor(gameTime)).padStart(2, "0") +
    ":" +
    String(Math.floor((gameTime % 1) * 60)).padStart(2, "0");

  $("weather").textContent =
    "AÇIK HAVA";
}

// ======================================================
// MINIMAP
// ======================================================

const minimap = $("minimap");

const mapContext = minimap.getContext("2d");

function renderMinimap() {
  const width = minimap.width;
  const height = minimap.height;

  const centerX = width / 2;
  const centerY = height / 2;

  const focus = isDriving ? vehicle.position : player.position;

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

  // Player / vehicle marker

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
    const dx =
      centerX + (vehicle.position.x - focus.x) * scale;

    const dy =
      centerY + (vehicle.position.z - focus.z) * scale;

    mapContext.fillStyle = "#49d9a5";

    mapContext.beginPath();

    mapContext.arc(dx, dy, 3.5, 0, Math.PI * 2);

    mapContext.fill();
  }
}

// ======================================================
// DISTRICT
// ======================================================

function updateDistrict() {
  const distance = Math.sqrt(
    player.position.x ** 2 +
    player.position.z ** 2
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

// ======================================================
// SETTINGS WINDOW
// ======================================================

$("settingsBtn").addEventListener("click", () => {
  $("settings").classList.toggle("hidden");
});

$("closeSettings").addEventListener("click", () => {
  $("settings").classList.add("hidden");
});

// ======================================================
// NOTIFICATION SYSTEM
// ======================================================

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

// ======================================================
// GAME START
// ======================================================

let gameStarted = false;

$("startBtn").addEventListener("click", () => {
  if (gameStarted) return;

  gameStarted = true;

  $("menu").classList.add("hidden");

  $("hud").classList.remove("hidden");

  if (
    window.matchMedia("(pointer: coarse)").matches
  ) {
    $("mobileControls").classList.remove("hidden");
  }

  showToast("GÜNEŞ CITY'YE HOŞ GELDİN");

  camera.position.set(0, 5, 11);
});

// ======================================================
// RESIZE
// ======================================================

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

// ======================================================
// PERFORMANCE MONITOR
// ======================================================

let uiUpdateTimer = 0;

let minimapTimer = 0;

let districtTimer = 0;

// ======================================================
// MAIN GAME LOOP
// ======================================================

const clock = new THREE.Clock();

let elapsedTime = 0;

function animate() {
  requestAnimationFrame(animate);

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

    uiUpdateTimer += delta;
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

    uiUpdateTimer = 0;
  }

  composer.render();
}

// ======================================================
// INITIALIZATION
// ======================================================

function initializeGame() {
  renderer.render(scene, camera);

  setTimeout(() => {
    $("loading").classList.add("hidden");

    $("menu").classList.remove("hidden");
  }, 900);

  renderMinimap();

  animate();
}

initializeGame();
