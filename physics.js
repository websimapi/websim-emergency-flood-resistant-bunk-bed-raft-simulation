import * as CANNON from 'cannon-es';

// Advanced Physics Engine using cannon-es
class FloodRaftPhysics {
    constructor() {
        this.world = new CANNON.World({
            gravity: new CANNON.Vec3(0, -9.81, 0),
            allowSleep: true,
        });

        // Materials for contact properties
        this.groundMaterial = new CANNON.Material('ground');
        this.raftMaterial = new CANNON.Material('raft');
        this.debrisMaterial = new CANNON.Material('debris');

        this.world.addContactMaterial(new CANNON.ContactMaterial(this.groundMaterial, this.raftMaterial, { friction: 0.5, restitution: 0.1 }));
        this.world.addContactMaterial(new CANNON.ContactMaterial(this.debrisMaterial, this.raftMaterial, { friction: 0.2, restitution: 0.5 }));
        this.world.addContactMaterial(new CANNON.ContactMaterial(this.groundMaterial, this.debrisMaterial, { friction: 0.7, restitution: 0.2 }));
        this.world.addContactMaterial(new CANNON.ContactMaterial(this.debrisMaterial, this.debrisMaterial, { friction: 0.1, restitution: 0.4 }));

        // Physical constants and specs for UI
        this.HULL_DIMENSIONS = { length: 2.5, width: 1.2, height: 0.6 };
        this.DISPLACEMENT_VOLUME = this.HULL_DIMENSIONS.length * this.HULL_DIMENSIONS.width * this.HULL_DIMENSIONS.height;
        this.DRAG_COEFFICIENT = 1.1;

        // Bodies
        this.raftBody = null;
        this.debrisBodies = [];

        // Environmental conditions
        this.waterLevel = -5;
        this.windSpeed = 0;
        this.currentFlow = 0;
        this.occupantWeight = 100;

        // System configuration
        this.canopyDeployed = true;
        this.beaconActive = false;
        this.solarPanelActive = false;
        this.nightMode = false;

        // Storm simulation
        this.isStormActive = false;
        this.stormStartTime = 0;
        this.maxWaterLevel = 40;
        this.waterRiseRate = 0.5;

        // Metrics for UI
        this.stability = 'STABLE';
        this.impactForce = 0;
        this.buoyancyForce = 0;
        this.batteryLevel = 100;
        this.position = { x: 0, y: 0.3, z: 0 };
        this.rotation = { x: 0, y: 0, z: 0 };
        
        // Battery system (from old physics)
        this.batteryDrainRate = 0.1; // %/minute when beacon active
        this.solarChargeRate = 0.5; // %/minute when solar active
        
        // Add pre-step listener to apply custom forces
        this.world.addEventListener('preStep', () => this.applyFluidForces());
    }

    createRaftBody(mass) {
        const shape = new CANNON.Box(new CANNON.Vec3(this.HULL_DIMENSIONS.length / 2, this.HULL_DIMENSIONS.height / 2, this.HULL_DIMENSIONS.width / 2));
        this.raftBody = new CANNON.Body({
            mass: mass,
            material: this.raftMaterial,
            position: new CANNON.Vec3(0, 5, 0), // Start higher to settle
            angularDamping: 0.8,
            linearDamping: 0.5,
        });
        this.raftBody.addShape(shape);
        this.world.addBody(this.raftBody);

        this.raftBody.addEventListener('collide', (event) => {
            const impactVelocity = event.contact.getImpactVelocityAlongNormal();
            this.impactForce = Math.abs(impactVelocity * this.raftBody.mass);
            if (this.impactForce > 1000) { // Higher threshold for auto-activation
                this.beaconActive = true;
            }
        });
        
        return this.raftBody;
    }

    createTerrain(terrainData, width, height, position) {
        const heightfieldShape = new CANNON.Heightfield(terrainData, {
            elementSize: width / (terrainData[0].length - 1)
        });
        
        const terrainBody = new CANNON.Body({ mass: 0, material: this.groundMaterial });
        terrainBody.addShape(heightfieldShape);
        terrainBody.position.set(
            -width / 2, 
            position.y,
            height / 2
        );
        terrainBody.quaternion.setFromAxisAngle(new CANNON.Vec3(1, 0, 0), -Math.PI / 2);
        this.world.addBody(terrainBody);
    }
    
    createDebrisBody(debrisInfo) {
        const { position, mass, shapeType, size } = debrisInfo;
        let shape;

        if (shapeType === 'sphere') {
            shape = new CANNON.Sphere(size.radius);
        } else if (shapeType === 'box') {
            shape = new CANNON.Box(new CANNON.Vec3(size.x / 2, size.y / 2, size.z / 2));
        } else { // cylinder as a box for simplicity
            shape = new CANNON.Box(new CANNON.Vec3(size.radius, size.height / 2, size.radius));
        }

        const debrisBody = new CANNON.Body({
            mass,
            material: this.debrisMaterial,
            position: new CANNON.Vec3(position.x, position.y, position.z),
            linearDamping: 0.4,
            angularDamping: 0.4,
        });
        debrisBody.addShape(shape);
        this.world.addBody(debrisBody);
        this.debrisBodies.push(debrisBody);
        return debrisBody;
    }

    applyFluidForces() {
        if (this.raftBody) {
            this.applyForcesToBody(this.raftBody, true);
        }
        this.debrisBodies.forEach(body => {
            this.applyForcesToBody(body, false);
        });
    }
    
    applyForcesToBody(body, isRaft) {
        const bodyCenter = body.position;
        const boundingRadius = body.shapes[0].boundingSphereRadius;

        // Early exit if body is well above water
        if (bodyCenter.y - boundingRadius > this.waterLevel) {
            if(isRaft) this.buoyancyForce = 0;
            return;
        }

        const shape = body.shapes[0]; // Assuming one shape per body
        let submergedFactor = (this.waterLevel - (bodyCenter.y - boundingRadius)) / (2 * boundingRadius);
        submergedFactor = Math.max(0, Math.min(1, submergedFactor));

        if (submergedFactor <= 0) {
            if (isRaft) this.buoyancyForce = 0;
            return;
        }

        // --- Buoyancy Force ---
        // Simplified: force applied at center of volume of submerged part
        const bodyVolume = shape.volume();
        const submergedVolume = bodyVolume * submergedFactor;
        const buoyancyMag = submergedVolume * 1000 * 9.81; // WATER_DENSITY * GRAVITY
        const buoyancyForce = new CANNON.Vec3(0, buoyancyMag, 0);
        
        // Apply force at the center of buoyancy (approximate) to induce some torque
        const pointOfApplication = new CANNON.Vec3(bodyCenter.x, bodyCenter.y - boundingRadius * submergedFactor, bodyCenter.z);
        body.applyForce(buoyancyForce, body.position.vadd(pointOfApplication).scale(0.5));

        if (isRaft) {
            this.buoyancyForce = buoyancyMag;
        }

        // --- Drag Forces ---
        // Viscous Water Drag
        const dragCoeff = 2.0; // higher for water
        const waterDragMag = 0.5 * 1000 * body.velocity.lengthSquared() * dragCoeff * (Math.PI * boundingRadius * boundingRadius) * submergedFactor;
        const waterDragForce = body.velocity.clone().negate().normalize().scale(waterDragMag);
        body.applyForce(waterDragForce, bodyCenter);

        // Current Force
        if (this.currentFlow > 0) {
            const underwaterArea = Math.PI * boundingRadius * boundingRadius * submergedFactor;
            const currentForceMag = 0.5 * 1000 * this.currentFlow ** 2 * underwaterArea * 0.8;
            const currentForce = new CANNON.Vec3(0, 0, currentForceMag); // Assuming current along Z
            body.applyForce(currentForce, bodyCenter);
        }
        
        // --- Wind Force (only on raft, if above water) ---
        if (isRaft) {
            const aboveWaterFactor = 1 - submergedFactor;
            if (aboveWaterFactor > 0 && this.windSpeed > 0) {
                const windMps = this.windSpeed * 0.44704;
                const exposedArea = (this.canopyDeployed ? 3.0 : 1.0) * aboveWaterFactor;
                const windForceMag = 0.5 * 1.225 * windMps**2 * exposedArea;
                const windForce = new CANNON.Vec3(windForceMag, 0, 0); // Wind along X
                body.applyForce(windForce, new CANNON.Vec3(bodyCenter.x, bodyCenter.y + boundingRadius*0.5, bodyCenter.z));
            }
        }
    }

    update(deltaTime) {
        if (deltaTime > 0) {
            this.world.step(1 / 60, deltaTime / 1000, 3);
        }

        this.updateStorm(deltaTime);
        this.updateBattery(deltaTime);
        this.impactForce *= 0.95; // Decay impact force display

        if (this.raftBody) {
            this.position.x = this.raftBody.position.x;
            this.position.y = this.raftBody.position.y;
            this.position.z = this.raftBody.position.z;
            
            const euler = new CANNON.Vec3();
            this.raftBody.quaternion.toEuler(euler); // Use default 'YXZ' order which is supported
            this.rotation.x = euler.x;
            this.rotation.y = euler.y;
            this.rotation.z = euler.z;

            this.calculateStability();
        }
    }

    calculateStability() {
        // Roll is rotation around Z-axis, Pitch is around X-axis in cannon-es default setup
        const rollAngle = Math.abs(this.rotation.z * 180 / Math.PI);
        const pitchAngle = Math.abs(this.rotation.x * 180 / Math.PI);
        
        if (rollAngle > 45 || pitchAngle > 45) this.stability = 'CRITICAL';
        else if (rollAngle > 30 || pitchAngle > 30) this.stability = 'UNSTABLE';
        else if (rollAngle > 15 || pitchAngle > 15) this.stability = 'CAUTION';
        else this.stability = 'STABLE';
    }

    calculateCenterOfMass() {
        // This is now handled by the physics engine, but we can provide a value for the UI.
        const hullCenterY = this.HULL_DIMENSIONS.height / 2;
        const occupantCenterY = this.HULL_DIMENSIONS.height + 0.5;
        const totalMass = 150 + this.occupantWeight; // Estimate
        const hullMass = 150;
        const centerY = (hullMass * hullCenterY + this.occupantWeight * occupantCenterY) / totalMass;
        return { x: 0, y: centerY, z: 0 };
    }

    updateBattery(deltaTime) {
        if (this.beaconActive) this.batteryLevel -= this.batteryDrainRate * (deltaTime / 60000);
        if (this.solarPanelActive && this.batteryLevel < 100) this.batteryLevel += this.solarChargeRate * (deltaTime / 60000);
        this.batteryLevel = Math.max(0, Math.min(100, this.batteryLevel));
        if (this.batteryLevel < 5) this.beaconActive = false;
    }

    updateStorm(deltaTime) {
        if (!this.isStormActive) return;
        const elapsedTime = (performance.now() - this.stormStartTime) / 1000;
        if (this.waterLevel < this.maxWaterLevel) this.waterLevel += this.waterRiseRate * (deltaTime / 1000);
        this.windSpeed = Math.min(60, elapsedTime * 5);
        this.currentFlow = Math.min(5, elapsedTime * 0.4);
    }

    reset() {
        if (this.raftBody) {
            this.raftBody.position.set(0, 5, 0);
            this.raftBody.velocity.set(0, 0, 0);
            this.raftBody.angularVelocity.set(0, 0, 0);
            this.raftBody.quaternion.setFromAxisAngle(new CANNON.Vec3(0,0,0), 0);
        }
        
        this.debrisBodies.forEach(body => this.world.removeBody(body));
        this.debrisBodies = [];

        this.waterLevel = -5;
        this.windSpeed = 0;
        this.currentFlow = 0;
        this.impactForce = 0;
        this.beaconActive = false;
        this.isStormActive = false;
        this.batteryLevel = 100;
        this.stability = 'STABLE';
    }
}

export { FloodRaftPhysics };