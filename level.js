// A Pocket Dash level: what Tiled's .tmx holds. Layers of objects (each on a 16 px grid, some half a block
// off), and the SP layer's sprites, which can be anywhere.
// Inside the editor an object is one number, Tiled's: GD objects from 1, sprites from 10001, plus the
// flags that turn it.
const SPRITE_FIRST = 10001;
const FLIP_H = 0x80000000, FLIP_V = 0x40000000, FLIP_D = 0x20000000, ID_MASK = 0x1FFFFFFF;
const ROWS_BELOW = 3; // rows of the map below the floor
const BG_TRIGGER = SPRITE_FIRST+256, GROUND_TRIGGER = SPRITE_FIRST+257, OUTLINE_TRIGGER = SPRITE_FIRST+258;
const MIRROR_PORTALS = [SPRITE_FIRST+121, SPRITE_FIRST+126];
const PX_PER_FRAME = 714/256; // the player's speed (src/gameplay.c SCROLL_SPEED_FP)
const DEFAULT_COLOUR = '#155fd9';

const PROPERTY_KINDS = {
    'BG colour': {type: 'color'}, 'Ground colour': {type: 'color'}, 'Max fall': {type: 'int'}, 'Order': {type: 'int'}, 'Save slot': {type: 'int'},
    'Menu': {propertytype: 'Menu'}, 'Song': {propertytype: 'Song'}, 'Difficulty': {propertytype: 'Difficulty'}, 'Title': {},
    'Colour': {type: 'color'}, 'Fade': {propertytype: 'FadeTime'}, 'Instant': {type: 'bool'},
};

function isSprite(gid) {return (gid & ID_MASK) >= SPRITE_FIRST};
function floorRow() {return level.h - ROWS_BELOW};
function hex6(colour) {return '#' + (colour || DEFAULT_COLOUR).slice(-6).toLowerCase()};
function layerBase(layer) {return layer.name.replace(/( [+-]\d+[xy])+/, '')};
function escapeXml(text) {return String(text).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'})[c])};

function newLevel(w=256, h=30) {
    return {
        w, h, nextLayer: 20, nextObject: 1, first: [1, SPRITE_FIRST], images: null, start: null, // start: {x, y}, the start pos block's cell
        props: {
            'BG colour': '#ff155fd9', 'Ground colour': '#ff155fd9', 'Max fall': '6', 'Menu': 'Extra', 'Order': '1',
            'Song': 'none', 'Title': 'MY LEVEL', 'Difficulty': 'Normal'
        },
        layers: ['Layer 1', 'Layer 2', 'Layer 3'].map((name, i) => ({id: i+6, name, ox: 0, oy: 0, attrs: {}, xml: '', cells: new Uint32Array(w*h)})),
        objects: []
    };
};

// An unchanging copy: the cells are shared until one side writes (ownCells)
function snapshot(l) {
    for (let layer of l.layers) layer.shared = true;
    return {
        ...l, props: {...l.props}, layers: l.layers.map(x => ({...x})),
        objects: l.objects.map(o => ({...o, props: {...o.props}}))
    };
};
function ownCells(layer) {
    if (layer.shared) {layer.cells = layer.cells.slice(); layer.shared = false};
    return layer.cells;
};

// The layer of this name with this offset (0 or 8 px); made when there is none yet
function findLayer(base, ox, oy, create=false) {
    let found = level.layers.find(l => layerBase(l) == base && l.ox == ox && l.oy == oy);
    if (!found && create) {
        found = {
            id: level.nextLayer++, name: base + (ox?` +${ox}x`:'') + (oy?` +${oy}y`:''), ox, oy, attrs: {}, xml: '',
            cells: new Uint32Array(level.w*level.h)
        };
        const last = level.layers.findLastIndex(l => layerBase(l) == base);
        level.layers.splice(last<0?level.layers.length:last+1, 0, found);
    };
    return found;
};

// Every cell from (x, y) of the old map at from(x, y); objects by move(cell x, cell y) -> [dx, dy] or false to drop
function regrid(w, h, from, move) {
    for (let layer of level.layers) {
        const old = layer.cells, cells = new Uint32Array(w*h);
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                const [sx, sy] = from(x, y);
                if (sx >= 0 && sy >= 0 && sx < level.w && sy < level.h) cells[y*w+x] = old[sy*level.w+sx];
            };
        };
        layer.cells = cells; layer.shared = false;
    };
    level.objects = level.objects.filter(o => {
        const by = move(Math.floor(o.x/16), Math.floor((o.y-1)/16));
        if (!by) return false;
        o.x += by[0]*16; o.y += by[1]*16;
        return true;
    });
    if (level.start) {
        const by = move(level.start.x, level.start.y), x = level.start.x+by?.[0], y = level.start.y+by?.[1];
        level.start = by && x>=0 && y>=0 && x<=w-16 && y<h-ROWS_BELOW ? {x, y} : null;
    };
    level.w = w; level.h = h;
};

// ---- TMX
function readProperties(node) {
    return Object.fromEntries([...node.querySelectorAll(':scope > properties > property')].map(p => [p.getAttribute('name'), p.getAttribute('value') ?? p.textContent]));
};
function writeProperties(props, indent) {
    const names = Object.keys(props);
    if (!names.length) return '';
    return `${indent}<properties>\n` + names.map(name => {
        const kind = Object.entries(PROPERTY_KINDS[name] || {}).map(([k, v]) => ` ${k}="${v}"`).join('');
        return `${indent} <property name="${escapeXml(name)}"${kind} value="${escapeXml(props[name])}"/>\n`;
    }).join('') + `${indent}</properties>\n`;
};

function parseTmx(text) {
    const doc = new DOMParser().parseFromString(text, 'text/xml'), map = doc.querySelector('map');
    if (!map || doc.querySelector('parsererror')) throw new Error("This isn't a level file (.tmx).");
    if (map.getAttribute('infinite') == '1') throw new Error('This is an infinite map. Turn that off in Tiled: Map > Map Properties > Infinite.');
    const sets = [...map.querySelectorAll(':scope > tileset')].map(t => [parseInt(t.getAttribute('firstgid')), t.getAttribute('source') || '']);
    const first = ['gd_objects.tsx', 'sprites.tsx'].map(name => sets.find(s => s[1].endsWith(name))?.[0]);
    if (!first[0] || !first[1]) throw new Error("This level isn't made of Pocket Dash's objects (gd_objects.tsx and sprites.tsx).");
    const inside = gid => {
        const id = gid & ID_MASK;
        if (!id) return 0;
        const moved = (first[1] > first[0] ? id >= first[1] : id < first[0]) ? id-first[1]+SPRITE_FIRST : id-first[0]+1;
        return ((gid & ~ID_MASK) | moved) >>> 0;
    };
    const w = parseInt(map.getAttribute('width')), h = parseInt(map.getAttribute('height'));
    const layers = [...map.querySelectorAll('layer')].map(l => {
        const data = l.querySelector('data');
        if (data.getAttribute('encoding') != 'csv') throw new Error('The tile layers have to be saved as CSV. In Tiled: Map > Map Properties > Tile Layer Format.');
        const attrs = Object.fromEntries([...l.attributes].map(a => [a.name, a.value]).filter(a => !['id', 'name', 'width', 'height', 'offsetx', 'offsety'].includes(a[0])));
        const properties = l.querySelector(':scope > properties'); // (as they are: the editor has nothing to change them)
        const cells = Uint32Array.from(data.textContent.split(','), n => inside(parseInt(n)));
        if (cells.length != w*h) throw new Error(`The layer ${l.getAttribute('name')} doesn't have the map's size.`);
        return {
            id: parseInt(l.getAttribute('id')), name: l.getAttribute('name') || 'Layer 1',
            ox: parseFloat(l.getAttribute('offsetx') || 0), oy: parseFloat(l.getAttribute('offsety') || 0),
            attrs, xml: properties ? new XMLSerializer().serializeToString(properties) : '', cells
        };
    });
    const objects = [...map.querySelectorAll('objectgroup[name="SP"] > object[gid]')].map(o => ({
        gid: inside(parseInt(o.getAttribute('gid'))), x: parseFloat(o.getAttribute('x')), y: parseFloat(o.getAttribute('y')),
        id: parseInt(o.getAttribute('id')), props: readProperties(o)
    }));
    const block = map.querySelector('objectgroup[name="Start pos"] > object');
    const [sx, sy] = block ? ['x', 'y'].map(k => Math.floor(parseFloat(block.getAttribute(k))/16)) : [-1, -1];
    return {
        w, h, layers, objects, first, props: readProperties(map),
        start: sx>=0 && sy>=0 && sx<=w-16 && sy<h-ROWS_BELOW ? {x: sx, y: sy} : null,
        images: [...map.querySelectorAll(':scope > imagelayer')].map(i => new XMLSerializer().serializeToString(i)),
        nextLayer: Math.max(20, ...layers.map(l => l.id+1)), nextObject: Math.max(1, ...[...map.querySelectorAll('object[id]')].map(o => parseInt(o.getAttribute('id'))+1))
    };
};

// from: the first column written (a playtest from the start position)
function writeTmx(l, from=0) {
    const w = l.w-from, first = l.first;
    const outside = gid => {
        const id = gid & ID_MASK;
        return id ? (((gid & ~ID_MASK) | (id >= SPRITE_FIRST ? id-SPRITE_FIRST+first[1] : id-1+first[0])) >>> 0) : 0;
    };
    const same = first[0] == 1 && first[1] == SPRITE_FIRST;
    const images = l.images ?? [
        '<imagelayer id="3" name="BG preview">\n  <image source="../previews/template_bg.png"/>\n </imagelayer>',
        `<imagelayer id="4" name="Ground preview" offsetx="0" offsety="${(l.h-ROWS_BELOW)*16}">\n  <image source="../previews/template_ground.png"/>\n </imagelayer>`
    ];
    let out = `<?xml version="1.0" encoding="UTF-8"?>
<map version="1.10" tiledversion="1.11.2" orientation="orthogonal" renderorder="right-down" width="${w}" height="${l.h}" tilewidth="16" tileheight="16" infinite="0" nextlayerid="${l.nextLayer}" nextobjectid="${l.nextObject+(l.start && !from ? 1 : 0)}">
${writeProperties(l.props, ' ')} <tileset firstgid="${first[0]}" source="../objects/gd_objects.tsx"/>
 <tileset firstgid="${first[1]}" source="../objects/sprites.tsx"/>
${images.map(i => ` ${i}\n`).join('')}`;
    for (let layer of l.layers) {
        const attrs = Object.entries(layer.attrs).map(([k, v]) => ` ${k}="${escapeXml(v)}"`).join('');
        const rows = [];
        for (let y = 0; y < l.h; y++) {
            const row = layer.cells.subarray(y*l.w+from, (y+1)*l.w);
            rows.push(same ? row.join(',') : Array.from(row, outside).join(','));
        };
        out += ` <layer id="${layer.id}" name="${escapeXml(layer.name)}" width="${w}" height="${l.h}"${attrs}${layer.ox||layer.oy?` offsetx="${layer.ox}" offsety="${layer.oy}"`:''}>
${layer.xml?`  ${layer.xml}\n`:''}  <data encoding="csv">\n${rows.join(',\n')}\n</data>\n </layer>\n`;
    };
    out += ' <objectgroup id="2" name="SP">\n';
    for (let o of l.objects) {
        const x = o.x-from*16;
        if (x <= -16) continue;
        const props = writeProperties(o.props, '   ');
        out += `  <object id="${o.id}" gid="${outside(o.gid)}" x="${x}" y="${o.y}" width="16" height="16"${props?`>\n${props}  </object>`:'/>'}\n`;
    };
    out += ' </objectgroup>\n';
    if (l.start && !from) out += ` <objectgroup id="1" name="Start pos" color="#00ff00">
  <object id="${l.nextObject}" name="Start pos" x="${l.start.x*16}" y="${l.start.y*16}" width="16" height="16"/>
 </objectgroup>\n`; // (for the editor: the game only reads SP)
    return out + '</map>\n';
};

// The level from the start pos block on. What the player went through before it (gamemode, gravity, size, the height)
// is startState's: only the colours and a mirrored view come from the level
function writeFromStart() {
    const start = level.start;
    if (!start?.x) return writeTmx({...level, start: null});
    const l = snapshot(level), at = start.x*16, fades = colourFades(level);
    const last = (...ids) => l.objects.filter(o => ids.includes(o.gid-SPRITE_FIRST) && o.x < at).sort((a, b) => a.x-b.x).at(-1);
    const now = coloursAt(fades, at), fading = fadeLeft(fades, at);
    const carried = [last(258), ...(fading ? [last(256), last(257)] : [])].filter(Boolean).map(o => ({...o, x: at, props: {...o.props, ...(fading && o.gid != OUTLINE_TRIGGER ? {Fade: fading} : {})}}));
    const mirror = last(121, 126);
    if (mirror?.gid == MIRROR_PORTALS[1]) carried.push({...mirror, x: at+16, y: (start.y+1)*16, props: {Instant: 'true'}});
    l.props['BG colour'] = '#ff'+(fading ? toHex(now.sky) : hex6(last(256)?.props.Colour ?? l.props['BG colour'])).slice(-6);
    l.props['Ground colour'] = '#ff'+(fading ? toHex(now.ground) : hex6(last(257)?.props.Colour ?? l.props['Ground colour'])).slice(-6);
    l.objects = l.objects.filter(o => o.x >= at).concat(carried.map(o => ({...o, id: l.nextObject++})));
    return writeTmx(l, start.x);
};
// How the player is at the start pos block, as the ROM wants it (tools/slot/make_kit.py SlotStart); frames: of music before it
function startState(colour, moreFrames=0) {
    const start = level.start, frames = Math.min(65535, Math.max(0, (start ? frameAt(start.x*16) : 0)+moreFrames));
    if (!start) return {on: 0, frames, bytes: [0, frames&255, frames>>8]};
    const at = start.x*16, above = (64-floorRow())*16;
    const last = (...ids) => level.objects.filter(o => ids.includes(o.gid-SPRITE_FIRST) && o.x < at).sort((a, b) => a.x-b.x).at(-1);
    const portal = last(0, 1, 2, 3), mode = portal ? portal.gid-SPRITE_FIRST : 0;
    const gravity = [9, 18, 19].includes(last(8, 9, 16, 17, 18, 19)?.gid-SPRITE_FIRST), mini = last(24, 25)?.gid == SPRITE_FIRST+24;
    // the camera, where the game's would be (src/gameplay.c update_camera_y)
    const y = above+start.y*16, portalY = portal ? above+portal.y-16 : 0, lowest = colour ? 896 : 880;
    let camera = y-64;
    if (mode == 1 || mode == 3) {
        const top = Math.min(portalY > 40 ? (portalY-40) & 0xFFF0 : 0, 1024-160);
        camera = Math.max(0, top+Math.floor(Math.min(144, Math.max(0, y-top))*57/256)-8);
    } else if (mode == 2) camera = Math.max(0, portalY-48);
    camera = Math.min(lowest, Math.max(above, y-128, Math.min(y, camera)));
    const most = colour ? 49 : 48, first = camera >> 4, final = (camera+143) >> 4; // (band_for_cam)
    const band = first < most+2 ? Math.max(0, first-3) : final+2 > most+15 ? final-12 : most;
    const base = Math.min(768, Math.max(above, y-128)), word = v => [v&255, v>>8];
    return {on: 1, frames, bytes: [1, ...word(frames), ...word(camera), ...word(portalY), ...word(base), y-base, mode, +gravity, +mini, Math.min(most, Math.max(above >> 4, band))]};
};
