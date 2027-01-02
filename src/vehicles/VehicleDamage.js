
import * as THREE from "three";

// ============================================================
// GÜNEŞ OPEN WORLD
// ADVANCED VEHICLE DAMAGE SYSTEM
// BUILD 0.3.0
//
// COLLISION DAMAGE
// MESH DEFORMATION
// MECHANICAL DAMAGE
// COMPONENT DAMAGE
// DETACHABLE PARTS
// DEBRIS SIMULATION
// ============================================================

export class VehicleDamage {

    constructor(vehicleRoot, options = {}) {

        if (!vehicleRoot?.isObject3D) {
            throw new Error("Geçerli araç modeli gerekli.");
        }

        this.vehicleRoot = vehicleRoot;

        this.scene =
            options.scene ||
            vehicleRoot.parent ||
            null;

        this.options = {
            maximumHealth: 100,
            minimumImpactSpeed: 3,
            damageMultiplier: 0.8,
            maximumImpactDamage: 30,
            deformationRadius: 0.65,
            maximumDentDepth: 0.14,
            detachmentThreshold: 15,
            gravity: 9.81,
            debrisLifetime: 8,
            maximumDebris: 30,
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

        this.disposed = false;

        this.debrisRoot = new THREE.Group();
        this.debrisRoot.name = "GUNES_VEHICLE_DEBRIS";

        if (this.scene) {
            this.scene.add(this.debrisRoot);
        }

        this.initialize();

    }

    // ========================================================
    // INITIALIZATION
    // ========================================================

    initialize() {

        this.vehicleRoot.traverse((object) => {

            if (!object.isMesh) return;

            this.registerComponent(object, {
                type: this.detectComponentType(object.name),
                detachable: false
            });

        });

        console.info(
            "GÜNEŞ VEHICLE DAMAGE INITIALIZED",
            this.getReport()
        );

    }

    // ========================================================
    // COMPONENT CLASSIFICATION
    // ========================================================

    detectComponentType(name = "") {

        const value = name.toLowerCase();

        if (
            value.includes("wheel") ||
            value.includes("tire") ||
            value.includes("rim")
        ) {
            return "WHEEL";
        }

        if (
            value.includes("glass") ||
            value.includes("window") ||
            value.includes("windshield")
        ) {
            return "GLASS";
        }

        if (
            value.includes("headlight") ||
            value.includes("taillight") ||
            value.includes("mirror")
        ) {
            return "LIGHT";
        }

        if (
            value.includes("engine") ||
            value.includes("motor")
        ) {
            return "ENGINE";
        }

        if (
            value.includes("transmission") ||
            value.includes("gearbox")
        ) {
            return "TRANSMISSION";
        }

        return "BODY";

    }

    // ========================================================
    // COMPONENT REGISTRATION
    // ========================================================

    registerComponent(mesh, options = {}) {

        this.checkDisposed();

        if (!mesh?.isMesh) {
            throw new Error("Geçerli THREE.Mesh gerekli.");
        }

        if (this.components.has(mesh.uuid)) {
            return this.components.get(mesh.uuid);
        }

        const originalGeometry = mesh.geometry;

        const geometry = originalGeometry.clone();

        mesh.geometry = geometry;

        const position = geometry.attributes.position;

        if (!position) {
            mesh.geometry = originalGeometry;
            geometry.dispose();

            throw new Error(
                "Mesh position attribute içermiyor."
            );
        }

        const record = {

            mesh,

            originalGeometry,

            geometry,

            originalPositions: new Float32Array(
                position.array
            ),

            dents: [],

            originalParent: mesh.parent,

            originalPosition: mesh.position.clone(),

            originalQuaternion: mesh.quaternion.clone(),

            originalScale: mesh.scale.clone(),

            originalMaterials: Array.isArray(mesh.material)
                ? mesh.material.map((material) => material.clone())
                : mesh.material.clone()

        };

        this.meshRecords.set(mesh.uuid, record);

        const component = {

            id: mesh.uuid,

            name: options.name || mesh.name || "UNKNOWN_COMPONENT",

            mesh,

            type: options.type ||
                this.detectComponentType(mesh.name),

            health: 100,

            detachable: options.detachable ?? false,

            detached: false,

            originalParent: mesh.parent

        };

        this.components.set(mesh.uuid, component);

        return component;

    }

    // ========================================================
    // CUSTOM COMPONENT REGISTRATION
    // ========================================================

    registerDetachablePart(mesh, options = {}) {

        return this.registerComponent(mesh, {
            ...options,
            detachable: true
        });

    }

    // ========================================================
    // COLLISION DAMAGE
    // ========================================================

    applyImpact(options = {}) {

        this.checkDisposed();

        const {
            mesh = null,
            localPoint = null,
            localNormal = null,
            worldPoint = null,
            worldNormal = null,
            relativeSpeed = 0,
            impulse = 0,
            mass = 1300
        } = options;

        const speed = Math.max(
            0,
            Math.abs(relativeSpeed),
            Math.abs(impulse) / Math.max(mass, 1)
        );

        if (speed < this.options.minimumImpactSpeed) {
            return null;
        }

        const damage = Math.min(
            this.options.maximumImpactDamage,
            (speed - this.options.minimumImpactSpeed) *
            this.options.damageMultiplier
        );

        if (damage <= 0) return null;

        this.health = Math.max(
            0,
            this.health - damage * 0.35
        );

        let component = null;

        if (mesh) {

            component = this.components.get(mesh.uuid);

        }

        let point = localPoint;
        let normal = localNormal;

        if (
            mesh &&
            worldPoint &&
            worldNormal
        ) {

            mesh.updateWorldMatrix(true, false);

            point = mesh.worldToLocal(
                worldPoint.clone()
            );

            const normalMatrix = new THREE.Matrix3()
                .setFromMatrix4(mesh.matrixWorld)
                .transpose();

            normal = worldNormal.clone()
                .applyMatrix3(normalMatrix)
                .normalize();

        }

        if (component) {

            component.health = Math.max(
                0,
                component.health - damage
            );

            this.applyComponentDamage(
                component,
                damage
            );

        }

        if (
            mesh &&
            point &&
            normal &&
            component?.type === "BODY"
        ) {

            this.deformMesh(
                mesh,
                point,
                normal,
                damage
            );

        }

        if (component?.detachable) {

            if (
                component.health <=
                this.options.detachmentThreshold
            ) {

                this.detachComponent(component);

            }

        }

        this.damageLevel =
            100 - this.health;

        const result = {

            damage,

            impactSpeed: speed,

            health: this.health,

            bodyHealth: this.bodyHealth,

            engineHealth: this.engineHealth,

            transmissionHealth: this.transmissionHealth,

            damageLevel: this.damageLevel,

            component: component?.name || null

        };

        if (typeof this.options.onDamage === "function") {
            this.options.onDamage(result);
        }

        console.info(
            "GÜNEŞ VEHICLE IMPACT:",
            result
        );

        return result;

    }

    // ========================================================
    // COMPONENT DAMAGE
    // ========================================================

    applyComponentDamage(component, damage) {

        switch (component.type) {

            case "BODY":

                this.bodyHealth = Math.max(
                    0,
                    this.bodyHealth - damage
                );

                break;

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

            case "WHEEL":

                this.damageWheel(
                    component.mesh,
                    damage
                );

                break;

            case "GLASS":

                this.damageGlass(component);

                break;

            case "LIGHT":

                this.damageLight(component);

                break;

        }

    }

    // ========================================================
    // WHEEL DAMAGE
    // ========================================================

    damageWheel(mesh, damage) {

        const name = mesh.name.toLowerCase();

        const mapping = [
            ["front_left", "wheel_fl", "wheel_0"],
            ["front_right", "wheel_fr", "wheel_1"],
            ["rear_left", "wheel_rl", "wheel_2"],
            ["rear_right", "wheel_rr", "wheel_3"]
        ];

        for (let i = 0; i < mapping.length; i++) {

            if (
                mapping[i].some((part) =>
                    name.includes(part)
                )
            ) {

                this.wheelHealth[i] = Math.max(
                    0,
                    this.wheelHealth[i] - damage
                );

                return i;

            }

        }

        return -1;

    }

    // ========================================================
    // GLASS DAMAGE
    // ========================================================

    damageGlass(component) {

        const mesh = component.mesh;

        const materials = Array.isArray(mesh.material)
            ? mesh.material
            : [mesh.material];

        for (const material of materials) {

            if (!material) continue;

            material.transparent = true;

            material.opacity = Math.max(
                0.25,
                component.health / 100
            );

            material.roughness = 0.55;

            material.needsUpdate = true;

        }

    }

    // ========================================================
    // LIGHT DAMAGE
    // ========================================================

    damageLight(component) {

        const materials = Array.isArray(
            component.mesh.material
        )
            ? component.mesh.material
            : [component.mesh.material];

        if (component.health < 50) {

            for (const material of materials) {

                if (material.emissive) {

                    material.emissiveIntensity *= 0.5;

                }

            }

        }

        if (component.health <= 10) {

            component.mesh.visible = false;

        }

    }

    // ========================================================
    // MESH DEFORMATION
    // ========================================================

    deformMesh(mesh, localPoint, localNormal, damage) {

        const record = this.meshRecords.get(mesh.uuid);

        if (!record) return;

        const point = localPoint.clone();

        const normal = localNormal.clone().normalize();

        const radius = this.options.deformationRadius;

        const depth = Math.min(
            this.options.maximumDentDepth,
            damage / this.options.maximumImpactDamage *
            this.options.maximumDentDepth
        );

        record.dents.push({

            point,

            normal,

            radius,

            depth

        });

        const geometry = record.geometry;

        const positions = geometry.attributes.position;

        const original = record.originalPositions;

        const vertex = new THREE.Vector3();

        const result = new THREE.Vector3();

        const maxRadius = radius * 2.5;

        for (let i = 0; i < positions.count; i++) {

            const offset = i * 3;

            vertex.set(
                original[offset],
                original[offset + 1],
                original[offset + 2]
            );

            result.copy(vertex);

            for (const dent of record.dents) {

                const distance = vertex.distanceTo(
                    dent.point
                );

                if (distance > maxRadius) continue;

                const influence = Math.exp(
                    -(distance * distance) /
                    (dent.radius * dent.radius)
                );

                result.addScaledVector(
                    dent.normal,
                    -dent.depth * influence
                );

            }

            positions.setXYZ(
                i,
                result.x,
                result.y,
                result.z
            );

        }

        positions.needsUpdate = true;

        geometry.computeVertexNormals();

        geometry.computeBoundingBox();

        geometry.computeBoundingSphere();

    }

    // ========================================================
    // MECHANICAL DAMAGE
    // ========================================================

    applyMechanicalDamage(type, amount) {

        this.checkDisposed();

        const damage = Math.max(
            0,
            Number(amount) || 0
        );

        const key = String(type).toUpperCase();

        switch (key) {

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
                    (health) => Math.max(
                        0,
                        health - damage
                    )
                );

                break;

            default:

                throw new Error(
                    "Bilinmeyen mekanik hasar: " + key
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
    // TIRE GRIP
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
    // DETACH COMPONENT
    // ========================================================

    detachComponent(component) {

        if (
            !component ||
            !component.detachable ||
            component.detached ||
            !component.mesh.parent ||
            !this.scene
        ) {
            return false;
        }

        const mesh = component.mesh;

        const worldPosition = new THREE.Vector3();

        const worldQuaternion = new THREE.Quaternion();

        mesh.getWorldPosition(worldPosition);

        mesh.getWorldQuaternion(worldQuaternion);

        const debris = new THREE.Group();

        debris.position.copy(worldPosition);

        debris.quaternion.copy(worldQuaternion);

        this.debrisRoot.add(debris);

        debris.attach(mesh);

        component.detached = true;

        this.debris.push({

            group: debris,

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

            lifetime: this.options.debrisLifetime

        });

        return true;

    }

    // ========================================================
    // DEBRIS SIMULATION
    // ========================================================

    update(delta) {

        if (this.disposed) return;

        const dt = Math.min(delta, 0.05);

        for (
            let i = this.debris.length - 1;
            i >= 0;
            i--
        ) {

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

            // Simple ground collision

            if (item.group.position.y < 0.15) {

                item.group.position.y = 0.15;

                item.velocity.y *= -0.2;

                item.velocity.x *= 0.7;

                item.velocity.z *= 0.7;

                item.angularVelocity.multiplyScalar(0.75);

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
    // DAMAGE REPORT
    // ========================================================

    getReport() {

        return {

            health: this.health,

            bodyHealth: this.bodyHealth,

            engineHealth: this.engineHealth,

            transmissionHealth: this.transmissionHealth,

            wheelHealth: [...this.wheelHealth],

            damageLevel: 100 - this.health,

            components: [...this.components.values()].map(
                (component) => ({

                    name: component.name,

                    type: component.type,

                    health: component.health,

                    detached: component.detached

                })
            ),

            detachedParts: [...this.components.values()]
                .filter((component) => component.detached)
                .map((component) => component.name),

            debrisCount: this.debris.length

        };

    }

    // ========================================================
    // REPAIR
    // ========================================================

    repair() {

        this.checkDisposed();

        this.health = 100;

        this.bodyHealth = 100;

        this.engineHealth = 100;

        this.transmissionHealth = 100;

        this.wheelHealth = [100, 100, 100, 100];

        this.damageLevel = 0;

        // Restore geometry

        for (const record of this.meshRecords.values()) {

            const attribute =
                record.geometry.attributes.position;

            attribute.array.set(
                record.originalPositions
            );

            attribute.needsUpdate = true;

            record.geometry.computeVertexNormals();

            record.geometry.computeBoundingBox();

            record.geometry.computeBoundingSphere();

        }

        // Restore materials and component state

        for (const component of this.components.values()) {

            component.health = 100;

            const mesh = component.mesh;

            const record = this.meshRecords.get(mesh.uuid);

            if (record) {

                mesh.material = Array.isArray(mesh.material)
                    ? record.originalMaterials.map((material) => material.clone())
                    : record.originalMaterials.clone();

            }

            mesh.visible = true;

        }

        // Reattach parts

        for (const component of this.components.values()) {

            if (!component.detached) continue;

            const mesh = component.mesh;

            const parent = component.originalParent;

            if (!parent) continue;

            parent.add(mesh);

            const record = this.meshRecords.get(mesh.uuid);

            if (record) {

                mesh.position.copy(record.originalPosition);

                mesh.quaternion.copy(record.originalQuaternion);

                mesh.scale.copy(record.originalScale);

            }

            component.detached = false;

        }

        // Remove debris

        for (const item of this.debris) {

            this.debrisRoot.remove(item.group);

        }

        this.debris.length = 0;

        this.damageDentsClear();

        console.info(
            "GÜNEŞ VEHICLE FULL REPAIR"
        );

    }

    // ========================================================
    // CLEAR DENTS
    // ========================================================

    damageDentsClear() {

        for (const record of this.meshRecords.values()) {

            record.dents.length = 0;

        }

    }

    // ========================================================
    // ERROR CHECK
    // ========================================================

    checkDisposed() {

        if (this.disposed) {

            throw new Error(
                "VehicleDamage dispose edildi."
            );

        }

    }

    // ========================================================
    // DISPOSE
    // ========================================================

    dispose() {

        if (this.disposed) return;

        for (const item of this.debris) {

            this.debrisRoot.remove(item.group);

        }

        for (const record of this.meshRecords.values()) {

            record.mesh.geometry =
                record.originalGeometry;

            record.geometry.dispose();

            if (Array.isArray(record.originalMaterials)) {

                record.originalMaterials.forEach(
                    (material) => material.dispose()
                );

            } else {

                record.originalMaterials.dispose();

            }

        }

        if (this.debrisRoot.parent) {

            this.debrisRoot.parent.remove(
                this.debrisRoot
            );

        }

        this.meshRecords.clear();

        this.components.clear();

        this.debris.length = 0;

        this.disposed = true;

        console.info(
            "GÜNEŞ VEHICLE DAMAGE DISPOSED"
        );

    }

}

// ============================================================
// END OF VEHICLE DAMAGE SYSTEM
// ============================================================
