
export class VehiclePhysics {
    constructor(world, RAPIER, options = {}) {
        if (!world || !RAPIER) {
            throw new Error("VehiclePhysics: world ve RAPIER gerekli.");
        }

        this.world = world;
        this.RAPIER = RAPIER;

        this.options = {
            position: { x: 0, y: 2, z: 0 },
            mass: 1200,
            engineForce: 2200,
            brakeForce: 35,
            maxSteering: 0.48,
            suspensionLength: 0.35,
            wheelRadius: 0.38,
            chassisWidth: 0.95,
            chassisHeight: 0.35,
            chassisLength: 1.8,
            forwardAxis: 0,
            ...options
        };

        this.input = {
            throttle: 0,
            brake: 0,
            steering: 0,
            handbrake: false
        };

        this.destroyed = false;

        this.createChassis();
        this.createController();
    }

    createChassis() {
        const R = this.RAPIER;
        const p = this.options.position;

        const bodyDesc = R.RigidBodyDesc.dynamic()
            .setTranslation(p.x, p.y, p.z)
            .setCanSleep(false)
            .setLinearDamping(0.08)
            .setAngularDamping(1.8);

        this.body = this.world.createRigidBody(bodyDesc);

        const colliderDesc = R.ColliderDesc.cuboid(
            this.options.chassisLength,
            this.options.chassisHeight,
            this.options.chassisWidth
        )
            .setDensity(this.options.mass / 10)
            .setFriction(1.2)
            .setRestitution(0.05);

        this.collider = this.world.createCollider(
            colliderDesc,
            this.body
        );
    }

    createController() {
        const R = this.RAPIER;

        this.controller = this.world.createVehicleController(this.body);

        const o = this.options;

        // Rapier varsayılan olarak X eksenini ileri kabul eder.
        this.controller.indexUpAxis = 1;

        const wheelPositions = [
            { x: o.chassisLength * 0.72, y: -o.chassisHeight, z: o.chassisWidth },
            { x: o.chassisLength * 0.72, y: -o.chassisHeight, z: -o.chassisWidth },
            { x: -o.chassisLength * 0.72, y: -o.chassisHeight, z: o.chassisWidth },
            { x: -o.chassisLength * 0.72, y: -o.chassisHeight, z: -o.chassisWidth }
        ];

        for (const position of wheelPositions) {
            this.controller.addWheel(
                position,
                { x: 0, y: -1, z: 0 },
                { x: 0, y: 0, z: 1 },
                o.suspensionLength,
                o.wheelRadius
            );
        }

        for (let i = 0; i < this.controller.numWheels(); i++) {
            this.controller.setWheelSuspensionStiffness(i, 100);
            this.controller.setWheelSuspensionCompression(i, 10);
            this.controller.setWheelSuspensionRelaxation(i, 10);
        }

        this.frontWheels = [0, 1];
        this.rearWheels = [2, 3];
    }

    setInput(input = {}) {
        this.input.throttle = this.clamp(input.throttle ?? 0, -1, 1);
        this.input.brake = this.clamp(input.brake ?? 0, 0, 1);
        this.input.steering = this.clamp(input.steering ?? 0, -1, 1);
        this.input.handbrake = Boolean(input.handbrake);
    }

    update(dt) {
        if (this.destroyed) return;

        const delta = Math.min(Math.max(dt, 0), 0.05);
        if (delta <= 0) return;

        const throttle = this.input.throttle;
        const brake = this.input.brake;
        const steering = this.input.steering;

        const engine = throttle * this.options.engineForce;
        const brakePower = this.input.handbrake
            ? this.options.brakeForce * 2
            : brake * this.options.brakeForce;

        // Motor gücü arka tekerleklere uygulanır.
        for (const wheel of this.rearWheels) {
            this.controller.setWheelEngineForce(wheel, engine);
        }

        // Direksiyon ön tekerleklerde çalışır.
        for (const wheel of this.frontWheels) {
            this.controller.setWheelSteering(
                wheel,
                steering * this.options.maxSteering
            );
        }

        for (let i = 0; i < this.controller.numWheels(); i++) {
            this.controller.setWheelBrake(i, brakePower);
        }

        // Bu fonksiyon world.step() çağrısından ÖNCE çalıştırılmalıdır.
        this.controller.updateVehicle(
            delta,
            this.RAPIER.QueryFilterFlags.EXCLUDE_DYNAMIC
        );
    }

    getSpeed() {
        if (this.destroyed) return 0;

        return Math.abs(this.controller.currentVehicleSpeed()) * 3.6;
    }

    getBody() {
        return this.body;
    }

    getPosition() {
        return this.body.translation();
    }

    getRotation() {
        return this.body.rotation();
    }

    setPosition(x, y, z) {
        if (this.destroyed) return;

        this.body.setTranslation({ x, y, z }, true);
        this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
        this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    }

    clamp(value, min, max) {
        return Math.max(min, Math.min(max, value));
    }

    dispose() {
        if (this.destroyed) return;

        this.destroyed = true;

        if (this.body && this.world.getRigidBody(this.body.handle)) {
            this.world.removeRigidBody(this.body);
        }

        this.controller = null;
        this.collider = null;
        this.body = null;
    }
}
