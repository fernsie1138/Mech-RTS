// Draws buildings and bridges: one InstancedMesh per piece shape (world/shapes.js), all sharing one material.
// The material paints panel seams and lines, and per piece (instance attributes):
//   - up to four blast marks where it was hit (soot, ragged edged),
//   - once broken, a jagged hole through it (with charred edges) that shows its framework (a second instanced
//     mesh of girders, drawn only for broken pieces) and the dark inside of the building.
// Destroyed pieces tumble down for a moment and then disappear (their rubble is already in the terrain).
// Rubble chips lie round the buildings and stack up where many land.
// Wall segments (kind 'wallseg') are David's model (assets/wall-segment.gltf) in three damage states: intact, damaged
// and nearly destroyed (wallStage in buildings.js). Each state is its own InstancedMesh with a slot for every segment;
// a segment shows in the one that matches its strength. Until the model has loaded they are drawn as boxes.
import * as THREE from 'three';
import { SHAPES, SHAPE_KINDS, frameGeometry } from './shapes.js';
import { loadGltf } from '../units/modelview.js';
import { NOISE } from '../units/milpaint.js';
import { wallStage, C } from './buildings.js';

// The wall segment model: three copies side by side (x 0, 1.8, 3.5), one per damage state, each 1 x 1.975 x 1 with
// its base at y = -0.5. They are scaled together to the unit cube (so a nearly destroyed segment stays short).
const WALL_MODEL = { url: 'assets/wall-segment.gltf', nodes: [1, 2, 3], offset: [0, 1.79738879, 3.52737927], bottom: -0.5, height: 1.97548234 };

const FALL_TIME = 1.1;
const MAX_FRAMES = 800;

// Shared GLSL: is this fragment (piece-local position L, metres) inside the piece's hole? brk = (u, v, r, seed);
// seed < 0: a slab, holed across x-z; else a wall, holed across x-y.
const HOLE = `
  float holeDist( vec3 L, vec4 brk ) {
    vec2 q = ( brk.w < 0.0 ? L.xz : L.xy ) - brk.xy;
    float seed = abs( brk.w ), a = atan( q.y, q.x );
    float jag = 0.74 + 0.15 * sin( a * 5.0 + seed ) + 0.09 * sin( a * 11.0 + seed * 2.3 ) + 0.06 * sin( a * 23.0 + seed * 1.7 );
    return length( q ) - brk.z * jag;     // < 0: inside the hole
  }`;

// Worn paint (v105), the mechs' look (units/milpaint.js) on every piece, by its material (aPaint.x, paintClass):
//   0 painted metal: faded paint, metal grain, grime and rust running down from the tops, dirt toward the ground,
//     paint chipped off the edges down to bare steel, scratches;  1 concrete / stone: grain, stains, chipped edges;
//   2 glass: smooth and shiny, dusty;  3 lights: kept bright;  4 crops, animals and the like: plain;
//   5 painted markings (pad rings, stripes): faded and worn through.
// aPaint.y: the ground's height under the piece; aPaint.z: a seed per building (so no two look alike).
function patchPieces(m) {
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec4 aMark0; attribute vec4 aMark1; attribute vec4 aMark2; attribute vec4 aMark3; attribute vec4 aBreak; attribute vec4 aPaint;
        varying vec3 vLocal; varying vec3 vUnit; varying vec3 vScale; varying vec3 vWorld; varying vec4 vPaint;
        varying vec4 vM0; varying vec4 vM1; varying vec4 vM2; varying vec4 vM3; varying vec4 vBreak;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec3 sc = vec3( length( instanceMatrix[ 0 ].xyz ), length( instanceMatrix[ 1 ].xyz ), length( instanceMatrix[ 2 ].xyz ) );
        vUnit = position; vLocal = position * sc; vScale = sc; vPaint = aPaint;
        vWorld = ( modelMatrix * instanceMatrix * vec4( position, 1.0 ) ).xyz;
        vM0 = aMark0; vM1 = aMark1; vM2 = aMark2; vM3 = aMark3; vBreak = aBreak;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vLocal; varying vec3 vUnit; varying vec3 vScale; varying vec3 vWorld; varying vec4 vPaint;
        varying vec4 vM0; varying vec4 vM1; varying vec4 vM2; varying vec4 vM3; varying vec4 vBreak;
        float gRough; float gMetal;
        ${NOISE}
        float bfbm( vec3 p ) { return 0.5 * mvn( p ) + 0.3 * mvn( p * 2.03 ) + 0.2 * mvn( p * 4.1 ); }

        // Structural detail (v106), in a face's own coordinates q (metres from its middle; s its size).
        float sdBox( vec2 p, vec2 b ) { vec2 d = abs( p ) - b; return length( max( d, 0.0 ) ) + min( max( d.x, d.y ), 0.0 ); }
        // A pipe along the face: t across it (0 at its middle, + up), radius r, 'along' along it. Lit from above,
        // with a shadow under it and brackets every 1.4.
        void pipe( float t, float r, float along, inout vec3 col ) {
          float a = t / r;
          if ( a < -1.0 ) col *= 1.0 - 0.32 * ( 1.0 - smoothstep( 1.0, 2.6, -a ) );
          float b = abs( fract( along / 1.4 ) - 0.5 ) * 1.4;
          if ( abs( a ) < 1.0 ) {
            float c = sqrt( 1.0 - a * a );
            col = vec3( 0.3, 0.31, 0.29 ) * ( 0.45 + 0.6 * c + 0.6 * smoothstep( 0.2, 0.8, a ) * c );
            if ( b < 0.045 ) col *= 1.25;                                    // a flange
          } else if ( b < 0.03 && abs( a ) < 1.6 ) col *= 0.55;               // its bracket
        }
        void wallDetail( vec2 q, vec2 s, float sel, inout vec3 col, inout float rough ) {
          vec2 h = s * 0.5, e = h - abs( q );                                 // e: in from each edge
          // rivets in from the edges
          float acr = min( e.x, e.y );
          if ( acr < 0.12 ) {
            float along = e.x < e.y ? q.y : q.x;
            float d = length( vec2( ( fract( along / 0.24 ) - 0.5 ) * 0.24, acr - 0.075 ) );
            col *= 1.0 + 0.2 * ( 1.0 - smoothstep( 0.01, 0.02, d ) ) - 0.3 * smoothstep( 0.014, 0.02, d ) * ( 1.0 - smoothstep( 0.02, 0.03, d ) );
          }
          if ( s.x < 0.7 || s.y < 0.5 ) return;
          if ( sel < 0.3 ) {
            // ribbed cladding, a plain band top and bottom
            float r = sin( q.x * 6.2832 / 0.3 );
            float inb = step( 0.14, e.y ) * step( 0.1, e.x );
            col *= 1.0 + inb * ( 0.09 * smoothstep( -0.5, 0.9, r ) - 0.1 * smoothstep( 0.6, 1.0, -r ) - 0.03 );
            col *= 1.0 - 0.35 * ( 1.0 - smoothstep( 0.0, 0.02, abs( e.y - 0.14 ) ) ) * step( 0.1, e.x );
          } else if ( sel < 0.42 && s.y > 1.0 ) {
            // a hatch near the bottom: groove, lip, hinges, handle, a stencilled band
            vec2 hs = vec2( min( 0.42, h.x - 0.2 ), min( 0.62, h.y - 0.16 ) );
            vec2 c = vec2( ( sel - 0.36 ) * 8.0 * max( 0.0, h.x - hs.x - 0.12 ), -h.y + hs.y + 0.12 );
            vec2 lq = q - c;
            float d = sdBox( lq, hs - 0.05 ) - 0.05;
            float inside = 1.0 - step( 0.0, d );
            col *= 1.0 - 0.07 * inside;
            col *= 1.0 - 0.6 * ( 1.0 - smoothstep( 0.008, 0.024, abs( d ) ) );
            col *= 1.0 + 0.12 * smoothstep( 0.024, 0.03, d ) * ( 1.0 - smoothstep( 0.03, 0.07, d ) );
            float hw = step( sdBox( lq - vec2( -hs.x + 0.03, hs.y * 0.55 ), vec2( 0.08, 0.035 ) ), 0.0 )
                     + step( sdBox( lq - vec2( -hs.x + 0.03, -hs.y * 0.55 ), vec2( 0.08, 0.035 ) ), 0.0 )
                     + step( sdBox( lq - vec2( hs.x - 0.12, 0.0 ), vec2( 0.025, 0.11 ) ), 0.0 );
            col = mix( col, col * 0.45, clamp( hw, 0.0, 1.0 ) );
            float band = step( abs( lq.y - hs.y + 0.14 ), 0.045 ) * step( abs( lq.x ), hs.x - 0.12 );
            col = mix( col, col * 0.72, band * step( 0.5, fract( ( lq.x + lq.y ) / 0.11 ) ) );
          } else if ( sel < 0.62 ) {
            // pipes along it, sometimes one down it
            float py = -h.y + s.y * ( 0.28 + 0.4 * fract( sel * 7.0 ) ), r = 0.085 + 0.05 * fract( sel * 13.0 );
            pipe( q.y - py, r, q.x, col );
            if ( fract( sel * 17.0 ) > 0.45 ) pipe( q.y - py + r * 2.8, r * 0.6, q.x + 0.4, col );
            if ( fract( sel * 23.0 ) > 0.5 ) { float x0 = ( fract( sel * 29.0 ) - 0.5 ) * ( s.x - 0.4 ); if ( q.y < py ) pipe( q.x - x0, 0.045, q.y, col ); }
          } else if ( sel < 0.78 ) {
            // a service box with louvres, a conduit down from it
            vec2 bs = vec2( min( 0.32, h.x - 0.15 ), min( 0.24, h.y * 0.35 ) );
            vec2 c = vec2( ( fract( sel * 5.0 ) - 0.5 ) * 2.0 * max( 0.0, h.x - bs.x - 0.12 ), h.y * 0.2 );
            vec2 lq = q - c;
            float d = sdBox( lq, bs );
            if ( lq.y < -bs.y ) pipe( lq.x - bs.x * 0.5, 0.032, q.y, col );
            if ( d < 0.0 ) {
              col *= 0.9;
              if ( abs( lq.x ) < bs.x - 0.05 && abs( lq.y ) < bs.y - 0.05 ) col *= 0.55 + 0.5 * smoothstep( 0.15, 0.85, fract( lq.y / 0.05 ) );
            } else col *= 1.0 - 0.3 * ( 1.0 - smoothstep( 0.0, 0.07, d ) ) * step( lq.y, -bs.y + 0.02 );
            col *= 1.0 - 0.5 * ( 1.0 - smoothstep( 0.0, 0.018, abs( d ) ) );
          } else if ( sel < 0.9 && s.y > 0.9 ) {
            // a row of slit windows with a sill under each
            float n = max( 1.0, floor( s.x / 0.95 ) ), cell = s.x / n;
            float x = ( fract( ( q.x + h.x ) / cell ) - 0.5 ) * cell, wy = h.y * 0.3;
            vec2 ws = vec2( cell * 0.3, 0.11 + 0.07 * fract( sel * 9.0 ) );
            float d = sdBox( vec2( x, q.y - wy ), ws );
            if ( d < 0.0 ) {
              float g = ( q.y - wy + ws.y ) / ( 2.0 * ws.y );
              col = mix( vec3( 0.045, 0.05, 0.055 ), vec3( 0.2, 0.22, 0.23 ), g * 0.55 );
              rough = 0.18;
            } else {
              col *= 1.0 - 0.55 * ( 1.0 - smoothstep( 0.0, 0.035, d ) );
              col *= 1.0 + 0.18 * step( abs( x ), ws.x + 0.04 ) * step( abs( q.y - wy + ws.y + 0.06 ), 0.025 );
            }
          } else {
            // an inset access panel
            float d = sdBox( q - vec2( 0.0, -h.y * 0.15 ), max( h * vec2( 0.5, 0.35 ), vec2( 0.12 ) ) );
            col *= 1.0 - 0.5 * ( 1.0 - smoothstep( 0.006, 0.02, abs( d ) ) );
            col *= 1.0 - 0.05 * step( d, 0.0 );
          }
        }

        // Concrete: board marks, formwork tie holes, an expansion joint; a gun slit, a pipe or a vent.
        void concreteDetail( vec2 q, vec2 s, float sel, inout vec3 col ) {
          vec2 h = s * 0.5;
          col *= 1.0 - 0.05 * ( 1.0 - smoothstep( 0.0, 0.012, abs( fract( q.y / 0.3 ) - 0.5 ) * 0.3 - 0.13 ) );
          vec2 t = ( fract( ( q + h ) / 0.6 ) - 0.5 ) * 0.6;
          col *= 1.0 - 0.4 * ( 1.0 - smoothstep( 0.014, 0.024, length( t ) ) );
          if ( s.x > 3.0 ) col *= 1.0 - 0.45 * ( 1.0 - smoothstep( 0.01, 0.025, abs( q.x - ( fract( sel * 3.1 ) - 0.5 ) * s.x * 0.5 ) ) );
          if ( s.x < 1.0 || s.y < 0.8 ) return;
          if ( sel < 0.3 ) {
            vec2 c = vec2( ( fract( sel * 7.0 ) - 0.5 ) * max( 0.0, s.x - 1.6 ), h.y * 0.25 );
            vec2 lq = q - c;
            float d = sdBox( lq, vec2( 0.45, 0.07 ) );
            float ch = sdBox( lq, vec2( 0.6, 0.16 ) );
            if ( d < 0.0 ) col = vec3( 0.03 );
            else if ( ch < 0.0 ) col *= 0.55 + 0.35 * smoothstep( -0.09, 0.0, lq.y );
          } else if ( sel < 0.45 ) pipe( q.y + h.y * 0.35, 0.08, q.x, col );
          else if ( sel < 0.55 ) {
            vec2 lq = q - vec2( 0.0, h.y * 0.3 );
            float d = sdBox( lq, vec2( 0.25, 0.18 ) );
            if ( d < 0.0 ) col *= 0.5 + 0.4 * step( 0.5, fract( lq.y / 0.06 ) );
            col *= 1.0 - 0.4 * ( 1.0 - smoothstep( 0.0, 0.025, abs( d ) ) );
          }
        }
        // A roof: plates with raised seams; a vent, a hatch or a unit; sometimes a pipe across.
        void roofDetail( vec2 q, vec2 s, float sel, inout vec3 col ) {
          vec2 g = abs( fract( q / 1.5 ) - 0.5 ) * 1.5;
          float m = min( g.x, g.y );
          col *= 1.0 - 0.28 * ( 1.0 - smoothstep( 0.012, 0.03, m ) ) + 0.08 * smoothstep( 0.03, 0.04, m ) * ( 1.0 - smoothstep( 0.04, 0.07, m ) );
          if ( s.x < 2.2 || s.y < 2.2 || sel < 0.0 ) return;
          vec2 c = ( vec2( fract( sel * 3.7 ), fract( sel * 7.3 ) ) - 0.5 ) * ( s - 1.8 );
          vec2 lq = q - c;
          float k = fract( sel * 2.9 );
          if ( k < 0.4 ) {
            float r = length( lq ), R = 0.38;
            if ( r < R ) col *= 0.5 + 0.35 * step( 0.5, fract( lq.x / 0.065 ) );
            col *= 1.0 - 0.55 * ( 1.0 - smoothstep( 0.0, 0.03, abs( r - R ) ) );
            col *= 1.0 - 0.25 * step( R, r ) * ( 1.0 - smoothstep( R, R + 0.15, length( lq - vec2( -0.06, 0.06 ) ) ) );
          } else if ( k < 0.7 ) {
            float d = sdBox( lq, vec2( 0.42 ) );
            col *= 1.0 - 0.55 * ( 1.0 - smoothstep( 0.008, 0.025, abs( d ) ) );
            col *= 1.0 - 0.06 * step( d, 0.0 );
            col *= 1.0 - 0.5 * step( sdBox( lq - vec2( 0.3, 0.0 ), vec2( 0.03, 0.1 ) ), 0.0 );
          } else {
            float d = sdBox( lq, vec2( 0.55, 0.38 ) );
            if ( d < 0.0 ) col *= 0.62 + 0.3 * step( 0.5, fract( lq.x / 0.07 ) ) * step( abs( lq.y ), 0.3 );
            col *= 1.0 - 0.5 * ( 1.0 - smoothstep( 0.0, 0.02, abs( d ) ) );
          }
          if ( fract( sel * 11.0 ) > 0.55 ) pipe( q.y - c.y - 0.9, 0.06, q.x, col );
        }
        // Glass: panes in frames, the sky's glint toward the top, a few lit faintly from inside.
        void glassDetail( vec2 q, vec2 s, inout vec3 col, inout float rough, inout float metal ) {
          vec2 n = max( vec2( 1.0 ), floor( s / vec2( 0.75, 0.9 ) + 0.5 ) ), cell = s / n;
          vec2 f = ( q + s * 0.5 ) / cell, fr = ( fract( f ) - 0.5 ) * cell;
          vec2 e = s * 0.5 - abs( q );
          float fd = min( min( cell.x * 0.5 - abs( fr.x ), cell.y * 0.5 - abs( fr.y ) ) - 0.035, min( e.x, e.y ) - 0.08 );
          if ( fd < 0.0 ) { col = vec3( 0.26, 0.27, 0.255 ) * ( 1.0 + 0.25 * smoothstep( -0.02, 0.0, fd ) ); rough = 0.65; metal = 0.3; return; }
          float g = fract( f.y );
          col = mix( vec3( 0.035, 0.042, 0.048 ), vec3( 0.2, 0.23, 0.25 ), g * g * 0.7 );
          float id = fract( sin( dot( floor( f ), vec2( 12.9898, 78.233 ) ) + s.x ) * 43758.5453 );
          col += vec3( 0.11, 0.085, 0.05 ) * step( 0.86, id ) * ( 1.0 - g * 0.5 );
          col *= 1.0 - 0.5 * ( 1.0 - smoothstep( 0.0, 0.025, fd ) );
          rough = 0.15;
        }
        // Round metal (tanks, silos, vents): hoops with rivets.
        void hoopDetail( float y, float a, inout vec3 col ) {
          float t = abs( fract( y / 1.25 ) - 0.5 ) * 1.25;
          col *= 1.0 - 0.35 * ( 1.0 - smoothstep( 0.012, 0.03, t ) ) + 0.1 * smoothstep( 0.03, 0.04, t ) * ( 1.0 - smoothstep( 0.04, 0.08, t ) );
          float d = length( vec2( ( fract( a / 0.22 ) - 0.5 ) * 0.22, t - 0.06 ) );
          col *= 1.0 + 0.2 * ( 1.0 - smoothstep( 0.01, 0.02, d ) );
        }
        ${HOLE}
        float soot( vec4 M ) {
          if ( M.w <= 0.0 ) return 0.0;
          vec3 p = vLocal - M.xyz;
          float n = 0.5 + 0.22 * sin( p.x * 7.3 + p.y * 3.1 + M.x ) + 0.18 * sin( p.y * 9.7 - p.z * 6.1 + M.z * 3.0 ) + 0.1 * sin( ( p.x + p.z ) * 17.0 );
          float d = length( p ) / ( M.w * ( 0.75 + 0.5 * n ) );
          return ( 1.0 - smoothstep( 0.3, 1.0, d ) ) * ( 0.8 + 0.2 * n );
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float edge = 0.0;
        if ( vBreak.z > 0.0 ) {
          float hd = holeDist( vLocal, vBreak );
          if ( hd < 0.0 ) discard;
          edge = 1.0 - smoothstep( 0.0, 0.28, hd );
        }
        float cls = vPaint.x;
        // Panel seams at the piece's edges, and panel lines across it.
        vec3 au = abs( vUnit );
        float seam = vBreak.w < 0.0 ? max( step( 0.485, au.x ), step( 0.485, au.z ) ) : max( step( 0.488, au.x ), step( 0.485, au.y ) * step( au.z, 0.49 ) );
        vec2 pl = vBreak.w < 0.0 ? vLocal.xz : vLocal.xy;
        float line = max( 1.0 - smoothstep( 0.0, 0.035, abs( fract( pl.x / 0.95 + 0.5 ) - 0.5 ) * 0.95 ),
                          1.0 - smoothstep( 0.0, 0.03, abs( fract( pl.y / 0.8 ) - 0.5 ) * 0.8 ) );
        if ( cls > 3.5 ) { seam = 0.0; line = 0.0; }
        if ( cls < 0.5 || cls > 1.5 ) line *= 0.3;                       // (metal and glass draw their own)
        {
          vec3 base = diffuseColor.rgb;
          vec3 p = vWorld + vPaint.z;
          // the face's normal (piece frame) and the distance to the piece's nearest edge on that face
          vec3 nl = abs( normalize( cross( dFdx( vLocal ), dFdy( vLocal ) ) ) );
          vec3 dd = ( 0.5 - au ) * vScale;
          float ed = nl.x > max( nl.y, nl.z ) ? min( dd.y, dd.z ) : nl.y > nl.z ? min( dd.x, dd.z ) : min( dd.x, dd.y );
          float wall = 1.0 - smoothstep( 0.35, 0.6, nl.y );               // a side face (not a top)
          float up = vWorld.y - vPaint.y;                                  // height above the ground
          float down = 1.0 - smoothstep( 0.0, 1.6, up );
          float fine = mvn( p * vec3( 30.0, 6.0, 30.0 ) );
          float streak = bfbm( vec3( p.x * 2.6, p.y * 0.22, p.z * 2.6 ) );
          float fromTop = 1.0 - smoothstep( 0.0, 2.2, dd.y );               // just under the piece's top
          float dirt = smoothstep( 0.3, 0.7, bfbm( p * 1.7 + 9.0 ) );
          float wear = 0.0;
          // the face's own coordinates: q (metres from its middle), fs its size
          vec2 fq, fs;
          if ( nl.x > max( nl.y, nl.z ) ) { fq = vLocal.zy; fs = vScale.zy; }
          else if ( nl.z >= nl.y ) { fq = vLocal.xy; fs = vScale.xy; }
          else { fq = vLocal.xz; fs = vScale.xz; }
          float sel = vPaint.w;
          gRough = 0.78;
          if ( cls < 0.5 ) {
            // painted metal: faded, mottled paint
            base = mix( vec3( dot( base, vec3( 0.3, 0.55, 0.15 ) ) ), base, 0.78 ) * vec3( 0.84, 0.83, 0.79 );
            // structure: cladding, hatches, pipes, service boxes, windows and rivets; roof plates and vents; hoops
            if ( sel < -1.5 ) hoopDetail( vLocal.x, atan( vUnit.y, vUnit.z ) * 0.5 * ( vScale.y + vScale.z ), base );
            else if ( sel < -0.5 ) { if ( wall > 0.5 ) hoopDetail( vLocal.y, atan( vUnit.z, vUnit.x ) * 0.5 * ( vScale.x + vScale.z ), base ); }
            else if ( wall > 0.5 ) wallDetail( fq, fs, fract( sel ), base, gRough );
            else if ( nl.y > 0.9 && sel < 5.0 ) roofDetail( fq, fs, sel, base );
            float fade = bfbm( p * 0.45 + 3.0 );
            base *= 0.86 + 0.26 * fade + 0.06 * fine;
            base = mix( base, vec3( 0.5, 0.5, 0.47 ), smoothstep( 0.62, 0.8, fade ) * 0.18 );
            // weathering big enough to read from the game's camera: dark patches, walls darker toward their foot
            base *= 1.0 - 0.22 * smoothstep( 0.42, 0.72, bfbm( p * 0.18 + 31.0 ) );
            base *= 0.84 + 0.16 * smoothstep( 0.0, 4.0, up ) * wall + 0.16 * ( 1.0 - wall );
            // grime running down, heaviest under the tops; rust streaks here and there
            base *= 1.0 - wall * ( 0.12 + 0.2 * fromTop ) * smoothstep( 0.42, 0.78, streak );
            float rust = smoothstep( 0.58, 0.74, bfbm( vec3( p.x * 4.5, p.y * 0.35, p.z * 4.5 ) + 20.0 ) ) * wall * ( 0.35 + 0.65 * fromTop );
            base = mix( base, vec3( 0.26, 0.19, 0.13 ) * ( 0.8 + 0.4 * fine ), rust * 0.32 );
            // dirt on the roofs, gathered in patches
            base = mix( base, vec3( 0.2, 0.19, 0.16 ), ( 1.0 - wall ) * dirt * 0.35 );
            // worn edges and scratches: bare steel
            float chip = bfbm( p * 9.0 + 5.0 );
            wear = ( 1.0 - smoothstep( 0.01, 0.05 + 0.12 * chip, ed ) ) * smoothstep( 0.44, 0.64, chip );
            float scr = mvn( vec3( p.x * 2.0 + p.y * 22.0, p.y * 2.0, p.z * 2.0 - p.y * 22.0 ) );
            wear = max( wear, smoothstep( 0.93, 0.97, scr ) * step( 0.55, mvn( p * 1.3 + 11.0 ) ) * 0.7 );
            base = mix( base, vec3( 0.42, 0.41, 0.39 ) * ( 0.85 + 0.3 * fine ), wear * 0.85 );
            gRough = gRough - 0.1 * fine - 0.3 * wear + 0.15 * dirt * ( 1.0 - wall );
            gMetal = 0.12 + 0.3 * wear;
          } else if ( cls < 1.5 ) {
            // concrete / stone: structure (walls; roofs but not decks or floors: sel >= 5), grain, pits, stains
            if ( wall > 0.5 && sel >= 0.0 ) concreteDetail( fq, fs, fract( sel ), base );
            else if ( nl.y > 0.9 && sel >= 0.0 && sel < 5.0 ) roofDetail( fq, fs, sel, base );
            // concrete / stone: grain and pits, water stains, lighter chipped edges
            base *= 0.84 + 0.24 * bfbm( p * 1.3 ) + 0.1 * ( mvn( p * 22.0 ) - 0.5 );
            base *= 0.92 + 0.12 * fine;
            float cst = bfbm( vec3( p.x * 4.5, p.y * 0.5, p.z * 4.5 ) + 6.0 );
            base *= 1.0 - wall * ( 0.2 + 0.25 * fromTop ) * smoothstep( 0.38, 0.72, cst );
            base *= 1.0 - 0.3 * smoothstep( 0.8, 0.9, mvn( p * 7.0 + 3.0 ) );          // pits and spalls
            // weathering that reads from the game's camera: damp dark patches, moss-dark feet, rust bleeding from fixings
            base *= 1.0 - 0.24 * smoothstep( 0.42, 0.72, bfbm( p * 0.2 + 17.0 ) );
            base *= 0.8 + 0.2 * smoothstep( 0.0, 3.0, up ) * wall + 0.2 * ( 1.0 - wall );
            base = mix( base, vec3( 0.18, 0.2, 0.13 ), wall * down * 0.35 * dirt );
            float bleed = smoothstep( 0.62, 0.76, bfbm( vec3( p.x * 3.0, p.y * 0.3, p.z * 3.0 ) + 40.0 ) ) * wall * fromTop;
            base = mix( base, vec3( 0.3, 0.2, 0.12 ), bleed * 0.35 );
            float chip = bfbm( p * 7.0 + 2.0 );
            wear = ( 1.0 - smoothstep( 0.02, 0.06 + 0.12 * chip, ed ) ) * smoothstep( 0.45, 0.65, chip );
            base = mix( base, base * 1.22 + 0.03, wear * 0.7 );
            // tops: dirt, oil stains and tyre-dark patches
            base = mix( base, vec3( 0.2, 0.19, 0.17 ), ( 1.0 - wall ) * dirt * 0.3 );
            base *= 1.0 - ( 1.0 - wall ) * 0.35 * smoothstep( 0.66, 0.78, bfbm( p * 0.5 + 7.0 ) );
            gRough = 0.95; gMetal = 0.0;
          } else if ( cls < 2.5 ) {
            // glass: framed panes, dust streaks
            gMetal = 0.35;
            glassDetail( fq, fs, base, gRough, gMetal );
            base = mix( base, vec3( 0.36, 0.34, 0.3 ), wall * smoothstep( 0.45, 0.8, streak ) * 0.25 + dirt * 0.1 );
            gRough += 0.25 * dirt;
          } else if ( cls < 3.5 ) {
            gRough = 0.5; gMetal = 0.0;                                     // lights: as they are
          } else if ( cls > 4.5 ) {
            // painted markings: faded, scuffed and worn through in places
            base *= 0.8 + 0.2 * bfbm( p * 1.5 );
            float gone = smoothstep( 0.52, 0.75, bfbm( p * 1.6 + 13.0 ) );
            base = mix( base, vec3( dot( base, vec3( 0.3, 0.55, 0.15 ) ) ) * 0.8, gone * 0.7 );
            base = mix( base, vec3( 0.2, 0.19, 0.17 ), dirt * 0.3 );
            gRough = 0.85; gMetal = 0.0;
          } else {
            base *= 0.9 + 0.16 * bfbm( p * 2.0 );
            gRough = 0.9; gMetal = 0.0;
          }
          // dust and mud splashed up from the ground
          if ( cls < 2.5 ) {
            float mud = down * ( 0.45 + 0.55 * smoothstep( 0.3, 0.65, bfbm( p * 3.0 + 4.0 ) ) );
            base = mix( base, vec3( 0.2, 0.17, 0.12 ), mud * 0.55 );
            gRough = mix( gRough, 0.95, mud );
          }
          diffuseColor.rgb = base;
        }
        diffuseColor.rgb *= ( 1.0 - 0.28 * seam ) * ( 1.0 - 0.13 * line );
        float burn = max( max( soot( vM0 ), soot( vM1 ) ), max( soot( vM2 ), soot( vM3 ) ) );
        diffuseColor.rgb *= 1.0 - 0.9 * max( burn, edge * 0.9 );
        gRough = mix( gRough, 1.0, burn );
        diffuseColor.rgb += vec3( 0.25, 0.08, 0.0 ) * edge * edge * 0.6;          // hot edge
        if ( !gl_FrontFacing ) diffuseColor.rgb *= 0.28;                      // the dark inside, seen through a hole`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = gRough;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = gMetal;');
  };
  m.customProgramCacheKey = () => 'buildingPieces3';
  return m;
}

// Which paint a piece gets (aPaint.x): see patchPieces.
const GLASS = new Set([C.glass, 0x8fcfd6]);
// Shapes with flat faces get panel detail (aPaint.w: a seed 0-1); round ones hoops (-1).
const seed01 = i => { const v = Math.sin(i * 12.9898 + 4.1) * 43758.5453; return v - Math.floor(v); };
// Floors, decks and the like get no roof furniture (vents, hatches) on top: their seed is put up by 10.
const FLATWORK = new Set(['floor', 'deck', 'platform', 'base', 'mark', 'foot', 'dock', 'pad']);
const ROUND = new Set(['cyl', 'dome', 'sphere', 'hcyl', 'cone', 'bell', 'xcone', 'dish', 'hyper']);
const CONCRETE = new Set([0x5e636a, 0x8f948f, 0x9aa0a2, 0x6b6258, 0x7c7a74, 0x737a80, 0x8e8b84]);
const PLAIN_ROLES = new Set(['crop', 'animal', 'fruit', 'bale', 'trunk', 'cloth', 'water', 'canopy', 'feed', 'hat']);
export function paintClass(p) {
  if (p.role === 'light') return 3;
  if (p.role === 'mark') return 5;
  if (PLAIN_ROLES.has(p.role)) return 4;
  if (p.role === 'window' || GLASS.has(p.color)) return 2;
  if (CONCRETE.has(p.color) || p.role === 'floor' || p.role === 'deck' || p.role === 'pillar') return 1;
  return 0;
}

// Shadows: the same holes.
function depthMaterial() {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aBreak; varying vec3 vLocal; varying vec4 vBreak;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vLocal = position * vec3( length( instanceMatrix[ 0 ].xyz ), length( instanceMatrix[ 1 ].xyz ), length( instanceMatrix[ 2 ].xyz ) ); vBreak = aBreak;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vLocal; varying vec4 vBreak;\n${HOLE}`)
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif ( vBreak.z > 0.0 && holeDist( vLocal, vBreak ) < 0.0 ) discard;');
  };
  m.customProgramCacheKey = () => 'buildingDepth1';
  return m;
}

const ATTRS = ['aMark0', 'aMark1', 'aMark2', 'aMark3', 'aBreak', 'aPaint'];
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

export class BuildingView {
  constructor(scene, heightAt) {
    this.heightAt = heightAt;
    this.group = new THREE.Group();
    this.group.name = 'buildings';
    scene.add(this.group);
    this.geos = Object.fromEntries(SHAPE_KINDS.map(k => [k, SHAPES[k]()]));
    this.mat = patchPieces(new THREE.MeshStandardMaterial({ flatShading: true, side: THREE.DoubleSide, roughness: 0.8, metalness: 0.1 }));
    this.depthMat = depthMaterial();
    this.meshes = [];
    this.anims = [];
    this.wallGeos = null;                  // the three wall segment states, once loaded
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._p = new THREE.Vector3(); this._s = new THREE.Vector3();
    this._e = new THREE.Euler(); this._c = new THREE.Color(); this._m2 = new THREE.Matrix4();
    this._ray = new THREE.Raycaster();
    this.maxChunks = 3500;
    this.chunkMesh = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.5, 0), new THREE.MeshLambertMaterial({ flatShading: true }), this.maxChunks);
    this.chunkMesh.count = 0;
    this.chunkMesh.castShadow = this.chunkMesh.receiveShadow = true;
    this.chunkMesh.frustumCulled = false;
    this.group.add(this.chunkMesh);
    // Framework inside broken pieces.
    this.frameMesh = new THREE.InstancedMesh(frameGeometry(), new THREE.MeshLambertMaterial({ color: 0x3a3e42, flatShading: true }), MAX_FRAMES);
    this.frameMesh.count = 0;
    this.frameMesh.castShadow = true;
    this.frameMesh.frustumCulled = false;
    this.group.add(this.frameMesh);
  }

  // Load the wall segment model; the buildings are redrawn with it.
  async load(base = '') {
    const f = await loadGltf(base + WALL_MODEL.url);
    this.wallGeos = WALL_MODEL.nodes.map((n, k) => {
      const g = f.node(n);
      g.applyMatrix4(new THREE.Matrix4().makeTranslation(-WALL_MODEL.offset[k], -WALL_MODEL.bottom, 0));
      g.applyMatrix4(new THREE.Matrix4().makeScale(1, 1 / WALL_MODEL.height, 1));
      g.applyMatrix4(new THREE.Matrix4().makeTranslation(0, -0.5, 0));
      const flat = g.toNonIndexed();
      flat.computeVertexNormals();
      return flat;
    });
    if (this.buildings) this.setBuildings(this.buildings);
  }

  _newMesh(geo, idx) {
    geo = geo.clone();
    for (const a of ATTRS) geo.setAttribute(a, new THREE.InstancedBufferAttribute(new Float32Array(idx.length * 4), 4).setUsage(THREE.DynamicDrawUsage));
    const mesh = new THREE.InstancedMesh(geo, this.mat, idx.length);
    mesh.customDepthMaterial = this.depthMat;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.pieceOf.set(mesh, idx);
    this.meshes.push(mesh);
    this.group.add(mesh);
    return mesh;
  }

  // Rubble chunks: rewritten when they change or the ground under them moves.
  _writeChunks() {
    const B = this.buildings, list = B.chunks.filter(c => c.alive).slice(-this.maxChunks);
    list.forEach((c, n) => {
      this._e.set(c.rot, c.rot * 1.7, 0);
      this._m.compose(this._p.set(c.x, this.heightAt(c.x, c.z) + c.s * 0.2 + (c.lift || 0), c.z), this._q.setFromEuler(this._e), this._s.set(c.s * 1.4, c.s, c.s * 1.1));
      this.chunkMesh.setMatrixAt(n, this._m);
      this.chunkMesh.setColorAt(n, this._c.setHex(c.color).multiplyScalar(0.75));
    });
    this.chunkMesh.count = list.length;
    this.chunkMesh.instanceMatrix.needsUpdate = true;
    if (this.chunkMesh.instanceColor) this.chunkMesh.instanceColor.needsUpdate = true;
    B.chunksChanged = false;
  }

  setBuildings(buildings) {
    this.buildings = buildings;
    for (const m of this.meshes) { this.group.remove(m); m.geometry.dispose(); m.dispose(); }
    const ps = buildings.pieces;
    this.meshes = [];
    this.byKind = {};
    this.slot = new Int32Array(ps.length);
    this.meshOf = new Array(ps.length);
    this.pieceOf = new Map();             // mesh -> instance -> piece index
    for (const kind of SHAPE_KINDS) {
      const idx = [];
      ps.forEach((p, i) => { if ((p.kind || 'box') === kind) idx.push(i); });
      if (!idx.length) continue;
      if (kind === 'wallseg') {
        // One mesh per damage state, each with a slot for every segment.
        const states = [0, 1, 2].map(k => this._newMesh(this.wallGeos ? this.wallGeos[k] : this.geos.box, idx));
        idx.forEach((i, n) => { this.slot[i] = n; this.meshOf[i] = states; });
        continue;
      }
      const mesh = this._newMesh(this.geos[kind], idx);
      idx.forEach((i, n) => { this.slot[i] = n; this.meshOf[i] = mesh; });
    }
    ps.forEach((p, i) => this._write(i));
    this.anims = [];
    this._writeChunks();
    this._writeFrames();
    buildings.changed.clear();
    buildings.falling.length = 0;
    this._flush();
  }

  _matrix(p, o) {
    this._e.set(o.rx, p.rot, o.rz, 'YXZ');
    return this._m.compose(this._p.set(o.x, o.y, o.z), this._q.setFromEuler(this._e), this._s.set(p.sx, p.sy, p.sz));
  }

  _write(i, override) {
    const p = this.buildings.pieces[i], n = this.slot[i];
    let mesh = this.meshOf[i];
    if (Array.isArray(mesh)) {
      // A wall segment: shown in the mesh for its damage state (a falling one as nearly destroyed), hidden in the others.
      const st = p.alive ? wallStage(p) : 2;
      mesh.forEach((m, k) => { if (k !== st) m.setMatrixAt(n, ZERO); });
      mesh = mesh[st];
    }
    if (!p.alive && !override && p.hp > 0) {
      // Being rebuilt (a bridge section an Engineer is mending: its strength so far is in hp): it grows into place,
      // a pillar up from its foot, a deck or rail out along its length.
      const f = Math.max(0.05, p.hp / p.maxHp), up = p.role === 'pillar';
      this._matrix(p, { x: p.px, y: up ? p.py - p.sy * (1 - f) / 2 : p.py, z: p.pz, rx: 0, rz: 0 });
      this._m.scale(this._s.set(up ? 1 : f, up ? f : 1, 1));
    } else if (!p.alive && !override) this._m.makeScale(0, 0, 0);
    else this._matrix(p, override || { x: p.px, y: p.py, z: p.pz, rx: p.rx || 0, rz: p.rz || 0 });     // (rx, rz: a tilted piece, in its own frame)
    mesh.setMatrixAt(n, this._m);
    // Damaged pieces darken a little (their marks do most of the showing).
    const hpFrac = p.alive ? Math.max(0, p.hp / p.maxHp) : p.hp > 0 && !override ? 0.6 : 0.3;
    this._c.setHex(p.color).multiplyScalar(0.8 + 0.2 * hpFrac);
    mesh.setColorAt(n, this._c);
    const g = mesh.geometry.attributes;
    for (let k = 0; k < 4; k++) {
      const m = p.marks?.[k], a = g['aMark' + k];
      if (m) a.setXYZW(n, m[0], m[1], m[2], m[3]); else a.setXYZW(n, 0, 0, 0, 0);
      a.needsUpdate = true;
    }
    const b = p.brk, ab = g.aBreak;
    if (b) ab.setXYZW(n, b[0], b[1], b[2], b[3]); else ab.setXYZW(n, 0, 0, 0, p.flat ? -1 : 1);
    ab.needsUpdate = true;
    const ap = g.aPaint;
    ap.setXYZW(n, paintClass(p), this.heightAt(p.px, p.pz), (p.b * 37.17) % 97, p.kind === 'hcyl' ? -2 : ROUND.has(p.kind) ? -1 : seed01(i) + (FLATWORK.has(p.role) ? 10 : 0));
    ap.needsUpdate = true;
  }

  // Framework in every broken piece still standing.
  _writeFrames() {
    const B = this.buildings;
    let n = 0;
    const flat = new THREE.Matrix4().makeRotationX(-Math.PI / 2);
    for (const p of B.pieces) {
      if (!p.alive || !p.brk || n >= MAX_FRAMES) continue;
      this._matrix(p, { x: p.px, y: p.py, z: p.pz, rx: p.rx || 0, rz: p.rz || 0 });
      // The frame lies in the panel's plane: a wall's x-y, a slab's x-z. Centred in depth except in a battered wall.
      if (p.flat) this._m.multiply(flat);
      else if (p.kind !== 'batter') this._m.multiply(this._m2.makeTranslation(0, 0, -0.2));
      this.frameMesh.setMatrixAt(n++, this._m);
    }
    this.frameMesh.count = n;
    this.frameMesh.instanceMatrix.needsUpdate = true;
    B.brokenChanged = false;
  }

  _flush() {
    for (const m of this.meshes) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      m.computeBoundingSphere();
    }
  }

  update(dt) {
    const B = this.buildings;
    if (!B) return;
    let dirty = false;
    for (const f of B.falling) {
      const p = B.pieces[f.i];
      this.anims.push({ ...f, t: 0, x: p.px, y: p.py, z: p.pz, rx: p.rx || 0, rz: p.rz || 0 });
    }
    B.falling.length = 0;
    for (const i of B.changed) { this._write(i); dirty = true; }
    B.changed.clear();
    if (this.anims.length) {
      dirty = true;
      this.anims = this.anims.filter(a => {
        a.t += dt;
        if (a.t >= FALL_TIME) { this._write(a.i); return false; }
        a.vy -= 20 * dt;
        a.x += a.vx * dt; a.y += a.vy * dt; a.z += a.vz * dt;
        const g = this.heightAt(a.x, a.z);
        if (a.y < g) { a.y = g; a.vy = 0; a.vx *= 0.6; a.vz *= 0.6; }
        a.rx += a.spin * dt; a.rz += a.spin * 0.7 * dt;
        this._write(a.i, a);
        return true;
      });
    }
    if (dirty) this._flush();
    if (B.chunksChanged) this._writeChunks();
    if (B.brokenChanged) this._writeFrames();
  }

  // Recolour every standing piece (after blasts that damaged but didn't destroy).
  refreshColors() { this.buildings.pieces.forEach((p, i) => { if (p.alive) this._write(i); }); this._flush(); }

  // First building piece hit by a ray, or null: { point, piece }.
  pick(ray) {
    this._ray.ray.copy(ray);
    const hits = this._ray.intersectObjects(this.meshes, false);
    for (const h of hits) {
      const i = this.pieceOf.get(h.object)?.[h.instanceId];
      if (i !== undefined && this.buildings.pieces[i].alive) return { point: h.point, piece: i };
    }
    return null;
  }
}
