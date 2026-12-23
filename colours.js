// The game's colours, as the Game Boy Color works them out (src/famidash_bg.c): 5 bits a channel, its shades,
// and its fades, step by step.
const GB_COLOURS = ['sky','darker','outline','cube1','border','body','ground','grid18','grid9']; // what a trigger can change
const FADE_TIMES = { // frames, how many frames a step takes, and the step for a change of d (in 1/256)
    '0.3 s': [18, 1, d => Math.floor(d*57/4)], 'instant': [1, 1, d => d*256],
    '0.5 s': [30, 1, d => slowStep(d,0)], '1 s': [60, 1, d => slowStep(d,1)], '2 s': [120, 1, d => slowStep(d,2)],
    '4 s': [240, 1, d => slowStep(d,3)], '10 s': [120, 5, d => slowStep(d,2)]
};
function slowStep(d, halved) {
    const step = Math.round(Math.abs(d)*256/30) >> halved;
    return d<0?-step:step;
};
function toGb(colour) { // '#rrggbb' or Tiled's '#aarrggbb'
    const c = hex6(colour);
    return [1,3,5].map(i => Math.round(parseInt(c.slice(i,i+2),16)*31/255));
};
function to8(c) {return c.map(v => (v<<3) | (v>>2))};
function toHex(c) {return '#' + to8(c).map(v => v.toString(16).padStart(2,'0')).join('')};
function shadeOf(c, part) {return c.map(v => Math.round(v*part/256))};
function addSky(c, sky) {return c.map((v,i) => Math.min(31, v+(sky[i]>>2)))};
function nearWhite(c) {return c.every(v => v>=25)};
function outlineOn(c, sky) {return nearWhite(c) && nearWhite(sky) ? [0,0,0] : c}; // (white on white can't be seen)
function isDark(colour) { // nearest to one of the dark swatches: the ground's darkest lines are lighter then
    const rgb = c => [1,3,5].map(i => parseInt(c.slice(i,i+2),16)), own = rgb(hex6(colour));
    const distance = c => rgb(c).reduce((sum,v,i) => sum+(v-own[i])**2,0);
    return ['#000000','#666666',...swatches[1]].includes(swatches.flat().reduce((a,b) => distance(b)<distance(a)?b:a));
};
function skyColours(sky, outline) {
    const {sky_darker, border, body} = game.shades;
    return {
        sky, darker: shadeOf(sky,sky_darker), outline: outlineOn(outline,sky), cube1: addSky(game.cube[0],sky),
        border: shadeOf(sky,border), body: shadeOf(sky,body)
    };
};
function groundColours(colour) {
    const c = toGb(colour);
    return {ground: c, grid18: shadeOf(c,game.shades.grid_18), grid9: shadeOf(c,isDark(colour)?game.shades.grid_9_dark:game.shades.grid_9)};
};

// The frame of the level in which its camera has come this far
function frameAt(x) {return Math.max(0, Math.ceil(x*256/714))};
function fadeLength(time) {return FADE_TIMES[time][0]*FADE_TIMES[time][1]};
// All the level's fades: [{frame, from, to, time}], each from what was on the screen when it began
function colourFades(l) {
    let sky = toGb(l.props['BG colour']), ground = toGb(l.props['Ground colour']), outline = [31,31,31];
    let to = {...skyColours(sky,outline), ...groundColours(l.props['Ground colour'])};
    const fades = [{frame: -1, from: to, to, time: 'instant'}];
    for (let o of l.objects.filter(o => o.gid>=BG_TRIGGER).sort((a,b) => a.x-b.x)) {
        const frame = frameAt(o.x), last = fades.at(-1), colour = toGb(o.props.Colour || '#ffffff');
        if (o.gid==OUTLINE_TRIGGER) { // at once
            outline = colour;
            const shown = {outline: outlineOn(outline,sky)};
            to = {...to, ...shown};
            // (a fade that is just changing the outline goes on, and ends in the new colour)
            const goesOn = frame-last.frame-2 < fadeLength(last.time) && last.from.outline.join()!=(last.stepTo ?? last.to).outline.join();
            fades.push({...last, shownFrom: frame, to, ...(goesOn ? {stepTo: last.stepTo ?? last.to} : {from: {...last.from, ...shown}, stepTo: to})});
            continue;
        };
        const before = o.gid==BG_TRIGGER ? sky : ground;
        if (colour.join()==before.join()) continue;
        if (o.gid==BG_TRIGGER) {sky = colour; to = {...to, ...skyColours(sky,outline)}}
        else {ground = colour; to = {...to, ...groundColours(o.props.Colour || '#ffffff')}};
        fades.push({frame, from: fadedColours(last,frame), to, time: FADE_TIMES[o.props.Fade]?o.props.Fade:'0.3 s'});
    };
    return fades;
};
function fadedColours(fade, frame) {
    const [steps, wait, step] = FADE_TIMES[fade.time], done = Math.floor((frame-fade.frame-2)/wait); // (it takes two frames to set up)
    if (done>=steps) return fade.to;
    if (done<=0) return fade.from;
    return Object.fromEntries(GB_COLOURS.map(name => [name, fade.from[name].map((v,i) => {
        const d = (fade.stepTo ?? fade.to)[name][i]-v;
        return d ? (v*256+128+done*step(d))>>8 : v;
    })]));
};
function coloursAt(fades, x) {
    const frame = frameAt(x);
    return fadedColours(fades.findLast(f => (f.shownFrom ?? f.frame)<=frame) ?? fades[0], frame);
};
// The fade still going at a place, as the fade time closest to what is left of it; false without one
function fadeLeft(fades, x) {
    const frame = frameAt(x), f = fades.findLast(f => f.frame<=frame), left = f.frame+2+fadeLength(f.time)-frame;
    if (f.frame<0 || left<=0) return false;
    return Object.keys(FADE_TIMES).reduce((a,b) => Math.abs(fadeLength(b)-left)<Math.abs(fadeLength(a)-left)?b:a);
};
// Everything the map is drawn with, from those: the pattern's and ground's four colours, and what follows from the sky
function allColours(c) {
    return {
        ...c, cube2: addSky(game.cube[1],c.sky), quarter: c.sky.map(v => v>>2), mix: c.sky.map((v,i) => (5*v+3*c.outline[i])>>3),
        skyPattern: [c.sky,c.border,c.body,c.body], groundPattern: [[31,31,31],c.ground,c.grid18,c.grid9]
    };
};
// The same from the Game Boy's own palettes, while it plays (32 colours: 8 palettes of 4)
function coloursOf(palettes) {
    const p = (palette,colour) => palettes[palette*4+colour];
    return {
        sky: p(0,0), darker: p(0,1), outline: p(0,3), cube1: p(2,3), cube2: p(7,1), quarter: p(6,2), mix: p(6,3), ground: p(4,1),
        skyPattern: palettes.slice(12,16), groundPattern: palettes.slice(16,20)
    };
};
