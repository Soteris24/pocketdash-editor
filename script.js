// PocketTile: a level editor for Pocket Dash. A fork of FamiTile, Nerdboy's editor for Famidash.
function sleep(t) {return new Promise(resolve => setTimeout(resolve, t))};
function gid(x) {return document.getElementById(x)};
function gcl(x) {return document.getElementsByClassName(x)[0]};
function mod(a,b) { return ((a%b)+b)%b };
function dispToGrid(x,y) {return [Math.floor((x-camera.x)/camera.z/cellSize),Math.floor((y-camera.y)/camera.z/cellSize)]};
function dispToPx(x,y) {return [(x-camera.x)/camera.z/cellSize*16,(y-camera.y)/camera.z/cellSize*16]};
function pinchDist(a,b) {return Math.sqrt((a.clientX-b.clientX)**2 + (a.clientY-b.clientY)**2)};

for (let el of [
    'canvas', 'parallaxCanvas', 'groundCanvas', 'attemptCanvas', 'setBg', 'setG', 'gameCanvas', 'imageCanvas', 'gmdCanvas', 'widthInput', 'heightInput', 'widthText', 'heightText'
]) {window[el] = gid(el)};
canvas.width = window.innerWidth;
canvas.height = window.innerHeight-240;
setBg.width = setG.width = 280;
setBg.height = setG.height = 70;
gmdCanvas.width = canvas.width;
gmdCanvas.height = canvas.height;
const ctx = canvas.getContext('2d');
const parallaxCtx = parallaxCanvas.getContext('2d', {willReadFrequently: true});
const groundCtx = groundCanvas.getContext('2d', {willReadFrequently: true});
const attemptCtx = attemptCanvas.getContext('2d', {willReadFrequently: true});
const setBgCtx = setBg.getContext('2d');
const setGCtx = setG.getContext('2d');
const gameCtx = gameCanvas.getContext('2d');
const imageCtx = imageCanvas.getContext('2d');
for (let context of [ctx, parallaxCtx, groundCtx, attemptCtx, setBgCtx, setGCtx, gameCtx, imageCtx]) context.imageSmoothingEnabled = false;

const loadImage = src => new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`${src} could not be loaded.`));
    img.src = src;
});

let fileHandle, autosaveTimeout;
let openTab = 0;
let tool = 0; //pen, line, rect, fill, move, structure, insert, startpos
let camera = {x: 40, y: 0, z: 1.01};
let selectedTile = 84; // -1: the eraser
let brushFlags = 0; // how the selected object is turned
let brushHalf = [0,0]; // half a block right, half a block down
let brushLayer = 'Layer 1';
let selection = false; // what's inside selectedArea: {w, h, cells, objects}
let selectedArea = false;
let moving = false; // what the move tool holds
let erased = ''; // the last half block the eraser was on: once each
let layerShown = [true,true];
let history = [];
let historyIndex = -1;
const prefNames = ['autosave','gridline','attempt','colorPreview','shadow','pathline','fixSongDrift','gameSprites'];
let prefs = [1,1,1,1,0,1,1,1];
let colourLists = null; // the level's colours along the way, found again after a change
let playtesting = false;
let playtestState = {x:0,y:0,playerX:0};
let playtestScroll = [0,0];
const levelSong = new Audio();
let gmdRenderer, gmd;
const cellSize = 40;
let game, sheet, sheetPixels, patterns, spriteSheet, spritePixels; // Pocket Dash's art (pocketdash/, made by the game's tools/slot/make_web.py)
let level = newLevel();
try {
    const saved = JSON.parse(localStorage.getItem('pocketdash_editor_prefs'));
    if (saved?.length <= prefs.length) prefs = [...saved,...prefs.slice(saved.length)];
} catch {};
for (let i = 0; i < prefs.length; i++) gid(prefNames[i]+'Enable').checked = prefs[i];

// The last level, kept in the browser (a long one is too big for localStorage)
const autosaves = new Promise((resolve, reject) => {
    const open = indexedDB.open('pocketdash_editor', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('levels');
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
});
async function autosave(text) {
    try {(await autosaves).transaction('levels', 'readwrite').objectStore('levels').put(text, 'autosave')} catch {};
};
async function loadAutosave() {
    try {
        const get = (await autosaves).transaction('levels').objectStore('levels').get('autosave');
        return await new Promise((resolve) => {get.onsuccess = () => resolve(get.result); get.onerror = () => resolve()});
    } catch {};
};

const swatches = [ // colors.png: its greys, then 3 rows of 12
    ['#000000','#666666','#adadad','#ffffff'],
    ['#0d2983','#1412a0','#35059d','#540c79','#64103f','#631309','#4f2108','#33350a','#20470f','#215112','#1f4e16','#183f4c'],
    ['#2d5ed1','#4240cd','#6c2cf4','#9328c5','#a82f78','#a73c2a','#8f521b','#6b6d1f','#4e8525','#429128','#3e8d3e','#357a8b'],
    ['#76aef9','#9290f8','#bb7af7','#e272f8','#ec77c8','#ee8876','#dfa141','#bcbe3c','#9ad642','#83e152','#76dd8b','#70cadb'],
];

let mousepos = [0,0];
let drag = [0,0,0,0];
let mouseState = 0; // 0=none, 1=left, 2=right
const isMobile = window.matchMedia('(pointer: coarse)').matches;
let swiping = false;
let initZoom, prevZoomDistance;
document.addEventListener('mousemove', (e)=>{
    if (mouseState == 3) {
        let deltaX = e.clientX-mousepos[0];
        let deltaY = e.clientY-mousepos[1];
        if (playtesting) {
            playtestScroll[0] += e.shiftKey?deltaY:deltaX;
            playtestScroll[1] += e.shiftKey?deltaX:deltaY;
        } else {
            camera.x += e.shiftKey?deltaY:deltaX;
            camera.y += e.shiftKey?deltaX:deltaY;
        }
    };
    mousepos = [e.clientX,e.clientY];
    [drag[2],drag[3]] = mousepos;
    if (tool==0 && mouseState==1) placeBlock();
    draw();
    if (mousepos[1]>125) {
        gid('saveContainer').style.width = '0px';
    };
});
canvas.addEventListener('touchmove', (e)=>{
    e.preventDefault();
    if (e.touches.length > 1) {
        const prevZoom = camera.z;
        camera.z = initZoom * (pinchDist(e.touches[0],e.touches[1]) / prevZoomDistance);
        camera.z = Math.max(0.2, Math.min(camera.z, 8));
        mousepos = [(e.touches[0].clientX+e.touches[1].clientX)/2,(e.touches[0].clientY+e.touches[1].clientY)/2];
        camera.x += (mousepos[0] - camera.x) * (1 - (camera.z/prevZoom));
        camera.y += (mousepos[1] - camera.y) * (1 - (camera.z/prevZoom));
        draw();
    } else {
        document.dispatchEvent(new MouseEvent('mousemove', {
            clientX: e.touches[0].clientX,
            clientY: e.touches[0].clientY
        }));
    };
}, {passive: false});

gid('triangleLeft').addEventListener('click', ()=>{
    gid(`tc${openTab}`).scrollTop -= 219;
});
gid('triangleRight').addEventListener('click', ()=>{
    gid(`tc${openTab}`).scrollTop += 219;
});
gid('btn-1').addEventListener('click', ()=>{selectTile(-1)});
gid('undo').addEventListener('click', undo);
gid('redo').addEventListener('click', redo);
gid('saveIcon').addEventListener('click', ()=>{
    const open = gid('saveContainer').style.width != '480px';
    for (let b of document.querySelectorAll('.saveButton')) b.style.opacity = open?'100%':'0%';
    gid('saveContainer').style.width = open?'480px':'0px';
});
gid('save').addEventListener('click', ()=>{save()});
gid('load').addEventListener('click', ()=>{gid('fileLoad').click()});
gid('fileLoad').addEventListener('change', (e)=>{load(e.target.files[0]); e.target.value = ''});
gid('newLevel').addEventListener('click', ()=>{gid('clearButton').click()});
gid('gameLevels').addEventListener('click', ()=>{gid('levelSelect').value = ''; gid('levelPopup').style.display = 'block'});
gid('levelSelect').addEventListener('change', async ()=>{
    const name = gid('levelSelect').value;
    gid('levelPopup').style.display = 'none';
    if (!name) return;
    try {
        const response = await fetch(`pocketdash/levels/${name}.bin`);
        if (!response.ok) throw new Error('That level could not be loaded.');
        const text = await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).text();
        loadText(text);
    } catch (e) {problem(e.message)};
});
gid('exportRom').addEventListener('click', async ()=>{
    const rom = await buildRom(false);
    if (rom) download(new Blob([rom], {type: 'application/octet-stream'}), fileName()+'.gb');
});
gid('exportImage').addEventListener('click', exportImage);
gid('play').addEventListener('click', ()=>{playtesting?stopPlaytest():startPlaytest()});
gid('buildButton').addEventListener('click', ()=>{
    gid('buildContainer').style.display = 'block';
    gid('toolsContainer').style.display = 'none';
    gid('buildButton').classList.add('cyanButton');
    gid('toolsButton').classList.remove('cyanButton');
});
gid('toolsButton').addEventListener('click', ()=>{
    gid('buildContainer').style.display = 'none';
    gid('toolsContainer').style.display = 'block';
    gid('toolsButton').classList.add('cyanButton');
    gid('buildButton').classList.remove('cyanButton');
});
if (isMobile) {
    gid('swipeButton').hidden = false;
    gid('transformContainer').style.right = '120px';
    gid('transformContainer').style.width = '90px';
};
gid('swipeButton').addEventListener('click', ()=>{
    swiping = !swiping;
    if (swiping) {
        gid('swipeButton').classList.add('cyanButton');
    } else {
        gid('swipeButton').classList.remove('cyanButton');
    };
});
gid('penTool').addEventListener('click', ()=>{toolButton(0)});
gid('lineTool').addEventListener('click', ()=>{toolButton(1)});
gid('rectTool').addEventListener('click', ()=>{toolButton(2)});
gid('fillTool').addEventListener('click', ()=>{toolButton(3)});
gid('moveTool').addEventListener('click', ()=>{toolButton(4)});
gid('structureTool').addEventListener('click', ()=>{toolButton(5)});
gid('insertTool').addEventListener('click', ()=>{toolButton(6)});
gid('startPosTool').addEventListener('click', ()=>{toolButton(7)});
function toolButton(x) {
    tool = x;
    const tools = ['pen','line','rect','fill','move','structure','insert','startPos'];
    for (let i of tools) {gid(`${i}Tool`).classList.remove('cyanButton')};
    gid(`${tools[tool]}Tool`).classList.add('cyanButton');
    draw();
};
gid('widthInput').addEventListener('change', ()=>{
    const w = parseInt(widthInput.value);
    regrid(w, level.h, (x,y)=>[x,y], (x)=>x<w&&[0,0]);
    saveHistory(); draw();
});
gid('heightInput').addEventListener('change', ()=>{ // rows come and go at the top
    const more = parseInt(heightInput.value)+ROWS_BELOW-level.h;
    camera.y -= more*cellSize*camera.z;
    regrid(level.w, level.h+more, (x,y)=>[x,y-more], (x,y)=>y+more>=0&&[0,more]);
    if (level.images) level.images = null;
    saveHistory(); draw();
});
gid('clearButton').addEventListener('click', ()=>{
    if (window.confirm('Are you sure you want to clear all tiles and sprites?')) {
        level = newLevel();
        fileHandle = undefined; pathline = [];
        levelChanged(); resetCamera(); saveHistory(); draw();
    };
});
gid('settingsButton').addEventListener('click', ()=>{gid('levelSettings').style.display = 'block'});
for (let [canvasId, colourId, property] of [['setBg','bgColour','BG colour'],['setG','groundColour','Ground colour']]) {
    gid(canvasId).addEventListener('mousedown', (e)=>{
        if (e.offsetX>=280 || e.offsetY>=70) return;
        const column = Math.floor(e.offsetX/280*13);
        updateProperty(property, '#ff'+(column ? swatches[1+Math.floor(e.offsetY/70*3)][column-1] : swatches[0][Math.floor(e.offsetY/70*4)]).slice(1));
    });
    gid(colourId).addEventListener('input', (e)=>{updateProperty(property, '#ff'+e.target.value.slice(1))});
};
for (let i of ['6','7']) gid(`setMax${i}`).addEventListener('click', ()=>{updateProperty('Max fall', i)});
for (let i of ['Main','Extra']) gid(`setMenu${i}`).addEventListener('click', ()=>{updateProperty('Menu', i)});
gid('setOrder').addEventListener('change', (e)=>{updateProperty('Order', String(parseInt(e.target.value)||1))});
gid('setDifficulty').addEventListener('change', (e)=>{updateProperty('Difficulty', e.target.value)});
gid('setTitle').addEventListener('input', (e)=>{updateProperty('Title', e.target.value.toUpperCase().replace(/[^A-Z0-9 ]/g,''))});
gid('songSelect').addEventListener('change', (e)=>{updateProperty('Song', e.target.value)});
let playColour = localStorage.getItem('pocketdash_editor_machine') != 'gb';
for (let i of ['GBC','GB']) gid(`setMachine${i}`).addEventListener('click', ()=>{
    playColour = i=='GBC';
    localStorage.setItem('pocketdash_editor_machine', i.toLowerCase());
    showSettings();
});
gid('audioLoad').addEventListener('change', (e)=>{
    if (levelSong.src) URL.revokeObjectURL(levelSong.src);
    levelSong.src = URL.createObjectURL(e.target.files[0]);
    gid('audioLoadButton').textContent = e.target.files[0].name.split('.').slice(0, -1).join('.');
});
gid('saveMetadata').addEventListener('click', ()=>{navigator.clipboard.writeText(JSON.stringify(level.props,null,4))});
gid('loadMetadata').addEventListener('click', async ()=>{
    try {
        const props = JSON.parse(await navigator.clipboard.readText());
        for (let name of ['BG colour','Ground colour','Max fall','Menu','Order','Song','Title','Difficulty']) {
            if (typeof props[name] == 'string') level.props[name] = props[name];
        };
        levelChanged(); saveHistory(); draw();
    } catch {problem("The clipboard doesn't hold level settings. Copy them with the button above first.")};
});
gid('editorSettingsButton').addEventListener('click', ()=>{gid('editorSettings').style.display = 'block'});
gid('gmdButton').addEventListener('click', ()=>{gid('gmdSettings').style.display = 'block'});
gid('gmdLoad').addEventListener('change', (e)=>{loadGMD(e.target.files[0])});
for (let i = 0; i < prefNames.length; i++) {
    gid(`${prefNames[i]}Enable`).addEventListener('click', ()=>{prefsButton(i)})
};
function prefsButton(x) {
    prefs[x] = gid(`${prefNames[x]}Enable`).checked?1:0;
    localStorage.setItem('pocketdash_editor_prefs', JSON.stringify(prefs));
    draw();
};
gid('halfX').addEventListener('click', ()=>{setHalf(0)});
gid('halfY').addEventListener('click', ()=>{setHalf(1)});
function setHalf(axis) {
    brushHalf[axis] = brushHalf[axis]?0:8;
    gid(axis?'halfY':'halfX').classList.toggle('grayButton', !brushHalf[axis]);
    draw();
};
gid('layerSelect').addEventListener('change', (e)=>{brushLayer = e.target.value; e.target.blur()});
window.addEventListener('resize', ()=>{
    canvas.width = gmdCanvas.width = window.innerWidth;
    canvas.height = gmdCanvas.height = window.innerHeight-240;
    ctx.imageSmoothingEnabled = false;
    draw();
});
document.addEventListener('contextmenu', (e)=>{e.preventDefault()});
canvas.addEventListener('wheel', (e)=>{
    e.preventDefault();
    if (e.ctrlKey) {
        const prevZoom = camera.z;
        camera.z *= 2**(-Math.min(Math.max(e.deltaY,-50),50)/30);
        camera.z = Math.max(0.2, Math.min(camera.z, 8));
        camera.x += (mousepos[0] - camera.x) * (1 - (camera.z/prevZoom));
        camera.y += (mousepos[1] - camera.y) * (1 - (camera.z/prevZoom));
    } else {
        if (playtesting) {
            playtestScroll[0] -= e.shiftKey?e.deltaY:e.deltaX;
            playtestScroll[1] -= e.shiftKey?e.deltaX:e.deltaY;
        } else {
            camera.x -= e.shiftKey?e.deltaY:e.deltaX;
            camera.y -= e.shiftKey?e.deltaX:e.deltaY;
        };
    };
    draw();
}, { passive: false });
canvas.addEventListener('mousedown', (e)=>{
    e.preventDefault();
    document.activeElement?.blur();
    if (gid('levelSettings').style.display == 'block') return;
    if (playtesting) {if (e.button == 1) mouseState = 3; return};
    mousepos = [e.clientX,e.clientY];
    drag = [...mousepos,...mousepos];
    if (e.button == 0) {
        mouseState = 1; erased = '';
        if (tool==4) {
            if (selection) {removeArea(selectedArea)} else {
                const found = topAt(...dispToPx(...mousepos));
                if (found) {removeItem(found); moving = {...found, pixels: e.shiftKey}};
            };
        } else if (tool==0 || selection) {placeBlock()}
        else if (tool==5) structure()
        else if (tool==7) placeStart();
        draw();
    };
    if (e.button == 2) {
        mouseState = 2;
        selection = selectedArea = false;
    };
    if (e.button == 1) {
        mouseState = 3;
    };
}, {passive: false});
document.addEventListener('mouseup', ()=>{
    if (mouseState==1) {
        if (tool>0 && tool<4 && !selection) drawShape();
        if (tool==4) {
            if (selection) {
                placeBlock();
                const pos = dispToGrid(...mousepos);
                selectedArea = [pos[0],pos[1],pos[0]+selection.w-1,pos[1]+selection.h-1];
            } else if (moving) {putMoved()};
            moving = false;
        } else if (tool==6) insert();
        draw();
    } else if (mouseState==2 && level) {
        const [x0,y0] = dispToGrid(drag[0],drag[1]), [x1,y1] = dispToGrid(drag[2],drag[3]);
        if (x0==x1 && y0==y1) {
            const found = topAt(...dispToPx(drag[0],drag[1]));
            if (found) {pickItem(found)} else {selectTile(-1)};
        } else {
            selectedArea = [
                Math.max(0,Math.min(x0,x1)), Math.max(0,Math.min(y0,y1)),
                Math.min(level.w-1,Math.max(x0,x1)), Math.min(level.h-1,Math.max(y0,y1))
            ];
            selection = selectedArea[0]<=selectedArea[2] && selectedArea[1]<=selectedArea[3] && copyArea(selectedArea);
            if (!selection) selectedArea = false;
        };
        draw();
    };
    if (mouseState == 1) saveHistory();
    mouseState = 0;
});
canvas.addEventListener('touchstart', (e)=>{
    e.preventDefault();
    showName('');
    if (e.touches.length === 2) {
        prevZoomDistance = pinchDist(e.touches[0], e.touches[1]);
        initZoom = camera.z;
    } else {
        if (playtesting) {gameBoy?.press('A',true); return};
        mousepos = [e.touches[0].clientX,e.touches[0].clientY];
        [drag[2],drag[3]] = mousepos;
        canvas.dispatchEvent(new MouseEvent('mousedown', {
            clientX: e.touches[0].clientX,
            clientY: e.touches[0].clientY,
            button: swiping?0:1
        }));
    };
}, {passive: false});
canvas.addEventListener('touchend', ()=>{
    if (playtesting) gameBoy?.press('A',false);
    if (!swiping && mouseState == 3 && Math.hypot(drag[2]-drag[0],drag[3]-drag[1]) < 8) { // a tap places one
        mouseState = 1; erased = '';
        if (tool==0 || selection) placeBlock()
        else if (tool==5) structure()
        else if (tool==7) placeStart();
    };
    document.dispatchEvent(new MouseEvent('mouseup'));
});
document.addEventListener('keydown', (e)=>{
    if (playtesting || ['INPUT','SELECT'].includes(document.activeElement?.tagName)) return;
    const control = e.ctrlKey||e.metaKey, key = e.key.toLowerCase();
    if (key == 'z' && control) {e.preventDefault(); e.shiftKey?redo():undo()};
    if (key == 'y' && control) {e.preventDefault(); redo()};
    if (key == 's' && control) {e.preventDefault(); save()};
    if (key == 'c' && control && selection) {
        e.preventDefault();
        navigator.clipboard.writeText(JSON.stringify({pocketdash: selection}));
    };
    if (key == 'v' && control) {
        e.preventDefault();
        navigator.clipboard.readText().then((text)=>{
            const pasted = JSON.parse(text).pocketdash;
            if (!pasted?.cells || !pasted.objects) return;
            const pos = dispToGrid(...mousepos);
            selection = pasted;
            selectedArea = [pos[0],pos[1],pos[0]+selection.w-1,pos[1]+selection.h-1];
            draw();
        }).catch(()=>{});
    };
    if (control) return;
    if ((key == 'delete' || key == 'backspace') && selection) {
        removeArea(selectedArea);
        selection = selectedArea = false;
        saveHistory(); draw();
    };
    if (key == 'escape') {selection = selectedArea = false; draw()};
    if (key == 'e') rotate(1);
    if (key == 'q') rotate(-1);
});
document.addEventListener('dragover', (e) => {
    e.preventDefault();
});
document.addEventListener('drop', async (e) => {
    e.preventDefault();
    let droppedFile = e.dataTransfer.files[0];
    if (!droppedFile) return;
    if (/\.(tmx|xml)$/i.test(droppedFile.name)) load(droppedFile)
    else if (/\.gmd$/i.test(droppedFile.name)) loadGMD(droppedFile)
    else problem('Drop a Pocket Dash level (.tmx) or a Geometry Dash level (.gmd) here.');
});

// ---- the objects to build with
const tabs = [ // the first of each is the tab's picture; an object of the game that's in none lands in "deco"
    [83,2,3,6,7,4,5,1, 116,117,118,122,121,119,120, 5049,5050,5051,5055,5053,5052,5054, 5056,5057,5058,5062,5060,5059,5061, 143,146,5006,5028,5035,5037,5036,5044,5045,5046,5047,5048,5025,5026,5027], // blocks
    [40,6007,6001,6004,6000,6005,6011,6002,6015,6009,6014,6003,6019,6020,6006,6012,6008,6013,6010,6017,5039,5040,5041,5017,5018,5019,5020,5021,5022,5023,5024], // slabs
    [168,161,162,165,166,163,167,169,164,193,6088,6018,6016], // 1.6 outlines
    [8,39,103,144,145,177,178,179,191,198,199,5042,5043,5038,9,61,135,6100,6096,6097,6098,6099,5007,5008,5009,5010,5011,5012,5013,5014], // spikes
    [88,89,98,183,184,185,186,187,188,6101,6085,6086,6087,5063,5064,5065,5066,5067,5068,5069,5070,5071,85,86,87,6092,97,137,138,139,154,155,180,181,182], // saws
    [129,130,131,48,49], // deco
    [11,5,6,10,12,37,38,13,14,253,254,82,83,7,26,27].map(i=>i+SPRITE_FIRST), // orbs, pads, coins
    [0,1,2,3,8,9,16,17,18,19,24,25,126,121,15].map(i=>i+SPRITE_FIRST), // portals
    [73,74,112,113].map(i=>i+SPRITE_FIRST), // pulse and ground sprites
    [256,257,258].map(i=>i+SPRITE_FIRST), // colour triggers
].map((list,i)=>i<6?list.map(id=>id+1):list);
function artOf(gid) { // [x, y, w, h] in the sheet
    const id = gid & ID_MASK;
    return id >= SPRITE_FIRST ? game.tiles.sprites[id-SPRITE_FIRST] : game.tiles.gd_objects[id-1];
};
function sizeOf(gid) { // as it stands on the map
    const art = artOf(gid);
    if (!art) return [16,16];
    return (gid & FLIP_D) && !isSprite(gid) ? [art[3],art[2]] : [art[2],art[3]];
};
function showName(name) { // of the object button under the mouse: some objects look the same
    gid('objectName').textContent = name;
    gid('objectName').hidden = !name;
};
function createTileButtons() {
    function picture(id, className) {
        const btn = document.createElement('canvas'), [x,y,w,h] = artOf(id), size = Math.max(16,w,h);
        btn.classList.add(className);
        btn.width = btn.height = size;
        btn.getContext('2d').drawImage(sheet,x,y,w,h,(size-w)>>1,(size-h)>>1,w,h);
        return btn;
    };
    const listed = new Set(tabs.flat());
    for (let id of Object.keys(game.tiles.gd_objects)) if (!listed.has(+id+1)) tabs[5].push(+id+1);
    for (let id of Object.keys(game.tiles.sprites)) if (!listed.has(+id+SPRITE_FIRST)) tabs[8].push(+id+SPRITE_FIRST);
    tabs.forEach((list,tab)=>{
        const container = document.createElement('div');
        container.classList.add('tileContainer');
        container.id = `tc${tab}`;
        for (let i of list) {
            if (!artOf(i)) continue;
            const btn = picture(i,'tileButton');
            btn.id = `btn${i}`;
            btn.ariaLabel = game.names[isSprite(i)?'sprites':'gd_objects'][isSprite(i)?i-SPRITE_FIRST:i-1] || '';
            btn.addEventListener('click', ()=>{selectTile(i)});
            btn.addEventListener('mouseenter', ()=>{showName(btn.ariaLabel)}); // (on a phone: a tap)
            btn.addEventListener('mouseleave', ()=>{showName('')});
            container.appendChild(btn);
        };
        if (tab==9) container.appendChild(gid('triggerOptions'));
        if (tab==7) container.appendChild(gid('mirrorOptions'));
        const spacer = document.createElement('div');
        spacer.classList.add('paletteSpacer');
        container.appendChild(spacer);
        gid('buildContainer').appendChild(container);
        const newTab = picture(list[0],'tileTab');
        newTab.id = `tab${tab}`;
        newTab.addEventListener('click', ()=>{setTab(tab)});
        gcl('tabContainer').appendChild(newTab);
    });
    setTab(0);
    gid(`btn${selectedTile}`).classList.add('selectedTileButton');
};
function setTab(tab) {
    gid(`tab${openTab}`).classList.remove('selectedTab');
    gid(`tc${openTab}`).style.display = 'none';
    openTab = tab;
    gid(`tab${openTab}`).classList.add('selectedTab');
    gid(`tc${openTab}`).style.display = 'block';
};
function selectTile(tile) {
    if (selectedTile==-1) { gid('btn-1').style.transform = 'scale(1)' }
    else {gid(`btn${selectedTile}`)?.classList.remove('selectedTileButton')};
    if (tile != selectedTile) brushFlags = 0;
    selectedTile = tile;
    selection = selectedArea = false;
    if (selectedTile==-1) {gid('btn-1').style.transform = 'scale(1.1)'}
    else {gid(`btn${selectedTile}`)?.classList.add('selectedTileButton')};
    draw();
};
function pickItem(item) { // right click: the brush becomes that object
    selectTile(item.gid & ID_MASK);
    const tab = tabs.findIndex(t=>t.includes(selectedTile));
    if (tab>=0) setTab(tab);
    if (item.layer) {
        brushFlags = item.gid & ~ID_MASK;
        brushLayer = gid('layerSelect').value = layerBase(item.layer);
        [item.layer.ox, item.layer.oy].forEach((offset,axis)=>{if ((mod(offset,16)==8) != !!brushHalf[axis]) setHalf(axis)});
    } else {
        if (item.object.props.Colour) gid('triggerColour').value = hex6(item.object.props.Colour);
        if (item.object.props.Fade) gid('triggerFade').value = item.object.props.Fade;
        gid('mirrorInstant').checked = item.object.props.Instant == 'true';
    };
    draw();
};
function brushProps(id=selectedTile) { // what a new sprite gets
    if (id==BG_TRIGGER || id==GROUND_TRIGGER) return {Colour: '#ff'+gid('triggerColour').value.slice(1), Fade: gid('triggerFade').value};
    if (id==OUTLINE_TRIGGER) return {Colour: '#ff'+gid('triggerColour').value.slice(1)};
    if (MIRROR_PORTALS.includes(id) && gid('mirrorInstant').checked) return {Instant: 'true'};
    return {};
};
for (let id of ['triggerColour','triggerFade','mirrorInstant']) gid(id).addEventListener('change', ()=>{ // the selected ones change too
    if (!selection) return;
    for (let o of level.objects) {
        const x = Math.floor(o.x/16), y = Math.floor((o.y-1)/16);
        if (x<selectedArea[0] || y<selectedArea[1] || x>selectedArea[2] || y>selectedArea[3]) continue;
        if ((id=='mirrorInstant') != MIRROR_PORTALS.includes(o.gid)) continue;
        if (id=='mirrorInstant' || o.gid>=BG_TRIGGER) o.props = brushProps(o.gid);
    };
    selection = copyArea(selectedArea);
    saveHistory(); draw();
});

// ---- drawing
// The objects in the colours of a place, and the sky behind them: the Game Boy has one background, so an 8 x 8
// tile with something of an object in it shows the plain sky around that, not the sky's pattern
let painted, behind, paintParts, behindParts, paintedColours = '';
const paints = [ // tiles.png (tools/level_objects.py PALETTES) -> the colour of the game
    [0,0,0,64,'darker'], [0,0,0,255,'black'], [255,255,255,255,'outline'], [74,205,32,255,'cube1'], [0,255,255,255,'cube2'],
    [0,0,0,191,'quarter'], [255,255,255,96,'mix'], [255,255,255,64,'mix'],
    [41,115,0,255,'ground1'], [-1,0,0,0,'ground2'], [-1,0,0,0,'ground3']
];
const IN_GROUND_COLOURS = 5006; // the fake block's pattern: the ground's colours
const HIDDEN = [5036,5037].map(id=>id+1), ORB_RING = 5016; // no picture in the game; the ring its orbs have by sprite
const GROUND_PIECES = {5001: 'under', 5002: 'fill', 5003: 'top', 5004: 'top', 5005: 'under', 5006: 'fill'}; // drawn as the ground
function preparePaint() {
    const {width,height,data} = sheetPixels;
    painted = new OffscreenCanvas(width,height); behind = new OffscreenCanvas(width,height);
    paintParts = new Uint8Array(width*height); behindParts = new Uint8Array(width*height);
    for (let [id,[x0,y0,w,h]] of Object.entries(game.tiles.gd_objects)) {
        for (let y = y0; y < y0+h; y++) for (let x = x0; x < x0+w; x++) {
            const i = y*width+x, p = data.subarray(i*4,i*4+4);
            if (id==IN_GROUND_COLOURS && p[0]!=255) {
                paintParts[i] = 1+paints.findIndex(c=>c[4]==(!p[3]?'ground3':p[0]==41?'ground1':'ground2'));
                continue;
            };
            if (!p[3]) continue;
            paintParts[i] = 1+paints.findIndex(c=>c[0]==p[0] && c[1]==p[1] && c[2]==p[2] && c[3]==p[3]);
            if (p[0]==255 && p[1]==0) continue; // (the mark of what has no picture)
            const tx = x0+((x-x0)&~7), ty = y0+((y-y0)&~7);
            if (behindParts[ty*width+tx]) continue;
            for (let dy = 0; dy < 8; dy++) behindParts.fill(1,(ty+dy)*width+tx,(ty+dy)*width+tx+8);
        };
    };
};
const as32 = c=>{const [r,g,b] = to8(c); return (255<<24 | b<<16 | g<<8 | r)>>>0};
function paintObjects(colours) {
    const ground = colours.groundPattern;
    colours = {...colours, ground1: ground[1], ground2: ground[2], ground3: ground[3]};
    const key = JSON.stringify(paints.map(p=>colours[p[4]]));
    if (key==paintedColours) return;
    paintedColours = key;
    const {width,height} = sheetPixels, image = new ImageData(new Uint8ClampedArray(sheetPixels.data),width,height), pixels = new Uint32Array(image.data.buffer);
    const table = [0,...paints.map(p=>as32(p[4]=='black'?[0,0,0]:colours[p[4]]))];
    for (let i = 0; i < pixels.length; i++) if (paintParts[i]) pixels[i] = table[paintParts[i]];
    painted.getContext('2d').putImageData(image,0,0);
    const sky = as32(colours.sky);
    for (let i = 0; i < pixels.length; i++) pixels[i] = behindParts[i] && sky;
    behind.getContext('2d').putImageData(image,0,0);
};
// The game's own sprites instead of their icons
function spriteArt(id) {return isSprite(id) && (playtesting || prefs[7]) && game.sprites[id-SPRITE_FIRST]};
let moving60 = 0, sawMoving = false; // frames since the page opened; did the last picture have something that moves?
function spriteFrame(kind,count) {
    if (count==1) return 0;
    sawMoving = true;
    if (playtesting && gameBoy?.colour && playtestState.sky!==undefined) { // as the game has them now
        const at = game.symbols;
        const now = kind=='orb'?gameBoy.read(at.obj_anim_f):kind=='coin'?Math.floor(gameBoy.read(at.coin_frame_ctr)/5):Math.round(gameBoy.read(at.deco_set)/(27));
        return Math.min(now,count-1);
    };
    if (kind=='deco') { // (they move to the music's drums; here to a steady beat)
        const beat = moving60%30;
        return beat<4?0:beat<8?2:beat<12?4:5;
    };
    return Math.floor(moving60/5)%count;
};
function drawSprite(art, x, y, scale, context) { // (x, y): the bottom left corner of its block
    const [dx,dy,w,h,kind,frames] = art, [sx,sy] = frames[spriteFrame(kind,frames.length)];
    const left = Math.round(x+dx*scale), top = Math.round(y+(dy-16)*scale);
    context.drawImage(spriteSheet,sx,sy,w,h,left,top,Math.round(x+(dx+w)*scale)-left,Math.round(y+(dy+h-16)*scale)-top);
};
// (x, y): its bottom left corner on the canvas. scale: canvas pixels per pixel of art
function drawObject(gid, x, y, scale, context=ctx, from=painted) {
    const art = artOf(gid), own = spriteArt(gid & ID_MASK);
    if (own) {
        if (levelColours().rings && ORBS.includes(gid)) drawSprite(game.sprites.ring,x,y,scale,context);
        drawSprite(own,x,y,scale,context);
        return;
    };
    if (!art) return;
    const [sx,sy,sw,sh] = art, [bw,bh] = (gid & FLIP_D) && !isSprite(gid)?[sh,sw]:[sw,sh];
    const left = Math.round(x), top = Math.round(y-bh*scale), w = Math.round(x+bw*scale)-left, h = Math.round(y)-top; // (whole pixels: no seams)
    if (!(gid & ~ID_MASK) || isSprite(gid)) {context.drawImage(isSprite(gid)?sheet:from,sx,sy,sw,sh,left,top,w,h); return};
    context.save();
    context.translate(left+w/2,top+h/2);
    context.scale((gid & FLIP_H)?-1:1,(gid & FLIP_V)?-1:1);
    const [aw,ah] = (gid & FLIP_D)?[h,w]:[w,h];
    if (gid & FLIP_D) context.transform(0,1,1,0,0,0);
    context.drawImage(from,sx,sy,sw,sh,-aw/2,-ah/2,aw,ah);
    context.restore();
};
// A piece of ground: the game draws the ground's own pattern there, lined up with the floor's
function drawGround(piece, column, x, y, scale, context) {
    const left = Math.round(x), top = Math.round(y-16*scale), w = Math.round(x+16*scale)-left, h = Math.round(y)-top, half = h>>1;
    const sx = mod(column-(playtesting?gameBoy.column:0),4)*16;
    if (piece=='top') {context.drawImage(groundCanvas,sx,0,16,16,left,top,w,h); return};
    context.drawImage(groundCanvas,sx,8,16,8,left,top,w,half);
    if (piece=='fill') {context.drawImage(groundCanvas,sx,8,16,8,left,top+half,w,h-half); return};
    context.save(); // under a ceiling: the ground's top edge, upside down
    context.translate(0,top+h);
    context.scale(1,-1);
    context.drawImage(groundCanvas,sx,0,16,8,left,0,w,h-half);
    context.restore();
};
let shownColours = '';
function paintPattern(context, pattern, colours) {
    const image = context.createImageData(pattern.width,pattern.height);
    for (let i = 0; i < pattern.shades.length; i++) image.data.set([...colours[pattern.shades[i]],255],i*4);
    context.putImageData(image,0,0);
};
function setColors(colours) { // the sky, the ground and the objects
    paintObjects(colours);
    const key = JSON.stringify([colours.skyPattern,colours.groundPattern]);
    if (shownColours == key) return;
    shownColours = key;
    paintPattern(parallaxCtx,patterns.sky,colours.skyPattern.map(to8));
    paintPattern(groundCtx,patterns.ground,colours.groundPattern.map(to8));
    document.body.style.backgroundColor = toHex(colours.sky);
};
const ORBS = [5,6,11].map(i=>i+SPRITE_FIRST);
function levelColours() { // its fades, and whether its orbs have their white rings by sprite (tools/level_objects.py sprite_rings)
    if (colourLists) return colourLists;
    const orbs = level.objects.filter(o=>ORBS.includes(o.gid)), layers = level.layers.filter(l=>l.cells.includes(ORB_RING));
    const ringed = orbs.filter(o=>layers.some(l=>{
        const x = (o.x-l.ox)/16, y = (o.y-l.oy)/16-1;
        return Number.isInteger(x) && Number.isInteger(y) && x>=0 && y>=0 && x<level.w && y<level.h && l.cells[y*level.w+x]==ORB_RING;
    })).length;
    return colourLists = {fades: colourFades(level), rings: orbs.length>0 && (!ringed || ringed==orbs.length)};
};
// Where the sky's pattern starts, in px on the map. As in the game: it stands still against the floor, and
// goes 1 px to the left on the screen for every frame the camera moves
function skyOrigin(scale) {
    const y = floorRow()*16-32;
    if (playtesting && playtestState.sky !== undefined) return [playtestState.x-playtestState.sky,y];
    const left = Math.max(0,(canvas.width/2-camera.x)/scale-80); // what the game's screen would show here
    return [left-left/PX_PER_FRAME,y];
};
function drawTiled(context, picture, x0, y, x1, scale) { // a pattern from x0 to x1, one row
    for (let x = x0; x < x1; x += picture.width*scale) context.drawImage(picture,x,y,picture.width*scale,picture.height*scale);
};
// Objects and sprites, in the colours set; from column c0 to c1
function drawLevel(context, cam, w, h, c0=0, c1=level.w-1) {
    const size = cellSize*cam.z, scale = size/16;
    if (layerShown[0] || (playtesting && !gmd)) {
        const x0 = Math.max(0,c0-6,Math.floor(-cam.x/size)-6), x1 = Math.min(level.w-1,c1,Math.ceil((w-cam.x)/size));
        const y0 = Math.max(0,Math.floor(-cam.y/size)-1), y1 = Math.min(level.h-1,Math.ceil((h-cam.y)/size)+6);
        const seen = [], rings = spriteArt(ORBS[0]) && levelColours().rings;
        for (let layer of level.layers) {
            if (layer.attrs.visible=='0') continue;
            for (let y = y0; y <= y1; y++) {
                for (let x = x0, i = y*level.w+x0; x <= x1; x++, i++) {
                    const gid = layer.cells[i], id = gid & ID_MASK;
                    if (!gid || (rings && id==ORB_RING) || (playtesting && HIDDEN.includes(id))) continue;
                    seen.push([gid,(x*16+layer.ox)*scale+cam.x,(y*16+16+layer.oy)*scale+cam.y,x]);
                };
            };
        };
        const clipFloor = ()=>{context.beginPath(); context.rect(0,0,w,cam.y+floorRow()*size); context.clip()}; // (the game shows nothing of an object below it)
        context.save();
        clipFloor();
        if (!gmd) for (let [gid,x,y] of seen) if (!GROUND_PIECES[gid & ID_MASK]) drawObject(gid,x,y,scale,context,behind);
        if (!playtesting) context.restore();
        for (let [gid,x,y,column] of seen) {
            const piece = GROUND_PIECES[gid & ID_MASK];
            if (piece) drawGround(piece,column,x,y,scale,context)
            else drawObject(gid,x,y,scale,context);
        };
        if (playtesting) context.restore();
    };
    if (layerShown[1] || playtesting) {
        const seen = level.objects.filter(o=>{
            const x = o.x*scale+cam.x, y = o.y*scale+cam.y;
            return x > -3*size && x < w+size && y > -3*size && y < h+4*size && !(playtesting && !spriteArt(o.gid));
        });
        if (spriteArt(ORBS[0])) { // as the game: the first in front, orbs, pads and decorations before the rest
            const kind = o=>+/orb|deco/.test(spriteArt(o.gid)?.[4]);
            seen.sort((a,b)=>kind(a)-kind(b) || b.x-a.x);
        };
        for (let o of seen) {
            const x = o.x*scale+cam.x, y = o.y*scale+cam.y;
            drawObject(o.gid,x,y,scale,context);
            if (o.gid>=BG_TRIGGER) { // a trigger shows its colour
                context.fillStyle = hex6(o.props.Colour || '#ffffff');
                context.fillRect(x+9*scale,y-7*scale,6*scale,6*scale);
            };
        };
    };
};
function drawGrid(context, cam, w, h) {
    const size = cellSize*cam.z, right = cam.x+size*level.w, floor = cam.y+size*floorRow();
    context.strokeStyle = '#eee';
    context.lineWidth = 2;
    context.strokeRect(cam.x,cam.y,right-cam.x,floor-cam.y);
    context.strokeStyle = '#eee8'
    context.lineWidth = 1;
    context.beginPath();
    for (let i = Math.max(1,Math.floor(-cam.x/size)); i < level.w && cam.x+i*size < w; i++) {
        context.moveTo(cam.x+i*size,cam.y);
        context.lineTo(cam.x+i*size,floor);
    };
    for (let i = Math.max(1,Math.floor(-cam.y/size)); i < floorRow() && cam.y+i*size < h; i++) {
        context.moveTo(cam.x,cam.y+i*size);
        context.lineTo(right,cam.y+i*size);
    };
    context.stroke();
};
function draw() {
    if (!playtesting || !playtestState.mirrored) {drawAll(); return};
    // The game shows the level mirrored: so does the editor around it, with the game's screen at the same place
    const x = camera.x;
    ctx.save();
    ctx.translate(canvas.width,0);
    ctx.scale(-1,1);
    camera.x = canvas.width-x-(playtestState.x*2+160)*camera.z*cellSize/16;
    drawAll();
    camera.x = x;
    ctx.restore();
};
function drawAll() {
    if (!game) return;
    const size = camera.z*cellSize, scale = size/16;
    const middle = playtesting ? playtestState.playerX : Math.max(0,(canvas.width/2-camera.x)/scale);
    sawMoving = false;
    if (playtesting && gameBoy.colour && playtestState.sky!==undefined) setColors(coloursOf(gameBoy.palettes())) // exactly what the game shows
    else setColors(allColours(prefs[3]||playtesting ? coloursAt(levelColours().fades,middle) : colourFades({props: {}, objects: []})[0].to));
    widthText.textContent = `Width: ${widthInput.value}`;
    heightText.textContent = `Height: ${heightInput.value}`;
    ctx.clearRect(0,0,canvas.width,canvas.height);
    const [skyX,skyY] = skyOrigin(scale);
    let skyLeft = camera.x+skyX*scale;
    ctx.save();
    if (playtesting && playtestState.mirrored) { // (the sky's pattern isn't mirrored)
        ctx.translate(canvas.width,0);
        ctx.scale(-1,1);
        skyLeft = canvas.width-camera.x-(playtestState.x+160+(playtestState.sky||0))*scale;
    };
    for (let y = -mod(-camera.y-skyY*scale,size*3); y <= canvas.height; y += size*3) {
        drawTiled(ctx,parallaxCanvas,-mod(-skyLeft,size*4),y,canvas.width,scale);
    };
    ctx.restore();
    if (gmd) {
        let scaledZoom = camera.z*cellSize/30;
        gmdRenderer.camera.x = (-camera.x+canvas.width/2)/scaledZoom-parseFloat(gid('gmdOffsetX').value)*30;
        gmdRenderer.camera.y = (camera.y-canvas.height/2)/scaledZoom+(floorRow()-parseFloat(gid('gmdOffsetY').value))*30;
        gmdRenderer.camera.zoom = scaledZoom;
        gmdRenderer.render(gmd)
        ctx.drawImage(gmdCanvas, 0, 0, canvas.width, canvas.height);
    };
    const floor = camera.y+size*floorRow(), left = Math.max(0,camera.x), right = Math.min(canvas.width,camera.x+size*level.w);
    if (floor < canvas.height && right > left) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(left,floor,right-left,canvas.height-floor);
        ctx.clip();
        ctx.fillStyle = '#000';
        ctx.fillRect(left,floor,right-left,canvas.height-floor);
        let start = camera.x+(playtesting?gameBoy.column%4*size:0), from = left, to = right; // (the game's ground starts where the playtest does)
        if (playtesting && playtestState.mirrored) { // (not mirrored either)
            ctx.translate(canvas.width,0);
            ctx.scale(-1,1);
            start = canvas.width-camera.x-(gameBoy.column%4*16+16)*scale;
            [from,to] = [canvas.width-right,canvas.width-left];
        };
        const x0 = start+Math.floor((from-start)/(size*4))*size*4;
        for (let x = x0; x < to; x += size*4) { // its last line goes on down
            ctx.drawImage(groundCanvas,0,15,64,1,x,floor+size-1,size*4,canvas.height-floor);
        };
        drawTiled(ctx,groundCanvas,x0,floor,to,scale);
        ctx.restore();
    };
    if (prefs[1] && !playtesting) drawGrid(ctx,camera,canvas.width,canvas.height);
    drawLevel(ctx,camera,canvas.width,canvas.height);
    if (prefs[2] && !playtesting) {
        ctx.drawImage(attemptCanvas, camera.x+3*size, camera.y+(floorRow()-4.5)*size, 7.4375*size, .5*size);
    };
    ctx.globalAlpha = 0.5;
    if (!isMobile && !playtesting) {
        const [mx,my] = dispToGrid(...mousepos);
        if (tool==6) {
            const type = parseInt(gid('insertType').value), row = type%2==0, adding = type<2;
            ctx.fillStyle = (type==0 && floorRow()==57)?'#F40':'#04F';
            if (mx>=0 && my>=0 && mx<level.w && my<floorRow()) {
                const [ix,iy] = dispToGrid(mousepos[0]+size*.5*adding,mousepos[1]+size*.5*adding);
                if (row) ctx.fillRect(left,camera.y+(iy-.5*adding)*size,right-left,size)
                else ctx.fillRect(camera.x+(ix-.5*adding)*size,Math.max(0,camera.y),size,Math.min(canvas.height,floor)-Math.max(0,camera.y));
            };
        } else if (moving) {
            const [x,y] = movedTo();
            drawObject(moving.gid,x*scale+camera.x,y*scale+camera.y,scale);
        } else if (selection && (tool==0 || (tool==4 && mouseState==1))) {
            for (let c of selection.cells) drawObject(c.gid,((mx+c.x)*16+c.ox)*scale+camera.x,((my+c.y+1)*16+c.oy)*scale+camera.y,scale);
            for (let o of selection.objects) drawObject(o.gid,(mx*16+o.x)*scale+camera.x,(my*16+o.y)*scale+camera.y,scale);
        } else if (!selection && tool<4 && selectedTile!=-1) {
            const s = brushSpot();
            drawObject((selectedTile|brushFlags)>>>0,(s.x*16+s.ox)*scale+camera.x,((s.y+1)*16+s.oy)*scale+camera.y,scale);
        };
    };
    if (!playtesting) {
        const block = ({x,y})=>ctx.drawImage(startPosImg,x*size+camera.x,y*size+camera.y,size,size);
        if (tool==7 && mouseState!=1 && !isMobile) block(startSpot());
        ctx.globalAlpha = 1;
        if (level.start) block(level.start);
    };
    const area = selectedArea || (mouseState==2 && [...dispToGrid(drag[0],drag[1]),...dispToGrid(drag[2],drag[3])]);
    if (area && !playtesting) {
        const box = [
            camera.x+Math.min(area[0],area[2])*size, camera.y+Math.min(area[1],area[3])*size,
            (Math.abs(area[2]-area[0])+1)*size, (Math.abs(area[3]-area[1])+1)*size
        ];
        ctx.globalAlpha = 0.3;
        ctx.fillStyle = '#04F';
        ctx.fillRect(...box);
        ctx.globalAlpha = 1;
        ctx.strokeStyle = '#48F';
        ctx.lineWidth = 5*camera.z;
        ctx.strokeRect(...box);
    };
    ctx.globalAlpha = 1;
    if (mouseState==1 && tool>0 && tool<3 && !selection) drawShape(true);
    ctx.fillStyle = '#FFF';
    const [x,y] = dispToGrid(...mousepos);
    let cornerText = `${x},${y}  `;
    if (selectedTile!=-1) cornerText += `Selected: ${gid(`btn${selectedTile}`)?.ariaLabel}  `;
    if (!playtesting && x>=0 && y>=0 && x<level.w && y<level.h) {
        const under = topAt(...dispToPx(...mousepos));
        if (under) cornerText += `Here: ${gid(`btn${under.gid & ID_MASK}`)?.ariaLabel}${under.layer?` (${under.layer.name})`:''}`;
    };
    if (!playtesting || !playtestState.mirrored) ctx.fillText(cornerText,10,15);
    if (playtesting && gameBoy) {
        ctx.save();
        if (prefs[4]) {
            ctx.shadowColor = 'rgba(0, 0, 0, 1)';
            ctx.shadowBlur = 100;
        };
        ctx.translate(camera.x+(playtestState.x+80)*scale,camera.y+playtestState.y*scale);
        if (playtestState.mirrored) ctx.scale(-1,1); // (it's mirrored already)
        ctx.drawImage(gameCanvas,-80*scale,0,160*scale,144*scale);
        ctx.restore();
    };
    if (prefs[5] && pathline.length) { // (the picture is a frame older than the player's place in memory)
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#eee';
        ctx.beginPath();
        (playtesting?pathline.slice(0,-1):pathline).forEach((p,i)=>ctx[i?'lineTo':'moveTo'](camera.x+p[0]*scale,camera.y+p[1]*scale));
        ctx.stroke();
    };
};
function exportImage() {
    const cam = {x: 0, y: 0, z: 16/cellSize}, floor = floorRow()*16;
    imageCanvas.width = level.w*16; imageCanvas.height = floor+50;
    imageCtx.imageSmoothingEnabled = false;
    const {fades} = levelColours(), shades = Array.from({length: level.w},(_,x)=>coloursAt(fades,x*16)), key = c=>JSON.stringify(c);
    for (let c0 = 0, c1; c0 < level.w; c0 = c1) { // each column in its own colours
        for (c1 = c0+1; c1 < level.w && key(shades[c1])==key(shades[c0]); c1++);
        setColors(allColours(shades[c0]));
        imageCtx.save();
        imageCtx.beginPath();
        imageCtx.rect(c0*16,0,(c1-c0)*16,imageCanvas.height);
        imageCtx.clip();
        for (let x = c0*16; x < c1*16; x += 16) {
            for (let y = mod(floor-32,48)-48; y < floor; y += 48) imageCtx.drawImage(parallaxCanvas,x%64,0,16,48,x,y,16,48);
            imageCtx.drawImage(groundCanvas,x%64,15,16,1,x,floor,16,50);
            imageCtx.drawImage(groundCanvas,x%64,0,16,16,x,floor,16,16);
        };
        if (prefs[1]) drawGrid(imageCtx,cam,imageCanvas.width,imageCanvas.height);
        drawLevel(imageCtx,cam,imageCanvas.width,imageCanvas.height,c0,c1-1);
        imageCtx.restore();
    };
    if (prefs[2]) imageCtx.drawImage(attemptCanvas,48,floor-72);
    draw();
    imageCanvas.toBlob((blob) => {
        if (!blob) {problem('Export failed because the level is too big!')} else {download(blob,fileName()+'.png')};
    }, 'image/png');
};

// ---- changing the level
function startSpot() { // the start pos block's cell under the mouse
    const [x,y] = dispToGrid(...mousepos);
    return {x: Math.max(0,Math.min(x,level.w-16)), y: Math.max(0,Math.min(y,floorRow()-1))};
};
function placeStart() { // on the block itself: it goes away
    const spot = startSpot(), old = level.start;
    level.start = old && old.x==spot.x && old.y==spot.y ? null : spot;
};
function brushSpot(pos=mousepos) { // the cell under the mouse, half a block off where that's on
    const [px,py] = dispToPx(...pos), [ox,oy] = brushHalf;
    return {x: Math.floor((px-ox)/16), y: Math.floor((py-oy)/16), ox, oy};
};
function onMap(x,y) {return x>=0 && y>=0 && x<level.w && y<level.h}; // (with the rows below the floor, for what sticks out of it)
function aboveFloor(x,y) {return onMap(x,y) && y<floorRow()};
function put(gid,x,y,ox=brushHalf[0],oy=brushHalf[1],base=brushLayer,props=brushProps()) {
    if (!onMap(x,y)) return;
    if (isSprite(gid)) {putSprite(gid,x*16+ox,(y+1)*16+oy,props); return};
    ownCells(findLayer(base,ox,oy,true))[y*level.w+x] = gid;
};
function putSprite(gid,x,y,props) {
    level.objects = level.objects.filter(o=>o.x!=x || o.y!=y);
    level.objects.push({gid, x, y, props: {...props}, id: level.nextObject++});
    colourLists = null;
};
function contentAt(x,y) { // what the shape tools look at: the brush's layer, or the sprites
    const [ox,oy] = brushHalf;
    if (isSprite(selectedTile)) return level.objects.find(o=>o.x==x*16+ox && o.y==(y+1)*16+oy)?.gid || 0;
    return findLayer(brushLayer,ox,oy)?.cells[y*level.w+x] || 0;
};
function solidAt(gid,dx,dy) { // is there a pixel of it at (dx, dy) of its box?
    const [x,y,w,h] = artOf(gid);
    if (!isSprite(gid)) {
        const [bw,bh] = sizeOf(gid);
        if (gid & FLIP_H) dx = bw-1-dx;
        if (gid & FLIP_V) dy = bh-1-dy;
        if (gid & FLIP_D) [dx,dy] = [dy,dx];
    };
    return sheetPixels.data[((y+dy)*sheet.width+x+dx)*4+3] > 0;
};
// The topmost thing at a place (px on the map): a drawn pixel of it first, or else its box
function topAt(px,py) {
    let boxed = false;
    const hit = (gid,left,bottom)=>{
        const [w,h] = sizeOf(gid), dx = Math.floor(px-left), dy = Math.floor(py-bottom+h);
        if (dx<0 || dy<0 || dx>=w || dy>=h || !artOf(gid)) return 0;
        return solidAt(gid,dx,dy)?2:1;
    };
    if (layerShown[1]) {
        for (let i = level.objects.length-1; i >= 0; i--) {
            const o = level.objects[i], art = spriteArt(o.gid);
            let found = hit(o.gid,o.x,o.y);
            if (art) { // its picture: portals are bigger than their block
                const [dx,dy,w,h,,[[sx,sy]]] = art, ax = Math.floor(px-o.x-dx), ay = Math.floor(py-o.y+16-dy);
                found ||= ax>=0 && ay>=0 && ax<w && ay<h && spritePixels.data[((sy+ay)*spriteSheet.width+sx+ax)*4+3];
            };
            if (found) return {gid: o.gid, object: o};
        };
    };
    if (layerShown[0]) {
        for (let i = level.layers.length-1; i >= 0; i--) {
            const layer = level.layers[i];
            if (layer.attrs.visible=='0') continue;
            const cx = Math.floor((px-layer.ox)/16), cy = Math.floor((py-layer.oy)/16);
            for (let y = Math.min(level.h-1,cy+5); y >= Math.max(0,cy); y--) {
                for (let x = Math.min(level.w-1,cx); x >= Math.max(0,cx-5); x--) {
                    const gid = layer.cells[y*level.w+x], found = gid && hit(gid,x*16+layer.ox,y*16+16+layer.oy);
                    if (found==2) return {gid, layer, x, y};
                    if (found) boxed ||= {gid, layer, x, y};
                };
            };
        };
    };
    return boxed;
};
function removeItem(item) {
    if (item.object) {
        level.objects.splice(level.objects.indexOf(item.object),1);
        colourLists = null;
    } else {
        ownCells(item.layer)[item.y*level.w+item.x] = 0;
    };
};
function movedTo() { // bottom left corner, in px
    const [ax,ay] = dispToPx(drag[0],drag[1]), [bx,by] = dispToPx(...mousepos);
    const by16 = (a,b)=>moving.object && moving.pixels ? Math.round(b-a) : (Math.floor(b/16)-Math.floor(a/16))*16;
    const [x,y] = moving.object ? [moving.object.x,moving.object.y] : [moving.x*16+moving.layer.ox,moving.y*16+16+moving.layer.oy];
    return [x+by16(ax,bx),y+by16(ay,by)];
};
function putMoved() {
    const [x,y] = movedTo();
    if (moving.object) {
        const inside = x>-16 && y>0 && x<level.w*16 && y<=level.h*16;
        level.objects.push(inside?{...moving.object, x, y}:moving.object);
        colourLists = null;
    } else {
        const cx = (x-moving.layer.ox)/16, cy = (y-moving.layer.oy)/16-1;
        const at = onMap(cx,cy)?cy*level.w+cx:moving.y*level.w+moving.x;
        ownCells(moving.layer)[at] = moving.gid;
    };
};

function copyArea([x0,y0,x1,y1]) {
    const cells = [], objects = [];
    for (let layer of level.layers) {
        for (let y = y0; y <= y1; y++) {
            for (let x = x0; x <= x1; x++) {
                const gid = layer.cells[y*level.w+x];
                if (gid && layerShown[0]) cells.push({gid, base: layerBase(layer), ox: layer.ox, oy: layer.oy, x: x-x0, y: y-y0});
            };
        };
    };
    if (layerShown[1]) for (let o of level.objects) {
        const x = Math.floor(o.x/16), y = Math.floor((o.y-1)/16);
        if (x>=x0 && y>=y0 && x<=x1 && y<=y1) objects.push({gid: o.gid, x: o.x-x0*16, y: o.y-y0*16, props: {...o.props}});
    };
    return {w: x1-x0+1, h: y1-y0+1, cells, objects};
};
function removeArea([x0,y0,x1,y1]) {
    if (layerShown[0]) for (let layer of level.layers) {
        for (let y = Math.max(0,y0); y <= Math.min(y1,level.h-1); y++) {
            for (let x = Math.max(0,x0); x <= Math.min(x1,level.w-1); x++) {
                if (layer.cells[y*level.w+x]) ownCells(layer)[y*level.w+x] = 0;
            };
        };
    };
    if (layerShown[1]) level.objects = level.objects.filter(o=>{
        const x = Math.floor(o.x/16), y = Math.floor((o.y-1)/16);
        return !(x>=x0 && y>=y0 && x<=x1 && y<=y1);
    });
    colourLists = null;
};
function placeSelection(x,y) {
    for (let c of selection.cells) put(c.gid,x+c.x,y+c.y,c.ox,c.oy,c.base);
    for (let o of selection.objects) {
        const px = x*16+o.x, py = y*16+o.y;
        if (px>-16 && py>0 && px<level.w*16 && py<=level.h*16) putSprite(o.gid,px,py,o.props);
    };
    showLayers();
};
function placeBlock(pos=false) {
    if (selection) {placeSelection(...dispToGrid(...mousepos)); return};
    const spot = pos?{x: pos[0], y: pos[1]}:brushSpot();
    if (selectedTile==-1) {
        const place = dispToPx(...mousepos), at = pos?[pos[0]*16+8+brushHalf[0],pos[1]*16+8+brushHalf[1]]:place;
        const key = at.map(v=>Math.floor(v/8)).join();
        if (key==erased) return;
        erased = key;
        const found = topAt(...at);
        if (found) removeItem(found);
        return;
    };
    if (!layerShown[isSprite(selectedTile)?1:0]) return;
    put(isSprite(selectedTile)?selectedTile:(selectedTile|brushFlags)>>>0,spot.x,spot.y);
};

function drawShape(preview=false) {
    function place(x,y) {
        if (!preview) {placeBlock([x,y]); return};
        const scale = camera.z*cellSize/16;
        if (selectedTile!=-1) {
            drawObject((selectedTile|brushFlags)>>>0,(x*16+brushHalf[0])*scale+camera.x,(y*16+16+brushHalf[1])*scale+camera.y,scale);
        } else {
            ctx.fillStyle = '#f005';
            ctx.fillRect(x*16*scale+camera.x,y*16*scale+camera.y,16*scale,16*scale);
        };
    };
    let {x: x0, y: y0} = brushSpot([drag[0],drag[1]]);
    let {x: x1, y: y1} = brushSpot([drag[2],drag[3]]);
    let [dx,dy] = [x1-x0,y1-y0];
    let [sx,sy] = [Math.sign(dx),Math.sign(dy)];
    if (tool==1) { //draw line
        [dx,dy] = [Math.abs(dx),Math.abs(dy)];
        let err;
        if (dx>dy) {
            err = dx/2;
            while (x0!=x1) {
                place(x0,y0);
                err -= dy;
                if (err<0) {
                    y0 += sy;
                    err += dx;
                }
                x0 += sx;
            }
        } else {
            err = dy/2;
            while (y0!=y1) {
                place(x0,y0);
                err -= dx;
                if (err<0) {
                    x0 += sx;
                    err += dy;
                }
                y0 += sy;
            }
        }
        place(x1,y1)
    };
    if (tool==2) { //draw rectangle
        if (x0>x1) [x0,x1] = [x1,x0];
        if (y0>y1) [y0,y1] = [y1,y0];
        for (let x = x0; x < x1; x++) {place(x,y0)}
        for (let y = y0; y < y1; y++) {place(x1,y)}
        for (let x = x1; x > x0; x--) {place(x,y1)}
        for (let y = y1; y > y0; y--) {place(x0,y)}
    };
    if (tool==3 && onMap(x0,y0)) { //fill
        const target = contentAt(x0,y0), brush = isSprite(selectedTile)?selectedTile:(selectedTile|brushFlags)>>>0;
        if (selectedTile==-1?!target:target==brush) return;
        const todo = [[x0,y0]], seen = new Set();
        while (todo.length) {
            const [x,y] = todo.pop(), key = y*level.w+x;
            if (!onMap(x,y) || aboveFloor(x,y)!=aboveFloor(x0,y0) || seen.has(key) || contentAt(x,y)!=target) continue;
            seen.add(key);
            todo.push([x+1,y],[x,y+1],[x-1,y],[x,y-1]);
        };
        for (let key of seen) {
            if (selectedTile==-1) ownCells(findLayer(brushLayer,...brushHalf))[key] = 0
            else place(key%level.w,Math.floor(key/level.w));
        };
    };
};

// Blocks that fit together: outlined, one edge, corner, three edges, two sides, inner corner, fill.
// As drawn, the edge is on top, the corner top left, three edges leave the bottom open, two sides are left and right
const structures = {
    A: [83,2,3,6,7,4,5], B: [116,117,118,122,121,119,120], C: [5049,5050,5051,5055,5053,5052,5054],
    D: [5056,5057,5058,5062,5060,5059,5061], E: [168,161,162,165,166,163,193]
};
function structure() {
    const {x: startX, y: startY} = brushSpot(), layer = findLayer(brushLayer,...brushHalf), parts = structures[gid('structureType').value];
    const target = aboveFloor(startX,startY) && layer?.cells[startY*level.w+startX];
    if (!target) return;
    const family = new Set(parts.map(id=>id+1)), same = v=>family.has(target & ID_MASK)?family.has(v & ID_MASK):v==target;
    const inside = new Set(), todo = [[startX,startY]];
    while (todo.length) {
        const [x,y] = todo.pop(), key = y*level.w+x;
        if (!aboveFloor(x,y) || inside.has(key) || !same(layer.cells[key])) continue;
        inside.add(key);
        todo.push([x+1,y],[x,y+1],[x-1,y],[x,y-1]);
    };
    const old = layer.cells.slice(), cells = ownCells(layer);
    const filled = (x,y)=>y>=floorRow() || (x>=0 && y>=0 && x<level.w && (inside.has(y*level.w+x) || family.has(old[y*level.w+x] & ID_MASK)));
    const part = (which,turns)=>{
        let flags = 0;
        while (turns--) flags = turnFlags(flags,1);
        return ((parts[which]+1)|flags)>>>0;
    };
    for (let key of inside) {
        const x = key%level.w, y = Math.floor(key/level.w);
        const open = [[0,-1],[1,0],[0,1],[-1,0]].map(([dx,dy])=>!filled(x+dx,y+dy)); // up, right, down, left
        const count = open.filter(Boolean).length;
        let result;
        if (count==4) result = part(0,0)
        else if (count==3) result = part(3,(open.indexOf(false)+2)%4)
        else if (count==1) result = part(1,open.indexOf(true))
        else if (count==2 && open[0]==open[2]) result = part(4,open[0]?1:0)
        else if (count==2) result = part(2,[0,1,2,3].find(i=>open[i] && open[(i+3)%4]))
        else {
            const corner = [[-1,-1],[1,-1],[1,1],[-1,1]].findIndex(([dx,dy])=>!filled(x+dx,y+dy));
            result = corner<0?part(6,0):part(5,corner);
        };
        cells[key] = result;
    };
};

// Tiled's flags: first the diagonal flip, then the others
function turnFlags(flags,dir) {
    const h = !!(flags & FLIP_H), v = !!(flags & FLIP_V), d = !!(flags & FLIP_D);
    const [nh,nv] = dir==1?[!v,h]:[v,!h];
    return (nh*FLIP_H | nv*FLIP_V | (!d)*FLIP_D)>>>0;
};
function transform(change, flags) { // the selection, each thing's box by change(left, top, w, h, W, H) -> [left, top]
    const {w,h} = selection, turned = change.length==7, [W,H] = [w*16,h*16];
    const area = selectedArea, shift = turned?[Math.floor((w-h)/2),Math.floor((h-w)/2)]:[0,0];
    const fresh = area[0]>=0 && area[1]>=0 && area[2]<level.w && area[3]<level.h ? copyArea(area) : selection;
    removeArea(area);
    selection = {
        w: turned?h:w, h: turned?w:h,
        cells: fresh.cells.map(c=>{
            const [bw,bh] = sizeOf(c.gid), gid = ((c.gid & ID_MASK)|flags(c.gid & ~ID_MASK))>>>0;
            const [left,top] = change(c.x*16+c.ox,c.y*16+16+c.oy-bh,bw,bh,W,H).map(v=>Math.round(v/8)*8);
            const bottom = top+sizeOf(gid)[1], ox = mod(left,16), oy = mod(bottom,16);
            return {gid, base: c.base, ox, oy, x: (left-ox)/16, y: (bottom-oy)/16-1};
        }),
        objects: fresh.objects.map(o=>{
            const [left,top] = change(o.x,o.y-16,16,16,W,H);
            return {...o, gid: !turned&&change(0,0,0,0,0,1)[1]?flippedSprite(o.gid):o.gid, x: left, y: top+16};
        })
    };
    const [x,y] = [area[0]+shift[0],area[1]+shift[1]];
    selectedArea = [x,y,x+selection.w-1,y+selection.h-1];
    placeSelection(x,y);
    saveHistory(); draw();
};
function flippedSprite(gid) { // pads and portals that have an upside down twin
    const twins = [[10,12],[13,14],[37,38],[82,83],[253,254],[16,17],[18,19]].find(t=>t.includes(gid-SPRITE_FIRST));
    return twins?twins[twins[0]==gid-SPRITE_FIRST?1:0]+SPRITE_FIRST:gid;
};
function rotate(dir) {
    if (!selection) {brushFlags = turnFlags(brushFlags,dir); draw(); return};
    transform(dir==1?(l,t,w,h,W,H,turned)=>[H-t-h,l]:(l,t,w,h,W,H,turned)=>[t,W-l-w],flags=>turnFlags(flags,dir));
};
function flip(dir) {
    const flag = dir==1?FLIP_V:FLIP_H;
    if (!selection) {brushFlags = (brushFlags^flag)>>>0; draw(); return};
    transform(dir==1?(l,t,w,h,W,H)=>[l,H-t-h]:(l,t,w,h,W,H)=>[W-l-w,t],flags=>flags^flag);
};

function insert() {
    const type = parseInt(gid('insertType').value), adding = type<2, half = camera.z*cellSize*.5*adding;
    const [x,y] = dispToGrid(mousepos[0]+half,mousepos[1]+half);
    if (!aboveFloor(...dispToGrid(...mousepos))) return;
    if (type==0 && floorRow()<57) regrid(level.w,level.h+1,(cx,cy)=>[cx,cy<y?cy:cy==y?-1:cy-1],(ox,oy)=>[0,oy>=y?1:0]);
    if (type==1 && level.w<2048) regrid(level.w+1,level.h,(cx,cy)=>[cx<x?cx:cx==x?-1:cx-1,cy],(ox)=>[ox>=x?1:0,0]);
    if (type==2 && floorRow()>16) regrid(level.w,level.h-1,(cx,cy)=>[cx,cy<y?cy:cy+1],(ox,oy)=>oy!=y&&[0,oy>y?-1:0]);
    if (type==3 && level.w>32) regrid(level.w-1,level.h,(cx,cy)=>[cx<x?cx:cx+1,cy],(ox)=>ox!=x&&[ox>x?-1:0,0]);
    if (type%2==0) level.images = null;
    showSize(); colourLists = null;
};
function shiftGrid(x,y) {
    regrid(level.w,level.h,(cx,cy)=>[cx-x,cy-y],(cx,cy)=>cx+x>=0&&cx+x<level.w&&cy+y>=0&&cy+y<level.h&&[x,y]);
    saveHistory(); draw();
};
function toggleLayer(layer) {
    layerShown[layer] = !layerShown[layer];
    if (layer) {
        gid('toggleSprites').textContent = layerShown[layer]?'Hide Sprites':'Show Sprites'
    } else {
        gid('toggleTiles').textContent = layerShown[layer]?'Hide Tiles':'Show Tiles'
    };
    draw();
};

function saveHistory() {
    colourLists = null;
    history = history.slice(0,historyIndex+1);
    history.push(snapshot(level));
    if (history.length>200) history.shift();
    historyIndex = history.length-1;
    changed();
};
function changed() {
    clearTimeout(autosaveTimeout);
    autosaveTimeout = setTimeout(()=>{
        if (prefs[0]) {
            autosave(writeTmx(level));
            if (fileHandle) save();
        };
        if (hasPlayed && !playtesting) buildAhead();
    },1000);
};
function stepHistory(by) {
    if (!history[historyIndex+by]) return;
    historyIndex += by;
    level = snapshot(history[historyIndex]);
    selection = selectedArea = false;
    levelChanged(); draw(); changed();
};
function undo() {stepHistory(-1)};
function redo() {stepHistory(1)};

// ---- settings and files
function showSize() {
    widthInput.max = Math.max(2048,level.w); widthInput.min = Math.min(128,level.w); widthInput.value = level.w;
    heightInput.value = floorRow();
};
function showLayers() {
    const names = [...new Set(level.layers.map(layerBase))];
    if (JSON.stringify(names) == gid('layerSelect').names) return;
    gid('layerSelect').names = JSON.stringify(names);
    gid('layerSelect').replaceChildren(...names.map(name=>new Option(name,name)));
    if (!names.includes(brushLayer)) brushLayer = names.includes('Layer 1')?'Layer 1':names[0];
    gid('layerSelect').value = brushLayer;
};
function levelChanged() { // another level: everything on the page that shows it
    colourLists = null;
    if (!level.layers.length) findLayer('Layer 1',0,0,true);
    showSize(); showLayers(); showSettings();
};
function showSettings() {
    const props = level.props;
    for (let i of ['6','7']) gid(`setMax${i}`).classList.toggle('grayButton',(props['Max fall']||'6')!=i);
    for (let i of ['Main','Extra']) gid(`setMenu${i}`).classList.toggle('grayButton',(props.Menu||'Extra')!=i);
    gid('setMachineGBC').classList.toggle('grayButton',!playColour);
    gid('setMachineGB').classList.toggle('grayButton',playColour);
    gid('setOrder').value = props.Order||1;
    gid('setDifficulty').value = props.Difficulty||'NA';
    gid('setTitle').maxLength = props.Menu=='Main'?21:18;
    if (gid('setTitle').value.toUpperCase()!=(props.Title||'')) gid('setTitle').value = props.Title||'';
    gid('songSelect').value = props.Song||'none';
    for (let [context,colourId,property] of [[setBgCtx,'bgColour','BG colour'],[setGCtx,'groundColour','Ground colour']]) {
        const colour = hex6(props[property]);
        gid(colourId).value = colour;
        if (!colorsImg) continue;
        context.drawImage(colorsImg,0,0,280,70);
        const row = swatches.findIndex(r=>r.includes(colour));
        if (row<0) continue;
        const column = swatches[row].indexOf(colour);
        const [x,y] = row?[(column+1)*21.5+6,(row-1)*23+14]:[6,column*17+12];
        context.lineCap = 'round';
        for (let style of [['white',3],['black',2]]) {
            context.strokeStyle = style[0];
            context.lineWidth = style[1];
            context.beginPath();
            context.moveTo(x,y);
            context.lineTo(x+5,y+5);
            context.lineTo(x+10,y-10);
            context.stroke();
        };
    };
};
let propertyTimeout;
function updateProperty(name,value) {
    level.props[name] = value;
    colourLists = null;
    showSettings(); draw();
    clearTimeout(propertyTimeout);
    propertyTimeout = setTimeout(saveHistory,400);
};
function resetCamera() {
    camera.x = 40;
    camera.y = canvas.height-90-floorRow()*cellSize*camera.z;
};
function problem(text,details='') {
    gid('problemText').textContent = text;
    gid('problemDetails').textContent = details;
    gid('problemPopup').style.display = 'block';
};
function fileName() {return (level.props.Title||'level').toLowerCase().replace(/[^a-z0-9]+/g,'_').replace(/^_+|_+$/g,'')||'level'};
function download(blob,name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(()=>{URL.revokeObjectURL(url)},10000);
};
async function save() {
    const output = writeTmx(level);
    if (!window.showSaveFilePicker) {download(new Blob([output],{type: 'text/xml'}),fileName()+'.tmx'); return};
    try {
        if (!fileHandle) {
            fileHandle = await window.showSaveFilePicker({
                suggestedName: fileName()+'.tmx',
                types: [{description: 'TMX File - Pocket Dash Level', accept: {'text/xml': ['.tmx']}}]
            });
        };
        const writable = await fileHandle.createWritable();
        await writable.write(output);
        await writable.close();
    } catch (e) {
        if (e.name!='AbortError') {fileHandle = undefined; problem(`The level could not be saved: ${e.message}`)};
    };
};
function loadText(text) {
    if (playtesting) stopPlaytest();
    level = parseTmx(text); // (throws before anything changed)
    fileHandle = undefined; pathline = [];
    selection = selectedArea = false;
    levelChanged(); resetCamera(); saveHistory(); draw();
};
async function load(file) {
    if (!file) return;
    try {loadText(await file.text())} catch (e) {problem(e.message)};
};
async function loadGMD(data) {
    gid('loadingPopup').textContent = 'Loading GMD...'
    gid('loadingPopup').style.display = 'flex';
    try {
    if (!gmdRenderer) {
        await gdr.Renderer.initTextureInfo(
            'gdrweb/GJ_GameSheet-hd.plist',
            'gdrweb/GJ_GameSheet02-hd.plist'
        );
        gmdRenderer = new gdr.Renderer(
            new gdr.WebGLContext(gid('gmdCanvas')),
            'gdrweb/GJ_GameSheet-hd.png',
            'gdrweb/GJ_GameSheet02-hd.png'
        );
    };
    let text = await data.text();
    text = text.match(/<k>k4<\/k>\s*<s>([^<]*)<\/s>/)?.[1];
    if (!text) throw new Error('no level in it');
    
    const base64 = text.replace(/-/g, '+').replace(/_/g, '/')
        .padEnd(text.length + (4 - text.length % 4) % 4, '=');
    const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
    const stream = new Blob([bytes])
        .stream().pipeThrough(new DecompressionStream('gzip'));
    const decompressed = await new Response(stream).arrayBuffer();
    text = new TextDecoder('utf-8').decode(decompressed);
    gmd = await gdr.Level.parse(text);
    } catch (e) {problem(`That GMD file could not be opened (${e.message}).`)};
    gid('loadingPopup').style.display = 'none';
    draw();
};

// ---- building the ROM: the game's own converter, in Python, in a worker
const converter = new Worker('convert.worker.js');
let converterFailed = false, nextBuild = 1, lastBuild = null, hasPlayed = false; // lastBuild: {text, rom (a promise), done}
const builds = new Map();
converter.onmessage = ({data})=>{
    if (data.ready) return;
    if (data.failed) {converterStopped(data.failed); return};
    const build = builds.get(data.id);
    builds.delete(data.id);
    data.rom?build.resolve(data.rom):build.reject(Object.assign(new Error(data.error),{details: data.details}));
};
converter.onerror = (e)=>{converterStopped(e.message)};
function converterStopped(why) {
    converterFailed = true;
    const error = ()=>Object.assign(new Error('The converter could not be downloaded. Check your internet connection and reload the page.'),{details: why});
    for (let build of builds.values()) build.reject(error());
    builds.clear();
};
function build(text) {
    if (lastBuild?.text==text) return lastBuild.rom;
    const job = lastBuild = {text, done: false};
    job.rom = new Promise((resolve,reject)=>{
        if (converterFailed) {reject(new Error('The converter could not be downloaded. Check your internet connection and reload the page.')); return};
        builds.set(nextBuild,{resolve,reject});
        converter.postMessage({id: nextBuild++, tmx: text});
    }).finally(()=>{job.done = true});
    return job.rom;
};
function buildAhead() { // after the first playtest: the next one doesn't have to wait
    if (!lastBuild || lastBuild.done) build(writeFromStart()).catch(()=>{});
};
async function buildRom(fromStart) {
    gid('loadingPopup').textContent = 'Building ROM...';
    gid('loadingPopup').style.display = 'flex';
    try {return await build(fromStart?writeFromStart():writeTmx({...level, start: null}))}
    catch (e) {problem(e.message,e.details)}
    finally {gid('loadingPopup').style.display = 'none'};
};

// ---- playtesting
let gameBoy = null, audioCtx = null;
let emulationSpeed = 1, owedFrames = 0, lastTime = 0;
let pathline = [];
let songFrames = 0, attempt = -1, wasInLevel = false;
const PLAY_LEVEL = 3, LEVEL_COMPLETE = 6; // include/states.h
async function startPlaytest() {
    audioCtx ??= new AudioContext();
    audioCtx.resume();
    selection = selectedArea = false;
    const start = startState(playColour,parseInt(gid('songOffset').value)||0), column = level.start?.x??0, rom = await buildRom(true);
    if (!rom || playtesting) return;
    try {gameBoy = new GameBoy(await GameBoy.module(),rom,gameCtx,audioCtx,playColour,[game.symbols.setting_music_fix,game.symbols.fur_zalt],[game.start,start.bytes])} catch (e) {problem(e.message); return};
    gameBoy.column = column; gameBoy.startFrames = start.frames;
    hasPlayed = playtesting = true;
    wasInLevel = false; attempt = -1; pathline = []; playtestScroll = [0,0]; owedFrames = lastTime = 0; emulationSpeed = 1;
    gid('play').src = 'ui/pause.png';
    requestAnimationFrame(run);
};
function stopPlaytest() {
    playtesting = false;
    gameBoy?.stop();
    gameBoy = null;
    levelSong.pause();
    gid('play').src = 'ui/play.png';
    draw();
};
function run(time) {
    if (!playtesting) return;
    requestAnimationFrame(run);
    if (lastTime) owedFrames = Math.min(owedFrames+(time-lastTime)*59.7275/1000*emulationSpeed,5*emulationSpeed);
    lastTime = time;
    if (owedFrames<.9) return;
    const until = performance.now()+100;
    while (gameBoy.winding && performance.now()<until) {gameBoy.frame(); owedFrames = 0}; // (to the start pos block's place in the song)
    while (owedFrames>=.9) {
        gameBoy.frame();
        owedFrames = Math.max(0,owedFrames-1);
        if (!followGame()) {stopPlaytest(); return};
    };
    const scale = cellSize*camera.z/16;
    camera.x = canvas.width/2-(playtestState.x+80)*scale+playtestScroll[0];
    camera.y = canvas.height/2-(playtestState.y+72)*scale+playtestScroll[1];
    draw();
};
function followGame() { // where the game is, from its memory; false once it left the level
    const at = game.symbols, state = gameBoy.read(at.current_state);
    if (state!=PLAY_LEVEL && state!=LEVEL_COMPLETE) {
        if (wasInLevel) return false;
        playtestState = {x: gameBoy.column*16, y: floorRow()*16-128, playerX: gameBoy.column*16};
        return true;
    };
    const above = (64-floorRow())*16, player = at.player; // the game's map is 64 rows, ours stands at its bottom
    const progress = gameBoy.read16(at.cam_px), camY = gameBoy.read16(at.cam_py);
    if (camY<above-256) return true; // (not set up yet)
    const x = gameBoy.read16(player), y = gameBoy.read16(player+24)+gameBoy.read(player+3), dead = gameBoy.read(player+7);
    const moved = progress!=playtestState.progress, now = gameBoy.read16(at.attempt_count);
    if (state==PLAY_LEVEL && (now!=attempt || progress<(playtestState.progress||0))) {pathline = []; attempt = now; songFrames = gameBoy.startFrames};
    wasInLevel = true;
    if (progress) gameBoy.loading = false;
    // The picture is a frame older than cam_px and cam_py: the scroll registers have what it shows
    const signed = v => (v<<24)>>24, scx = gameBoy.read(0xFF43), left = Math.max(0,progress-32), mirrored = !!gameBoy.read(at.view_rev), start = mirrored?progress-32:left;
    playtestState = {
        progress, mirrored, x: start+signed((mirrored?-scx-144:scx)-start)+gameBoy.column*16, y: camY+signed(gameBoy.read(0xFF42)-camY)-above, playerX: x+gameBoy.column*16
    };
    if (playColour) playtestState.sky = scx-gameBoy.read(at.bg_gdma_shown);
    if (moved && !dead && state==PLAY_LEVEL) pathline.push([playtestState.playerX+8,y-above+8]);
    if (levelSong.src) { // your own song instead of the game's
        gameBoy.muted = true;
        if (moved && !dead) {
            songFrames++;
            if (levelSong.paused) {levelSong.currentTime = songFrames/60; levelSong.play().catch(()=>{})}
            else if (prefs[6] && Math.abs(levelSong.currentTime-songFrames/60)>.05) levelSong.currentTime = songFrames/60;
        } else levelSong.pause();
    };
    return true;
};
const playKeys = {
    ArrowUp: 'A', KeyX: 'A', Space: 'A', KeyZ: 'B', Enter: 'start', ShiftLeft: 'select', ShiftRight: 'select',
    ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right'
};
for (let [type,down] of [['keydown',true],['keyup',false]]) {
    document.addEventListener(type,(e)=>{
        if (!playtesting || !gameBoy) return;
        if (e.code=='Escape' && down) {stopPlaytest(); return};
        if (e.key=='.') emulationSpeed = down?2:1;
        if (e.key==',') emulationSpeed = down?.5:1;
        if (!playKeys[e.code]) return;
        e.preventDefault();
        if (!e.repeat) gameBoy.press(playKeys[e.code],down);
    });
};
window.addEventListener('blur',()=>{if (gameBoy) for (let b of new Set(Object.values(playKeys))) gameBoy.press(b,false)});

// Sprites move while nothing else happens, too
setInterval(()=>{
    moving60 = Math.floor(performance.now()/1000*60);
    if (sawMoving && !playtesting && !document.hidden) draw();
},1000/12);

// ---- start
let startPosImg, colorsImg;
(async ()=>{
    let sky, ground, attemptImg;
    [game,sheet,spriteSheet,sky,ground,startPosImg,colorsImg,attemptImg] = await Promise.all([
        fetch('pocketdash/game.json').then(r=>r.json()), ...['pocketdash/tiles.png','pocketdash/sprites.png','pocketdash/sky.png','pocketdash/ground.png','startpos.png','colors.png','attempt.png'].map(loadImage)
    ]);
    const pixels = img=>{
        const context = new OffscreenCanvas(img.width,img.height).getContext('2d');
        context.drawImage(img,0,0);
        return context.getImageData(0,0,img.width,img.height);
    };
    sheetPixels = pixels(sheet); spritePixels = pixels(spriteSheet);
    preparePaint();
    const shades = (img,right,down)=>{ // starting there in the picture, as the game's do
        const {data,width,height} = pixels(img);
        return {width, height, shades: Array.from({length: width*height},(_,i)=>{
            const x = (i+right)%width, y = (Math.floor(i/width)+down)%height;
            return Math.round(data[(y*width+x)*4]/85);
        })};
    };
    patterns = {sky: shades(sky,4,36), ground: shades(ground,30,0)};
    attemptCtx.drawImage(attemptImg,0,0);
    const letters = attemptCtx.getImageData(0,0,119,8); // (its blue is where the sky shows)
    for (let i = 0; i < letters.data.length; i += 4) if (letters.data[i+2]-letters.data[i]>50) letters.data[i+3] = 0;
    attemptCtx.putImageData(letters,0,0);
    gid('songSelect').replaceChildren(...['none',...game.songs].map(song=>new Option(song,song)));
    for (let group of ['Main levels','Extra levels','Test levels']) {
        const list = document.createElement('optgroup');
        list.label = group;
        list.append(...game.levels.filter(l=>l.group==group).map(l=>new Option(l.title,l.file)));
        gid('levelSelect').append(list);
    };
    createTileButtons();
    const saved = prefs[0] && await loadAutosave();
    if (saved) try {level = parseTmx(saved)} catch {};
    levelChanged(); resetCamera(); saveHistory(); draw();
})().catch(e=>{problem('The editor could not be loaded. Reload the page.',String(e.stack||e))});
