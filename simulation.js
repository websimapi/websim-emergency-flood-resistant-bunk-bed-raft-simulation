import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { FloodRaftPhysics } from './physics.js';
import { createNoise2D } from 'simplex-noise';
import * as CANNON from 'cannon-es';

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
        this.debris = []; // Array of { mesh, body }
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
        this.terrainMesh = null;
        this.nightMode = false;
        
        this.init();
    }
    
    async init() {
        this.setupScene();
        this.setupCamera();
        this.setupRenderer();
        this.setupControls();
        this.setupLighting();
        await this.createTerrain(); // Create terrain first for physics
        this.createRaft();
        this.createWater();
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
        directionalLight.position.set(10, 20, 15);
        directionalLight.castShadow = true;
        directionalLight.shadow.mapSize.width = 2048;
        directionalLight.shadow.mapSize.height = 2048;
        directionalLight.shadow.camera.near = 0.5;
        directionalLight.shadow.camera.far = 80;
        directionalLight.shadow.camera.left = -30;
        directionalLight.shadow.camera.right = 30;
        directionalLight.shadow.camera.top = 30;
        directionalLight.shadow.camera.bottom = -30;
        this.scene.add(directionalLight);
        this.scene.add(directionalLight.target);
        
        // Hemisphere light for better ambient lighting
        this.hemisphereLight = new THREE.HemisphereLight(0x87CEEB, 0x362A1C, 0.8);
        this.scene.add(this.hemisphereLight);
    }
    
    getTotalRaftMass() {
        const HULL_MATERIAL_DENSITY = 930;
        const HULL_THICKNESS = 0.05;
        const HULL_DIMS = this.physics.HULL_DIMENSIONS;
        const outerVolume = HULL_DIMS.length * HULL_DIMS.width * HULL_DIMS.height;
        const innerVolume = (HULL_DIMS.length - 2 * HULL_THICKNESS) * 
                           (HULL_DIMS.width - 2 * HULL_THICKNESS) * 
                           (HULL_DIMS.height - HULL_THICKNESS);
        const materialVolume = outerVolume - innerVolume;
        const hullMass = materialVolume * HULL_MATERIAL_DENSITY;
        
        const frameMass = 25;
        const mattressMass = 15;
        const equipmentMass = 10;
        
        return hullMass + frameMass + mattressMass + equipmentMass + this.physics.occupantWeight;
    }

    createRaft() {
        this.raftGroup = new THREE.Group();
        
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
        
        const bumperGeometry = new THREE.CylinderGeometry(0.05, 0.05, this.physics.HULL_DIMENSIONS.length);
        const bumperMaterial = new THREE.MeshPhongMaterial({ color: 0x2C3E50 });
        
        const leftBumper = new THREE.Mesh(bumperGeometry, bumperMaterial);
        leftBumper.position.set(0, 0, this.physics.HULL_DIMENSIONS.width / 2 + 0.05);
        leftBumper.rotation.z = Math.PI / 2;
        this.raftGroup.add(leftBumper);
        
        const rightBumper = new THREE.Mesh(bumperGeometry, bumperMaterial);
        rightBumper.position.set(0, 0, -this.physics.HULL_DIMENSIONS.width / 2 - 0.05);
        rightBumper.rotation.z = Math.PI / 2;
        this.raftGroup.add(rightBumper);
        
        const frameGeometry = new THREE.BoxGeometry(0.05, 2.2, 0.05);
        const frameMaterial = new THREE.MeshPhongMaterial({ color: 0xBDC3C7 });
        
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
        
        const bunkGeometry = new THREE.BoxGeometry(2.4, 0.1, 1.1);
        const bunkMaterial = new THREE.MeshPhongMaterial({ color: 0x34495E });
        
        const lowerBunk = new THREE.Mesh(bunkGeometry, bunkMaterial);
        lowerBunk.position.set(0, 0.4, 0);
        lowerBunk.castShadow = true;
        this.raftGroup.add(lowerBunk);
        
        const upperBunk = new THREE.Mesh(bunkGeometry, bunkMaterial);
        upperBunk.position.set(0, 1.4, 0);
        upperBunk.castShadow = true;
        this.raftGroup.add(upperBunk);
        
        const mattressGeometry = new THREE.BoxGeometry(2.3, 0.15, 1.0);
        const mattressMaterial = new THREE.MeshPhongMaterial({ color: 0xE74C3C });
        
        const lowerMattress = new THREE.Mesh(mattressGeometry, mattressMaterial);
        lowerMattress.position.set(0, 0.53, 0);
        this.raftGroup.add(lowerMattress);
        
        const upperMattress = new THREE.Mesh(mattressGeometry, mattressMaterial);
        upperMattress.position.set(0, 1.53, 0);
        this.raftGroup.add(upperMattress);
        
        const railGeometry = new THREE.BoxGeometry(2.4, 0.03, 0.03);
        const railMaterial = new THREE.MeshPhongMaterial({ color: 0xBDC3C7 });
        
        const upperRailFront = new THREE.Mesh(railGeometry, railMaterial);
        upperRailFront.position.set(0, 1.8, 0.57);
        this.raftGroup.add(upperRailFront);
        
        const upperRailBack = new THREE.Mesh(railGeometry, railMaterial);
        upperRailBack.position.set(0, 1.8, -0.57);
        this.raftGroup.add(upperRailBack);
        
        const canopyFrameGeometry = new THREE.TorusGeometry(1.3, 0.02, 8, 16, Math.PI);
        const canopyFrameMaterial = new THREE.MeshPhongMaterial({ color: 0x95A5A6 });
        
        for (let i = 0; i < 3; i++) {
            const frame = new THREE.Mesh(canopyFrameGeometry, canopyFrameMaterial);
            frame.position.set(-0.8 + i * 0.8, 2.1, 0);
            frame.rotation.z = Math.PI / 2;
            this.raftGroup.add(frame);
        }
        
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
        
        const beaconGeometry = new THREE.BoxGeometry(0.2, 0.3, 0.1);
        const beaconMaterial = new THREE.MeshPhongMaterial({ color: 0xFF8C00 });
        const beaconMesh = new THREE.Mesh(beaconGeometry, beaconMaterial);
        beaconMesh.position.set(1.0, 2.3, 0.4);
        this.raftGroup.add(beaconMesh);
        
        this.beaconLight = new THREE.PointLight(0xFF0000, 0, 10);
        this.beaconLight.position.set(1.0, 2.4, 0.4);
        this.raftGroup.add(this.beaconLight);
        
        const solarGeometry = new THREE.PlaneGeometry(0.8, 0.6);
        const solarMaterial = new THREE.MeshPhongMaterial({ 
            color: 0x1A1A2E,
            shininess: 100
        });
        const solarMesh = new THREE.Mesh(solarGeometry, solarMaterial);
        solarMesh.position.set(0, 2.1, 0);
        solarMesh.rotation.x = -Math.PI / 4;
        this.raftGroup.add(solarMesh);
        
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

        // --- Physics Body ---
        const totalMass = this.getTotalRaftMass();
        this.physics.createRaftBody(totalMass);
    }
    
    createWater() {
        const waterGeometry = new THREE.PlaneGeometry(300, 300, 200, 200);
        this.waterGeometry = waterGeometry;
        
        const waterMaterial = new THREE.MeshPhongMaterial({
            color: 0x1E90FF,
            transparent: true,
            opacity: 0.75,
            shininess: 100,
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
        const segments = 100; // Reduced segments for performance with heightfield
        const terrainGeometry = new THREE.PlaneGeometry(terrainSize, terrainSize, segments, segments);
        
        const noise = createNoise2D();
        const vertices = terrainGeometry.attributes.position.array;
        const heightData = [];

        for (let i = 0; i <= segments; i++) {
            heightData.push([]);
            for (let j = 0; j <= segments; j++) {
                const vertIndex = (i * (segments + 1) + j);
                const x = vertices[vertIndex * 3];
                const z = vertices[vertIndex * 3 + 2];

                let dist = Math.sqrt(x * x + z * z);
                let valley = dist * 0.4;
                valley = Math.max(0, valley - 10);

                let h = valley;
                h += noise(x / 50, z / 50) * 5;
                h += noise(x / 15, z / 15) * 1.5;

                vertices[vertIndex * 3 + 1] = h;
                heightData[i].push(h);
            }
        }
        
        terrainGeometry.rotateX(-Math.PI / 2);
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

        this.terrainMesh = new THREE.Mesh(terrainGeometry, terrainMaterial);
        this.terrainMesh.position.y = -10;
        this.terrainMesh.receiveShadow = true;
        this.scene.add(this.terrainMesh);

        this.physics.createTerrain(heightData, terrainSize, terrainSize, this.terrainMesh.position);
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
        this.debris.forEach(d => {
            this.scene.remove(d.mesh);
            this.physics.world.removeBody(d.body);
        });
        this.debris = [];
        this.physics.debrisBodies = [];
        
        const debrisTypes = [
            { type: 'log', color: 0x8B4513, mass: 50, shapeType: 'box', size: {x: 0.6, y: 0.6, z: 4} }, 
            { type: 'plank', color: 0x654321, mass: 20, shapeType: 'box', size: {x: 2, y: 0.2, z: 1} },
            { type: 'barrel', color: 0x2F4F4F, mass: 30, shapeType: 'sphere', size: {radius: 0.8} },
        ];
        
        for(let i=0; i < 5; i++) {
            const debrisInfo = debrisTypes[i % debrisTypes.length];
            const position = {
                x: (Math.random() - 0.5) * 20,
                y: this.physics.waterLevel + 5 + Math.random() * 5,
                z: (Math.random() - 0.5) * 20
            };

            const body = this.physics.createDebrisBody({ ...debrisInfo, position });

            let geometry;
            if(debrisInfo.shapeType === 'sphere') {
                geometry = new THREE.SphereGeometry(debrisInfo.size.radius);
            } else {
                geometry = new THREE.BoxGeometry(debrisInfo.size.x, debrisInfo.size.y, debrisInfo.size.z);
            }
            const material = new THREE.MeshPhongMaterial({ color: debrisInfo.color });
            const mesh = new THREE.Mesh(geometry, material);
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            this.scene.add(mesh);
            
            this.debris.push({ mesh, body });
        }
    }
    
    updateWater() {
        if (!this.waterMesh || !this.waterGeometry) return;
        
        this.waterTime += 0.01;
        
        this.waterMesh.position.y = this.physics.waterLevel;
        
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
        
        const depth = Math.max(0, this.physics.waterLevel);
        const darknessFactor = Math.min(1, depth / 50);
        const waterColor = new THREE.Color().lerpColors(
            new THREE.Color(0x1E90FF),
            new THREE.Color(0x000080),
            darknessFactor
        );

        const stormFactor = this.physics.isStormActive ? Math.min(1, this.physics.windSpeed / 60) : 0;
        const stormColor = new THREE.Color(0x334455);
        waterColor.lerp(stormColor, stormFactor);

        this.waterMaterial.color = waterColor;
        this.waterMaterial.opacity = 0.75 + stormFactor * 0.15;
    }
    
    updateRaftVisuals() {
        if (!this.raftGroup) return;
        
        if (this.physics.beaconActive) {
            this.beaconLight.intensity = Math.sin(this.waterTime * 10) * 0.5 + 0.5;
            this.beaconLight.color.setHex(0xFF0000);
        } else {
            this.beaconLight.intensity = 0;
        }
        
        const canopyMesh = this.raftGroup.children.find(child => 
            child.material && child.material.color && child.material.color.getHex() === 0xFF6B35
        );
        if (canopyMesh) {
            canopyMesh.visible = this.physics.canopyDeployed;
        }
    }
    
    updateEnvironment() {
        const stormFactor = this.physics.isStormActive ? Math.min(1, this.physics.windSpeed / 60) : 0;

        if (this.nightMode !== this.physics.nightMode || stormFactor > 0) {
            this.nightMode = this.physics.nightMode;
            const isDark = this.nightMode || stormFactor > 0.1;
            const darkBg = new THREE.Color(0x0a101a);
            const lightBg = new THREE.Color(0x87CEEB);
            const targetBg = isDark ? darkBg : lightBg;
            
            this.scene.background.lerp(targetBg, 0.1);
            this.scene.fog.color.copy(this.scene.background);

            const lightHem = new THREE.Color(0x87CEEB);
            const darkHem = new THREE.Color(0x333344);
            const targetHem = isDark ? darkHem : lightHem;
            this.hemisphereLight.color.lerp(targetHem, 0.1);
            this.hemisphereLight.groundColor.lerp(targetHem, 0.1);
        }
        
        if (this.physics.isStormActive) {
            this.rain.visible = true;
            this.clouds.forEach(c => c.visible = true);

            const positions = this.rainGeometry.attributes.position.array;
            for (let i = 1; i < positions.length; i += 3) {
                positions[i] -= 2;
                if (positions[i] < -20) {
                    positions[i] = 100;
                }
            }
            this.rainGeometry.attributes.position.needsUpdate = true;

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
        
        const deltaTime = this.clock.getDelta() * 1000;
        
        this.physics.update(deltaTime);
        
        if (this.raftGroup && this.physics.raftBody) {
            this.raftGroup.position.copy(this.physics.raftBody.position);
            this.raftGroup.quaternion.copy(this.physics.raftBody.quaternion);
        }
        this.debris.forEach(d => {
            d.mesh.position.copy(d.body.position);
            d.mesh.quaternion.copy(d.body.quaternion);
        });
        
        this.updateWater();
        this.updateRaftVisuals();
        this.updateEnvironment();
        
        this.controls.update();
        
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
        this.physics.waterLevel = 30;
        this.physics.currentFlow = 2;
        this.physics.windSpeed = 25;
    }
    
    runDebrisTest() {
        this.physics.waterLevel = 10;
        this.createDebris();
    }
    
    runStormTest() {
        this.physics.activateStormTest();
    }
    
    runCapsizeTest() {
        if (this.physics.raftBody) {
            const torque = new CANNON.Vec3(0, 0, 200000); // Apply torque on z-axis for roll
            this.physics.raftBody.applyLocalTorque(torque);
        }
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
        this.debris.forEach(d => {
            this.scene.remove(d.mesh);
        });
        this.debris = [];
    }
}

// Initialize simulation when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
    window.floodRaftSimulation = new FloodRaftSimulation();
});

export { FloodRaftSimulation };