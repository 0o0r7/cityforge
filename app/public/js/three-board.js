// Three.js board visualization. This module is deliberately presentation-only:
// it consumes canonical tiles and public room snapshots, and never decides moves.

const SPACING = 1.5;
const TILE_SURFACE_Y = 0.447;
const SEAT_COLORS = ['#ff9f45', '#79c0ff', '#7dd3a0', '#c9a2ff'];
const KIND_COLORS = {
  start: '#ff7950',
  property: '#79d4df',
  tax: '#ff7d89',
  rest: '#98e7bd',
  jail: '#c9a2ff',
};

/** Map the canonical 5×5 perimeter into a 3D square ring. */
export function tileWorldPosition(index) {
  if (!Number.isInteger(index) || index < 0 || index > 15) throw new RangeError('tile index must be 0–15');
  if (index < 5) return { x: -3 + index * SPACING, z: 3 };
  if (index < 9) return { x: 3, z: 3 - (index - 4) * SPACING };
  if (index < 13) return { x: 3 - (index - 8) * SPACING, z: -3 };
  return { x: -3, z: -3 + (index - 12) * SPACING };
}

export async function mountThreeBoard(root, tiles, options = {}) {
  try {
    const THREE = await import('../vendor/three.module.js');
    return new ThreeBoard(THREE, root, tiles, options);
  } catch (error) {
    console.warn('Forge Fair 3D board unavailable; retaining the accessible board view.', error);
    return null;
  }
}

export class ThreeBoard {
  constructor(THREE, root, tiles, { onSelect = () => {}, onContextLost = () => {}, onContextRestored = () => {} } = {}) {
    this.THREE = THREE;
    this.root = root;
    this.tiles = tiles;
    this.onSelect = onSelect;
    this.onContextLost = onContextLost;
    this.onContextRestored = onContextRestored;
    this.contextLost = false;
    this.disposed = false;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#0b1217');
    this.scene.fog = new THREE.Fog('#0b1217', 14, 25);
    this.target = new THREE.Vector3(0, 0.05, 0);
    this.yaw = Math.PI / 4;
    this.polar = 0.82;
    this.radius = 15;
    this.pawns = new Map();
    this.tileMeshes = [];
    this.tileGroups = [];
    this.lastFrameTime = 0;
    this.elapsedTime = 0;
    this.lastDiceKey = '';
    this.drag = null;
    this.reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

    const mobile = window.matchMedia?.('(max-width: 640px)').matches ?? false;
    this.renderer = new THREE.WebGLRenderer({
      alpha: false,
      antialias: !mobile,
      powerPreference: 'low-power',
      stencil: false,
      depth: true,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.25 : 1.6));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.3;
    this.renderer.domElement.className = 'world-board-canvas';
    this.renderer.domElement.setAttribute('aria-hidden', 'true');
    root.replaceChildren(this.renderer.domElement);
    this.onWebGLContextLost = (event) => {
      event.preventDefault();
      if (this.contextLost || this.disposed) return;
      this.contextLost = true;
      this.renderer.setAnimationLoop(null);
      this.onContextLost();
    };
    this.onWebGLContextRestored = () => {
      if (!this.contextLost || this.disposed) return;
      this.contextLost = false;
      this.lastFrameTime = 0;
      this.resize();
      this.setRenderState();
      this.onContextRestored();
    };
    this.renderer.domElement.addEventListener('webglcontextlost', this.onWebGLContextLost, false);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.onWebGLContextRestored, false);

    this.camera = new THREE.OrthographicCamera(-6, 6, 6, -6, 0.1, 60);
    this.setCamera();
    this.addLights();
    this.world = new THREE.Group();
    this.scene.add(this.world);
    this.addNightGround();
    this.addPlatform();
    this.addDistrict();
    this.addCity();
    this.addDice();
    this.addSkyline();
    this.resize();

    this.onPointerDown = (event) => this.pointerDown(event);
    this.onPointerMove = (event) => this.pointerMove(event);
    this.onPointerUp = (event) => this.pointerUp(event);
    root.addEventListener('pointerdown', this.onPointerDown);
    root.addEventListener('pointermove', this.onPointerMove);
    root.addEventListener('pointerup', this.onPointerUp);
    root.addEventListener('pointercancel', this.onPointerUp);
    this.onKeydown = (event) => this.keydown(event);
    root.addEventListener('keydown', this.onKeydown);

    this.resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => this.resize()) : null;
    this.resizeObserver?.observe(root);
    this.onWindowResize = () => this.resize();
    window.addEventListener('resize', this.onWindowResize, { passive: true });
    this.onVisibilityChange = () => this.setRenderState();
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    this.intersectionObserver = typeof IntersectionObserver !== 'undefined'
      ? new IntersectionObserver((entries) => {
          this.intersecting = entries.some((entry) => entry.isIntersecting);
          this.setRenderState();
        }, { threshold: 0.01 })
      : null;
    this.intersecting = true;
    this.intersectionObserver?.observe(root);
    this.setRenderState();
  }

  addLights() {
    const THREE = this.THREE;
    this.scene.add(new THREE.HemisphereLight(0xa9d8dd, 0x17100e, 2.1));
    const key = new THREE.DirectionalLight(0xffd7ab, 3.1);
    key.position.set(5, 10, 7);
    this.scene.add(key);
    const cool = new THREE.DirectionalLight(0x63d5ed, 1.8);
    cool.position.set(-7, 5, -4);
    this.scene.add(cool);
    this.coreLight = new THREE.PointLight(0xff7a47, 13, 8, 2);
    this.coreLight.position.set(0, 1.5, 0);
    this.scene.add(this.coreLight);
  }

  addNightGround() {
    const THREE = this.THREE;
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(30, 30),
      new THREE.MeshStandardMaterial({ color: '#0c151a', roughness: 0.86, metalness: 0.12 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.52;
    this.world.add(floor);

    const gridMaterial = new THREE.LineBasicMaterial({ color: '#25404a', transparent: true, opacity: 0.32 });
    const gridPoints = [];
    for (let line = -12; line <= 12; line += 1.5) {
      gridPoints.push(new THREE.Vector3(line, -0.505, -12), new THREE.Vector3(line, -0.505, 12));
      gridPoints.push(new THREE.Vector3(-12, -0.505, line), new THREE.Vector3(12, -0.505, line));
    }
    const gridGeometry = new THREE.BufferGeometry().setFromPoints(gridPoints);
    this.world.add(new THREE.LineSegments(gridGeometry, gridMaterial));
  }

  addPlatform() {
    const THREE = this.THREE;
    const base = new THREE.Mesh(
      new THREE.BoxGeometry(8.35, 0.56, 8.35),
      new THREE.MeshStandardMaterial({ color: '#17242a', roughness: 0.39, metalness: 0.76 }),
    );
    base.position.y = -0.22;
    this.world.add(base);

    const edge = new THREE.Mesh(
      new THREE.BoxGeometry(8.5, 0.07, 8.5),
      new THREE.MeshStandardMaterial({ color: '#23363d', roughness: 0.34, metalness: 0.8, emissive: '#071216', emissiveIntensity: 0.45 }),
    );
    edge.position.y = -0.485;
    this.world.add(edge);

    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(8.07, 0.12, 8.07),
      new THREE.MeshStandardMaterial({ color: '#111c20', roughness: 0.7, metalness: 0.24 }),
    );
    deck.position.y = 0.1;
    this.world.add(deck);

    const railMaterial = new THREE.MeshStandardMaterial({ color: '#35515a', emissive: '#16404a', emissiveIntensity: 0.42, metalness: 0.76, roughness: 0.32 });
    for (const [x, z, sx, sz] of [
      [0, -3.93, 7.65, 0.045], [0, 3.93, 7.65, 0.045], [-3.93, 0, 0.045, 7.65], [3.93, 0, 0.045, 7.65],
    ]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(sx, 0.035, sz), railMaterial);
      rail.position.set(x, 0.176, z);
      this.world.add(rail);
    }

    const street = new THREE.Mesh(
      new THREE.BoxGeometry(4.24, 0.025, 4.24),
      new THREE.MeshStandardMaterial({ color: '#18252a', roughness: 0.66, metalness: 0.18 }),
    );
    street.position.y = 0.18;
    this.world.add(street);

    const laneMaterial = new THREE.MeshBasicMaterial({ color: '#d19658', transparent: true, opacity: 0.34 });
    for (const [x, z, sx, sz] of [
      [0, -2.04, 3.94, 0.025], [0, 2.04, 3.94, 0.025], [-2.04, 0, 0.025, 3.94], [2.04, 0, 0.025, 3.94],
    ]) {
      const line = new THREE.Mesh(new THREE.BoxGeometry(sx, 0.012, sz), laneMaterial);
      line.position.set(x, 0.199, z);
      this.world.add(line);
    }
  }

  addDistrict() {
    const THREE = this.THREE;
    this.tileById = new Map(this.tiles.map((tile) => [tile.id, tile]));
    this.ownerRings = new Map();
    this.pendingRings = new Map();
    this.selectedRing = null;
    const plateShape = roundedShape(1.34, 1.34, 0.14, THREE);
    const plateGeometry = new THREE.ExtrudeGeometry(plateShape, {
      depth: 0.2,
      bevelEnabled: true,
      bevelSegments: 2,
      bevelSize: 0.035,
      bevelThickness: 0.035,
      curveSegments: 3,
    });
    plateGeometry.rotateX(-Math.PI / 2);
    const labelGeometry = new THREE.PlaneGeometry(1.02, 0.58);
    labelGeometry.rotateX(-Math.PI / 2);
    const ownerGeometry = new THREE.RingGeometry(0.62, 0.68, 32);
    ownerGeometry.rotateX(-Math.PI / 2);
    const highlightGeometry = new THREE.RingGeometry(0.7, 0.75, 36);
    highlightGeometry.rotateX(-Math.PI / 2);
    this.hitTargets = [];

    this.tiles.forEach((tile, index) => {
      const { x, z } = tileWorldPosition(index);
      const kindColor = KIND_COLORS[tile.kind] || KIND_COLORS.property;
      const group = new THREE.Group();
      group.position.set(x, 0.2, z);
      group.userData.tile = tile;

      const plateMaterial = new THREE.MeshStandardMaterial({
        color: tile.kind === 'property' ? '#17262c' : '#1b262d',
        roughness: 0.38,
        metalness: 0.46,
        emissive: kindColor,
        emissiveIntensity: tile.kind === 'property' ? 0.035 : 0.065,
      });
      const plate = new THREE.Mesh(plateGeometry, plateMaterial);
      plate.position.y = 0.012;
      plate.userData.tileId = tile.id;
      group.add(plate);
      this.hitTargets.push(plate);

      const topY = TILE_SURFACE_Y - group.position.y;
      const stripe = new THREE.Mesh(
        new THREE.BoxGeometry(0.09, 0.026, 1.12),
        new THREE.MeshStandardMaterial({ color: kindColor, emissive: kindColor, emissiveIntensity: 0.5, roughness: 0.34 }),
      );
      stripe.position.set(0, topY, 0.02);
      group.add(stripe);

      const labelTexture = makeTileTexture(tile, kindColor, THREE);
      const label = new THREE.Mesh(
        labelGeometry,
        new THREE.MeshBasicMaterial({ map: labelTexture, transparent: true, depthWrite: false, toneMapped: false }),
      );
      label.position.set(0, topY + 0.008, -0.18);
      group.add(label);

      const ownerRing = new THREE.Mesh(
        ownerGeometry,
        new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.88, side: THREE.DoubleSide, toneMapped: false }),
      );
      ownerRing.position.y = topY + 0.018;
      ownerRing.visible = false;
      group.add(ownerRing);
      this.ownerRings.set(tile.id, ownerRing);

      const pendingRing = new THREE.Mesh(
        highlightGeometry,
        new THREE.MeshBasicMaterial({ color: '#f3ca69', transparent: true, opacity: 0.95, side: THREE.DoubleSide, toneMapped: false }),
      );
      pendingRing.position.y = topY + 0.023;
      pendingRing.visible = false;
      group.add(pendingRing);
      this.pendingRings.set(tile.id, pendingRing);

      if (tile.kind === 'property') this.addPropertyBuild(tile, group, topY, kindColor);
      else this.addSpecialBuild(tile, group, topY, kindColor);

      this.world.add(group);
      this.tileGroups.push(group);
    });

    const selection = new THREE.Mesh(
      highlightGeometry,
      new THREE.MeshBasicMaterial({ color: '#7bd8e7', transparent: true, opacity: 0.95, side: THREE.DoubleSide, toneMapped: false }),
    );
    selection.position.y = TILE_SURFACE_Y + 0.04;
    selection.visible = false;
    this.world.add(selection);
    this.selectedRing = selection;
  }

  addPropertyBuild(tile, group, topY, kindColor) {
    const THREE = this.THREE;
    const outward = tileWorldPosition(tile.id);
    const length = Math.hypot(outward.x, outward.z) || 1;
    const ox = outward.x / length;
    const oz = outward.z / length;
    const x = ox * 0.36;
    const z = oz * 0.36;
    const tierTwo = tile.tier === 2;
    const baseMat = new THREE.MeshStandardMaterial({ color: tierTwo ? '#354e55' : '#294148', roughness: 0.44, metalness: 0.42 });
    const glassMat = new THREE.MeshStandardMaterial({ color: kindColor, emissive: kindColor, emissiveIntensity: 0.26, roughness: 0.3, metalness: 0.24 });
    const building = new THREE.Mesh(
      new THREE.BoxGeometry(tierTwo ? 0.34 : 0.3, tierTwo ? 0.43 : 0.28, tierTwo ? 0.3 : 0.34),
      baseMat,
    );
    building.position.set(x, topY + (tierTwo ? 0.23 : 0.155), z);
    group.add(building);

    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(tierTwo ? 0.38 : 0.34, 0.045, tierTwo ? 0.34 : 0.38),
      glassMat,
    );
    roof.position.set(x, building.position.y + (tierTwo ? 0.23 : 0.15), z);
    group.add(roof);

    if (tierTwo) {
      const beacon = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.18, 5), glassMat);
      beacon.position.set(x, roof.position.y + 0.105, z);
      group.add(beacon);
    }
  }

  addSpecialBuild(tile, group, topY, kindColor) {
    const THREE = this.THREE;
    const n = tileWorldPosition(tile.id);
    const length = Math.hypot(n.x, n.z) || 1;
    const x = (n.x / length) * 0.36;
    const z = (n.z / length) * 0.36;
    const metal = new THREE.MeshStandardMaterial({ color: '#3b4548', roughness: 0.36, metalness: 0.68, emissive: kindColor, emissiveIntensity: 0.12 });
    const glow = new THREE.MeshStandardMaterial({ color: kindColor, emissive: kindColor, emissiveIntensity: 0.72, roughness: 0.25, metalness: 0.22 });

    if (tile.kind === 'start') {
      for (const side of [-1, 1]) {
        const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.07, 0.43, 8), metal);
        pillar.position.set(x + side * 0.16, topY + 0.23, z);
        group.add(pillar);
      }
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.075, 0.12), glow);
      lintel.position.set(x, topY + 0.45, z);
      group.add(lintel);
      const archLight = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.024, 5, 14, Math.PI), glow);
      archLight.rotation.z = Math.PI;
      archLight.position.set(x, topY + 0.42, z + 0.03);
      group.add(archLight);
    } else if (tile.kind === 'tax') {
      for (let stack = 0; stack < 3; stack += 1) {
        const coin = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.065, 12), glow);
        coin.position.set(x + (stack - 1) * 0.12, topY + 0.08 + (stack % 2) * 0.03, z);
        coin.rotation.z = (stack - 1) * 0.12;
        group.add(coin);
      }
      const marker = new THREE.Mesh(new THREE.OctahedronGeometry(0.08), metal);
      marker.position.set(x, topY + 0.22, z);
      group.add(marker);
    } else if (tile.kind === 'rest') {
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 0.22, 7), metal);
      trunk.position.set(x, topY + 0.12, z);
      group.add(trunk);
      const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(0.18, 0), glow);
      crown.position.set(x, topY + 0.33, z);
      group.add(crown);
      const bench = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.045, 0.09), metal);
      bench.position.set(x - 0.16, topY + 0.06, z + 0.16);
      group.add(bench);
    } else if (tile.kind === 'jail') {
      const floor = new THREE.Mesh(new THREE.BoxGeometry(0.37, 0.055, 0.32), metal);
      floor.position.set(x, topY + 0.055, z);
      group.add(floor);
      for (let bar = 0; bar < 4; bar += 1) {
        const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.3, 6), glow);
        rod.position.set(x - 0.14 + bar * 0.095, topY + 0.22, z);
        group.add(rod);
      }
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(0.39, 0.045, 0.08), metal);
      lintel.position.set(x, topY + 0.38, z);
      group.add(lintel);
    }
  }

  addCity() {
    const THREE = this.THREE;
    const foundation = new THREE.Mesh(
      new THREE.CylinderGeometry(0.93, 1.02, 0.12, 12),
      new THREE.MeshStandardMaterial({ color: '#21343a', metalness: 0.7, roughness: 0.34, emissive: '#154551', emissiveIntensity: 0.4 }),
    );
    foundation.position.y = 0.31;
    this.world.add(foundation);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.91, 0.024, 5, 48),
      new THREE.MeshStandardMaterial({ color: '#7bd8e7', emissive: '#36a9bb', emissiveIntensity: 1.25, metalness: 0.5, roughness: 0.23 }),
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.4;
    this.world.add(ring);
    this.cityRing = ring;

    const coreFoot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.49, 0.57, 0.16, 8),
      new THREE.MeshStandardMaterial({ color: '#35464a', metalness: 0.78, roughness: 0.3, emissive: '#7a321c', emissiveIntensity: 0.5 }),
    );
    coreFoot.position.y = 0.43;
    this.world.add(coreFoot);

    const core = new THREE.Mesh(
      new THREE.CylinderGeometry(0.31, 0.45, 0.75, 7, 1, false),
      new THREE.MeshStandardMaterial({ color: '#7c4931', metalness: 0.65, roughness: 0.27, emissive: '#ff7041', emissiveIntensity: 0.82 }),
    );
    core.position.y = 0.86;
    this.world.add(core);
    this.core = core;

    const crown = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.2, 0),
      new THREE.MeshStandardMaterial({ color: '#ffd29d', emissive: '#ff8747', emissiveIntensity: 1.7, metalness: 0.25, roughness: 0.2 }),
    );
    crown.position.y = 1.35;
    this.world.add(crown);
    this.crown = crown;

    const buildingGeometry = new THREE.BoxGeometry(0.63, 1, 0.55);
    const windowGeometry = new THREE.BoxGeometry(0.09, 0.07, 0.025);
    const roofGeometry = new THREE.BoxGeometry(0.7, 0.07, 0.62);
    const cityColors = ['#263c43', '#2f4144', '#27353f', '#334548'];
    const windowMaterial = new THREE.MeshStandardMaterial({ color: '#ffcf86', emissive: '#ffad58', emissiveIntensity: 1.05, roughness: 0.24 });
    const buildingPositions = [
      [-1.35, -1.26, 0.75], [1.34, -1.26, 0.98], [-1.34, 1.26, 0.62], [1.34, 1.26, 0.84],
    ];
    buildingPositions.forEach(([x, z, height], index) => {
      const material = new THREE.MeshStandardMaterial({ color: cityColors[index], roughness: 0.49, metalness: 0.42 });
      const tower = new THREE.Mesh(buildingGeometry, material);
      tower.scale.y = height;
      tower.position.set(x, 0.22 + height / 2, z);
      this.world.add(tower);
      const roof = new THREE.Mesh(roofGeometry, new THREE.MeshStandardMaterial({ color: '#52666a', metalness: 0.76, roughness: 0.3, emissive: '#153039', emissiveIntensity: 0.38 }));
      roof.position.set(x, 0.22 + height + 0.035, z);
      this.world.add(roof);
      for (let row = 0; row < 3; row += 1) {
        for (let column = 0; column < 2; column += 1) {
          const window = new THREE.Mesh(windowGeometry, windowMaterial);
          window.position.set(x - 0.14 + column * 0.28, 0.34 + row * 0.22, z + 0.288);
          this.world.add(window);
        }
      }
      const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.02, 0.16, 5), material);
      antenna.position.set(x, 0.34 + height, z - 0.15);
      this.world.add(antenna);
    });

    const markerMaterial = new THREE.MeshBasicMaterial({ color: '#7bd8e7', transparent: true, opacity: 0.66, toneMapped: false });
    for (let i = 0; i < 12; i += 1) {
      const angle = (i / 12) * Math.PI * 2;
      const marker = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.02, 0.1), markerMaterial);
      marker.position.set(Math.cos(angle) * 1.02, 0.255, Math.sin(angle) * 1.02);
      marker.rotation.y = -angle;
      this.world.add(marker);
    }
  }

  addDice() {
    const THREE = this.THREE;
    this.diceGroup = new THREE.Group();
    this.diceGroup.position.set(0.48, 0.62, 1.55);
    this.diceGroup.visible = false;
    this.world.add(this.diceGroup);
    this.dice = [0, 1].map((index) => {
      const valueMaps = [3, 4, 1, 6, 2, 5].map((value) => makeDieTexture(value, THREE));
      const materials = valueMaps.map((map) => new THREE.MeshStandardMaterial({ map, roughness: 0.25, metalness: 0.12, color: '#fffaf0' }));
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.31, 0.31), materials);
      mesh.position.x = index * 0.42;
      mesh.rotation.set(index ? 0.2 : 0.1, index * 0.6, index ? -0.3 : 0.15);
      mesh.target = new THREE.Quaternion();
      mesh.spin = 0;
      this.diceGroup.add(mesh);
      return mesh;
    });
  }

  addSkyline() {
    const THREE = this.THREE;
    const palette = ['#122126', '#16272b', '#18282d', '#1b2d31'];
    for (let i = 0; i < 24; i += 1) {
      const angle = (i / 24) * Math.PI * 2;
      const radius = 6.4 + (i % 4) * 0.22;
      const width = 0.38 + (i % 3) * 0.13;
      const height = 0.42 + ((i * 7) % 9) * 0.17;
      const depth = 0.4 + ((i * 5) % 3) * 0.12;
      const building = new THREE.Mesh(
        new THREE.BoxGeometry(width, height, depth),
        new THREE.MeshStandardMaterial({ color: palette[i % palette.length], roughness: 0.72, metalness: 0.2, emissive: '#102c34', emissiveIntensity: 0.18 }),
      );
      building.position.set(Math.cos(angle) * radius, -0.5 + height / 2, Math.sin(angle) * radius);
      building.rotation.y = -angle;
      this.world.add(building);
      if (i % 3 === 0) {
        const light = new THREE.Mesh(
          new THREE.BoxGeometry(0.08, 0.045, 0.035),
          new THREE.MeshBasicMaterial({ color: i % 2 ? '#ffac63' : '#67cbd7', toneMapped: false }),
        );
        light.position.set(building.position.x, building.position.y, building.position.z + depth / 2 + 0.012);
        this.world.add(light);
      }
    }
  }

  setCamera() {
    const sin = Math.sin(this.polar);
    this.camera.position.set(
      this.radius * sin * Math.sin(this.yaw),
      this.radius * Math.cos(this.polar),
      this.radius * sin * Math.cos(this.yaw),
    );
    this.camera.lookAt(this.target);
  }

  resize() {
    if (!this.renderer || !this.root) return;
    const width = Math.max(1, this.root.clientWidth);
    const height = Math.max(1, this.root.clientHeight);
    const aspect = width / height;
    const half = 6.25;
    this.camera.left = -half * Math.max(aspect, 0.82);
    this.camera.right = half * Math.max(aspect, 0.82);
    this.camera.top = half * Math.max(1 / aspect, 0.82);
    this.camera.bottom = -half * Math.max(1 / aspect, 0.82);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    this.renderOnce();
  }

  setRenderState() {
    if (!this.renderer) return;
    const shouldRun = !this.contextLost && !this.reducedMotion && this.intersecting && !document.hidden;
    this.renderer.setAnimationLoop(shouldRun ? (time) => this.animate(time) : null);
    this.renderOnce();
  }

  renderOnce() {
    if (!this.contextLost && !this.disposed && this.renderer && this.scene && this.camera) this.renderer.render(this.scene, this.camera);
  }

  animate(timestamp = performance.now()) {
    if (this.contextLost || this.disposed) return;
    const delta = this.lastFrameTime ? Math.min(0.05, (timestamp - this.lastFrameTime) / 1000) : 1 / 60;
    this.lastFrameTime = timestamp;
    this.elapsedTime += delta;
    const time = this.elapsedTime;
    if (this.cityRing) this.cityRing.rotation.y += delta * 0.12;
    if (this.core) this.core.rotation.y += delta * 0.15;
    if (this.crown) {
      this.crown.rotation.y += delta * 0.48;
      this.crown.position.y = 1.35 + Math.sin(time * 1.7) * 0.025;
    }
    if (this.coreLight) this.coreLight.intensity = 12.5 + Math.sin(time * 2.1) * 1.2;
    for (const pawn of this.pawns.values()) {
      pawn.group.position.lerp(pawn.target, 1 - Math.exp(-delta * 7));
      pawn.floatPivot.position.y = 0.018 + Math.sin(time * 2.2 + pawn.phase) * 0.025;
      pawn.group.rotation.y += delta * (pawn.active ? 0.45 : 0.1);
      pawn.halo.material.opacity = pawn.active ? 0.74 + Math.sin(time * 4) * 0.22 : 0.28;
    }
    this.advanceDice(delta);
    this.renderer.render(this.scene, this.camera);
  }

  advanceDice(delta) {
    if (!this.diceGroup?.visible) return;
    for (const die of this.dice) {
      if (die.spin > 0) {
        die.rotation.x += delta * 17;
        die.rotation.y += delta * 13;
        die.rotation.z += delta * 11;
        die.spin -= delta;
        if (die.spin <= 0) die.spin = -1;
      } else if (die.spin < 0) {
        die.quaternion.slerp(die.target, Math.min(1, delta * 8));
        if (die.quaternion.angleTo(die.target) < 0.015) {
          die.quaternion.copy(die.target);
          die.spin = 0;
        }
      }
    }
  }

  update(room, dice = null) {
    if (!room) return;
    const players = room.players || [];
    const ids = new Set(players.map((player) => player.id));
    for (const [id, pawn] of this.pawns) {
      if (!ids.has(id)) {
        this.world.remove(pawn.group);
        disposeGroup(pawn.group);
        this.pawns.delete(id);
      }
    }

    const activeIndex = room.pendingBuy?.playerId
      ? players.findIndex((player) => player.id === room.pendingBuy.playerId)
      : room.turn;
    players.forEach((player, index) => {
      if (player.out) {
        const old = this.pawns.get(player.id);
        if (old) old.group.visible = false;
        return;
      }
      let pawn = this.pawns.get(player.id);
      if (!pawn) {
        pawn = this.makePawn(index, player.name || `Seat ${index + 1}`);
        this.pawns.set(player.id, pawn);
        this.world.add(pawn.group);
      }
      const pos = tileWorldPosition(Math.max(0, Math.min(15, Number(player.pos) || 0)));
      const offset = [[-0.29, -0.29], [0.29, -0.29], [-0.29, 0.29], [0.29, 0.29]][index % 4];
      pawn.target.set(pos.x + offset[0], 0.42, pos.z + offset[1]);
      pawn.group.visible = true;
      pawn.active = index === activeIndex && room.status === 'active';
      pawn.halo.material.color.set(SEAT_COLORS[index % SEAT_COLORS.length]);
      pawn.halo.material.emissive?.set(SEAT_COLORS[index % SEAT_COLORS.length]);
      pawn.name = player.name || `Seat ${index + 1}`;
    });

    const owners = room.owners || {};
    for (const tile of this.tiles) {
      const ownerId = owners[tile.id] ?? owners[String(tile.id)];
      const ring = this.ownerRings.get(tile.id);
      if (ring) {
        const ownerIndex = ownerId ? players.findIndex((player) => player.id === ownerId) : -1;
        ring.visible = ownerIndex >= 0;
        if (ring.visible) {
          const color = SEAT_COLORS[ownerIndex % SEAT_COLORS.length];
          ring.material.color.set(color);
          ring.material.opacity = 0.88;
        }
      }
      const pending = this.pendingRings.get(tile.id);
      if (pending) pending.visible = room.pendingBuy?.tileId === tile.id;
    }

    const diceKey = Array.isArray(dice) && dice.length === 2 ? dice.join(':') : '';
    if (diceKey) {
      this.diceGroup.visible = true;
      if (diceKey !== this.lastDiceKey) {
        this.lastDiceKey = diceKey;
        dice.forEach((value, index) => {
          const die = this.dice[index];
          die.target.copy(dieQuaternion(value, this.THREE));
          die.spin = this.reducedMotion ? 0 : 0.54 + index * 0.08;
          if (this.reducedMotion) die.quaternion.copy(die.target);
        });
      }
    }
    this.renderOnce();
  }

  makePawn(index, name) {
    const THREE = this.THREE;
    const color = SEAT_COLORS[index % SEAT_COLORS.length];
    const group = new THREE.Group();
    const floatPivot = new THREE.Group();
    group.add(floatPivot);
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(0.135, 0.18, 0.07, 18),
      new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.43, metalness: 0.52, roughness: 0.28 }),
    );
    base.position.y = 0.055;
    floatPivot.add(base);
    const stem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.1, 0.2, 8),
      new THREE.MeshStandardMaterial({ color: '#d7e4df', metalness: 0.76, roughness: 0.24, emissive: color, emissiveIntensity: 0.17 }),
    );
    stem.position.y = 0.18;
    floatPivot.add(stem);
    const head = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.095, 1),
      new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.64, metalness: 0.25, roughness: 0.22 }),
    );
    head.position.y = 0.33;
    floatPivot.add(head);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.1, 7), new THREE.MeshStandardMaterial({ color: '#f5e7c8', metalness: 0.78, roughness: 0.24 }));
    cap.position.y = 0.42;
    floatPivot.add(cap);
    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(0.2, 0.018, 5, 24),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.5, toneMapped: false }),
    );
    halo.rotation.x = Math.PI / 2;
    halo.position.y = 0.045;
    group.add(halo);
    return { group, floatPivot, halo, target: new THREE.Vector3(0, 0.42, 0), active: false, phase: index * 1.7, name };
  }

  pointerDown(event) {
    if (event.target.closest?.('button, a, input, [data-no-orbit]')) return;
    if (event.button !== undefined && event.button !== 0) return;
    this.drag = { x: event.clientX, y: event.clientY, lastX: event.clientX, lastY: event.clientY, moved: 0 };
    this.root.setPointerCapture?.(event.pointerId);
  }

  pointerMove(event) {
    if (!this.drag) return;
    const dx = event.clientX - this.drag.lastX;
    const dy = event.clientY - this.drag.lastY;
    this.drag.moved += Math.abs(dx) + Math.abs(dy);
    this.drag.lastX = event.clientX;
    this.drag.lastY = event.clientY;
    this.yaw += dx * 0.008;
    this.polar = Math.max(0.48, Math.min(1.12, this.polar + dy * 0.006));
    this.setCamera();
    this.renderOnce();
  }

  pointerUp(event) {
    if (!this.drag) return;
    const moved = this.drag.moved;
    this.drag = null;
    if (moved < 8) this.selectAt(event.clientX, event.clientY);
  }

  selectAt(clientX, clientY) {
    const rect = this.root.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const pointer = new this.THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    const raycaster = new this.THREE.Raycaster();
    raycaster.setFromCamera(pointer, this.camera);
    const hit = raycaster.intersectObjects(this.hitTargets, false)[0];
    if (!hit) return;
    const tile = this.tileById.get(hit.object.userData.tileId);
    if (!tile) return;
    const position = tileWorldPosition(tile.id);
    this.selectedRing.position.set(position.x, TILE_SURFACE_Y + 0.045, position.z);
    this.selectedRing.visible = true;
    this.onSelect(tile);
    this.renderOnce();
  }

  keydown(event) {
    if (event.target !== this.root) return;
    if (event.key === 'ArrowLeft') this.yaw -= 0.12;
    else if (event.key === 'ArrowRight') this.yaw += 0.12;
    else if (event.key === 'ArrowUp') this.polar = Math.max(0.48, this.polar - 0.08);
    else if (event.key === 'ArrowDown') this.polar = Math.min(1.12, this.polar + 0.08);
    else return;
    event.preventDefault();
    this.setCamera();
    this.renderOnce();
  }

  rotate(direction) {
    this.yaw += direction * 0.22;
    this.setCamera();
    this.renderOnce();
  }

  resetCamera() {
    this.yaw = Math.PI / 4;
    this.polar = 0.82;
    this.setCamera();
    this.renderOnce();
  }

  dispose() {
    this.disposed = true;
    this.renderer?.setAnimationLoop(null);
    this.renderer?.domElement.removeEventListener('webglcontextlost', this.onWebGLContextLost, false);
    this.renderer?.domElement.removeEventListener('webglcontextrestored', this.onWebGLContextRestored, false);
    this.resizeObserver?.disconnect();
    this.intersectionObserver?.disconnect();
    window.removeEventListener('resize', this.onWindowResize);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    this.root.removeEventListener('pointerdown', this.onPointerDown);
    this.root.removeEventListener('pointermove', this.onPointerMove);
    this.root.removeEventListener('pointerup', this.onPointerUp);
    this.root.removeEventListener('pointercancel', this.onPointerUp);
    this.root.removeEventListener('keydown', this.onKeydown);
    this.world?.traverse((object) => {
      object.geometry?.dispose?.();
      disposeMaterial(object.material);
    });
    this.renderer?.dispose();
    this.renderer?.domElement.remove();
  }
}

function roundedShape(width, height, radius, THREE) {
  const shape = new THREE.Shape();
  const left = -width / 2;
  const right = width / 2;
  const top = height / 2;
  const bottom = -height / 2;
  shape.moveTo(left + radius, bottom);
  shape.lineTo(right - radius, bottom);
  shape.quadraticCurveTo(right, bottom, right, bottom + radius);
  shape.lineTo(right, top - radius);
  shape.quadraticCurveTo(right, top, right - radius, top);
  shape.lineTo(left + radius, top);
  shape.quadraticCurveTo(left, top, left, top - radius);
  shape.lineTo(left, bottom + radius);
  shape.quadraticCurveTo(left, bottom, left + radius, bottom);
  return shape;
}

function makeTileTexture(tile, accent, THREE) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 288;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = 'rgba(7, 14, 18, 0.92)';
  roundedRect(ctx, 10, 22, 492, 242, 22);
  ctx.fill();
  ctx.strokeStyle = `${accent}99`;
  ctx.lineWidth = 5;
  roundedRect(ctx, 12, 24, 488, 238, 20);
  ctx.stroke();
  ctx.fillStyle = accent;
  ctx.font = '700 27px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const kind = tile.kind === 'property' ? `DISTRICT · TIER ${tile.tier}` : tile.kind.toUpperCase();
  ctx.fillText(kind, 256, 81, 452);
  ctx.fillStyle = '#f1eee1';
  ctx.font = '800 47px system-ui, sans-serif';
  ctx.fillText(tile.name.toUpperCase(), 256, 148, 452);
  ctx.fillStyle = '#a9bbb8';
  ctx.font = '600 28px ui-monospace, SFMono-Regular, monospace';
  const line = tile.kind === 'property' ? `PRICE ${tile.price}  ·  RENT ${tile.rent}` : tile.kind === 'tax' ? `LEVY ${tile.amount}` : tile.kind === 'jail' ? 'MISS ONE TURN' : tile.kind === 'start' ? 'THE CITY BEGINS' : 'SAFE HARBOR';
  ctx.fillText(line, 256, 218, 452);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 2;
  return texture;
}

function makeDieTexture(value, THREE) {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#f0eadb';
  roundedRect(ctx, 2, 2, 124, 124, 20);
  ctx.fill();
  const pips = {
    1: [[64, 64]],
    2: [[35, 35], [93, 93]],
    3: [[35, 35], [64, 64], [93, 93]],
    4: [[35, 35], [93, 35], [35, 93], [93, 93]],
    5: [[35, 35], [93, 35], [64, 64], [35, 93], [93, 93]],
    6: [[35, 30], [93, 30], [35, 64], [93, 64], [35, 98], [93, 98]],
  }[value];
  ctx.fillStyle = '#26383d';
  for (const [x, y] of pips) {
    ctx.beginPath();
    ctx.arc(x, y, 10, 0, Math.PI * 2);
    ctx.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 2;
  return texture;
}

function dieQuaternion(value, THREE) {
  const euler = new THREE.Euler();
  if (value === 1) euler.set(0, 0, 0);
  else if (value === 2) euler.set(-Math.PI / 2, 0, 0);
  else if (value === 3) euler.set(0, 0, Math.PI / 2);
  else if (value === 4) euler.set(0, 0, -Math.PI / 2);
  else if (value === 5) euler.set(Math.PI / 2, 0, 0);
  else euler.set(Math.PI, 0, 0);
  return new THREE.Quaternion().setFromEuler(euler);
}

function roundedRect(ctx, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}

function disposeGroup(group) {
  group.traverse((object) => {
    object.geometry?.dispose?.();
    disposeMaterial(object.material);
  });
}

function disposeMaterial(material) {
  const materials = Array.isArray(material) ? material : [material];
  for (const entry of materials) {
    entry?.map?.dispose?.();
    entry?.dispose?.();
  }
}
