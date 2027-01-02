
import * as THREE from "three";
import RAPIER from "rapier";
import { VehiclePhysics } from "./src/physics/VehiclePhysics.js";

const $ = (id) => document.getElementById(id);

const ui = {
    loading: $("loading"),
    loadingText: $("loadingText"),
    loadingProgress: $("loadingProgress"),
    menu: $("menu"),
    startBtn: $("startBtn"),
    hud: $("hud"),
    speed: $("speed"),
    vehicleName: $("vehicleName"),
    district: $("district"),
    clock: $("clock"),
    hint: $("hint"),
    mobileControls: $("mobileControls"),
    joystick: $("joystick"),
    stick: $("stick"),
    mobileRun: $("mobileRun"),
    mobileEnter: $("mobileEnter"),
    toast: $("toast")
};

const GAME = {
    running: false,
    started: false,
    time: 0,
    fixedDelta: 1 / 60,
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
let clock;
let physicsWorld;
let vehiclePhysics;
let car;
let carVisual;
let wheels = [];
let cameraTarget = new THREE.Vector3();
let cameraDesired = new THREE.Vector3();
let sun;
let speedValue = 0;

const materials = {};

async function boot() {
    try {
        setLoading("Grafik motoru hazırlanıyor...", 10);

        await RAPIER.init();

        createScene();
        await createRenderer();

        setLoading("Şehir oluşturuluyor...", 30);
        createEnvironment();

        setLoading("Araç fiziği hazırlanıyor...", 55);
        createPhysics();

        setLoading("Otomobil oluşturuluyor...", 75);
        createCar();

        setLoading("Kontroller hazırlanıyor...", 90);
        setupControls();

        setupUI();
        setupResize();

        clock = new THREE.Clock();

        setLoading("Hazır!", 100);

        setTimeout(() => {
            if (ui.loading) ui.loading.style.display = "none";
            if (ui.menu) ui.menu.style.display = "flex";
        }, 500);

        renderer.setAnimationLoop(animate);

    } catch (error) {
        console.error("GÜNEŞ OPEN WORLD başlatılamadı:", error);
        setLoading("Hata: " + error.message, 0);
    }
}

function setLoading(message, progress) {
    if (ui.loadingText) {
        ui.loadingText.textContent = message;
    }

    if (ui.loadingProgress) {
        ui.loadingProgress.style.width = progress + "%";
    }
}

function createScene() {
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x9dbbd3);
    scene.fog = new THREE.FogExp2(0x9dbbd3, 0.0017);

    camera = new THREE.PerspectiveCamera(
        65,
        window.innerWidth / window.innerHeight,
        0.1,
        1500
    );

    camera.position.set(-9, 5, 0);

    scene.add(new THREE.HemisphereLight(0xdcecff, 0x424b50, 2));

    sun = new THREE.DirectionalLight(0xfff0d8, 3.2);
    sun.position.set(-80, 140, 70);
    sun.castShadow = true;

    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -100;
    sun.shadow.camera.right = 100;
    sun.shadow.camera.top = 100;
    sun.shadow.camera.bottom = -100;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 300;
    sun.shadow.bias = -0.0002;

    scene.add(sun);

    materials.road = new THREE.MeshStandardMaterial({
        color: 0x292d31,
        roughness: 0.92
    });

    materials.sidewalk = new THREE.MeshStandardMaterial({
        color: 0x777b7e,
        roughness: 0.9
    });

    materials.building = new THREE.MeshStandardMaterial({
        color: 0x9b9b98,
        roughness: 0.8
    });

    materials.glass = new THREE.MeshPhysicalMaterial({
        color: 0x142a3c,
        roughness: 0.16,
        metalness: 0.35,
        transparent: true,
        opacity: 0.88
    });

    materials.tire = new THREE.MeshStandardMaterial({
        color: 0x101113,
        roughness: 0.95
    });

    materials.rim = new THREE.MeshStandardMaterial({
        color: 0xb9c2ca,
        metalness: 0.9,
        roughness: 0.22
    });
}

async function createRenderer() {
    renderer = new THREE.WebGPURenderer({
        antialias: true,
        powerPreference: "high-performance"
    });

    renderer.setPixelRatio(
        Math.min(window.devicePixelRatio || 1, 2)
    );

    renderer.setSize(window.innerWidth, window.innerHeight);

    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;

    renderer.outputColorSpace = THREE.SRGBColorSpace;

    const container = $("game") || document.body;
    container.appendChild(renderer.domElement);

    await renderer.init();
}

function createEnvironment() {
    const groundGeometry = new THREE.PlaneGeometry(1200, 1200);
    const groundMaterial = new THREE.MeshStandardMaterial({
        color: 0x526b49,
        roughness: 1
    });

    const ground = new THREE.Mesh(groundGeometry, groundMaterial);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.08;
    ground.receiveShadow = true;
    scene.add(ground);

    createRoads();
    createBuildings();
    createStreetLights();
}

function createRoads() {
    for (let i = -500; i <= 500; i += 100) {
        const horizontal = new THREE.Mesh(
            new THREE.BoxGeometry(1200, 0.12, 18),
            materials.road
        );

        horizontal.position.set(0, 0, i);
        horizontal.receiveShadow = true;
        scene.add(horizontal);

        const vertical = new THREE.Mesh(
            new THREE.BoxGeometry(18, 0.12, 1200),
            materials.road
        );

        vertical.position.set(i, 0, 0);
        vertical.receiveShadow = true;
        scene.add(vertical);

        createRoadMarkings(i);
    }

    for (let i = -500; i <= 500; i += 100) {
        for (let x = -500; x <= 500; x += 10) {
            const line = new THREE.Mesh(
                new THREE.BoxGeometry(5, 0.025, 0.18),
                new THREE.MeshBasicMaterial({ color: 0xe5e1c5 })
            );

            line.position.set(x, 0.075, i);
            scene.add(line);
        }
    }
}

function createRoadMarkings(z) {
    for (let x = -500; x <= 500; x += 18) {
        const line = new THREE.Mesh(
            new THREE.BoxGeometry(8, 0.025, 0.22),
            new THREE.MeshBasicMaterial({ color: 0xe8e2c9 })
        );

        line.position.set(x, 0.075, z);
        scene.add(line);
    }
}

function createBuildings() {
    let seed = 9281;

    function random() {
        seed = (seed * 1664525 + 1013904223) % 4294967296;
        return seed / 4294967296;
    }

    for (let x = -450; x <= 450; x += 100) {
        for (let z = -450; z <= 450; z += 100) {
            if (Math.abs(x) < 45 || Math.abs(z) < 45) continue;

            const width = 24 + random() * 25;
            const depth = 24 + random() * 25;
            const height = 12 + random() * 65;

            const group = new THREE.Group();

            const building = new THREE.Mesh(
                new THREE.BoxGeometry(width, height, depth),
                new THREE.MeshStandardMaterial({
                    color: new THREE.Color().setHSL(
                        0.08 + random() * 0.08,
                        0.08 + random() * 0.12,
                        0.35 + random() * 0.25
                    ),
                    roughness: 0.82
                })
            );

            building.position.y = height / 2;
            building.castShadow = true;
            building.receiveShadow = true;
            group.add(building);

            const roof = new THREE.Mesh(
                new THREE.BoxGeometry(width + 0.5, 0.5, depth + 0.5),
                materials.sidewalk
            );

            roof.position.y = height + 0.2;
            group.add(roof);

            const floors = Math.floor(height / 4);

            for (let floor = 1; floor < floors; floor++) {
                for (let side = -1; side <= 1; side += 2) {
                    const windowMesh = new THREE.Mesh(
                        new THREE.BoxGeometry(
                            width * 0.7,
                            1.2,
                            0.08
                        ),
                        new THREE.MeshStandardMaterial({
                            color: random() > 0.35 ? 0x28455a : 0xd9bd81,
                            metalness: 0.25,
                            roughness: 0.2,
                            emissive: random() > 0.35 ? 0x000000 : 0x33220b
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

            group.position.set(
                x + (random() - 0.5) * 25,
                0,
                z + (random() - 0.5) * 25
            );

            scene.add(group);
        }
    }
}

function createStreetLights() {
    const poleMaterial = new THREE.MeshStandardMaterial({
        color: 0x33383c,
        metalness: 0.7,
        roughness: 0.4
    });

    for (let i = -400; i <= 400; i += 80) {
        for (const side of [-1, 1]) {
            const pole = new THREE.Mesh(
                new THREE.CylinderGeometry(0.12, 0.18, 7, 10),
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
                new THREE.MeshStandardMaterial({
                    color: 0xffe7b0,
                    emissive: 0xffd18a,
                    emissiveIntensity: 1.5
                })
            );

            lamp.position.set(i + 2, 6.9, side * 13);
            scene.add(lamp);
        }
    }
}

function createPhysics() {
    physicsWorld = new RAPIER.World({
        x: 0,
        y: -9.81,
        z: 0
    });

    const groundBody = physicsWorld.createRigidBody(
        RAPIER.RigidBodyDesc.fixed()
    );

    physicsWorld.createCollider(
        RAPIER.ColliderDesc.cuboid(600, 0.1, 600)
            .setFriction(1.1),
        groundBody
    );
}

function createCar() {
    vehiclePhysics = new VehiclePhysics(
        physicsWorld,
        RAPIER,
        {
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
    );

    carVisual = createCarModel();
    scene.add(carVisual);

    car = vehiclePhysics.getBody();

    if (ui.vehicleName) {
        ui.vehicleName.textContent = "SPORT COUPE";
    }
}

function createCarModel() {
    const group = new THREE.Group();

    const bodyMaterial = new THREE.MeshPhysicalMaterial({
        color: 0xc71925,
        metalness: 0.72,
        roughness: 0.23,
        clearcoat: 1,
        clearcoatRoughness: 0.12
    });

    const darkMaterial = new THREE.MeshStandardMaterial({
        color: 0x101419,
        metalness: 0.4,
        roughness: 0.35
    });

    const body = new THREE.Mesh(
        new THREE.BoxGeometry(3.6, 0.65, 1.9),
        bodyMaterial
    );

    body.position.y = 0.85;
    body.castShadow = true;
    group.add(body);

    const hood = new THREE.Mesh(
        new THREE.BoxGeometry(1.15, 0.22, 1.82),
        bodyMaterial
    );

    hood.position.set(1.45, 1.15, 0);
    hood.castShadow = true;
    group.add(hood);

    const trunk = new THREE.Mesh(
        new THREE.BoxGeometry(0.65, 0.2, 1.8),
        bodyMaterial
    );

    trunk.position.set(-1.55, 1.08, 0);
    group.add(trunk);

    const cabin = new THREE.Mesh(
        new THREE.BoxGeometry(1.65, 0.68, 1.55),
        darkMaterial
    );

    cabin.position.set(-0.1, 1.43, 0);
    cabin.castShadow = true;
    group.add(cabin);

    const windshield = new THREE.Mesh(
        new THREE.BoxGeometry(0.08, 0.58, 1.48),
        materials.glass
    );

    windshield.position.set(0.78, 1.46, 0);
    windshield.rotation.z = -0.22;
    group.add(windshield);

    const rearGlass = new THREE.Mesh(
        new THREE.BoxGeometry(0.08, 0.55, 1.45),
        materials.glass
    );

    rearGlass.position.set(-0.95, 1.45, 0);
    rearGlass.rotation.z = 0.22;
    group.add(rearGlass);

    for (const side of [-1, 1]) {
        const sideWindow = new THREE.Mesh(
            new THREE.BoxGeometry(1.25, 0.42, 0.035),
            materials.glass
        );

        sideWindow.position.set(-0.1, 1.48, side * 0.79);
        group.add(sideWindow);

        const mirror = new THREE.Mesh(
            new THREE.BoxGeometry(0.28, 0.14, 0.22),
            bodyMaterial
        );

        mirror.position.set(0.68, 1.35, side * 1.02);
        group.add(mirror);
    }

    const frontBumper = new THREE.Mesh(
        new THREE.BoxGeometry(0.22, 0.25, 1.95),
        darkMaterial
    );

    frontBumper.position.set(1.86, 0.62, 0);
    group.add(frontBumper);

    const rearBumper = new THREE.Mesh(
        new THREE.BoxGeometry(0.22, 0.25, 1.95),
        darkMaterial
    );

    rearBumper.position.set(-1.86, 0.62, 0);
    group.add(rearBumper);

    for (const side of [-1, 1]) {
        const headlight = new THREE.Mesh(
            new THREE.BoxGeometry(0.12, 0.18, 0.48),
            new THREE.MeshStandardMaterial({
                color: 0xffffff,
                emissive: 0xffffff,
                emissiveIntensity: 2.5
            })
        );

        headlight.position.set(1.82, 0.98, side * 0.62);
        group.add(headlight);

        const taillight = new THREE.Mesh(
            new THREE.BoxGeometry(0.1, 0.16, 0.5),
            new THREE.MeshStandardMaterial({
                color: 0xff1515,
                emissive: 0xff0000,
                emissiveIntensity: 1.5
            })
        );

        taillight.position.set(-1.83, 0.92, side * 0.62);
        group.add(taillight);
    }

    wheels = [];

    for (const x of [-1.25, 1.25]) {
        for (const z of [-0.98, 0.98]) {
            const wheelGroup = new THREE.Group();

            const tire = new THREE.Mesh(
                new THREE.CylinderGeometry(0.38, 0.38, 0.24, 32),
                materials.tire
            );

            tire.rotation.x = Math.PI / 2;
            tire.castShadow = true;
            wheelGroup.add(tire);

            const rim = new THREE.Mesh(
                new THREE.CylinderGeometry(0.23, 0.23, 0.255, 24),
                materials.rim
            );

            rim.rotation.x = Math.PI / 2;
            wheelGroup.add(rim);

            const hub = new THREE.Mesh(
                new THREE.CylinderGeometry(0.075, 0.075, 0.27, 16),
                darkMaterial
            );

            hub.rotation.x = Math.PI / 2;
            wheelGroup.add(hub);

            wheelGroup.position.set(x, 0.45, z);
            group.add(wheelGroup);
            wheels.push(wheelGroup);
        }
    }

    return group;
}

function setupControls() {
    window.addEventListener("keydown", (event) => {
        GAME.keys[event.code] = true;

        if (
            ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"]
                .includes(event.code)
        ) {
            event.preventDefault();
        }
    });

    window.addEventListener("keyup", (event) => {
        GAME.keys[event.code] = false;
    });

    window.addEventListener("blur", () => {
        GAME.keys = {};
        GAME.mobile.throttle = 0;
        GAME.mobile.steering = 0;
        GAME.mobile.brake = 0;
    });

    setupMobileControls();
}

function setupMobileControls() {
    if (!ui.joystick || !ui.stick) return;

    let activePointer = null;

    ui.joystick.addEventListener("pointerdown", (event) => {
        activePointer = event.pointerId;
        ui.joystick.setPointerCapture(activePointer);
        updateJoystick(event);
    });

    ui.joystick.addEventListener("pointermove", (event) => {
        if (event.pointerId === activePointer) {
            updateJoystick(event);
        }
    });

    const release = (event) => {
        if (event.pointerId !== activePointer) return;

        activePointer = null;
        GAME.mobile.steering = 0;
        GAME.mobile.throttle = 0;

        ui.stick.style.transform = "translate(0px, 0px)";
    };

    ui.joystick.addEventListener("pointerup", release);
    ui.joystick.addEventListener("pointercancel", release);

    if (ui.mobileRun) {
        ui.mobileRun.addEventListener("pointerdown", () => {
            GAME.mobile.throttle = 1;
        });

        ui.mobileRun.addEventListener("pointerup", () => {
            GAME.mobile.throttle = 0;
        });

        ui.mobileRun.addEventListener("pointerleave", () => {
            GAME.mobile.throttle = 0;
        });
    }

    if (ui.mobileEnter) {
        ui.mobileEnter.addEventListener("pointerdown", () => {
            GAME.mobile.brake = 1;
        });

        ui.mobileEnter.addEventListener("pointerup", () => {
            GAME.mobile.brake = 0;
        });

        ui.mobileEnter.addEventListener("pointerleave", () => {
            GAME.mobile.brake = 0;
        });
    }
}

function updateJoystick(event) {
    const rect = ui.joystick.getBoundingClientRect();

    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;

    let x = event.clientX - centerX;
    let y = event.clientY - centerY;

    const max = rect.width * 0.32;
    const distance = Math.sqrt(x * x + y * y);

    if (distance > max) {
        x = (x / distance) * max;
        y = (y / distance) * max;
    }

    GAME.mobile.steering = THREE.MathUtils.clamp(x / max, -1, 1);
    GAME.mobile.throttle = THREE.MathUtils.clamp(-y / max, -1, 1);

    ui.stick.style.transform = `translate(${x}px, ${y}px)`;
}

function getVehicleInput() {
    let throttle = 0;
    let steering = 0;
    let brake = 0;

    if (GAME.keys.KeyW || GAME.keys.ArrowUp) throttle = 1;
    if (GAME.keys.KeyS || GAME.keys.ArrowDown) throttle = -1;

    if (GAME.keys.KeyA || GAME.keys.ArrowLeft) steering = 1;
    if (GAME.keys.KeyD || GAME.keys.ArrowRight) steering = -1;

    if (GAME.keys.Space) brake = 1;

    if (GAME.mobile.throttle !== 0) {
        throttle = GAME.mobile.throttle;
    }

    if (GAME.mobile.steering !== 0) {
        steering = GAME.mobile.steering;
    }

    if (GAME.mobile.brake !== 0) {
        brake = GAME.mobile.brake;
    }

    return { throttle, steering, brake };
}

function setupUI() {
    if (ui.startBtn) {
        ui.startBtn.addEventListener("click", startGame);
    }

    const settingsButton = $("settingsBtn");
    const settingsPanel = $("settings");
    const closeSettings = $("closeSettings");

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
}

function startGame() {
    GAME.started = true;
    GAME.running = true;

    if (ui.menu) ui.menu.style.display = "none";
    if (ui.hud) ui.hud.style.display = "block";
    if (ui.mobileControls) {
        ui.mobileControls.style.display = "flex";
    }

    showToast("GÜNEŞ OPEN WORLD'e hoş geldin!");
}

function showToast(message) {
    if (!ui.toast) return;

    ui.toast.textContent = message;
    ui.toast.style.display = "block";

    clearTimeout(showToast.timeout);

    showToast.timeout = setTimeout(() => {
        ui.toast.style.display = "none";
    }, 2500);
}

function updatePhysics(delta) {
    const input = getVehicleInput();

    vehiclePhysics.setInput({
        throttle: input.throttle,
        steering: input.steering,
        brake: input.brake
    });

    // Araç kontrolcüsü fizik adımından önce güncellenir.
    vehiclePhysics.update(delta);

    physicsWorld.step();
}

function updateCarVisual() {
    const position = vehiclePhysics.getPosition();
    const rotation = vehiclePhysics.getRotation();

    carVisual.position.set(position.x, position.y, position.z);

    carVisual.quaternion.set(
        rotation.x,
        rotation.y,
        rotation.z,
        rotation.w
    );

    speedValue = vehiclePhysics.getSpeed();

    if (ui.speed) {
        ui.speed.textContent = Math.round(speedValue);
    }

    for (let i = 0; i < wheels.length; i++) {
        const wheelRotation = vehiclePhysics.controller.wheelRotation(i);
        const steering = i < 2
            ? vehiclePhysics.controller.wheelSteering(i)
            : 0;

        wheels[i].rotation.y = steering;
        wheels[i].rotation.x = wheelRotation;
    }
}

function updateCamera(delta) {
    const position = vehiclePhysics.getPosition();
    const rotation = vehiclePhysics.getRotation();

    const quaternion = new THREE.Quaternion(
        rotation.x,
        rotation.y,
        rotation.z,
        rotation.w
    );

    const forward = new THREE.Vector3(1, 0, 0)
        .applyQuaternion(quaternion);

    const up = new THREE.Vector3(0, 1, 0);

    cameraDesired.set(
        position.x - forward.x * 8,
        position.y + 4.2,
        position.z - forward.z * 8
    );

    camera.position.lerp(
        cameraDesired,
        1 - Math.exp(-5 * delta)
    );

    cameraTarget.set(
        position.x + forward.x * 2,
        position.y + 1.1,
        position.z + forward.z * 2
    );

    camera.lookAt(cameraTarget);
}

function updateHUD() {
    if (ui.clock) {
        const totalMinutes = Math.floor(GAME.time / 2);
        const hours = String(Math.floor(totalMinutes / 60) % 24).padStart(2, "0");
        const minutes = String(totalMinutes % 60).padStart(2, "0");

        ui.clock.textContent = `${hours}:${minutes}`;
    }

    if (ui.district) {
        ui.district.textContent = "GÜNEŞ ŞEHRİ";
    }
}

function animate() {
    const delta = Math.min(clock.getDelta(), 0.05);

    if (GAME.running) {
        GAME.time += delta;

        GAME.accumulator += delta;

        while (GAME.accumulator >= GAME.fixedDelta) {
            updatePhysics(GAME.fixedDelta);
            GAME.accumulator -= GAME.fixedDelta;
        }

        updateCarVisual();
        updateCamera(delta);
        updateHUD();
    }

    renderer.render(scene, camera);
}

function setupResize() {
    window.addEventListener("resize", () => {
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

boot();
