// 仅用于成片的远景楼壳。复用粉刷瓷砖和窗玻璃的彩色图与 mipmap，
// 与夜间窗光共用 15.625m 的四层周期。每个像素一次采样，屋顶保留原有顶点色。
export const DISTANT_FACADE_COLOR = /* glsl */ `
float pbrMix = clamp( uPbrMix, 0.0, 1.0 );
vec3 pbrWn = pbr_safeNormalize( vPbrWorldNormal );
float pbrWallMask = 1.0 - smoothstep( 0.45, 0.72, abs( pbrWn.y ) );
vec3 pbrTriW = abs( pbrWn );
vec2 wallUv = vec2( pbrTriW.x >= pbrTriW.z ? vPbrWorldPos.z : vPbrWorldPos.x, vPbrWorldPos.y ) * 0.064;
if ( pbrMix > 0.001 ) {
  vec3 surface = texture2D( uPbrTex, wallUv ).rgb;
  float night = smoothstep( 0.48, 0.95, max( uNightFactor, uNightGlow ) );
  vec3 nightBodyTint = mix( vec3( 1.0 ), vec3( 0.24, 0.28, 0.38 ), night * uNightAlbedoDim );
  vec3 detail = clamp( surface / vec3( 0.819, 0.749, 0.631 ), vec3( 0.095 ), vec3( 1.16 ) );
  float panes = pbrWallMask * smoothstep( 1.5, 6.5, vPbrWorldPos.y );
  // 原有顶点色由墙漆与玻璃调色而成。按色相保留暖色住宅的墙垛和冷色高楼的连续窗带。
  float glass = smoothstep( 1.26, 1.42, diffuseColor.b / max( diffuseColor.r, 0.01 ) );
  float bay = wallUv.x * 2.0;
  float aa = min( fwidth( bay ) * 0.5, 0.23 );
  float pier = 1.0 - smoothstep( 0.14 - aa, 0.14 + aa, abs( fract( bay ) - 0.5 ) );
  float pattern = mix( 1.0 - pier * 0.89, 0.84 - pier * 0.16, glass );
  float distanceFade = 1.0 - 0.47 * smoothstep( 0.26, 0.85, fwidth( wallUv.y ) * 4.0 );
  vec3 body = diffuseColor.rgb * mix( vec3( 1.0 ), detail, panes * pattern * distanceFade );
  vec3 base = pbr_archBaseAOAndWarmGrad( vPbrWorldPos.y, pbrWallMask );
  diffuseColor.rgb = mix( diffuseColor.rgb, body * base * nightBodyTint, pbrMix );
}
`;

// 远处每个窗格可能比一个像素小。保留原窗纹和作息，用成组的亮度替代远处逐窗闪烁。
// 除了窗玻璃，不让楼顶和墙垛的光穿透雾层。
export const DISTANT_ROOMS = /* glsl */ `
float roomBeam = 0.0;
float roomNight = clamp( max( uNightFactor, uNightGlow ), 0.0, 1.0 );
if ( pbrMix > 0.001 && roomNight > 0.001 && uOccupiedWindows > 0.0 ) {
  vec2 cell = wallUv * vec2( 8.0, 4.0 );
  vec2 px = fwidth( cell );
  vec3 pane = texture2D( uPbrNightMask, wallUv ).rgb;
  if ( pbrWallMask > 0.05 && vPbrWorldPos.y > 3.5 ) {
    vec2 house = floor( vPbrWorldPos.xz * 0.046 );
    vec2 suite = floor( cell * vec2( 0.5, 1.0 ) ) + house * 13.7;
    float temp = pbr_hash21( house * 5.9 );
    float block = pbr_hash21( house * 7.31 );
    float chance = mix( 0.29, 0.55, roomNight ) * mix( 0.71, 1.18, block ) * uOccupiedWindows;
    float coarse = smoothstep( 0.68, 2.4, max( px.x, px.y ) );
    float row = pbr_hash21( suite );
    float door = pbr_hash21( floor( cell ) + house * 29.1 );
    float sampleLight = mix( row, door, 0.38 ) * 0.89 + pane.g * 0.11;
    float lightsOn = smoothstep( 0.93 - chance, 1.07 - chance, sampleLight );
    float neighbours = pbr_hash21( floor( cell * vec2( 0.25, 0.5 ) ) + house * 4.6 );
    float living = smoothstep( 0.96 - chance, 1.09 - chance, neighbours );
    float lit = mix( lightsOn, living * 0.66 + chance * 0.34, coarse );
    float amount = pane.r * lit * pbrWallMask * pbrMix * roomNight;
    vec3 lightColor = mix( vec3( 1.31, 0.69, 0.24 ), vec3( 1.28, 1.08, 0.71 ), row );
    lightColor = mix( lightColor, vec3( 0.47, 0.78, 1.22 ), smoothstep( 0.58, 0.91, temp * 0.85 + door * 0.28 ) );
    amount *= smoothstep( 3.5, 7.1, vPbrWorldPos.y ) * mix( 0.94, 0.71, coarse );
    totalEmissiveRadiance += lightColor * amount;
    roomBeam = smoothstep( 0.004, 0.174, amount ) * 0.342;
  }
}
`;

// 只为亮窗保留部分颜色，仍随雾的可见距离渐隐。雨夜进一步降低透过率。
export const DISTANT_FOG = /* glsl */ `
#if defined( USE_FOG ) && !defined( FOG_EXP2 )
  float haze = smoothstep( fogNear, fogFar, vFogDepth );
  float afterglow = 1.0 - smoothstep( 0.91, 1.91, vFogDepth / max( 1.0, fogFar ) );
  afterglow *= 1.0 - 0.70 * clamp( uRainIntensity, 0.0, 1.0 );
  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, haze * ( 1.0 - roomBeam * afterglow ) );
#else
  #include <fog_fragment>
#endif
`;
