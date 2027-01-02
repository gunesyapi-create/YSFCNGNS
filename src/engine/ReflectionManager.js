
import * as THREE from "three";

// ============================================================
// GÜNEŞ OPEN WORLD
// DYNAMIC REFLECTION MANAGER
// BUILD 0.3.0
//
// WEBGPU / WEBGL 2
// REFLECTION PROBES
// CUBE MAPPING
// ENVIRONMENT REFLECTION
// DYNAMIC MATERIAL UPDATES
// ============================================================

export class ReflectionManager {

    constructor(renderer, scene, options = {}) {

        if (!renderer || !scene?.isScene) {
            throw new Error(
                "ReflectionManager renderer ve scene gerektirir."
            );
        }

        this.renderer = renderer;
        this.scene = scene;

        this.options = {
            resolution: 256,
            near: 0.1,
            far: 1500,
            updateInterval: 0.25,
            maxUpdatesPerFrame: 1,
            envMapIntensity: 1,
            generateMipmaps: true,
            ...options
        };

        this.probes = new Map();
        this.materialBindings = new Map();

        this.nextId = 1;

        this.enabled = true;
        this.disposed = false;
        this.updating = false;

        this.statistics = {
            probes: 0,
            updates: 0,
            materials: 0,
            lastUpdateTime: 0
        };

        this.temporaryPosition = new THREE.Vector3();

    }

    // ========================================================
    // CREATE REFLECTION PROBE
    // ========================================================

    createProbe(options = {}) {

        this.checkDisposed();

        const id = options.id ||
            "reflection_" + this.nextId++;

        if (this.probes.has(id)) {
            throw new Error(
                "Reflection Probe zaten mevcut: " + id
            );
        }

        const resolution = THREE.MathUtils.clamp(
            options.resolution ?? this.options.resolution,
            32,
            2048
        );

        const renderTarget = new THREE.CubeRenderTarget(
            resolution,
            {
                generateMipmaps:
                    options.generateMipmaps ??
                    this.options.generateMipmaps,

                minFilter: THREE.LinearMipmapLinearFilter
            }
        );

        const camera = new THREE.CubeCamera(
            options.near ?? this.options.near,
            options.far ?? this.options.far,
            renderTarget
        );

        camera.position.set(0, 0, 0);

        this.scene.add(camera);

        const probe = {

            id,

            camera,

            renderTarget,

            texture: renderTarget.texture,

            position: new THREE.Vector3(
                ...(options.position || [0, 2, 0])
            ),

            offset: new THREE.Vector3(
                ...(options.offset || [0, 0, 0])
            ),

            follow: options.follow || null,

            exclude: new Set(
                options.exclude || []
            ),

            objects: new Set(
                options.objects || []
            ),

            updateInterval:
                options.updateInterval ??
                this.options.updateInterval,

            elapsed: 0,

            intensity:
                options.intensity ??
                this.options.envMapIntensity,

            active: true,

            resolution,

            lastUpdate: 0,

            updateOnMove:
                options.updateOnMove ?? true

        };

        this.probes.set(id, probe);

        for (const object of probe.objects) {
            this.bindObject(object, id);
        }

        this.statistics.probes =
            this.probes.size;

        return probe;

    }

    // ========================================================
    // BIND OBJECT TO REFLECTION PROBE
    // ========================================================

    bindObject(object, probeId, options = {}) {

        this.checkDisposed();

        const probe = this.probes.get(probeId);

        if (!probe) {
            throw new Error(
                "Reflection Probe bulunamadı: " + probeId
            );
        }

        if (!object?.isObject3D) {
            throw new Error(
                "Geçerli THREE.Object3D gerekli."
            );
        }

        probe.objects.add(object);

        object.traverse((child) => {

            if (!child.isMesh || !child.material) {
                return;
            }

            const materials = Array.isArray(child.material)
                ? child.material
                : [child.material];

            for (const material of materials) {

                this.bindMaterial(
                    material,
                    probeId,
                    options
                );

            }

        });

        return true;

    }

    // ========================================================
    // BIND MATERIAL
    // ========================================================

    bindMaterial(material, probeId, options = {}) {

        this.checkDisposed();

        const probe = this.probes.get(probeId);

        if (!probe) {
            throw new Error(
                "Reflection Probe bulunamadı."
            );
        }

        if (!material) {
            throw new Error(
                "Geçerli material gerekli."
            );
        }

        if (
            !(
                material.isMeshStandardMaterial ||
                material.isMeshPhysicalMaterial
            )
        ) {

            console.warn(
                "Reflection için Standard veya Physical Material önerilir."
            );

        }

        if (!this.materialBindings.has(material)) {

            this.materialBindings.set(material, {

                originalEnvMap: material.envMap,

                originalIntensity:
                    material.envMapIntensity,

                probeId,

                intensity:
                    options.intensity ??
                    probe.intensity

            });

        } else {

            const binding =
                this.materialBindings.get(material);

            binding.probeId = probeId;

            binding.intensity =
                options.intensity ??
                probe.intensity;

        }

        material.envMap = probe.texture;

        if ("envMapIntensity" in material) {

            material.envMapIntensity =
                options.intensity ??
                probe.intensity;

        }

        material.needsUpdate = true;

        this.statistics.materials =
            this.materialBindings.size;

        return material;

    }

    // ========================================================
    // UNBIND MATERIAL
    // ========================================================

    unbindMaterial(material) {

        const binding =
            this.materialBindings.get(material);

        if (!binding) return false;

        material.envMap = binding.originalEnvMap;

        if ("envMapIntensity" in material) {

            material.envMapIntensity =
                binding.originalIntensity;

        }

        material.needsUpdate = true;

        this.materialBindings.delete(material);

        this.statistics.materials =
            this.materialBindings.size;

        return true;

    }

    // ========================================================
    // UPDATE PROBE POSITION
    // ========================================================

    setProbePosition(id, position) {

        const probe = this.probes.get(id);

        if (!probe) return false;

        if (position.isVector3) {

            probe.position.copy(position);

        } else {

            probe.position.set(
                position[0],
                position[1],
                position[2]
            );

        }

        return true;

    }

    // ========================================================
    // FOLLOW OBJECT
    // ========================================================

    setFollowObject(id, object, offset = [0, 0, 0]) {

        const probe = this.probes.get(id);

        if (!probe) return false;

        if (!object?.isObject3D) {

            throw new Error(
                "Geçerli takip nesnesi gerekli."
            );

        }

        probe.follow = object;

        probe.offset.set(
            offset[0],
            offset[1],
            offset[2]
        );

        probe.updateOnMove = true;

        return true;

    }

    // ========================================================
    // EXCLUDE OBJECT
    // ========================================================

    excludeObject(id, object) {

        const probe = this.probes.get(id);

        if (!probe) return false;

        probe.exclude.add(object);

        return true;

    }

    // ========================================================
    // INCLUDE OBJECT
    // ========================================================

    includeObject(id, object) {

        const probe = this.probes.get(id);

        if (!probe) return false;

        probe.exclude.delete(object);

        return true;

    }

    // ========================================================
    // TEMPORARILY HIDE REFLECTION OBJECTS
    // ========================================================

    hideReflectionObjects(probe) {

        const states = [];

        for (const object of probe.exclude) {

            states.push({
                object,
                visible: object.visible
            });

            object.visible = false;

        }

        return states;

    }

    restoreReflectionObjects(states) {

        for (const state of states) {

            state.object.visible =
                state.visible;

        }

    }

    // ========================================================
    // UPDATE SINGLE REFLECTION PROBE
    // ========================================================

    updateProbe(probe) {

        if (!probe.active) return false;

        if (this.updating) return false;

        this.updating = true;

        let visibilityStates = [];

        try {

            if (
                probe.follow &&
                probe.updateOnMove
            ) {

                probe.follow.getWorldPosition(
                    this.temporaryPosition
                );

                probe.position.copy(
                    this.temporaryPosition
                );

                probe.position.add(
                    probe.offset
                );

            }

            probe.camera.position.copy(
                probe.position
            );

            probe.camera.updateMatrixWorld(true);

            // Exclude self-reflecting objects

            visibilityStates =
                this.hideReflectionObjects(probe);

            // Render six directions into cube target

            probe.camera.update(
                this.renderer,
                this.scene
            );

            probe.lastUpdate = performance.now();

            this.statistics.updates++;

            return true;

        } catch (error) {

            console.error(
                "Reflection Probe update failed:",
                probe.id,
                error
            );

            return false;

        } finally {

            this.restoreReflectionObjects(
                visibilityStates
            );

            this.updating = false;

        }

    }

    // ========================================================
    // UPDATE ALL PROBES
    // ========================================================

    update(delta) {

        this.checkDisposed();

        if (!this.enabled || this.updating) {
            return;
        }

        const dt = Math.min(delta, 0.05);

        let updated = 0;

        const maximumUpdates =
            this.options.maxUpdatesPerFrame;

        for (const probe of this.probes.values()) {

            if (!probe.active) continue;

            probe.elapsed += dt;

            if (probe.elapsed < probe.updateInterval) {
                continue;
            }

            probe.elapsed = 0;

            const success = this.updateProbe(probe);

            if (success) {
                updated++;
            }

            if (updated >= maximumUpdates) {
                break;
            }

        }

        this.statistics.lastUpdateTime =
            performance.now();

    }

    // ========================================================
    // FORCE REFRESH
    // ========================================================

    refresh(id) {

        const probe = this.probes.get(id);

        if (!probe) {
            return false;
        }

        return this.updateProbe(probe);

    }

    refreshAll() {

        if (this.updating) return;

        let updated = 0;

        for (const probe of this.probes.values()) {

            if (!probe.active) continue;

            if (this.updateProbe(probe)) {
                updated++;
            }

        }

        return updated;

    }

    // ========================================================
    // SET UPDATE RATE
    // ========================================================

    setUpdateInterval(id, seconds) {

        const probe = this.probes.get(id);

        if (!probe) return false;

        probe.updateInterval = Math.max(
            0.05,
            seconds
        );

        return true;

    }

    // ========================================================
    // SET REFLECTION INTENSITY
    // ========================================================

    setIntensity(id, intensity) {

        const probe = this.probes.get(id);

        if (!probe) return false;

        probe.intensity = THREE.MathUtils.clamp(
            intensity,
            0,
            5
        );

        for (const [material, binding] of this.materialBindings) {

            if (binding.probeId !== id) continue;

            binding.intensity = probe.intensity;

            if ("envMapIntensity" in material) {

                material.envMapIntensity =
                    probe.intensity;

            }

        }

        return true;

    }

    // ========================================================
    // ENABLE / DISABLE PROBE
    // ========================================================

    setProbeEnabled(id, enabled) {

        const probe = this.probes.get(id);

        if (!probe) return false;

        probe.active = Boolean(enabled);

        return true;

    }

    // ========================================================
    // GLOBAL ENABLE / DISABLE
    // ========================================================

    setEnabled(enabled) {

        this.enabled = Boolean(enabled);

    }

    // ========================================================
    // REMOVE PROBE
    // ========================================================

    removeProbe(id) {

        const probe = this.probes.get(id);

        if (!probe) return false;

        for (const object of probe.objects) {

            object.traverse((child) => {

                if (!child.isMesh) return;

                const materials = Array.isArray(child.material)
                    ? child.material
                    : [child.material];

                for (const material of materials) {

                    const binding =
                        this.materialBindings.get(material);

                    if (
                        binding &&
                        binding.probeId === id
                    ) {

                        this.unbindMaterial(material);

                    }

                }

            });

        }

        this.scene.remove(probe.camera);

        probe.renderTarget.dispose();

        probe.objects.clear();

        probe.exclude.clear();

        this.probes.delete(id);

        this.statistics.probes =
            this.probes.size;

        return true;

    }

    // ========================================================
    // STATISTICS
    // ========================================================

    getStatistics() {

        return {
            probes: this.probes.size,
            materials: this.materialBindings.size,
            updates: this.statistics.updates,
            enabled: this.enabled
        };

    }

    // ========================================================
    // ERROR CHECK
    // ========================================================

    checkDisposed() {

        if (this.disposed) {

            throw new Error(
                "ReflectionManager dispose edildi."
            );

        }

    }

    // ========================================================
    // DISPOSE
    // ========================================================

    dispose() {

        if (this.disposed) return;

        for (const id of [...this.probes.keys()]) {

            this.removeProbe(id);

        }

        for (const material of [
            ...this.materialBindings.keys()
        ]) {

            this.unbindMaterial(material);

        }

        this.probes.clear();

        this.materialBindings.clear();

        this.disposed = true;

        console.info(
            "GÜNEŞ REFLECTION MANAGER DISPOSED"
        );

    }

}

// ============================================================
// END OF REFLECTION MANAGER
// ============================================================
