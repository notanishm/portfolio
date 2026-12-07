/* =====================================================================
   VIEW — everything that draws to the screen. No app logic lives here;
   the Controller tells the View what to show.
   ===================================================================== */

const View = {

  reducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches,

  els: {
    screens:    {},
    menuItems:  [],
    wipe:       document.getElementById("wipe"),
    slotList:   document.getElementById("slot-list"),
    slotThumb:  document.getElementById("slot-thumb"),
    repoStatus: document.getElementById("repo-status"),
    sfx:        document.getElementById("sfx-select"),
    calMd:      document.getElementById("cal-md"),
    calDow:     document.getElementById("cal-dow"),
    calTod:     document.getElementById("cal-tod"),
    cursor:     document.getElementById("cursor"),
  },

  init() {
    document.querySelectorAll(".screen").forEach(s => {
      this.els.screens[s.id.replace("screen-", "")] = s;
    });
    this.els.menuItems = [...document.querySelectorAll(".menu-item")];
    document.querySelectorAll("[data-ransom]").forEach(el => {
      el.textContent = el.dataset.ransom;
    });
    this.decorateMenu();
    this.els.sfx.volume = 0.45;
    this.forceLoadMenuFont();
    this.startClock();
    this.startParallax();
    this.startCursor();
    this.bindSlashMenu();
    this.buildChains();
    this.startCardTilt();
    addEventListener("resize", () => this.positionSlots(this.slotIndex || 0));
    document.body.classList.add("loaded");
  },

  forceLoadMenuFont() {
    const url = "assets/fonts/Persona5MenuFontPrototype-Regular.ttf";
    const reveal = () => {
      document.body.classList.add("font-ready");
      this.layoutMenuOnSlash();
    };
    const load = () => {
      if (document.fonts && document.fonts.check('16px "Persona5 Menu"')) {
        reveal();
        return;
      }
      if (typeof FontFace === "function") {
        const face = new FontFace("Persona5 Menu", `url("${url}") format("truetype")`, {
          weight: "normal",
          style: "normal",
          display: "block",
        });
        face.load().then(loaded => {
          document.fonts.add(loaded);
          return Promise.all([
            document.fonts.load('1em "Persona5 Menu"'),
            document.fonts.load('48px "Persona5 Menu"'),
            document.fonts.load('72px "Persona5 Menu"'),
          ]);
        }).then(reveal).catch(reveal);
      } else if (document.fonts && document.fonts.ready) {
        document.fonts.ready.then(reveal);
      } else {
        reveal();
      }
    };
    load();
    setTimeout(reveal, 3000);
  },

  hash(str) {
    let h = 9;
    for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 387420489);
    return (h ^ h >>> 9) >>> 0;
  },

  /* Cover-fit: map a 0–1 point in the menu artwork to screen-home pixels. */
  mapCoverPoint(img, box, nx, ny) {
    const iw = img.naturalWidth || box.width;
    const ih = img.naturalHeight || box.height;
    const scale = Math.max(box.width / iw, box.height / ih);
    const dw = iw * scale, dh = ih * scale;
    return {
      x: (box.width - dw) / 2 + nx * dw,
      y: (box.height - dh) / 2 + ny * dh,
    };
  },

  slashEnds(home) {
    const homeRect = home.getBoundingClientRect();
    const art = document.getElementById("art-home");
    if (art && art.isConnected && art.naturalWidth) {
      const r = art.getBoundingClientRect();
      const map = (nx, ny) => {
        const p = this.mapCoverPoint(art, { width: r.width, height: r.height }, nx, ny);
        return {
          x: r.left - homeRect.left + p.x,
          y: r.top - homeRect.top + p.y,
        };
      };
      return { a: map(0.56, 0.28), b: map(0.40, 0.74) };
    }
    return {
      a: { x: home.clientWidth * 0.56, y: home.clientHeight * 0.28 },
      b: { x: home.clientWidth * 0.40, y: home.clientHeight * 0.74 },
    };
  },

  layoutMenuOnSlash() {
    const home = this.els.screens.home;
    const items = this.els.menuItems;
    if (!home || !items.length) return;
    if (!home.clientWidth || !home.clientHeight) return;

    const { a, b } = this.slashEnds(home);
    const dx = b.x - a.x, dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const fromVertical = Math.atan2(dx, dy) * (180 / Math.PI);
    home.style.setProperty("--slash-tilt", `${fromVertical * 0.55}deg`);

    const px = dy / len;
    const py = -dx / len;
    const bulge = Math.min(home.clientWidth, home.clientHeight) * 0.045;
    const t0 = 0.14, t1 = 0.86;
    const n = items.length;
    items.forEach((item, i) => {
      const t = n === 1 ? 0.5 : t0 + (t1 - t0) * (i / (n - 1));
      const curve = Math.sin(t * Math.PI) * bulge;
      const wobble = ((this.hash(item.dataset.target) % 9) - 4) * 0.7;
      item.style.setProperty("--wobble", `${wobble}deg`);
      item.style.left = `${a.x + dx * t + px * curve}px`;
      item.style.top = `${a.y + dy * t + py * curve}px`;
    });

    requestAnimationFrame(() => {
      this.clearTagline(items);
      this.keepMenuInBounds(home, items);
    });
  },

  /* Slide the whole menu right if any item (allowing for the selected-item
     zoom) would sit on top of the description box beside it. */
  clearTagline(items) {
    const copy = document.getElementById("tagline");
    if (!copy || !copy.offsetParent) return;
    const cr = copy.getBoundingClientRect();
    let need = 0;
    items.forEach(item => {
      const r = item.getBoundingClientRect();
      const grow = r.width * 0.14;
      if (r.bottom + grow > cr.top && r.top - grow < cr.bottom)
        need = Math.max(need, cr.right + 18 - (r.left - grow));
    });
    if (need <= 0) return;
    items.forEach(item => { item.style.left = `${parseFloat(item.style.left) + need}px`; });
  },

  keepMenuInBounds(home, items) {
    const hr = home.getBoundingClientRect();
    const padT = 64, padB = 28, padX = 12;
    let minTop = Infinity, maxBot = -Infinity, minL = Infinity, maxR = -Infinity;
    items.forEach(item => {
      const r = item.getBoundingClientRect();
      minTop = Math.min(minTop, r.top);
      maxBot = Math.max(maxBot, r.bottom);
      minL = Math.min(minL, r.left);
      maxR = Math.max(maxR, r.right);
    });
    let dy = 0, dx = 0;
    if (minTop < hr.top + padT) dy += (hr.top + padT) - minTop;
    if (maxBot + dy > hr.bottom - padB) dy += (hr.bottom - padB) - (maxBot + dy);
    if (minL < hr.left + padX) dx += (hr.left + padX) - minL;
    if (maxR + dx > hr.right - padX) dx += (hr.right - padX) - (maxR + dx);
    if (!dx && !dy) return;
    items.forEach(item => {
      item.style.left = `${parseFloat(item.style.left) + dx}px`;
      item.style.top = `${parseFloat(item.style.top) + dy}px`;
    });
  },

  bindSlashMenu() {
    const home = this.els.screens.home;
    const art = document.getElementById("art-home");
    const relayout = () => this.layoutMenuOnSlash();
    relayout();
    addEventListener("resize", relayout);
    if (home && "ResizeObserver" in window) {
      new ResizeObserver(relayout).observe(home);
    }
    if (art) {
      if (art.complete && art.naturalWidth) relayout();
      else art.addEventListener("load", relayout);
    }
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(relayout);
    }
  },

  /* ---------- Screens & menu ---------- */
  showScreen(name) {
    const s = this.els.screens;
    Object.values(s).forEach(sc => sc.classList.remove("active"));
    s[name].classList.add("active");
    s[name].scrollTop = 0;
    document.body.dataset.screen = name;
    if (name === "home") {
      this.layoutMenuOnSlash();
      if (document.body.classList.contains("menu-ready") && !this.reducedMotion) {
        document.body.classList.remove("menu-return"); void document.body.offsetWidth;
        document.body.classList.add("menu-return");
        clearTimeout(this.returnTimer);
        this.returnTimer = setTimeout(() => document.body.classList.remove("menu-return"), 1000);
      }
    }
    if (name === "about") this.chainImpacts();
  },

  /* Menu cursor, P5 style: the picked word pops and tilts, its first letter
     turns red, a red copy jumps out behind it and a cyan/red streak slices
     through. Each item gets its ghost copy + streak once, here. */
  decorateMenu() {
    this.els.menuItems.forEach(item => {
      const title = item.querySelector(".p5-title");
      const word = title.textContent;
      title.innerHTML = `<span class="m1">${this.esc(word[0])}</span>${this.esc(word.slice(1))}`;
      title.insertAdjacentHTML("beforebegin",
        `<span class="menu-flag" aria-hidden="true"><i class="c"></i><i class="r"></i></span>` +
        `<span class="menu-ghost p5-title" aria-hidden="true">${this.esc(word)}</span>`);
      item.insertAdjacentHTML("beforeend",
        `<span class="menu-streak" aria-hidden="true"><i></i><i></i></span>`);
    });
    setTimeout(() => document.body.classList.add("menu-ready"), 1300);
  },

  /* Confirming a menu item: the pick flares, everything else dims. */
  confirmMenu(on) {
    document.body.classList.toggle("confirming", on);
  },

  setMenuSelection(index) {
    this.els.menuItems.forEach((m, j) => {
      const on = j === index;
      if (on && !m.classList.contains("sel")) {
        m.classList.remove("pop"); void m.offsetWidth; m.classList.add("pop");
      }
      if (!on) {
        m.classList.remove("pop");
        // the item losing the cursor glitches as it shrinks back, like the game
        if (m.classList.contains("sel") && !this.reducedMotion) {
          m.classList.remove("unpop"); void m.offsetWidth; m.classList.add("unpop");
          clearTimeout(m._unpop);
          m._unpop = setTimeout(() => m.classList.remove("unpop"), 260);
        }
      }
      m.classList.toggle("sel", on);
    });
    if (document.body.dataset.screen === "home") {
      requestAnimationFrame(() => {
        const home = this.els.screens.home;
        if (home) this.keepMenuInBounds(home, this.els.menuItems);
      });
    }
  },

  wipe(swap, done) {
    if (this.reducedMotion) { swap(); done(); return; }
    const w = this.els.wipe;
    w.classList.remove("go"); void w.offsetWidth;
    w.classList.add("go");
    setTimeout(swap, 340);
    setTimeout(done, 720);
  },

  /* ---------- Sound ---------- */
  playSelect() {
    try {
      this.els.sfx.currentTime = 0;
      const p = this.els.sfx.play();
      if (p && p.catch) p.catch(() => {});
    } catch {}
  },

  /* ---------- Projects: load-screen save slots ---------- */
  esc(str) {
    return String(str ?? "").replace(/[&<>"']/g, c =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  },

  slotFields(s) {
    // left empty when GitHub didn't answer; the matching rows are hidden
    const f = { size: "", stars: "", lang: s.lang };
    if (s.size != null) f.size = s.size >= 1024 ? (s.size / 1024).toFixed(1) + " MB" : s.size + " KB";
    if (s.stars != null) f.stars = String(s.stars);
    return f;
  },

  slotHTML(s, i) {
    const e = v => this.esc(v);
    const f = this.slotFields(s);
    const no = String(i + 1);
    return `
      <div class="slot-face">
        <div class="slot-peek"><span class="p5-title">${e(s.title)}</span></div>
        <div class="slot-body"><div class="slot-detail">
          <div class="slot-net">
            <span class="net-label"><i style="--lc:${e(s.color)}"></i>Stack</span>
            <span class="net-stamp p5-title">${e(s.tag)}</span>
            <span class="net-ring"></span>
          </div>
          <div class="slot-main">
            <div class="slot-titles">
              <h3 class="slot-title p5-title">${e(s.title)}</h3>
            </div>
            <div class="slot-side">
              <div class="slot-lv" data-show="stars"${f.stars ? "" : " hidden"}><small>&#9733;</small><span data-f="stars">${e(f.stars)}</span></div>
              <div class="slot-lang" data-f="lang">${e(f.lang)}</div>
              <div class="slot-size" data-show="size"${f.size ? "" : " hidden"}><span>File size</span><b data-f="size">${e(f.size)}</b></div>
            </div>
          </div>
          <p class="slot-desc">${e(s.desc)}</p>
          <div class="slot-foot"><span class="slot-open"><span>Open on GitHub &#8599;</span></span></div>
        </div></div>
      </div>
      <span class="slot-no"><small>No.</small>${no}</span>
      <span class="slot-diff">${s.featured ? "Featured" : "Public"}</span>`;
  },

  /* Reuse slot elements whose URL is unchanged (just patch their data) so
     the selected slot doesn't replay its animations when GitHub answers. */
  renderSlots(slots) {
    const list = this.els.slotList;
    const n = slots.length;
    slots.forEach((s, i) => {
      let el = list.children[i];
      if (el && el.dataset.url === s.url) {
        const f = this.slotFields(s);
        el.querySelectorAll("[data-f]").forEach(x => { x.textContent = f[x.dataset.f]; });
        el.querySelectorAll("[data-show]").forEach(x => { x.hidden = !f[x.dataset.show]; });
      } else {
        const a = document.createElement("a");
        a.className = "slot fresh";
        a.href = s.url; a.target = "_blank"; a.rel = "noopener";
        a.dataset.url = s.url;
        a.setAttribute("role", "listitem");
        a.setAttribute("aria-label", `${s.title}: ${s.desc}`);
        a.style.setProperty("--d", Math.min(i, 10) * 55 + "ms");
        a.innerHTML = this.slotHTML(s, i);
        if (el) list.replaceChild(a, el); else list.appendChild(a);
        el = a;
      }
      el.dataset.i = i;
      el.style.zIndex = n - i;
    });
    while (list.children.length > n) list.lastElementChild.remove();
  },

  setRepoStatus(text) {
    if (this.els.repoStatus) this.els.repoStatus.textContent = text;
  },

  replaySlotIntro() {
    const slots = [...this.els.slotList.children];
    slots.forEach(el => el.classList.remove("fresh"));
    void this.els.slotList.offsetWidth;
    slots.forEach((el, i) => {
      el.style.setProperty("--d", Math.min(i, 10) * 55 + "ms");
      el.classList.add("fresh");
    });
  },

  compactLoad() {
    return matchMedia("(max-width:820px)").matches;
  },

  selectSlot(i) {
    this.slotIndex = i;
    const slots = [...this.els.slotList.children];
    const n = slots.length;
    slots.forEach((el, j) => {
      const on = j === i;
      el.classList.toggle("sel", on);
      el.style.zIndex = on ? n + 1 : n - j;
      if (on) el.setAttribute("aria-current", "true");
      else el.removeAttribute("aria-current");
    });
    this.els.slotThumb.style.top = `calc(${n > 1 ? i / (n - 1) : 0} * 78%)`;
    this.positionSlots(i);
  },

  /* Slide the stack so the selected slot sits near the top of the stage,
     with the previous slot peeking out above it — like a save-file list. */
  positionSlots(i) {
    const list = this.els.slotList;
    if (!list || !list.children.length) return;
    if (this.compactLoad()) {
      list.style.transform = "";
      const sel = list.children[i];
      if (sel && document.body.dataset.screen === "projects")
        sel.scrollIntoView({ block: "nearest", behavior: this.reducedMotion ? "auto" : "smooth" });
      return;
    }
    const cs = getComputedStyle(list);
    const h = parseFloat(cs.getPropertyValue("--slot-h")) || 78;
    const gap = parseFloat(cs.getPropertyValue("--slot-gap")) || 0;
    const peek = i > 0 ? h * 0.7 : 0;
    list.style.transform = `translateY(${peek - i * (h + gap)}px)`;
  },

  /* ---------- Skills: social-stats star ---------- */
  starPoints(R, ratio = 0.46) {
    return Array.from({ length: 10 }, (_, k) => {
      const a = (-90 + 36 * k) * Math.PI / 180;
      const rad = k % 2 ? R * ratio : R;
      return [Math.cos(a) * rad, Math.sin(a) * rad];
    });
  },

  pts(list) {
    return list.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(" ");
  },

  statIcon(name) {
    const icons = {
      shield: `<path d="M0 -26 L22 -17 L20 6 Q13 21 0 28 Q-13 21 -20 6 L-22 -17 Z"/>`,
      bubble: `<path d="M-26 -20 H26 Q32 -20 32 -14 V8 Q32 14 26 14 H-2 L-16 28 V14 H-26 Q-32 14 -32 8 V-14 Q-32 -20 -26 -20 Z"/>`,
      layers: `<path d="M0 -26 L30 -12 L0 2 L-30 -12 Z"/>
               <path d="M-30 -2 L0 12 L30 -2 L30 5 L0 19 L-30 5 Z"/>
               <path d="M-30 13 L0 27 L30 13 L30 20 L0 34 L-30 20 Z"/>`,
      nodes: `<path d="M0 -20 L-20 16 L20 16 Z" fill="none" stroke-width="6"/>
              <circle cx="0" cy="-20" r="10"/><circle cx="-20" cy="16" r="10"/><circle cx="20" cy="16" r="10"/>`,
      gear: `<circle r="21" fill="none" stroke-width="11" stroke-dasharray="7 6.2"/>
             <circle r="15" fill="none" stroke-width="8"/>`,
    };
    return icons[name] || "";
  },

  ransom(word) {
    return [...word].map((ch, k) => {
      const h = this.hash(word + k);
      const inv = h % 3 === 0 && ch !== " ";
      return `<span class="rl${inv ? " inv" : ""}" style="--r:${((h % 7) - 3) * 1.6}deg;--s:${(0.88 + (h % 4) * 0.07).toFixed(2)}">${ch === " " ? "&nbsp;" : this.esc(ch)}</span>`;
    }).join("");
  },

  renderSkills(groups, ranks) {
    const svg = document.getElementById("stat-svg");
    const labels = document.getElementById("stat-labels");
    const R = 100;
    const rings = [
      [1, "#3b3b3e"], [0.84, "#0f0f10"], [0.76, "#3b3b3e"], [0.64, "#0f0f10"],
      [0.56, "#3b3b3e"], [0.45, "#0f0f10"], [0.38, "#2b2b2e"],
    ];
    const tipDir = i => (-90 + 72 * i) * Math.PI / 180;

    // radar shape: tips at level/5, inner corners from the neighbouring tips
    const frac = ranks.map(r => 0.2 + 0.8 * (r.level / 5));
    const radar = Array.from({ length: 10 }, (_, k) => {
      const a = (-90 + 36 * k) * Math.PI / 180;
      const f = k % 2 ? (frac[(k - 1) / 2] + frac[((k + 1) / 2) % 5]) / 2 * 0.46 : frac[k / 2];
      return [Math.cos(a) * R * f, Math.sin(a) * R * f];
    });
    this.radarTips = radar.filter((_, k) => k % 2 === 0);

    const core = this.starPoints(30, 0.45);
    const facets = core.map((p, k) => {
      const q = core[(k + 1) % 10];
      return `<polygon points="0,0 ${this.pts([p, q])}" fill="${k % 2 ? "#e0a100" : "#ffd21f"}"/>`;
    }).join("");

    const dots = [0.84, 0.64, 0.45].map(sc =>
      this.starPoints(R * sc).map(([x, y]) =>
        `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="1.6"/>`).join("")).join("");

    const icons = groups.map((g, i) => {
      const a = tipDir(i);
      return `<g class="stat-icon" transform="translate(${(Math.cos(a) * 118).toFixed(1)} ${(Math.sin(a) * 118).toFixed(1)}) rotate(${(i % 2 ? 1 : -1) * 12})">${this.statIcon(g.icon)}</g>`;
    }).join("");

    svg.innerHTML = `
      <g class="stat-icons">${icons}</g>
      <g class="stat-rings">${rings.map(([sc, c], k) =>
        `<polygon style="--k:${k}" points="${this.pts(this.starPoints(R * sc))}" fill="${c}"/>`).join("")}</g>
      <g class="stat-dots">${dots}</g>
      <line id="stat-ray" class="stat-ray" x1="0" y1="0" x2="0" y2="0"/>
      <polygon class="stat-radar" points="${this.pts(radar)}"/>
      <circle id="stat-ping" class="stat-ping" r="4"/>
      <g class="stat-core">${facets}<polygon points="${this.pts(core)}" fill="none" stroke="#000" stroke-width="1.5"/></g>`;

    labels.innerHTML = groups.map((g, i) => {
      const a = tipDir(i);
      const rad = i === 0 ? 124 : 118;
      const x = 50 + Math.cos(a) * rad / 3;
      const y = 50 + Math.sin(a) * rad / 3;
      return `<button class="stat" type="button" data-i="${i}" style="left:${x.toFixed(2)}%;top:${y.toFixed(2)}%;--d:${i * 90}ms">
          <span class="stat-name">${this.ransom(g.group)}<b class="stat-lv">${ranks[i].level}</b></span>
          <span class="stat-title">${this.esc(ranks[i].title)}</span>
        </button>`;
    }).join("");
  },

  showStat(i, group, rank) {
    document.querySelectorAll("#stat-labels .stat").forEach((b, j) => {
      b.classList.toggle("sel", j === i);
      b.setAttribute("aria-pressed", j === i ? "true" : "false");
    });
    const tip = this.radarTips && this.radarTips[i];
    if (tip) {
      const ray = document.getElementById("stat-ray");
      ray.setAttribute("x2", tip[0].toFixed(1));
      ray.setAttribute("y2", tip[1].toFixed(1));
      const ping = document.getElementById("stat-ping");
      ping.setAttribute("cx", tip[0].toFixed(1));
      ping.setAttribute("cy", tip[1].toFixed(1));
    }
    const panel = document.getElementById("stat-panel");
    const pips = Array.from({ length: 5 }, (_, k) =>
      `<i class="${k < rank.level ? "on" : ""}" style="--k:${k}"></i>`).join("");
    const rows = group.items.map(([name, v], k) => `
      <div class="sp-row bar" style="--k:${k + 2};--side:${k % 2 ? 1 : -1}">
        <span class="sp-skill">${this.esc(name)}</span>
        <span class="sp-bar"><span class="sp-fill" data-v="${v}"></span></span>
        <span class="sp-val">${v}</span>
      </div>`).join("");
    if (panel.childElementCount) this.shardSweep();
    this.swapBars(panel, () => {
      panel.innerHTML = `
        <div class="sp-head bar" style="--k:0;--side:1">
          <span class="sp-name">${this.ransom(group.group)}</span>
          <span class="sp-rank">Rank <b>${rank.level}</b><small>/5</small></span>
        </div>
        <div class="sp-sub bar" style="--k:1;--side:-1"><span class="sp-title">${this.esc(rank.title)}</span><span class="sp-pips">${pips}</span></div>
        <div class="sp-rows">${rows}</div>
        <div class="sp-hint"><span class="key">&larr;&rarr;</span>Change stat</div>`;
      const fills = panel.querySelectorAll(".sp-fill");
      fills.forEach((f, k) => setTimeout(() => { f.style.width = f.dataset.v + "%"; }, 260 + k * 45));
    });
  },

  replayStatIntro() {
    const body = document.getElementById("skills-body");
    body.classList.remove("intro"); void body.offsetWidth; body.classList.add("intro");
  },

  /* ---------- Shared in-screen transitions (P5 command-menu style) ---------- */
  shardSweep() {
    if (this.reducedMotion) return;
    const el = document.getElementById("shards");
    el.classList.remove("go"); void el.offsetWidth; el.classList.add("go");
  },

  /* Scatter the current .bar children out, then build the new content and
     let its bars fly in from alternating sides and lock into place. */
  swapBars(el, build, outMs = 220) {
    const token = (el._swap = (el._swap || 0) + 1);
    const run = () => {
      if (el._swap !== token) return;
      build();
      el.classList.remove("bars-out", "bars-in");
      void el.offsetWidth;
      el.classList.add("bars-in");
    };
    if (el.childElementCount && !this.reducedMotion && el.offsetParent) {
      el.classList.remove("bars-in");
      el.classList.add("bars-out");
      setTimeout(run, outMs);
    } else run();
  },

  /* ---------- Certifications: equipment screen ---------- */
  renderCertParty(certs) {
    document.getElementById("eq-party").innerHTML = certs.map((c, i) => `
      <button class="eq-member" type="button" role="tab" data-i="${i}">
        <span class="eq-mname">${this.esc(c.title)}</span>
      </button>`).join("");
  },

  showCert(i, c) {
    document.querySelectorAll("#eq-party .eq-member").forEach((b, j) => {
      b.classList.toggle("sel", j === i);
      b.setAttribute("aria-selected", j === i ? "true" : "false");
    });
    const slots = document.getElementById("eq-slots");
    const list = document.getElementById("eq-list");
    const cat = words => `<span class="eq-cat">${words.map(w =>
      w === "*" ? `<i class="eq-star">&#9733;</i>` : `<span class="p5-title">${w}</span>`).join("")}</span>`;
    const slot = (k, words, item) => `
      <button class="eq-slot bar" type="button" style="--k:${k};--side:${k % 2 ? -1 : 1}">
        ${cat(words)}<span class="eq-item"><span>${item}</span></span>
      </button>`;
    this.swapBars(slots, () => {
      slots.innerHTML =
        slot(0, ["Main", "*", "Discipline"], this.esc(c.title)) +
        slot(1, ["Issuer"], this.esc(c.issuer)) +
        slot(2, ["Acquired"], this.esc(c.date)) +
        slot(3, ["Skills"], c.skills.map(x => this.esc(x)).join(" &middot; "));
    });
    this.swapBars(list, () => {
      list.innerHTML = `
        <div class="eq-list-head bar" style="--k:0;--side:1">
          ${cat(["Modules"])}<span class="eq-list-of">${this.esc(c.title)} <b>&times;${c.bullets.length}</b></span>
        </div>
        <ul>${c.bullets.map((b, k) => `
          <li class="bar" style="--k:${k + 1};--side:${k % 2 ? 1 : -1}"><i class="eq-ico"></i><span>${this.esc(b)}</span></li>`).join("")}
        </ul>
        <button class="eq-list-back bar" type="button" style="--k:${c.bullets.length + 1};--side:1">&#9664; Back to slots</button>`;
    });
  },

  setCertListing(on) {
    const eq = document.getElementById("cert-body");
    if (eq.classList.contains("listing") === on) return;
    const slots = document.getElementById("eq-slots");
    const list = document.getElementById("eq-list");
    const [hideEl, showEl] = on ? [slots, list] : [list, slots];
    this.shardSweep();
    const swap = () => {
      eq.classList.toggle("listing", on);
      hideEl.classList.remove("bars-out");
      showEl.classList.remove("bars-in", "bars-out"); void showEl.offsetWidth;
      showEl.classList.add("bars-in");
    };
    if (this.reducedMotion) { swap(); return; }
    hideEl.classList.remove("bars-in"); hideEl.classList.add("bars-out");
    clearTimeout(this.listTimer);
    this.listTimer = setTimeout(swap, 230);
  },

  /* ---------- About: rank-up backdrop + tarot card ---------- */
  buildChains() {
    const svg = document.getElementById("rk-chains");
    if (!svg) return;
    const chains = [
      { x: -200, y: 120, r: 24 },
      { x: 300, y: 1080, r: -38 },
      { x: 980, y: -60, r: 58 },
      { x: 1100, y: 1060, r: -62 },
    ];
    const step = 70;
    const links = n => {
      let out = "";
      for (let i = 0; i < n; i++) {
        const x = i * step;
        const shape = i % 2
          ? `<rect x="${x - 48}" y="-8" width="96" height="16" rx="8"/>`
          : `<rect x="${x - 50}" y="-24" width="100" height="48" rx="24"/>`;
        out += shape;
      }
      return out;
    };
    svg.innerHTML = chains.map((c, k) => {
      const body = links(34);
      return `<g transform="translate(${c.x} ${c.y}) rotate(${c.r})">
        <g class="chain-slam" style="--k:${k}">
          <g class="chain-run">
            <g class="chain-ol">${body}</g>
            <g class="chain-ln">${body}</g>
          </g>
        </g>
      </g>`;
    }).join("");
  },

  /* Each chain slams onto the screen (see .chain-slam in CSS); these timers
     line up with its keyframes so the screen jolts at the moment of impact. */
  chainImpacts() {
    (this.impactTimers || []).forEach(clearTimeout);
    this.impactTimers = [];
    if (this.reducedMotion) return;
    const start = 360, gap = 130, hit = 375;
    document.querySelectorAll(".chain-slam").forEach((_, k) => {
      this.impactTimers.push(setTimeout(() => {
        if (document.body.dataset.screen !== "about") return;
        document.body.classList.remove("impact");
        void document.body.offsetWidth;
        document.body.classList.add("impact");
      }, start + k * gap + hit));
    });
    this.impactTimers.push(setTimeout(() => document.body.classList.remove("impact"),
      start + 4 * gap + hit + 400));
  },

  startCardTilt() {
    const inner = document.getElementById("arcana-inner");
    if (!inner || this.reducedMotion || !matchMedia("(pointer:fine)").matches) return;
    addEventListener("mousemove", e => {
      if (document.body.dataset.screen !== "about") return;
      const r = inner.getBoundingClientRect();
      const nx = (e.clientX - (r.left + r.width / 2)) / innerWidth;
      const ny = (e.clientY - (r.top + r.height / 2)) / innerHeight;
      inner.style.setProperty("--ry", `${Math.max(-1, Math.min(1, nx)) * 16}deg`);
      inner.style.setProperty("--rx", `${Math.max(-1, Math.min(1, ny)) * -12}deg`);
    }, { passive: true });
  },

  /* ---------- Ambient ---------- */
  startClock() {
    const days = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
    const tick = () => {
      const d = new Date();
      const h = d.getHours();
      if (this.els.calMd) {
        this.els.calMd.textContent = `${d.getMonth() + 1}/${d.getDate()}`;
        this.els.calDow.textContent = days[d.getDay()];
        const tod = h < 5 ? "Late Night" : h < 9 ? "Early Morning"
          : h < 12 ? "Morning" : h < 14 ? "Lunchtime" : h < 17 ? "Afternoon"
          : h < 21 ? "Evening" : "Late Night";
        this.els.calTod.textContent = tod;
        document.getElementById("cal-stamp").setAttribute("aria-label",
          `${days[d.getDay()]} ${d.getMonth() + 1}/${d.getDate()}, ${tod}`);
      }
    };
    tick();
    setInterval(tick, 1000);
  },

  startParallax() {
    if (this.reducedMotion) return;
    const stripes = document.getElementById("bg-stripes");
    const halftone = document.getElementById("bg-halftone");
    const chains = document.getElementById("rk-chains");
    const arts = [...document.querySelectorAll(".menu-art")];
    let tx = 0, ty = 0, cx = 0, cy = 0;
    addEventListener("mousemove", e => {
      tx = e.clientX / innerWidth - 0.5;
      ty = e.clientY / innerHeight - 0.5;
    }, { passive: true });
    const loop = () => {
      cx += (tx - cx) * 0.06; cy += (ty - cy) * 0.06;
      stripes.style.transform = `translate(${cx * 22}px, ${cy * 14}px)`;
      halftone.style.transform = `translate(${cx * -34}px, ${cy * -22}px)`;
      if (chains) chains.style.transform = `translate(${cx * -26}px, ${cy * -18}px)`;
      arts.forEach(a => {
        if (a.isConnected)
          a.style.transform = `translate(${cx * 14}px, ${cy * 9}px) scale(1.04)`;
      });
      requestAnimationFrame(loop);
    };
    loop();
  },

  startCursor() {
    if (!matchMedia("(pointer:fine)").matches || this.reducedMotion) return;
    const cur = this.els.cursor;
    document.body.classList.add("cursor-on");
    let x = -100, y = -100, frame = 0, last = 0, visible = false;

    addEventListener("mousemove", e => {
      x = e.clientX; y = e.clientY;
      if (!visible) { cur.style.display = "block"; visible = true; }
      const t = e.target;
      const overLink = t.closest &&
        t.closest("a,button,.slot,.stat,.eq-member,.eq-slot,.menu-item,.exit-btn,.contact-chip,#big-name,#bgm-mute,#bgm-vol");
      cur.classList.toggle("link", !!overLink);
    }, { passive: true });

    document.documentElement.addEventListener("mouseleave", () => {
      cur.style.display = "none"; visible = false;
    });

    const tick = ts => {
      if (ts - last >= 50) {
        frame = (frame + 1) % 30; last = ts;
        cur.style.backgroundPosition = -frame * 48 + "px 0";
      }
      cur.style.transform = `translate(${x}px, ${y}px)`;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  },
};
