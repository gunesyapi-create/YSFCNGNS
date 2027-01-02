
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

export class VehicleModel {
    constructor(root, wheels = [], isExternal = false) {
        this.root = root;
        this.wheels = wheels;
        this.isExternal = isExternal;
        this.disposed = false;
    }

    static async load(path = "./assets/vehicles/car.glb", options = {}) {
        const settings = {
            length: 3.8,
            width: 1.9,
            modelForwardAxis: "+Z",
            paintColor: 0xc71925,
            ...options
        };

        try {
            const loader = new GLTFLoader();
            const gltf = await loader.loadAsync(path);

            const root = new THREE.Group();
            const model = gltf.scene;

            const bounds = new THREE.Box3().setFromObject(model);
            const size = bounds.getSize(new THREE.Vector3());
            const center = bounds.getCenter(new THREE.Vector3());

            if (size.x <= 0 || size.y <= 0 || size.z <= 0) {
                throw new Error("Araç modelinin boyutları geçersiz.");
            }

            const scale = settings.length / Math.max(size.x, size.z);

            model.scale.setScalar(scale);

            model.position.set(
                -center.x * scale,
                -bounds.min.y * scale,
                -center.z * scale
            );

            if (settings.modelForwardAxis === "+Z") {
                model.rotation.y = Math.PI / 2;
            } else if (settings.modelForwardAxis === "-Z") {
                model.rotation.y = -Math.PI / 2;
            } else if (settings.modelForwardAxis === "-X") {
                model.rotation.y = Math.PI;
            }

            root.add(model);
            root.updateMatrixWorld(true);

            const wheelCandidates = [];

            model.traverse((object) => {
                if (!object.isMesh) return;

                object.castShadow = true;
                object.receiveShadow = true;

                if (/wheel|tire|tyre|jant|teker/i.test(object.name)) {
                    const worldPosition = new THREE.Vector3();

                    object.getWorldPosition(worldPosition);
                    root.worldToLocal(worldPosition);

                    wheelCandidates.push({
                        object,
                        x: worldPosition.x,
                        z: worldPosition.z
                    });
                }
            });

            // Ön tekerlekleri önce sıralar.
            wheelCandidates.sort((a, b) => {
                if (Math.abs(b.x - a.x) > 0.05) {
                    return b.x - a.x;
                }

                return b.z - a.z;
            });

            const wheels = wheelCandidates
                .slice(0, 4)
                .map((item) => item.object);

            return new VehicleModel(root, wheels, true);

        } catch (error) {
            console.warn(
                "Gerçek araç modeli yüklenemedi. Prosedürel model oluşturuluyor:",
                error
            );

            return VehicleModel.createFallback(settings);
        }
    }

    static createFallback(options = {}) {
        const settings = {
            paintColor: 0xc71925,
            ...options
        };

        const root = new THREE.Group();

        const paint = new THREE.MeshPhysicalMaterial({
            color: settings.paintColor,
            metalness: 0.72,
            roughness: 0.22,
            clearcoat: 1,
            clearcoatRoughness: 0.12
        });

        const glass = new THREE.MeshPhysicalMaterial({
            color: 0x172c40,
            roughness: 0.16,
            metalness: 0.3,
            transparent: true,
            opacity: 0.9
        });

        const dark = new THREE.MeshStandardMaterial({
            color: 0x11171c,
            roughness: 0.35,
            metalness: 0.35
        });

        const rubber = new THREE.MeshStandardMaterial({
            color: 0x101113,
            roughness: 0.95
        });

        const rim = new THREE.MeshStandardMaterial({
            color: 0xb9c2ca,
            metalness: 0.9,
            roughness: 0.22
        });

        function addMesh(geometry, material, position, parent = root) {
            const mesh = new THREE.Mesh(geometry, material);

            mesh.position.set(
                position.x,
                position.y,
                position.z
            );

            mesh.castShadow = true;
            mesh.receiveShadow = true;

            parent.add(mesh);

            return mesh;
        }

        // Ana kaporta
        addMesh(
            new THREE.BoxGeometry(3.6, 0.65, 1.9),
            paint,
            { x: 0, y: 0, z: 0 }
        );

        // Ön kaput
        addMesh(
            new THREE.BoxGeometry(1.15, 0.2, 1.84),
            paint,
            { x: 1.28, y: 0.39, z: 0 }
        );

        // Bagaj
        addMesh(
            new THREE.BoxGeometry(0.7, 0.18, 1.82),
            paint,
            { x: -1.48, y: 0.35, z: 0 }
        );

        // Kabin
        addMesh(
            new THREE.BoxGeometry(1.7, 0.65, 1.52),
            glass,
            { x: -0.12, y: 0.62, z: 0 }
        );

        // Tavan
        addMesh(
            new THREE.BoxGeometry(1.38, 0.12, 1.5),
            paint,
            { x: -0.1, y: 1, z: 0 }
        );

        // Ön cam ve arka cam
        const windshield = addMesh(
            new THREE.BoxGeometry(0.08, 0.55, 1.47),
            glass,
            { x: 0.8, y: 0.6, z: 0 }
        );

        windshield.rotation.z = -0.3;

        const rearGlass = addMesh(
            new THREE.BoxGeometry(0.08, 0.5, 1.45),
            glass,
            { x: -1.05, y: 0.6, z: 0 }
        );

        rearGlass.rotation.z = 0.3;

        // Aynalar
        for (const side of [-1, 1]) {
            addMesh(
                new THREE.BoxGeometry(0.25, 0.13, 0.22),
                paint,
                { x: 0.65, y: 0.43, z: side * 1.02 }
            );

            // Farlar
            addMesh(
                new THREE.BoxGeometry(0.1, 0.15, 0.48),
                new THREE.MeshStandardMaterial({
                    color: 0xffffff,
                    emissive: 0xffffff,
                    emissiveIntensity: 2
                }),
                { x: 1.82, y: 0.08, z: side * 0.62 }
            );

            // Stop lambaları
            addMesh(
                new THREE.BoxGeometry(0.1, 0.15, 0.48),
                new THREE.MeshStandardMaterial({
                    color: 0xff1515,
                    emissive: 0xff0000,
                    emissiveIntensity: 1.5
                }),
                { x: -1.82, y: 0.08, z: side * 0.62 }
            );
        }

        // Tamponlar
        addMesh(
            new THREE.BoxGeometry(0.2, 0.23, 1.95),
            dark,
            { x: 1.85, y: -0.22, z: 0 }
        );

        addMesh(
            new THREE.BoxGeometry(0.2, 0.23, 1.95),
            dark,
            { x: -1.85, y: -0.22, z: 0 }
        );

        const wheels = [];

        // Dört tekerlek ve jant
        for (const x of [1.3, -1.3]) {
            for (const z of [0.97, -0.97]) {
                const wheel = new THREE.Group();

                addMesh(
                    new THREE.CylinderGeometry(0.38, 0.38, 0.24, 32),
                    rubber,
                    { x: 0, y: 0, z: 0 },
                    wheel
                ).rotation.x = Math.PI / 2;

                addMesh(
                    new THREE.CylinderGeometry(0.23, 0.23, 0.255, 24),
                    rim,
                    { x: 0, y: 0, z: 0 },
                    wheel
                ).rotation.x = Math.PI / 2;

                addMesh(
                    new THREE.CylinderGeometry(0.075, 0.075, 0.27, 16),
                    dark,
                    { x: 0, y: 0, z: 0 },
                    wheel
                ).rotation.x = Math.PI / 2;

                wheel.position.set(x, -0.38, z);
                root.add(wheel);
                wheels.push(wheel);
            }
        }

        return new VehicleModel(root, wheels, false);
    }

    updateWheels(controller) {
        if (!controller || this.disposed) return;

        const count = Math.min(
            this.wheels.length,
            controller.numWheels(),
            4
        );

        for (let i = 0; i < count; i++) {
            const wheel = this.wheels[i];

            const steering = controller.wheelSteering(i);
            const rotation = controller.wheelRotation(i);

            if (!this.isExternal) {
                const point = controller.wheelChassisConnectionPointCs(i);
                const suspension = controller.wheelSuspensionLength(i);

                wheel.position.set(
                    point.x,
                    point.y - suspension + 0.38,
                    point.z
                );

                wheel.rotation.order = "YXZ";
                wheel.rotation.y = steering;
                wheel.rotation.z = rotation;
            } else {
                wheel.rotation.z = rotation;

                if (i < 2) {
                    wheel.rotation.y = steering;
                }
            }
        }
    }

    setPosition(position) {
        this.root.position.copy(position);
    }

    setRotation(rotation) {
        this.root.quaternion.copy(rotation);
    }

    dispose() {
        if (this.disposed) return;

        this.root.traverse((object) => {
            if (!object.isMesh) return;

            object.geometry.dispose();

            if (Array.isArray(object.material)) {
                object.material.forEach((material) => material.dispose());
            } else {
                object.material?.dispose();
            }
        });

        this.root.removeFromParent();
        this.wheels.length = 0;
        this.disposed = true;
    }
}
