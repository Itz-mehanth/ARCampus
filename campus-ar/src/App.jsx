import React, { Suspense, useState, useEffect, useRef } from "react"
import { Interactive, XR, ARButton, createXRStore, XRDomOverlay, useXR } from "@react-three/xr"
import { Billboard, Text, useGLTF } from "@react-three/drei"
import { Canvas, useFrame } from "@react-three/fiber"
import * as THREE from "three"
import { useThree } from "@react-three/fiber"
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js"

const defaultLat = parseFloat(import.meta.env.VITE_DEFAULT_LAT || "0")
const defaultLon = parseFloat(import.meta.env.VITE_DEFAULT_LON || "0")

const store = createXRStore()
const earthRadius = 6371000 // meters

function latLonToOffset(lat0, lon0, lat, lon) {
  const dLat = (lat - lat0) * (Math.PI / 180)
  const dLon = (lon - lon0) * (Math.PI / 180)
  const x = dLon * earthRadius * Math.cos(lat0 * Math.PI / 180)
  const z = dLat * earthRadius
  return [x, 0, -z] // north forward
}

// Consistent compass hook that provides stable heading
function useCompass() {
  const [heading, setHeading] = useState(0);
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    let readings = [];
    let stabilizationTimer = null;

    const handleOrientation = (event) => {
      // Use the same logic as OnlineCompass for consistency
      const absoluteHeading = event.webkitCompassHeading 
        ? event.webkitCompassHeading - 180 
        : 180 + (event.alpha || 0);
      
      // Collect multiple readings for stability
      readings.push(absoluteHeading);
      
      // Keep only last 10 readings
      if (readings.length > 10) {
        readings = readings.slice(-10);
      }
      
      // Calculate average heading
      const avgHeading = readings.reduce((a, b) => a + b, 0) / readings.length;
      const headingRad = THREE.MathUtils.degToRad(avgHeading);
      setHeading(headingRad);
      
      // Mark as ready after collecting enough readings
      if (readings.length >= 5) {
        setIsReady(true);
      }
      
      // Debounce updates
      if (stabilizationTimer) {
        clearTimeout(stabilizationTimer);
      }
      stabilizationTimer = setTimeout(() => {
        setIsReady(true);
      }, 1000);
    };

    const isiOS = () => ["iPad Simulator", "iPhone Simulator", "iPod Simulator", "iPad", "iPhone", "iPod"].includes(navigator.platform) 
                        || (navigator.userAgent.includes("Mac") && "ontouchend" in document);

    if (isiOS()) {
      window.addEventListener("deviceorientation", handleOrientation);
    } else {
      window.addEventListener("deviceorientationabsolute", handleOrientation, true);
    }
    
    return () => {
      if (stabilizationTimer) clearTimeout(stabilizationTimer);
      if (isiOS()) {
        window.removeEventListener("deviceorientation", handleOrientation);
      } else {
        window.removeEventListener("deviceorientationabsolute", handleOrientation, true);
      }
    };
  }, []);

  return { heading, isReady };
}

// World alignment manager
function useWorldAlignment() {
  const [worldRotationOffset, setWorldRotationOffset] = useState(null);
  const [isCalibrated, setIsCalibrated] = useState(false);
  const { heading, isReady } = useCompass();

  // Capture initial world alignment when AR session starts
  const calibrateWorldAlignment = () => {
    if (isReady) {
      const offset = -heading; // Negative because we want to counter-rotate
      setWorldRotationOffset(offset);
      setIsCalibrated(true);
      
      // Store in session storage for consistency across AR session restarts
      sessionStorage.setItem('worldRotationOffset', offset.toString());
      sessionStorage.setItem('calibrationTimestamp', Date.now().toString());
      
      console.log('🧭 World alignment calibrated:', THREE.MathUtils.radToDeg(offset), 'degrees');
    }
  };

  // Load existing calibration on mount
  useEffect(() => {
    const savedOffset = sessionStorage.getItem('worldRotationOffset');
    const savedTimestamp = sessionStorage.getItem('calibrationTimestamp');
    
    if (savedOffset && savedTimestamp) {
      // Use saved calibration if it's recent (within 1 hour)
      const timeDiff = Date.now() - parseInt(savedTimestamp);
      if (timeDiff < 3600000) { // 1 hour
        setWorldRotationOffset(parseFloat(savedOffset));
        setIsCalibrated(true);
        console.log('🧭 Restored world alignment:', THREE.MathUtils.radToDeg(parseFloat(savedOffset)), 'degrees');
      }
    }
  }, []);

  // Recalculate scene rotation based on current heading and calibrated offset
  const getCurrentSceneRotation = () => {
    if (!isCalibrated || worldRotationOffset === null) return 0;
    return worldRotationOffset + heading;
  };

  const resetCalibration = () => {
    setWorldRotationOffset(null);
    setIsCalibrated(false);
    sessionStorage.removeItem('worldRotationOffset');
    sessionStorage.removeItem('calibrationTimestamp');
  };

  return {
    isCalibrated,
    isReady,
    currentHeading: heading,
    worldRotationOffset,
    sceneRotation: getCurrentSceneRotation(),
    calibrateWorldAlignment,
    resetCalibration
  };
}

function Box({ color, size, scale, children, ...rest }) {
  return (
    <mesh scale={scale} {...rest}>
      <boxGeometry args={size} />
      <meshPhongMaterial color={color} />
      {children}
    </mesh>
  )
}

function Button(props) {
  const [hover, setHover] = useState(false)
  const [color, setColor] = useState("blue")

  const onSelect = () => {
    setColor(`#${Math.floor(Math.random() * 16777215).toString(16)}`)
  }

  return (
    <Interactive onHover={() => setHover(true)} onBlur={() => setHover(false)} onSelect={onSelect}>
      <Box
        color={color}
        scale={hover ? [0.6, 0.6, 0.6] : [0.5, 0.5, 0.5]}
        size={[0.4, 0.1, 0.1]}
        {...props}
      >
        <Suspense fallback={null}>
          <Text
            position={[0, 0, 0.06]}
            fontSize={0.05}
            color="#000"
            anchorX="center"
            anchorY="middle"
          >
            Tap Me!
          </Text>
        </Suspense>
      </Box>
    </Interactive>
  )
}

function MonkModel(props) {
  const { scene } = useGLTF("/monk.glb")
  const clonedScene = React.useMemo(() => clone(scene), [scene])
  return <primitive object={clonedScene} {...props} />
}

function AxisHelper({ size = 1 }) {
  const { scene } = useThree()

  useEffect(() => {
    const axesHelper = new THREE.AxesHelper(size)
    scene.add(axesHelper)
    return () => scene.remove(axesHelper)
  }, [scene, size])

  return null
}

// World-aligned scene container
function WorldAlignedScene({ children }) {
  const ref = useRef()
  const { sceneRotation, isCalibrated } = useWorldAlignment()

  useFrame(() => {
    if (ref.current && isCalibrated) {
      // Smoothly rotate scene to maintain world alignment
      ref.current.rotation.y = THREE.MathUtils.lerp(
        ref.current.rotation.y, 
        sceneRotation, 
        0.05 // Smooth interpolation factor
      );
    }
  })

  return (
    <group ref={ref}>
      {children}
    </group>
  )
}

// Calibration UI component
function CalibrationUI() {
  const { 
    isCalibrated, 
    isReady, 
    currentHeading, 
    worldRotationOffset, 
    calibrateWorldAlignment, 
    resetCalibration 
  } = useWorldAlignment();

  const headingDegrees = THREE.MathUtils.radToDeg(currentHeading);
  const offsetDegrees = worldRotationOffset ? THREE.MathUtils.radToDeg(worldRotationOffset) : null;

  return (
    <div className="absolute top-4 right-4 bg-black bg-opacity-75 text-white p-4 rounded-lg text-sm z-50">
      <div className="mb-2">
        <strong>World Alignment</strong>
      </div>
      
      <div className="mb-2">
        Compass: {isReady ? `${headingDegrees.toFixed(1)}°` : 'Reading...'}
      </div>
      
      {offsetDegrees !== null && (
        <div className="mb-2">
          Offset: {offsetDegrees.toFixed(1)}°
        </div>
      )}
      
      <div className="flex flex-col gap-2">
        {!isCalibrated ? (
          <button
            onClick={calibrateWorldAlignment}
            disabled={!isReady}
            className={`px-3 py-1 rounded ${
              isReady 
                ? 'bg-green-600 hover:bg-green-700' 
                : 'bg-gray-600 cursor-not-allowed'
            }`}
          >
            {isReady ? 'Calibrate World' : 'Wait...'}
          </button>
        ) : (
          <>
            <div className="text-green-400 text-xs">✓ World Aligned</div>
            <button
              onClick={resetCalibration}
              className="px-3 py-1 bg-red-600 hover:bg-red-700 rounded text-xs"
            >
              Reset
            </button>
          </>
        )}
      </div>
    </div>
  );
}

// AR Session Manager - handles calibration during AR session lifecycle
function ARSessionManager({ children }) {
  const { isCalibrated, calibrateWorldAlignment, isReady } = useWorldAlignment();
  const { session } = useXR();
  const [hasAutoCalibrated, setHasAutoCalibrated] = useState(false);

  useEffect(() => {
    // Auto-calibrate when AR session starts (if not already calibrated)
    if (session && isReady && !isCalibrated && !hasAutoCalibrated) {
      console.log('🚀 AR session started - auto-calibrating world alignment');
      setTimeout(() => {
        calibrateWorldAlignment();
        setHasAutoCalibrated(true);
      }, 1000); // Give compass a moment to stabilize
    }

    // Reset auto-calibration flag when session ends
    if (!session) {
      setHasAutoCalibrated(false);
    }
  }, [session, isReady, isCalibrated, calibrateWorldAlignment, hasAutoCalibrated]);

  return <>{children}</>;
}

export default function App() {
  const [origin, setOrigin] = useState(null)
  const [objects, setObjects] = useState([])
  const [WORLD_ORIGIN, setWorldOrigin] = useState([defaultLat, defaultLon])

  // Initialize GPS and demo objects
  useEffect(() => {
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords
        console.log("🌍 Origin set to:", latitude.toFixed(6), longitude.toFixed(6))
        setOrigin([latitude, longitude])
        setWorldOrigin([latitude, longitude])

        // Create demo objects around user location
        setObjects([
          { id: 'user', lat: latitude, lon: longitude, type: "user" },
          { id: 'monk1', lat: latitude + 0.00001, lon: longitude, type: "monk" },
          { id: 'monk2', lat: latitude + 0.0001, lon: longitude + 0.0001, type: "monk" },
          { id: 'monk3', lat: latitude + 0.00001, lon: longitude + 0.00001, type: "monk" },
          { id: 'monk4', lat: latitude + 0.00002, lon: longitude + 0.00002, type: "monk" },
          { id: 'monk5', lat: 12.749889, lon:  80.198252, type: "monk" },
          { id: 'button1', lat: latitude, lon: longitude + 0.00005, type: "button" }
        ])
      },
      (err) => {
        console.error("GPS initialization error:", err)
        alert("GPS access required for AR experience")
      },
      { enableHighAccuracy: false, timeout: 10000 }
    )
  }, [])

  // Show loading screen while getting GPS
  if (!origin) {
    return (
      <div className="min-h-screen bg-gray-100 flex items-center justify-center p-4">
        <div className="bg-white rounded-lg shadow-lg p-8 max-w-sm mx-auto">
          <div className="text-center">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
            <h2 className="text-lg font-semibold text-gray-800 mb-2">Getting GPS Location</h2>
            <p className="text-gray-600 mb-4">Please wait while we determine your position...</p>
            
            <div className="bg-blue-50 rounded-lg p-4 text-sm text-left">
              <h3 className="font-semibold text-blue-800 mb-2">Tips for faster GPS:</h3>
              <ul className="text-blue-700 space-y-1">
                <li>• Make sure location services are enabled</li>
                <li>• Go outside or near a window</li>
                <li>• Allow location permission when prompted</li>
                <li>• Wait a few seconds for GPS to warm up</li>
              </ul>
            </div>

            <button
              onClick={() => window.location.reload()}
              className="mt-4 px-4 py-2 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300 transition-colors"
            >
              Retry Location
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <>
      <ARButton
        store={store}
        onError={(err) => {
          console.error("❌ AR Error:", err)
          alert("AR session failed: " + err.message)
        }}
        className="fixed top-4 left-4 z-50 bg-blue-600 text-white px-6 py-3 rounded-lg font-medium hover:bg-blue-700 transition-colors shadow-lg"
      >
        {(status) => {
          if (status === "unsupported") return <span>AR Not Supported</span>
          if (status === "entered") return <span>Exit AR</span>
          return <span>Enter AR</span>
        }}
      </ARButton>

      <CalibrationUI />

      <Canvas>
        <XR store={store} referenceSpace="local-floor">
          <ARSessionManager>
            <WorldAlignedScene>
              <AxisHelper size={5} />
              <ambientLight intensity={0.5} />
              <pointLight position={[10, 10, 10]} />
              <pointLight position={[-10, 5, -10]} intensity={0.3} />

              {objects.map((obj) => {
                  const [x, y, z] = latLonToOffset(WORLD_ORIGIN[0], WORLD_ORIGIN[1], obj.lat, obj.lon)
                  
                  if (obj.type === "monk") {
                    return (
                      <group key={obj.id} position={[x, y, z]}>
                        <Billboard scale={0.2} position={[0, 1.5, 0]}>
                          <Text position={[0,0.8,0]} fontSize={1} color="black">
                            {`${x.toFixed(1)}, ${z.toFixed(1)}`}
                          </Text>
                        </Billboard>
                        <MonkModel scale={1} />
                      </group>
                    )
                  }

                  if (obj.type === "user") {
                    return (
                      <group key={obj.id} position={[x, y, z]}>
                        <mesh>
                          <sphereGeometry args={[25, 8, 8]} />
                          <meshPhongMaterial color="yellow" transparent opacity={0.7} />
                        </mesh>
                        <Billboard scale={0.3} position={[0, 30, 0]}>
                          <Text fontSize={0.2} color="blue">You</Text>
                        </Billboard>
                      </group>
                    )
                  }

                  return <Button key={obj.id} position={[x, y, z]} />
              })}
            </WorldAlignedScene>
          </ARSessionManager>

          <XRDomOverlay
            style={{
              width: "100%",
              height: "100%",
              display: "flex",
              alignItems: "flex-end",
              justifyContent: "center",
              paddingBottom: "2rem"
            }}
          >
            <p className="text-white bg-black bg-opacity-50 px-3 py-1 rounded">
              Origin: {origin[0].toFixed(6)}, {origin[1].toFixed(6)}
            </p>
          </XRDomOverlay>
        </XR>
      </Canvas>
    </>
  )
}