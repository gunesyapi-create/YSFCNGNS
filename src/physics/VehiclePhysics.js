
import * as THREE from "three";
import RAPIER from "rapier";

// ============================================================
// GÜNEŞ OPEN WORLD
// VEHICLE PHYSICS SYSTEM
// BUILD 0.3.0
// RAPier 3D VEHICLE CONTROLLER
// ============================================================

const clamp = (value, min, max) =>
    Math.max(min, Math.min(max, value));

const vec = (x, y, z) => ({ x, y, z });

export class VehiclePhysics {

    constructor(world, options = {}) {

        if (!world || typeof world.createVehicleController !== "function") {
            throw new Error("Geçerli Rapier Physics World gerekli.");
        }

        this.world = world;

        this.options = {
            position: [0, 1.05, 0],

            mass: 1300,

            width: 2.1,
            height: 0.76,
            length: 4.4,

            wheelRadius: 0.36,
            wheelBase: 2.7,
            trackWidth: 1.7,

            suspensionRestLength: 0.35,
            suspensionTravel: 0.25,
            suspensionStiffness: 28,
            suspensionCompression: 4.4,
            suspensionRelaxation: 5.2,

            frictionSlip: 3.5,
            sideFrictionStiffness: 1.3,

            maxEngineForce: 6500,
            maxBrakeForce: 2400,
            maxSteerAngle: 0.48,

            maxSpeed: 55,
            reverseSpeed: 12,

            driveMode: "RWD",

            steeringReduction: 0.018,

            linearDamping: 0.08,
            angularDamping: 0.7,

            visualOffset: [0, -0.85, 0],

            ...options
        };

        this.destroyed = false;

        this.controller = null;
        this.chassis = null;
        this.collider = null;

        this.visualRoot = null;
        this.wheelMeshes = [];
        this.bodyMesh = null;
        this.bodyGeometry = null;

        this.wheelHealth = [100, 100, 100, 100];

        this.engineHealth = 100;
        this.bodyHealth = 100;

        this.speed = 0;
        this.steering = 0;

        this.damageDents = [];

        this.originalVertices = null;

        this.telemetry = {
            speed: 0,
            speedKmh: 0,
            rpm: 800,
            gear: 1,
            throttle: 0,
            steering: 0,
            braking: false,
            handbrake: false,
            groundedWheels: 0,
            engineHealth: 100,
            bodyHealth: 100
        };

        this.initialize();

    }

    // ========================================================
    // RIGID BODY INITIALIZATION
    // ========================================================

    initialize() {

        const p = this.options.position;

        const bodyDescriptor = RAPIER.RigidBodyDesc.dynamic()
            .setTranslation(p[0], p[1], p[2])
            .setLinearDamping(this.options.linearDamping)
            .setAngularDamping(this.options.angularDamping)
            .setCanSleep(false)
            .setCcdEnabled(true);

        this.chassis = this.world.createRigidBody(
            bodyDescriptor
        );

        const colliderDescriptor = RAPIER.ColliderDesc.cuboid(
            this.options.width / 2,
            this.options.height / 2,
            this.options.length / 2
        )
            .setMass(this.options.mass)
            .setFriction(0.85)
            .setRestitution(0.04)
            .setActiveEvents(
                RAPIER.ActiveEvents.COLLISION_EVENTS
            );

        this.collider = this.world.createCollider(
            colliderDescriptor,
            this.chassis
        );

        this.initializeVehicleController();

        console.info(
            "GÜNEŞ VEHICLE PHYSICS INITIALIZED"
        );

    }

    // ========================================================
    // RAYCAST VEHICLE CONTROLLER
    // ========================================================

    initializeVehicleController() {

        this.controller = this.world.createVehicleController(
            this.chassis
        );

        // Three.js vehicle forward axis: -Z.
        // Rapier controller forward axis: Z.
        // Engine force sign is reversed in updateInput().

        this.controller.setIndexForwardAxis(2);

        this.controller.indexUpAxis = 1;

        this.createWheels();

    }

    // ========================================================
    // FOUR WHEEL SYSTEM
    // ========================================================

    createWheels() {

        const halfTrack =
            this.options.trackWidth / 2;

        const halfWheelBase =
            this.options.wheelBase / 2;

        const positions = [
            {
                name: "FRONT_LEFT",
                x: -halfTrack,
                z: -halfWheelBase,
                steering: true,
                driven: false
            },
            {
                name: "FRONT_RIGHT",
                x: halfTrack,
                z: -halfWheelBase,
                steering: true,
                driven: false
            },
            {
                name: "REAR_LEFT",
                x: -halfTrack,
                z: halfWheelBase,
                steering: false,
                driven: true
            },
            {
                name: "REAR_RIGHT",
                x: halfTrack,
                z: halfWheelBase,
                steering: false,
                driven: true
            }
        ];

        this.wheels = positions;

        positions.forEach((wheel, index) => {

            const connection = vec(
                wheel.x,
                -this.options.height / 2 + 0.08,
                wheel.z
            );

            const direction = vec(
                0,
                -1,
                0
            );

            const axle = vec(
                -1,
                0,
                0
            );

            this.controller.addWheel(
                connection,
                direction,
                axle,
                this.options.suspensionRestLength,
                this.options.wheelRadius
            );

            this.controller.setWheelRadius(
                index,
                this.options.wheelRadius
            );

            this.controller.setWheelSuspensionRestLength(
                index,
                this.options.suspensionRestLength
            );

            this.controller.setWheelMaxSuspensionTravel(
                index,
                this.options.suspensionTravel
            );

            this.controller.setWheelSuspensionStiffness(
                index,
                this.options.suspensionStiffness
            );

            this.controller.setWheelSuspensionCompression(
                index,
                this.options.suspensionCompression
            );

            this.controller.setWheelSuspensionRelaxation(
                index,
                this.options.suspensionRelaxation
            );

            this.controller.setWheelMaxSuspensionForce(
                index,
                this.options.mass * 12
            );

            this.controller.setWheelFrictionSlip(
                index,
                this.options.frictionSlip
            );

            this.controller.setWheelSideFrictionStiffness(
                index,
                this.options.sideFrictionStiffness
            );

            this.controller.setWheelEngineForce(index, 0);
            this.controller.setWheelBrake(index, 0);
            this.controller.setWheelSteering(index, 0);

        });

    }

    // ========================================================
    // VISUAL MODEL CONNECTION
    // ========================================================

    setVisualModel(options = {}) {

        this.visualRoot = options.root || null;

        this.wheelMeshes = options.wheels || [];

        this.bodyMesh = options.bodyMesh || null;

        this.bodyGeometry =
            options.bodyGeometry ||
            this.bodyMesh?.geometry ||
            null;

        if (
            this.bodyGeometry &&
            this.bodyGeometry.attributes.position
        ) {

            this.originalVertices = new Float32Array(
                this.bodyGeometry.attributes.position.array
            );

        }

        if (this.visualRoot) {

            this.visualRoot.updateMatrixWorld(true);

        }

    }

    // ========================================================
    // INPUT PROCESSING
    // ========================================================

    updateInput(delta, input = {}) {

        this.checkDestroyed();

        const throttle = clamp(
            input.throttle ?? 0,
            -1,
            1
        );

        const steering = clamp(
            input.steering ?? 0,
            -1,
            1
        );

        const brake = clamp(
            input.brake ?? 0,
            0,
            1
        );

        const handbrake = Boolean(
            input.handbrake
        );

        this.speed = Math.abs(
            this.controller.currentVehicleSpeed()
        );

        const speedReduction = clamp(
            1 - this.speed * this.options.steeringReduction,
            0.35,
            1
        );

        const maxSteering =
            this.options.maxSteerAngle *
            speedReduction;

        this.steering = lerp(
            this.steering,
            steering * maxSteering,
            clamp(delta * 6, 0, 1)
        );

        // Front wheel steering

        for (let i = 0; i < 4; i++) {

            const wheel = this.wheels[i];

            const steeringAngle = wheel.steering
                ? this.steering
                : 0;

            this.controller.setWheelSteering(
                i,
                steeringAngle
            );

        }

        // Engine force distribution

        for (let i = 0; i < 4; i++) {

            const wheel = this.wheels[i];

            let driven = false;

            if (this.options.driveMode === "AWD") {
                driven = true;
            } else if (this.options.driveMode === "FWD") {
                driven = i < 2;
            } else {
                driven = wheel.driven;
            }

            const engineForce = driven
                ? -throttle *
                  this.options.maxEngineForce *
                  (this.engineHealth / 100) *
                  (this.wheelHealth[i] / 100)
                : 0;

            this.controller.setWheelEngineForce(
                i,
                engineForce
            );

            // Brake distribution

            let brakeForce =
                brake * this.options.maxBrakeForce;

            if (handbrake && i >= 2) {
                brakeForce = this.options.maxBrakeForce * 2.5;
            }

            this.controller.setWheelBrake(
                i,
                brakeForce
            );

            // Tire grip degradation

            const grip =
                this.options.frictionSlip *
                (0.55 + 0.45 * this.wheelHealth[i] / 100);

            this.controller.setWheelFrictionSlip(
                i,
                grip
            );

        }

        this.telemetry.throttle = throttle;
        this.telemetry.steering = steering;
        this.telemetry.braking = brake > 0;
        this.telemetry.handbrake = handbrake;

    }

    // ========================================================
    // VEHICLE SIMULATION STEP
    // ========================================================

    prepareStep(delta, input = {}) {

        this.checkDestroyed();

        const dt = clamp(delta, 0.001, 0.05);

        this.updateInput(dt, input);

        // Updates suspension, wheel raycasts,
        // steering and engine forces.
        // Call world.step() after this method.

        this.controller.updateVehicle(dt);

        this.applyAerodynamicDrag();

        this.updateTelemetry();

    }

    // ========================================================
    // AERODYNAMIC DRAG
    // ========================================================

    applyAerodynamicDrag() {

        const velocity = this.chassis.linvel();

        const speed = Math.hypot(
            velocity.x,
            velocity.y,
            velocity.z
        );

        if (speed < 0.1) return;

        const dragCoefficient = 0.38;

        const force = dragCoefficient * speed * speed;

        const scale = force / speed;

        this.chassis.addForce(
            {
                x: -velocity.x * scale,
                y: -velocity.y * scale,
                z: -velocity.z * scale
            },
            true
        );

    }

    // ========================================================
    // WEIGHT TRANSFER / BODY STABILITY
    // ========================================================

    updateBodyStability(delta) {

        const angularVelocity = this.chassis.angvel();

        const damping = 180;

        this.chassis.addTorque(
            {
                x: -angularVelocity.x * damping * delta,
                y: 0,
                z: -angularVelocity.z * damping * delta
            },
            true
        );

    }

    // ========================================================
    // VISUAL SYNCHRONIZATION
    // ========================================================

    syncVisual() {

        if (!this.visualRoot) return;

        const position = this.chassis.translation();
        const rotation = this.chassis.rotation();

        const quaternion = new THREE.Quaternion(
            rotation.x,
            rotation.y,
            rotation.z,
            rotation.w
        );

        this.visualRoot.position.set(
            position.x,
            position.y,
            position.z
        );

        this.visualRoot.quaternion.copy(quaternion);

        // Apply model origin offset.

        const offset = new THREE.Vector3(
            ...this.options.visualOffset
        );

        offset.applyQuaternion(quaternion);

        this.visualRoot.position.add(offset);

        this.visualRoot.updateMatrixWorld(true);

        this.syncWheels(quaternion);

    }

    // ========================================================
    // WHEEL VISUALS
    // ========================================================

    syncWheels(chassisQuaternion) {

        if (!this.wheelMeshes.length) return;

        for (
            let i = 0;
            i < Math.min(4, this.wheelMeshes.length);
            i++
        ) {

            const wheel = this.wheelMeshes[i];

            const isGrounded =
                this.controller.wheelIsInContact(i);

            let worldPosition;

            if (isGrounded) {

                const contact = this.controller.wheelContactPoint(i);

                const normal = this.controller.wheelContactNormal(i);

                worldPosition = new THREE.Vector3(
                    contact.x,
                    contact.y,
                    contact.z
                );

                worldPosition.addScaledVector(
                    new THREE.Vector3(
                        normal.x,
                        normal.y,
                        normal.z
                    ),
                    this.options.wheelRadius
                );

            } else {

                const hardPoint =
                    this.controller.wheelHardPoint(i);

                const localDirection =
                    this.controller.wheelDirectionCs(i);

                const worldDirection =
                    new THREE.Vector3(
                        localDirection.x,
                        localDirection.y,
                        localDirection.z
                    ).applyQuaternion(chassisQuaternion);

                worldPosition = new THREE.Vector3(
                    hardPoint.x,
                    hardPoint.y,
                    hardPoint.z
                );

                worldPosition.addScaledVector(
                    worldDirection,
                    this.options.suspensionRestLength +
                    this.options.wheelRadius
                );

            }

            const localPosition =
                this.visualRoot.worldToLocal(
                    worldPosition.clone()
                );

            wheel.position.copy(localPosition);

            wheel.rotation.x =
                -this.controller.wheelRotation(i);

            wheel.rotation.y =
                this.controller.wheelSteering(i);

            wheel.visible = true;

        }

        this.telemetry.groundedWheels = [0, 1, 2, 3]
            .filter((index) =>
                this.controller.wheelIsInContact(index)
            ).length;

    }

    // ========================================================
    // VEHICLE TELEMETRY
    // ========================================================

    updateTelemetry() {

        const speed = Math.abs(
            this.controller.currentVehicleSpeed()
        );

        this.speed = speed;

        this.telemetry.speed = speed;

        this.telemetry.speedKmh = speed * 3.6;

        this.telemetry.engineHealth = this.engineHealth;

        this.telemetry.bodyHealth = this.bodyHealth;

        this.telemetry.rpm = clamp(
            800 + speed * 180,
            800,
            7500
        );

        this.telemetry.gear =
            speed < 0.5
                ? 1
                : Math.min(
                    6,
                    Math.max(
                        1,
                        Math.floor(speed / 8) + 1
                    )
                );

    }

    // ========================================================
    // VEHICLE DAMAGE
    // ========================================================

    applyImpact(
        impactSpeed,
        localPoint,
        localNormal = [0, 0, 1]
    ) {

        this.checkDestroyed();

        const speed = Math.abs(impactSpeed);

        if (speed < 3) {
            return null;
        }

        const damage = clamp(
            (speed - 3) * 0.75,
            1,
            30
        );

        this.bodyHealth = clamp(
            this.bodyHealth - damage,
            0,
            100
        );

        // Engine degradation

        if (speed > 12) {

            this.engineHealth = clamp(
                this.engineHealth - damage * 0.25,
                0,
                100
            );

        }

        // Find the nearest wheel to impact.

        const hitPoint = new THREE.Vector3(
            localPoint[0],
            localPoint[1],
            localPoint[2]
        );

        let nearestWheel = 0;
        let nearestDistance = Infinity;

        this.wheels.forEach((wheel, index) => {

            const wheelPosition = new THREE.Vector3(
                wheel.x,
                0,
                wheel.z
            );

            const distance =
                hitPoint.distanceToSquared(wheelPosition);

            if (distance < nearestDistance) {

                nearestDistance = distance;
                nearestWheel = index;

            }

        });

        // Wheel damage

        if (speed > 10) {

            this.wheelHealth[nearestWheel] = clamp(
                this.wheelHealth[nearestWheel] - damage * 0.5,
                0,
                100
            );

        }

        // Mesh deformation

        if (this.bodyGeometry) {

            this.deformBody(
                localPoint,
                localNormal,
                clamp(speed / 45, 0.025, 0.22),
                0.65
            );

        }

        const result = {

            impactSpeed: speed,

            damage,

            bodyHealth: this.bodyHealth,

            engineHealth: this.engineHealth,

            damagedWheel: nearestWheel,

            wheelHealth: this.wheelHealth[nearestWheel]

        };

        this.telemetry.bodyHealth = this.bodyHealth;

        this.telemetry.engineHealth = this.engineHealth;

        if (typeof this.options.onDamage === "function") {

            this.options.onDamage(result);

        }

        return result;

    }

    // ========================================================
    // MESH DEFORMATION
    // ========================================================

    deformBody(
        point,
        normal,
        depth = 0.08,
        radius = 0.65
    ) {

        if (
            !this.bodyGeometry ||
            !this.originalVertices
        ) {
            return;
        }

        const positionAttribute =
            this.bodyGeometry.attributes.position;

        const direction = new THREE.Vector3(
            normal[0],
            normal[1],
            normal[2]
        ).normalize();

        const dent = {
            point: new THREE.Vector3(
                point[0],
                point[1],
                point[2]
            ),
            normal: direction,
            depth,
            radius
        };

        this.damageDents.push(dent);

        for (
            let i = 0;
            i < positionAttribute.count;
            i++
        ) {

            const offset = i * 3;

            const base = new THREE.Vector3(
                this.originalVertices[offset],
                this.originalVertices[offset + 1],
                this.originalVertices[offset + 2]
            );

            const current = base.clone();

            for (const currentDent of this.damageDents) {

                const distance =
                    base.distanceTo(currentDent.point);

                const influence = Math.exp(
                    -(distance * distance) /
                    (currentDent.radius * currentDent.radius)
                );

                const displacement =
                    influence * currentDent.depth;

                current.addScaledVector(
                    currentDent.normal,
                    -displacement
                );

            }

            positionAttribute.setXYZ(
                i,
                current.x,
                current.y,
                current.z
            );

        }

        positionAttribute.needsUpdate = true;

        this.bodyGeometry.computeVertexNormals();

        this.bodyGeometry.computeBoundingBox();

        this.bodyGeometry.computeBoundingSphere();

    }

    // ========================================================
    // RESET DAMAGE
    // ========================================================

    resetDamage() {

        this.engineHealth = 100;
        this.bodyHealth = 100;

        this.wheelHealth = [100, 100, 100, 100];

        this.damageDents.length = 0;

        this.enginePower = 1;

        if (
            this.bodyGeometry &&
            this.originalVertices
        ) {

            const positionAttribute =
                this.bodyGeometry.attributes.position;

            positionAttribute.array.set(
                this.originalVertices
            );

            positionAttribute.needsUpdate = true;

            this.bodyGeometry.computeVertexNormals();

            this.bodyGeometry.computeBoundingSphere();

        }

        for (let i = 0; i < 4; i++) {

            this.controller.setWheelFrictionSlip(
                i,
                this.options.frictionSlip
            );

        }

    }

    // ========================================================
    // VEHICLE TELEMETRY ACCESS
    // ========================================================

    getTelemetry() {

        return {
            ...this.telemetry,
            wheelHealth: [...this.wheelHealth],
            vehicleDamage: 100 - this.bodyHealth
        };

    }

    // ========================================================
    // VEHICLE POSITION
    // ========================================================

    getPosition() {

        const p = this.chassis.translation();

        return new THREE.Vector3(
            p.x,
            p.y,
            p.z
        );

    }

    // ========================================================
    // VEHICLE ROTATION
    // ========================================================

    getRotation() {

        const q = this.chassis.rotation();

        return new THREE.Quaternion(
            q.x,
            q.y,
            q.z,
            q.w
        );

    }

    // ========================================================
    // DESTROYED CHECK
    // ========================================================

    checkDestroyed() {

        if (this.destroyed) {

            throw new Error(
                "VehiclePhysics dispose edildi."
            );

        }

    }

    // ========================================================
    // DISPOSAL
    // ========================================================

    dispose() {

        if (this.destroyed) return;

        this.world.removeVehicleController(
            this.controller
        );

        this.world.removeRigidBody(
            this.chassis
        );

        this.damageDents.length = 0;
        this.wheelMeshes.length = 0;

        this.controller = null;
        this.chassis = null;
        this.collider = null;

        this.destroyed = true;

        console.info(
            "GÜNEŞ VEHICLE PHYSICS DISPOSED"
        );

    }

}

// ============================================================
// END OF VEHICLE PHYSICS
// ============================================================
