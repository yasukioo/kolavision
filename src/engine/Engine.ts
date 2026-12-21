import * as THREE from 'three';
import {City} from './city';
import {Clouds, DECK} from './clouds';
import {MU} from './materials';
import {Post} from './post';
import {buildEnvironment, createSky} from './sky';
import {DEPTH_REGION, Terrain} from './terrain';
import {makeFrame, sample} from './timeline';
import {Bubbles, Shafts, Snow} from './underwater';
import {PAL, U} from './uniforms';
import {buildJet, buildShip, buildSubmarine, loadJetModel} from './vehicles';
import {clamp01, damp, DEG, smoothstep} from './util';
import {Water} from './water';

export const SUB_POS = new THREE.Vector3(0, -45, 1900);

/** three-quarter view: the bow swings toward the approaching camera */
const SUB_YAW = 0.5;

/** destroyer station and heading (unit vector in x, z) */
const SHIP = {x: -92, z: 1250, dx: -0.85, dz: -0.527};
/** direction toward the light that models the land: high and from the side (the visible sun stays over the sea) */
const LAND_SUN = new THREE.Vector3(-0.62, 0.72, -0.3).normalize();

const tick = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

function makeRT(samples: number) {
  return new THREE.WebGLRenderTarget(2, 2, {type: THREE.HalfFloatType, samples, depthBuffer: true, stencilBuffer: false});
}

export class Engine {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(40, 1, 1, 60000);
  readonly frame = makeFrame();
  target = 0;
  p = 0;
  time = 0;
  ready = false;
  /** 0 above water … 1 under (for UI) */
  submerged = 0;
  /** camera altitude (m), for the gauge */
  altitude = 0;

  private sky!: THREE.Mesh;
  private wireBack = new THREE.Color('#061a2e');
  private wireEdge = new THREE.Color('#9fe6ff').multiplyScalar(1.4);
  private wireFill = new THREE.MeshBasicMaterial({color: '#08223a', polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2});
  private wireLand = new THREE.MeshBasicMaterial({color: '#176a8e', wireframe: true});
  private wireTown = new THREE.MeshBasicMaterial({color: '#8fe4ff', wireframe: true});
  private terrain!: Terrain;
  private city!: City;
  private water!: Water;
  private clouds!: Clouds;
  private jet!: THREE.Group;
  private ship!: THREE.Group;
  private sub!: THREE.Group;
  private prop!: THREE.Group;
  private shafts!: Shafts;
  private snow!: Snow;
  private bubbles!: Bubbles;
  private sun!: THREE.DirectionalLight;
  private hemi!: THREE.HemisphereLight;
  private post!: Post;
  private fog = new THREE.FogExp2(PAL.hazeAbove, 0.0001);
  private rtA = makeRT(2);
  private rtB = makeRT(2);
  private level = 0;
  private dpr = 1;
  private w = 1;
  private h = 1;
  private last = 0;
  private wake = 0;
  private slow = 0;
  private frames = 0;
  private sortT = 0;
  private calm = 1;
  private mouse = {x: 0, y: 0, sx: 0, sy: 0};
  private look = new THREE.Vector3();
  private tmpV = new THREE.Vector3();
  private tmpQ = new THREE.Quaternion();
  private viewProj = new THREE.Matrix4();
  private cHazeAbove = new THREE.Color(PAL.hazeAbove);
  private cCloud = new THREE.Color(PAL.cloudFog);
  private cUnderShallow = new THREE.Color(PAL.underShallow);
  private cUnderDeep = new THREE.Color(PAL.underDeep);

  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({canvas, antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false});
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false; // the town and the sun do not move: one shadow render
    this.calm = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0.25 : 1;
    this.scene.fog = this.fog;
  }

  async init(onProgress: (f: number) => void) {
    const r = this.renderer;
    this.sky = createSky();
    this.scene.add(this.sky);
    this.scene.environment = buildEnvironment(r);
    this.scene.environmentIntensity = 0.8;
    onProgress(0.1);
    await tick();

    this.terrain = new Terrain();
    this.city = new City(this.terrain);
    this.scene.add(this.terrain.mesh, this.city.group, this.terrain.rocks);
    onProgress(0.45);
    await tick();

    this.water = new Water(this.terrain.depthTex, DEPTH_REGION);
    this.clouds = new Clouds();
    this.scene.add(this.water.mesh, this.clouds.mesh);
    onProgress(0.55);

    this.jet = buildJet();
    await loadJetModel(this.jet).catch((e) => console.warn('[kolavision] jet model not loaded', e));
    this.ship = buildShip();
    const sub = buildSubmarine();
    this.sub = sub.group;
    this.prop = sub.prop;
    this.sub.position.copy(SUB_POS);
    this.shafts = new Shafts(SUB_POS);
    this.snow = new Snow();
    this.bubbles = new Bubbles();
    this.sub.add(this.bubbles.points);
    this.scene.add(this.jet, this.ship, this.sub, this.shafts.group, this.snow.points);
    onProgress(0.65);

    this.sun = new THREE.DirectionalLight(new THREE.Color(PAL.sun), 3.2);
    this.hemi = new THREE.HemisphereLight(new THREE.Color('#bcd3ee'), new THREE.Color('#4c4a3c'), 0.85);
    this.scene.add(this.sun, this.sun.target, this.hemi);

    const sc = this.sun.shadow.camera;
    sc.left = sc.bottom = -1500;
    sc.right = sc.top = 1500;
    sc.near = 100;
    sc.far = 6000;
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 1.2;
    this.sun.target.position.set(0, 0, -800);
    this.sun.position.copy(this.sun.target.position).addScaledVector(LAND_SUN, 3000);
    this.renderer.shadowMap.needsUpdate = true;

    this.post = new Post();
    // at most ~2.3 million pixels to start with, whatever the screen
    this.dpr = Math.min(window.devicePixelRatio || 1, 1.25, Math.sqrt(2.3e6 / (window.innerWidth * window.innerHeight)));
    this.resize();
    this.apply(0);
    onProgress(0.75);
    await tick();
    await r.compileAsync(this.scene, this.camera);
    onProgress(0.9);
    // warm both sides (above / underwater) once so no program compiles mid-scroll
    this.renderSide(1, this.rtA);
    this.renderSide(-1, this.rtB);
    this.ready = true;
    onProgress(1);
  }

  setProgress(p: number) {
    this.target = clamp01(p);
  }

  setPointer(x: number, y: number) {
    this.mouse.x = x;
    this.mouse.y = y;
  }

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.w = w;
    this.h = h;
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(w, h, false);
    const s = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.rtA.setSize(s.x, s.y);
    this.rtB.setSize(s.x, s.y);
    this.post?.setSize(s.x, s.y);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    const scale = s.y / (2 * Math.tan((this.camera.fov * DEG) / 2));
    if (this.snow) this.snow.uniforms.uScale.value = scale;
    if (this.bubbles) this.bubbles.uniforms.uScale.value = scale;
  }

  /** scene state for the current progress */
  private apply(dt: number) {
    const f = sample(this.p, this.frame);
    const t = this.time;
    const calm = this.calm;

    // ---- camera: along the path, a little cursor parallax, lens shift for the copy layout
    this.mouse.sx = damp(this.mouse.sx, this.mouse.x, 2.4, dt);
    this.mouse.sy = damp(this.mouse.sy, this.mouse.y, 2.4, dt);
    const cam = this.camera;
    cam.position.set(f.cx, f.cy, f.cz);
    // gentle flight sway above water, slow drift below
    const sway = Math.sin(t * 0.31) * 0.6 + Math.sin(t * 0.17) * 0.4;
    if (f.cy > 3) cam.position.y += sway * Math.min(1, f.cy / 200) * 1.5 * calm;
    this.look.set(f.tx, f.ty, f.tz);
    cam.up.set(0, 1, 0);
    cam.lookAt(this.look);
    cam.updateMatrixWorld();
    // parallax: rotate the view a touch toward the pointer
    const yaw = -this.mouse.sx * 1.6 * DEG * calm;
    const pitch = this.mouse.sy * 1.1 * DEG * calm;
    cam.rotateY(yaw);
    cam.rotateX(pitch);
    // bank slightly while flying
    if (f.cy > 200) cam.rotateZ(Math.sin(t * 0.23) * 0.8 * DEG * calm);
    // the water right in front of the lens must not be clipped while crossing the surface
    // (the higher the eye, the farther the near plane can sit: much finer depth at the shoreline)
    cam.near = Math.abs(cam.position.y) < 3 ? 0.08 : Math.min(12, Math.max(1, cam.position.y * 0.03));
    const aspect = this.w / this.h;
    // narrow (portrait) screens: open the lens so the jet and the submarine stay in frame
    const widen = aspect < 1 ? Math.min(1.75, Math.pow(1 / aspect, 0.75)) : 1;
    cam.fov = (2 * Math.atan(Math.tan((f.fov * DEG) / 2) * widen)) / DEG;
    const offX = aspect > 1.1 ? f.shiftX * this.w : 0;
    const offY = aspect < 0.9 ? this.h * 0.16 : 0;
    cam.setViewOffset(this.w, this.h, offX, offY, this.w, this.h);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();

    const camY = cam.position.y;
    this.altitude = camY;
    this.submerged = smoothstep(0.5, -0.5, camY);
    U.uCam.value.copy(cam.position);
    U.uTime.value = t;
    MU.uTime.value = t;

    // ---- sun + sky
    this.sky.position.copy(cam.position);
    this.water.follow(cam.position);

    // ---- clouds drift past (the flight illusion), sorted a few times per second
    this.clouds.setDrift(t * 38 * calm);
    this.sortT += dt;
    if (this.sortT > 0.12 || dt === 0) {
      this.sortT = 0;
      this.clouds.sort(cam.position);
    }

    // ---- the jet, held in camera space
    this.jet.visible = f.jet > 0.002;
    if (this.jet.visible) {
      const bob = Math.sin(t * 0.9) * 0.35 * calm;
      const narrow = this.w / this.h < 1;
      this.tmpV.set(f.jx * (narrow ? 0.12 : 1) + Math.sin(t * 0.37) * 0.6 * calm, f.jy + bob + (narrow ? 2 : 0), f.jz * (narrow ? 1.25 : 1));
      // camera basis without the parallax (so the jet does not swim with the pointer)
      const base = this.tmpQ.setFromRotationMatrix(new THREE.Matrix4().lookAt(new THREE.Vector3(f.cx, f.cy, f.cz), this.look, new THREE.Vector3(0, 1, 0)));
      this.jet.position.copy(this.tmpV.applyQuaternion(base).add(new THREE.Vector3(f.cx, f.cy, f.cz)));
      this.jet.quaternion.copy(base);
      this.jet.rotateX(f.jPitch);
      this.jet.rotateZ(f.jRoll + Math.sin(t * 0.6) * 0.04 * calm);
    }

    // ---- destroyer: three-quarter bow view off the flight line, steaming slowly
    const along = (f.ship - 0.6) * 90 + Math.sin(t * 0.05) * 12;
    const sx = SHIP.x * (this.w < this.h ? 0.3 : 1) + SHIP.dx * along; // portrait: nearer the flight line
    const sz = SHIP.z + SHIP.dz * along;
    this.ship.position.set(sx, Math.sin(t * 0.5) * 0.25, sz);
    this.ship.rotation.set(0, Math.atan2(-SHIP.dz, SHIP.dx), 0);
    this.ship.rotateX(Math.sin(t * 0.43) * 0.008);
    this.water.uniforms.uShip.value.set(sx, sz, SHIP.dx, SHIP.dz);
    this.water.uniforms.uShipOn.value = 1;
    this.city.update(dt);

    // ---- submarine: slow bob, spinning screw
    this.sub.position.set(SUB_POS.x, SUB_POS.y + Math.sin(t * 0.25) * 0.6, SUB_POS.z);
    this.sub.rotation.set(Math.sin(t * 0.21) * 0.012, SUB_YAW, Math.sin(t * 0.17) * 0.01);
    this.prop.rotation.x = t * 2.2;
    this.bubbles.uniforms.uTime.value = t;
    this.shafts.uniforms.uTime.value = t;
    this.shafts.face(cam.position);
    this.snow.uniforms.uTime.value = t;
    this.snow.uniforms.uCam.value.copy(cam.position);
    return f;
  }

  /** set everything that differs between the above-water and the underwater render */
  private setSide(side: 1 | -1) {
    const camY = U.uCam.value.y;
    U.uSide.value = side;
    this.water.uniforms.uSide.value = side;
    if (side > 0) {
      // in the cloud deck the world whites out
      const inDeck = smoothstep(DECK.base - 80, DECK.base + 120, camY) * (1 - smoothstep(DECK.top - 40, DECK.top + 160, camY));
      const k = inDeck;
      this.fog.color.copy(this.cHazeAbove).lerp(this.cCloud, k);
      this.fog.density = 0.000095 + k * 0.001;
      U.uSkyFog.value = k * 0.7;
      U.uFogCol.value.copy(this.fog.color);
      this.sky.visible = true;
      this.terrain.mesh.visible = true;
      this.city.group.visible = true;
      this.clouds.mesh.visible = camY > 300;
      this.jet.visible = this.frame.jet > 0.002;
      this.ship.visible = true;
      this.sub.visible = false;
      this.shafts.group.visible = false;
      this.snow.points.visible = false;
      this.sun.intensity = 3.2;
      this.hemi.intensity = 0.85;
      MU.uCausticK.value = 1;
    } else {
      const deep = smoothstep(-2, -55, camY);
      this.fog.color.copy(this.cUnderShallow).lerp(this.cUnderDeep, deep);
      this.fog.density = 0.0037;
      U.uSkyFog.value = 0;
      this.sky.visible = false;
      this.city.group.visible = false; // nothing of the town shows from under water
      this.clouds.mesh.visible = false;
      this.jet.visible = false;
      this.ship.visible = false;
      this.sub.visible = true;
      this.shafts.group.visible = true;
      this.snow.points.visible = true;
      this.sun.intensity = 4.2;
      this.hemi.intensity = 2.4;
      MU.uCausticK.value = 1;
    }
  }

  private renderSide(side: 1 | -1, rt: THREE.WebGLRenderTarget) {
    const cam = this.camera;
    const y = cam.position.y;
    // keep the eye on its own side of the plane for this pass
    cam.position.y = side > 0 ? Math.max(y, 0.06) : Math.min(y, -0.06);
    cam.updateMatrixWorld();
    U.uCam.value.copy(cam.position);
    this.setSide(side);
    const r = this.renderer;
    r.setRenderTarget(rt);
    r.setClearColor(this.fog.color, 1); // anything beyond the geometry is pure fog
    r.clear(true, true, false);
    r.render(this.scene, cam);
    cam.position.y = y;
    cam.updateMatrixWorld();
    U.uCam.value.copy(cam.position);
  }

  /**
   * Redraw the part of the frame right of `from` (0..1 of the width) as a wireframe of the terrain and the town:
   * a dark solid fill first so hidden lines stay hidden, then the triangle edges, then a bright divider.
   */
  private renderWire(rt: THREE.WebGLRenderTarget, from: number) {
    const r = this.renderer;
    const x = Math.round(rt.width * from);
    const others = [this.sky, this.water.mesh, this.clouds.mesh, this.jet, this.ship, this.terrain.rocks];
    const was = others.map((o) => o.visible);
    for (const o of others) o.visible = false;
    this.city.showPlants(false);
    const fogColor = this.fog.color.clone();
    this.fog.color.copy(this.wireBack);

    rt.scissorTest = true;
    rt.scissor.set(x, 0, rt.width - x, rt.height);
    r.setRenderTarget(rt);
    r.setClearColor(this.wireBack, 1);
    r.clear(true, true, false);
    r.autoClear = false; // the three passes below stack on each other
    this.scene.overrideMaterial = this.wireFill;
    r.render(this.scene, this.camera);
    this.city.group.visible = false;
    this.scene.overrideMaterial = this.wireLand;
    r.render(this.scene, this.camera);
    this.city.group.visible = true;
    this.terrain.mesh.visible = false;
    this.scene.overrideMaterial = this.wireTown;
    r.render(this.scene, this.camera);
    this.terrain.mesh.visible = true;
    this.scene.overrideMaterial = null;
    r.autoClear = true;

    rt.scissor.set(x - Math.max(1, Math.round(rt.width / 900)), 0, Math.max(2, Math.round(rt.width / 700)), rt.height);
    r.setRenderTarget(rt);
    r.setClearColor(this.wireEdge, 1);
    r.clear(true, false, false);
    rt.scissorTest = false;

    others.forEach((o, i) => (o.visible = was[i]));
    this.city.showPlants(true);
    this.fog.color.copy(fogColor);
  }

  private renderFrame(dt: number) {
    dt = Math.min(dt, 0.1);
    this.time += dt;
    if (this.ready) this.wake = Math.min(1, this.wake + dt / 1.6);
    this.p = damp(this.p, this.target, 5.5, dt);
    if (Math.abs(this.p - this.target) < 1e-5) this.p = this.target;
    this.apply(dt);

    const camY = this.camera.position.y;
    const pc = this.post.compose.uniforms;
    const dual = Math.abs(camY) < 1.4;
    if (dual) {
      this.renderSide(1, this.rtA);
      this.renderSide(-1, this.rtB);
      pc.uDual.value = 1;
    } else {
      this.renderSide(camY >= 0 ? 1 : -1, this.rtA);
      if (this.frame.wire > 0.002) this.renderWire(this.rtA, 1 - (this.w < this.h ? 0.5 : 0.48) * this.frame.wire);
      pc.uDual.value = 0;
    }
    pc.uUnder.value = camY < 0 ? 1 : 0;
    pc.uTime.value = this.time;
    pc.uCam.value.copy(this.camera.position);
    this.viewProj.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
    pc.uInvVP.value.copy(this.viewProj).invert();
    const pf = this.post.final.uniforms;
    pf.uTime.value = this.time;
    pf.uFade.value = smoothstep(0, 1, this.wake);
    pf.uUnder.value = this.submerged;
    pf.uExposure.value = camY < 0 ? 1.45 : 1.18;
    this.post.render(this.renderer, this.rtA.texture, dual ? this.rtB.texture : this.rtA.texture);
  }

  /**
   * Step the quality down while the machine cannot hold ~48 fps (never back up, to avoid oscillating):
   * first resolution, then anti-aliasing, then vegetation and the shadows.
   */
  private adapt(dt: number) {
    if (dt > 0.25 || this.wake < 1) return; // tab switches and the fade-in don't count
    this.slow += dt;
    if (++this.frames < 40) return;
    const average = this.slow / this.frames;
    this.frames = 0;
    this.slow = 0;
    if (average < 1 / 48 || this.level >= 4) return;
    this.level += average > 1 / 28 && this.level < 2 ? 2 : 1;
    if (this.level >= 1) this.dpr = Math.min(this.dpr, 1);
    if (this.level >= 2) {
      this.dpr = Math.min(this.dpr, 0.85);
      for (const rt of [this.rtA, this.rtB]) {
        rt.samples = 0;
        rt.dispose();
      }
    }
    if (this.level >= 3) {
      this.dpr = Math.min(this.dpr, 0.72);
      this.city.lowDetail();
      this.renderer.shadowMap.needsUpdate = true;
    }
    if (this.level >= 4) this.dpr = 0.6;
    this.resize();
  }

  tick(now: number) {
    const dt = this.last ? (now - this.last) / 1000 : 1 / 60;
    this.last = now;
    this.renderFrame(dt);
    this.adapt(dt);
  }

  dispose() {
    this.rtA.dispose();
    this.rtB.dispose();
    this.post?.dispose();
    this.renderer.dispose();
  }
}
