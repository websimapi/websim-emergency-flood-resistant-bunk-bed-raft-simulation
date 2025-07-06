import { FloodRaftSimulation } from './simulation.js';

// UI Controls and Real-time Data Updates
class SimulationControls {
    constructor() {
        this.simulation = null;
        this.updateInterval = null;
        this.beaconBlinkInterval = null;
        
        this.init();
    }
    
    init() {
        // Wait for simulation to be ready
        const checkSimulation = () => {
            if (window.floodRaftSimulation && window.floodRaftSimulation.ready) {
                this.simulation = window.floodRaftSimulation;
                this.setupControls();
                this.setupStatusUpdates();
            } else {
                setTimeout(checkSimulation, 100);
            }
        };
        checkSimulation();
    }
    
    setupControls() {
        // Environmental controls
        this.setupSliderControl('waterDepth', 'waterDepthValue', (value) => {
            if (!this.simulation.physics.isStormActive) {
                this.simulation.physics.waterLevel = parseFloat(value);
            }
            this.updateDisplay('waterDepthValue', `${this.simulation.physics.waterLevel.toFixed(1)}m`);
        });
        
        this.setupSliderControl('windSpeed', 'windSpeedValue', (value) => {
            if (!this.simulation.physics.isStormActive) {
                this.simulation.physics.windSpeed = parseFloat(value);
            }
            this.updateDisplay('windSpeedValue', `${this.simulation.physics.windSpeed.toFixed(0)} mph`);
        });
        
        this.setupSliderControl('currentFlow', 'currentFlowValue', (value) => {
             if (!this.simulation.physics.isStormActive) {
                this.simulation.physics.currentFlow = parseFloat(value);
            }
            this.updateDisplay('currentFlowValue', `${this.simulation.physics.currentFlow.toFixed(1)} m/s`);
        });
        
        this.setupSliderControl('occupantWeight', 'occupantWeightValue', (value) => {
            this.simulation.physics.occupantWeight = parseFloat(value);
            this.updateDisplay('occupantWeightValue', `${value} kg`);
        });
        
        // Scenario buttons
        this.setupButton('floodTest', () => this.simulation.runFloodTest());
        this.setupButton('debrisTest', () => this.simulation.runDebrisTest());
        this.setupButton('stormTest', () => this.simulation.runStormTest());
        this.setupButton('capsizeTest', () => this.simulation.runCapsizeTest());
        this.setupButton('rescueTest', () => this.simulation.runRescueTest());
        this.setupButton('resetTest', () => this.simulation.resetSimulation());
        
        // System configuration checkboxes
        this.setupCheckbox('canopyDeployed', (checked) => {
            this.simulation.physics.canopyDeployed = checked;
        });
        
        this.setupCheckbox('beaconActive', (checked) => {
            this.simulation.physics.beaconActive = checked;
        });
        
        this.setupCheckbox('solarPanel', (checked) => {
            this.simulation.physics.solarPanelActive = checked;
        });
        
        this.setupCheckbox('nightMode', (checked) => {
            this.simulation.physics.nightMode = checked;
        });
        
        // Beacon activation button
        this.setupButton('activateBeacon', () => {
            this.simulation.physics.beaconActive = !this.simulation.physics.beaconActive;
            this.updateBeaconButton();
        });
    }
    
    setupSliderControl(sliderId, valueId, callback) {
        const slider = document.getElementById(sliderId);
        const valueDisplay = document.getElementById(valueId);
        
        if (slider && valueDisplay) {
            slider.addEventListener('input', (e) => {
                callback(e.target.value);
            });

            // Set initial slider positions from physics, but don't call callback yet
            if (slider.id === 'waterDepth') slider.value = this.simulation.physics.waterLevel;
            if (slider.id === 'windSpeed') slider.value = this.simulation.physics.windSpeed;
            if (slider.id === 'currentFlow') slider.value = this.simulation.physics.currentFlow;
            if (slider.id === 'occupantWeight') slider.value = this.simulation.physics.occupantWeight;
            
            // Initialize display
            callback(slider.value);
        }
    }
    
    setupButton(buttonId, callback) {
        const button = document.getElementById(buttonId);
        if (button) {
            button.addEventListener('click', callback);
        }
    }
    
    setupCheckbox(checkboxId, callback) {
        const checkbox = document.getElementById(checkboxId);
        if (checkbox) {
            checkbox.addEventListener('change', (e) => {
                callback(e.target.checked);
            });
            
            // Initialize
            callback(checkbox.checked);
        }
    }
    
    setupStatusUpdates() {
        // Update status displays every 100ms
        this.updateInterval = setInterval(() => {
            this.updateStatusDisplays();
        }, 100);
        
        // Update beacon blink animation
        this.beaconBlinkInterval = setInterval(() => {
            this.updateBeaconDisplay();
        }, 500);
    }
    
    updateStatusDisplays() {
        if (!this.simulation || !this.simulation.physics) return;
        
        const physics = this.simulation.physics;
        
        // Water level
        this.updateDisplay('waterLevel', `${physics.waterLevel.toFixed(1)}m`);
        document.getElementById('waterDepth').value = physics.waterLevel;
        
        // Wind Speed
        document.getElementById('windSpeed').value = physics.windSpeed;
        this.updateDisplay('windSpeedValue', `${physics.windSpeed.toFixed(0)} mph`);

        // Current Flow
        document.getElementById('currentFlow').value = physics.currentFlow;
        this.updateDisplay('currentFlowValue', `${physics.currentFlow.toFixed(1)} m/s`);

        // Buoyancy force
        this.updateDisplay('buoyancyForce', `${physics.buoyancyForce.toFixed(0)} N`);
        
        // Stability
        const stabilityElement = document.getElementById('stability');
        if (stabilityElement) {
            stabilityElement.textContent = physics.stability;
            stabilityElement.className = this.getStabilityClass(physics.stability);
        }
        
        // GPS status
        const gpsElement = document.getElementById('gpsStatus');
        if (gpsElement) {
            gpsElement.textContent = physics.beaconActive ? 'ACTIVE' : 'INACTIVE';
            gpsElement.className = physics.beaconActive ? 'status-safe' : 'status-inactive';
        }
        
        // Load capacity
        const loadCapacity = 200 - physics.occupantWeight;
        this.updateDisplay('loadCapacity', `${loadCapacity} kg`);
        
        // Battery level
        this.updateDisplay('batteryLevel', `${physics.batteryLevel.toFixed(0)}%`);
        
        // Signal strength (simulated based on conditions)
        const signalStrength = this.calculateSignalStrength(physics);
        this.updateDisplay('signalStrength', signalStrength);
        
        // Physics data
        this.updateDisplay('displacementVolume', `${physics.DISPLACEMENT_VOLUME.toFixed(2)} m³`);
        
        const centerOfMass = physics.calculateCenterOfMass();
        this.updateDisplay('centerOfMass', 
            `${centerOfMass.x.toFixed(1)}, ${centerOfMass.y.toFixed(1)}, ${centerOfMass.z.toFixed(1)}`);
        
        this.updateDisplay('dragCoeff', physics.DRAG_COEFFICIENT.toFixed(2));
        
        const rollAngle = physics.rotation.x * 180 / Math.PI;
        this.updateDisplay('rollAngle', `${rollAngle.toFixed(1)}°`);
        
        const pitchAngle = physics.rotation.z * 180 / Math.PI;
        this.updateDisplay('pitchAngle', `${pitchAngle.toFixed(1)}°`);
        
        this.updateDisplay('impactForce', `${physics.impactForce.toFixed(0)} N`);
    }
    
    updateBeaconDisplay() {
        if (!this.simulation || !this.simulation.physics) return;
        
        const beaconLight = document.getElementById('beaconLight');
        const beaconButton = document.getElementById('activateBeacon');
        
        if (this.simulation.physics.beaconActive) {
            beaconLight.classList.add('active');
            beaconButton.classList.add('active');
            beaconButton.textContent = 'DEACTIVATE SOS';
        } else {
            beaconLight.classList.remove('active');
            beaconButton.classList.remove('active');
            beaconButton.textContent = 'ACTIVATE SOS';
        }
    }
    
    updateBeaconButton() {
        this.updateBeaconDisplay();
    }
    
    getStabilityClass(stability) {
        switch (stability) {
            case 'STABLE': return 'status-safe';
            case 'CAUTION': return 'status-warning';
            case 'UNSTABLE': return 'status-warning';
            case 'CRITICAL': return 'status-danger';
            default: return 'status-inactive';
        }
    }
    
    calculateSignalStrength(physics) {
        // Simulate signal strength based on conditions
        let strength = 100;
        
        // Reduce strength based on weather conditions
        if (physics.windSpeed > 40) strength -= 20;
        if (physics.waterLevel > 30) strength -= 15;
        if (physics.currentFlow > 5) strength -= 10;
        
        // Reduce strength based on stability
        if (physics.stability === 'UNSTABLE') strength -= 15;
        if (physics.stability === 'CRITICAL') strength -= 30;
        
        // Reduce strength based on battery level
        if (physics.batteryLevel < 50) strength -= 10;
        if (physics.batteryLevel < 20) strength -= 20;
        
        strength = Math.max(0, strength);
        
        if (strength > 80) return 'Strong';
        if (strength > 60) return 'Good';
        if (strength > 40) return 'Moderate';
        if (strength > 20) return 'Weak';
        return 'Poor';
    }
    
    updateDisplay(elementId, value) {
        const element = document.getElementById(elementId);
        if (element) {
            element.textContent = value;
        }
    }
    
    destroy() {
        if (this.updateInterval) {
            clearInterval(this.updateInterval);
        }
        if (this.beaconBlinkInterval) {
            clearInterval(this.beaconBlinkInterval);
        }
    }
}

// Initialize controls when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
    window.simulationControls = new SimulationControls();
});

// Handle page unload
window.addEventListener('beforeunload', () => {
    if (window.simulationControls) {
        window.simulationControls.destroy();
    }
    if (window.floodRaftSimulation) {
        window.floodRaftSimulation.destroy();
    }
});