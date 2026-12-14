# Wolf City: Open World Game

By Wolf Studio. Built with Babylon.js, runs in the phone browser.

Play: https://puspendergmail-hub.github.io/wolf-city/

## Map v2
- 3 km x 3 km world: city, mountains (north), sea (south), port (south-east), countryside.
- Mountain road up to hilltop houses. Green circles = houses for sale (Gold).
- Buildings can't be driven through. Street lamps break. Trees stop the car.
- Car takes damage: dents, smoke, fire. Repair button fixes it.
- DRIFT button = handbrake. Tap the minimap for the big map.

## Files
- `src/world.js` – map data (height, roads, buildings, colliders)
- `src/main.js` – graphics, car, controls, minimap, buying
- `models/city/` – building models (textures shrunk to 1024 px)
- `models/car.glb` – test car (real brand: replace before publishing)
