(() => {
  "use strict";

  // ==================== COSTANTI STRUTTURA ====================
  const ARMS = [
    { id: "north", label: "Nord", short: "N" },
    { id: "south", label: "Sud", short: "S" },
    { id: "east", label: "Est", short: "E" },
    { id: "west", label: "Ovest", short: "O" }
  ];
  const ARM_LABELS = { north: "Nord", south: "Sud", east: "Est", west: "Ovest" };
  const MODULES_PER_ARM = 15;
  const GRID_ROWS = 5;
  const GRID_COLS = 5;
  const CHESTS_PER_MODULE = GRID_ROWS * GRID_COLS; // 25
  const STACKS_PER_SHULKER = 27;
  const LOCAL_STORAGE_KEY = "mc_mega_storage_data_v1";

  // ==================== STATO APPLICAZIONE ====================
  const state = {
    chests: {}, // { "north_3_2_4": { note, color, updatedAt, items: [...] } }
    currentView: "2d", // "2d" | "3d"
    selectedModule: null, // { arm, moduleNum }
    selectedChestKey: null,
    highlightedModuleKey: null, // "north_3"
    highlightedChestKey: null,  // "north_3_2_4"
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
  function makeModuleKey(arm, modNum) {
    return `${arm}_${modNum}`;
  }

  function makeChestKey(arm, modNum, row, col) {
    return `${arm}_${modNum}_${row}_${col}`;
  }

  function parseChestKey(key) {
    const [arm, mod, row, col] = key.split("_");
    return { arm, modNum: Number(mod), row: Number(row), col: Number(col) };
  }

  function formatChestLocation(arm, modNum, row, col) {
    return `${ARM_LABELS[arm]} - Modulo ${modNum} - Riga ${row}, Colonna ${col}`;
  }

  function normalizeChestsData(raw) {
    const clean = {};
    if (!raw || typeof raw !== "object") return clean;
    for (const [key, val] of Object.entries(raw)) {
      if (!val || typeof val !== "object") continue;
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
          items
        };
      }
    }
    return clean;
  }

  function calculateTotalItems(qty, unit, stackSize) {
    const num = Number(qty);
    const sSize = Number(stackSize) === 16 ? 16 : 64;
    if (!Number.isFinite(num) || num <= 0) return 0;
    if (unit === "stacks") return Math.round(num * sSize);
    if (unit === "shulkers") return Math.round(num * STACKS_PER_SHULKER * sSize);
    return Math.round(num);
  }

  function formatNumber(n) {
    return new Intl.NumberFormat("it-IT").format(Math.round(n));
  }

  function formatBreakdown(totalItems, stackSize = 64) {
    const sSize = Number(stackSize) === 16 ? 16 : 64;
    const perShulker = STACKS_PER_SHULKER * sSize;
    const shulkers = Math.floor(totalItems / perShulker);
    const remAfterShulkers = totalItems % perShulker;
    const stacks = Math.floor(remAfterShulkers / sSize);
    const items = remAfterShulkers % sSize;

    const parts = [];
    if (shulkers > 0) parts.push(`${shulkers} SB`);
    if (stacks > 0) parts.push(`${stacks} st`);
    if (items > 0 || parts.length === 0) parts.push(`${items} u`);
    return parts.join(" + ");
  }

  function formatCompactQty(totalItems, stackSize = 64) {
    const sSize = Number(stackSize) === 16 ? 16 : 64;
    const perShulker = STACKS_PER_SHULKER * sSize;
    if (totalItems >= perShulker) {
      const sb = (totalItems / perShulker).toFixed(totalItems % perShulker === 0 ? 0 : 1);
      return `${sb} SB`;
    }
    if (totalItems >= sSize) {
      const st = (totalItems / sSize).toFixed(totalItems % sSize === 0 ? 0 : 1);
      return `${st} st`;
    }
    return `${formatNumber(totalItems)}`;
  }

  function getModuleStats(arm, modNum) {
    let occupiedChests = 0;
    let totalItems = 0;
    for (let r = 1; r <= GRID_ROWS; r++) {
      for (let c = 1; c <= GRID_COLS; c++) {
        const chest = state.chests[makeChestKey(arm, modNum, r, c)];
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

        // Monitoraggio stato connessione Firebase
        firebase.database().ref(".info/connected").on("value", (snap) => {
          if (snap.val() === true) {
            dom.syncBadge.className = "sync-badge live";
            dom.syncText.textContent = "Firebase Live (condiviso)";
          } else {
            dom.syncBadge.className = "sync-badge";
            dom.syncText.textContent = "Connessione a Firebase...";
          }
        });

        // Ascolto aggiornamenti in tempo reale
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

    // Fallback locale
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
        const { arm, modNum } = parseChestKey(key);
        activeModules.add(makeModuleKey(arm, modNum));
        for (const it of chest.items) {
          totalItems += Number(it.totalItems) || 0;
          if (it.name) uniqueNames.add(it.name.trim().toLowerCase());
        }
      }
    }

    dom.statOccupiedChests.textContent = `${formatNumber(occupiedChests)} / 1.500`;
    dom.statActiveModules.textContent = `${activeModules.size} / 60`;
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
      const track = document.getElementById(`track-${arm.id}`);
      track.innerHTML = "";
      for (let mod = 1; mod <= MODULES_PER_ARM; mod++) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "module-btn";
        btn.id = `mod2d-${arm.id}-${mod}`;
        btn.dataset.arm = arm.id;
        btn.dataset.mod = String(mod);
        btn.title = `${arm.label} — Modulo ${mod}`;
        btn.innerHTML = `<span class="mod-num">${mod}</span><span class="mod-count">0/25</span>`;
        btn.addEventListener("click", () => openModuleModal(arm.id, mod));
        track.appendChild(btn);
      }
    }
  }

  function render2DMap() {
    for (const arm of ARMS) {
      for (let mod = 1; mod <= MODULES_PER_ARM; mod++) {
        const btn = document.getElementById(`mod2d-${arm.id}-${mod}`);
        if (!btn) continue;
        const { occupiedChests } = getModuleStats(arm.id, mod);
        const modKey = makeModuleKey(arm.id, mod);

        btn.classList.toggle("populated", occupiedChests > 0 && occupiedChests < CHESTS_PER_MODULE);
        btn.classList.toggle("full", occupiedChests >= CHESTS_PER_MODULE);
        btn.classList.toggle("highlighted", state.highlightedModuleKey === modKey);
        btn.querySelector(".mod-count").textContent = `${occupiedChests}/25`;
      }
    }
  }

  function focusModule2D(arm, modNum) {
    const btn = document.getElementById(`mod2d-${arm}-${modNum}`);
    if (btn) {
      btn.scrollIntoView({ behavior: "smooth", block: "center", inline: "center" });
    }
  }

  // ==================== VISTA 3D (THREE.JS) ====================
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
    scene.background = new THREE.Color(0x0b0e14);
    scene.fog = new THREE.FogExp2(0x0b0e14, 0.0085);

    const camera = new THREE.PerspectiveCamera(45, width / height, 0.5, 400);
    camera.position.set(36, 42, 46);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const controls = new THREE.OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.maxPolarAngle = Math.PI / 2 - 0.05;
    controls.minDistance = 12;
    controls.maxDistance = 130;
    controls.target.set(0, 0, 0);

    // Luci
    const ambient = new THREE.AmbientLight(0xdbeafe, 0.65);
    scene.add(ambient);

    const dirLight = new THREE.DirectionalLight(0xffffff, 0.85);
    dirLight.position.set(30, 60, 25);
    scene.add(dirLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.35);
    rimLight.position.set(-40, 20, -40);
    scene.add(rimLight);

    // Griglia pavimentazione
    const gridHelper = new THREE.GridHelper(130, 65, 0x1e293b, 0x131a26);
    gridHelper.position.y = -0.02;
    scene.add(gridHelper);

    // Hub Centrale
    const hubGeo = new THREE.BoxGeometry(5.2, 1.2, 5.2);
    const hubMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      emissive: 0x064e3b,
      emissiveIntensity: 0.45,
      roughness: 0.5,
      metalness: 0.2
    });
    const hubMesh = new THREE.Mesh(hubGeo, hubMat);
    hubMesh.position.set(0, 0.6, 0);
    scene.add(hubMesh);

    // Faro centrale decorativo (Beacon style)
    const beaconGeo = new THREE.BoxGeometry(1.4, 1.8, 1.4);
    const beaconMat = new THREE.MeshStandardMaterial({
      color: 0x10b981,
      emissive: 0x10b981,
      emissiveIntensity: 0.65
    });
    const beacon = new THREE.Mesh(beaconGeo, beaconMat);
    beacon.position.set(0, 1.7, 0);
    scene.add(beacon);

    // Etichette cardinali 3D
    const createCompassSprite = (text, x, z) => {
      const canvas = document.createElement("canvas");
      canvas.width = 128;
      canvas.height = 64;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#10b981";
      ctx.font = "bold 40px JetBrains Mono, monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(text, 64, 32);
      const tex = new THREE.CanvasTexture(canvas);
      const mat = new THREE.SpriteMaterial({ map: tex, transparent: true });
      const sprite = new THREE.Sprite(mat);
      sprite.position.set(x, 3.2, z);
      sprite.scale.set(5, 2.5, 1);
      scene.add(sprite);
    };

    const startOffset = 5.2;
    const spacing = 2.85;
    const endDist = startOffset + MODULES_PER_ARM * spacing + 2.5;

    createCompassSprite("NORD", 0, -endDist);
    createCompassSprite("SUD", 0, endDist);
    createCompassSprite("EST", endDist, 0);
    createCompassSprite("OVEST", -endDist, 0);

    // Creazione 60 moduli (4 bracci x 15)
    const modGeoNS = new THREE.BoxGeometry(4.2, 2.2, 2.3);
    const modGeoEW = new THREE.BoxGeometry(2.3, 2.2, 4.2);

    for (const arm of ARMS) {
      for (let mod = 1; mod <= MODULES_PER_ARM; mod++) {
        const dist = startOffset + (mod - 1) * spacing;
        let x = 0;
        let z = 0;
        let geo = modGeoNS;

        if (arm.id === "north") {
          z = -dist;
        } else if (arm.id === "south") {
          z = dist;
        } else if (arm.id === "east") {
          x = dist;
          geo = modGeoEW;
        } else if (arm.id === "west") {
          x = -dist;
          geo = modGeoEW;
        }

        const mat = new THREE.MeshStandardMaterial({
          color: 0x1e2636,
          roughness: 0.65,
          metalness: 0.15
        });

        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(x, 1.1, z);
        mesh.userData = {
          arm: arm.id,
          modNum: mod,
          modKey: makeModuleKey(arm.id, mod)
        };

        // Bordo wireframe sottile per leggibilità
        const edges = new THREE.EdgesGeometry(geo);
        const line = new THREE.LineSegments(
          edges,
          new THREE.LineBasicMaterial({ color: 0x334155, transparent: true, opacity: 0.65 })
        );
        mesh.add(line);

        scene.add(mesh);
        scene3D.moduleMeshes.push(mesh);
        scene3D.meshByKey[mesh.userData.modKey] = mesh;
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

    // Eventi interazione 3D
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
        const { arm, modNum } = hitMesh.userData;
        const { occupiedChests } = getModuleStats(arm, modNum);
        dom.tooltip3D.textContent = `${ARM_LABELS[arm]} — Modulo ${modNum} (${occupiedChests}/25 chest)`;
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
      if (Math.hypot(dx, dy) > 6) return; // Era un trascinamento camera, non un clic

      const rect = el.getBoundingClientRect();
      scene3D.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      scene3D.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      scene3D.raycaster.setFromCamera(scene3D.pointer, scene3D.camera);
      const hits = scene3D.raycaster.intersectObjects(scene3D.moduleMeshes, false);
      if (hits.length > 0) {
        const { arm, modNum } = hits[0].object.userData;
        openModuleModal(arm, modNum);
      }
    });

    // Resize responsive
    window.addEventListener("resize", handle3DResize);

    // Loop animazione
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
      const { arm, modNum, modKey } = mesh.userData;
      const { occupiedChests } = getModuleStats(arm, modNum);
      const isHighlighted = state.highlightedModuleKey === modKey;
      const isHovered = scene3D.hoveredMesh === mesh;

      let colorHex = 0x1e2636;
      let emissiveHex = 0x000000;
      let emissiveIntensity = 0;

      if (occupiedChests >= CHESTS_PER_MODULE) {
        colorHex = 0x10b981;
        emissiveHex = 0x065f46;
        emissiveIntensity = 0.45;
      } else if (occupiedChests > 0) {
        colorHex = 0x0f766e;
        emissiveHex = 0x115e59;
        emissiveIntensity = 0.3;
      }

      if (isHighlighted) {
        colorHex = 0xf59e0b;
        emissiveHex = 0xd97706;
        emissiveIntensity = 0.7;
      } else if (isHovered) {
        colorHex = 0x38bdf8;
        emissiveHex = 0x0284c7;
        emissiveIntensity = 0.5;
      }

      mesh.material.color.setHex(colorHex);
      mesh.material.emissive.setHex(emissiveHex);
      mesh.material.emissiveIntensity = emissiveIntensity;

      // Altezza proporzionale al riempimento
      const fillRatio = occupiedChests / CHESTS_PER_MODULE;
      const scaleY = 1 + fillRatio * 0.55;
      mesh.scale.y = scaleY;
      mesh.position.y = 1.1 * scaleY;
    }
  }

  function focusModule3D(arm, modNum) {
    if (!scene3D.initialized) return;
    const mesh = scene3D.meshByKey[makeModuleKey(arm, modNum)];
    if (!mesh) return;
    const targetPos = mesh.position.clone();
    const camPos = new THREE.Vector3(targetPos.x + 14, 18, targetPos.z + 16);
    scene3D.cameraTargetAnim = { targetPos, camPos };
  }

  function resetCamera3D() {
    if (!scene3D.initialized) return;
    scene3D.cameraTargetAnim = {
      targetPos: new THREE.Vector3(0, 0, 0),
      camPos: new THREE.Vector3(36, 42, 46)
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
  function openModuleModal(arm, modNum, preselectChestKey = null) {
    state.selectedModule = { arm, modNum };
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
    const { arm, modNum } = state.selectedModule;
    const { occupiedChests, totalItems } = getModuleStats(arm, modNum);

    dom.modalTitle.textContent = `${ARM_LABELS[arm]} — Modulo ${modNum}`;
    dom.modalSubtitle.textContent = `${occupiedChests} / 25 Double Chest occupate • ${formatNumber(totalItems)} oggetti totali`;

    // Render griglia 5x5
    dom.chestGrid5x5.innerHTML = "";
    for (let r = 1; r <= GRID_ROWS; r++) {
      for (let c = 1; c <= GRID_COLS; c++) {
        const key = makeChestKey(arm, modNum, r, c);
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

    const { arm, modNum, row, col } = parseChestKey(state.selectedChestKey);
    dom.editorChestCoord.textContent = formatChestLocation(arm, modNum, row, col);

    const chest = state.chests[state.selectedChestKey] || { note: "", color: "none", items: [] };
    dom.chestNoteInput.value = chest.note || "";

    // Selettore colore
    const activeColor = chest.color || "none";
    dom.chestColorPicker.querySelectorAll(".color-dot").forEach((dot) => {
      dot.classList.toggle("active", dot.dataset.color === activeColor);
    });

    // Lista oggetti nella chest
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
            <small>${formatNumber(it.totalItems)} oggetti (${formatBreakdown(it.totalItems, it.stackSize)}) • Stack ${it.stackSize}</small>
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

  function updateCalcPreview() {
    const qty = dom.itemQtyInput.value;
    const unit = dom.itemUnitSelect.value;
    const stackSize = Number(dom.itemStackSizeSelect.value);
    const total = calculateTotalItems(qty, unit, stackSize);
    dom.calcPreview.textContent = `Totale calcolato: ${formatNumber(total)} oggetti (${formatBreakdown(total, stackSize)})`;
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
    dom.itemUnitSelect.value = item.inputUnit || "items";
    dom.itemStackSizeSelect.value = String(item.stackSize || 64);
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
    let grandTotalShulkers64 = 0;

    for (const [chestKey, chest] of Object.entries(state.chests)) {
      for (const item of chest.items || []) {
        if (item.name && item.name.toLowerCase().includes(query)) {
          const parsed = parseChestKey(chestKey);
          const total = Number(item.totalItems) || 0;
          const sSize = Number(item.stackSize) === 16 ? 16 : 64;
          grandTotalItems += total;
          grandTotalShulkers64 += total / (STACKS_PER_SHULKER * sSize);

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
      Totale complessivo: <strong>${formatNumber(grandTotalItems)} oggetti</strong> (~<strong>${grandTotalShulkers64.toFixed(2)} Shulker Box</strong>)
    `;

    dom.searchList.innerHTML = matches
      .map(
        (m) => `
      <button type="button" class="search-result-item" data-jump-chest="${escapeHtml(m.chestKey)}">
        <div class="sri-main">
          <span class="sri-name">${escapeHtml(m.item.name)}</span>
          <span class="sri-loc">${formatChestLocation(m.arm, m.modNum, m.row, m.col)}</span>
          ${m.note ? `<span class="sri-note">Nota: ${escapeHtml(m.note)}</span>` : ""}
        </div>
        <div class="sri-qty">
          <div>${formatNumber(m.item.totalItems)} u</div>
          <small>${formatBreakdown(m.item.totalItems, m.item.stackSize)}</small>
        </div>
      </button>
    `
      )
      .join("");

    dom.searchList.querySelectorAll("[data-jump-chest]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const chestKey = btn.dataset.jumpChest;
        const { arm, modNum } = parseChestKey(chestKey);
        state.highlightedModuleKey = makeModuleKey(arm, modNum);
        state.highlightedChestKey = chestKey;

        dom.searchResultsPanel.classList.add("hidden");
        render2DMap();
        if (scene3D.initialized) update3DModuleColors();

        if (state.currentView === "2d") {
          focusModule2D(arm, modNum);
        } else {
          focusModule3D(arm, modNum);
        }

        showToast(`Evidenziato: ${ARM_LABELS[arm]} — Modulo ${modNum} (clicca il modulo per aprire)`);
      });
    });
  }

  // ==================== ESPORTA / IMPORTA JSON ====================
  function exportJSON() {
    const payload = {
      exportedAt: new Date().toISOString(),
      version: 1,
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
    // Switch 2D / 3D
    dom.btnView2D.addEventListener("click", () => switchView("2d"));
    dom.btnView3D.addEventListener("click", () => switchView("3d"));
    dom.btnResetCamera3D.addEventListener("click", resetCamera3D);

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
      const stackSize = Number(dom.itemStackSizeSelect.value) === 16 ? 16 : 64;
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
