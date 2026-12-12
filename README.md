# Artificial Society Laboratory

Interactive 3D artificial society prototype with 1,000 autonomous synthetic residents. Three.js rendering, browser-local simulation, fixed half-minute simulation steps, seeded pseudo-random decisions, household and workplace assignments, hunger, fatigue and social preferences. Residents choose destinations through heuristic utility scores and move along a simplified road grid. Drag to orbit, scroll to zoom, click a resident to inspect their state; pause, change speed or reset.

## Deployment
Enable Settings > Pages > Deploy from a branch > main > / (root). No build or backend is required. Three.js is loaded from jsDelivr; an internet connection and WebGL are required.

## Limitations
Illustrative, uncalibrated behavioral model. No disease transmission, building interiors, individual collision avoidance, persistent shared world or LLM integration. Browser performance and end-to-end deployment have not yet been verified.
