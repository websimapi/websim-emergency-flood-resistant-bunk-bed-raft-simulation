import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { FloodRaftPhysics } from './physics.js';
import { createNoise2D } from 'simplex-noise';

class FloodRaftSimulation {
    constructor() {
        this.ready = false;
        this.scene = null;
        this.camera = null;
        this.renderer = null;
        this.controls = null;
        this.physics = new FloodRaftPhysics();
        
        // 3D Objects
        this.raftGroup = null;
        this.waterMesh = null;
        this.debrisMeshes = [];
        this.beaconLight = null;
        
        // Storm effects
        this.rain = null;
        this.clouds = [];
        this.rainGeometry = null;

        // Animation
        this.animationId = null;
        this.clock = new THREE.Clock();
        
        // Water animation
        this.waterTime = 0;
        this.waterGeometry = null;
        this.waterMaterial = null;
        
        // Environment
        this.environmentGroup = null;
        this.nightMode = false;
        
        this.init();
    }
    
    async init() {
        this.setupScene();
        this.setupCamera();
        this.setupRenderer();
        this.setupControls();
        this.setupLighting();
        this.createRaft();
        this.createWater();
        await this.createTerrain();
        this.createStormEffects();
        this.setupEventListeners();
        this.animate();
        this.ready = true;
    }
    
    setupScene() {
        this.scene = new THREE.Scene();
        this.scene.background = new THREE.Color(0x87CEEB); // Sky blue
        this.scene.fog = new THREE.Fog(0x87CEEB, 10, 150);
    }
    
    setupCamera() {
        const canvas = document.getElementById('simulationCanvas');
        this.camera = new THREE.PerspectiveCamera(
            75,
            canvas.clientWidth / canvas.clientHeight,
            0.1,
            1000
        );
        this.camera.position.set(10, 5, 15);
        this.camera.lookAt(0, 0, 0);
    }
    
    setupRenderer() {
        const canvas = document.getElementById('simulationCanvas');
        this.renderer = new THREE.WebGLRenderer({ 
            canvas: canvas,
            antialias: true,
            alpha: true
        });
        this.renderer.setSize(canvas.clientWidth, canvas.clientHeight);
        this.renderer.setPixelRatio(window.devicePixelRatio);
        this.renderer.shadowMap.enabled = true;
        this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    }
    
    setupControls() {
        this.controls = new OrbitControls(this.camera, this.renderer.domElement);
        this.controls.enableDamping = true;
        this.controls.dampingFactor = 0.05;
        this.controls.screenSpacePanning = false;
        this.controls.minDistance = 3;
        this.controls.maxDistance = 80;
        this.controls.maxPolarAngle = Math.PI / 1.5;
    }
    
    setupLighting() {
        // Ambient light
        const ambientLight = new THREE.AmbientLight(0x404040, 0.6);
        this.scene.add(ambientLight);
        
        // Directional light (sun)
        const directionalLight = new THREE.DirectionalLight(0xffffff, 1);
        directionalLight.position.set(10, 10, 5);
        directionalLight.castShadow = true;
        directionalLight.shadow.mapSize.width = 2048;
        directionalLight.shadow.mapSize.height = 2048;
        directionalLight.shadow.camera.near = 0.5;
        directionalLight.shadow.camera.far = 50;
        directionalLight.shadow.camera.left = -20;
        directionalLight.shadow.camera.right = 20;
        directionalLight.shadow.camera.top = 20;
        directionalLight.shadow.camera.bottom = -20;
        this.scene.add(directionalLight);
        
        // Hemisphere light for better ambient lighting
        this.hemisphereLight = new THREE.HemisphereLight(0x87CEEB, 0x362A1C, 0.8);
        this.scene.add(this.hemisphereLight);
    }
    
    createRaft() {
        this.raftGroup = new THREE.Group();
        this.raftGroup.position.y = this.physics.position.y;
        
        // Hull (HDPE material)
        const hullGeometry = new THREE.BoxGeometry(
            this.physics.HULL_DIMENSIONS.length, 
            this.physics.HULL_DIMENSIONS.height, 
            this.physics.HULL_DIMENSIONS.width
        );
        const hullMaterial = new THREE.MeshPhongMaterial({ 
            color: 0x4A90E2,
            transparent: true,
            opacity: 0.9
        });
        const hullMesh = new THREE.Mesh(hullGeometry, hullMaterial);
        hullMesh.castShadow = true;
        hullMesh.receiveShadow = true;
        this.raftGroup.add(hullMesh);
        
        // Hull bumpers (EVA foam)
        const bumperGeometry = new THREE.CylinderGeometry(0.05, 0.05, this.physics.HULL_DIMENSIONS.length);
        const bumperMaterial = new THREE.MeshPhongMaterial({ color: 0x2C3E50 });
        
        // Side bumpers
        const leftBumper = new THREE.Mesh(bumperGeometry, bumperMaterial);
        leftBumper.position.set(0, 0, this.physics.HULL_DIMENSIONS.width / 2 + 0.05);
        leftBumper.rotation.z = Math.PI / 2;
        this.raftGroup.add(leftBumper);
        
        const rightBumper = new THREE.Mesh(bumperGeometry, bumperMaterial);
        rightBumper.position.set(0, 0, -this.physics.HULL_DIMENSIONS.width / 2 - 0.05);
        rightBumper.rotation.z = Math.PI / 2;
        this.raftGroup.add(rightBumper);
        
        // Aluminum frame
        const frameGeometry = new THREE.BoxGeometry(0.05, 2.2, 0.05);
        const frameMaterial = new THREE.MeshPhongMaterial({ color: 0xBDC3C7 });
        
        // Frame posts
        const framePositions = [
            [-1.2, 1.1, -0.55], [1.2, 1.1, -0.55],
            [-1.2, 1.1, 0.55], [1.2, 1.1, 0.55]
        ];
        
        framePositions.forEach(pos => {
            const post = new THREE.Mesh(frameGeometry, frameMaterial);
            post.position.set(...pos);
            post.castShadow = true;
            this.raftGroup.add(post);
        });
        
        // Bunk platforms
        const bunkGeometry = new THREE.BoxGeometry(2.4, 0.1, 1.1);
        const bunkMaterial = new THREE.MeshPhongMaterial({ color: 0x34495E });
        
        // Lower bunk
        const lowerBunk = new THREE.Mesh(bunkGeometry, bunkMaterial);
        lowerBunk.position.set(0, 0.4, 0);
        lowerBunk.castShadow = true;
        this.raftGroup.add(lowerBunk);
        
        // Upper bunk
        const upperBunk = new THREE.Mesh(bunkGeometry, bunkMaterial);
        upperBunk.position.set(0, 1.4, 0);
        upperBunk.castShadow = true;
        this.raftGroup.add(upperBunk);
        
        // Mattresses (closed-cell foam)
        const mattressGeometry = new THREE.BoxGeometry(2.3, 0.15, 1.0);
        const mattressMaterial = new THREE.MeshPhongMaterial({ color: 0xE74C3C });
        
        const lowerMattress = new THREE.Mesh(mattressGeometry, mattressMaterial);
        lowerMattress.position.set(0, 0.53, 0);
        this.raftGroup.add(lowerMattress);
        
        const upperMattress = new THREE.Mesh(mattressGeometry, mattressMaterial);
        upperMattress.position.set(0, 1.53, 0);
        this.raftGroup.add(upperMattress);
        
        // Safety railings
        const railGeometry = new THREE.BoxGeometry(2.4, 0.03, 0.03);
        const railMaterial = new THREE.MeshPhongMaterial({ color: 0xBDC3C7 });
        
        // Rails for upper bunk
        const upperRailFront = new THREE.Mesh(railGeometry, railMaterial);
        upperRailFront.position.set(0, 1.8, 0.57);
        this.raftGroup.add(upperRailFront);
        
        const upperRailBack = new THREE.Mesh(railGeometry, railMaterial);
        upperRailBack.position.set(0, 1.8, -0.57);
        this.raftGroup.add(upperRailBack);
        
        // Protective canopy frame
        const canopyFrameGeometry = new THREE.TorusGeometry(1.3, 0.02, 8, 16, Math.PI);
        const canopyFrameMaterial = new THREE.MeshPhongMaterial({ color: 0x95A5A6 });
        
        for (let i = 0; i < 3; i++) {
            const frame = new THREE.Mesh(canopyFrameGeometry, canopyFrameMaterial);
            frame.position.set(-0.8 + i * 0.8, 2.1, 0);
            frame.rotation.z = Math.PI / 2;
            this.raftGroup.add(frame);
        }
        
        // Canopy fabric
        const canopyGeometry = new THREE.PlaneGeometry(2.6, 1.4);
        const canopyMaterial = new THREE.MeshPhongMaterial({ 
            color: 0xFF6B35,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.8
        });
        const canopyMesh = new THREE.Mesh(canopyGeometry, canopyMaterial);
        canopyMesh.position.set(0, 2.2, 0);
        canopyMesh.rotation.x = -Math.PI / 6;
        this.raftGroup.add(canopyMesh);
        
        // GPS Beacon
        const beaconGeometry = new THREE.BoxGeometry(0.2, 0.3, 0.1);
        const beaconMaterial = new THREE.MeshPhongMaterial({ color: 0xFF8C00 });
        const beaconMesh = new THREE.Mesh(beaconGeometry, beaconMaterial);
        beaconMesh.position.set(1.0, 2.3, 0.4);
        this.raftGroup.add(beaconMesh);
        
        // Beacon light
        this.beaconLight = new THREE.PointLight(0xFF0000, 0, 10);
        this.beaconLight.position.set(1.0, 2.4, 0.4);
        this.raftGroup.add(this.beaconLight);
        
        // Solar panel (optional)
        const solarGeometry = new THREE.PlaneGeometry(0.8, 0.6);
        const solarMaterial = new THREE.MeshPhongMaterial({ 
            color: 0x1A1A2E,
            shininess: 100
        });
        const solarMesh = new THREE.Mesh(solarGeometry, solarMaterial);
        solarMesh.position.set(0, 2.1, 0);
        solarMesh.rotation.x = -Math.PI / 4;
        this.raftGroup.add(solarMesh);
        
        // Rope handles
        const ropeGeometry = new THREE.TorusGeometry(0.1, 0.02, 8, 16);
        const ropeMaterial = new THREE.MeshPhongMaterial({ color: 0x8B4513 });
        
        const handlePositions = [
            [-1.3, 0, 0], [1.3, 0, 0], [0, 0, -0.7], [0, 0, 0.7]
        ];
        
        handlePositions.forEach(pos => {
            const handle = new THREE.Mesh(ropeGeometry, ropeMaterial);
            handle.position.set(...pos);
            if (pos[2] !== 0) handle.rotation.x = Math.PI / 2;
            this.raftGroup.add(handle);
        });
        
        this.raftGroup.castShadow = true;
        this.scene.add(this.raftGroup);
    }
    
    createWater() {
        const waterGeometry = new THREE.PlaneGeometry(300, 300, 200, 200);
        this.waterGeometry = waterGeometry;
        
        const waterMaterial = new THREE.MeshPhongMaterial({
            color: 0x1E90FF,
            transparent: true,
            opacity: 0.75,
            shininess: 100,
            side: THREE.DoubleSide
        });
        this.waterMaterial = waterMaterial;
        
        this.waterMesh = new THREE.Mesh(waterGeometry, waterMaterial);
        this.waterMesh.rotation.x = -Math.PI / 2;
        this.waterMesh.position.y = this.physics.waterLevel;
        this.waterMesh.receiveShadow = true;
        this.scene.add(this.waterMesh);
    }
    
    async createTerrain() {
        const terrainSize = 200;
        const segments = 150;
        const terrainGeometry = new THREE.PlaneGeometry(terrainSize, terrainSize, segments, segments);

        const noise = createNoise2D();
        const vertices = terrainGeometry.attributes.position.array;
        
        for (let i = 0, j = 0; i < vertices.length; i += 3, j++) {
            const x = vertices[i];
            const y = vertices[i + 2]; // Use z for plane y

            // Valley shape
            let dist = Math.sqrt(x * x + y * y);
            let valley = dist * 0.4;
            // Flatten the center for campground
            valley = Math.max(0, valley - 10);

            // Add noise
            let h = valley;
            h += noise(x / 50, y / 50) * 5;
            h += noise(x / 15, y / 15) * 1.5;

            vertices[i + 1] = h;
        }

        terrainGeometry.attributes.position.needsUpdate = true;
        terrainGeometry.computeVertexNormals();

        const loader = new THREE.TextureLoader();
        const terrainTexture = await loader.loadAsync('/terrain.png');
        terrainTexture.wrapS = THREE.RepeatWrapping;
        terrainTexture.wrapT = THREE.RepeatWrapping;
        terrainTexture.repeat.set(20, 20);

        const terrainMaterial = new THREE.MeshPhongMaterial({
            map: terrainTexture,
            shininess: 0,
        });

        const terrainMesh = new THREE.Mesh(terrainGeometry, terrainMaterial);
        terrainMesh.rotation.x = -Math.PI / 2;
        terrainMesh.position.y = -10; // Position terrain below water
        terrainMesh.receiveShadow = true;
        this.scene.add(terrainMesh);
    }

    createStormEffects() {
        // Clouds
        const cloudTexture = new THREE.TextureLoader().load('/cloud.png');
        const cloudMaterial = new THREE.MeshBasicMaterial({
            map: cloudTexture,
            transparent: true,
            opacity: 0.6,
            depthWrite: false,
        });

        for (let i = 0; i < 15; i++) {
            const cloudPlane = new THREE.PlaneGeometry(50, 25);
            const cloud = new THREE.Mesh(cloudPlane, cloudMaterial);
            cloud.position.set(
                (Math.random() - 0.5) * 200,
                50 + Math.random() * 10,
                (Math.random() - 0.5) * 200
            );
            cloud.rotation.y = Math.random() * Math.PI * 2;
            cloud.visible = false;
            this.scene.add(cloud);
            this.clouds.push(cloud);
        }

        // Rain
        const rainCount = 15000;
        const rainVertices = [];
        for (let i = 0; i < rainCount; i++) {
            const x = Math.random() * 200 - 100;
            const y = Math.random() * 100;
            const z = Math.random() * 200 - 100;
            rainVertices.push(x, y, z);
        }

        this.rainGeometry = new THREE.BufferGeometry();
        this.rainGeometry.setAttribute('position', new THREE.Float32BufferAttribute(rainVertices, 3));
        const rainMaterial = new THREE.PointsMaterial({
            color: 0xaaaaaa,
            size: 0.2,
            transparent: true,
            opacity: 0.5
        });

        this.rain = new THREE.Points(this.rainGeometry, rainMaterial);
        this.rain.visible = false;
        this.scene.add(this.rain);
    }
    
    createDebris() {
        // Clear existing debris
        this.debrisMeshes.forEach(mesh => {
            this.scene.remove(mesh);
        });
        this.debrisMeshes = [];
        
        // Create floating debris
        const debrisTypes = [
            { geometry: new THREE.CylinderGeometry(0.3, 0.3, 4), color: 0x8B4513 }, // Log
            { geometry: new THREE.BoxGeometry(2, 0.5, 1), color: 0x654321 }, // Plank
            { geometry: new THREE.SphereGeometry(0.8), color: 0x2F4F4F }, // Barrel
        ];
        
        this.physics.collisionObjects.forEach((obj, index) => {
            const debrisType = debrisTypes[index % debrisTypes.length];
            const debrisMaterial = new THREE.MeshPhongMaterial({ color: debrisType.color });
            const debrisMesh = new THREE.Mesh(debrisType.geometry, debrisMaterial);
            
            debrisMesh.position.set(obj.position.x, obj.position.y, obj.position.z);
            debrisMesh.castShadow = true;
            debrisMesh.receiveShadow = true;
            
            this.debrisMeshes.push(debrisMesh);
            this.scene.add(debrisMesh);
        });
    }
    
    updateWater() {
        if (!this.waterMesh || !this.waterGeometry) return;
        
        this.waterTime += 0.01;
        
        // Animate water level
        this.waterMesh.position.y = this.physics.waterLevel;
        
        // Wave animation
        const waveSpeed = 0.5 + this.physics.windSpeed / 80;
        const waveHeight = 0.2 + this.physics.windSpeed / 40;

        const vertices = this.waterGeometry.attributes.position.array;
        for (let i = 0; i < vertices.length; i += 3) {
            const x = vertices[i];
            const z = vertices[i + 2];
            
            vertices[i + 1] = Math.sin(x * 0.1 + this.waterTime * waveSpeed) * waveHeight + 
                             Math.cos(z * 0.1 + this.waterTime * 0.7 * waveSpeed) * waveHeight * 0.8;
        }
        this.waterGeometry.attributes.position.needsUpdate = true;
        this.waterGeometry.computeVertexNormals();
        
        // Update water color based on depth
        const depth = Math.max(0, this.physics.waterLevel);
        const darknessFactor = Math.min(1, depth / 50);
        const waterColor = new THREE.Color().lerpColors(
            new THREE.Color(0x1E90FF), // Light blue
            new THREE.Color(0x000080), // Dark blue
            darknessFactor
        );

        const stormFactor = this.physics.isStormActive ? Math.min(1, this.physics.windSpeed / 60) : 0;
        const stormColor = new THREE.Color(0x334455);
        waterColor.lerp(stormColor, stormFactor);

        this.waterMaterial.color = waterColor;
        this.waterMaterial.opacity = 0.75 + stormFactor * 0.15;
    }
    
    updateRaft() {
        if (!this.raftGroup) return;
        
        // Update raft position and rotation
        this.raftGroup.position.set(
            this.physics.position.x,
            this.physics.position.y,
            this.physics.position.z
        );
        
        this.raftGroup.rotation.set(
            this.physics.rotation.x,
            this.physics.rotation.y,
            this.physics.rotation.z
        );
        
        // Update beacon light
        if (this.physics.beaconActive) {
            this.beaconLight.intensity = Math.sin(this.waterTime * 10) * 0.5 + 0.5;
            this.beaconLight.color.setHex(0xFF0000);
        } else {
            this.beaconLight.intensity = 0;
        }
        
        // Update canopy visibility
        const canopyMesh = this.raftGroup.children.find(child => 
            child.material && child.material.color && child.material.color.getHex() === 0xFF6B35
        );
        if (canopyMesh) {
            canopyMesh.visible = this.physics.canopyDeployed;
        }
    }
    
    updateEnvironment() {
        const stormFactor = this.physics.isStormActive ? Math.min(1, this.physics.windSpeed / 60) : 0;

        // Update lighting based on night mode or storm
        if (this.nightMode !== this.physics.nightMode || stormFactor > 0) {
            const isDark = this.nightMode || stormFactor > 0;
            const darkBg = new THREE.Color(0x0a101a);
            const lightBg = new THREE.Color(0x87CEEB);
            const currentBg = isDark ? darkBg : lightBg;
            
            this.scene.background.lerp(currentBg, stormFactor > 0 ? 0.1 : 1.0);
            this.scene.fog.color.copy(this.scene.background);

            const lightHem = new THREE.Color(0x87CEEB);
            const darkHem = new THREE.Color(0x333344);
            this.hemisphereLight.color.lerpColors(lightHem, darkHem, stormFactor);
        }
        
        // Update debris positions
        this.debrisMeshes.forEach((mesh, index) => {
            if (this.physics.collisionObjects[index]) {
                const obj = this.physics.collisionObjects[index];
                mesh.position.set(obj.position.x, obj.position.y, obj.position.z);
                
                // Animate debris floating
                mesh.position.y += Math.sin(this.waterTime * 2 + index) * 0.1;
                mesh.rotation.y += 0.005;
            }
        });

        // Update storm effects
        if (this.physics.isStormActive) {
            this.rain.visible = true;
            this.clouds.forEach(c => c.visible = true);

            // Animate rain
            const positions = this.rainGeometry.attributes.position.array;
            for (let i = 1; i < positions.length; i += 3) {
                positions[i] -= 2;
                if (positions[i] < -20) {
                    positions[i] = 100;
                }
            }
            this.rainGeometry.attributes.position.needsUpdate = true;

            // Animate clouds
            this.clouds.forEach(cloud => {
                cloud.position.x += 0.1;
                if (cloud.position.x > 100) {
                    cloud.position.x = -100;
                }
            });
        } else {
             if (this.rain) this.rain.visible = false;
             this.clouds.forEach(c => c.visible = false);
        }
    }
    
    setupEventListeners() {
        window.addEventListener('resize', () => {
            const canvas = document.getElementById('simulationCanvas');
            this.camera.aspect = canvas.clientWidth / canvas.clientHeight;
            this.camera.updateProjectionMatrix();
            this.renderer.setSize(canvas.clientWidth, canvas.clientHeight);
        });
    }
    
    animate() {
        this.animationId = requestAnimationFrame(() => this.animate());
        
        const deltaTime = this.clock.getDelta() * 1000; // Convert to milliseconds
        
        // Update physics
        this.physics.update(deltaTime);
        
        // Update 3D scene
        this.updateWater();
        this.updateRaft();
        this.updateEnvironment();
        
        // Update controls
        this.controls.update();
        
        // Render
        this.renderer.render(this.scene, this.camera);
    }
    
    destroy() {
        if (this.animationId) {
            cancelAnimationFrame(this.animationId);
        }
        
        if (this.renderer) {
            this.renderer.dispose();
        }
        
        if (this.scene) {
            this.scene.clear();
        }
    }
    
    // Test scenario methods
    runFloodTest() {
        this.physics.activateFloodTest();
    }
    
    runDebrisTest() {
        this.physics.activateDebrisTest();
        this.createDebris();
    }
    
    runStormTest() {
        this.physics.activateStormTest();
    }
    
    runCapsizeTest() {
        this.physics.activateCapsizeTest();
    }
    
    runRescueTest() {
        this.physics.beaconActive = true;
        this.physics.waterLevel = 25;
        this.physics.windSpeed = 10;
        this.physics.currentFlow = 1;
        
        // Simulate rescue helicopter approach
        setTimeout(() => {
            console.log('Rescue helicopter approaching GPS coordinates...');
        }, 3000);
    }
    
    resetSimulation() {
        this.physics.reset();
        this.debrisMeshes.forEach(mesh => {
            this.scene.remove(mesh);
        });
        this.debrisMeshes = [];
    }
}

// Initialize simulation when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
    window.floodRaftSimulation = new FloodRaftSimulation();
});

export { FloodRaftSimulation };