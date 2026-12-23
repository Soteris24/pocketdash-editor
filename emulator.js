// The Game Boy the levels are played on: binjgb (Ben Smith, MIT licence, https://github.com/binji/binjgb)
const BINJGB = 'https://cdn.jsdelivr.net/gh/binji/binjgb@666cb0c8cd52b9a34fcea8f4b3ff00f26dcba447/docs/';
const TICKS_PER_FRAME = 70224, AUDIO_FRAMES = 2048;

class GameBoy {
    static module() {
        GameBoy.loading ??= new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = BINJGB + 'binjgb.js';
            script.onload = () => Binjgb({locateFile: file => BINJGB + file}).then(resolve, reject);
            script.onerror = () => {GameBoy.loading = null; reject(new Error('The Game Boy emulator could not be downloaded. Check your internet connection.'))};
            document.head.append(script);
        });
        return GameBoy.loading;
    };
    // musicFix: the addresses of the game's MUSIC FIX setting and of what it changes
    constructor(m, rom, context, audio, colour=true, musicFix=null) {
        this.m = m; this.context = context; this.audio = audio; this.muted = false; this.soundAt = 0;
        this.rom = m._malloc(rom.length);
        const memory = new Uint8Array(m.HEAP8.buffer, this.rom, rom.length);
        memory.set(rom);
        if (musicFix) this.forceMusicFix(memory, ...musicFix);
        if (!colour) {
            memory[0x143] = memory[0x146] = 0; // no Color, no Super Game Boy (binjgb would be one)
            let sum = 0;
            for (let i = 0x134; i < 0x14D; i++) sum = (sum-memory[i]-1) & 255;
            memory[0x14D] = sum;
        };
        this.e = m._emulator_new_simple(this.rom, rom.length, audio.sampleRate, AUDIO_FRAMES, 0); // (0: plain colours, as the editor shows them)
        if (!this.e) throw new Error('The emulator did not accept the ROM.');
        this.joypad = m._joypad_new();
        m._emulator_set_default_joypad_callback(this.e, this.joypad);
        this.image = context.createImageData(160, 144);
    };
    // binjgb counts the music's volume steps the wrong way: notes got louder instead of fading. The game's
    // MUSIC FIX is made for that, so it is always on here: sound_init's test of the setting is taken out,
    // ld a,(setting) / or a / jr z,+5 / ld hl,zalt / ld (hl),9
    forceMusicFix(memory, setting, zalt) {
        const code = [0xFA, setting & 255, setting >> 8, 0xB7, 0x28, 0x05, 0x21, zalt & 255, zalt >> 8, 0x36, 0x09];
        for (let at = memory.indexOf(0xFA); at >= 0; at = memory.indexOf(0xFA, at+1)) {
            if (!code.every((byte, i) => memory[at+i] == byte)) continue;
            memory[at+4] = memory[at+5] = 0; // nop
            return;
        };
        console.warn('MUSIC FIX not found in the ROM');
    };
    press(button, down) {this.m[`_set_joyp_${button}`](this.e, down)};
    read(address) {return this.m._emulator_read_mem(this.e, address)};
    read16(address) {return this.read(address) + this.read(address+1)*256};
    frame() {
        const until = this.m._emulator_get_ticks_f64(this.e)+TICKS_PER_FRAME;
        for (let event = 0; !(event & 5);) { // to the end of the picture (or a frame's time: the screen is off)
            event = this.m._emulator_run_until_f64(this.e, until);
            if (event & 2) this.sound();
        };
        this.image.data.set(new Uint8Array(this.m.HEAP8.buffer, this.m._get_frame_buffer_ptr(this.e), 160*144*4));
        this.context.putImageData(this.image, 0, 0);
    };
    sound() {
        const now = this.audio.currentTime;
        if (this.muted || this.audio.state != 'running') {this.soundAt = 0; return};
        if (this.soundAt > now+.3) return; // (running fast: what doesn't fit is left out)
        if (this.soundAt < now) this.soundAt = now+.08;
        const from = new Uint8Array(this.m.HEAP8.buffer, this.m._get_audio_buffer_ptr(this.e), AUDIO_FRAMES*2);
        const buffer = this.audio.createBuffer(2, AUDIO_FRAMES, this.audio.sampleRate);
        for (let c = 0; c < 2; c++) {
            const to = buffer.getChannelData(c);
            for (let i = 0; i < AUDIO_FRAMES; i++) to[i] = from[2*i+c]/510;
        };
        const source = this.audio.createBufferSource();
        source.buffer = buffer;
        source.connect(this.audio.destination);
        source.start(this.soundAt);
        this.soundAt += AUDIO_FRAMES/this.audio.sampleRate;
    };
    stop() {
        this.m._emulator_delete(this.e); // (frees the ROM too)
        this.m._joypad_delete(this.joypad);
        this.e = 0;
    };
};
