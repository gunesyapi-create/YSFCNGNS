
import * as THREE from "three";

// ============================================================
// GÜNEŞ OPEN WORLD
// TRAFFIC AI SYSTEM
// BUILD 0.3.0
// LANE FOLLOWING / PATHFINDING / COLLISION AVOIDANCE
// ============================================================

export class TrafficAI {

    constructor(scene, options = {}) {

        if (!scene?.isScene) {
            throw new Error("TrafficAI geçerli THREE.Scene bekliyor.");
        }

        this.scene = scene;

        this.options = {
            maxVehicles: 50,
            defaultSpeed: 14,
            acceleration: 5,
            braking: 10,
            steeringResponse: 4,
            waypointRadius: 5,
            safeDistance: 12,
            stopDistance: 24,
            laneOffset: 3.5,
            worldSize: 820,
            roadWidth: 18,
            trafficLights: true,
            ...options
        };

        this.vehicles = new Map();
        this.routes = new Map();
        this.trafficLights = new Map();
        this.obstacles = new Map();

        this.nextVehicleId = 1;

        this.enabled = true;
        this.disposed = false;

        this.elapsedTime = 0;

        this.statistics = {
            activeVehicles: 0,
            totalVehicles: 0,
            stoppedVehicles: 0,
            trafficLights: 0,
            collisionsAvoided: 0
        };

    }

    // ========================================================
    // UTILITY
    // ========================================================

    clamp(value, min, max) {
        return Math.max(min, Math.min(max, value));
    }

    angleDifference(current, target) {
        return Math.atan2(
            Math.sin(target - current),
            Math.cos(target - current)
        );
    }

    // ========================================================
    // GRID ROUTE GENERATION
    // ========================================================

    createGridRoutes(coordinates, options = {}) {

        this.checkDisposed();

        const edge = options.edge ??
            this.options.worldSize / 2 - 25;

        const lane = options.laneOffset ??
            this.options.laneOffset;

        const routes = [];

        for (const coordinate of coordinates) {

            // Northbound traffic

            routes.push(
                this.addRoute(
                    `vertical_${coordinate}_north`,
                    [
                        [coordinate + lane, 0, -edge],
                        [coordinate + lane, 0, edge]
                    ],
                    {
                        loop: true,
                        speedLimit: options.speedLimit ?? 18
                    }
                )
            );

            // Southbound traffic

            routes.push(
                this.addRoute(
                    `vertical_${coordinate}_south`,
                    [
                        [coordinate - lane, 0, edge],
                        [coordinate - lane, 0, -edge]
                    ],
                    {
                        loop: true,
                        speedLimit: options.speedLimit ?? 18
                    }
                )
            );

            // Eastbound traffic

            routes.push(
                this.addRoute(
                    `horizontal_${coordinate}_east`,
                    [
                        [-edge, 0, coordinate - lane],
                        [edge, 0, coordinate - lane]
                    ],
                    {
                        loop: true,
                        speedLimit: options.speedLimit ?? 18
                    }
                )
            );

            // Westbound traffic

            routes.push(
                this.addRoute(
                    `horizontal_${coordinate}_west`,
                    [
                        [edge, 0, coordinate + lane],
                        [-edge, 0, coordinate + lane]
                    ],
                    {
                        loop: true,
                        speedLimit: options.speedLimit ?? 18
                    }
                )
            );

        }

        return routes;

    }

    // ========================================================
    // ROUTE REGISTRATION
    // ========================================================

    addRoute(id, points, options = {}) {

        this.checkDisposed();

        if (!Array.isArray(points) || points.length < 2) {
            throw new Error("Rota en az iki waypoint içermeli.");
        }

        const waypoints = points.map((point) => {

            if (
                !Array.isArray(point) ||
                point.length < 3
            ) {
                throw new Error("Geçersiz waypoint.");
            }

            return new THREE.Vector3(
                point[0],
                point[1],
                point[2]
            );

        });

        const route = {
            id,
            points: waypoints,
            loop: options.loop ?? true,
            speedLimit: options.speedLimit ?? this.options.defaultSpeed,
            waypointRadius: options.waypointRadius ??
                this.options.waypointRadius
        };

        this.routes.set(id, route);

        return route;

    }

    // ========================================================
    // VEHICLE FACTORY
    // ========================================================

    createVehicleModel(options = {}) {

        const group = new THREE.Group();

        const paint = new THREE.MeshPhysicalMaterial({
            color: options.color ?? 0x9b2635,
            metalness: 0.55,
            roughness: 0.25,
            clearcoat: 1,
            clearcoatRoughness: 0.12
        });

        const glass = new THREE.MeshPhysicalMaterial({
            color: 0x182d40,
            metalness: 0.3,
            roughness: 0.15,
            transparent: true,
            opacity: 0.92
        });

        const rubber = new THREE.MeshStandardMaterial({
            color: 0x111317,
            roughness: 0.94
        });

        const rim = new THREE.MeshStandardMaterial({
            color: 0xaeb9c5,
            metalness: 0.9,
            roughness: 0.25
        });

        // Main body

        const body = new THREE.Mesh(
            new THREE.BoxGeometry(1.9, 0.58, 3.9),
            paint
        );

        body.position.y = 0.76;
        body.castShadow = true;
        body.receiveShadow = true;

        group.add(body);

        // Cabin

        const cabin = new THREE.Mesh(
            new THREE.BoxGeometry(1.52, 0.7, 1.9),
            glass
        );

        cabin.position.set(0, 1.36, 0.1);
        cabin.castShadow = true;

        group.add(cabin);

        // Wheels

        const wheels = [];

        for (const x of [-0.98, 0.98]) {

            for (const z of [-1.25, 1.25]) {

                const wheel = new THREE.Group();

                wheel.position.set(
                    x,
                    0.37,
                    z
                );

                const tire = new THREE.Mesh(
                    new THREE.CylinderGeometry(
                        0.34,
                        0.34,
                        0.22,
                        20
                    ),
                    rubber
                );

                tire.rotation.z = Math.PI / 2;

                wheel.add(tire);

                const rimMesh = new THREE.Mesh(
                    new THREE.CylinderGeometry(
                        0.19,
                        0.19,
                        0.24,
                        16
                    ),
                    rim
                );

                rimMesh.rotation.z = Math.PI / 2;

                wheel.add(rimMesh);

                group.add(wheel);

                wheels.push(wheel);

            }

        }

        // Headlights

        const headlightMaterial = new THREE.MeshBasicMaterial({
            color: 0xfff1c9
        });

        for (const x of [-0.65, 0.65]) {

            const light = new THREE.Mesh(
                new THREE.BoxGeometry(0.35, 0.13, 0.08),
                headlightMaterial
            );

            light.position.set(
                x,
                0.82,
                -1.96
            );

            group.add(light);

        }

        // Taillights

        const taillightMaterial = new THREE.MeshBasicMaterial({
            color: 0xf32335
        });

        for (const x of [-0.65, 0.65]) {

            const light = new THREE.Mesh(
                new THREE.BoxGeometry(0.32, 0.13, 0.08),
                taillightMaterial
            );

            light.position.set(
                x,
                0.82,
                1.96
            );

            group.add(light);

        }

        group.traverse((object) => {

            if (!object.isMesh) return;

            object.castShadow = true;
            object.receiveShadow = true;

        });

        group.userData.trafficWheels = wheels;

        return group;

    }

    // ========================================================
    // ADD TRAFFIC VEHICLE
    // ========================================================

    addVehicle(model, options = {}) {

        this.checkDisposed();

        if (!model?.isObject3D) {
            throw new Error("Geçerli araç modeli gerekli.");
        }

        if (this.vehicles.size >= this.options.maxVehicles) {
            throw new Error("Trafik araç kapasitesi dolu.");
        }

        const route = typeof options.route === "string"
            ? this.routes.get(options.route)
            : options.route;

        if (!route || route.points.length < 2) {
            throw new Error("Geçerli trafik rotası gerekli.");
        }

        const id = this.nextVehicleId++;

        const vehicle = {

            id,

            model,

            route,

            waypointIndex: options.waypointIndex ?? 0,

            speed: options.speed ?? 0,

            maximumSpeed: options.maximumSpeed ??
                route.speedLimit,

            acceleration: options.acceleration ??
                this.options.acceleration,

            braking: options.braking ??
                this.options.braking,

            length: options.length ?? 4.2,

            width: options.width ?? 1.9,

            steering: 0,

            enabled: true,

            stopped: false,

            distanceTravelled: 0,

            wheels: model.userData.trafficWheels || [],

            randomSpeedFactor: options.randomSpeedFactor ?? 1

        };

        if (options.position) {

            model.position.set(
                options.position[0],
                options.position[1],
                options.position[2]
            );

        } else {

            model.position.copy(
                route.points[vehicle.waypointIndex]
            );

        }

        this.scene.add(model);

        this.vehicles.set(id, vehicle);

        this.statistics.totalVehicles++;

        this.updateStatistics();

        return id;

    }

    // ========================================================
    // CREATE AND ADD VEHICLE
    // ========================================================

    spawnVehicle(options = {}) {

        const route = options.route ??
            this.routes.values().next().value;

        if (!route) {
            throw new Error("Önce trafik rotası oluşturulmalı.");
        }

        const model = this.createVehicleModel({
            color: options.color
        });

        const id = this.addVehicle(
            model,
            {
                ...options,
                route
            }
        );

        return id;

    }

    // ========================================================
    // REMOVE VEHICLE
    // ========================================================

    removeVehicle(id, dispose = true) {

        const vehicle = this.vehicles.get(id);

        if (!vehicle) return false;

        this.scene.remove(vehicle.model);

        if (dispose) {

            vehicle.model.traverse((object) => {

                if (!object.isMesh) return;

                object.geometry.dispose();

                if (Array.isArray(object.material)) {

                    object.material.forEach((material) => {
                        material.dispose();
                    });

                } else if (object.material) {

                    object.material.dispose();

                }

            });

        }

        this.vehicles.delete(id);

        this.updateStatistics();

        return true;

    }

    // ========================================================
    // TRAFFIC LIGHT REGISTRATION
    // ========================================================

    addTrafficLight(id, position, options = {}) {

        const light = {

            id,

            position: new THREE.Vector3(
                position[0],
                position[1] ?? 0,
                position[2]
            ),

            greenAxis: options.greenAxis ?? "z",

            duration: options.duration ?? 12,

            elapsed: 0,

            yellowDuration: options.yellowDuration ?? 2,

            phase: "GREEN",

            enabled: true

        };

        this.trafficLights.set(id, light);

        this.statistics.trafficLights++;

        return light;

    }

    // ========================================================
    // TRAFFIC LIGHT UPDATE
    // ========================================================

    updateTrafficLights(delta) {

        if (!this.options.trafficLights) return;

        for (const light of this.trafficLights.values()) {

            if (!light.enabled) continue;

            light.elapsed += delta;

            if (light.phase === "GREEN") {

                if (light.elapsed >= light.duration) {

                    light.elapsed = 0;

                    light.phase = "YELLOW";

                }

            } else if (light.phase === "YELLOW") {

                if (light.elapsed >= light.yellowDuration) {

                    light.elapsed = 0;

                    light.phase = "RED";

                }

            } else if (light.phase === "RED") {

                if (light.elapsed >= light.yellowDuration) {

                    light.elapsed = 0;

                    light.phase = "GREEN";

                    light.greenAxis =
                        light.greenAxis === "z" ? "x" : "z";

                }

            }

        }

    }

    // ========================================================
    // OBSTACLE REGISTRATION
    // ========================================================

    addObstacle(id, object, radius = 2) {

        if (!object?.isObject3D) {
            throw new Error("Geçerli obstacle nesnesi gerekli.");
        }

        this.obstacles.set(id, {
            id,
            object,
            radius
        });

    }

    removeObstacle(id) {

        return this.obstacles.delete(id);

    }

    // ========================================================
    // TRAFFIC LIGHT CHECK
    // ========================================================

    getTrafficLightSpeed(vehicle, direction) {

        if (!this.options.trafficLights) {
            return Infinity;
        }

        let targetSpeed = Infinity;

        for (const light of this.trafficLights.values()) {

            if (!light.enabled) continue;

            const difference = light.position.clone().sub(
                vehicle.model.position
            );

            const distanceAhead = difference.dot(direction);

            const lateral = new THREE.Vector3(
                -direction.z,
                0,
                direction.x
            );

            const lateralDistance = Math.abs(
                difference.dot(lateral)
            );

            if (
                distanceAhead < 0 ||
                distanceAhead > this.options.stopDistance ||
                lateralDistance > 5
            ) {
                continue;
            }

            const axis = Math.abs(direction.x) >
                Math.abs(direction.z) ? "x" : "z";

            const isGreen =
                light.phase === "GREEN" &&
                light.greenAxis === axis;

            if (!isGreen) {

                const allowedDistance = Math.max(
                    0,
                    distanceAhead - 3
                );

                const speed = Math.sqrt(
                    2 *
                    vehicle.braking *
                    allowedDistance
                );

                targetSpeed = Math.min(
                    targetSpeed,
                    speed
                );

            }

        }

        return targetSpeed;

    }

    // ========================================================
    // VEHICLE FOLLOWING / COLLISION AVOIDANCE
    // ========================================================

    getFollowingSpeed(vehicle, direction) {

        let targetSpeed = Infinity;

        for (const other of this.vehicles.values()) {

            if (
                other.id === vehicle.id ||
                !other.enabled
            ) {
                continue;
            }

            const difference =
                other.model.position.clone().sub(
                    vehicle.model.position
                );

            const distanceAhead = difference.dot(direction);

            const lateral = new THREE.Vector3(
                -direction.z,
                0,
                direction.x
            );

            const lateralDistance = Math.abs(
                difference.dot(lateral)
            );

            if (
                distanceAhead <= 0 ||
                distanceAhead > this.options.safeDistance * 2 ||
                lateralDistance > vehicle.width
            ) {
                continue;
            }

            const safeDistance =
                this.options.safeDistance;

            const availableDistance = Math.max(
                0,
                distanceAhead -
                vehicle.length
            );

            const followingSpeed = Math.sqrt(
                2 *
                vehicle.braking *
                availableDistance
            );

            targetSpeed = Math.min(
                targetSpeed,
                followingSpeed
            );

            if (availableDistance < safeDistance) {
                this.statistics.collisionsAvoided++;
            }

        }

        return targetSpeed;

    }

    // ========================================================
    // OBSTACLE AVOIDANCE
    // ========================================================

    getObstacleSpeed(vehicle, direction) {

        let targetSpeed = Infinity;

        for (const obstacle of this.obstacles.values()) {

            const difference =
                obstacle.object.position.clone().sub(
                    vehicle.model.position
                );

            const distanceAhead = difference.dot(direction);

            const lateral = new THREE.Vector3(
                -direction.z,
                0,
                direction.x
            );

            const lateralDistance = Math.abs(
                difference.dot(lateral)
            );

            if (
                distanceAhead <= 0 ||
                distanceAhead > this.options.stopDistance ||
                lateralDistance > obstacle.radius + vehicle.width / 2
            ) {
                continue;
            }

            const availableDistance = Math.max(
                0,
                distanceAhead - obstacle.radius
            );

            targetSpeed = Math.min(
                targetSpeed,
                Math.sqrt(
                    2 *
                    vehicle.braking *
                    availableDistance
                )
            );

        }

        return targetSpeed;

    }

    // ========================================================
    // WAYPOINT MANAGEMENT
    // ========================================================

    getTargetWaypoint(vehicle) {

        const points = vehicle.route.points;

        if (vehicle.waypointIndex >= points.length) {

            vehicle.waypointIndex = 0;

        }

        return points[vehicle.waypointIndex];

    }

    advanceWaypoint(vehicle) {

        vehicle.waypointIndex++;

        if (vehicle.waypointIndex >= vehicle.route.points.length) {

            if (vehicle.route.loop) {

                vehicle.waypointIndex = 0;

            } else {

                vehicle.waypointIndex =
                    vehicle.route.points.length - 1;

                vehicle.speed = 0;
                vehicle.stopped = true;

            }

        }

    }

    // ========================================================
    // LANE FOLLOWING
    // ========================================================

    updateVehicle(vehicle, delta) {

        if (!vehicle.enabled) return;

        const target = this.getTargetWaypoint(vehicle);

        const difference = target.clone().sub(
            vehicle.model.position
        );

        difference.y = 0;

        const distance = difference.length();

        if (distance < vehicle.route.waypointRadius) {

            this.advanceWaypoint(vehicle);

        }

        const nextTarget = this.getTargetWaypoint(vehicle);

        const direction = nextTarget.clone().sub(
            vehicle.model.position
        );

        direction.y = 0;

        const directionLength = direction.length();

        if (directionLength < 0.001) return;

        direction.normalize();

        // Traffic light speed limit

        const lightSpeed = this.getTrafficLightSpeed(
            vehicle,
            direction
        );

        // Vehicle following speed limit

        const followingSpeed = this.getFollowingSpeed(
            vehicle,
            direction
        );

        // Obstacle speed limit

        const obstacleSpeed = this.getObstacleSpeed(
            vehicle,
            direction
        );

        const targetSpeed = Math.min(
            vehicle.maximumSpeed,
            lightSpeed,
            followingSpeed,
            obstacleSpeed
        ) * vehicle.randomSpeedFactor;

        const accelerating =
            targetSpeed > vehicle.speed;

        const rate = accelerating
            ? vehicle.acceleration
            : vehicle.braking;

        vehicle.speed = THREE.MathUtils.damp(
            vehicle.speed,
            targetSpeed,
            rate,
            delta
        );

        vehicle.stopped = vehicle.speed < 0.25;

        if (!vehicle.stopped) {

            vehicle.model.position.addScaledVector(
                direction,
                vehicle.speed * delta
            );

        }

        // Smooth steering

        const desiredRotation = Math.atan2(
            -direction.x,
            -direction.z
        );

        const angle = this.angleDifference(
            vehicle.model.rotation.y,
            desiredRotation
        );

        vehicle.model.rotation.y +=
            angle *
            Math.min(
                1,
                delta * this.options.steeringResponse
            );

        // Wheel animation

        for (const wheel of vehicle.wheels) {

            wheel.rotation.x -=
                vehicle.speed * delta / 0.34;

        }

        vehicle.distanceTravelled +=
            vehicle.speed * delta;

    }

    // ========================================================
    // UPDATE ALL TRAFFIC
    // ========================================================

    update(delta) {

        this.checkDisposed();

        if (!this.enabled) return;

        const dt = Math.min(delta, 0.05);

        this.elapsedTime += dt;

        this.updateTrafficLights(dt);

        for (const vehicle of this.vehicles.values()) {

            this.updateVehicle(vehicle, dt);

        }

        this.updateStatistics();

    }

    // ========================================================
    // VEHICLE STATISTICS
    // ========================================================

    updateStatistics() {

        let stopped = 0;

        for (const vehicle of this.vehicles.values()) {

            if (vehicle.stopped) {
                stopped++;
            }

        }

        this.statistics.activeVehicles =
            this.vehicles.size;

        this.statistics.stoppedVehicles =
            stopped;

    }

    getStatistics() {

        return {
            ...this.statistics
        };

    }

    // ========================================================
    // ENABLE / DISABLE TRAFFIC
    // ========================================================

    setEnabled(enabled) {

        this.enabled = Boolean(enabled);

        for (const vehicle of this.vehicles.values()) {

            vehicle.model.visible = this.enabled;

        }

    }

    // ========================================================
    // REMOVE ALL VEHICLES
    // ========================================================

    removeAllVehicles() {

        for (const id of [...this.vehicles.keys()]) {

            this.removeVehicle(id);

        }

    }

    // ========================================================
    // ERROR CHECK
    // ========================================================

    checkDisposed() {

        if (this.disposed) {

            throw new Error(
                "TrafficAI dispose edildi."
            );

        }

    }

    // ========================================================
    // DISPOSE
    // ========================================================

    dispose() {

        if (this.disposed) return;

        this.removeAllVehicles();

        this.routes.clear();
        this.trafficLights.clear();
        this.obstacles.clear();

        this.disposed = true;

        console.info(
            "GÜNEŞ TRAFFIC AI DISPOSED"
        );

    }

}

// ============================================================
// END OF TRAFFIC AI
// ============================================================
