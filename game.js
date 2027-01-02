
import * as THREE from "three";
import RAPIER from "rapier";

import { VehiclePhysics } from "./src/physics/VehiclePhysics.js";
import { VehicleModel } from "./src/vehicles/VehicleModel.js";

// =====================================================
// GÜNEŞ OPEN WORLD
// BUILD 0.5.0
// THREE.JS + WEBGPU + RAPIER 3D
// =====================================================

const CONFIG = {
    citySize: 1200,
    roadSpacing: 100,
    roadWidth: 18,

    fixedDelta: 1 / 60,
    maxFrameDelta: 0.05,

    vehicleModel: "./assets/vehicles/car.glb",

    vehicle: {
        position: { x: 0, y: 1.5, z: 0 },
        mass: 1200,
        engineForce: 2200,
        brakeForce: 35,
        maxSteering: 0.48,
        suspensionLength: 0.35,
        wheelRadius: 0.38,
        chassisWidth: 0.95,
        chassisHeight: 0.35,
        chassisLength: 1.8
    }
};

const UI = {
    game: document.getElementById("game"),
    loading: document.getElementById("loading"),
    loadingText: document.getElementById("loadingText"),
    loadingProgress: document.getElementById("loadingProgress"),

    menu: document.getElementById("menu"),
    startBtn: document.getElementById("startBtn"),

    hud: document.getElementById("hud"),
    speed: document.getElementById("speed"),
    vehicleName: document.getElementById("vehicleName"),
    district: document.getElementById("district"),
    clock: document.getElementById("clock"),

    toast: document.getElementById("toast"),
    hint: document.getElementById("hint"),

    mobileControls: document.getElementById("mobileControls"),
    joystick: document.getElementById("joystick"),
    stick: document.getElementById("stick"),
    mobileRun: document.getElementById("mobileRun"),
    mobileEnter: document.getElementById("mobileEnter")
};

const STATE = {
    started: false,
    elapsed: 0,
    accumulator: 0,

    keys: {},

    mobile: {
        throttle: 0,
        steering: 0,
        brake: 0
    }
};

let scene;
let camera;
let renderer;
let gameClock;

let physicsWorld;
let vehiclePhysics;
let vehicleModel;

let sun;

const cameraTarget = new THREE.Vector3();
const cameraDesired = new THREE.Vector3();
const cameraForward = new THREE.Vector3(1, 0, 0);
const cameraQuaternion = new THREE.Quaternion();

const carPosition = new THREE.Vector3();
const carQuaternion = new THREE.Quaternion();

const materials = {};

// =====================================================
// GAME STARTUP
// =====================================================

async function boot() {
    try {
        setLoading("Fizik motoru başlatılıyor...", 5);

        await RAPIER.init();

        createScene();

        setLoading("WebGPU grafik motoru hazırlanıyor...", 12);

        await createRenderer();

        setLoading("Rapier fizik dünyası oluşturuluyor...", 25);

        createPhysics();

        setLoading("Güneş şehri oluşturuluyor...", 35);

        createCity();

        setLoading("Araç fiziği hazırlanıyor...", 55);

        createVehiclePhysics();

        setLoading("3D otomobil modeli yükleniyor...", 70);

        await createVehicleModel();

        setLoading("Kontroller hazırlanıyor...", 88);

        setupControls();
        setupInterface();
        setupResize();

        gameClock = new THREE.Clock();

        setLoading("Oyun hazır!", 100);

        setTimeout(() => {
            if (UI.loading) {
                UI.loading.style.display = "none";
            }

            if (UI.menu) {
                UI.menu.style.display = "flex";
            }
        }, 500);

        renderer.setAnimationLoop(animate);

    } catch (error) {
        console.error("GÜNEŞ OPEN WORLD başlatılamadı:", error);

        setLoading(
            "Başlatma hatası: " + error.message,
            0
        );
    }
}

function setLoading(message, progress) {
    if (UI.loadingText) {
        UI.loadingText.textContent = message;
    }

    if (UI.loadingProgress) {
        UI.loadingProgress.style.width = progress + "%";
    }
}

// =====================================================
// THREE.JS SCENE
// =====================================================

function createScene() {
    scene = new THREE.Scene();

    scene.background = new THREE.Color(0x9ebbd0);

    scene.fog = new THREE.FogExp2(
        0x9ebbd0,
        0.0014
    );

    camera = new THREE.PerspectiveCamera(
        65,
        window.innerWidth / window.innerHeight,
        0.1,
        1800
    );

    camera.position.set(-9, 5, 0);

    const hemisphere = new THREE.HemisphereLight(
        0xdcecff,
        0x424b50,
        2
    );

    scene.add(hemisphere);

    sun = new THREE.DirectionalLight(
        0xfff0d8,
        3.2
    );

    sun.position.set(-100, 150, 80);

    sun.castShadow = true;

    sun.shadow.mapSize.set(2048, 2048);

    sun.shadow.camera.left = -150;
    sun.shadow.camera.right = 150;
    sun.shadow.camera.top = 150;
    sun.shadow.camera.bottom = -150;

    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 400;
    sun.shadow.bias = -0.0002;

    scene.add(sun);

    materials.road = new THREE.MeshStandardMaterial({
        color: 0x292d31,
        roughness: 0.94
    });

    materials.sidewalk = new THREE.MeshStandardMaterial({
        color: 0x777b7e,
        roughness: 0.9
    });

    materials.glass = new THREE.MeshPhysicalMaterial({
        color: 0x172c40,
        roughness: 0.15,
        metalness: 0.3,
        transparent: true,
        opacity: 0.88
    });
}

// =====================================================
// WEBGPU RENDERER
// =====================================================

async function createRenderer() {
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

    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;

    renderer.outputColorSpace = THREE.SRGBColorSpace;

    const container = UI.game || document.body;

    container.appendChild(renderer.domElement);

    renderer.domElement.style.display = "block";
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";

    await renderer.init();
}

// =====================================================
// RAPIER PHYSICS WORLD
// =====================================================

function createPhysics() {
    physicsWorld = new RAPIER.World({
        x: 0,
        y: -9.81,
        z: 0
    });

    const groundBody = physicsWorld.createRigidBody(
        RAPIER.RigidBodyDesc.fixed()
            .setTranslation(0, -0.1, 0)
    );

    physicsWorld.createCollider(
        RAPIER.ColliderDesc.cuboid(
            CONFIG.citySize / 2,
            0.1,
            CONFIG.citySize / 2
        ).setFriction(1.2),
        groundBody
    );
}

function createStaticBox(x, y, z, width, height, depth) {
    const body = physicsWorld.createRigidBody(
        RAPIER.RigidBodyDesc.fixed()
            .setTranslation(x, y, z)
    );

    physicsWorld.createCollider(
        RAPIER.ColliderDesc.cuboid(
            width / 2,
            height / 2,
            depth / 2
        ).setFriction(0.9),
        body
    );
}

// =====================================================
// CITY GENERATOR
// =====================================================

function createCity() {
    createGround();
    createRoads();
    createBuildings();
    createStreetLights();
}

function createGround() {
    const ground = new THREE.Mesh(
        new THREE.PlaneGeometry(
            CONFIG.citySize,
            CONFIG.citySize
        ),
        new THREE.MeshStandardMaterial({
            color: 0x53694b,
            roughness: 1
        })
    );

    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.05;
    ground.receiveShadow = true;

    scene.add(ground);
}

function createRoads() {
    const size = CONFIG.citySize;
    const spacing = CONFIG.roadSpacing;

    for (let i = -500; i <= 500; i += spacing) {
        const horizontal = new THREE.Mesh(
            new THREE.BoxGeometry(
                size,
                0.08,
                CONFIG.roadWidth
            ),
            materials.road
        );

        horizontal.position.set(0, 0.025, i);
        horizontal.receiveShadow = true;

        scene.add(horizontal);

        const vertical = new THREE.Mesh(
            new THREE.BoxGeometry(
                CONFIG.roadWidth,
                0.08,
                size
            ),
            materials.road
        );

        vertical.position.set(i, 0.025, 0);
        vertical.receiveShadow = true;

        scene.add(vertical);

        createRoadMarkings(i);
    }
}

function createRoadMarkings(z) {
    const lineMaterial = new THREE.MeshBasicMaterial({
        color: 0xe8e2c9
    });

    for (let x = -540; x <= 540; x += 18) {
        const line = new THREE.Mesh(
            new THREE.BoxGeometry(7, 0.025, 0.18),
            lineMaterial
        );

        line.position.set(x, 0.075, z);

        scene.add(line);
    }
}

// =====================================================
// BUILDINGS + COLLISION
// =====================================================

function createBuildings() {
    let seed = 9281;

    function random() {
        seed = (
            seed * 1664525 + 1013904223
        ) % 4294967296;

        return seed / 4294967296;
    }

    for (let x = -450; x <= 450; x += 100) {
        for (let z = -450; z <= 450; z += 100) {
            if (Math.abs(x) < 45 || Math.abs(z) < 45) {
                continue;
            }

            const width = 20 + random() * 12;
            const depth = 20 + random() * 12;
            const height = 12 + random() * 60;

            const offsetX = x + (random() - 0.5) * 8;
            const offsetZ = z + (random() - 0.5) * 8;

            const color = new THREE.Color().setHSL(
                0.08 + random() * 0.08,
                0.07 + random() * 0.12,
                0.35 + random() * 0.25
            );

            const buildingGroup = new THREE.Group();

            const buildingMesh = new THREE.Mesh(
                new THREE.BoxGeometry(
                    width,
                    height,
                    depth
                ),
                new THREE.MeshStandardMaterial({
                    color,
                    roughness: 0.84
                })
            );

            buildingMesh.position.y = height / 2;
            buildingMesh.castShadow = true;
            buildingMesh.receiveShadow = true;

            buildingGroup.add(buildingMesh);

            createBuildingWindows(
                buildingGroup,
                width,
                depth,
                height,
                random
            );

            buildingGroup.position.set(
                offsetX,
                0,
                offsetZ
            );

            scene.add(buildingGroup);

            // Binalar için fizik çarpışması.
            createStaticBox(
                offsetX,
                height / 2,
                offsetZ,
                width,
                height,
                depth
            );
        }
    }
}

function createBuildingWindows(
    group,
    width,
    depth,
    height,
    random
) {
    const floors = Math.min(
        12,
        Math.floor(height / 4)
    );

    for (let floor = 1; floor < floors; floor++) {
        for (const side of [-1, 1]) {
            const windowMesh = new THREE.Mesh(
                new THREE.BoxGeometry(
                    width * 0.65,
                    1.2,
                    0.08
                ),
                new THREE.MeshStandardMaterial({
                    color: random() > 0.3
                        ? 0x28455a
                        : 0xd5b77b,

                    roughness: 0.25,
                    metalness: 0.2,

                    emissive: random() > 0.7
                        ? 0x33220b
                        : 0x000000
                })
            );

            windowMesh.position.set(
                0,
                floor * 3.5,
                side * (depth / 2 + 0.05)
            );

            group.add(windowMesh);
        }
    }
}

// =====================================================
// STREET LIGHTS
// =====================================================

function createStreetLights() {
    const poleMaterial = new THREE.MeshStandardMaterial({
        color: 0x33383c,
        metalness: 0.7,
        roughness: 0.4
    });

    const lampMaterial = new THREE.MeshStandardMaterial({
        color: 0xffe7b0,
        emissive: 0xffd18a,
        emissiveIntensity: 1.5
    });

    for (let i = -400; i <= 400; i += 80) {
        for (const side of [-1, 1]) {
            const pole = new THREE.Mesh(
                new THREE.CylinderGeometry(
                    0.12,
                    0.18,
                    7,
                    10
                ),
                poleMaterial
            );

            pole.position.set(i, 3.5, side * 13);
            pole.castShadow = true;

            scene.add(pole);

            const arm = new THREE.Mesh(
                new THREE.BoxGeometry(2.5, 0.12, 0.12),
                poleMaterial
            );

            arm.position.set(i + 1, 7, side * 13);

            scene.add(arm);

            const lamp = new THREE.Mesh(
                new THREE.BoxGeometry(0.9, 0.15, 0.45),
                lampMaterial
            );

            lamp.position.set(i + 2, 6.9, side * 13);

            scene.add(lamp);
        }
    }
}

// =====================================================
// VEHICLE PHYSICS
// =====================================================

function createVehiclePhysics() {
    vehiclePhysics = new VehiclePhysics(
        physicsWorld,
        RAPIER,
        CONFIG.vehicle
    );
}

// =====================================================
// VEHICLE MODEL
// =====================================================

async function createVehicleModel() {
    vehicleModel = await VehicleModel.load(
        CONFIG.vehicleModel,
        {
            length: 3.6,
            width: 1.9,
            modelForwardAxis: "+Z",
            paintColor: 0xc71925
        }
    );

    scene.add(vehicleModel.root);

    updateVehicleTransform();

    if (UI.vehicleName) {
        UI.vehicleName.textContent = vehicleModel.isExternal
            ? "3D OTOMOBİL"
            : "SPORT COUPE";
    }
}

function updateVehicleTransform() {
    if (!vehicleModel || !vehiclePhysics) return;

    const position = vehiclePhysics.getPosition();
    const rotation = vehiclePhysics.getRotation();

    carPosition.set(
        position.x,
        position.y,
        position.z
    );

    carQuaternion.set(
        rotation.x,
        rotation.y,
        rotation.z,
        rotation.w
    );

    vehicleModel.setPosition(carPosition);
    vehicleModel.setRotation(carQuaternion);

    vehicleModel.updateWheels(
        vehiclePhysics.controller
    );
}

// =====================================================
// PLAYER INPUT
// =====================================================

function setupControls() {
    window.addEventListener("keydown", (event) => {
        STATE.keys[event.code] = true;

        if (
            [
                "ArrowUp",
                "ArrowDown",
                "ArrowLeft",
                "ArrowRight",
                "Space"
            ].includes(event.code)
        ) {
            event.preventDefault();
        }
    });

    window.addEventListener("keyup", (event) => {
        STATE.keys[event.code] = false;
    });

    window.addEventListener("blur", () => {
        STATE.keys = {};

        STATE.mobile.throttle = 0;
        STATE.mobile.steering = 0;
        STATE.mobile.brake = 0;
    });

    setupMobileJoystick();
    setupMobileButtons();
}

function setupMobileJoystick() {
    if (!UI.joystick || !UI.stick) return;

    let pointerId = null;

    UI.joystick.addEventListener("pointerdown", (event) => {
        pointerId = event.pointerId;

        UI.joystick.setPointerCapture(pointerId);

        updateJoystick(event);
    });

    UI.joystick.addEventListener("pointermove", (event) => {
        if (event.pointerId === pointerId) {
            updateJoystick(event);
        }
    });

    function release(event) {
        if (event.pointerId !== pointerId) return;

        pointerId = null;

        STATE.mobile.steering = 0;
        STATE.mobile.throttle = 0;

        UI.stick.style.transform = "translate(0px, 0px)";
    }

    UI.joystick.addEventListener("pointerup", release);
    UI.joystick.addEventListener("pointercancel", release);
}

function updateJoystick(event) {
    const rect = UI.joystick.getBoundingClientRect();

    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;

    let x = event.clientX - centerX;
    let y = event.clientY - centerY;

    const maxDistance = rect.width * 0.32;

    const distance = Math.hypot(x, y);

    if (distance > maxDistance) {
        x = x / distance * maxDistance;
        y = y / distance * maxDistance;
    }

    STATE.mobile.steering = THREE.MathUtils.clamp(
        -x / maxDistance,
        -1,
        1
    );

    STATE.mobile.throttle = THREE.MathUtils.clamp(
        -y / maxDistance,
        -1,
        1
    );

    UI.stick.style.transform = `translate(${x}px, ${y}px)`;
}

function setupMobileButtons() {
    if (UI.mobileRun) {
        const gasDown = (event) => {
            event.preventDefault();
            STATE.mobile.throttle = 1;
        };

        const gasUp = () => {
            STATE.mobile.throttle = 0;
        };

        UI.mobileRun.addEventListener("pointerdown", gasDown);
        UI.mobileRun.addEventListener("pointerup", gasUp);
        UI.mobileRun.addEventListener("pointercancel", gasUp);
        UI.mobileRun.addEventListener("pointerleave", gasUp);
    }

    if (UI.mobileEnter) {
        UI.mobileEnter.textContent = "FREN";

        const brakeDown = (event) => {
            event.preventDefault();
            STATE.mobile.brake = 1;
        };

        const brakeUp = () => {
            STATE.mobile.brake = 0;
        };

        UI.mobileEnter.addEventListener("pointerdown", brakeDown);
        UI.mobileEnter.addEventListener("pointerup", brakeUp);
        UI.mobileEnter.addEventListener("pointercancel", brakeUp);
        UI.mobileEnter.addEventListener("pointerleave", brakeUp);
    }
}

function getVehicleInput() {
    let throttle = 0;
    let steering = 0;
    let brake = 0;

    if (STATE.keys.KeyW || STATE.keys.ArrowUp) {
        throttle = 1;
    }

    if (STATE.keys.KeyS || STATE.keys.ArrowDown) {
        throttle = -1;
    }

    if (STATE.keys.KeyA || STATE.keys.ArrowLeft) {
        steering = 1;
    }

    if (STATE.keys.KeyD || STATE.keys.ArrowRight) {
        steering = -1;
    }

    if (STATE.keys.Space) {
        brake = 1;
    }

    if (STATE.mobile.throttle !== 0) {
        throttle = STATE.mobile.throttle;
    }

    if (STATE.mobile.steering !== 0) {
        steering = STATE.mobile.steering;
    }

    if (STATE.mobile.brake !== 0) {
        brake = STATE.mobile.brake;
    }

    return {
        throttle,
        steering,
        brake
    };
}

// =====================================================
// VEHICLE PHYSICS UPDATE
// =====================================================

function updatePhysics() {
    const input = getVehicleInput();

    vehiclePhysics.setInput({
        throttle: input.throttle,
        steering: input.steering,
        brake: input.brake
    });

    // Önce araç kontrolcüsü güncellenir.
    vehiclePhysics.update(CONFIG.fixedDelta);

    // Ardından Rapier fizik adımı çalıştırılır.
    physicsWorld.step();
}

// =====================================================
// CAMERA SYSTEM
// =====================================================

function updateCamera(delta) {
    if (!vehiclePhysics) return;

    const position = vehiclePhysics.getPosition();
    const rotation = vehiclePhysics.getRotation();

    cameraQuaternion.set(
        rotation.x,
        rotation.y,
        rotation.z,
        rotation.w
    );

    cameraForward
        .set(1, 0, 0)
        .applyQuaternion(cameraQuaternion);

    cameraDesired
        .copy(cameraForward)
        .multiplyScalar(-8);

    cameraDesired.y += 4.2;

    cameraDesired.add(
        new THREE.Vector3(
            position.x,
            position.y,
            position.z
        )
    );

    camera.position.lerp(
        cameraDesired,
        1 - Math.exp(-5 * delta)
    );

    cameraTarget.set(
        position.x + cameraForward.x * 2,
        position.y + 1.1,
        position.z + cameraForward.z * 2
    );

    camera.lookAt(cameraTarget);
}

// =====================================================
// HUD
// =====================================================

function updateHUD() {
    if (!vehiclePhysics) return;

    const speed = Math.round(
        vehiclePhysics.getSpeed()
    );

    if (UI.speed) {
        UI.speed.textContent = String(speed);
    }

    if (UI.district) {
        UI.district.textContent = "GÜNEŞ ŞEHRİ";
    }

    if (UI.clock) {
        const totalMinutes = Math.floor(
            STATE.elapsed * 2
        );

        const hours = String(
            Math.floor(totalMinutes / 60) % 24
        ).padStart(2, "0");

        const minutes = String(
            totalMinutes % 60
        ).padStart(2, "0");

        UI.clock.textContent = `${hours}:${minutes}`;
    }
}

// =====================================================
// INTERFACE
// =====================================================

function setupInterface() {
    if (UI.startBtn) {
        UI.startBtn.addEventListener("click", startGame);
    }

    const settingsButton = document.getElementById("settingsBtn");
    const settingsPanel = document.getElementById("settings");
    const closeSettings = document.getElementById("closeSettings");

    if (settingsButton && settingsPanel) {
        settingsButton.addEventListener("click", () => {
            settingsPanel.style.display = "block";
        });
    }

    if (closeSettings && settingsPanel) {
        closeSettings.addEventListener("click", () => {
            settingsPanel.style.display = "none";
        });
    }

    const shadowsToggle = document.getElementById("shadowsToggle");

    if (shadowsToggle) {
        shadowsToggle.addEventListener("change", () => {
            renderer.shadowMap.enabled = shadowsToggle.checked;
        });
    }

    const quality = document.getElementById("quality");

    if (quality) {
        quality.addEventListener("change", () => {
            const ratios = {
                low: 1,
                medium: 1.5,
                high: 2
            };

            const ratio = ratios[quality.value] ?? 1.5;

            renderer.setPixelRatio(
                Math.min(
                    window.devicePixelRatio || 1,
                    ratio
                )
            );

            renderer.setSize(
                window.innerWidth,
                window.innerHeight
            );
        });
    }
}

function startGame() {
    if (STATE.started) return;

    STATE.started = true;

    if (UI.menu) {
        UI.menu.style.display = "none";
    }

    if (UI.hud) {
        UI.hud.style.display = "block";
    }

    if (UI.mobileControls) {
        UI.mobileControls.style.display = "flex";
    }

    showToast("GÜNEŞ OPEN WORLD'e hoş geldin!");
}

function showToast(message) {
    if (!UI.toast) return;

    UI.toast.textContent = message;
    UI.toast.style.display = "block";

    clearTimeout(showToast.timeout);

    showToast.timeout = setTimeout(() => {
        UI.toast.style.display = "none";
    }, 2500);
}

// =====================================================
// RESIZE
// =====================================================

function setupResize() {
    window.addEventListener("resize", () => {
        if (!camera || !renderer) return;

        camera.aspect = window.innerWidth / window.innerHeight;

        camera.updateProjectionMatrix();

        renderer.setSize(
            window.innerWidth,
            window.innerHeight
        );

        renderer.setPixelRatio(
            Math.min(window.devicePixelRatio || 1, 2)
        );
    });
}

// =====================================================
// MAIN LOOP
// =====================================================

function animate() {
    if (!gameClock || !renderer) return;

    const frameDelta = Math.min(
        gameClock.getDelta(),
        CONFIG.maxFrameDelta
    );

    if (STATE.started) {
        STATE.elapsed += frameDelta;

        STATE.accumulator += frameDelta;

        while (STATE.accumulator >= CONFIG.fixedDelta) {
            updatePhysics();

            STATE.accumulator -= CONFIG.fixedDelta;
        }

        updateVehicleTransform();
        updateCamera(frameDelta);
        updateHUD();
    }

    renderer.render(scene, camera);
}

// =====================================================
// START
// =====================================================

boot();
