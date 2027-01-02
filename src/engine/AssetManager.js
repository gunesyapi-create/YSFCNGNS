
import * as THREE from "three";

import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { KTX2Loader } from "three/addons/loaders/KTX2Loader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { clone as cloneSkeleton } from "three/addons/utils/SkeletonUtils.js";

// ============================================================
// GÜNEŞ OPEN WORLD
// ASSET MANAGER
// BUILD 0.3.0
// GLB / GLTF / PBR / KTX2 / DRACO / MESHOPT
// ============================================================

export class AssetManager {

    constructor(options = {}) {

        this.renderer = options.renderer || null;
        this.scene = options.scene || null;

        this.basePath = options.basePath || "./assets/";

        this.onProgress = options.onProgress || (() => {});
        this.onError = options.onError || console.error;

        this.manager = new THREE.LoadingManager();

        this.modelCache = new Map();
        this.textureCache = new Map();
        this.materialCache = new Map();

        this.mixers = new Set();
        this.instances = new Set();

        this.disposed = false;

        this.initializeManager();
        this.initializeLoaders();

    }

    // ========================================================
    // LOADING MANAGER
    // ========================================================

    initializeManager() {

        this.manager.onStart = (url, loaded, total) => {

            this.report({
                type: "start",
                url,
                loaded,
                total,
                progress: 0
            });

        };

        this.manager.onProgress = (url, loaded, total) => {

            this.report({
                type: "progress",
                url,
                loaded,
                total,
                progress: total > 0
                    ? loaded / total * 100
                    : 0
            });

        };

        this.manager.onError = (url) => {

            const error = new Error(
                "Asset yüklenemedi: " + url
            );

            this.onError(error);

            this.report({
                type: "error",
                url,
                error
            });

        };

        this.manager.onLoad = () => {

            this.report({
                type: "complete",
                progress: 100
            });

        };

    }

    // ========================================================
    // LOADER INITIALIZATION
    // ========================================================

    initializeLoaders() {

        this.textureLoader = new THREE.TextureLoader(
            this.manager
        );

        this.gltfLoader = new GLTFLoader(
            this.manager
        );

        // DRACO COMPRESSION

        this.dracoLoader = new DRACOLoader(
            this.manager
        );

        this.dracoLoader.setDecoderPath(
            "https://www.gstatic.com/draco/versioned/decoders/1.5.7/"
        );

        this.dracoLoader.setWorkerLimit(2);

        this.gltfLoader.setDRACOLoader(
            this.dracoLoader
        );

        // MESHOPT COMPRESSION

        this.gltfLoader.setMeshoptDecoder(
            MeshoptDecoder
        );

        // KTX2 TEXTURE COMPRESSION

        this.ktx2Loader = new KTX2Loader(
            this.manager
        );

        this.ktx2Loader.setTranscoderPath(
            "https://cdn.jsdelivr.net/npm/three@0.188.0/examples/jsm/libs/basis/"
        );

        this.ktx2Supported = false;

        if (this.renderer) {

            this.configureKTX2(this.renderer);

        }

    }

    // ========================================================
    // KTX2 CONFIGURATION
    // ========================================================

    configureKTX2(renderer) {

        try {

            this.ktx2Loader.detectSupport(renderer);

            this.gltfLoader.setKTX2Loader(
                this.ktx2Loader
            );

            this.ktx2Supported = true;

        } catch (error) {

            this.ktx2Supported = false;

            console.warn(
                "KTX2 desteği kullanılamıyor:",
                error
            );

        }

    }

    // ========================================================
    // PROGRESS CALLBACK
    // ========================================================

    report(data) {

        try {

            this.onProgress(data);

        } catch (error) {

            console.error(
                "Asset progress callback error:",
                error
            );

        }

    }

    // ========================================================
    // PATH RESOLUTION
    // ========================================================

    resolvePath(path) {

        if (
            typeof path !== "string" ||
            path.trim().length === 0
        ) {

            throw new Error(
                "Geçersiz asset yolu."
            );

        }

        if (
            path.startsWith("http://") ||
            path.startsWith("https://") ||
            path.startsWith("/")
        ) {

            return path;

        }

        return this.basePath +
            path.replace(/^\/+/, "");

    }

    // ========================================================
    // GLB / GLTF LOADING
    // ========================================================

    async loadGLTF(path) {

        this.checkDisposed();

        const url = this.resolvePath(path);

        if (this.modelCache.has(url)) {

            return this.modelCache.get(url);

        }

        const promise = this.gltfLoader
            .loadAsync(url)
            .then((gltf) => {

                gltf.scene.traverse((object) => {

                    if (!object.isMesh) return;

                    object.castShadow = true;
                    object.receiveShadow = true;

                    object.frustumCulled = true;

                    if (
                        object.material?.aoMap &&
                        object.geometry.attributes.uv &&
                        !object.geometry.attributes.uv2
                    ) {

                        object.geometry.setAttribute(
                            "uv2",
                            object.geometry.attributes.uv.clone()
                        );

                    }

                });

                return gltf;

            })
            .catch((error) => {

                this.modelCache.delete(url);

                this.onError(error);

                throw error;

            });

        this.modelCache.set(url, promise);

        return promise;

    }

    // ========================================================
    // MODEL INSTANCE
    // ========================================================

    async instantiate(path, options = {}) {

        const gltf = await this.loadGLTF(path);

        const model = cloneSkeleton(gltf.scene);

        const position = options.position || [0, 0, 0];
        const rotation = options.rotation || [0, 0, 0];

        const scale = options.scale ?? 1;

        model.position.set(
            position[0],
            position[1],
            position[2]
        );

        model.rotation.set(
            rotation[0],
            rotation[1],
            rotation[2]
        );

        if (typeof scale === "number") {

            model.scale.setScalar(scale);

        } else {

            model.scale.set(
                scale[0],
                scale[1],
                scale[2]
            );

        }

        model.traverse((object) => {

            if (!object.isMesh) return;

            object.castShadow =
                options.castShadow !== false;

            object.receiveShadow =
                options.receiveShadow !== false;

            object.frustumCulled =
                options.frustumCulled !== false;

        });

        const parent = options.parent || this.scene;

        if (parent) {

            parent.add(model);

        }

        const instance = {

            model,

            animations: gltf.animations,

            mixer: null,

            actions: new Map()

        };

        if (gltf.animations.length > 0) {

            instance.mixer = new THREE.AnimationMixer(
                model
            );

            for (const clip of gltf.animations) {

                instance.actions.set(
                    clip.name,
                    instance.mixer.clipAction(clip)
                );

            }

            this.mixers.add(instance.mixer);

        }

        this.instances.add(instance);

        return instance;

    }

    // ========================================================
    // ANIMATION
    // ========================================================

    playAnimation(instance, name, options = {}) {

        if (!instance?.mixer) {

            throw new Error(
                "Modelde animasyon bulunamadı."
            );

        }

        const action = instance.actions.get(name);

        if (!action) {

            throw new Error(
                "Animasyon bulunamadı: " + name
            );

        }

        instance.mixer.stopAllAction();

        action.reset();

        action.setLoop(
            options.loop === false
                ? THREE.LoopOnce
                : THREE.LoopRepeat,
            options.loop === false
                ? 1
                : Infinity
        );

        action.clampWhenFinished = true;

        action.fadeIn(
            options.fadeDuration ?? 0.2
        );

        action.play();

        return action;

    }

    stopAnimations(instance) {

        if (!instance?.mixer) return;

        instance.mixer.stopAllAction();

    }

    update(delta) {

        if (this.disposed) return;

        for (const mixer of this.mixers) {

            mixer.update(delta);

        }

    }

    // ========================================================
    // TEXTURE LOADING
    // ========================================================

    async loadTexture(path, options = {}) {

        this.checkDisposed();

        const url = this.resolvePath(path);

        const colorSpace =
            options.colorSpace ?? THREE.SRGBColorSpace;

        const repeat =
            options.repeat ?? [1, 1];

        const cacheKey = [
            url,
            colorSpace,
            repeat.join(","),
            options.flipY ?? true
        ].join("|");

        if (this.textureCache.has(cacheKey)) {

            return this.textureCache.get(cacheKey);

        }

        const promise = this.textureLoader
            .loadAsync(url)
            .then((texture) => {

                texture.colorSpace = colorSpace;

                texture.wrapS =
                    options.wrapS ?? THREE.RepeatWrapping;

                texture.wrapT =
                    options.wrapT ?? THREE.RepeatWrapping;

                texture.repeat.set(
                    repeat[0],
                    repeat[1]
                );

                texture.flipY =
                    options.flipY ?? true;

                const anisotropy =
                    this.renderer?.capabilities?.getMaxAnisotropy?.() || 8;

                texture.anisotropy = Math.min(
                    options.anisotropy ?? 8,
                    anisotropy
                );

                texture.generateMipmaps = true;

                texture.minFilter =
                    THREE.LinearMipmapLinearFilter;

                texture.magFilter =
                    THREE.LinearFilter;

                texture.needsUpdate = true;

                return texture;

            })
            .catch((error) => {

                this.textureCache.delete(cacheKey);

                this.onError(error);

                throw error;

            });

        this.textureCache.set(
            cacheKey,
            promise
        );

        return promise;

    }

    // ========================================================
    // PBR MATERIAL SYSTEM
    // ========================================================

    async loadPBRMaterial(config) {

        this.checkDisposed();

        const cacheKey = JSON.stringify(config);

        if (this.materialCache.has(cacheKey)) {

            return this.materialCache.get(cacheKey);

        }

        const tasks = [];

        const addTexture = (key, colorSpace) => {

            if (!config[key]) return;

            tasks.push(

                this.loadTexture(
                    config[key],
                    {
                        colorSpace,
                        repeat: config.repeat || [1, 1],
                        anisotropy: config.anisotropy || 8
                    }
                ).then((texture) => ({
                    key,
                    texture
                }))

            );

        };

        addTexture(
            "baseColor",
            THREE.SRGBColorSpace
        );

        addTexture(
            "normal",
            THREE.NoColorSpace
        );

        addTexture(
            "roughness",
            THREE.NoColorSpace
        );

        addTexture(
            "metalness",
            THREE.NoColorSpace
        );

        addTexture(
            "ao",
            THREE.NoColorSpace
        );

        addTexture(
            "displacement",
            THREE.NoColorSpace
        );

        addTexture(
            "emissive",
            THREE.SRGBColorSpace
        );

        const loaded = await Promise.all(tasks);

        const maps = {};

        for (const item of loaded) {

            maps[item.key] = item.texture;

        }

        const material = new THREE.MeshStandardMaterial({

            color: config.color ?? 0xffffff,

            map: maps.baseColor || null,

            normalMap: maps.normal || null,

            roughnessMap: maps.roughness || null,

            metalnessMap: maps.metalness || null,

            aoMap: maps.ao || null,

            displacementMap: maps.displacement || null,

            emissiveMap: maps.emissive || null,

            roughness: config.roughness ?? 0.8,

            metalness: config.metalness ?? 0,

            aoMapIntensity:
                config.aoMapIntensity ?? 1,

            displacementScale:
                config.displacementScale ?? 0.025,

            emissive: config.emissive ?? 0x000000,

            emissiveIntensity:
                config.emissiveIntensity ?? 1,

            normalScale: new THREE.Vector2(
                config.normalScale?.[0] ?? 1,
                config.normalScale?.[1] ?? 1
            )

        });

        this.materialCache.set(
            cacheKey,
            material
        );

        return material;

    }

    // ========================================================
    // APPLY MATERIAL
    // ========================================================

    applyMaterial(model, material, materialName = null) {

        if (!model || !material) {

            throw new Error(
                "Model veya material geçersiz."
            );

        }

        model.traverse((object) => {

            if (!object.isMesh) return;

            if (
                materialName &&
                object.material?.name !== materialName
            ) {

                return;

            }

            if (
                material.aoMap &&
                object.geometry.attributes.uv &&
                !object.geometry.attributes.uv2
            ) {

                object.geometry.setAttribute(
                    "uv2",
                    object.geometry.attributes.uv.clone()
                );

            }

            object.material = material;

            object.castShadow = true;
            object.receiveShadow = true;

        });

    }

    // ========================================================
    // PRELOAD
    // ========================================================

    async preloadModels(paths) {

        if (!Array.isArray(paths)) {

            throw new Error(
                "Model listesi array olmalıdır."
            );

        }

        return Promise.all(
            paths.map((path) => this.loadGLTF(path))
        );

    }

    async preloadTextures(paths, options = {}) {

        if (!Array.isArray(paths)) {

            throw new Error(
                "Texture listesi array olmalıdır."
            );

        }

        return Promise.all(
            paths.map((path) =>
                this.loadTexture(path, options)
            )
        );

    }

    // ========================================================
    // REMOVE INSTANCE
    // ========================================================

    removeInstance(instance) {

        if (!instance) return;

        if (instance.mixer) {

            instance.mixer.stopAllAction();

            this.mixers.delete(instance.mixer);

        }

        if (instance.model?.parent) {

            instance.model.parent.remove(
                instance.model
            );

        }

        this.instances.delete(instance);

    }

    // ========================================================
    // ERROR CHECK
    // ========================================================

    checkDisposed() {

        if (this.disposed) {

            throw new Error(
                "AssetManager dispose edildi."
            );

        }

    }

    // ========================================================
    // DISPOSE
    // ========================================================

    dispose() {

        if (this.disposed) return;

        for (const instance of [...this.instances]) {

            this.removeInstance(instance);

        }

        for (const promise of this.textureCache.values()) {

            promise.then((texture) => {

                texture.dispose();

            }).catch(() => {});

        }

        for (const material of this.materialCache.values()) {

            material.dispose();

        }

        this.dracoLoader.dispose();

        this.ktx2Loader.dispose();

        this.textureCache.clear();
        this.materialCache.clear();
        this.modelCache.clear();

        this.instances.clear();
        this.mixers.clear();

        this.disposed = true;

        console.info(
            "GÜNEŞ ASSET MANAGER DISPOSED"
        );

    }

}

// ============================================================
// END OF ASSET MANAGER
// ============================================================

