/* Bloodcast <blood-cast> zero-dependency Web Component (pure vanilla JS + Blood WASM core) */
(() => {
  'use strict';
  if (typeof HTMLElement === 'undefined') return;

  // Background, foreground, then colors 0-15. With only 8, or 8 plus bright black and white, the rest repeat the normal ones.
  const THEMES = {
    pulse: '111113 dcdce1 6b6b75 ff6b7c 7fd6a2 f0c674 86b4ff d7a3e8 7fd3dc dcdce1 8d8d96 ffffff',
    'tokyo-night': '1a1b26 c0caf5 15161e f7768e 9ece6a e0af68 7aa2f7 bb9af7 7dcfff a9b1d6 414868 c0caf5',
    catppuccin: '1e1e2e cdd6f4 45475a f38ba8 a6e3a1 f9e2af 89b4fa f5c2e7 94e2d5 bac2de 585b70 a6adc8',
    gruvbox: '282828 ebdbb2 282828 cc241d 98971a d79921 458588 b16286 689d6a a89984 928374 fb4934 b8bb26 fabd2f 83a598 d3869b 8ec07c ebdbb2',
    dracula: '282a36 f8f8f2 21222c ff5555 50fa7b f1fa8c bd93f9 ff79c6 8be9fd f8f8f2 6272a4 ff6e6e 69ff94 ffffa5 d6acff ff92df a4ffff ffffff',
    asciinema: '121314 cccccc 000000 dd3c69 4ebf22 ddaf3c 26b0d7 b954e1 54e1b9 d9d9d9 4d4d4d ffffff',
    monokai: '272822 f8f8f2 272822 f92672 a6e22e f4bf75 66d9ef ae81ff a1efe4 f8f8f2 75715e f9f8f5',
    nord: '2e3440 eceff4 3b4252 bf616a a3be8c ebcb8b 81a1c1 b48ead 88c0d0 eceff4',
    seti: '111213 cacecd 323232 c22832 8ec43d e0c64f 43a5d5 8b57b5 8ec43d eeeeee 323232 ffffff',
    'solarized-dark': '002b36 839496 073642 dc322f 859900 b58900 268bd2 d33682 2aa198 eee8d5 002b36 cb4b16 586e75 657b83 839496 6c71c4 93a1a1 fdf6e3',
    tango: '121314 cccccc 000000 cc0000 4e9a06 c4a000 3465a4 75507b 06989a d3d7cf 555753 ef2929 8ae234 fce94f 729fcf ad7fa8 34e2e2 eeeeec'
  };
  THEMES['gruvbox-dark'] = THEMES.gruvbox;
  THEMES['solarized-light'] = 'fdf6e3 657b83' + THEMES['solarized-dark'].slice(13);

  const icon = (d, line) => `<svg viewBox="0 0 24 24"><path d="${d}"${line ? ' fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"' : ''}/></svg>`;
  const PLAY = icon('M7.5 4.5v15L20 12z');
  const PAUSE = icon('M7 5h3.6v14H7zM13.4 5H17v14h-3.6z');

  const HELP = `space  play / pause
← →  back / forward 5 s
⇧← ⇧→  back / forward 10%
[ ]  previous / next step
0-9  jump to 0-90%
, .  step one event
/  search
k  keystrokes
f  full screen
m  mute
s  save SVG`;

  const td = new TextDecoder();
  const te = new TextEncoder();
  const hex2 = (n) => (n < 16 ? '0' : '') + n.toString(16);
  // Mixes two #rrggbb colors; p is the share of the second.
  const mix = (a, b, p) => '#' + [1, 3, 5].map((i) => hex2(Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - p) + parseInt(b.slice(i, i + 2), 16) * p))).join('');
  const isColor = (c) => /^#[\da-f]{6}$/i.test(c);
  // "83", "1:23" or "1:02:03" in seconds
  const toSec = (v) => String(v || 0).split(':').reduce((a, x) => a * 60 + (+x || 0), 0);
  const toU8 = async (d) => {
    d = await (typeof d === 'function' ? d() : d);
    if (d instanceof Response) d = await d.arrayBuffer();
    if (d instanceof ArrayBuffer) return new Uint8Array(d);
    if (d instanceof Uint8Array) return d;
    if (Array.isArray(d)) d = d.map((x) => JSON.stringify(x)).join('\n');
    return te.encode(typeof d === 'string' ? d : JSON.stringify(d));
  };
  const escXml = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fmtTime = (s) => {
    const v = Math.max(0, s || 0);
    const m = Math.floor(v / 60);
    const sec = Math.floor(v % 60);
    return m + ':' + (sec < 10 ? '0' : '') + sec;
  };
  const fmtKey = (s) => s
    .replace(/\r/g, '⏎')
    .replace(/\n/g, '↵')
    .replace(/\t/g, '⇥')
    .replace(/\x1b/g, 'Esc')
    .replace(/\x7f/g, '⌫')
    .replace(/[\x01-\x1a]/g, (c) => '⌃' + String.fromCharCode(c.charCodeAt(0) + 64));

  function findDefaultWasmUrl() {
    if (document.currentScript && document.currentScript.src) {
      return new URL('bloodcast.wasm', document.currentScript.src).href;
    }
    const scripts = document.querySelectorAll('script[src]');
    for (let i = scripts.length - 1; i >= 0; i--) {
      if (scripts[i].src.includes('blood-cast')) {
        return new URL('bloodcast.wasm', scripts[i].src).href;
      }
    }
    return 'bloodcast.wasm';
  }
  const DEFAULT_WASM_URL = findDefaultWasmUrl();
  let sharedWasmMod = null;

  function resolveColor(c, pal, isFg) {
    const tag = c >>> 24;
    if (tag === 0) return isFg ? pal.fg : '';
    if (tag === 2) return '#' + hex2((c >>> 16) & 255) + hex2((c >>> 8) & 255) + hex2(c & 255);
    const idx = c & 255;
    if (idx < 16) return pal.a[idx] || pal.a[idx - 8] || pal.fg;
    if (idx < 232) {
      const k = idx - 16;
      const ri = Math.floor(k / 36);
      const gi = Math.floor((k % 36) / 6);
      const bi = k % 6;
      const ch = (v) => (v === 0 ? 0 : 55 + v * 40);
      return '#' + hex2(ch(ri)) + hex2(ch(gi)) + hex2(ch(bi));
    }
    const g = 8 + (idx - 232) * 10;
    return '#' + hex2(g) + hex2(g) + hex2(g);
  }

  function decodeFrame(bytes) {
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const cols = dv.getUint16(0, true);
    const rows = dv.getUint16(2, true);
    const curRow = dv.getUint16(4, true);
    const curCol = dv.getUint16(6, true);
    const flags = dv.getUint8(8);
    const evIdx = dv.getUint32(10, true);
    let p = 16;
    const outRows = [];
    for (let r = 0; r < rows; r++) {
      const rc = dv.getUint16(p, true); p += 2;
      const runs = [];
      for (let i = 0; i < rc; i++) {
        const sc = dv.getUint16(p, true); p += 2;
        const ec = dv.getUint16(p, true); p += 2;
        const fg = dv.getUint32(p, true); p += 4;
        const bg = dv.getUint32(p, true); p += 4;
        const at = dv.getUint16(p, true); p += 2;
        const bl = dv.getUint16(p, true); p += 2;
        const txt = td.decode(bytes.subarray(p, p + bl)); p += bl;
        runs.push({ sc, ec, fg, bg, at, txt });
      }
      outRows.push(runs);
    }
    return { cols, rows, curRow, curCol, curVis: (flags & 1) !== 0, inAlt: (flags & 2) !== 0, evIdx, outRows };
  }

  const CSS = `
:host{display:block;font-family:Geist,system-ui,sans-serif;color:var(--bc-fg);outline:none;-webkit-font-smoothing:antialiased}
.bc-wrap{--p:28px;container-type:inline-size;background:var(--bc-bg);border-radius:18px;overflow:hidden;position:relative;box-shadow:inset 0 0 0 1px var(--bc-bd);outline:0}
:host(:focus-visible) .bc-wrap{box-shadow:inset 0 0 0 2px var(--bc-ac)}
button{all:unset;box-sizing:border-box;cursor:pointer;display:grid;place-items:center;height:40px;min-width:40px;border-radius:10px;color:var(--bc-mu);font-size:14px;font-weight:500;transition:color .15s,background .15s}
button:hover,.on{color:var(--bc-fg);background:var(--bc-ch)}
button:focus-visible{box-shadow:0 0 0 2px var(--bc-ac)}
svg{display:block;width:20px;height:20px;fill:currentColor}
.bc-chrome{display:none;align-items:center;justify-content:space-between;padding:12px 14px 2px var(--p)}
.has-chrome .bc-chrome{display:flex}
.has-chrome .bc-ctrl .bc-sbtn{display:none}
.bc-chrome button{display:flex;gap:8px;padding:0 12px}
.bc-title,.bc-step{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.bc-title{font-size:15px;font-weight:500}
.bc-stage{position:relative;padding:20px var(--p) 14px;overflow:hidden}
.has-chrome .bc-stage{padding-top:8px}
.bc-screen{margin:0;font-family:var(--bc-ff,"Geist Mono",ui-monospace,SFMono-Regular,Menlo,Consolas,monospace);font-size:var(--bc-fs,14px);line-height:var(--bc-lh,1.4);font-variant-ligatures:none;cursor:text;min-height:8em}
.bc-row{height:calc(var(--bc-lh,1.4)*1em);white-space:pre;position:relative}
.bc-hl{background:var(--bc-ch);box-shadow:-8px 0 0 var(--bc-ch),-10px 0 0 var(--bc-ac)}
.b{font-weight:700}.d{opacity:.65}.i{font-style:italic}.u{text-decoration:underline}.s{text-decoration:line-through}.u.s{text-decoration:underline line-through}.h{opacity:0}
mark{background:var(--bc-ac);color:var(--bc-bg);border-radius:2px}
.bc-cur{position:absolute;top:0;width:1ch;height:100%;background:var(--bc-ac);opacity:.75;pointer-events:none}
.blink .bc-cur,.k{animation:bc-bl 1s steps(2,jump-none) infinite}
@keyframes bc-bl{to{opacity:0}}
.nocur .bc-cur,.noctl .bc-ctrl{display:none}
.autoctl .bc-ctrl{background:var(--bc-bg);position:absolute;left:0;right:0;bottom:0;opacity:0;transition:opacity .2s;z-index:6}
.autoctl.mv .bc-ctrl,.autoctl .bc-ctrl:focus-within{opacity:1}
:host(:fullscreen) .bc-wrap{height:100%;border-radius:0;display:flex;flex-direction:column}
:host(:fullscreen) .bc-stage{flex:1;display:grid;place-content:center}
:host(:fullscreen) .bc-screen{min-width:calc(var(--bc-co)*1ch)}
.bc-help,.bc-search,.bc-tip,.bc-toast{background:var(--bc-ch);box-shadow:0 0 0 1px var(--bc-bd),0 16px 40px #0008;border-radius:12px;z-index:9;position:absolute}
.bc-help{display:none;inset:0;margin:auto;width:max-content;height:max-content;padding:18px 22px;font:13px/1.7 "Geist Mono",ui-monospace,monospace;white-space:pre}
.open{display:block!important}
.bc-keys{display:none;position:absolute;right:var(--p);bottom:12px;gap:6px;pointer-events:none}
.show-keys .bc-keys{display:flex}
.bc-kcap{background:var(--bc-fg);color:var(--bc-bg);font:600 13px/1 "Geist Mono",ui-monospace,monospace;padding:7px 9px;border-radius:7px}
.bc-search{display:none;top:8px;right:14px;width:min(420px,calc(100% - 28px));overflow:hidden}
.bc-sbar{display:flex;align-items:center;padding:0 16px;gap:10px;color:var(--bc-mu);font-size:13px}
input{all:unset;flex:1;min-width:0;height:46px;color:var(--bc-fg);font-size:15px}
.bc-slist{max-height:236px;overflow:auto;padding:0 6px 6px}
.bc-sitem{display:flex;gap:12px;padding:8px 10px;font-size:13px;cursor:pointer;border-radius:8px}
.bc-sitem:hover,.sel{background:var(--bc-bd)}
.bc-st{color:var(--bc-mu);min-width:32px;font-variant-numeric:tabular-nums}
.bc-ss{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-family:"Geist Mono",ui-monospace,monospace}
.er{color:var(--bc-er)}
.bc-ctrl{padding:0 var(--p) 14px;user-select:none}
.bc-track{position:relative;height:60px;cursor:pointer;touch-action:none}
.bc-bar{position:absolute;inset:0;display:flex;align-items:flex-end;gap:.3%;color:var(--bc-di)}
.bc-bar i{flex:1;min-height:3px;border-radius:2px;background:currentColor}
.bc-bar .er{color:var(--bc-er);opacity:.5}
.bc-fill{color:var(--bc-hi)}
.bc-fill .er{opacity:1}
.bc-head{position:absolute;top:-6px;bottom:0;width:2px;margin-left:-1px;border-radius:2px;background:var(--bc-fg)}
.bc-tick{position:absolute;bottom:-7px;width:4px;height:4px;margin-left:-2px;border-radius:50%;background:var(--bc-mu)}
.bc-tip{display:none;bottom:70px;transform:translateX(-50%);padding:6px 10px;border-radius:8px;font-size:13px;white-space:nowrap;pointer-events:none;max-width:70%;overflow:hidden;text-overflow:ellipsis}
.bc-row2{display:flex;align-items:center;gap:2px;padding-top:16px;margin-right:-10px}
.bc-play{width:46px;height:46px;border-radius:50%;background:var(--bc-fg)!important;color:var(--bc-bg)!important;margin-right:14px;flex:none;transition:transform .15s}
.bc-play:hover{transform:scale(1.06)}
.bc-play svg{width:24px;height:24px}
.bc-time{font-size:15px;font-variant-numeric:tabular-nums;white-space:nowrap;margin-right:12px}
.bc-time span{color:var(--bc-mu)}
.bc-step{display:block;flex:1;min-width:0;height:auto;background:none!important;font:14px "Geist Mono",ui-monospace,monospace}
.bc-step.er{color:var(--bc-er)}
.bc-toast{bottom:16px;left:50%;transform:translate(-50%,8px);background:var(--bc-fg);color:var(--bc-bg);font-size:13px;font-weight:500;padding:8px 14px;opacity:0;pointer-events:none;transition:.2s}
.show{opacity:1;transform:translate(-50%)}
@container (max-width:620px){.bc-chrome,.bc-stage,.bc-ctrl{--p:16px}.bc-step{visibility:hidden}.bc-svgbtn,.bc-kbtn,.bc-chrome button span{display:none}.bc-track{height:44px}.bc-tip{bottom:54px}.bc-row2 button{min-width:31px}.bc-play{margin-right:10px}.bc-time{font-size:14px;margin:0}}
@media (prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important}}
`;

  class BloodCast extends HTMLElement {
    static get observedAttributes() {
      return ['src', 'theme', 'chrome', 'keys', 'speed', 'controls', 'fit', 'cursor-mode', 'terminal-font-size', 'terminal-font-family', 'terminal-line-height'];
    }

    constructor() {
      super();
      this._root = this.attachShadow({ mode: 'open' });
      this._ex = null;
      this._h = 0n;
      this._meta = null;
      this._frame = null;
      this._t = 0;
      this._evIdx = 0;
      this._playing = false;
      this._raf = 0;
      this._lastTs = 0;
      this._hits = [];
      this._selHit = 0;
      this._hlRow = -1;
      this._hlQuery = '';
      this._wasmBytes = null;
      this._ro = null;
      this._ready = null;
      this._marks = [];
      this._steps = [];
      this._loops = 0;
      this._audio = null;
      this._buildDom();
    }

    _buildDom() {
      this._root.innerHTML = `<style>${CSS}</style>
<div class="bc-wrap" tabindex="-1">
  <div class="bc-chrome">
    <div class="bc-title"></div>
    <button class="bc-sbtn" title="Search (/)">${icon('M17 11a6 6 0 1 1-12 0 6 6 0 0 1 12 0M15.5 15.5 20 20', 1)}<span>Search the output</span></button>
  </div>
  <div class="bc-stage">
    <pre class="bc-screen" aria-label="Terminal playback"></pre>
    <div class="bc-keys"></div>
    <div class="bc-search">
      <div class="bc-sbar"><input type="text" placeholder="Search the output" aria-label="Search the output"><span class="bc-scnt"></span></div>
      <div class="bc-slist"></div>
    </div>
    <div class="bc-toast" role="status"></div>
    <div class="bc-help"></div>
  </div>
  <div class="bc-ctrl">
    <div class="bc-track" role="slider" aria-label="Position"><div class="bc-bar"></div><div class="bc-bar bc-fill"></div><div class="bc-head"></div><div class="bc-tip"></div></div>
    <div class="bc-row2">
      <button class="bc-play" title="Play or pause (Space)">${PLAY}</button>
      <div class="bc-time"></div>
      <button class="bc-step"></button>
      <button class="bc-sbtn" title="Search (/)">${icon('M17 11a6 6 0 1 1-12 0 6 6 0 0 1 12 0M15.5 15.5 20 20', 1)}</button>
      <button class="bc-prev" title="Previous step ([)">${icon('M18 5.5v13L8.5 12zM6 5.5h2v13H6z')}</button>
      <button class="bc-next" title="Next step (])">${icon('M6 5.5v13l9.5-6.5zM16 5.5h2v13h-2z')}</button>
      <button class="bc-spd" title="Playback speed">1×</button>
      <button class="bc-kbtn" title="Keystrokes (K)">${icon('M3.5 7h17v10h-17zM7 10.5h.01M12 10.5h.01M17 10.5h.01M8.5 14h7', 1)}</button>
      <button class="bc-svgbtn" title="Save this frame (S)">${icon('M4 8h4l1.5-2h5L16 8h4v11H4zM15 13a3 3 0 1 1-6 0 3 3 0 0 1 6 0', 1)}</button>
      <button class="bc-fs" title="Full screen (F)">${icon('M5 9V5h4M15 5h4v4M19 15v4h-4M9 19H5v-4', 1)}</button>
    </div>
  </div>
</div>`;
      const q = (s) => this._root.querySelector(s);
      this.$wrap = q('.bc-wrap');
      this.$title = q('.bc-title');
      this.$stage = q('.bc-stage');
      this.$screen = q('.bc-screen');
      this.$keys = q('.bc-keys');
      this.$search = q('.bc-search');
      this.$sinput = q('.bc-sbar input');
      this.$scnt = q('.bc-scnt');
      this.$slist = q('.bc-slist');
      this.$toast = q('.bc-toast');
      this.$play = q('.bc-play');
      this.$track = q('.bc-track');
      this.$bar = q('.bc-bar');
      this.$fill = q('.bc-fill');
      this.$head = q('.bc-head');
      this.$step = q('.bc-step');
      this.$tip = q('.bc-tip');
      this.$time = q('.bc-time');
      this.$spd = q('.bc-spd');
      this.$kbtn = q('.bc-kbtn');
      this.$help = q('.bc-help');
      this.$help.textContent = HELP;
      q('.bc-fs').onclick = () => this._toggleFull();
      this.$wrap.addEventListener('pointermove', () => {
        this.$wrap.classList.add('mv');
        clearTimeout(this._mt);
        this._mt = setTimeout(() => this.$wrap.classList.remove('mv'), 2000);
      });
      this.$play.onclick = () => this.togglePlay();
      q('.bc-prev').onclick = () => this.seek({ marker: 'prev' });
      q('.bc-next').onclick = () => this.seek({ marker: 'next' });
      this._root.querySelectorAll('.bc-sbtn').forEach((b) => { b.onclick = () => this._toggleSearch(true); });
      this.$step.onclick = () => {
        const c = this._cur;
        if (!c || !navigator.clipboard) return;
        navigator.clipboard.writeText(c[1]).then(() => this._toast('Copied'), () => {});
      };
      this.$kbtn.onclick = () => this._toggleKeys();
      q('.bc-svgbtn').onclick = () => this._downloadSvg();
      this.$spd.onclick = () => {
        const spds = [1, 1.5, 2, 4];
        const cur = parseFloat(this.getAttribute('speed') || '1') || 1;
        const nxt = spds[(spds.indexOf(cur) + 1) % spds.length];
        this.setAttribute('speed', String(nxt));
      };

      // The time under the pointer, and the step there if there is one.
      const under = (e) => {
        const box = this.$track.getBoundingClientRect();
        const dur = this.getDuration() || 0;
        const t = Math.max(0, Math.min(1, (e.clientX - box.left) / (box.width || 1))) * dur;
        const near = this._steps.filter((m) => Math.abs(m[0] - t) < dur / box.width * 6).sort((a, b) => Math.abs(a[0] - t) - Math.abs(b[0] - t))[0];
        return near || [t, ''];
      };
      let dragging = false;
      this.$track.addEventListener('pointerdown', (e) => {
        dragging = true;
        this.$track.setPointerCapture(e.pointerId);
        this.seek(under(e)[0]);
      });
      this.$track.addEventListener('pointermove', (e) => {
        if (!this._meta) return;
        const [t, label] = under(e);
        if (dragging) this.seek(t);
        const st = this.$tip.style;
        st.display = 'block';
        this.$tip.textContent = fmtTime(t) + (label && '  ' + label);
        const half = this.$tip.offsetWidth / 2;
        const w = this.$track.clientWidth;
        st.left = Math.max(half, Math.min(w - half, t / (this._meta.duration || 1) * w)) + 'px';
      });
      this.$track.addEventListener('pointerup', () => { dragging = false; });
      this.$track.addEventListener('pointerleave', () => { this.$tip.style.display = 'none'; });

      this.$sinput.addEventListener('input', () => this._runSearch(this.$sinput.value));
      this.$sinput.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') { this._toggleSearch(false); e.stopPropagation(); }
        else if (e.key === 'ArrowDown') { e.preventDefault(); this._selHit = Math.min(this._hits.length - 1, this._selHit + 1); this._renderHits(); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); this._selHit = Math.max(0, this._selHit - 1); this._renderHits(); }
        else if (e.key === 'Enter' && this._hits[this._selHit]) { e.preventDefault(); this._jumpHit(this._hits[this._selHit]); }
      });

      this.addEventListener('keydown', (e) => this._onKey(e));
    }

    connectedCallback() {
      if (!this.hasAttribute('tabindex')) this.setAttribute('tabindex', '0');
      this._applyChromeAndTheme();
      this._ro = new ResizeObserver(() => this._fitFont());
      this._ro.observe(this.$stage);
      const rows = +this.getAttribute('rows');
      if (rows) this.$screen.style.minHeight = `calc(${rows}*var(--bc-lh,1.4)*1em)`;
      if (this.hasAttribute('src') && this.getAttribute('preload') !== 'none') this._loadSrc(this.getAttribute('src'));
    }

    disconnectedCallback() {
      this.pause();
      if (this._ro) { this._ro.disconnect(); this._ro = null; }
      this._freeHandle();
    }

    attributeChangedCallback(name, oldV, newV) {
      if (oldV === newV) return;
      if (name === 'speed') {
        this.$spd.textContent = (parseFloat(newV) || 1) + '×';
        if (this._audio) this._audio.playbackRate = parseFloat(newV) || 1;
      } else if (name === 'src') {
        if (this.isConnected && newV) this._loadSrc(newV);
      } else this._applyChromeAndTheme();
    }

    _onKey(e) {
      if (this.$search.classList.contains('open') && this._root.activeElement === this.$sinput) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === ' ') { e.preventDefault(); this.togglePlay(); }
      else if (e.key === '/') { e.preventDefault(); this._toggleSearch(true); }
      else if (e.key === 'Escape') { this.$help.classList.remove('open'); this._toggleSearch(false); this._hlRow = -1; this._hlQuery = ''; this._renderFrame(); }
      else if (e.key === '.') { e.preventDefault(); this.pause(); this.stepFrame(1); }
      else if (e.key === ',') { e.preventDefault(); this.pause(); this.stepFrame(-1); }
      else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        this.seek(this._t + (e.shiftKey ? this.getDuration() / 10 : 5) * (e.key === 'ArrowLeft' ? -1 : 1));
      }
      else if (e.key === '[') this.seek({ marker: 'prev' });
      else if (e.key === ']') this.seek({ marker: 'next' });
      else if (e.key >= '0' && e.key <= '9') this.seek(e.key * 10 + '%');
      else if (e.key === 'f') this._toggleFull();
      else if (e.key === 'm') { if (this._audio) this._toast((this._audio.muted = !this._audio.muted) ? 'Muted' : 'Unmuted'); }
      else if (e.key === '?') this.$help.classList.toggle('open');
      else if (e.key === 'k' || e.key === 'K') { this._toggleKeys(); }
      else if (e.key === 's' || e.key === 'S') { e.preventDefault(); this._downloadSvg(); }
    }

    _toast(msg) {
      this.$toast.textContent = msg;
      this.$toast.classList.add('show');
      clearTimeout(this._tt);
      this._tt = setTimeout(() => this.$toast.classList.remove('show'), 1400);
    }

    // `theme="auto/NAME"` or no theme uses the colors saved in the recording, if any. A plain name always wins.
    _palette() {
      const [, auto, name] = /^(auto\/)?(.*)$/.exec(this.getAttribute('theme') || 'auto/');
      let own = name === 'pulse' || !THEMES[name];
      const [bg, fg, ...a] = (THEMES[name] || THEMES.pulse).split(' ').map((c) => '#' + c);
      if (a.length === 10) a[15] = a.pop();
      const pal = { bg, fg, a };
      const hdr = (this._meta && this._meta.header) || {};
      const ht = hdr.theme || (hdr.term && hdr.term.theme);
      if (auto && ht) {
        own = false;
        if (isColor(ht.fg)) pal.fg = ht.fg;
        if (isColor(ht.bg)) pal.bg = ht.bg;
        const ps = String(ht.palette || '').split(':').filter(isColor);
        if (ps.length > 7) pal.a = ps;
      }
      pal.ch = mix(pal.bg, pal.fg, 0.07);
      pal.bd = mix(pal.bg, pal.fg, 0.13);
      pal.di = mix(pal.bg, pal.fg, 0.24);
      pal.mu = mix(pal.bg, pal.fg, 0.64);
      pal.hi = mix(pal.bg, pal.fg, 0.94);
      pal.er = pal.a[1];
      pal.ac = own ? '#ff4a60' : pal.a[4];
      return pal;
    }

    _applyChromeAndTheme() {
      const pal = this._palette();
      const s = this.style;
      for (const k in pal) if (k !== 'a') s.setProperty('--bc-' + k, pal[k]);
      this.$wrap.classList.toggle('has-chrome', this.hasAttribute('chrome'));
      const sk = this.hasAttribute('keys');
      this.$wrap.classList.toggle('show-keys', sk);
      this.$kbtn.classList.toggle('on', sk);
      const cl = this.$wrap.classList;
      const ctl = this.getAttribute('controls');
      cl.toggle('noctl', ctl === 'false');
      cl.toggle('autoctl', ctl === 'auto');
      const cm = this.getAttribute('cursor-mode');
      cl.toggle('blink', cm === 'blinking');
      cl.toggle('nocur', cm === 'hidden');
      s.setProperty('--bc-ff', this.getAttribute('terminal-font-family') || '');
      s.setProperty('--bc-lh', this.getAttribute('terminal-line-height') || '');
      if (this._frame) this._renderFrame();
      else this._fitFont();
    }

    _fitFont() {
      const f = this._frame || {};
      const cols = f.cols || +this.getAttribute('cols') || 80;
      const rows = f.rows || +this.getAttribute('rows') || 24;
      const full = this.matches(':fullscreen');
      const fit = full ? 'both' : this.getAttribute('fit');
      const size = this.getAttribute('terminal-font-size') || 'small';
      let fs;
      if (fit === 'none' || fit === 'false') fs = { small: '12px', medium: '18px', big: '24px' }[size] || size;
      else {
        const lh = +this.getAttribute('terminal-line-height') || 1.4;
        const cs = getComputedStyle(this.$stage);
        const w = (this.$stage.clientWidth - 2 * parseFloat(cs.paddingLeft)) / (cols * 0.61);
        // In full screen the stage already fills what the bars leave over.
        const room = full ? this.$stage.clientHeight : this.clientHeight - this.$wrap.offsetHeight + this.$stage.offsetHeight;
        const h = (room - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom)) / (rows * lh);
        fs = fit === 'width' ? w : fit === 'height' ? h : fit === 'both' ? Math.min(w, h) : Math.min(17, w);
        fs = Math.max(4, fs).toFixed(2) + 'px';
      }
      const st = this.$screen.style;
      st.setProperty('--bc-fs', fs);
      st.setProperty('--bc-co', cols);
      if (this._frame) st.minHeight = 0;
    }

    _toggleFull() {
      if (this.matches(':fullscreen')) document.exitFullscreen();
      else if (this.requestFullscreen) this.requestFullscreen();
    }

    _emit(name, detail) { this.dispatchEvent(new CustomEvent(name, { detail })); }
    getCurrentTime() { return this._t; }
    getDuration() { return this._meta ? this._meta.duration : null; }
    dispose() { this.remove(); }
    setTheme(name) { this.setAttribute('theme', name); }
    setChrome(on) { on ? this.setAttribute('chrome', '') : this.removeAttribute('chrome'); }
    setWasmBytes(u8) { this._wasmBytes = u8; }
    getMeta() { return this._meta; }

    async _ensureWasm(overrideBytes) {
      if (this._ex) return this._ex;
      let mod;
      const raw = overrideBytes || this._wasmBytes || globalThis.__BLOODCAST_WASM_BYTES__;
      if (raw) {
        mod = await WebAssembly.compile(raw);
      } else {
        if (!sharedWasmMod) {
          const url = this.getAttribute('wasm-url') || this.getAttribute('wasm') || BloodCast.wasmUrl || DEFAULT_WASM_URL;
          const res = await fetch(url);
          if (!res.ok) throw new Error('WASM load failed: ' + res.status);
          sharedWasmMod = await WebAssembly.compile(await res.arrayBuffer());
        }
        mod = sharedWasmMod;
      }
      const inst = await WebAssembly.instantiate(mod, {});
      this._ex = inst.exports;
      if (this._ex.__wasm_call_ctors) this._ex.__wasm_call_ctors();
      return this._ex;
    }

    _freeHandle() {
      if (this._ex && this._h !== 0n) {
        this._ex.bc_close(this._h);
        this._h = 0n;
      }
    }

    _readBytes(fn) {
      const ex = this._ex;
      const need = Number(fn(0, 0));
      if (need <= 0) return new Uint8Array(0);
      const p = ex.blood_alloc(need, 16) >>> 0;
      fn(p, need);
      const out = new Uint8Array(ex.memory.buffer, p, need).slice();
      ex.blood_free(p, need);
      return out;
    }

    _putBytes(u8) {
      const ex = this._ex;
      const p = ex.blood_alloc(u8.length, 16) >>> 0;
      new Uint8Array(ex.memory.buffer, p, u8.length).set(u8);
      return p;
    }

    // `src` is a URL, or what `BloodCast.create()` also accepts: { url, fetchOpts } or { data }.
    _loadSrc(src) {
      return (this._ready = (async () => {
        try {
          let d = src.data;
          if (d === undefined) {
            d = await fetch(src.url || src, src.fetchOpts);
            if (!d.ok) throw new Error('Load failed: ' + d.status);
          }
          await this.loadBytes(await toU8(d));
        } catch (e) {
          this._toast(e.message);
          this._emit('error', { name: e.name, message: e.message });
        }
      })());
    }

    async loadBytes(castU8, wasmU8) {
      const ex = await this._ensureWasm(wasmU8);
      this.pause();
      this._freeHandle();
      const nl = castU8.indexOf(10);
      let head;
      try {
        try { head = JSON.parse(td.decode(nl < 0 ? castU8 : castU8.subarray(0, nl))); } catch (e) { head = { version: 1 }; }
        if (head.version === 1) {
          // v1 is one JSON object with [delay, text] pairs. Rewrite it as v2.
          const { stdout, ...h } = JSON.parse(td.decode(castU8));
          let t = 0;
          head = { ...h, version: 2 };
          castU8 = await toU8([head, ...stdout.map((e) => [t += e[0], 'o', e[1]])]);
        }
      } catch (e) { throw new Error('Invalid .cast file'); }
      const idle = parseFloat(this.getAttribute('idle-time-limit') ?? head.idle_time_limit) || 0;
      const ptr = this._putBytes(castU8);
      this._h = ex.bc_open(ptr, castU8.length, Math.round(idle * 1000));
      ex.blood_free(ptr, castU8.length);
      if (this._h === 0n) throw new Error('Invalid .cast file');
      const metaRaw = this._readBytes((p, n) => ex.bc_get_meta(this._h, p, n));
      this._meta = JSON.parse(td.decode(metaRaw));
      const hdr = this._meta.header || {};
      this._timeline(hdr.bloodcast || {});
      this.$title.textContent = hdr.title || this.getAttribute('title') || 'bloodcast';
      this._applyChromeAndTheme();
      this._renderWave();

      let startT = toSec(this.getAttribute('start-at'));
      let initQ = '';
      if (!this.hasAttribute('no-hash') && location.hash) {
        const hp = new URLSearchParams(location.hash.slice(1));
        if (hp.has('t')) startT = parseFloat(hp.get('t')) || startT;
        if (hp.has('q')) initQ = hp.get('q') || '';
      }
      this.seek(startT, true);
      if (initQ) {
        this._toggleSearch(true);
        this.$sinput.value = initQ;
        this._runSearch(initQ);
        if (this._hits[0]) this._jumpHit(this._hits[0]);
      }
      this._fitFont();
      const au = this.getAttribute('audio-url');
      this._audio = au ? new Audio(au) : null;
      this._loops = 0;
      this._emit('bloodcast-ready', this._meta);
      if (this.hasAttribute('autoplay')) setTimeout(() => this.play());
      else if (this.hasAttribute('poster') && !initQ) this._poster(this.getAttribute('poster'));
    }

    // Chapters, markers and commands to show, with times moved to match the idle limit.
    _timeline(bc) {
      const at = (t) => {
        let r = 0;
        for (const [c, d] of this._meta.cuts) {
          if (c > t) return Math.min(t - r, c - d);
          r = d;
        }
        return t - r;
      };
      const own = this.getAttribute('markers');
      let chapters = (bc.chapters || []).map((c) => [at(c[0]), c[1]]);
      let markers = (bc.markers || []).map((m) => ({ ...m, t: at(m.t) }));
      if (own) {
        try { chapters = JSON.parse(own).map((m) => (Array.isArray(m) ? m : [m, ''])); } catch (e) { chapters = []; }
        markers = [];
      } else if (!chapters.length) chapters = this._meta.marks;
      this._marks = [...chapters, ...markers.map((m) => [m.t, m.label])].sort((a, b) => a[0] - b[0]);
      // What the previous and next buttons, the waveform and an empty search show: [time, text, is an error].
      this._steps = [...(bc.commands || []).map((c) => [at(c.t), c.cmd]), ...chapters, ...markers.map((m) => [m.t, m.label, m.kind === 'error'])].sort((a, b) => a[0] - b[0]);
    }

    // `npt:1:23` shows that moment, `data:text/plain,...` shows the text, until playback starts.
    _poster(p) {
      const ex = this._ex;
      let h = this._h;
      let ms = toSec(p.slice(4)) * 1000;
      if (!p.startsWith('npt:')) {
        const b = te.encode(JSON.stringify({ version: 2, width: this._meta.width, height: this._meta.height }) + '\n' + JSON.stringify([0, 'o', p.slice(p.indexOf(',') + 1)]));
        const ptr = this._putBytes(b);
        h = ex.bc_open(ptr, b.length, 0);
        ex.blood_free(ptr, b.length);
        ms = 0;
      }
      this._frame = decodeFrame(this._readBytes((q, n) => ex.bc_seek(h, ms, q, n)));
      if (h !== this._h) ex.bc_close(h);
      this._renderFrame();
    }

    _syncHash() {
      if (this.hasAttribute('no-hash') || !this._meta) return;
      const p = new URLSearchParams();
      if (this._t > 0.05) p.set('t', this._t.toFixed(1));
      if (this._hlQuery) p.set('q', this._hlQuery);
      const h = p.toString();
      history.replaceState(null, '', h ? '#' + h : location.pathname + location.search);
    }

    // Takes seconds, '50%', { marker: index }, { marker: 'prev' } or { marker: 'next' }.
    async seek(sec, silentHash) {
      if (!this._ex || this._h === 0n || !this._meta) return;
      if (typeof sec === 'string') sec = sec.endsWith('%') ? (parseFloat(sec) / 100) * this._meta.duration : toSec(sec);
      else if (typeof sec === 'object') {
        const k = sec.marker;
        const ms = typeof k === 'number' ? this._marks : this._steps;
        const m = k === 'next' ? ms.find((x) => x[0] > this._t + 0.01)
          : k === 'prev' ? ms.filter((x) => x[0] < this._t - (this._playing ? 1 : 0.01)).pop() || [0]
            : ms[k];
        if (!m) return;
        sec = m[0];
      }
      this._t = Math.max(0, Math.min(this._meta.duration, sec));
      const ms = Math.round(this._t * 1000);
      const raw = this._readBytes((p, n) => this._ex.bc_seek(this._h, ms, p, n));
      this._frame = decodeFrame(raw);
      this._evIdx = this._frame.evIdx;
      this._renderFrame();
      this._renderProgress();
      this._renderKeyHud();
      if (!silentHash) {
        this._syncHash();
        if (this._audio) this._audio.currentTime = this._t;
      }
      this._emit('bloodcast-time', { t: this._t, evIdx: this._evIdx });
    }

    seekEvent(evIdx) {
      if (!this._ex || this._h === 0n || !this._meta) return;
      const clamped = Math.max(0, Math.min(this._meta.eventCount, evIdx | 0));
      const raw = this._readBytes((p, n) => this._ex.bc_seek_event(this._h, clamped, p, n));
      this._frame = decodeFrame(raw);
      this._evIdx = clamped;
      this._renderFrame();
      this._renderProgress();
    }

    stepFrame(delta) {
      this.seekEvent(this._evIdx + (delta || 1));
    }

    async play() {
      if (this._playing) return;
      this._emit('play');
      if (!this._ready && this.hasAttribute('src')) this._loadSrc(this.getAttribute('src'));
      await this._ready;
      if (!this._meta || this._playing) return;
      const speed = () => parseFloat(this.getAttribute('speed')) || 1;
      const end = this._meta.duration;
      if (this._t >= end) this._t = 0;
      this._playing = true;
      this.$play.innerHTML = PAUSE;
      this._lastTs = performance.now();
      if (this._audio) {
        this._audio.currentTime = this._t;
        this._audio.playbackRate = speed();
        this._audio.play().catch(() => {});
      }
      // Recorded input and markers still to come. Rebuilt whenever something else moved the time.
      let evs;
      let shown = this._t;
      const queue = (from) => {
        evs = [
          ...this._meta.inputs.map((x) => [x[0], 'input', { data: x[1] }]),
          ...this._marks.map((m, index) => [m[0], 'marker', { index, time: m[0], label: m[1] }])
        ].filter((x) => x[0] > from).sort((a, b) => a[0] - b[0]);
      };
      queue(this._t || -1);
      const tick = (now) => {
        if (!this._playing) return;
        if (this._t !== shown) queue(this._t);
        let nt = Math.min(end, this._t + ((now - this._lastTs) / 1000) * speed());
        this._lastTs = now;
        let stop = false;
        const due = [];
        while (evs.length && evs[0][0] <= nt && !stop) {
          const e = evs.shift();
          due.push(e);
          if (e[1] === 'marker' && e[0] > 0 && this.hasAttribute('pause-on-markers')) { nt = e[0]; stop = true; }
        }
        this.seek(nt, true);
        shown = this._t;
        due.forEach((e) => this._emit(e[1], e[2]));
        if (stop) { this.pause(); return; }
        if (nt >= end) {
          const max = this.hasAttribute('loop') ? +this.getAttribute('loop') || Infinity : 1;
          if (++this._loops >= max || end <= 0) {
            this._loops = 0;
            this.pause();
            this._emit('ended');
            return;
          }
          shown = this._t = 0;
          queue(-1);
          if (this._audio) this._audio.currentTime = 0;
        }
        this._raf = requestAnimationFrame(tick);
      };
      this._raf = requestAnimationFrame(tick);
      this._emit('playing');
    }

    pause() {
      if (this._playing) this._emit('pause');
      this._playing = false;
      this.$play.innerHTML = PLAY;
      if (this._audio) this._audio.pause();
      if (this._raf) { cancelAnimationFrame(this._raf); this._raf = 0; }
    }

    togglePlay() { this._playing ? this.pause() : this.play(); }

    _toggleKeys() {
      this.hasAttribute('keys') ? this.removeAttribute('keys') : this.setAttribute('keys', '');
    }

    _toggleSearch(open) {
      this.$search.classList.toggle('open', open);
      if (open) { this._runSearch(this.$sinput.value); this.$sinput.focus(); this.$sinput.select(); }
      else { this.focus(); }
    }

    search(query, limit) {
      if (!this._ex || this._h === 0n || !query) return [];
      const qb = te.encode(query);
      const qp = this._putBytes(qb);
      const raw = this._readBytes((p, n) => this._ex.bc_search(this._h, qp, qb.length, limit || 20, p, n));
      this._ex.blood_free(qp, qb.length);
      return JSON.parse(td.decode(raw));
    }

    _runSearch(q) {
      this._hlQuery = q;
      this._hits = q ? this.search(q, 20) : this._steps.map((m) => ({ t: m[0], snippet: m[1], er: m[2] }));
      this._selHit = 0;
      this.$scnt.textContent = q ? this._hits.length || 'Nothing found' : '';
      this._renderHits();
      this._emit('bloodcast-search', { query: q, hits: this._hits });
    }

    _renderHits() {
      this.$slist.textContent = '';
      this._hits.forEach((h, i) => {
        const d = document.createElement('div');
        d.className = 'bc-sitem' + (i === this._selHit ? ' sel' : '');
        const st = document.createElement('span');
        st.className = 'bc-st';
        st.textContent = fmtTime(h.t);
        const ss = document.createElement('span');
        ss.className = 'bc-ss' + (h.er ? ' er' : '');
        ss.textContent = h.snippet;
        d.append(st, ss);
        d.onclick = () => this._jumpHit(h);
        this.$slist.appendChild(d);
        if (i === this._selHit) d.scrollIntoView({ block: 'nearest' });
      });
    }

    _jumpHit(h) {
      this._hlRow = h.row ?? -1;
      this._t = h.t;
      if (h.ev === undefined) this.seek(h.t);
      else this.seekEvent(h.ev);
      this._syncHash();
      this._toggleSearch(false);
    }

    _renderFrame() {
      const f = this._frame;
      if (!f) return;
      const pal = this._palette();
      const frag = document.createDocumentFragment();
      const qLow = this._hlQuery ? this._hlQuery.toLowerCase() : '';
      for (let r = 0; r < f.rows; r++) {
        const rowEl = document.createElement('div');
        rowEl.className = 'bc-row' + (r === this._hlRow ? ' bc-hl' : '');
        const runs = f.outRows[r];
        for (const run of runs) {
          const sp = document.createElement('span');
          const cls = [];
          if (run.at & 1) cls.push('b');
          if (run.at & 2) cls.push('d');
          if (run.at & 4) cls.push('i');
          if (run.at & 8) cls.push('u');
          if (run.at & 16) cls.push('k');
          if (run.at & 128) cls.push('s');
          if (run.at & 64) cls.push('h');
          sp.className = cls.join(' ');
          const rev = (run.at & 32) !== 0;
          const fg = rev ? (run.bg ? resolveColor(run.bg, pal, false) : pal.bg) : resolveColor(run.fg, pal, true);
          const bg = rev ? (run.fg ? resolveColor(run.fg, pal, true) : pal.fg) : resolveColor(run.bg, pal, false);
          if (fg && fg !== pal.fg) sp.style.color = fg;
          if (bg) sp.style.background = bg;
          if (r === this._hlRow && qLow) {
            const idx = run.txt.toLowerCase().indexOf(qLow);
            if (idx >= 0) {
              sp.append(
                run.txt.slice(0, idx),
                Object.assign(document.createElement('mark'), { textContent: run.txt.slice(idx, idx + qLow.length) }),
                run.txt.slice(idx + qLow.length)
              );
            } else sp.textContent = run.txt;
          } else {
            sp.textContent = run.txt;
          }
          rowEl.appendChild(sp);
        }
        if (f.curVis && r === f.curRow) {
          const cur = document.createElement('span');
          cur.className = 'bc-cur';
          cur.style.left = f.curCol + 'ch';
          rowEl.appendChild(cur);
        }
        frag.appendChild(rowEl);
      }
      this.$screen.textContent = '';
      this.$screen.appendChild(frag);
      this._fitFont();
    }

    _renderProgress() {
      const dur = (this._meta && this._meta.duration) || 0;
      const pct = dur > 0 ? (this._t / dur) * 100 : 0;
      this.$fill.style.clipPath = `inset(0 ${100 - pct}% 0 0)`;
      this.$head.style.left = pct + '%';
      this.$track.setAttribute('aria-valuenow', Math.round(pct));
      this.$time.innerHTML = `${fmtTime(this._t)} <span>/ ${fmtTime(dur)}</span>`;
      const c = this._cur = this._steps.filter((m) => m[1] && m[0] <= this._t + 0.05).pop();
      this.$step.textContent = c ? c[1] : '';
      this.$step.title = c ? 'Copy' : '';
      this.$step.classList.toggle('er', !!(c && c[2]));
    }

    // Letters typed in a row share one label; a repeated key gets a counter.
    _renderKeyHud() {
      if (!this.hasAttribute('keys') || !this._meta) return;
      const caps = [];
      for (const [t, k] of this._meta.inputs) {
        if (t > this._t || this._t - t >= 1.8) continue;
        const last = caps[caps.length - 1];
        const txt = k === ' ' ? '␣' : fmtKey(k);
        const plain = k >= ' ' && k !== '\x7f';
        if (last && last.plain && plain) last.txt += txt;
        else if (last && last.txt === txt) last.n++;
        else caps.push({ txt, plain, n: 1 });
      }
      this.$keys.textContent = '';
      for (const c of caps.slice(-4)) {
        const cap = document.createElement('span');
        cap.className = 'bc-kcap';
        cap.textContent = c.n > 1 ? c.txt + ' × ' + c.n : c.txt;
        this.$keys.appendChild(cap);
      }
    }

    // One bar for each part of the recording, as high as the output there. Errors are red.
    _renderWave() {
      const { wave, duration } = this._meta;
      const top = Math.log1p(Math.max(...wave)) || 1;
      const bad = this._steps.filter((m) => m[2]).map((m) => Math.min(wave.length - 1, Math.floor(m[0] / duration * wave.length)));
      this.$bar.innerHTML = this.$fill.innerHTML = wave.map((n, i) => `<i style="height:${Math.round(Math.log1p(n) / top * 100)}%"${bad.includes(i) ? ' class="er"' : ''}></i>`).join('');
      this.$track.querySelectorAll('.bc-tick').forEach((n) => n.remove());
      for (const m of this._steps) {
        const el = document.createElement('div');
        el.className = 'bc-tick';
        el.style.left = (m[0] / (duration || 1)) * 100 + '%';
        if (m[2]) el.style.background = 'var(--bc-er)';
        this.$track.appendChild(el);
      }
    }

    exportSvg() {
      const f = this._frame;
      if (!f) return '';
      const pal = this._palette();
      const fs = 14, cw = fs * 0.6, lh = fs * 1.45, px = 20;
      const chrome = this.hasAttribute('chrome');
      const pt = chrome ? 50 : 18;
      const w = (f.cols * cw + px * 2).toFixed(1);
      const h = (f.rows * lh + pt + 18).toFixed(1);
      let out = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" font-family="ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace" font-size="${fs}"><rect width="100%" height="100%" rx="16" fill="${pal.bg}"/>`;
      if (chrome) {
        const title = escXml((this._meta && this._meta.header && this._meta.header.title) || 'bloodcast');
        out += `<text x="${px}" y="30" font-family="Geist,system-ui,sans-serif" font-weight="500" fill="${pal.fg}">${title}</text>`;
      }
      for (let r = 0; r < f.rows; r++) {
        const ry = pt + r * lh;
        for (const run of f.outRows[r]) {
          const rev = (run.at & 32) !== 0;
          const bg = rev ? (run.fg ? resolveColor(run.fg, pal, true) : pal.fg) : resolveColor(run.bg, pal, false);
          if (bg) out += `<rect x="${(px + run.sc * cw).toFixed(1)}" y="${ry.toFixed(1)}" width="${((run.ec - run.sc) * cw + 0.4).toFixed(1)}" height="${(lh + 0.4).toFixed(1)}" fill="${bg}"/>`;
        }
      }
      for (let r = 0; r < f.rows; r++) {
        if (!f.outRows[r].length) continue;
        out += `<text y="${(pt + r * lh + fs).toFixed(1)}" xml:space="preserve">`;
        for (const run of f.outRows[r]) {
          const rev = (run.at & 32) !== 0;
          const fg = rev ? (run.bg ? resolveColor(run.bg, pal, false) : pal.bg) : resolveColor(run.fg, pal, true);
          let attrs = `x="${(px + run.sc * cw).toFixed(1)}" fill="${fg}"`;
          if (run.at & 1) attrs += ' font-weight="700"';
          if (run.at & 4) attrs += ' font-style="italic"';
          if (run.at & 2) attrs += ' opacity="0.65"';
          out += `<tspan ${attrs}>${escXml(run.txt)}</tspan>`;
        }
        out += '</text>';
      }
      return out + '</svg>';
    }

    _downloadSvg() {
      const svg = this.exportSvg();
      if (!svg) return;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
      a.download = `bloodcast-frame-${this._t.toFixed(1)}s.svg`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      this._toast('Saved SVG frame');
    }
  }

  // Same call as AsciinemaPlayer.create(src, element, options). Option names become attributes: startAt -> start-at.
  BloodCast.create = (src, el, opts = {}) => {
    const p = document.createElement('blood-cast');
    for (const [k, v] of Object.entries(opts)) {
      const name = { autoPlay: 'autoplay', keystrokeOverlay: 'keys' }[k] || k.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase());
      if (v == null || name === 'preload' || name === 'logger') continue;
      if (name === 'controls' || name === 'fit') p.setAttribute(name, v);
      else if (v !== false) p.setAttribute(name, v === true ? '' : typeof v === 'object' ? JSON.stringify(v) : v);
    }
    if (typeof src === 'string') p.setAttribute('src', src);
    else p._loadSrc(src);
    el.appendChild(p);
    const player = { el: p, addEventListener: (name, fn) => p.addEventListener(name, (e) => fn.call(player, e.detail || {})) };
    for (const m of ['play', 'pause', 'seek', 'getCurrentTime', 'getDuration', 'dispose']) player[m] = (x) => p[m](x);
    return player;
  };

  if (!customElements.get('blood-cast')) customElements.define('blood-cast', BloodCast);
  globalThis.BloodCast = BloodCast;
})();
