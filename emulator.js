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
    constructor(m, rom, context, audio, colour=true) {
        this.m = m; this.context = context; this.audio = audio; this.muted = false; this.soundAt = 0;
        this.rom = m._malloc(rom.length);
        const memory = new Uint8Array(m.HEAP8.buffer, this.rom, rom.length);
        memory.set(rom);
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
    press(button, down) {this.m[`_set_joyp_${button}`](this.e, down)};
    read(address) {return this.m._emulator_read_mem(this.e, address)};
    read16(address) {return this.read(address) + this.read(address+1)*256};
    frame() {
        const until = this.m._emulator_get_ticks_f64(this.e)+TICKS_PER_FRAME;
        for (let event = 0; !(event & 4);) {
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
        this.m._emulator_delete(this.e);
        this.m._joypad_delete(this.joypad);
        this.m._free(this.rom);
        this.e = 0;
    };
};
