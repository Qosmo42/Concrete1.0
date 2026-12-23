# 38 Shepherd Road · light study

Interactive 3D model of 38 Shepherd Road, Jacks Point (Lot 184 DP 505055) with true sun, moon and star positions for any date and time, the real mountain skyline, and direct-sun hours per room.

- `js/model.js` house geometry from the council-approved plans (BC190499), placed on the QLDC parcel boundary
- `js/sunstudy.js` sun position (astronomy-engine), skyline occlusion and BVH ray tests
- `js/sky.js` daylight sky, 15,544 stars to magnitude 7, Milky Way, planets, Moon
- `js/terrain.js` LINZ elevation (AWS Terrain Tiles) and Esri imagery, loaded in the browser
- `tools/compute.mjs` precomputes `data/sunhours.json` (run `npm i && node tools/compute.mjs`)

Static site: no build step. Deploys straight from this repo on Cloudflare Pages.

## December 2026 update
- Back yard corrected from the listing photos: turf on the ESE side of the rear yard, black timber shed in the rear ESE corner with a side gate, gravel courtyard and L-bench in the WNW corner, deck from the master bedroom to the garage back door.
- Interiors fitted out from the photos: black kitchen with stone tops, amber brick splashback, fridge, oven tower, island with wok burner and induction hob, dining trestle table, sofa, bathrooms with terrazzo, beds and wardrobes.
- Camera mode: full-frame lens presets (14 mm default) with on-screen hold buttons for forward, back, up, down, rotate and tilt.
- Photoreal mode: progressive path tracing (three-gpu-pathtracer) of the house with the captured sky and mountains as lighting.
- Texture scans: Poly Haven (CC0) in assets/tex.
