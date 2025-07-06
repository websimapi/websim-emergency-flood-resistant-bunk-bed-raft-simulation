// Advanced Physics Engine for Flood-Resistant Bunk Bed Raft System
class FloodRaftPhysics {
    constructor() {
        // Physical constants
        this.GRAVITY = 9.81; // m/s²
        this.WATER_DENSITY = 1000; // kg/m³
        this.AIR_DENSITY = 1.225; // kg/m³
        this.DRAG_COEFFICIENT = 1.1; // For raft-like shapes
        
        // Hull specifications (HDPE properties)
        this.HULL_DIMENSIONS = { length: 2.5, width: 1.2, height: 0.6 }; // meters
        this.HULL_MATERIAL_DENSITY = 930; // kg/m³ (HDPE)
        this.HULL_THICKNESS = 0.05; // meters
        this.HULL_MASS = this.calculateHullMass();
        
        // Buoyancy calculations
        this.DISPLACEMENT_VOLUME = this.HULL_DIMENSIONS.length * this.HULL_DIMENSIONS.width * this.HULL_DIMENSIONS.height;
        this.MAX_BUOYANCY_FORCE = this.DISPLACEMENT_VOLUME * this.WATER_DENSITY * this.GRAVITY;
        
        // System state
        this.position = { x: 0, y: 0.3, z: 0 }; // Start on the ground
        this.velocity = { x: 0, y: 0, z: 0 };
        this.rotation = { x: 0, y: 0, z: 0 };
        this.angularVelocity = { x: 0, y: 0, z: 0 };
        
        // Environmental conditions
        this.waterLevel = -10; // Start with water below ground
        this.windSpeed = 0;
        this.currentFlow = 0;
        this.occupantWeight = 100; // kg
        
        // System configuration
        this.canopyDeployed = true;
        this.beaconActive = false;
        this.solarPanelActive = false;
        
        // Storm simulation
        this.isStormActive = false;
        this.stormStartTime = 0;
        this.maxWaterLevel = 40; // Target water level for storm
        this.waterRiseRate = 0.5; // meters per second in simulation time
        
        // Stability metrics
        this.stability = 'STABLE';
        this.impactForce = 0;
        this.buoyancyForce = 0;
        
        // Battery system
        this.batteryLevel = 100;
        this.batteryDrainRate = 0.1; // %/minute when beacon active
        this.solarChargeRate = 0.5; // %/minute when solar active
        
        // Collision detection
        this.collisionObjects = [];
        this.lastCollisionTime = 0;
        
        // Performance tracking
        this.lastUpdate = performance.now();
        this.deltaTime = 0;
    }
    
    calculateHullMass() {
        // Calculate mass of hollow HDPE hull
        const outerVolume = this.HULL_DIMENSIONS.length * this.HULL_DIMENSIONS.width * this.HULL_DIMENSIONS.height;
        const innerVolume = (this.HULL_DIMENSIONS.length - 2 * this.HULL_THICKNESS) * 
                           (this.HULL_DIMENSIONS.width - 2 * this.HULL_THICKNESS) * 
                           (this.HULL_DIMENSIONS.height - this.HULL_THICKNESS);
        const materialVolume = outerVolume - innerVolume;
        return materialVolume * this.HULL_MATERIAL_DENSITY;
    }
    
    getTotalMass() {
        // Hull + frame + mattresses + occupants + equipment
        const frameMass = 25; // kg (aluminum frame)
        const mattressMass = 15; // kg (closed-cell foam mattresses)
        const equipmentMass = 10; // kg (beacon, solar panel, etc.)
        
        return this.HULL_MASS + frameMass + mattressMass + equipmentMass + this.occupantWeight;
    }
    
    calculateBuoyancy() {
        const raftBottomY = this.position.y - this.HULL_DIMENSIONS.height / 2;
        if (this.waterLevel <= raftBottomY) {
            this.buoyancyForce = 0;
            return { x: 0, y: 0, z: 0 };
        }
        
        // Calculate submerged depth based on water level and hull orientation
        const submergedDepth = Math.min(this.waterLevel - raftBottomY, this.HULL_DIMENSIONS.height);
        const submergedVolume = this.HULL_DIMENSIONS.length * this.HULL_DIMENSIONS.width * Math.max(0, submergedDepth);
        
        // Apply Archimedes' principle
        this.buoyancyForce = submergedVolume * this.WATER_DENSITY * this.GRAVITY;
        
        return { x: 0, y: this.buoyancyForce, z: 0 };
    }
    
    calculateDrag() {
        const speed = Math.sqrt(this.velocity.x ** 2 + this.velocity.y ** 2 + this.velocity.z ** 2);
        if (speed === 0) return { x: 0, y: 0, z: 0 };
        
        // Dynamic pressure
        const dynamicPressure = 0.5 * this.WATER_DENSITY * speed ** 2;
        
        // Reference area (frontal area in direction of motion)
        const referenceArea = this.HULL_DIMENSIONS.width * this.HULL_DIMENSIONS.height;
        
        // Drag force magnitude
        const dragMagnitude = this.DRAG_COEFFICIENT * dynamicPressure * referenceArea;
        
        // Apply drag opposite to velocity direction
        const dragForce = {
            x: -dragMagnitude * (this.velocity.x / speed),
            y: -dragMagnitude * (this.velocity.y / speed),
            z: -dragMagnitude * (this.velocity.z / speed)
        };
        
        return dragForce;
    }
    
    calculateWindForce() {
        if (this.windSpeed === 0) return { x: 0, y: 0, z: 0 };
        
        // Wind force calculation
        const windDynamicPressure = 0.5 * this.AIR_DENSITY * (this.windSpeed * 0.44704) ** 2; // Convert mph to m/s
        
        // Exposed area (canopy and sides above water)
        const exposedArea = this.canopyDeployed ? 
            this.HULL_DIMENSIONS.length * this.HULL_DIMENSIONS.width * 1.5 : // Canopy effect
            this.HULL_DIMENSIONS.length * this.HULL_DIMENSIONS.width * 0.5;
        
        const windForce = windDynamicPressure * exposedArea * 0.8; // Wind drag coefficient
        
        return { x: windForce, y: 0, z: 0 }; // Assuming wind from side
    }
    
    calculateCurrentForce() {
        if (this.currentFlow === 0) return { x: 0, y: 0, z: 0 };
        
        const raftBottomY = this.position.y - this.HULL_DIMENSIONS.height / 2;
        const submergedHeight = Math.max(0, this.waterLevel - raftBottomY);

        const currentDynamicPressure = 0.5 * this.WATER_DENSITY * this.currentFlow ** 2;
        const underwaterArea = this.HULL_DIMENSIONS.length * Math.min(submergedHeight, this.HULL_DIMENSIONS.height);
        
        const currentForce = currentDynamicPressure * underwaterArea * 0.6; // Current drag coefficient
        
        return { x: 0, y: 0, z: currentForce };
    }
    
    calculateCenterOfMass() {
        // Dynamic center of mass calculation based on occupant distribution
        const hullCenterY = this.HULL_DIMENSIONS.height / 2;
        const occupantCenterY = this.HULL_DIMENSIONS.height + 0.5; // Above hull
        
        const totalMass = this.getTotalMass();
        const hullMass = this.HULL_MASS + 50; // Hull + frame + equipment
        
        const centerY = (hullMass * hullCenterY + this.occupantWeight * occupantCenterY) / totalMass;
        
        return { x: 0, y: centerY, z: 0 };
    }
    
    calculateStability() {
        const rollAngle = Math.abs(this.rotation.x * 180 / Math.PI);
        const pitchAngle = Math.abs(this.rotation.z * 180 / Math.PI);
        
        // Stability thresholds
        if (rollAngle > 45 || pitchAngle > 45) {
            this.stability = 'CRITICAL';
        } else if (rollAngle > 30 || pitchAngle > 30) {
            this.stability = 'UNSTABLE';
        } else if (rollAngle > 15 || pitchAngle > 15) {
            this.stability = 'CAUTION';
        } else {
            this.stability = 'STABLE';
        }
        
        return this.stability;
    }
    
    detectCollisions() {
        // Simplified collision detection with debris
        for (const object of this.collisionObjects) {
            const distance = Math.sqrt(
                (this.position.x - object.position.x) ** 2 +
                (this.position.y - object.position.y) ** 2 +
                (this.position.z - object.position.z) ** 2
            );
            
            if (distance < object.radius + 1.5) { // 1.5m safety margin
                this.handleCollision(object);
            }
        }
    }
    
    handleCollision(object) {
        const currentTime = performance.now();
        if (currentTime - this.lastCollisionTime < 100) return; // Debounce
        
        this.lastCollisionTime = currentTime;
        
        // Calculate impact force
        const relativeVelocity = Math.sqrt(this.velocity.x ** 2 + this.velocity.y ** 2 + this.velocity.z ** 2);
        this.impactForce = this.getTotalMass() * relativeVelocity * 2; // Simplified impact calculation
        
        // Apply collision response
        const impactDirection = {
            x: (this.position.x - object.position.x) / Math.abs(this.position.x - object.position.x || 1),
            y: 0,
            z: (this.position.z - object.position.z) / Math.abs(this.position.z - object.position.z || 1)
        };
        
        // Bounce effect
        this.velocity.x += impactDirection.x * 2;
        this.velocity.z += impactDirection.z * 2;
        
        // Rotational effect
        this.angularVelocity.x += (Math.random() - 0.5) * 0.1;
        this.angularVelocity.z += (Math.random() - 0.5) * 0.1;
        
        // Auto-activate beacon on significant impact
        if (this.impactForce > 500) {
            this.beaconActive = true;
        }
    }
    
    updateBattery(deltaTime) {
        if (this.beaconActive) {
            this.batteryLevel -= this.batteryDrainRate * (deltaTime / 60000); // Convert ms to minutes
        }
        
        if (this.solarPanelActive && this.batteryLevel < 100) {
            this.batteryLevel += this.solarChargeRate * (deltaTime / 60000);
        }
        
        this.batteryLevel = Math.max(0, Math.min(100, this.batteryLevel));
        
        // Auto-deactivate beacon if battery critical
        if (this.batteryLevel < 5) {
            this.beaconActive = false;
        }
    }

    updateStorm(deltaTime) {
        if (!this.isStormActive) return;

        const elapsedTime = (performance.now() - this.stormStartTime) / 1000; // in seconds

        // Gradually increase water level
        if (this.waterLevel < this.maxWaterLevel) {
            this.waterLevel += this.waterRiseRate * (deltaTime / 1000);
        }

        // Gradually increase wind and current
        this.windSpeed = Math.min(60, elapsedTime * 5);
        this.currentFlow = Math.min(5, elapsedTime * 0.4);

        if (this.waterLevel >= this.maxWaterLevel && this.windSpeed >= 60) {
            // Storm has reached its peak
            // this.isStormActive = false; // Or let it continue
        }
    }
    
    update(deltaTime) {
        this.deltaTime = deltaTime;

        // Update storm simulation
        this.updateStorm(deltaTime);
        
        // Calculate all forces
        const buoyancy = this.calculateBuoyancy();
        const drag = this.calculateDrag();
        const wind = this.calculateWindForce();
        const current = this.calculateCurrentForce();
        const weight = { x: 0, y: -this.getTotalMass() * this.GRAVITY, z: 0 };
        
        // Sum all forces
        const totalForce = {
            x: buoyancy.x + drag.x + wind.x + current.x + weight.x,
            y: buoyancy.y + drag.y + wind.y + current.y + weight.y,
            z: buoyancy.z + drag.z + wind.z + current.z + weight.z
        };
        
        // Apply Newton's second law (F = ma)
        const totalMass = this.getTotalMass();
        const acceleration = {
            x: totalForce.x / totalMass,
            y: totalForce.y / totalMass,
            z: totalForce.z / totalMass
        };
        
        // Update velocity
        this.velocity.x += acceleration.x * deltaTime / 1000;
        this.velocity.y += acceleration.y * deltaTime / 1000;
        this.velocity.z += acceleration.z * deltaTime / 1000;
        
        // Update position
        this.position.x += this.velocity.x * deltaTime / 1000;
        this.position.y += this.velocity.y * deltaTime / 1000;
        this.position.z += this.velocity.z * deltaTime / 1000;

        // Ground constraint
        const groundLevel = 0;
        const raftBottomY = this.position.y - this.HULL_DIMENSIONS.height / 2;
        if (raftBottomY < groundLevel && this.buoyancyForce < this.getTotalMass() * this.GRAVITY) {
            this.position.y = groundLevel + this.HULL_DIMENSIONS.height / 2;
            this.velocity.y = 0;
        }
        
        // Update rotation (simplified)
        this.rotation.x += this.angularVelocity.x * deltaTime / 1000;
        this.rotation.y += this.angularVelocity.y * deltaTime / 1000;
        this.rotation.z += this.angularVelocity.z * deltaTime / 1000;
        
        // Apply damping
        this.velocity.x *= 0.98;
        this.velocity.y *= 0.98;
        this.velocity.z *= 0.98;
        this.angularVelocity.x *= 0.95;
        this.angularVelocity.y *= 0.95;
        this.angularVelocity.z *= 0.95;
        
        // Collision detection
        this.detectCollisions();
        
        // Update stability
        this.calculateStability();
        
        // Update battery
        this.updateBattery(deltaTime);
        
        // Ensure raft stays on water surface when floating
        if (this.waterLevel > 0 && this.buoyancyForce > this.getTotalMass() * this.GRAVITY) {
            const submergedDepth = (this.getTotalMass() / this.WATER_DENSITY) / (this.HULL_DIMENSIONS.length * this.HULL_DIMENSIONS.width);
            const floatHeight = this.waterLevel - submergedDepth;
            
            // Smoothed floating adjustment
            const targetY = floatHeight + this.HULL_DIMENSIONS.height / 2;
            const yDiff = targetY - this.position.y;
            this.velocity.y += yDiff * 0.1;

            if (this.position.y < this.waterLevel - this.HULL_DIMENSIONS.height) {
                this.position.y = this.waterLevel - this.HULL_DIMENSIONS.height;
                this.velocity.y = Math.max(0, this.velocity.y);
            }
        }
    }
    
    // Test scenario methods
    activateFloodTest() {
        this.waterLevel = 30;
        this.currentFlow = 2;
        this.windSpeed = 25;
    }
    
    activateDebrisTest() {
        this.collisionObjects = [
            { position: { x: 5, y: this.waterLevel - 1, z: 0 }, radius: 0.5 },
            { position: { x: -3, y: this.waterLevel - 0.5, z: 2 }, radius: 0.8 },
            { position: { x: 0, y: this.waterLevel - 2, z: -4 }, radius: 1.2 }
        ];
    }
    
    activateStormTest() {
        this.isStormActive = true;
        this.stormStartTime = performance.now();
        this.maxWaterLevel = 40;
        this.waterRiseRate = 0.5; // m/s
    }
    
    activateCapsizeTest() {
        this.angularVelocity.x = 0.5;
        this.angularVelocity.z = 0.3;
    }
    
    reset() {
        this.position = { x: 0, y: 0.3, z: 0 };
        this.velocity = { x: 0, y: 0, z: 0 };
        this.rotation = { x: 0, y: 0, z: 0 };
        this.angularVelocity = { x: 0, y: 0, z: 0 };
        this.waterLevel = -10;
        this.windSpeed = 0;
        this.currentFlow = 0;
        this.collisionObjects = [];
        this.impactForce = 0;
        this.beaconActive = false;
        this.isStormActive = false;
        this.batteryLevel = 100;
        this.stability = 'STABLE';
    }
}

export { FloodRaftPhysics };