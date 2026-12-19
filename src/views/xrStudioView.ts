import * as THREE from 'three';
import * as xb from 'xrblocks';
import { icon } from '../services/icons.ts';
import { escapeHtml } from '../services/utils.ts';

interface StudioStation {
  id: string;
  label: string;
  zone: string;
  description: string;
  exercises: string[];
  target: THREE.Vector3;
  cameraPos: THREE.Vector3;
}

const STATIONS: StudioStation[] = [
  {
    id: 'rack',
    label: 'Power Rack',
    zone: 'Strength Bay',
    description: 'Competition-grade matte black steel rack with safety pins, pull-up bar, and Olympic lifting platform.',
    exercises: ['Barbell Back Squat · 4×6–8', 'Overhead Press · 4×8', 'Weighted Pull-Ups · 4×6–8'],
    target: new THREE.Vector3(-1.8, 1.0, -3.2),
    cameraPos: new THREE.Vector3(0.4, 2.0, 0.2),
  },
  {
    id: 'dumbbells',
    label: 'Dumbbell Rack',
    zone: 'Free Weights',
    description: 'Dual-tier urethane dumbbell array paired with an adjustable incline bench for hypertrophy work.',
    exercises: ['Incline Dumbbell Press · 3×10–12', 'Walking Lunges · 3×12/leg', 'Romanian Deadlift · 3×10'],
    target: new THREE.Vector3(1.8, 0.65, -2.9),
    cameraPos: new THREE.Vector3(-0.3, 1.9, 0.4),
  },
  {
    id: 'kettlebells',
    label: 'Conditioning Zone',
    zone: 'HIIT Turf',
    description: 'Cast-iron kettlebells and rubber impact tiles engineered for explosive metabolic conditioning.',
    exercises: ['Kettlebell Swings · 5×20', 'Goblet Squat · 3×12', 'Battle Rope Intervals · 4×30s'],
    target: new THREE.Vector3(0.0, 0.5, -1.5),
    cameraPos: new THREE.Vector3(2.4, 2.0, 1.5),
  },
  {
    id: 'overview',
    label: 'Full Floor',
    zone: 'Studio Overview',
    description: 'Signature FITNESS PRO dark obsidian interior accented with recessed electric lime-green lighting.',
    exercises: ['Open Floor Access · 05:00 – 23:00', 'QR Smart Gate Entry', 'Personal Training Ready'],
    target: new THREE.Vector3(0, 0.9, -2.6),
    cameraPos: new THREE.Vector3(0, 2.4, 2.2),
  },
];

let xrInitialized = false;
let activeStudioScript: GymStudioScript | null = null;

class GymStudioScript extends xb.Script {
  private selectedStation = STATIONS[3];
  private stationCallback?: (s: StudioStation) => void;
  private beaconMeshes: { mesh: THREE.Mesh; station: StudioStation }[] = [];
  private disposables: { dispose: () => void }[] = [];
  private clock = new THREE.Clock();
  private desiredTarget = new THREE.Vector3(0, 0.9, -2.6);

  setCallback(cb: (s: StudioStation) => void): void {
    this.stationCallback = cb;
  }

  selectStation(stationId: string): void {
    const found = STATIONS.find((s) => s.id === stationId);
    if (!found) return;
    this.selectedStation = found;
    this.desiredTarget.copy(found.target);
    this.stationCallback?.(found);
  }

  init(): void {
    const root = new THREE.Group();
    root.name = 'FitnessProStudio';
    root.position.set(0, 0, -2.6);
    this.add(root);

    // Warm/cool studio lighting rig
    const hemi = new THREE.HemisphereLight(0xdce6f0, 0x111418, 1.3);
    this.add(hemi);

    const key = new THREE.DirectionalLight(0xfff5e4, 2.2);
    key.position.set(3.5, 5.5, 2.5);
    this.add(key);

    const rim = new THREE.DirectionalLight(0xa3ff12, 1.15);
    rim.position.set(-4, 3.2, -3.5);
    this.add(rim);

    // Helper for tracking GPU disposal
    const track = <T extends { dispose: () => void }>(res: T): T => {
      this.disposables.push(res);
      return res;
    };

    // Matte rubber floor with procedural subtle grid canvas texture
    const gridCanvas = document.createElement('canvas');
    gridCanvas.width = 512;
    gridCanvas.height = 512;
    const ctx = gridCanvas.getContext('2d')!;
    ctx.fillStyle = '#15181c';
    ctx.fillRect(0, 0, 512, 512);
    ctx.strokeStyle = 'rgba(255,255,255,0.055)';
    ctx.lineWidth = 2;
    for (let i = 0; i <= 512; i += 64) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 512);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(512, i);
      ctx.stroke();
    }
    const floorTex = track(new THREE.CanvasTexture(gridCanvas));
    floorTex.wrapS = THREE.RepeatWrapping;
    floorTex.wrapT = THREE.RepeatWrapping;
    floorTex.repeat.set(3, 2);

    const floorMat = track(
      new THREE.MeshStandardMaterial({
        map: floorTex,
        roughness: 0.85,
        metalness: 0.08,
      })
    );
    const floor = new THREE.Mesh(track(new THREE.BoxGeometry(7.2, 0.08, 4.6)), floorMat);
    floor.position.set(0, -0.04, 0);
    root.add(floor);

    // Back architectural wall & electric lime-green LED strip
    const wallMat = track(new THREE.MeshStandardMaterial({ color: 0x0f1216, roughness: 0.9, metalness: 0.1 }));
    const backWall = new THREE.Mesh(track(new THREE.BoxGeometry(7.2, 3.0, 0.14)), wallMat);
    backWall.position.set(0, 1.5, -2.2);
    root.add(backWall);

    const ledMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xa3ff12,
        emissive: 0x8be800,
        emissiveIntensity: 2.1,
        roughness: 0.25,
      })
    );
    const ledStripTop = new THREE.Mesh(track(new THREE.BoxGeometry(6.6, 0.045, 0.05)), ledMat);
    ledStripTop.position.set(0, 2.75, -2.1);
    root.add(ledStripTop);

    const ledFloorTrim = new THREE.Mesh(track(new THREE.BoxGeometry(6.6, 0.03, 0.04)), ledMat);
    ledFloorTrim.position.set(0, 0.03, -2.1);
    root.add(ledFloorTrim);

    // Materials for gym hardware
    const steelMat = track(new THREE.MeshStandardMaterial({ color: 0x1b1f24, roughness: 0.42, metalness: 0.82 }));
    const chromeMat = track(new THREE.MeshStandardMaterial({ color: 0xd0d6de, roughness: 0.22, metalness: 0.95 }));
    const plateMat = track(new THREE.MeshStandardMaterial({ color: 0x101316, roughness: 0.65, metalness: 0.25 }));
    const woodMat = track(new THREE.MeshStandardMaterial({ color: 0x6b4f35, roughness: 0.72, metalness: 0.05 }));
    const greenRingMat = track(
      new THREE.MeshStandardMaterial({ color: 0xa3ff12, emissive: 0x76cc00, emissiveIntensity: 1.2, roughness: 0.35 })
    );

    // ---- 1. Power Squat Rack (Left) ----
    const rackGroup = new THREE.Group();
    rackGroup.position.set(-1.8, 0, -0.6);
    const platform = new THREE.Mesh(track(new THREE.BoxGeometry(2.0, 0.06, 1.8)), woodMat);
    platform.position.y = 0.03;
    rackGroup.add(platform);

    const postGeo = track(new THREE.BoxGeometry(0.08, 2.25, 0.08));
    [
      [-0.6, -0.45],
      [0.6, -0.45],
      [-0.6, 0.45],
      [0.6, 0.45],
    ].forEach(([px, pz]) => {
      const post = new THREE.Mesh(postGeo, steelMat);
      post.position.set(px, 1.15, pz);
      rackGroup.add(post);
    });
    const topBarGeo = track(new THREE.BoxGeometry(1.28, 0.07, 0.07));
    [-0.45, 0.45].forEach((pz) => {
      const bar = new THREE.Mesh(topBarGeo, steelMat);
      bar.position.set(0, 2.25, pz);
      rackGroup.add(bar);
    });
    const sideBarGeo = track(new THREE.BoxGeometry(0.06, 0.06, 0.96));
    [-0.6, 0.6].forEach((px) => {
      const bar = new THREE.Mesh(sideBarGeo, steelMat);
      bar.position.set(px, 2.25, 0);
      rackGroup.add(bar);
      const safety = new THREE.Mesh(sideBarGeo, steelMat);
      safety.position.set(px, 0.85, 0);
      rackGroup.add(safety);
    });
    // Olympic Barbell + Bumper Plates
    const olympicBar = new THREE.Mesh(track(new THREE.CylinderGeometry(0.022, 0.022, 2.2, 16)), chromeMat);
    olympicBar.rotation.z = Math.PI / 2;
    olympicBar.position.set(0, 1.38, 0.35);
    rackGroup.add(olympicBar);

    const plateGeo = track(new THREE.CylinderGeometry(0.225, 0.225, 0.055, 24));
    const accentBandGeo = track(new THREE.TorusGeometry(0.18, 0.012, 8, 24));
    [-0.86, -0.78, 0.78, 0.86].forEach((px) => {
      const plate = new THREE.Mesh(plateGeo, plateMat);
      plate.rotation.z = Math.PI / 2;
      plate.position.set(px, 1.38, 0.35);
      rackGroup.add(plate);
      const band = new THREE.Mesh(accentBandGeo, greenRingMat);
      band.rotation.y = Math.PI / 2;
      band.position.set(px + (px < 0 ? -0.028 : 0.028), 1.38, 0.35);
      rackGroup.add(band);
    });
    root.add(rackGroup);

    // ---- 2. Dumbbell Rack & Bench (Right) ----
    const dbGroup = new THREE.Group();
    dbGroup.position.set(1.8, 0, -0.5);
    const frameGeo = track(new THREE.BoxGeometry(1.75, 0.06, 0.42));
    const shelf1 = new THREE.Mesh(frameGeo, steelMat);
    shelf1.position.set(0, 0.55, -0.4);
    dbGroup.add(shelf1);
    const shelf2 = new THREE.Mesh(frameGeo, steelMat);
    shelf2.position.set(0, 0.92, -0.45);
    dbGroup.add(shelf2);
    [-0.78, 0.78].forEach((px) => {
      const leg = new THREE.Mesh(track(new THREE.BoxGeometry(0.07, 0.98, 0.48)), steelMat);
      leg.position.set(px, 0.49, -0.42);
      dbGroup.add(leg);
    });
    const dbHeadGeo = track(new THREE.CylinderGeometry(0.075, 0.075, 0.08, 8));
    const dbHandleGeo = track(new THREE.CylinderGeometry(0.018, 0.018, 0.16, 12));
    for (let i = -2; i <= 2; i++) {
      [0.64, 1.01].forEach((y, row) => {
        const pair = new THREE.Group();
        const z = row === 0 ? -0.4 : -0.45;
        pair.position.set(i * 0.3, y, z);
        const h = new THREE.Mesh(dbHandleGeo, chromeMat);
        h.rotation.x = Math.PI / 2;
        pair.add(h);
        const l = new THREE.Mesh(dbHeadGeo, plateMat);
        l.rotation.x = Math.PI / 2;
        l.position.z = -0.1;
        pair.add(l);
        const r = new THREE.Mesh(dbHeadGeo, plateMat);
        r.rotation.x = Math.PI / 2;
        r.position.z = 0.1;
        pair.add(r);
        dbGroup.add(pair);
      });
    }
    // Adjustable bench
    const benchPad = new THREE.Mesh(track(new THREE.BoxGeometry(0.34, 0.07, 1.1)), plateMat);
    benchPad.position.set(0, 0.46, 0.65);
    dbGroup.add(benchPad);
    const benchBase = new THREE.Mesh(track(new THREE.BoxGeometry(0.08, 0.42, 0.8)), steelMat);
    benchBase.position.set(0, 0.21, 0.65);
    dbGroup.add(benchBase);
    root.add(dbGroup);

    // ---- 3. Kettlebell Conditioning Zone (Center Front) ----
    const kbGroup = new THREE.Group();
    kbGroup.position.set(0, 0, 1.05);
    const kbSizes = [0.11, 0.135, 0.16];
    kbSizes.forEach((rad, i) => {
      const x = (i - 1) * 0.48;
      const body = new THREE.Mesh(track(new THREE.SphereGeometry(rad, 20, 16)), plateMat);
      body.position.set(x, rad * 0.9, 0);
      kbGroup.add(body);
      const handle = new THREE.Mesh(track(new THREE.TorusGeometry(rad * 0.68, 0.024, 10, 20, Math.PI)), i === 1 ? greenRingMat : steelMat);
      handle.position.set(x, rad * 1.65, 0);
      kbGroup.add(handle);
    });
    root.add(kbGroup);

    // Interactive floating station beacons
    const beaconGeo = track(new THREE.OctahedronGeometry(0.085, 0));
    STATIONS.filter((s) => s.id !== 'overview').forEach((st) => {
      const beacon = new THREE.Mesh(beaconGeo, ledMat);
      beacon.name = st.label;
      beacon.userData.stationId = st.id;
      const local = st.target.clone().sub(root.position);
      beacon.position.set(local.x, local.y + 0.95, local.z);
      root.add(beacon);
      this.beaconMeshes.push({ mesh: beacon, station: st });
    });
  }

  onObjectSelectEnd(event: xb.SelectEvent): void {
    const obj = (event as unknown as { target?: THREE.Object3D }).target;
    const stationId = obj?.userData?.stationId as string | undefined;
    if (stationId) {
      this.selectStation(stationId);
    }
  }

  update(): void {
    const t = this.clock.getElapsedTime();
    this.beaconMeshes.forEach(({ mesh }, idx) => {
      mesh.rotation.y = t * 1.2 + idx;
      mesh.position.y += Math.sin(t * 2.2 + idx) * 0.0008;
    });
  }

  dispose(): void {
    this.disposables.forEach((d) => {
      try {
        d.dispose();
      } catch {
        // Ignore
      }
    });
    this.disposables = [];
  }
}

export function unmountXRStudio(): void {
  document.body.classList.remove('xr-active');
}

export function renderXRStudioView(container: HTMLElement): void {
  let selected = STATIONS[3];

  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">3D Spatial Gym Studio</h1>
        <p class="page-subtitle">Explore the FITNESS PRO floor in interactive 3D or enter WebXR on an Android XR headset.</p>
      </div>
      <div class="page-actions">
        <button type="button" class="btn btn-primary" id="launch-xr-btn">${icon('box', 15)} ${xrInitialized ? 'Reload 3D Studio' : 'Launch 3D Studio'}</button>
      </div>
    </div>

    <div class="studio-viewport" id="xr-studio-viewport">
      <div class="studio-hud">
        <div class="studio-panel" id="studio-info-panel">
          <div style="font-size:11px;font-weight:600;color:#a3ff12;">${escapeHtml(selected.zone)}</div>
          <h2 style="margin:2px 0 6px;font-size:18px;font-weight:700;">${escapeHtml(selected.label)}</h2>
          <p style="margin:0 0 10px;font-size:12.5px;color:rgba(243,245,247,0.8);">${escapeHtml(selected.description)}</p>
          <ul style="margin:0;padding-left:16px;font-size:12px;color:rgba(243,245,247,0.86);line-height:1.6;">
            ${selected.exercises.map((e) => `<li>${escapeHtml(e)}</li>`).join('')}
          </ul>
        </div>
      </div>

      <div id="xr-canvas-host" style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;color:var(--text-muted);">
        <div style="text-align:center;padding:32px;max-width:420px;">
          <div style="color:var(--accent);margin-bottom:10px;">${icon('box', 42)}</div>
          <h3 style="color:#fff;margin:0 0 6px;font-size:18px;">Interactive XR Blocks Studio Ready</h3>
          <p style="margin:0 0 16px;font-size:13px;color:rgba(243,245,247,0.72);">Click Launch 3D Studio to explore the squat rack, dumbbell bay, and kettlebell zone in real-time WebGL / WebXR.</p>
          <button type="button" class="btn btn-primary" id="inline-launch-xr">Open Interactive 3D Floor</button>
        </div>
      </div>

      <div class="studio-stations">
        ${STATIONS.map(
          (st) =>
            `<button type="button" class="studio-station-btn ${st.id === selected.id ? 'is-active' : ''}" data-station-id="${st.id}">${escapeHtml(st.label)}</button>`
        ).join('')}
      </div>
    </div>
  `;

  const updatePanel = (st: StudioStation) => {
    selected = st;
    const panel = container.querySelector('#studio-info-panel');
    if (panel) {
      panel.innerHTML = `
        <div style="font-size:11px;font-weight:600;color:#a3ff12;">${escapeHtml(st.zone)}</div>
        <h2 style="margin:2px 0 6px;font-size:18px;font-weight:700;">${escapeHtml(st.label)}</h2>
        <p style="margin:0 0 10px;font-size:12.5px;color:rgba(243,245,247,0.8);">${escapeHtml(st.description)}</p>
        <ul style="margin:0;padding-left:16px;font-size:12px;color:rgba(243,245,247,0.86);line-height:1.6;">
          ${st.exercises.map((e) => `<li>${escapeHtml(e)}</li>`).join('')}
        </ul>
      `;
    }
    container.querySelectorAll('[data-station-id]').forEach((btn) => {
      btn.classList.toggle('is-active', (btn as HTMLElement).dataset.stationId === st.id);
    });
  };

  const startStudio = async () => {
    const host = container.querySelector('#xr-canvas-host') as HTMLElement | null;
    if (!host) return;
    host.innerHTML = '';
    document.body.classList.add('xr-active');
    if (!xrInitialized) {
      xrInitialized = true;
      activeStudioScript = new GymStudioScript();
      activeStudioScript.setCallback(updatePanel);
      xb.add(activeStudioScript);
      const opts = new xb.Options();
      await xb.init(opts);
      const rendererCanvas = xb.core.renderer?.domElement;
      if (rendererCanvas) {
        host.appendChild(rendererCanvas);
      }
    } else if (xb.core?.renderer?.domElement) {
      host.appendChild(xb.core.renderer.domElement);
      activeStudioScript?.setCallback(updatePanel);
    }
  };

  container.querySelector('#launch-xr-btn')?.addEventListener('click', startStudio);
  container.querySelector('#inline-launch-xr')?.addEventListener('click', startStudio);
  container.querySelectorAll('[data-station-id]').forEach((btn) =>
    btn.addEventListener('click', () => {
      const id = (btn as HTMLElement).dataset.stationId!;
      const st = STATIONS.find((s) => s.id === id);
      if (st) updatePanel(st);
      activeStudioScript?.selectStation(id);
    })
  );
}
