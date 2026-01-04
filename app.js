// CTF Simulator - Main Application Logic

// Physical constants - CODATA 2018 recommended values
const H = 6.62607015e-34; // Planck's constant (J·s) - CODATA 2018
const C = 299792458; // Speed of light in vacuum (m/s) - CODATA 2018 (exact)
const E = 1.602176634e-19; // Elementary charge (C) - CODATA 2018 (exact)
const M0 = 9.10938356e-31; // Electron rest mass (kg) - CODATA 2018
const E0 = 510998.9461; // Electron rest energy (eV) - calculated from m_e*c^2/e
const E0_J = M0 * C * C; // Rest energy in Joules - calculated from m_e*c^2

// Chart instances
let ctfChart = null;
let envelopeChart = null;

// Initialize on page load
document.addEventListener('DOMContentLoaded', () => {
    initializeLogSliders();
    initializeCharts();
    setupEventListeners();
    calculateCTF(); // Initial calculation
});

function validateAndSetValue(inputId, sliderId, isLogarithmic = false, logMin = 0, logMax = 1) {
    const textInput = document.getElementById(inputId);
    const slider = document.getElementById(sliderId);
    
    if (!textInput || !slider) return false;
    
    const inputValue = parseFloat(textInput.value);
    const min = parseFloat(textInput.dataset.min);
    const max = parseFloat(textInput.dataset.max);
    
    // Check if valid number
    if (isNaN(inputValue)) {
        textInput.classList.add('invalid');
        return false;
    }
    
    // Check min/max bounds
    if (inputValue < min || inputValue > max) {
        textInput.classList.add('invalid');
        return false;
    }
    
    textInput.classList.remove('invalid');
    
    // Update slider
    if (isLogarithmic) {
        const sliderPos = linearToLog(inputValue, logMin, logMax);
        slider.value = Math.round(sliderPos);
    } else {
        slider.value = inputValue;
    }
    
    // Update display
    if (isLogarithmic) {
        updateLogSliderValue(sliderId, logMin, logMax);
    } else {
        updateSliderValue(sliderId);
    }
    
    return true;
}

function setupEventListeners() {
    // Regular sliders
    const regularSliders = ['voltage', 'cs', 'cc', 'amplitudeContrast', 'phaseShift', 'defocus', 'energySpread', 'sourceSpread'];
    
    regularSliders.forEach(id => {
        const slider = document.getElementById(id);
        const textInput = document.getElementById(id + '-input');
        
        // Slider -> Text input
        slider.addEventListener('input', () => {
            updateSliderValue(id);
            calculateCTF();
        });
        
        // Text input -> Slider
        if (textInput) {
            textInput.addEventListener('blur', () => {
                if (validateAndSetValue(id + '-input', id, false)) {
                    calculateCTF();
                }
            });
            
            textInput.addEventListener('keypress', (e) => {
                if (e.key === 'Enter') {
                    textInput.blur();
                }
            });
        }
    });

    // No logarithmic sliders remaining
    const logSliders = [];

    logSliders.forEach(({ id, min, max, default: def }) => {
        const slider = document.getElementById(id);
        const textInput = document.getElementById(id + '-input');
        
        // Slider -> Text input
        slider.addEventListener('input', () => {
            updateLogSliderValue(id, min, max);
            calculateCTF();
        });
        
        // Text input -> Slider
        if (textInput) {
            textInput.addEventListener('blur', () => {
                if (validateAndSetValue(id + '-input', id, true, min, max)) {
                    calculateCTF();
                }
            });
            
            textInput.addEventListener('keypress', (e) => {
                if (e.key === 'Enter') {
                    textInput.blur();
                }
            });
        }
    });

    // Text inputs
    const pixelSizeInput = document.getElementById('pixelSize');
    pixelSizeInput.addEventListener('input', calculateCTF);
    pixelSizeInput.addEventListener('blur', () => {
        const value = parseFloat(pixelSizeInput.value);
        if (!isNaN(value) && isFinite(value)) {
            pixelSizeInput.value = value.toFixed(2);
            calculateCTF();
        }
    });
    
    // Scherzer focus button
    const scherzerButton = document.getElementById('scherzer-button');
    const defocusSlider = document.getElementById('defocus');
    
    scherzerButton.addEventListener('click', () => {
        // Calculate Scherzer focus
        const voltage = parseFloat(document.getElementById('voltage').value) * 1000; // kV to eV
        const cs = parseFloat(document.getElementById('cs').value) * 1e-3; // mm to m
        const wavelength = calculateWavelength(voltage);
        const scherzerFocusUm = calculateScherzerFocus(cs, wavelength);
        
        // Set defocus to Scherzer focus
        defocusSlider.value = scherzerFocusUm;
        updateSliderValue('defocus');
        calculateCTF();
    });
    
    // Toggle between Enveloped CTF and (Enveloped CTF)²
    document.getElementById('showSquared').addEventListener('change', calculateCTF);

}

function updateSliderValue(id) {
    const slider = document.getElementById(id);
    const textInput = document.getElementById(id + '-input');
    if (textInput) {
        const value = parseFloat(slider.value);
        // Format based on slider step size - meaningful digits match step precision
        if (id === 'voltage') {
            textInput.value = value.toFixed(1); // step 0.1 kV -> 1 decimal
        } else if (id === 'cs' || id === 'cc') {
            textInput.value = value.toFixed(1); // step 0.1 mm -> 1 decimal
        } else if (id === 'sourceSpread') {
            textInput.value = value.toFixed(3); // step 0.001 mRad -> 3 decimals
        } else if (id === 'energySpread') {
            textInput.value = value.toFixed(2); // step 0.01 eV -> 2 decimals
        } else if (id === 'defocus') {
            textInput.value = value.toFixed(3); // step 0.001 μm -> 3 decimals
        } else if (id === 'amplitudeContrast') {
            textInput.value = value.toFixed(1); // step 0.1 % -> 1 decimal
        } else if (id === 'phaseShift') {
            textInput.value = Math.round(value).toString(); // step 1 ° -> integer
        } else {
            textInput.value = value.toFixed(1);
        }
        textInput.classList.remove('invalid');
    }
}

function logToLinear(value, min, max) {
    // Convert 0-100 slider value to logarithmic-like scale with high resolution near zero
    // Use a power function for better resolution near zero
    if (value === 0) return min;
    if (value === 100) return max;
    
    // For min=0, use a cubic mapping for better resolution near zero
    if (min === 0) {
        const ratio = value / 100;
        // Use cubic function: value^3 gives more resolution near 0
        return max * Math.pow(ratio, 3);
    } else {
        // For non-zero min, use logarithmic scale
        const ratio = value / 100;
        return min * Math.pow(max / min, ratio);
    }
}

function linearToLog(value, min, max) {
    // Convert linear value to 0-100 slider position
    if (value <= min) return 0;
    if (value >= max) return 100;
    
    // For min=0, use inverse cubic mapping
    if (min === 0) {
        const ratio = value / max;
        // Inverse of cubic: cube root
        return Math.pow(ratio, 1/3) * 100;
    } else {
        // For non-zero min, use logarithmic scale
        const ratio = Math.log(value / min) / Math.log(max / min);
        return ratio * 100;
    }
}

function updateLogSliderValue(id, min, max) {
    const slider = document.getElementById(id);
    const textInput = document.getElementById(id + '-input');
    
    if (!slider || !textInput) return;
    
    const sliderValue = parseFloat(slider.value);
    if (isNaN(sliderValue)) {
        console.error(`Invalid slider value for ${id}:`, slider.value);
        return;
    }
    
    const linearValue = logToLinear(sliderValue, min, max);
    
    if (isNaN(linearValue) || !isFinite(linearValue)) {
        console.error(`Invalid linear value for ${id}:`, linearValue);
        return;
    }
    
    // Format based on slider step size - meaningful digits match step precision
    if (id === 'voltage') {
        textInput.value = linearValue.toFixed(1); // step 0.1 kV -> 1 decimal
    } else if (id === 'cs' || id === 'cc') {
        textInput.value = linearValue.toFixed(1); // step 0.1 mm -> 1 decimal
    } else if (id === 'sourceSpread') {
        textInput.value = linearValue.toFixed(3); // step 0.001 mRad -> 3 decimals
    } else if (id === 'energySpread') {
        textInput.value = linearValue.toFixed(2); // step 0.01 eV -> 2 decimals
    } else if (id === 'defocus') {
        textInput.value = linearValue.toFixed(3); // step 0.001 μm -> 3 decimals
    } else if (id === 'amplitudeContrast') {
        textInput.value = linearValue.toFixed(1); // step 0.1 % -> 1 decimal
    } else if (id === 'phaseShift') {
        textInput.value = Math.round(linearValue).toString(); // step 1 ° -> integer
    } else {
        textInput.value = linearValue.toFixed(2);
    }
    textInput.classList.remove('invalid');
}


function getParameters() {
    // Convert Angstrom to nm: 1 Angstrom = 0.1 nm, so multiply by 0.1
    const pixelSize = parseFloat(document.getElementById('pixelSize').value) * 0.1; // Convert Å to nm
    
    // All sliders are now linear
    const sourceSpreadValue = parseFloat(document.getElementById('sourceSpread').value);
    const energySpreadValue = parseFloat(document.getElementById('energySpread').value);
    const defocusValue = parseFloat(document.getElementById('defocus').value);
    
    return {
        // C3: High Voltage (kV -> eV)
        voltage: parseFloat(document.getElementById('voltage').value) * 1000,
        
        // C5: Spherical Aberration (mm -> m)
        cs: parseFloat(document.getElementById('cs').value) * 1e-3,
        
        // C7: Source Spread Angle (mRad -> rad)
        sourceSpread: (isNaN(sourceSpreadValue) || !isFinite(sourceSpreadValue) ? 0.01 : sourceSpreadValue) * 1e-3,
        
        // C8: Defocus (μm -> m, negative for underfocus)
        // Negate the value since slider is 0-20 but calculation expects negative
        defocus: -(isNaN(defocusValue) || !isFinite(defocusValue) ? 1 : defocusValue) * 1e-6,
        
        // C11: Chromatic Aberration (mm -> m)
        cc: parseFloat(document.getElementById('cc').value) * 1e-3,
        
        // C12: Energy Spread (eV)
        energySpread: (isNaN(energySpreadValue) || !isFinite(energySpreadValue) ? 0.7 : energySpreadValue),
        
        // C16: Amplitude Contrast Fraction (percentage -> fraction, 0-1)
        // Convert percentage (0-20%) to fraction (0-1)
        amplitudeContrast: Math.max(0, Math.min(1, parseFloat(document.getElementById('amplitudeContrast').value) / 100)),
        
        // C19: Phase Shift (degrees -> radians)
        phaseShift: parseFloat(document.getElementById('phaseShift').value) * Math.PI / 180,
        
        // Increment - constant value
        increment: 1e-6,
        
        // Pixel size in nm
        pixelSize: pixelSize,
        
        // Min resolution
        minResolution: 1 / (2 * pixelSize)
    };
}

function calculateWavelength(voltage) {
    // Relativistic wavelength calculation using CODATA 2018 constants
    // Formula: (h*c) / sqrt(((2*E_kin*E0) + (E_kin*E_kin)) * e^2)
    // Where:
    //   h = Planck's constant (CODATA 2018)
    //   c = Speed of light (CODATA 2018, exact)
    //   e = Elementary charge (CODATA 2018, exact)
    //   E_kin = kinetic energy in eV (voltage parameter)
    //   E0 = electron rest energy in eV (CODATA 2018)
    // voltage parameter is in eV (from getParameters: kV * 1000 = eV)
    const E_kin = voltage; // Kinetic energy in eV
    
    // Relativistic formula: (h*c) / sqrt(((2*E_kin*E0) + (E_kin*E_kin)) * e^2)
    const denominator = Math.sqrt(((2 * E_kin * E0) + (E_kin * E_kin)) * E * E);
    const wavelength = (H * C) / denominator;
    
    return wavelength; // in meters
}

function calculateScherzerFocus(cs, wavelength) {
    // Scherzer focus formula: Δf_Scherzer = -1.2 × √(Cs × λ)
    // Where:
    //   Cs is spherical aberration coefficient in meters
    //   λ is electron wavelength in meters
    // Returns defocus in meters (negative value for underfocus)
    // We return the absolute value since the slider uses positive values
    const scherzerFocusM = 1.2 * Math.sqrt(cs * wavelength); // Absolute value in meters
    return scherzerFocusM * 1e6; // Convert to micrometers
}

function calculateScherzerResolution(cs, wavelength) {
    // Scherzer resolution formula: d_Scherzer = 0.65 × (Cs × λ³)^(1/4)
    // Where:
    //   Cs is spherical aberration coefficient in meters
    //   λ is electron wavelength in meters
    // Returns resolution in meters
    const scherzerResolutionM = 0.65 * Math.pow(cs * Math.pow(wavelength, 3), 0.25);
    return scherzerResolutionM * 1e10; // Convert to Angstroms
}

function calculateCTF() {
    try {
        const params = getParameters();
        console.log('Parameters:', params);
        
        // Calculate wavelength (E4)
        const wavelength = calculateWavelength(params.voltage);
        console.log('Wavelength:', wavelength, 'm');
        
        // Update wavelength display (convert from meters to picometers: 1 m = 1e12 pm)
        const wavelengthPm = wavelength * 1e12;
        document.getElementById('wavelength-value').textContent = wavelengthPm.toFixed(4);
        
        // Update min resolution display
        document.getElementById('minResolution').textContent = params.minResolution.toFixed(2);
        
        // Generate data points
        const data = generateCTFData(params, wavelength);
        
        // Update charts
        updateCharts(data);
    } catch (error) {
        console.error('Error in calculateCTF:', error);
    }
}

function generateCTFData(params, wavelength) {
    const data = [];
    const maxTheta = 0.1; // Maximum theta value (safety limit)
    let theta = params.increment; // Start from first increment to avoid division issues
    
    // Constant from Excel Q6 formula
    const Q6_CONSTANT = 0.00000000000370155;
    
    while (theta <= maxTheta) {
        // P6: Theta
        // Q6: q calculation from Excel formula: =P6*$E$4/0.00000000000370155
        const q6 = theta * wavelength / Q6_CONSTANT;
        
        // R6: q in 1/m, formula: =Q6/$E$4
        const q_1m = q6 / wavelength;
        
        // S6: Resolution in 1/nm
        // Formula: =R6*0.000000001
        const resolution_1nm = q_1m * 1e-9;
        
        // Stop if resolution exceeds min resolution (max 1/nm)
        if (resolution_1nm > params.minResolution) {
            break;
        }
        
        // V6: Phase shift W(q)
        // Formula: =-$E$19+(3.1415926/2)*($E$5*($E$4^3)*(R6^4)-2*$E$8*$E$4*(R6^2))
        // E19 is phase shift (already in radians in our params)
        // E5 is Cs (params.cs)
        // E4 is wavelength
        // E8 is defocus (params.defocus, already negative)
        const phaseShift = -params.phaseShift + 
            (Math.PI / 2) * (
                params.cs * Math.pow(wavelength, 3) * Math.pow(q_1m, 4) -
                2 * params.defocus * wavelength * Math.pow(q_1m, 2)
            );
        
        // W6: CTF
        // Formula: =$E$16*SIN(V6)+$C$16*COS(V6)
        // E16 is sqrt(1 - amplitudeContrast^2) (phase contrast part)
        // C16 is amplitudeContrast
        const phaseContrast = Math.sqrt(1 - params.amplitudeContrast * params.amplitudeContrast);
        const ctf = phaseContrast * Math.sin(phaseShift) + params.amplitudeContrast * Math.cos(phaseShift);
        
        // Calculate envelope functions for AC6
        // X6: Ks(q) - Spatial coherence envelope
        // Formula: =EXP(-14.238829*($E$7*$E$7*(($E$5*$E$4*$E$4*(R6^3)-$E$8*R6)^2)))
        const spatialArg = params.cs * wavelength * wavelength * Math.pow(q_1m, 3) - params.defocus * q_1m;
        const ks = Math.exp(-14.238829 * params.sourceSpread * params.sourceSpread * spatialArg * spatialArg);
        
        // Y6: Kc(q) - Chromatic envelope
        // Formula: =EXP(-(((3.1415926*$E$11*$E$4*$R6*$R6)^2)/11.090355)*(($E$12/$E$3)^2))
        // E11 is Cc, E4 is wavelength, E12 is energy spread, E3 is voltage
        const chromaticArg = Math.PI * params.cc * wavelength * q_1m * q_1m;
        const kc = Math.exp(-(chromaticArg * chromaticArg / 11.090355) * Math.pow(params.energySpread / params.voltage, 2));
        
        // Z6: f(q) - Scattering profile
        // Formula: =($E$32*EXP(-$E$34*(R6^2))+$E$33*EXP(-$E$35*(R6^2)))/2.431
        // E32 = 1.494 (a1), E33 = 0.937 (a2)
        // E34 = 2.3219999999999996e-19 (b1 in 1/m²), E35 = 3.79e-20 (b2 in 1/m²)
        const a1 = 1.494;
        const a2 = 0.937;
        const b1 = 2.3219999999999996e-19; // in 1/m²
        const b2 = 3.79e-20; // in 1/m²
        const fq = (a1 * Math.exp(-b1 * q_1m * q_1m) + a2 * Math.exp(-b2 * q_1m * q_1m)) / 2.431;
        
        // AA6: Kt(q) - Temporal coherence (focal spread)
        // Formula: =EXP((-0.5*(PI()*$C$21*$C$4*0.001)^2)*(R6^4))
        // C21 is focal spread (0 in default), C4 is wavelength
        const focalSpread = 0; // Default is 0
        const kt = Math.exp(-0.5 * Math.pow(Math.PI * focalSpread * wavelength * 0.001, 2) * Math.pow(q_1m, 4));
        
        // AC6: Envelope Function
        // Formula: =(AA6*X6*Y6*((1-$C$14)+(Z6*$C$14)))*$C$15+(1-$C$15)
        // C14 is apply scattering profile (0), C15 is apply envelope function (1)
        const applyScattering = 0;
        const applyEnvelope = 1;
        const envelope = (kt * ks * kc * ((1 - applyScattering) + (fq * applyScattering))) * applyEnvelope + (1 - applyEnvelope);
        
        // AD6: Enveloped CTF
        // Formula: =AC6*W6
        const envelopedCTF = envelope * ctf;
        const envelopedCTFSquared = envelopedCTF * envelopedCTF;
        
        // Only add valid data points
        if (isFinite(resolution_1nm) && isFinite(ctf) && isFinite(envelope) && isFinite(envelopedCTF)) {
            data.push({
                theta,
                resolution_1nm,
                ctf,
                envelope,
                envelopedCTF,
                envelopedCTFSquared
            });
        }
        
        theta += params.increment;
    }
    
    console.log(`Generated ${data.length} data points`);
    if (data.length > 0) {
        console.log(`Resolution range: ${data[0].resolution_1nm} to ${data[data.length-1].resolution_1nm} 1/nm`);
        console.log(`CTF range: ${Math.min(...data.map(d => d.ctf))} to ${Math.max(...data.map(d => d.ctf))}`);
    }
    
    return data;
}

function initializeCharts() {
    // CTF Chart - CTF (blue) and Envelope Function (red)
    const ctfCtx = document.getElementById('ctfChart').getContext('2d');
    ctfChart = new Chart(ctfCtx, {
        type: 'line',
        data: {
            labels: [],
            datasets: [
                {
                    label: 'CTF',
                    data: [],
                    borderColor: 'rgb(37, 99, 235)',
                    backgroundColor: 'rgba(37, 99, 235, 0.1)',
                    borderWidth: 2,
                    fill: false,
                    tension: 0.4,
                    pointRadius: 0,
                    pointHoverRadius: 0
                },
                {
                    label: 'Envelope Function',
                    data: [],
                    borderColor: 'rgb(239, 68, 68)',
                    borderWidth: 2,
                    fill: false,
                    tension: 0.4,
                    pointRadius: 0,
                    pointHoverRadius: 0
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    display: true
                },
                tooltip: {
                    mode: 'index',
                    intersect: false
                }
            },
            scales: {
                x: {
                    type: 'linear',
                    title: {
                        display: true,
                        text: 'Resolution (1/nm)'
                    },
                    grid: {
                        color: 'rgba(0, 0, 0, 0.05)'
                    }
                },
                y: {
                    type: 'linear',
                    title: {
                        display: true,
                        text: 'Value'
                    },
                    min: -1,
                    max: 1,
                    grid: {
                        color: 'rgba(0, 0, 0, 0.05)'
                    }
                }
            },
            interaction: {
                intersect: false,
                mode: 'index'
            }
        }
    });
    
    // Envelope Chart - Enveloped CTF (black)
    const envelopeCtx = document.getElementById('envelopeChart').getContext('2d');
    envelopeChart = new Chart(envelopeCtx, {
        type: 'line',
        data: {
            labels: [],
            datasets: [
                {
                    label: 'Enveloped CTF',
                    data: [],
                    borderColor: 'rgb(0, 0, 0)',
                    borderWidth: 2,
                    fill: false,
                    tension: 0.4,
                    pointRadius: 0,
                    pointHoverRadius: 0
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    display: true
                },
                tooltip: {
                    mode: 'index',
                    intersect: false
                }
            },
            scales: {
                x: {
                    type: 'linear',
                    title: {
                        display: true,
                        text: 'Resolution (1/nm)'
                    },
                    grid: {
                        color: 'rgba(0, 0, 0, 0.05)'
                    }
                },
                y: {
                    type: 'linear',
                    title: {
                        display: true,
                        text: 'Value'
                    },
                    grid: {
                        color: 'rgba(0, 0, 0, 0.05)'
                    },
                    beginAtZero: false
                }
            },
            interaction: {
                intersect: false,
                mode: 'index'
            }
        }
    });
}

function updateCharts(data) {
    if (!data || data.length === 0) {
        console.error('No data to plot');
        return;
    }
    
    // Limit data points for performance
    const sampleRate = Math.max(1, Math.floor(data.length / 1000));
    const sampledData = data.filter((_, i) => i % sampleRate === 0);
    
    if (sampledData.length === 0) {
        console.error('No sampled data to plot');
        return;
    }
    
    console.log(`Plotting ${sampledData.length} data points`);
    console.log('Sample data:', sampledData.slice(0, 3));
    
    // Update CTF chart - CTF (blue) and Envelope Function (red)
    ctfChart.data.datasets[0].data = sampledData.map(d => ({ 
        x: d.resolution_1nm, 
        y: d.ctf 
    }));
    ctfChart.data.datasets[1].data = sampledData.map(d => ({ 
        x: d.resolution_1nm, 
        y: d.envelope 
    }));
    ctfChart.update('none');
    
    // Update Envelope chart - Enveloped CTF (black) or (Enveloped CTF)²
    const showSquared = document.getElementById('showSquared').checked;
    envelopeChart.data.datasets[0].data = sampledData.map(d => ({ 
        x: d.resolution_1nm, 
        y: showSquared ? d.envelopedCTFSquared : d.envelopedCTF
    }));
    envelopeChart.data.datasets[0].label = showSquared ? '(Enveloped CTF)²' : 'Enveloped CTF';
    
    // Update y-axis scale: squared values are 0-1, regular values are -1 to 1
    if (showSquared) {
        envelopeChart.options.scales.y.min = 0;
        envelopeChart.options.scales.y.max = 1;
    } else {
        envelopeChart.options.scales.y.min = -1;
        envelopeChart.options.scales.y.max = 1;
    }
    
    envelopeChart.update('none');
}

// Initialize linear sliders with default values
function initializeLogSliders() {
    // All sliders are now linear, initialize them with default values
    // Initialize all regular sliders to ensure text boxes are formatted correctly
    const regularSliders = ['voltage', 'cs', 'cc', 'amplitudeContrast', 'phaseShift', 'defocus', 'energySpread', 'sourceSpread'];
    regularSliders.forEach(id => {
        const slider = document.getElementById(id);
        if (slider) {
            updateSliderValue(id);
        }
    });
}

