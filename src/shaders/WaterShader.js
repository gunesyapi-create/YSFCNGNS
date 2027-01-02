
import * as THREE from "three";

import { WaterMesh } from "three/addons/objects/WaterMesh.js";

import {
    Fn,
    positionLocal,
    sin,
    cos,
    time,
    vec3,
    uniform
} from "three/tsl";

// ============================================================
// GÜNEŞ OPEN WORLD
// ADVANCED WATER SHADER
// BUILD 0.3.0
//
// WEBGPU / TSL
// DYNAMIC REFLECTION
// VERTEX DISPLACEMENT
// NORMAL MAPPING
// FRESNEL
// ============================================================

export class WaterShader {

    constructor(scene, options = {}) {

        if (!scene?.isScene) {
            throw new Error(
                "WaterShader geçerli THREE.Scene bekliyor."
            );
        }

        this.scene = scene;

        this.options = {

            width: 950,
            depth: 360,

            segmentsX: 256,
            segmentsZ: 128,

            position: [0, 0.05, 500],

            waterColor: 0x176b8c,
            sunColor: 0xffedcf,

            sunDirection: [0.4, 0.85, 0.3],

            alpha: 0.97,

            resolutionScale: 0.6,

            distortionScale: 22,

            normalMapSize: 256,

            waveAmplitude: 0.18,
            waveFrequency: 0.055,
            waveSpeed: 0.8,

            waterSize: 1,

            visible: true,

            ...options

        };

        this.disposed = false;

        this.elapsedTime = 0;

        this.normalTexture = null;
        this.geometry = null;
        this.mesh = null;

        this.waveAmplitude = uniform(
            this.options.waveAmplitude
        );

        this.waveFrequency = uniform(
            this.options.waveFrequency
        );

        this.waveSpeed = uniform(
            this.options.waveSpeed
        );

        this.initialize();

    }

    // ========================================================
    // PROCEDURAL NORMAL MAP GENERATION
    // ========================================================

    createNormalMap() {

        const size = this.options.normalMapSize;

        const data = new Uint8Array(
            size * size * 4
        );

        const heightAt = (u, v) => {

            const wave1 =
                Math.sin(u * Math.PI * 8 + v * Math.PI * 3) * 0.5;

            const wave2 =
                Math.cos(v * Math.PI * 10 - u * Math.PI * 2) * 0.3;

            const wave3 =
                Math.sin((u + v) * Math.PI * 12) * 0.2;

            return wave1 + wave2 + wave3;

        };

        const epsilon = 1 / size;

        for (let y = 0; y < size; y++) {

            for (let x = 0; x < size; x++) {

                const u = x / size;
                const v = y / size;

                const dx = (
                    heightAt(u + epsilon, v) -
                    heightAt(u - epsilon, v)
                ) / (2 * epsilon);

                const dy = (
                    heightAt(u, v + epsilon) -
                    heightAt(u, v - epsilon)
                ) / (2 * epsilon);

                const normal = new THREE.Vector3(
                    -dx * 0.002,
                    -dy * 0.002,
                    1
                ).normalize();

                const index = (y * size + x) * 4;

                data[index] = Math.round(
                    (normal.x * 0.5 + 0.5) * 255
                );

                data[index + 1] = Math.round(
                    (normal.y * 0.5 + 0.5) * 255
                );

                data[index + 2] = Math.round(
                    (normal.z * 0.5 + 0.5) * 255
                );

                data[index + 3] = 255;

            }

        }

        const texture = new THREE.DataTexture(
            data,
            size,
            size,
            THREE.RGBAFormat,
            THREE.UnsignedByteType
        );

        texture.colorSpace = THREE.NoColorSpace;

        texture.wrapS = THREE.RepeatWrapping;
        texture.wrapT = THREE.RepeatWrapping;

        texture.minFilter = THREE.LinearMipmapLinearFilter;
        texture.magFilter = THREE.LinearFilter;

        texture.generateMipmaps = true;

        texture.anisotropy = 8;

        texture.needsUpdate = true;

        return texture;

    }

    // ========================================================
    // WATER GEOMETRY
    // ========================================================

    createGeometry() {

        const geometry = new THREE.PlaneGeometry(
            this.options.width,
            this.options.depth,
            this.options.segmentsX,
            this.options.segmentsZ
        );

        // Horizontal water surface

        geometry.rotateX(-Math.PI / 2);

        geometry.computeVertexNormals();

        return geometry;

    }

    // ========================================================
    // TSL VERTEX DISPLACEMENT
    // ========================================================

    createVertexDisplacement() {

        const amplitude = this.waveAmplitude;
        const frequency = this.waveFrequency;
        const speed = this.waveSpeed;

        return Fn(() => {

            const p = positionLocal;

            // Primary wave

            const waveA = sin(
                p.x.mul(frequency)
                    .add(time.mul(speed))
            ).mul(amplitude);

            // Secondary wave

            const waveB = cos(
                p.z.mul(frequency.mul(1.37))
                    .sub(time.mul(speed.mul(0.73)))
            ).mul(amplitude.mul(0.55));

            // Cross wave

            const waveC = sin(
                p.x.add(p.z)
                    .mul(frequency.mul(0.53))
                    .add(time.mul(speed.mul(0.5)))
            ).mul(amplitude.mul(0.35));

            const totalWave = waveA
                .add(waveB)
                .add(waveC);

            return vec3(
                p.x,
                p.y.add(totalWave),
                p.z
            );

        })();

    }

    // ========================================================
    // CREATE WATER
    // ========================================================

    initialize() {

        this.normalTexture = this.createNormalMap();

        this.geometry = this.createGeometry();

        this.mesh = new WaterMesh(
            this.geometry,
            {

                waterNormals: this.normalTexture,

                alpha: this.options.alpha,

                size: this.options.waterSize,

                sunColor: this.options.sunColor,

                sunDirection: new THREE.Vector3(
                    ...this.options.sunDirection
                ).normalize(),

                waterColor: this.options.waterColor,

                distortionScale: this.options.distortionScale,

                resolutionScale: this.options.resolutionScale,

                side: THREE.DoubleSide,

                fog: true

            }
        );

        this.mesh.name = "GUNES_DYNAMIC_WATER";

        this.mesh.position.set(
            this.options.position[0],
            this.options.position[1],
            this.options.position[2]
        );

        // GPU vertex displacement

        this.mesh.material.positionNode =
            this.createVertexDisplacement();

        this.mesh.material.needsUpdate = true;

        this.mesh.receiveShadow = true;

        this.mesh.castShadow = false;

        this.mesh.visible = this.options.visible;

        this.scene.add(this.mesh);

        console.info(
            "GÜNEŞ WATER SHADER INITIALIZED"
        );

    }

    // ========================================================
    // UPDATE
    // ========================================================

    update(delta) {

        if (this.disposed) return;

        this.elapsedTime += Math.min(delta, 0.05);

    }

    // ========================================================
    // SUN DIRECTION
    // ========================================================

    setSunDirection(direction) {

        if (!this.mesh) return;

        const vector = direction.isVector3
            ? direction.clone()
            : new THREE.Vector3(
                direction[0],
                direction[1],
                direction[2]
            );

        vector.normalize();

        this.mesh.sunDirection.value.copy(vector);

    }

    // ========================================================
    // WATER COLOR
    // ========================================================

    setWaterColor(color) {

        if (!this.mesh) return;

        this.mesh.waterColor.value.set(color);

    }

    // ========================================================
    // SUN COLOR
    // ========================================================

    setSunColor(color) {

        if (!this.mesh) return;

        this.mesh.sunColor.value.set(color);

    }

    // ========================================================
    // WAVE AMPLITUDE
    // ========================================================

    setWaveAmplitude(value) {

        this.waveAmplitude.value = Math.max(
            0,
            Number(value) || 0
        );

    }

    // ========================================================
    // WAVE FREQUENCY
    // ========================================================

    setWaveFrequency(value) {

        this.waveFrequency.value = Math.max(
            0.001,
            Number(value) || 0.001
        );

    }

    // ========================================================
    // WAVE SPEED
    // ========================================================

    setWaveSpeed(value) {

        this.waveSpeed.value = Math.max(
            0,
            Number(value) || 0
        );

    }

    // ========================================================
    // WIND SYSTEM
    // ========================================================

    setWind(strength = 1) {

        const value = Math.max(
            0,
            Math.min(strength, 3)
        );

        this.setWaveSpeed(
            this.options.waveSpeed * value
        );

        this.setWaveAmplitude(
            this.options.waveAmplitude *
            Math.min(1 + value * 0.3, 1.9)
        );

    }

    // ========================================================
    // REFLECTION QUALITY
    // ========================================================

    setReflectionQuality(quality = "ultra") {

        if (!this.mesh) return;

        const profiles = {

            performance: 0.25,

            ultra: 0.6,

            extreme: 0.85,

            cinematic: 1

        };

        const scale =
            profiles[quality] ?? profiles.ultra;

        this.mesh.resolutionScale = scale;

    }

    // ========================================================
    // WATER OPACITY
    // ========================================================

    setOpacity(value) {

        if (!this.mesh) return;

        const alpha = THREE.MathUtils.clamp(
            value,
            0,
            1
        );

        this.mesh.alpha.value = alpha;

        this.mesh.material.transparent =
            alpha < 1;

    }

    // ========================================================
    // WATER LEVEL
    // ========================================================

    setWaterLevel(height) {

        if (!this.mesh) return;

        this.mesh.position.y = height;

    }

    // ========================================================
    // ENABLE / DISABLE
    // ========================================================

    setEnabled(enabled) {

        if (!this.mesh) return;

        this.mesh.visible = Boolean(enabled);

    }

    // ========================================================
    // GET MESH
    // ========================================================

    getMesh() {

        return this.mesh;

    }

    // ========================================================
    // DISPOSAL
    // ========================================================

    dispose() {

        if (this.disposed) return;

        if (this.mesh) {

            this.scene.remove(this.mesh);

            this.mesh.material.dispose();

        }

        if (this.geometry) {
            this.geometry.dispose();
        }

        if (this.normalTexture) {
            this.normalTexture.dispose();
        }

        this.mesh = null;
        this.geometry = null;
        this.normalTexture = null;

        this.disposed = true;

        console.info(
            "GÜNEŞ WATER SHADER DISPOSED"
        );

    }

}

// ============================================================
// END OF GÜNEŞ WATER SHADER
// ============================================================
