(() => {
  "use strict";

  // ==================== COSTANTI STRUTTURA ====================
  // 4 bracci, 2 lati per braccio (con corridoio in mezzo), 15 cinquine per lato = 120 moduli = 3.000 double chest
  const ARMS = [
    { id: "north", label: "Nord", sides: ["west", "east"] },
    { id: "south", label: "Sud", sides: ["west", "east"] },
    { id: "east", label: "Est", sides: ["north", "south"] },
    { id: "west", label: "Ovest", sides: ["north", "south"] }
  ];

  const ARM_LABELS = { north: "Nord", south: "Sud", east: "Est", west: "Ovest" };
  const SIDE_LABELS = { north: "Lato Nord", south: "Lato Sud", east: "Lato Est", west: "Lato Ovest" };
  const SIDE_SHORT = { north: "N", south: "S", east: "E", west: "O" };

  const MODULES_PER_SIDE = 15;
  const GRID_ROWS = 5;
  const GRID_COLS = 5;
  const CHESTS_PER_MODULE = GRID_ROWS * GRID_COLS; // 25
  const TOTAL_MODULES = ARMS.length * 2 * MODULES_PER_SIDE; // 120
  const TOTAL_CHESTS = TOTAL_MODULES * CHESTS_PER_MODULE; // 3000
  const SLOTS_PER_SHULKER = 27;
  const SLOTS_PER_DOUBLE_CHEST = 54;
  const LOCAL_STORAGE_KEY = "mc_mega_storage_data_v2";

  // ==================== STATO APPLICAZIONE ====================
  const state = {
    chests: {}, // { "north_west_3_2_4": { note, color, updatedAt, items: [...] } }
    currentView: "2d",
    zoom2D: 1,
    selectedModule: null, // { arm, side, modNum }
    selectedChestKey: null,
    highlightedModuleKey: null, // "north_west_3"
    highlightedChestKey: null,  // "north_west_3_2_4"
    firebaseEnabled: false,
    dbRef: null
  };

  // ==================== RIFERIMENTI DOM ====================
  const dom = {
    syncBadge: document.getElementById("syncBadge"),
    syncText: document.getElementById("syncText"),
    globalSearch: document.getElementById("globalSearch"),
    clearSearchBtn: document.getElementById("clearSearchBtn"),
    searchResultsPanel: document.getElementById("searchResultsPanel"),
    searchSummary: document.getElementById("searchSummary"),
    searchList: document.getElementById("searchList"),
    btnView2D: document.getElementById("btnView2D"),
    btnView3D: document.getElementById("btnView3D"),
    view2D: document.getElementById("view2D"),
    view3D: document.getElementById("view3D"),
    btnExport: document.getElementById("btnExport"),
    btnImport: document.getElementById("btnImport"),
    importFileInput: document.getElementById("importFileInput"),
    statOccupiedChests: document.getElementById("statOccupiedChests"),
    statActiveModules: document.getElementById("statActiveModules"),
    statUniqueItems: document.getElementById("statUniqueItems"),
    statTotalItems: document.getElementById("statTotalItems"),

    // Zoom 2D
    crossZoomStage: document.getElementById("crossZoomStage"),
    btnZoomOut: document.getElementById("btnZoomOut"),
    btnZoomReset: document.getElementById("btnZoomReset"),
    btnZoomIn: document.getElementById("btnZoomIn"),

    // Modale
    moduleModal: document.getElementById("moduleModal"),
    modalTitle: document.getElementById("modalTitle"),
    modalSubtitle: document.getElementById("modalSubtitle"),
    closeModalBtn: document.getElementById("closeModalBtn"),
    chestGrid5x5: document.getElementById("chestGrid5x5"),
    editorEmptyState: document.getElementById("editorEmptyState"),
    chestEditor: document.getElementById("chestEditor"),
    editorChestCoord: document.getElementById("editorChestCoord"),
    btnClearChest: document.getElementById("btnClearChest"),
    chestNoteInput: document.getElementById("chestNoteInput"),
    chestColorPicker: document.getElementById("chestColorPicker"),
    btnSaveMeta: document.getElementById("btnSaveMeta"),
    chestItemsList: document.getElementById("chestItemsList"),

    // Form Oggetto
    itemForm: document.getElementById("itemForm"),
    itemFormTitle: document.getElementById("itemFormTitle"),
    editingItemId: document.getElementById("editingItemId"),
    itemNameInput: document.getElementById("itemNameInput"),
    warehouseItemsDatalist: document.getElementById("warehouseItemsDatalist"),
    itemQtyInput: document.getElementById("itemQtyInput"),
    itemUnitSelect: document.getElementById("itemUnitSelect"),
    itemStackSizeSelect: document.getElementById("itemStackSizeSelect"),
    calcPreview: document.getElementById("calcPreview"),
    btnSubmitItem: document.getElementById("btnSubmitItem"),
    btnCancelEditItem: document.getElementById("btnCancelEditItem"),

    // 3D
    canvas3DContainer: document.getElementById("canvas3DContainer"),
    btnResetCamera3D: document.getElementById("btnResetCamera3D"),
    tooltip3D: document.getElementById("tooltip3D"),

    toastContainer: document.getElementById("toastContainer")
  };

  // ==================== UTILITÀ ====================
  function makeModuleKey(arm, side, modNum) {
    return `${arm}_${side}_${modNum}`;
  }

  function makeChestKey(arm, side, modNum, row, col) {
    return `${arm}_${side}_${modNum}_${row}_${col}`;
  }

  function parseChestKey(key) {
    const parts = key.split("_");
    if (parts.length === 5) {
      return {
        arm: parts[0],
        side: parts[1],
        modNum: Number(parts[2]),
        row: Number(parts[3]),
        col: Number(parts[4])
      };
    }
    // Retrocompatibilità con eventuali backup v1 (4 parti)
    const arm = parts[0];
    const defaultSide = arm === "north" || arm === "south" ? "west" : "north";
    return {
      arm,
      side: defaultSide,
      modNum: Number(parts[1]),
      row: Number(parts[2]),
      col: Number(parts[3])
    };
  }

  function formatModuleTitle(arm, side, modNum) {
    return `${ARM_LABELS[arm]} • ${SIDE_LABELS[side]} — Modulo ${modNum}`;
  }

  function formatChestLocation(arm, side, modNum, row, col) {
    return `${ARM_LABELS[arm]} (${SIDE_LABELS[side]}) - Modulo ${modNum} - Riga ${row}, Colonna ${col}`;
  }

  function normalizeStackSize(val) {
    const n = Number(val);
    if (n === 1) return 1;
    if (n === 16) return 16;
    return 64;
  }

  function formatStackLabel(stackSize) {
    const s = normalizeStackSize(stackSize);
    if (s === 1) return "Non impilabile (1)";
    return `Stack da ${s}`;
  }

  function normalizeChestsData(raw) {
    const clean = {};
    if (!raw || typeof raw !== "object") return clean;
    for (const [rawKey, val] of Object.entries(raw)) {
      if (!val || typeof val !== "object") continue;
      const parsed = parseChestKey(rawKey);
      if (!ARM_LABELS[parsed.arm] || !SIDE_LABELS[parsed.side]) continue;
      const key = makeChestKey(parsed.arm, parsed.side, parsed.modNum, parsed.row, parsed.col);

      const items = Array.isArray(val.items)
        ? val.items.filter(Boolean)
        : val.items && typeof val.items === "object"
          ? Object.values(val.items).filter(Boolean)
          : [];
      const note = typeof val.note === "string" ? val.note : "";
      const color = typeof val.color === "string" ? val.color : "none";
      if (items.length > 0 || note.trim() !== "" || color !== "none") {
        clean[key] = {
          note,
          color,
          updatedAt: val.updatedAt || Date.now(),
          items: items.map((it) => ({
            ...it,
            stackSize: normalizeStackSize(it.stackSize)
          }))
        };
      }
    }
    return clean;
  }

  function calculateTotalItems(qty, unit, stackSize) {
    const num = Number(qty);
    const sSize = normalizeStackSize(stackSize);
    if (!Number.isFinite(num) || num <= 0) return 0;
    if (unit === "stacks") return Math.round(num * sSize);
    if (unit === "shulkers") return Math.round(num * SLOTS_PER_SHULKER * sSize);
    return Math.round(num);
  }

  function formatNumber(n) {
    return new Intl.NumberFormat("it-IT").format(Math.round(n));
  }

  function formatBreakdown(totalItems, stackSize = 64) {
    const sSize = normalizeStackSize(stackSize);
    const perShulker = SLOTS_PER_SHULKER * sSize;
    const shulkers = Math.floor(totalItems / perShulker);
    const remAfterShulkers = totalItems % perShulker;

    const parts = [];
    if (shulkers > 0) parts.push(`${shulkers} SB`);

    if (sSize === 1) {
      if (remAfterShulkers > 0 || parts.length === 0) {
        parts.push(`${remAfterShulkers} pz`);
      }
    } else {
      const stacks = Math.floor(remAfterShulkers / sSize);
      const items = remAfterShulkers % sSize;
      if (stacks > 0) parts.push(`${stacks} st`);
      if (items > 0 || parts.length === 0) parts.push(`${items} u`);
    }
    return parts.join(" + ");
  }

  function formatCompactQty(totalItems, stackSize = 64) {
    const sSize = normalizeStackSize(stackSize);
    const perShulker = SLOTS_PER_SHULKER * sSize;
    if (totalItems >= perShulker) {
      const sb = (totalItems / perShulker).toFixed(totalItems % perShulker === 0 ? 0 : 1);
      return `${sb} SB`;
    }
    if (sSize > 1 && totalItems >= sSize) {
      const st = (totalItems / sSize).toFixed(totalItems % sSize === 0 ? 0 : 1);
      return `${st} st`;
    }
    return sSize === 1 ? `${formatNumber(totalItems)} pz` : `${formatNumber(totalItems)}`;
  }

  function getModuleStats(arm, side, modNum) {
    let occupiedChests = 0;
    let totalItems = 0;
    for (let r = 1; r <= GRID_ROWS; r++) {
      for (let c = 1; c <= GRID_COLS; c++) {
        const chest = state.chests[makeChestKey(arm, side, modNum, r, c)];
        if (chest && chest.items && chest.items.length > 0) {
          occupiedChests++;
          for (const it of chest.items) totalItems += Number(it.totalItems) || 0;
        }
      }
    }
    return { occupiedChests, totalItems };
  }

  function showToast(message, isError = false) {
    const el = document.createElement("div");
    el.className = `toast${isError ? " error" : ""}`;
    el.textContent = message;
    dom.toastContainer.appendChild(el);
    setTimeout(() => el.remove(), 3200);
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  // ==================== PERSISTENZA (FIREBASE + LOCALSTORAGE) ====================
  function isFirebaseConfigured() {
    const cfg = window.FIREBASE_CONFIG;
    return Boolean(cfg && cfg.apiKey && cfg.databaseURL && cfg.projectId);
  }

  function initStorage() {
    if (isFirebaseConfigured() && typeof firebase !== "undefined") {
      try {
        if (!firebase.apps.length) {
          firebase.initializeApp(window.FIREBASE_CONFIG);
        }
        state.dbRef = firebase.database().ref("warehouse/chests");
        state.firebaseEnabled = true;

        firebase.database().ref(".info/connected").on("value", (snap) => {
          if (snap.val() === true) {
            dom.syncBadge.className = "sync-badge live";
            dom.syncText.textContent = "Firebase Live (condiviso)";
          } else {
            dom.syncBadge.className = "sync-badge";
            dom.syncText.textContent = "Connessione a Firebase...";
          }
        });

        state.dbRef.on(
          "value",
          (snapshot) => {
            state.chests = normalizeChestsData(snapshot.val());
            saveLocalBackupSilent();
            renderAll();
          },
          (err) => {
            console.error("Errore lettura Firebase:", err);
            dom.syncBadge.className = "sync-badge error";
            dom.syncText.textContent = "Errore Firebase (uso locale)";
            loadFromLocalStorage();
          }
        );
        return;
      } catch (err) {
        console.error("Inizializzazione Firebase fallita:", err);
      }
    }

    state.firebaseEnabled = false;
    dom.syncBadge.className = "sync-badge";
    dom.syncText.textContent = "Modalità Locale (localStorage)";
    loadFromLocalStorage();
  }

  function loadFromLocalStorage() {
    try {
      const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
      state.chests = raw ? normalizeChestsData(JSON.parse(raw)) : {};
    } catch {
      state.chests = {};
    }
    renderAll();
  }

  function saveLocalBackupSilent() {
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(state.chests));
    } catch (e) {
      console.warn("Impossibile salvare in localStorage:", e);
    }
  }

  async function saveChest(chestKey, chestData) {
    const isEmpty =
      (!chestData.items || chestData.items.length === 0) &&
      (!chestData.note || chestData.note.trim() === "") &&
      (!chestData.color || chestData.color === "none");

    if (isEmpty) {
      delete state.chests[chestKey];
    } else {
      state.chests[chestKey] = {
        note: chestData.note || "",
        color: chestData.color || "none",
        updatedAt: Date.now(),
        items: chestData.items || []
      };
    }

    saveLocalBackupSilent();

    if (state.firebaseEnabled && state.dbRef) {
      try {
        if (isEmpty) {
          await state.dbRef.child(chestKey).remove();
        } else {
          await state.dbRef.child(chestKey).set(state.chests[chestKey]);
        }
      } catch (err) {
        console.error("Errore salvataggio Firebase:", err);
        showToast("Errore sincronizzazione Firebase, salvato in locale.", true);
      }
    } else {
      renderAll();
    }
  }

  async function replaceEntireWarehouse(newChestsObj) {
    const clean = normalizeChestsData(newChestsObj);
    state.chests = clean;
    saveLocalBackupSilent();

    if (state.firebaseEnabled && state.dbRef) {
      try {
        await state.dbRef.set(clean);
      } catch (err) {
        console.error("Errore importazione Firebase:", err);
        showToast("Errore sincronizzazione su Firebase.", true);
      }
    } else {
      renderAll();
    }
  }

  // ==================== RENDERING GLOBALE & STATISTICHE ====================
  function renderAll() {
    renderStats();
    renderAutocompleteDatalist();
    render2DMap();
    if (scene3D.initialized) {
      update3DModuleColors();
    }
    if (!dom.moduleModal.classList.contains("hidden") && state.selectedModule) {
      renderModuleModalContent();
    }
    if (dom.globalSearch.value.trim() !== "") {
      runSearch(dom.globalSearch.value);
    }
  }

  function renderStats() {
    let occupiedChests = 0;
    let totalItems = 0;
    const uniqueNames = new Set();
    const activeModules = new Set();

    for (const [key, chest] of Object.entries(state.chests)) {
      if (chest.items && chest.items.length > 0) {
        occupiedChests++;
        const { arm, side, modNum } = parseChestKey(key);
        activeModules.add(makeModuleKey(arm, side, modNum));
        for (const it of chest.items) {
          totalItems += Number(it.totalItems) || 0;
          if (it.name) uniqueNames.add(it.name.trim().toLowerCase());
        }
      }
    }

    dom.statOccupiedChests.textContent = `${formatNumber(occupiedChests)} / ${formatNumber(TOTAL_CHESTS)}`;
    dom.statActiveModules.textContent = `${activeModules.size} / ${TOTAL_MODULES}`;
    dom.statUniqueItems.textContent = formatNumber(uniqueNames.size);
    dom.statTotalItems.textContent = formatNumber(totalItems);
  }

  function renderAutocompleteDatalist() {
    const map = new Map();
    for (const chest of Object.values(state.chests)) {
      for (const it of chest.items || []) {
        if (!it.name) continue;
        const clean = it.name.trim();
        const lower = clean.toLowerCase();
        if (!map.has(lower)) map.set(lower, clean);
      }
    }
    const sorted = Array.from(map.values()).sort((a, b) => a.localeCompare(b, "it"));
    dom.warehouseItemsDatalist.innerHTML = sorted
      .map((name) => `<option value="${escapeHtml(name)}"></option>`)
      .join("");
  }

  // ==================== VISTA 2D ====================
  function build2DMapOnce() {
    for (const arm of ARMS) {
      for (const side of arm.sides) {
        const track = document.getElementById(`track-${arm.id}-${side}`);
        if (!track) continue;
        track.innerHTML = "";
        for (let mod = 1; mod <= MODULES_PER_SIDE; mod++) {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "module-btn";
          btn.id = `mod2d-${arm.id}-${side}-${mod}`;
          btn.title = formatModuleTitle(arm.id, side, mod);
          btn.innerHTML = `<span class="mod-num">${SIDE_SHORT[side]}${mod}</span><span class="mod-count">0/25</span>`;
          btn.addEventListener("click", () => openModuleModal(arm.id, side, mod));
          track.appendChild(btn);
        }
      }
    }
  }

  function render2DMap() {
    for (const arm of ARMS) {
      for (const side of arm.sides) {
        for (let mod = 1; mod <= MODULES_PER_SIDE; mod++) {
          const btn = document.getElementById(`mod2d-${arm.id}-${side}-${mod}`);
          if (!btn) continue;
          const { occupiedChests } = getModuleStats(arm.id, side, mod);
          const modKey = makeModuleKey(arm.id, side, mod);

          btn.classList.toggle("populated", occupiedChests > 0 && occupiedChests < CHESTS_PER_MODULE);
          btn.classList.toggle("full", occupiedChests >= CHESTS_PER_MODULE);
          btn.classList.toggle("highlighted", state.highlightedModuleKey === modKey);
          btn.querySelector(".mod-count").textContent = `${occupiedChests}/25`;
        }
      }
    }
  }

  function setZoom2D(newZoom) {
    state.zoom2D = Math.min(1.5, Math.max(0.55, Number(newZoom.toFixed(2))));
    dom.crossZoomStage.style.transform = `scale(${state.zoom2D})`;
    dom.btnZoomReset.textContent = `${Math.round(state.zoom2D * 100)}%`;
  }

  function focusModule2D(arm, side, modNum) {
    const btn = document.getElementById(`mod2d-${arm}-${side}-${modNum}`);
    if (btn) {
      btn.scrollIntoView({ behavior: "smooth", block: "center", inline: "center" });
    }
  }

  // ==================== VISTA 3D (THREE.JS — TEMA CHIARO) ====================
  const scene3D = {
    initialized: false,
    scene: null,
    camera: null,
    renderer: null,
    controls: null,
    raycaster: null,
    pointer: null,
    moduleMeshes: [],
    meshByKey: {},
    hoveredMesh: null,
    pointerDownPos: { x: 0, y: 0 },
    cameraTargetAnim: null,
    animFrameId: null
  };

  function init3DScene() {
    if (scene3D.initialized || typeof THREE === "undefined") return;

    const container = dom.canvas3DContainer;
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || 540;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xf1f5f9);
    scene.fog = new THREE.FogExp2(0xf1f5f9, 0.0045);

    const camera = new THREE.PerspectiveCamera(45, width / height, 0.5, 450);
    camera.position.set(44, 50, 56);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const controls = new THREE.OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.maxPolarAngle = Math.PI / 2 - 0.04;
    controls.minDistance = 12;
    controls.maxDistance = 155;
    controls.target.set(0, 0, 0);

    // Luci luminose per tema chiaro
    const ambient = new THREE.AmbientLight(0xffffff, 0.8);
    scene.add(ambient);

    const dirLight = new THREE.DirectionalLight(0xffffff, 0.75);
    dirLight.position.set(40, 75, 35);
    scene.add(dirLight);

    const fillLight = new THREE.DirectionalLight(0xe0f2fe, 0.4);
    fillLight.position.set(-45, 30, -45);
    scene.add(fillLight);

    // Griglia pavimentazione chiara
    const gridHelper = new THREE.GridHelper(150, 75, 0xcbd5e1, 0xe2e8f0);
    gridHelper.position.y = -0.02;
    scene.add(gridHelper);

    // Hub Centrale
    const hubGeo = new THREE.BoxGeometry(8.6, 0.8, 8.6);
    const hubMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.4,
      metalness: 0.05
    });
    const hubMesh = new THREE.Mesh(hubGeo, hubMat);
    hubMesh.position.set(0, 0.4, 0);
    scene.add(hubMesh);

    const hubEdges = new THREE.LineSegments(
      new THREE.EdgesGeometry(hubGeo),
      new THREE.LineBasicMaterial({ color: 0x059669 })
    );
    hubMesh.add(hubEdges);

    // Beacon centrale smeraldo
    const beaconGeo = new THREE.BoxGeometry(1.8, 1.8, 1.8);
    const beaconMat = new THREE.MeshStandardMaterial({
      color: 0x10b981,
      emissive: 0x059669,
      emissiveIntensity: 0.25
    });
    const beacon = new THREE.Mesh(beaconGeo, beaconMat);
    beacon.position.set(0, 1.7, 0);
    scene.add(beacon);

    // Parametri corridoi e moduli
    const startOffset = 6.2;
    const spacing = 2.65;
    const lateralOffset = 3.8; // Distanza dal centro del corridoio per i due lati
    const corridorLen = MODULES_PER_SIDE * spacing + 1.2;
    const corridorCenter = startOffset + ((MODULES_PER_SIDE - 1) * spacing) / 2;

    // Pavimento dei 4 corridoi centrali
    const corridorMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.85
    });

    const addCorridor = (w, d, x, z) => {
      const geo = new THREE.BoxGeometry(w, 0.16, d);
      const mesh = new THREE.Mesh(geo, corridorMat);
      mesh.position.set(x, 0.08, z);
      scene.add(mesh);
    };

    addCorridor(3.4, corridorLen, 0, -corridorCenter); // Nord
    addCorridor(3.4, corridorLen, 0, corridorCenter);  // Sud
    addCorridor(corridorLen, 3.4, corridorCenter, 0);  // Est
    addCorridor(corridorLen, 3.4, -corridorCenter, 0); // Ovest

    // Etichette cardinali 3D
    const createCompassSprite = (text, x, z) => {
      const canvas = document.createElement("canvas");
      canvas.width = 160;
      canvas.height = 64;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#059669";
      ctx.font = "bold 36px JetBrains Mono, monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(text, 80, 32);
      const tex = new THREE.CanvasTexture(canvas);
      const mat = new THREE.SpriteMaterial({ map: tex, transparent: true });
      const sprite = new THREE.Sprite(mat);
      sprite.position.set(x, 3.2, z);
      sprite.scale.set(6.5, 2.6, 1);
      scene.add(sprite);
    };

    const endDist = startOffset + MODULES_PER_SIDE * spacing + 3;
    createCompassSprite("NORD", 0, -endDist);
    createCompassSprite("SUD", 0, endDist);
    createCompassSprite("EST", endDist, 0);
    createCompassSprite("OVEST", -endDist, 0);

    // Creazione 120 cinquine (4 bracci × 2 lati × 15 moduli)
    const modGeoNS = new THREE.BoxGeometry(3.2, 2.0, 2.1);
    const modGeoEW = new THREE.BoxGeometry(2.1, 2.0, 3.2);

    for (const arm of ARMS) {
      for (const side of arm.sides) {
        for (let mod = 1; mod <= MODULES_PER_SIDE; mod++) {
          const dist = startOffset + (mod - 1) * spacing;
          let x = 0;
          let z = 0;
          let geo = modGeoNS;

          if (arm.id === "north") {
            z = -dist;
            x = side === "west" ? -lateralOffset : lateralOffset;
          } else if (arm.id === "south") {
            z = dist;
            x = side === "west" ? -lateralOffset : lateralOffset;
          } else if (arm.id === "east") {
            x = dist;
            z = side === "north" ? -lateralOffset : lateralOffset;
            geo = modGeoEW;
          } else if (arm.id === "west") {
            x = -dist;
            z = side === "north" ? -lateralOffset : lateralOffset;
            geo = modGeoEW;
          }

          const mat = new THREE.MeshStandardMaterial({
            color: 0xffffff,
            roughness: 0.55,
            metalness: 0.05
          });

          const mesh = new THREE.Mesh(geo, mat);
          mesh.position.set(x, 1.0, z);
          mesh.userData = {
            arm: arm.id,
            side,
            modNum: mod,
            modKey: makeModuleKey(arm.id, side, mod)
          };

          const edges = new THREE.EdgesGeometry(geo);
          const line = new THREE.LineSegments(
            edges,
            new THREE.LineBasicMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.75 })
          );
          mesh.add(line);

          scene.add(mesh);
          scene3D.moduleMeshes.push(mesh);
          scene3D.meshByKey[mesh.userData.modKey] = mesh;
        }
      }
    }

    scene3D.scene = scene;
    scene3D.camera = camera;
    scene3D.renderer = renderer;
    scene3D.controls = controls;
    scene3D.raycaster = new THREE.Raycaster();
    scene3D.pointer = new THREE.Vector2();
    scene3D.initialized = true;

    update3DModuleColors();

    const el = renderer.domElement;

    el.addEventListener("pointerdown", (e) => {
      scene3D.pointerDownPos = { x: e.clientX, y: e.clientY };
      scene3D.cameraTargetAnim = null;
    });

    el.addEventListener("pointermove", (e) => {
      const rect = el.getBoundingClientRect();
      scene3D.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      scene3D.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      scene3D.raycaster.setFromCamera(scene3D.pointer, scene3D.camera);
      const hits = scene3D.raycaster.intersectObjects(scene3D.moduleMeshes, false);

      if (hits.length > 0) {
        const hitMesh = hits[0].object;
        if (scene3D.hoveredMesh !== hitMesh) {
          scene3D.hoveredMesh = hitMesh;
          update3DModuleColors();
        }
        el.style.cursor = "pointer";
        const { arm, side, modNum } = hitMesh.userData;
        const { occupiedChests } = getModuleStats(arm, side, modNum);
        dom.tooltip3D.textContent = `${formatModuleTitle(arm, side, modNum)} (${occupiedChests}/25 chest)`;
        dom.tooltip3D.style.left = `${e.clientX + 14}px`;
        dom.tooltip3D.style.top = `${e.clientY - 10}px`;
        dom.tooltip3D.classList.remove("hidden");
      } else {
        if (scene3D.hoveredMesh) {
          scene3D.hoveredMesh = null;
          update3DModuleColors();
        }
        el.style.cursor = "grab";
        dom.tooltip3D.classList.add("hidden");
      }
    });

    el.addEventListener("pointerleave", () => {
      dom.tooltip3D.classList.add("hidden");
      if (scene3D.hoveredMesh) {
        scene3D.hoveredMesh = null;
        update3DModuleColors();
      }
    });

    el.addEventListener("pointerup", (e) => {
      const dx = e.clientX - scene3D.pointerDownPos.x;
      const dy = e.clientY - scene3D.pointerDownPos.y;
      if (Math.hypot(dx, dy) > 6) return;

      const rect = el.getBoundingClientRect();
      scene3D.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      scene3D.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      scene3D.raycaster.setFromCamera(scene3D.pointer, scene3D.camera);
      const hits = scene3D.raycaster.intersectObjects(scene3D.moduleMeshes, false);
      if (hits.length > 0) {
        const { arm, side, modNum } = hits[0].object.userData;
        openModuleModal(arm, side, modNum);
      }
    });

    window.addEventListener("resize", handle3DResize);

    const animate = () => {
      scene3D.animFrameId = requestAnimationFrame(animate);
      if (scene3D.cameraTargetAnim) {
        const { targetPos, camPos } = scene3D.cameraTargetAnim;
        scene3D.controls.target.lerp(targetPos, 0.08);
        scene3D.camera.position.lerp(camPos, 0.08);
        if (
          scene3D.controls.target.distanceTo(targetPos) < 0.15 &&
          scene3D.camera.position.distanceTo(camPos) < 0.25
        ) {
          scene3D.cameraTargetAnim = null;
        }
      }
      scene3D.controls.update();
      scene3D.renderer.render(scene3D.scene, scene3D.camera);
    };
    animate();
  }

  function handle3DResize() {
    if (!scene3D.initialized || state.currentView !== "3d") return;
    const w = dom.canvas3DContainer.clientWidth;
    const h = dom.canvas3DContainer.clientHeight;
    if (w === 0 || h === 0) return;
    scene3D.camera.aspect = w / h;
    scene3D.camera.updateProjectionMatrix();
    scene3D.renderer.setSize(w, h);
  }

  function update3DModuleColors() {
    if (!scene3D.initialized) return;
    for (const mesh of scene3D.moduleMeshes) {
      const { arm, side, modNum, modKey } = mesh.userData;
      const { occupiedChests } = getModuleStats(arm, side, modNum);
      const isHighlighted = state.highlightedModuleKey === modKey;
      const isHovered = scene3D.hoveredMesh === mesh;

      let colorHex = 0xffffff;
      let emissiveHex = 0x000000;
      let emissiveIntensity = 0;

      if (occupiedChests >= CHESTS_PER_MODULE) {
        colorHex = 0x059669;
        emissiveHex = 0x047857;
        emissiveIntensity = 0.2;
      } else if (occupiedChests > 0) {
        colorHex = 0x6ee7b7;
        emissiveHex = 0x10b981;
        emissiveIntensity = 0.12;
      }

      if (isHighlighted) {
        colorHex = 0xf59e0b;
        emissiveHex = 0xd97706;
        emissiveIntensity = 0.45;
      } else if (isHovered) {
        colorHex = 0x38bdf8;
        emissiveHex = 0x0284c7;
        emissiveIntensity = 0.25;
      }

      mesh.material.color.setHex(colorHex);
      mesh.material.emissive.setHex(emissiveHex);
      mesh.material.emissiveIntensity = emissiveIntensity;

      const fillRatio = occupiedChests / CHESTS_PER_MODULE;
      const scaleY = 1 + fillRatio * 0.65;
      mesh.scale.y = scaleY;
      mesh.position.y = 1.0 * scaleY;
    }
  }

  function focusModule3D(arm, side, modNum) {
    if (!scene3D.initialized) return;
    const mesh = scene3D.meshByKey[makeModuleKey(arm, side, modNum)];
    if (!mesh) return;
    const targetPos = mesh.position.clone();
    const camPos = new THREE.Vector3(targetPos.x + 15, 19, targetPos.z + 17);
    scene3D.cameraTargetAnim = { targetPos, camPos };
  }

  function resetCamera3D() {
    if (!scene3D.initialized) return;
    scene3D.cameraTargetAnim = {
      targetPos: new THREE.Vector3(0, 0, 0),
      camPos: new THREE.Vector3(44, 50, 56)
    };
  }

  // ==================== SWITCH VISTA 2D / 3D ====================
  function switchView(mode) {
    state.currentView = mode;
    const is3D = mode === "3d";
    dom.btnView2D.classList.toggle("active", !is3D);
    dom.btnView3D.classList.toggle("active", is3D);
    dom.view2D.classList.toggle("active", !is3D);
    dom.view3D.classList.toggle("active", is3D);

    if (is3D) {
      init3DScene();
      setTimeout(() => {
        handle3DResize();
        update3DModuleColors();
      }, 30);
    }
  }

  // ==================== MODALE MODULO & EDITOR CHEST ====================
  function openModuleModal(arm, side, modNum, preselectChestKey = null) {
    state.selectedModule = { arm, side, modNum };
    state.selectedChestKey = preselectChestKey;
    dom.moduleModal.classList.remove("hidden");
    renderModuleModalContent();
  }

  function closeModuleModal() {
    dom.moduleModal.classList.add("hidden");
    state.selectedModule = null;
    state.selectedChestKey = null;
    resetItemForm();
  }

  function renderModuleModalContent() {
    const { arm, side, modNum } = state.selectedModule;
    const { occupiedChests, totalItems } = getModuleStats(arm, side, modNum);

    dom.modalTitle.textContent = formatModuleTitle(arm, side, modNum);
    dom.modalSubtitle.textContent = `${occupiedChests} / 25 Double Chest occupate • ${formatNumber(totalItems)} oggetti totali`;

    dom.chestGrid5x5.innerHTML = "";
    for (let r = 1; r <= GRID_ROWS; r++) {
      for (let c = 1; c <= GRID_COLS; c++) {
        const key = makeChestKey(arm, side, modNum, r, c);
        const chest = state.chests[key];
        const items = chest?.items || [];
        const hasItems = items.length > 0;

        const cell = document.createElement("button");
        cell.type = "button";
        cell.className = "chest-cell";
        if (hasItems) cell.classList.add("occupied");
        if (state.selectedChestKey === key) cell.classList.add("selected");
        if (state.highlightedChestKey === key) cell.classList.add("search-hit");
        if (chest?.color && chest.color !== "none") {
          cell.dataset.color = chest.color;
        }

        const primary = items[0];
        const extraCount = items.length > 1 ? ` (+${items.length - 1})` : "";
        const qtyLabel = primary ? formatCompactQty(primary.totalItems, primary.stackSize) : "Vuota";

        cell.innerHTML = `
          <div class="cell-top">
            <span>R${r}·C${c}</span>
            ${chest?.note ? `<span class="cell-note-dot" title="${escapeHtml(chest.note)}"></span>` : ""}
          </div>
          <div class="cell-item-name">${primary ? escapeHtml(primary.name) + extraCount : ""}</div>
          <div class="cell-qty">${qtyLabel}</div>
        `;

        cell.addEventListener("click", () => {
          state.selectedChestKey = key;
          resetItemForm();
          renderModuleModalContent();
        });

        dom.chestGrid5x5.appendChild(cell);
      }
    }

    renderChestEditor();
  }

  function renderChestEditor() {
    if (!state.selectedChestKey) {
      dom.editorEmptyState.classList.remove("hidden");
      dom.chestEditor.classList.add("hidden");
      return;
    }

    dom.editorEmptyState.classList.add("hidden");
    dom.chestEditor.classList.remove("hidden");

    const { arm, side, modNum, row, col } = parseChestKey(state.selectedChestKey);
    dom.editorChestCoord.textContent = formatChestLocation(arm, side, modNum, row, col);

    const chest = state.chests[state.selectedChestKey] || { note: "", color: "none", items: [] };
    dom.chestNoteInput.value = chest.note || "";

    const activeColor = chest.color || "none";
    dom.chestColorPicker.querySelectorAll(".color-dot").forEach((dot) => {
      dot.classList.toggle("active", dot.dataset.color === activeColor);
    });

    const items = chest.items || [];
    if (items.length === 0) {
      dom.chestItemsList.innerHTML = `<div style="font-size:0.82rem;color:var(--text-dim);padding:6px 0;">Nessun oggetto registrato in questa double chest.</div>`;
    } else {
      dom.chestItemsList.innerHTML = items
        .map(
          (it) => `
        <div class="chest-item-row">
          <div class="cir-info">
            <strong>${escapeHtml(it.name)}</strong>
            <small>${formatNumber(it.totalItems)} oggetti (${formatBreakdown(it.totalItems, it.stackSize)}) • ${formatStackLabel(it.stackSize)}</small>
          </div>
          <div class="cir-actions">
            <button type="button" class="btn-secondary btn-sm" data-edit-item="${escapeHtml(it.id)}">Modifica</button>
            <button type="button" class="btn-danger btn-sm" data-delete-item="${escapeHtml(it.id)}">✕</button>
          </div>
        </div>
      `
        )
        .join("");

      dom.chestItemsList.querySelectorAll("[data-edit-item]").forEach((btn) => {
        btn.addEventListener("click", () => startEditItem(btn.dataset.editItem));
      });

      dom.chestItemsList.querySelectorAll("[data-delete-item]").forEach((btn) => {
        btn.addEventListener("click", () => deleteItemFromChest(btn.dataset.deleteItem));
      });
    }
  }

  function updateUnitAvailability() {
    const stackSize = normalizeStackSize(dom.itemStackSizeSelect.value);
    const stacksOpt = dom.itemUnitSelect.querySelector('option[value="stacks"]');
    if (stacksOpt) {
      stacksOpt.disabled = stackSize === 1;
      if (stackSize === 1 && dom.itemUnitSelect.value === "stacks") {
        dom.itemUnitSelect.value = "items";
      }
    }
  }

  function updateCalcPreview() {
    updateUnitAvailability();
    const qty = dom.itemQtyInput.value;
    const unit = dom.itemUnitSelect.value;
    const stackSize = normalizeStackSize(dom.itemStackSizeSelect.value);
    const total = calculateTotalItems(qty, unit, stackSize);

    if (stackSize === 1) {
      const dcPerc = ((total / SLOTS_PER_DOUBLE_CHEST) * 100).toFixed(0);
      dom.calcPreview.textContent =
        `Totale: ${formatNumber(total)} pezzi non impilabili (${formatBreakdown(total, 1)}) • ${dcPerc}% di 1 Double Chest (54 slot) • 1 Shulker = 27 pezzi`;
    } else {
      dom.calcPreview.textContent =
        `Totale calcolato: ${formatNumber(total)} oggetti (${formatBreakdown(total, stackSize)})`;
    }
  }

  function resetItemForm() {
    dom.editingItemId.value = "";
    dom.itemFormTitle.textContent = "Aggiungi oggetto";
    dom.btnSubmitItem.textContent = "Aggiungi alla chest";
    dom.btnCancelEditItem.classList.add("hidden");
    dom.itemNameInput.value = "";
    dom.itemQtyInput.value = "";
    dom.itemUnitSelect.value = "items";
    dom.itemStackSizeSelect.value = "64";
    updateCalcPreview();
  }

  function startEditItem(itemId) {
    const chest = state.chests[state.selectedChestKey];
    if (!chest) return;
    const item = (chest.items || []).find((i) => i.id === itemId);
    if (!item) return;

    dom.editingItemId.value = item.id;
    dom.itemFormTitle.textContent = "Modifica oggetto";
    dom.btnSubmitItem.textContent = "Aggiorna oggetto";
    dom.btnCancelEditItem.classList.remove("hidden");
    dom.itemNameInput.value = item.name;
    dom.itemQtyInput.value = item.inputValue ?? item.totalItems;
    dom.itemStackSizeSelect.value = String(normalizeStackSize(item.stackSize));
    dom.itemUnitSelect.value = item.inputUnit || "items";
    updateCalcPreview();
    dom.itemNameInput.focus();
  }

  async function deleteItemFromChest(itemId) {
    const key = state.selectedChestKey;
    if (!key) return;
    const chest = state.chests[key];
    if (!chest) return;
    const updatedItems = (chest.items || []).filter((i) => i.id !== itemId);
    await saveChest(key, { ...chest, items: updatedItems });
    if (dom.editingItemId.value === itemId) resetItemForm();
    showToast("Oggetto rimosso.");
  }

  // ==================== RICERCA GLOBALE ====================
  function runSearch(rawQuery) {
    const query = rawQuery.trim().toLowerCase();
    dom.clearSearchBtn.classList.toggle("hidden", query === "");

    if (!query) {
      dom.searchResultsPanel.classList.add("hidden");
      state.highlightedModuleKey = null;
      state.highlightedChestKey = null;
      render2DMap();
      if (scene3D.initialized) update3DModuleColors();
      return;
    }

    const matches = [];
    let grandTotalItems = 0;
    let grandTotalShulkers = 0;

    for (const [chestKey, chest] of Object.entries(state.chests)) {
      for (const item of chest.items || []) {
        if (item.name && item.name.toLowerCase().includes(query)) {
          const parsed = parseChestKey(chestKey);
          const total = Number(item.totalItems) || 0;
          const sSize = normalizeStackSize(item.stackSize);
          grandTotalItems += total;
          grandTotalShulkers += total / (SLOTS_PER_SHULKER * sSize);

          matches.push({
            chestKey,
            ...parsed,
            item,
            note: chest.note || ""
          });
        }
      }
    }

    dom.searchResultsPanel.classList.remove("hidden");

    if (matches.length === 0) {
      dom.searchSummary.className = "search-summary not-found";
      dom.searchSummary.innerHTML = `Nessun risultato trovato per "<strong>${escapeHtml(rawQuery.trim())}</strong>".`;
      dom.searchList.innerHTML = "";
      return;
    }

    matches.sort((a, b) => b.item.totalItems - a.item.totalItems);

    dom.searchSummary.className = "search-summary";
    dom.searchSummary.innerHTML = `
      <strong>Presente in magazzino</strong> (${matches.length} ${matches.length === 1 ? "posizione" : "posizioni"})<br/>
      Totale complessivo: <strong>${formatNumber(grandTotalItems)} oggetti</strong> (~<strong>${grandTotalShulkers.toFixed(2)} Shulker Box</strong>)
    `;

    dom.searchList.innerHTML = matches
      .map(
        (m) => `
      <button type="button" class="search-result-item" data-jump-chest="${escapeHtml(m.chestKey)}">
        <div class="sri-main">
          <span class="sri-name">${escapeHtml(m.item.name)}</span>
          <span class="sri-loc">${formatChestLocation(m.arm, m.side, m.modNum, m.row, m.col)}</span>
          ${m.note ? `<span class="sri-note">Nota: ${escapeHtml(m.note)}</span>` : ""}
        </div>
        <div class="sri-qty">
          <div>${formatNumber(m.item.totalItems)} ${normalizeStackSize(m.item.stackSize) === 1 ? "pz" : "u"}</div>
          <small>${formatBreakdown(m.item.totalItems, m.item.stackSize)}</small>
        </div>
      </button>
    `
      )
      .join("");

    dom.searchList.querySelectorAll("[data-jump-chest]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const chestKey = btn.dataset.jumpChest;
        const { arm, side, modNum } = parseChestKey(chestKey);
        state.highlightedModuleKey = makeModuleKey(arm, side, modNum);
        state.highlightedChestKey = chestKey;

        dom.searchResultsPanel.classList.add("hidden");
        render2DMap();
        if (scene3D.initialized) update3DModuleColors();

        if (state.currentView === "2d") {
          focusModule2D(arm, side, modNum);
        } else {
          focusModule3D(arm, side, modNum);
        }

        showToast(`Evidenziato: ${formatModuleTitle(arm, side, modNum)}`);
      });
    });
  }

  // ==================== ESPORTA / IMPORTA JSON ====================
  function exportJSON() {
    const payload = {
      exportedAt: new Date().toISOString(),
      version: 2,
      chests: state.chests
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const dateStr = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `minecraft-mega-storage-${dateStr}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("Backup JSON esportato.");
  }

  function importJSONFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const parsed = JSON.parse(e.target.result);
        const importedChests = parsed.chests && typeof parsed.chests === "object" ? parsed.chests : parsed;
        if (!importedChests || typeof importedChests !== "object") {
          throw new Error("Formato JSON non valido");
        }
        const ok = confirm(
          "L'importazione sostituirà l'inventario attuale con quello del file JSON. Vuoi continuare?"
        );
        if (!ok) return;
        await replaceEntireWarehouse(importedChests);
        showToast("Backup JSON importato correttamente!");
      } catch (err) {
        console.error(err);
        showToast("File JSON non valido o corrotto.", true);
      }
    };
    reader.readAsText(file);
  }

  // ==================== BINDING EVENTI ====================
  function bindEvents() {
    dom.btnView2D.addEventListener("click", () => switchView("2d"));
    dom.btnView3D.addEventListener("click", () => switchView("3d"));
    dom.btnResetCamera3D.addEventListener("click", resetCamera3D);

    // Zoom 2D
    dom.btnZoomOut.addEventListener("click", () => setZoom2D(state.zoom2D - 0.15));
    dom.btnZoomIn.addEventListener("click", () => setZoom2D(state.zoom2D + 0.15));
    dom.btnZoomReset.addEventListener("click", () => setZoom2D(1));

    // Ricerca
    dom.globalSearch.addEventListener("input", (e) => runSearch(e.target.value));
    dom.globalSearch.addEventListener("focus", () => {
      if (dom.globalSearch.value.trim() !== "") {
        dom.searchResultsPanel.classList.remove("hidden");
      }
    });
    dom.clearSearchBtn.addEventListener("click", () => {
      dom.globalSearch.value = "";
      runSearch("");
      dom.globalSearch.focus();
    });
    document.addEventListener("click", (e) => {
      if (!e.target.closest(".search-wrapper")) {
        dom.searchResultsPanel.classList.add("hidden");
      }
    });

    // Export / Import
    dom.btnExport.addEventListener("click", exportJSON);
    dom.btnImport.addEventListener("click", () => dom.importFileInput.click());
    dom.importFileInput.addEventListener("change", (e) => {
      importJSONFile(e.target.files[0]);
      e.target.value = "";
    });

    // Modale
    dom.closeModalBtn.addEventListener("click", closeModuleModal);
    dom.moduleModal.addEventListener("click", (e) => {
      if (e.target === dom.moduleModal) closeModuleModal();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !dom.moduleModal.classList.contains("hidden")) {
        closeModuleModal();
      }
    });

    // Selettore colore
    dom.chestColorPicker.querySelectorAll(".color-dot").forEach((dot) => {
      dot.addEventListener("click", () => {
        dom.chestColorPicker.querySelectorAll(".color-dot").forEach((d) => d.classList.remove("active"));
        dot.classList.add("active");
      });
    });

    // Salva nota e colore
    dom.btnSaveMeta.addEventListener("click", async () => {
      if (!state.selectedChestKey) return;
      const existing = state.chests[state.selectedChestKey] || { items: [] };
      const activeDot = dom.chestColorPicker.querySelector(".color-dot.active");
      const color = activeDot ? activeDot.dataset.color : "none";
      const note = dom.chestNoteInput.value.trim();
      await saveChest(state.selectedChestKey, { ...existing, note, color });
      showToast("Nota e categoria colore salvate.");
    });

    // Svuota chest
    dom.btnClearChest.addEventListener("click", async () => {
      if (!state.selectedChestKey) return;
      const ok = confirm("Vuoi svuotare completamente questa double chest?");
      if (!ok) return;
      await saveChest(state.selectedChestKey, { note: "", color: "none", items: [] });
      resetItemForm();
      showToast("Double chest svuotata.");
    });

    // Calcolo live nel form oggetto
    dom.itemQtyInput.addEventListener("input", updateCalcPreview);
    dom.itemUnitSelect.addEventListener("change", updateCalcPreview);
    dom.itemStackSizeSelect.addEventListener("change", updateCalcPreview);
    dom.btnCancelEditItem.addEventListener("click", resetItemForm);

    // Submit form aggiunta/modifica oggetto
    dom.itemForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!state.selectedChestKey) return;

      const name = dom.itemNameInput.value.trim();
      const inputValue = Number(dom.itemQtyInput.value);
      const inputUnit = dom.itemUnitSelect.value;
      const stackSize = normalizeStackSize(dom.itemStackSizeSelect.value);
      const totalItems = calculateTotalItems(inputValue, inputUnit, stackSize);

      if (!name || totalItems <= 0) {
        showToast("Inserisci un nome valido e una quantità maggiore di 0.", true);
        return;
      }

      const existing = state.chests[state.selectedChestKey] || { note: "", color: "none", items: [] };
      const items = [...(existing.items || [])];
      const editId = dom.editingItemId.value;

      if (editId) {
        const idx = items.findIndex((i) => i.id === editId);
        if (idx !== -1) {
          items[idx] = { id: editId, name, inputValue, inputUnit, stackSize, totalItems };
        }
      } else {
        items.push({
          id: `itm_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          name,
          inputValue,
          inputUnit,
          stackSize,
          totalItems
        });
      }

      const activeDot = dom.chestColorPicker.querySelector(".color-dot.active");
      const color = activeDot ? activeDot.dataset.color : existing.color || "none";
      const note = dom.chestNoteInput.value.trim();

      await saveChest(state.selectedChestKey, { note, color, items });
      resetItemForm();
      showToast(editId ? "Oggetto aggiornato." : "Oggetto aggiunto alla chest.");
    });
  }

  // ==================== AVVIO ====================
  build2DMapOnce();
  bindEvents();
  initStorage();
})();
