# Cloth appearance and motion

Lock shoulder, elbow and wrist trajectories, camera, frame rate, lighting and crop. Render the silhouette, flat fill, folds, shadows and composite separately. If the flat pass stretches, fix geometry. If shadows introduce flicker, inspect layer changes, opacity and light direction. The following are 2D adaptations of research findings.

## Five studies and production decisions

- [Example-Based Wrinkle Synthesis for Clothing Animation, Fig. 6g–h](https://graphics.berkeley.edu/papers/Wang-EBW-2010-07/Wang-EBW-2010-07.pdf#page=5) compares the inside and outside of a shirt elbow. Joint angle affects the inside more strongly (Wang et al. 2010). Separate short inner folds from the long outer silhouette.
- [Animation Wrinkling](https://imagecomputing.net/old_storage/old_website2/publications/2010_siggraph_asia_wrinkles/index.html) uses local deformation to guide wrinkle placement (Rohmer et al. 2010). Use elbow angle as a rough proxy for compression. It loses information when the forearm points toward the camera.
- [Manipulating Patterns of Dynamic Deformation Elicits the Impression of Cloth with Varying Stiffness](https://doi.org/10.1167/19.5.18) shows that changes in motion uniformity alone can affect perceived stiffness (Bi et al. 2019). Check synchronized folds and residual oscillation before changing color or texture.
- [A Simple, Accurate Texture Model for Woven Cotton Cloth](https://www.graphics.cornell.edu/pubs/2006/IM06.pdf) distinguishes resolved threads from larger-scale reflectance (Irawan and Marschner 2006). At bust-shot scale, favor broad, subtle shading when threads are below pixel resolution.
- [2D Shading for Cel Animation](https://doi.org/10.1145/3229147.3229148) studies shading from strokes and light direction (Hudon et al. 2018). Control directional shadows independently of local crease drawings.

## Rig and measure

Compute the angle between the shoulder-to-elbow and elbow-to-wrist unit vectors using the inverse cosine of their dot product clamped to [−1, 1]. Straight is zero. Calibrate compression at half and full bend. Add short diagonal folds inside the elbow, preserve tension outside and anchor a longer crease near the cuff. Fade short folds near extension before the projected inside direction flips. Separate base, compression and lighting layers. Avoid evenly spaced ridges or automatic recoil after the hand stops. Study different materials separately, especially loose sleeves, armor and knitwear.

For a temporal check, align the elbow and wrist, mask hands and cuffs and measure mean absolute luminance differences between neighboring frames within each motion and arm. Log crop, scale and contrast. Lower contrast alone can reduce the score. Watch for folds sliding over the fabric, loss of thickness and plastic-looking surfaces. Never convert this diagnostic into a percentage of perceived naturalness.
