/**
 * TRON Evolution Game - High-Fidelity 3D Version
 */

// Scene Setup
const scene = new THREE.Scene();

// Cameras
// Main camera used for Overview and Follow P1
const camera = new THREE.PerspectiveCamera(75, 800 / 600, 0.1, 2000);
// Second camera for Split Screen P2
const cameraP2 = new THREE.PerspectiveCamera(75, 400 / 600, 0.1, 2000); // Aspect 0.5 of width

const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('gameCanvas'), antialias: true });
renderer.setSize(800, 600);
renderer.toneMapping = THREE.ReinhardToneMapping;
renderer.toneMappingExposure = 1;

// Post-Processing Composer
const composer = new THREE.EffectComposer(renderer);
const renderPass = new THREE.RenderPass(scene, camera);
composer.addPass(renderPass);

const bloomPass = new THREE.UnrealBloomPass(new THREE.Vector2(800, 600), 1.5, 0.4, 0.85);
bloomPass.threshold = 0;
bloomPass.strength = 0;
bloomPass.radius = 0;
composer.addPass(bloomPass);

// Config
const GRID_SIZE = 10;
const GRID_WIDTH = 80;
const GRID_HEIGHT = 60;
const LOGIC_INTERVAL = 1000 / 15;

// Game State
const STATE = {
    MENU: 0,
    PLAYING: 1,
    GAMEOVER: 2
};

let currentState = STATE.MENU;
let currentEra = 'classic';
let animationId;
let lastTime = 0;
let lastLogicTime = 0;

// Camera Modes
const CAMERA_MODES = {
    OVERVIEW: 'overview',
    FOLLOW: 'follow',
    SPLIT: 'split'
};
let currentCameraMode = CAMERA_MODES.OVERVIEW;

// Themes
const THEMES = {
    classic: {
        bg: 0x000000,
        gridColor: 0x0064ff,
        gridDiv: 0x222222,
        p1: 0x00FFFF,
        p2: 0xFF4500,
        wallHeight: 10,
        bloom: { strength: 0, radius: 0, threshold: 0 }
    },
    cyberpunk: {
        bg: 0x0a0a12,
        gridColor: 0x32cd32,
        gridDiv: 0x111111,
        p1: 0x9D00FF,
        p2: 0x00FF00,
        wallHeight: 15,
        bloom: { strength: 0.5, radius: 0.2, threshold: 0.1 }
    },
    legacy: {
        bg: 0x1a1a2e,
        gridColor: 0xFFD700,
        gridDiv: 0x333300,
        p1: 0xF0F8FF,
        p2: 0xFFD700,
        wallHeight: 5,
        bloom: { strength: 1.5, radius: 0.4, threshold: 0 }
    },
    evolution: {
        bg: 0x050505,
        gridColor: 0x00FFFF,
        gridDiv: 0x001133,
        p1: 0x00FFFF,
        p2: 0xFFA500,
        wallHeight: 8,
        bloom: { strength: 2.5, radius: 0.8, threshold: 0 }
    },
    ares: {
        bg: 0x1a0505,
        gridColor: 0xff0000,
        gridDiv: 0x330000,
        p1: 0xff0000,
        p2: 0xff3333,
        wallHeight: 15,
        bloom: { strength: 3.0, radius: 0.9, threshold: 0 }
    }
};

// 3D Objects
let trailsContainer = new THREE.Group();
let boundaryWalls = new THREE.Group();
scene.add(trailsContainer);
scene.add(boundaryWalls);
let p1Mesh, p2Mesh;
let gridHelper;
let floorPlane;

// Logic Grid
let grid = [];

// Players
// Added prevX/prevY for interpolation
let p1 = { x: 10, y: 30, prevX: 10, prevY: 30, dx: 1, dy: 0, dead: false, id: 1 };
let p2 = { x: 70, y: 30, prevX: 70, prevY: 30, dx: -1, dy: 0, dead: false, id: 2, isBot: false };

// Input
const keys = {};

function initLevel() {
    scene.remove(gridHelper);
    scene.remove(floorPlane);
    trailsContainer.clear();
    boundaryWalls.clear();
    if (p1Mesh) scene.remove(p1Mesh);
    if (p2Mesh) scene.remove(p2Mesh);

    const theme = THEMES[currentEra];
    scene.background = new THREE.Color(theme.bg);

    bloomPass.strength = theme.bloom.strength;
    bloomPass.radius = theme.bloom.radius;
    bloomPass.threshold = theme.bloom.threshold;

    gridHelper = new THREE.GridHelper(800, 80, theme.gridColor, theme.gridDiv);
    gridHelper.position.set(400, 0, 300);
    scene.add(gridHelper);

    const planeGeo = new THREE.PlaneGeometry(2000, 2000);
    const planeMat = new THREE.MeshBasicMaterial({ color: theme.bg, depthWrite: false });
    if (currentEra === 'evolution') {
        planeMat.color.setHex(0x0a0a0a);
    } else if (currentEra === 'ares') {
        planeMat.color.setHex(0x050000);
    }
    floorPlane = new THREE.Mesh(planeGeo, planeMat);
    floorPlane.rotation.x = -Math.PI / 2;
    floorPlane.position.y = -0.5;
    scene.add(floorPlane);

    let pGeo;
    if (currentEra === 'evolution' || currentEra === 'ares') {
        pGeo = new THREE.BoxGeometry(GRID_SIZE, GRID_SIZE, GRID_SIZE * 1.5);
    } else {
        pGeo = new THREE.BoxGeometry(GRID_SIZE, theme.wallHeight, GRID_SIZE);
    }

    const mat1 = new THREE.MeshBasicMaterial({ color: theme.p1 });
    const mat2 = new THREE.MeshBasicMaterial({ color: theme.p2 });

    p1Mesh = new THREE.Mesh(pGeo, mat1);
    p2Mesh = new THREE.Mesh(pGeo, mat2);
    scene.add(p1Mesh);
    scene.add(p2Mesh);

    grid = new Array(GRID_WIDTH).fill(0).map(() => new Array(GRID_HEIGHT).fill(0));
    p1 = { x: 10, y: Math.floor(GRID_HEIGHT / 2), prevX: 10, prevY: Math.floor(GRID_HEIGHT / 2), dx: 1, dy: 0, dead: false, id: 1 };
    p2 = { x: GRID_WIDTH - 10, y: Math.floor(GRID_HEIGHT / 2), prevX: GRID_WIDTH - 10, prevY: Math.floor(GRID_HEIGHT / 2), dx: -1, dy: 0, dead: false, id: 2, isBot: p2.isBot };

    // Initial position
    updatePlayerMeshes(0); // alpha 0

    createBoundaryWalls();
}

function createBoundaryWalls() {
    const theme = THEMES[currentEra];
    const wallHeight = theme.wallHeight;
    const thickness = GRID_SIZE;

    // Geometry for long horizontal walls (Top/Bottom)
    // Width is full width + 2*thickness to cover corners, or just full width.
    // Let's make them overlap corners nicely.
    // Top/Bottom: Wide is (GRID_WIDTH * GRID_SIZE), Depth is thickness
    const hGeo = new THREE.BoxGeometry(GRID_WIDTH * GRID_SIZE + thickness * 2, wallHeight, thickness);

    // Left/Right: Wide is thickness, Depth is (GRID_HEIGHT * GRID_SIZE)
    const vGeo = new THREE.BoxGeometry(thickness, wallHeight, GRID_HEIGHT * GRID_SIZE);

    const material = new THREE.MeshBasicMaterial({
        color: theme.gridColor,
        transparent: true,
        opacity: 0.3,
        side: THREE.DoubleSide
    });

    // Positions (Center of the wall)
    // Arena is from 0 to 800 (x), 0 to 600 (z)
    // Top: z = -thickness/2, x = 400
    const topWall = new THREE.Mesh(hGeo, material);
    topWall.position.set(400, wallHeight / 2, -thickness / 2);

    // Bottom: z = 600 + thickness/2, x = 400
    const bottomWall = new THREE.Mesh(hGeo, material);
    bottomWall.position.set(400, wallHeight / 2, 600 + thickness / 2);

    // Left: x = -thickness/2, z = 300
    const leftWall = new THREE.Mesh(vGeo, material);
    leftWall.position.set(-thickness / 2, wallHeight / 2, 300);

    // Right: x = 800 + thickness/2, z = 300
    const rightWall = new THREE.Mesh(vGeo, material);
    rightWall.position.set(800 + thickness / 2, wallHeight / 2, 300);

    boundaryWalls.add(topWall);
    boundaryWalls.add(bottomWall);
    boundaryWalls.add(leftWall);
    boundaryWalls.add(rightWall);
}

function getCameraPos(player, cam) {
    const dist = 80;
    const height = 40;
    // We should use the MESH position which is smooth
    // Find mesh for player?
    const mesh = player.id === 1 ? p1Mesh : p2Mesh;

    // Target Camera Pos
    // Use player direction to determine "Behind"
    // Note: player.dx/dy are instantaneous. 

    let tx = mesh.position.x - (player.dx * dist);
    let tz = mesh.position.z - (player.dy * dist);

    return new THREE.Vector3(tx, height, tz);
}

function updateCamera(alpha) {
    // If overview, fixed
    if (currentCameraMode === CAMERA_MODES.OVERVIEW) {
        camera.aspect = 800 / 600;
        camera.updateProjectionMatrix();
        camera.position.set(400, 500, 300);
        camera.lookAt(400, 0, 300);
        return;
    }

    if (currentCameraMode === CAMERA_MODES.FOLLOW) {
        camera.aspect = 800 / 600;
        camera.updateProjectionMatrix();
        const targetPos = getCameraPos(p1, camera);
        camera.position.lerp(targetPos, 0.15); // Smooth camera follow
        camera.lookAt(p1Mesh.position);
        return;
    }

    if (currentCameraMode === CAMERA_MODES.SPLIT) {
        // We update TWO cameras
        // Camera 1 (P1)
        camera.aspect = 400 / 600;
        camera.updateProjectionMatrix();
        const targetPos1 = getCameraPos(p1, camera);
        camera.position.lerp(targetPos1, 0.15);
        camera.lookAt(p1Mesh.position);

        // Camera 2 (P2)
        cameraP2.aspect = 400 / 600;
        cameraP2.updateProjectionMatrix();
        const targetPos2 = getCameraPos(p2, cameraP2);
        cameraP2.position.lerp(targetPos2, 0.15);
        cameraP2.lookAt(p2Mesh.position);
    }
}

function updatePlayerMeshes(alpha) {
    // Interpolate Visual Position
    // Lerp between prev * GRID_SIZE and curr * GRID_SIZE

    const p1CurrX = p1.x * GRID_SIZE + GRID_SIZE / 2;
    const p1CurrY = p1.y * GRID_SIZE + GRID_SIZE / 2;
    const p1PrevX = p1.prevX * GRID_SIZE + GRID_SIZE / 2;
    const p1PrevY = p1.prevY * GRID_SIZE + GRID_SIZE / 2;

    const p2CurrX = p2.x * GRID_SIZE + GRID_SIZE / 2;
    const p2CurrY = p2.y * GRID_SIZE + GRID_SIZE / 2;
    const p2PrevX = p2.prevX * GRID_SIZE + GRID_SIZE / 2;
    const p2PrevY = p2.prevY * GRID_SIZE + GRID_SIZE / 2;

    // Simple lerp
    // If wrapping were possible, this lerp would be weird, but here we die at walls.

    p1Mesh.position.x = p1PrevX + (p1CurrX - p1PrevX) * alpha;
    p1Mesh.position.z = p1PrevY + (p1CurrY - p1PrevY) * alpha;
    p1Mesh.position.y = THEMES[currentEra].wallHeight / 2;

    p2Mesh.position.x = p2PrevX + (p2CurrX - p2PrevX) * alpha;
    p2Mesh.position.z = p2PrevY + (p2CurrY - p2PrevY) * alpha;
    p2Mesh.position.y = THEMES[currentEra].wallHeight / 2;

    // Rotate bikes 
    // Rotation is harder to interpolate nicely without quaternions, 
    // but snapping rotation is usually fine for Tron bikes.
    if (currentEra === 'evolution' || currentEra === 'ares') {
        if (p1.dx === 1) p1Mesh.rotation.y = Math.PI / 2;
        else if (p1.dx === -1) p1Mesh.rotation.y = -Math.PI / 2;
        else if (p1.dy === 1) p1Mesh.rotation.y = 0;
        else if (p1.dy === -1) p1Mesh.rotation.y = Math.PI;

        if (p2.dx === 1) p2Mesh.rotation.y = Math.PI / 2;
        else if (p2.dx === -1) p2Mesh.rotation.y = -Math.PI / 2;
        else if (p2.dy === 1) p2Mesh.rotation.y = 0;
        else if (p2.dy === -1) p2Mesh.rotation.y = Math.PI;
    }
}

function createTrail(p, colorHex) {
    const theme = THEMES[currentEra];
    const geometry = new THREE.BoxGeometry(GRID_SIZE, theme.wallHeight, GRID_SIZE);
    const material = new THREE.MeshBasicMaterial({ color: colorHex });
    const mesh = new THREE.Mesh(geometry, material);
    // Trail should be snapped to grid exactly where we WERE
    // Use p.prevX/Y ? No, trail is left at the cell we just vacated/occupied
    // The visual trail should appear at p.x, p.y AFTER we move? 
    // In logic: "Leave Trail BEFORE moving". So we are at x,y. We leave trail at x,y. Then we move to x+dx, y+dy.
    // So trail is at p.x, p.y.
    mesh.position.set(p.x * GRID_SIZE + GRID_SIZE / 2, theme.wallHeight / 2, p.y * GRID_SIZE + GRID_SIZE / 2);
    trailsContainer.add(mesh);
}

function updateBot(p) {
    // Check if next move triggers collision
    const nextX = p.x + p.dx;
    const nextY = p.y + p.dy;

    if (checkCollision({ x: nextX, y: nextY })) {
        // Will crash, find safe turn
        const safeMoves = [];

        // Try Left, Right relative to current (or just all 4 cardinals minus U-turn)
        // Cardinals: [0, -1], [0, 1], [-1, 0], [1, 0]
        const moves = [
            { dx: 0, dy: -1 }, { dx: 0, dy: 1 }, { dx: -1, dy: 0 }, { dx: 1, dy: 0 }
        ];

        for (let m of moves) {
            // Don't suicide (U-turn)
            if (m.dx === -p.dx && m.dy === -p.dy) continue;

            if (!checkCollision({ x: p.x + m.dx, y: p.y + m.dy })) {
                safeMoves.push(m);
            }
        }

        if (safeMoves.length > 0) {
            // Pick random safe move
            const move = safeMoves[Math.floor(Math.random() * safeMoves.length)];
            p.dx = move.dx;
            p.dy = move.dy;
        }
        // If no safe moves, we accept death
    } else {
        // 5% chance to randomly turn if safe, to be aggressive or unpredictable
        if (Math.random() < 0.05) {
            const moves = [
                { dx: 0, dy: -1 }, { dx: 0, dy: 1 }, { dx: -1, dy: 0 }, { dx: 1, dy: 0 }
            ];
            const safeMoves = [];
            for (let m of moves) {
                if (m.dx === -p.dx && m.dy === -p.dy) continue;
                if (m.dx === p.dx && m.dy === p.dy) continue; // Don't pick same
                if (!checkCollision({ x: p.x + m.dx, y: p.y + m.dy })) {
                    safeMoves.push(m);
                }
            }
            if (safeMoves.length > 0) {
                const move = safeMoves[Math.floor(Math.random() * safeMoves.length)];
                p.dx = move.dx;
                p.dy = move.dy;
            }
        }
    }
}

// Logic
function updateLogic() {
    if (currentState !== STATE.PLAYING) return;

    // Apply Buffered Inputs
    if (p1.pendingTurn) {
        if (p1.pendingTurn === 'left') {
            // Turn Left (CCW): (dx, dy) -> (dy, -dx)
            const oldDx = p1.dx;
            p1.dx = p1.dy;
            p1.dy = -oldDx;
        } else if (p1.pendingTurn === 'right') {
            // Turn Right (CW): (dx, dy) -> (-dy, dx)
            const oldDx = p1.dx;
            p1.dx = -p1.dy;
            p1.dy = oldDx;
        }
        p1.pendingTurn = null; // Clear buffer
    }

    if (p2.isBot) {
        updateBot(p2);
    } else if (p2.pendingTurn) {
        if (p2.pendingTurn === 'left') {
            const oldDx = p2.dx;
            p2.dx = p2.dy;
            p2.dy = -oldDx;
        } else if (p2.pendingTurn === 'right') {
            const oldDx = p2.dx;
            p2.dx = -p2.dy;
            p2.dy = oldDx;
        }
        p2.pendingTurn = null;
    }

    // Store Prev
    p1.prevX = p1.x;
    p1.prevY = p1.y;
    p2.prevX = p2.x;
    p2.prevY = p2.y;

    // Leave Trail
    createTrail(p1, THEMES[currentEra].p1);
    createTrail(p2, THEMES[currentEra].p2);

    // Mark Grid
    if (grid[p1.x]) grid[p1.x][p1.y] = 1;
    if (grid[p2.x]) grid[p2.x][p2.y] = 1;

    // Move
    p1.x += p1.dx;
    p1.y += p1.dy;
    p2.x += p2.dx;
    p2.y += p2.dy;

    // Collision
    const p1Hit = checkCollision(p1);
    const p2Hit = checkCollision(p2);

    if (p1Hit || p2Hit) {
        p1.dead = p1Hit;
        p2.dead = p2Hit;
        if (p1.x === p2.x && p1.y === p2.y) { p1.dead = true; p2.dead = true; }
        gameOver();
    }
}

function checkCollision(p) {
    if (p.x < 0 || p.x >= GRID_WIDTH || p.y < 0 || p.y >= GRID_HEIGHT) return true;
    if (grid[p.x] && grid[p.x][p.y] === 1) return true;
    return false;
}

function gameOver() {
    currentState = STATE.GAMEOVER;
    let winnerText = "";
    if (p1.dead && p2.dead) winnerText = "DRAW";
    else if (p1.dead) winnerText = "PLAYER 2 WINS";
    else winnerText = "PLAYER 1 WINS";

    document.getElementById('winner-text').innerText = winnerText;
    document.getElementById('ui-overlay').classList.remove('hidden');
    document.getElementById('game-over-screen').classList.remove('hidden');
}

function loop(timestamp) {
    animationId = requestAnimationFrame(loop);

    if (!lastTime) lastTime = timestamp;
    // Cap accumulation to avoid spiral of death

    // Logic Lockstep with Interpolation
    // We update logic at 15fps. (Every 66.6ms)
    // We render at Screen FPS.
    // timestamp is now. lastLogicTime is when we last updated logic.

    if (currentState === STATE.PLAYING) {
        // Simple accumulation
        const timeSinceLogic = timestamp - lastLogicTime;

        if (timeSinceLogic > LOGIC_INTERVAL) {
            updateLogic();
            lastLogicTime = timestamp;
            // timeSinceLogic = 0 roughly, effectively
        }

        // Calculate Alpha for interpolation
        // alpha = (time since last update) / LOGIC_INTERVAL
        // Valid range [0, 1]
        let alpha = (timestamp - lastLogicTime) / LOGIC_INTERVAL;
        if (alpha > 1) alpha = 1;

        updatePlayerMeshes(alpha);
        updateCamera(alpha);
    }

    // Rendering
    if (currentCameraMode === CAMERA_MODES.SPLIT) {
        // Split Screen Render - Bypass Composer for simplicity or handle manually
        // To keep bloom effectively would require 2 passes.
        // Let's just render standard for split screen.
        renderer.setScissorTest(true);

        // Left (P1)
        renderer.setScissor(0, 0, 400, 600);
        renderer.setViewport(0, 0, 400, 600);
        renderer.render(scene, camera);

        // Right (P2)
        renderer.setScissor(400, 0, 400, 600);
        renderer.setViewport(400, 0, 400, 600);
        renderer.render(scene, cameraP2);

        renderer.setScissorTest(false);
    } else {
        // Normal Full Screen Render
        // We use composer if bloom is on
        renderer.setViewport(0, 0, 800, 600);

        composer.render();
    }
}

// Init & Input
window.addEventListener('keydown', e => {
    keys[e.key] = true;
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " "].indexOf(e.code) > -1) e.preventDefault();

    // Player 1 Relative Inputs
    if (e.key.toLowerCase() === 'a') p1.pendingTurn = 'left';
    if (e.key.toLowerCase() === 'd') p1.pendingTurn = 'right';

    // Player 2 Relative Inputs (Only if not bot)
    if (!p2.isBot) {
        if (e.key === 'ArrowLeft') p2.pendingTurn = 'left';
        if (e.key === 'ArrowRight') p2.pendingTurn = 'right';
    }

    if (e.key.toLowerCase() === 'c') {
        toggleCamera();
    }
    if (e.key.toLowerCase() === 'b') {
        toggleBot();
    }
});
window.addEventListener('keyup', e => keys[e.key] = false);

function toggleCamera() {
    const camBtn = document.getElementById('camera-btn');
    if (currentCameraMode === CAMERA_MODES.OVERVIEW) {
        currentCameraMode = CAMERA_MODES.FOLLOW;
        camBtn.innerText = "CAMERA: FOLLOW P1 (C)";
    } else if (currentCameraMode === CAMERA_MODES.FOLLOW) {
        currentCameraMode = CAMERA_MODES.SPLIT;
        camBtn.innerText = "CAMERA: SPLIT SCREEN (C)";
    } else {
        currentCameraMode = CAMERA_MODES.OVERVIEW;
        camBtn.innerText = "CAMERA: OVERVIEW (C)";
    }
}

function toggleBot() {
    p2.isBot = !p2.isBot;
    const btn = document.getElementById('bot-btn');
    btn.innerText = `BOT: ${p2.isBot ? "ON" : "OFF"} (B)`;
}

// UI Logic
document.querySelectorAll('.era-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
        document.querySelectorAll('.era-btn').forEach(b => b.classList.remove('active'));
        e.target.classList.add('active');
        currentEra = e.target.dataset.era;
    });
});

document.getElementById('camera-btn').addEventListener('click', toggleCamera);
document.getElementById('bot-btn').addEventListener('click', toggleBot);

function startGame(mode) {
    // Mode: '1p' or '2p'
    if (mode === '1p') {
        // Force Bot On
        p2.isBot = true;
    } else {
        // Force Bot Off
        p2.isBot = false;
    }
    // Update UI
    document.getElementById('bot-btn').innerText = `BOT: ${p2.isBot ? "ON" : "OFF"} (B)`;

    initLevel();
    currentState = STATE.PLAYING;
    document.getElementById('ui-overlay').classList.add('hidden');
    document.getElementById('menu-screen').style.display = 'none';
    document.getElementById('game-over-screen').classList.add('hidden');

    lastLogicTime = performance.now();
    loop(lastLogicTime);
}

document.getElementById('start-1p-btn').addEventListener('click', () => startGame('1p'));
document.getElementById('start-2p-btn').addEventListener('click', () => startGame('2p'));

document.getElementById('restart-btn').addEventListener('click', () => {
    // Restart with same settings? Or go to menu? User requested "Rethink us with starting from main menu" sound like.
    // Let's go to menu on restart or have a "Menu" button.
    // restart-btn currently re-inits. Let's keep it re-init same mode.
    startGame(p2.isBot ? '1p' : '2p');
});
document.getElementById('menu-btn').addEventListener('click', () => {
    currentState = STATE.MENU;
    document.getElementById('ui-overlay').classList.remove('hidden');
    document.getElementById('menu-screen').style.display = 'block';
    document.getElementById('game-over-screen').classList.add('hidden');
});

const ambientLight = new THREE.AmbientLight(0xffffff, 0.5);
scene.add(ambientLight);
const dirLight = new THREE.DirectionalLight(0xffffff, 0.8);
dirLight.position.set(100, 500, 100);
scene.add(dirLight);

renderer.render(scene, camera);
