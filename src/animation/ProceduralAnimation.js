
import * as THREE from "three";

// ============================================================
// GÜNEŞ OPEN WORLD
// PROCEDURAL ANIMATION ENGINE
// BUILD 0.3.0
// CHARACTER / VEHICLE / SUSPENSION / IK SUPPORT
// ============================================================

export class ProceduralAnimation {

    constructor(options = {}) {

        this.options = {
            walkFrequency: 7,
            runFrequency: 11,
            walkAmplitude: 0.42,
            runAmplitude: 0.7,
            armAmplitude: 0.48,
            bodyBob: 0.055,
            runningLean: 0.12,
            maximumFootCorrection: 0.15,
            vehicleBodyRoll: 0.08,
            vehicleBodyPitch: 0.045,
            vehicleSteeringAngle: 0.48,
            ...options
        };

        this.characters = new Map();
        this.vehicles = new Map();

        this.nextCharacterId = 1;
        this.nextVehicleId = 1;

        this.disposed = false;

        this.raycaster = new THREE.Raycaster();

        this.downVector = new THREE.Vector3(0, -1, 0);

        this.worldPosition = new THREE.Vector3();

        this.scratchQuaternion = new THREE.Quaternion();

        this.scratchVector = new THREE.Vector3();

    }

    // ========================================================
    // CHARACTER BONE DETECTION
    // ========================================================

    normalizeBoneName(name) {

        return String(name || "")
            .toLowerCase()
            .replace(/[^a-z0-9]/g, "");

    }

    findBone(root, patterns) {

        let result = null;

        root.traverse((object) => {

            if (result || !object.isBone) return;

            const name = this.normalizeBoneName(
                object.name
            );

            if (patterns.some((pattern) => name.includes(pattern))) {

                result = object;

            }

        });

        return result;

    }

    detectSkeleton(root) {

        const find = (patterns) =>
            this.findBone(root, patterns);

        return {

            leftUpperArm: find([
                "leftupperarm",
                "mixamorigleftarm",
                "leftarm"
            ]),

            rightUpperArm: find([
                "rightupperarm",
                "mixamorigrightarm",
                "rightarm"
            ]),

            leftLowerArm: find([
                "leftlowerarm",
                "leftforearm"
            ]),

            rightLowerArm: find([
                "rightlowerarm",
                "rightforearm"
            ]),

            leftUpperLeg: find([
                "leftupleg",
                "leftupperleg",
                "leftthigh"
            ]),

            rightUpperLeg: find([
                "rightupleg",
                "rightupperleg",
                "rightthigh"
            ]),

            leftLowerLeg: find([
                "leftleg",
                "leftcalf",
                "leftlowerleg"
            ]),

            rightLowerLeg: find([
                "rightleg",
                "rightcalf",
                "rightlowerleg"
            ]),

            leftFoot: find([
                "leftfoot"
            ]),

            rightFoot: find([
                "rightfoot"
            ]),

            spine: find([
                "spine"
            ]),

            chest: find([
                "chest",
                "upperchest"
            ]),

            head: find([
                "head"
            ])

        };

    }

    // ========================================================
    // REGISTER CHARACTER
    // ========================================================

    registerCharacter(root, options = {}) {

        this.checkDisposed();

        if (!root?.isObject3D) {

            throw new Error(
                "Geçerli karakter modeli gerekli."
            );

        }

        const id = this.nextCharacterId++;

        const bones = this.detectSkeleton(root);

        const boneBases = new Map();

        for (const [name, bone] of Object.entries(bones)) {

            if (!bone) continue;

            boneBases.set(
                name,
                bone.quaternion.clone()
            );

        }

        const parts = options.parts || {};

        const partBases = new Map();

        for (const [name, object] of Object.entries(parts)) {

            if (!object?.isObject3D) continue;

            partBases.set(name, {

                position: object.position.clone(),

                rotation: object.rotation.clone(),

                quaternion: object.quaternion.clone()

            });

        }

        const record = {

            id,

            root,

            bones,

            boneBases,

            parts,

            partBases,

            phase: 0,

            movementBlend: 0,

            currentSpeed: 0,

            currentLean: 0,

            currentBob: 0,

            mixer: options.mixer || null,

            animationActions: options.animationActions || new Map(),

            groundObjects: options.groundObjects || [],

            useFootPlacement: options.useFootPlacement ?? false,

            active: true

        };

        this.characters.set(id, record);

        return id;

    }

    // ========================================================
    // SKELETON BONE ROTATION
    // ========================================================

    setBoneRotation(record, boneName, axis, angle) {

        const bone = record.bones[boneName];

        const base = record.boneBases.get(boneName);

        if (!bone || !base) return;

        const rotation = this.scratchQuaternion
            .setFromAxisAngle(axis, angle);

        bone.quaternion.copy(base);

        bone.quaternion.multiply(rotation);

    }

    // ========================================================
    // PROCEDURAL LIMB ANIMATION
    // ========================================================

    updateSkeleton(record, stride, blend, running) {

        const amplitude = running
            ? this.options.runAmplitude
            : this.options.walkAmplitude;

        const swing = stride * amplitude * blend;

        // Upper legs

        this.setBoneRotation(
            record,
            "leftUpperLeg",
            new THREE.Vector3(1, 0, 0),
            swing
        );

        this.setBoneRotation(
            record,
            "rightUpperLeg",
            new THREE.Vector3(1, 0, 0),
            -swing
        );

        // Lower legs

        const leftKnee = Math.max(
            0,
            -Math.cos(record.phase) * 0.75
        ) * blend;

        const rightKnee = Math.max(
            0,
            Math.cos(record.phase) * 0.75
        ) * blend;

        this.setBoneRotation(
            record,
            "leftLowerLeg",
            new THREE.Vector3(1, 0, 0),
            leftKnee
        );

        this.setBoneRotation(
            record,
            "rightLowerLeg",
            new THREE.Vector3(1, 0, 0),
            rightKnee
        );

        // Arms move opposite to legs

        this.setBoneRotation(
            record,
            "leftUpperArm",
            new THREE.Vector3(1, 0, 0),
            -swing * this.options.armAmplitude /
                this.options.walkAmplitude
        );

        this.setBoneRotation(
            record,
            "rightUpperArm",
            new THREE.Vector3(1, 0, 0),
            swing * this.options.armAmplitude /
                this.options.walkAmplitude
        );

        // Elbows

        this.setBoneRotation(
            record,
            "leftLowerArm",
            new THREE.Vector3(1, 0, 0),
            -blend * 0.18
        );

        this.setBoneRotation(
            record,
            "rightLowerArm",
            new THREE.Vector3(1, 0, 0),
            -blend * 0.18
        );

        // Torso lean

        this.setBoneRotation(
            record,
            "spine",
            new THREE.Vector3(1, 0, 0),
            running ? -0.12 * blend : -0.035 * blend
        );

        this.setBoneRotation(
            record,
            "chest",
            new THREE.Vector3(0, 0, 1),
            Math.sin(record.phase) * 0.025 * blend
        );

    }

    // ========================================================
    // PROCEDURAL OBJECT ANIMATION
    // ========================================================

    animatePart(record, name, axis, angle) {

        const object = record.parts[name];

        const base = record.partBases.get(name);

        if (!object || !base) return;

        object.rotation.copy(base.rotation);

        if (axis === "x") {
            object.rotation.x += angle;
        } else if (axis === "y") {
            object.rotation.y += angle;
        } else if (axis === "z") {
            object.rotation.z += angle;
        }

    }

    // ========================================================
    // PROCEDURAL CHARACTER UPDATE
    // ========================================================

    updateCharacter(id, delta, input = {}) {

        this.checkDisposed();

        const record = this.characters.get(id);

        if (!record || !record.active) return;

        const dt = Math.min(delta, 0.05);

        const speed = Math.max(
            0,
            input.speed ?? 0
        );

        const running = Boolean(input.running);

        const moving = input.moving ??
            speed > 0.1;

        const targetBlend = moving ? 1 : 0;

        record.movementBlend = THREE.MathUtils.damp(
            record.movementBlend,
            targetBlend,
            8,
            dt
        );

        const frequency = running
            ? this.options.runFrequency
            : this.options.walkFrequency;

        record.currentSpeed = THREE.MathUtils.damp(
            record.currentSpeed,
            speed,
            6,
            dt
        );

        record.phase +=
            dt * frequency * record.movementBlend;

        const stride = Math.sin(record.phase);

        const blend = record.movementBlend;

        this.updateSkeleton(
            record,
            stride,
            blend,
            running
        );

        // Procedural rig support

        this.animatePart(
            record,
            "leftLeg",
            "x",
            stride * 0.55 * blend
        );

        this.animatePart(
            record,
            "rightLeg",
            "x",
            -stride * 0.55 * blend
        );

        this.animatePart(
            record,
            "leftArm",
            "x",
            -stride * 0.42 * blend
        );

        this.animatePart(
            record,
            "rightArm",
            "x",
            stride * 0.42 * blend
        );

        // Body animation

        const bob = moving
            ? Math.abs(stride) * this.options.bodyBob
            : 0;

        record.currentBob = THREE.MathUtils.damp(
            record.currentBob,
            bob,
            10,
            dt
        );

        const torsoBase = record.partBases.get("torso");

        if (record.parts.torso && torsoBase) {

            record.parts.torso.position.copy(
                torsoBase.position
            );

            record.parts.torso.position.y +=
                record.currentBob;

        }

        // Head movement

        const lookX = THREE.MathUtils.clamp(
            input.lookX ?? 0,
            -1,
            1
        );

        this.animatePart(
            record,
            "head",
            "y",
            lookX * 0.35
        );

        // Running body lean

        const targetLean = running && moving
            ? this.options.runningLean
            : 0;

        record.currentLean = THREE.MathUtils.damp(
            record.currentLean,
            targetLean,
            6,
            dt
        );

        this.animatePart(
            record,
            "torso",
            "x",
            -record.currentLean
        );

        // Jump animation

        const airborne = !(
            input.grounded ?? true
        );

        if (airborne) {

            const jumpLean = clamp(
                input.verticalVelocity ?? 0,
                -8,
                8
            ) * 0.035;

            this.animatePart(
                record,
                "leftLeg",
                "x",
                -0.35 + jumpLean
            );

            this.animatePart(
                record,
                "rightLeg",
                "x",
                0.35 + jumpLean
            );

            this.animatePart(
                record,
                "leftArm",
                "x",
                -0.7
            );

            this.animatePart(
                record,
                "rightArm",
                "x",
                -0.7
            );

        }

        // Optional foot placement

        if (record.useFootPlacement) {

            this.updateFootPlacement(
                record,
                dt
            );

        }

        if (record.mixer) {
            record.mixer.update(dt);
        }

    }

    // ========================================================
    // FOOT PLACEMENT
    // ========================================================

    updateFootPlacement(record, delta) {

        const footNames = [
            "leftFoot",
            "rightFoot"
        ];

        for (const name of footNames) {

            const foot = record.parts[name];

            const base = record.partBases.get(name);

            if (!foot || !base) continue;

            if (!record.groundObjects.length) continue;

            foot.getWorldPosition(
                this.worldPosition
            );

            const origin = this.worldPosition.clone();

            origin.y += 0.45;

            this.raycaster.set(
                origin,
                this.downVector
            );

            const hits = this.raycaster.intersectObjects(
                record.groundObjects,
                true
            );

            let correction = 0;

            if (hits.length > 0) {

                const difference =
                    hits[0].point.y - origin.y + 0.45;

                correction = clamp(
                    difference,
                    -this.options.maximumFootCorrection,
                    this.options.maximumFootCorrection
                );

            }

            const targetY =
                base.position.y + correction;

            foot.position.y = THREE.MathUtils.damp(
                foot.position.y,
                targetY,
                12,
                delta
            );

        }

    }

    // ========================================================
    // ANIMATION CLIPS
    // ========================================================

    playClip(id, clipName, options = {}) {

        const record = this.characters.get(id);

        if (!record || !record.mixer) {

            throw new Error(
                "Karakter AnimationMixer bulunamadı."
            );

        }

        const action = record.animationActions.get(
            clipName
        );

        if (!action) {

            throw new Error(
                "Animasyon bulunamadı: " + clipName
            );

        }

        record.mixer.stopAllAction();

        action.reset();

        action.fadeIn(
            options.fadeDuration ?? 0.25
        );

        action.setLoop(
            options.loop === false
                ? THREE.LoopOnce
                : THREE.LoopRepeat,
            options.loop === false
                ? 1
                : Infinity
        );

        action.play();

        return action;

    }

    // ========================================================
    // REGISTER VEHICLE
    // ========================================================

    registerVehicle(root, options = {}) {

        this.checkDisposed();

        if (!root?.isObject3D) {

            throw new Error(
                "Geçerli araç modeli gerekli."
            );

        }

        const id = this.nextVehicleId++;

        const wheels = options.wheels || [];

        const wheelRecords = wheels.map((wheel) => ({

            object: wheel,

            position: wheel.position.clone(),

            rotation: wheel.rotation.clone(),

            spin: 0

        }));

        const body = options.body || root;

        const record = {

            id,

            root,

            body,

            wheels: wheelRecords,

            baseBodyPosition: body.position.clone(),

            baseBodyQuaternion: body.quaternion.clone(),

            speed: 0,

            acceleration: 0,

            steering: 0,

            currentRoll: 0,

            currentPitch: 0,

            previousSpeed: 0,

            time: Math.random() * 10

        };

        this.vehicles.set(id, record);

        return id;

    }

    // ========================================================
    // VEHICLE PROCEDURAL ANIMATION
    // ========================================================

    updateVehicle(id, delta, input = {}) {

        this.checkDisposed();

        const record = this.vehicles.get(id);

        if (!record) return;

        const dt = Math.min(delta, 0.05);

        const speed = input.speed ?? 0;

        const steering = THREE.MathUtils.clamp(
            input.steering ?? 0,
            -1,
            1
        );

        const braking = THREE.MathUtils.clamp(
            input.braking ?? 0,
            0,
            1
        );

        const acceleration = input.acceleration ??
            (speed - record.previousSpeed) / Math.max(dt, 0.001);

        const radius = input.wheelRadius ?? 0.36;

        record.speed = speed;

        record.steering = THREE.MathUtils.damp(
            record.steering,
            steering,
            8,
            dt
        );

        record.acceleration = acceleration;

        record.previousSpeed = speed;

        record.time += dt;

        // Vehicle body roll

        const targetRoll =
            -record.steering *
            this.options.vehicleBodyRoll *
            Math.min(Math.abs(speed) / 10, 1);

        record.currentRoll = THREE.MathUtils.damp(
            record.currentRoll,
            targetRoll,
            7,
            dt
        );

        // Acceleration and braking pitch

        const targetPitch = clamp(
            -acceleration *
            this.options.vehicleBodyPitch *
            0.1 +
            braking * 0.035,
            -0.08,
            0.08
        );

        record.currentPitch = THREE.MathUtils.damp(
            record.currentPitch,
            targetPitch,
            7,
            dt
        );

        // Suspension vibration

        const suspension = input.suspension || [];

        const vibration = Math.sin(
            record.time * 9
        ) * Math.min(Math.abs(speed) * 0.0008, 0.035);

        // Body pose

        record.body.position.copy(
            record.baseBodyPosition
        );

        record.body.quaternion.copy(
            record.baseBodyQuaternion
        );

        this.scratchQuaternion.setFromEuler(
            new THREE.Euler(
                record.currentPitch + vibration,
                0,
                record.currentRoll
            )
        );

        record.body.quaternion.multiply(
            this.scratchQuaternion
        );

        // Wheel animation

        for (let i = 0; i < record.wheels.length; i++) {

            const wheel = record.wheels[i];

            const isFrontWheel = i < 2;

            // Tire rotation

            wheel.spin += speed * dt / radius;

            wheel.object.position.copy(
                wheel.position
            );

            // Suspension compression is supplied
            // by the physics controller.

            const compression =
                suspension[i] ?? 0;

            wheel.object.position.y -= clamp(
                compression,
                -0.15,
                0.15
            );

            wheel.object.rotation.copy(
                wheel.rotation
            );

            wheel.object.rotation.x -= wheel.spin;

            // Front wheel steering

            if (isFrontWheel) {

                wheel.object.rotation.y +=
                    record.steering *
                    this.options.vehicleSteeringAngle;

            }

        }

    }

    // ========================================================
    // RESET CHARACTER POSE
    // ========================================================

    resetCharacter(id) {

        const record = this.characters.get(id);

        if (!record) return;

        for (const [name, bone] of Object.entries(record.bones)) {

            const base = record.boneBases.get(name);

            if (!bone || !base) continue;

            bone.quaternion.copy(base);

        }

        for (const [name, object] of Object.entries(record.parts)) {

            const base = record.partBases.get(name);

            if (!object || !base) continue;

            object.position.copy(base.position);

            object.rotation.copy(base.rotation);

            object.quaternion.copy(base.quaternion);

        }

        record.phase = 0;

        record.movementBlend = 0;

        record.currentBob = 0;

        record.currentLean = 0;

    }

    // ========================================================
    // REMOVE CHARACTER
    // ========================================================

    removeCharacter(id) {

        const record = this.characters.get(id);

        if (!record) return false;

        if (record.mixer) {
            record.mixer.stopAllAction();
        }

        this.resetCharacter(id);

        this.characters.delete(id);

        return true;

    }

    // ========================================================
    // REMOVE VEHICLE
    // ========================================================

    removeVehicle(id) {

        const record = this.vehicles.get(id);

        if (!record) return false;

        for (const wheel of record.wheels) {

            wheel.object.position.copy(
                wheel.position
            );

            wheel.object.rotation.copy(
                wheel.rotation
            );

        }

        record.body.position.copy(
            record.baseBodyPosition
        );

        record.body.quaternion.copy(
            record.baseBodyQuaternion
        );

        this.vehicles.delete(id);

        return true;

    }

    // ========================================================
    // GLOBAL UPDATE
    // ========================================================

    update(delta) {

        this.checkDisposed();

        const dt = Math.min(delta, 0.05);

        for (const record of this.characters.values()) {

            if (record.mixer) {
                record.mixer.update(dt);
            }

        }

    }

    // ========================================================
    // STATISTICS
    // ========================================================

    getStatistics() {

        return {

            characters: this.characters.size,

            vehicles: this.vehicles.size,

            activeCharacterAnimations:
                [...this.characters.values()]
                    .filter((record) => record.movementBlend > 0.05)
                    .length

        };

    }

    // ========================================================
    // ERROR CHECK
    // ========================================================

    checkDisposed() {

        if (this.disposed) {

            throw new Error(
                "ProceduralAnimation dispose edildi."
            );

        }

    }

    // ========================================================
    // DISPOSE
    // ========================================================

    dispose() {

        if (this.disposed) return;

        for (const id of [...this.characters.keys()]) {

            this.removeCharacter(id);

        }

        for (const id of [...this.vehicles.keys()]) {

            this.removeVehicle(id);

        }

        this.characters.clear();

        this.vehicles.clear();

        this.disposed = true;

        console.info(
            "GÜNEŞ PROCEDURAL ANIMATION DISPOSED"
        );

    }

}

// ============================================================
// PROCEDURAL HUMANOID MODEL FACTORY
// ============================================================

export function createProceduralHumanoid(options = {}) {

    const root = new THREE.Group();

    root.name = options.name || "GUNES_PLAYER";

    const skin = new THREE.MeshStandardMaterial({
        color: options.skinColor ?? 0xc99770,
        roughness: 0.75
    });

    const clothing = new THREE.MeshStandardMaterial({
        color: options.clothingColor ?? 0x202c43,
        roughness: 0.85
    });

    const pants = new THREE.MeshStandardMaterial({
        color: options.pantsColor ?? 0x252932,
        roughness: 0.9
    });

    const shoes = new THREE.MeshStandardMaterial({
        color: 0x111216,
        roughness: 0.85
    });

    // Torso pivot

    const torso = new THREE.Group();

    torso.position.set(0, 1.35, 0);

    root.add(torso);

    const torsoMesh = new THREE.Mesh(
        new THREE.CapsuleGeometry(
            0.42,
            0.72,
            5,
            12
        ),
        clothing
    );

    torsoMesh.castShadow = true;

    torso.add(torsoMesh);

    // Head

    const head = new THREE.Group();

    head.position.set(0, 2.12, 0);

    root.add(head);

    const headMesh = new THREE.Mesh(
        new THREE.SphereGeometry(
            0.27,
            24,
            20
        ),
        skin
    );

    headMesh.castShadow = true;

    head.add(headMesh);

    // Limbs

    function createArm(x) {

        const pivot = new THREE.Group();

        pivot.position.set(x, 1.65, 0);

        const mesh = new THREE.Mesh(
            new THREE.CapsuleGeometry(
                0.115,
                0.55,
                4,
                10
            ),
            clothing
        );

        mesh.position.y = -0.32;

        mesh.castShadow = true;

        pivot.add(mesh);

        root.add(pivot);

        return pivot;

    }

    function createLeg(x) {

        const pivot = new THREE.Group();

        pivot.position.set(x, 0.91, 0);

        const mesh = new THREE.Mesh(
            new THREE.CapsuleGeometry(
                0.14,
                0.65,
                4,
                10
            ),
            pants
        );

        mesh.position.y = -0.35;

        mesh.castShadow = true;

        pivot.add(mesh);

        const foot = new THREE.Group();

        foot.position.set(
            0,
            -0.72,
            -0.08
        );

        const shoe = new THREE.Mesh(
            new THREE.BoxGeometry(
                0.29,
                0.15,
                0.43
            ),
            shoes
        );

        shoe.position.z = -0.08;

        shoe.castShadow = true;

        foot.add(shoe);

        pivot.add(foot);

        root.add(pivot);

        return {
            pivot,
            foot
        };

    }

    const leftArm = createArm(-0.49);
    const rightArm = createArm(0.49);

    const leftLeg = createLeg(-0.19);
    const rightLeg = createLeg(0.19);

    root.traverse((object) => {

        if (!object.isMesh) return;

        object.castShadow = true;
        object.receiveShadow = true;

    });

    return {

        group: root,

        parts: {

            torso,

            head,

            leftArm,

            rightArm,

            leftLeg: leftLeg.pivot,

            rightLeg: rightLeg.pivot,

            leftFoot: leftLeg.foot,

            rightFoot: rightLeg.foot

        }

    };

}

// ============================================================
// END OF PROCEDURAL ANIMATION
// ============================================================
