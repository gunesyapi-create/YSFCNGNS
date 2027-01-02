
import * as THREE from "three";

// ============================================================
// GÜNEŞ OPEN WORLD
// VEHICLE DAMAGE SYSTEM
// BUILD 0.3.0
// MESH DEFORMATION / MECHANICAL DAMAGE
// ============================================================

export class VehicleDamage {

    constructor(vehicleRoot, options = {}) {

        if (!vehicleRoot?.isObject3D) {
            throw new Error("Geçerli araç modeli gerekli.");
        }

        this.vehicle = vehicleRoot;

        this.options = {
            maximumHealth: 100,
            deformationRadius: 0.75,
            deformationMultiplier: 0.025,
            componentDamageMultiplier: 1,
            detachmentThreshold: 75,
            gravity: 9.81,
            ...options
        };

        this.health = 100;
        this.bodyHealth = 100;
        this.engineHealth = 100;
        this.transmissionHealth = 100;

        this.wheelHealth = [100, 100, 100, 100];

        this.damageLevel = 0;

        this.meshRecords = new Map();
        this.components = new Map();
        this.debris = [];

        this.destroyed = false;

        this.initialize();

    }

    // ========================================================
    // INITIALIZATION
    // ========================================================

    initialize() {

        this.vehicle.traverse((object) => {

            if (!object.isMesh) return;

            const geometry = object.geometry.clone();

            object.geometry = geometry;

            const position = geometry.attributes.position;

            const originalPositions = new Float32Array(
                position.array
            );

            this.meshRecords.set(object.uuid, {
                mesh: object,
                geometry,
                originalPositions,
                damagedVertices: new Float32Array(
                    position.count
                )
            });

            this.components.set(object.uuid, {
                name: object.name || "UNKNOWN_PART",
                mesh: object,
                health: 100,
                detached: false,
                type: this.detectComponentType(object.name)
            });

        });

    }

    // ========================================================
    // COMPONENT TYPE
    // ========================================================

    detectComponentType(name = "") {

        const value = name.toLowerCase();

        if (
            value.includes("hood") ||
            value.includes("door") ||
            value.includes("bumper") ||
            value.includes("fender") ||
            value.includes("body")
        ) {
            return "BODY";
        }

        if (
            value.includes("wheel") ||
            value.includes("tire") ||
            value.includes("rim")
        ) {
            return "WHEEL";
        }

        if (
            value.includes("glass") ||
            value.includes("window")
        ) {
            return "GLASS";
        }

        if (
            value.includes("light") ||
            value.includes("mirror")
        ) {
            return "ELECTRICAL";
        }

        return "GENERAL";

    }

    // ========================================================
    // REGISTER COMPONENT
    // ========================================================

    registerComponent(mesh, type = "BODY") {

        if (!mesh?.isMesh) {
            throw new Error("Geçerli Mesh gerekli.");
        }

        if (!this.meshRecords.has(mesh.uuid)) {

            const geometry = mesh.geometry.clone();

            mesh.geometry = geometry;

            const position = geometry.attributes.position;

            this.meshRecords.set(mesh.uuid, {
                mesh,
                geometry,
                originalPositions: new Float32Array(
                    position.array
                ),
                damagedVertices: new Float32Array(
                    position.count
                )
            });

        }

        this.components.set(mesh.uuid, {
            name: mesh.name || "CUSTOM_COMPONENT",
            mesh,
            health: 100,
            detached: false,
            type
        });

    }

    // ========================================================
    // LOCAL MESH DEFORMATION
    // ========================================================

    deformMesh(mesh, localPoint, localNormal, strength) {

        const record = this.meshRecords.get(mesh.uuid);

        if (!record || !mesh.geometry.attributes.position) {
            return;
        }

        const position = record.geometry.attributes.position;

        const point = new THREE.Vector3(
            localPoint.x,
            localPoint.y,
            localPoint.z
        );

        const normal = new THREE.Vector3(
            localNormal.x,
            localNormal.y,
            localNormal.z
        ).normalize();

        const radius = this.options.deformationRadius;

        const positions = record.originalPositions;

        for (let i = 0; i < position.count; i++) {

            const offset = i * 3;

            const original = new THREE.Vector3(
                positions[offset],
                positions[offset + 1],
                positions[offset + 2]
            );

            const distance = original.distanceTo(point);

            if (distance > radius * 2.5) continue;

            const influence = Math.exp(
                -(distance * distance) /
                (radius * radius)
            );

            const displacement =
                influence *
                strength *
                this.options.deformationMultiplier;

            original.addScaledVector(
                normal,
                -displacement
            );

            position.setXYZ(
                i,
                original.x,
                original.y,
                original.z
            );

        }

        position.needsUpdate = true;

        record.geometry.computeVertexNormals();
        record.geometry.computeBoundingBox();
        record.geometry.computeBoundingSphere();

    }

    // ========================================================
    // IMPACT DAMAGE
    // ========================================================

    applyImpact(options = {}) {

        if (this.destroyed) return null;

        const {
            mesh = null,
            point = new THREE.Vector3(),
            normal = new THREE.Vector3(0, 0, 1),
            impulse = 0,
            relativeSpeed = 0,
            componentType = "BODY"
        } = options;

        const impactPower = Math.max(
            Math.abs(impulse),
            Math.abs(relativeSpeed) * 0.75
        );

        if (impactPower < 3) {
            return null;
        }

        const damage = Math.min(
            30,
            impactPower * 0.7 *
            this.options.componentDamageMultiplier
        );

        this.health = Math.max(
            0,
            this.health - damage * 0.35
        );

        const component = mesh
            ? this.components.get(mesh.uuid)
            : null;

        if (component) {

            component.health = Math.max(
                0,
                component.health - damage
            );

            if (
                component.type === "BODY" ||
                component.type === "GENERAL"
            ) {

                this.bodyHealth = Math.max(
                    0,
                    this.bodyHealth - damage * 0.6
                );

            }

            if (component.type === "WHEEL") {

                const wheelIndex = this.getWheelIndex(mesh);

                if (wheelIndex !== -1) {

                    this.wheelHealth[wheelIndex] = Math.max(
                        0,
                        this.wheelHealth[wheelIndex] - damage
                    );

                }

            }

            if (
                component.type === "GLASS" &&
                component.health <= 25
            ) {

                component.mesh.material = new THREE.MeshBasicMaterial({
                    color: 0x53616a,
                    wireframe: true,
                    transparent: true,
                    opacity: 0.5
                });

            }

            if (
                component.health <=
                100 - this.options.detachmentThreshold
            ) {

                this.detachComponent(mesh);

            }

        }

        if (
            mesh &&
            this.meshRecords.has(mesh.uuid) &&
            componentType === "BODY"
        ) {

            this.deformMesh(
                mesh,
                point,
                normal,
                impactPower
            );

        }

        this.damageLevel =
            100 - this.health;

        const result = {
            impactPower,
            damage,
            health: this.health,
            bodyHealth: this.bodyHealth,
            engineHealth: this.engineHealth,
            transmissionHealth: this.transmissionHealth,
            damageLevel: this.damageLevel
        };

        console.info(
            "VEHICLE DAMAGE:",
            result
        );

        return result;

    }

    // ========================================================
    // WHEEL INDEX
    // ========================================================

    getWheelIndex(mesh) {

        const name = mesh.name.toLowerCase();

        const wheelNames = [
            ["front_left", "wheel_fl", "wheel_0"],
            ["front_right", "wheel_fr", "wheel_1"],
            ["rear_left", "wheel_rl", "wheel_2"],
            ["rear_right", "wheel_rr", "wheel_3"]
        ];

        for (let i = 0; i < wheelNames.length; i++) {

            if (
                wheelNames[i].some((entry) =>
                    name.includes(entry)
                )
            ) {
                return i;
            }

        }

        return -1;

    }

    // ========================================================
    // MECHANICAL DAMAGE
    // ========================================================

    applyMechanicalDamage(type, amount) {

        if (this.destroyed) return;

        const damage = Math.max(
            0,
            Number(amount) || 0
        );

        switch (type.toUpperCase()) {

            case "ENGINE":

                this.engineHealth = Math.max(
                    0,
                    this.engineHealth - damage
                );

                break;

            case "TRANSMISSION":

                this.transmissionHealth = Math.max(
                    0,
                    this.transmissionHealth - damage
                );

                break;

            case "BODY":

                this.bodyHealth = Math.max(
                    0,
                    this.bodyHealth - damage
                );

                break;

            case "WHEEL":

                this.wheelHealth = this.wheelHealth.map(
                    (health) => Math.max(0, health - damage)
                );

                break;

            default:

                throw new Error(
                    "Bilinmeyen mekanik hasar türü: " + type
                );

        }

    }

    // ========================================================
    // ENGINE PERFORMANCE
    // ========================================================

    getEngineMultiplier() {

        return 0.3 + 0.7 * (
            this.engineHealth / 100
        );

    }

    // ========================================================
    // TRANSMISSION PERFORMANCE
    // ========================================================

    getTransmissionMultiplier() {

        return 0.4 + 0.6 * (
            this.transmissionHealth / 100
        );

    }

    // ========================================================
    // WHEEL GRIP
    // ========================================================

    getWheelGrip(index) {

        if (
            index < 0 ||
            index >= this.wheelHealth.length
        ) {
            return 1;
        }

        return 0.25 + 0.75 * (
            this.wheelHealth[index] / 100
        );

    }

    // ========================================================
    // COMPONENT DETACHMENT
    // ========================================================

    detachComponent(mesh) {

        const component = mesh
            ? this.components.get(mesh.uuid)
            : null;

        if (
            !component ||
            component.detached ||
            !mesh.parent
        ) {
            return false;
        }

        if (component.type === "BODY") {
            return false;
        }

        const parent = mesh.parent;

        const worldPosition = new THREE.Vector3();

        const worldQuaternion = new THREE.Quaternion();

        mesh.getWorldPosition(worldPosition);

        mesh.getWorldQuaternion(worldQuaternion);

        parent.remove(mesh);

        const debrisGroup = new THREE.Group();

        debrisGroup.position.copy(worldPosition);

        debrisGroup.quaternion.copy(worldQuaternion);

        debrisGroup.add(mesh);

        mesh.position.set(0, 0, 0);

        mesh.quaternion.identity();

        const debrisScene =
            this.options.debrisScene ||
            this.vehicle.parent;

        if (!debrisScene) {
            parent.add(mesh);
            return false;
        }

        debrisScene.add(debrisGroup);

        component.detached = true;

        mesh.castShadow = true;

        this.debris.push({
            group: debrisGroup,
            velocity: new THREE.Vector3(
                (Math.random() - 0.5) * 4,
                2 + Math.random() * 3,
                (Math.random() - 0.5) * 4
            ),
            angularVelocity: new THREE.Vector3(
                Math.random() * 4,
                Math.random() * 4,
                Math.random() * 4
            ),
            lifetime: 8
        });

        return true;

    }

    // ========================================================
    // DEBRIS SIMULATION
    // ========================================================

    update(delta) {

        if (this.destroyed) return;

        const dt = Math.min(delta, 0.05);

        for (let i = this.debris.length - 1; i >= 0; i--) {

            const item = this.debris[i];

            item.lifetime -= dt;

            item.velocity.y -=
                this.options.gravity * dt;

            item.group.position.addScaledVector(
                item.velocity,
                dt
            );

            item.group.rotation.x +=
                item.angularVelocity.x * dt;

            item.group.rotation.y +=
                item.angularVelocity.y * dt;

            item.group.rotation.z +=
                item.angularVelocity.z * dt;

            if (item.group.position.y < 0.15) {

                item.group.position.y = 0.15;

                item.velocity.y *= -0.18;

                item.velocity.x *= 0.7;

                item.velocity.z *= 0.7;

            }

            if (item.lifetime <= 0) {

                if (item.group.parent) {
                    item.group.parent.remove(item.group);
                }

                this.debris.splice(i, 1);

            }

        }

    }

    // ========================================================
    // RESTORE VEHICLE
    // ========================================================

    repair() {

        if (this.destroyed) return;

        this.health = 100;
        this.bodyHealth = 100;
        this.engineHealth = 100;
        this.transmissionHealth = 100;

        this.wheelHealth = [100, 100, 100, 100];

        this.damageLevel = 0;

        for (const component of this.components.values()) {

            component.health = 100;

        }

        for (const [uuid, record] of this.meshRecords) {

            const attribute =
                record.geometry.attributes.position;

            attribute.array.set(
                record.originalPositions
            );

            attribute.needsUpdate = true;

            record.geometry.computeVertexNormals();

            record.geometry.computeBoundingSphere();

        }

        this.damageDents = [];

        console.info("VEHICLE REPAIRED");

    }

    // ========================================================
    // DAMAGE REPORT
    // ========================================================

    getReport() {

        return {

            health: this.health,

            bodyHealth: this.bodyHealth,

            engineHealth: this.engineHealth,

            transmissionHealth: this.transmissionHealth,

            wheelHealth: [...this.wheelHealth],

            damageLevel: this.damageLevel,

            detachedParts: [...this.components.values()]
                .filter((component) => component.detached)
                .map((component) => component.name),

            activeDebris: this.debris.length

        };

    }

    // ========================================================
    // DISPOSAL
    // ========================================================

    dispose() {

        if (this.destroyed) return;

        for (const item of this.debris) {

            if (item.group.parent) {
                item.group.parent.remove(item.group);
            }

        }

        for (const record of this.meshRecords.values()) {

            record.geometry.dispose();

        }

        this.meshRecords.clear();

        this.components.clear();

        this.debris.length = 0;

        this.destroyed = true;

        console.info(
            "VEHICLE DAMAGE SYSTEM DISPOSED"
        );

    }

}

// ============================================================
// END OF VEHICLE DAMAGE SYSTEM
// ============================================================
