import React, { useState, useEffect } from 'react';

const OnlineCompass = () => {
    // State for compass angle and the text display
    const [angle, setAngle] = useState(0);
    const [angleText, setAngleText] = useState('N 0 °');

    // Helper function to determine the cardinal direction from an angle
    const getDirection = (angle) => {
        if (angle >= 22.5 && angle < 67.5) return "NW";
        if (angle >= 67.5 && angle < 112.5) return "W";
        if (angle >= 112.5 && angle < 157.5) return "SW";
        if (angle >= 157.5 && angle < 202.5) return "S";
        if (angle >= 202.5 && angle < 247.5) return "SE";
        if (angle >= 247.5 && angle < 292.5) return "E";
        if (angle >= 292.5 && angle < 337.5) return "NE";
        return "N";
    };

    // useEffect hook to handle device orientation events
    useEffect(() => {
        const handleOrientation = (event) => {
            const absoluteHeading = event.webkitCompassHeading 
                ? event.webkitCompassHeading - 180 
                : 180 + (event.alpha || 0);

            setAngle(absoluteHeading);
            
            const displayAngle = Math.round((360 - absoluteHeading) * 10) / 10;
            const direction = getDirection(absoluteHeading);
            setAngleText(`${direction}  ${displayAngle}°`);
        };

        const isiOS = () => ["iPad Simulator", "iPhone Simulator", "iPod Simulator", "iPad", "iPhone", "iPod"].includes(navigator.platform) 
                            || (navigator.userAgent.includes("Mac") && "ontouchend" in document);

        if (isiOS()) {
            window.addEventListener("deviceorientation", handleOrientation);
        } else {
            window.addEventListener("deviceorientationabsolute", handleOrientation, true);
        }

        if ("serviceWorker" in navigator) {
            navigator.serviceWorker.register("service-worker.js", { scope: "." }).catch(error => {
                console.log("Service Worker registration failed:", error);
            });
        }
        
        return () => {
            if (isiOS()) {
                window.removeEventListener("deviceorientation", handleOrientation);
            } else {
                window.removeEventListener("deviceorientationabsolute", handleOrientation, true);
            }
        };
    }, []);

    
    const svgStyle = {
        width: '100vw',
        height: 'calc(100% - 110px)',
        transform: `rotate(${angle}deg)`,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        border: '2px solid #ccc',
        borderRadius: '50%',
        boxSizing: 'border-box'
    };
    
    const placeholderNeedleStyle = {
        width: '4px',
        height: '40%',
        backgroundColor: 'red',
        position: 'relative',
        borderRadius: '2px',
    };

    const placeholderTopStyle = {
        width: 0,
        height: 0,
        borderLeft: '10px solid transparent',
        borderRight: '10px solid transparent',
        borderBottom: '20px solid red',
        position: 'absolute',
        top: '-20px',
        left: '50%',
        transform: 'translateX(-50%)',
    };

    return (
        <>

                <section className="appArea" style={{ textAlign: 'center' }}>    
                    <div className="widget" style={{ position: 'relative', height: 'calc(100vh - 150px)' }}>
                        <div id="angle" style={{ fontSize: '2em', padding: '20px' }} dangerouslySetInnerHTML={{ __html: angleText }}></div>
                        
                        {/* Simplified Compass SVG Placeholder */}
                        <div style={svgStyle}>
                            <div style={placeholderNeedleStyle}>
                                <div style={placeholderTopStyle}></div>
                                <div style={{position: 'absolute', top: '-40px', left: '50%', transform: 'translateX(-50%)', color: 'red', fontWeight: 'bold'}}>N</div>
                            </div>
                        </div>
                    </div>
                </section>
                
        </>
    );
};

export default OnlineCompass;