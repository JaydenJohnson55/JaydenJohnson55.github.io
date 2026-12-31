/** Shading shared by every surface in the scene. Import before any material compiles.
 *  One sun, two shadow maps: a sharp one near the player, a wide one for the rest of the city. Haze thickens with distance, in the colour of the sky. */
import * as THREE from 'three';
const K = THREE.ShaderChunk as Record<string, string>, L = K.lights_fragment_begin, a = L.indexOf('#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )'), b = L.indexOf('#if ( NUM_RECT_AREA_LIGHTS > 0 ) && defined( RE_Direct_RectArea )');
if (a < 0 || b < a) throw new Error('three.js light code changed; update shade.ts');
K.lights_fragment_begin = L.slice(0, a) + `#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )
	getDirectionalLightInfo( directionalLights[ 0 ], directLight );
	#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 1
	if ( directLight.visible && receiveShadow ) {
		vec3 nc = vDirectionalShadowCoord[ 0 ].xyz / vDirectionalShadowCoord[ 0 ].w, fc = vDirectionalShadowCoord[ 1 ].xyz / vDirectionalShadowCoord[ 1 ].w; vec2 ne = abs( nc.xy - .5 ) * 2., fe = abs( fc.xy - .5 ) * 2.;
		float kn = 1. - smoothstep( .84, .98, max( ne.x, ne.y ) ), kf = 1. - smoothstep( .86, .99, max( fe.x, fe.y ) ), sn = 1., sf = 1.;
		if ( kn > 0. ) sn = getShadow( directionalShadowMap[ 0 ], directionalLightShadows[ 0 ].shadowMapSize, 1., directionalLightShadows[ 0 ].shadowBias, directionalLightShadows[ 0 ].shadowRadius, vDirectionalShadowCoord[ 0 ] );
		if ( kn < 1. && kf > 0. ) sf = mix( 1., getShadow( directionalShadowMap[ 1 ], directionalLightShadows[ 1 ].shadowMapSize, 1., directionalLightShadows[ 1 ].shadowBias, directionalLightShadows[ 1 ].shadowRadius, vDirectionalShadowCoord[ 1 ] ), kf );
		directLight.color *= mix( sf, sn, kn );
	}
	#endif
	RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
#endif
` + L.slice(b);
K.fog_fragment = `
#ifdef USE_FOG
	{ float edge = smoothstep( fogNear, fogFar, vFogDepth ), air = 1. - exp( - vFogDepth / 11000. ); gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, 1. - ( 1. - edge ) * ( 1. - air ) ); }
#endif
`;
/** Sky seen in a mirror direction, from the same table that paints the dome. Clouds appear as an even grey. */
export const SKYREF = /* glsl */`
vec3 skyAt(vec3 R){ float a=acos(clamp(dot(normalize(R.xz+1e-5),normalize(uSunDir.xz+1e-5)),-1.,1.))/3.14159265; vec3 s=texture2D(uSky,vec2(a,sqrt(clamp(asin(clamp(R.y,.004,1.))/1.5707963,0.,1.)))).rgb; return mix(s,uHaze*(.9+.2*R.y),uCover*.92)+vec3(.006,.0065,.009)*uNight; }
vec3 sunGlint(vec3 R,float sharp){ return uSunCol*pow(max(dot(R,uSunDir),0.),sharp)*(1.-uCover); }
`;
export const SKYDEF = 'uniform sampler2D uSky; uniform vec3 uSunDir,uHaze,uSunCol; uniform float uCover;';
/** Aerial photo lookup. Tiles near the camera each own one layer of a texture stack; a small index says which. */
export const PHOTO = /* glsl */`
uniform highp sampler2DArray uPhoto; uniform sampler2D uPhotoAt; uniform vec4 uPhotoBox;
/* rgb = photo colour (linear), a = 1 where a photo is loaded. blur > 0 averages over a wider patch. */
vec4 photo(vec2 w,float blur){ vec2 c=w/256.; float l=texture2D(uPhotoAt,(floor(c)-uPhotoBox.xy+.5)/uPhotoBox.zw).r*255.; if(l<.5) return vec4(0.); vec2 u=clamp(fract(c),.001,.999), dx=dFdx(c), dy=dFdy(c); float e=exp2(blur); return vec4(textureGrad(uPhoto,vec3(u,l-1.),dx*e+vec2(blur>0.?e/512.:0.,0.),dy*e+vec2(0.,blur>0.?e/512.:0.)).rgb,1.); }
`;
