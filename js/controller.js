/* =====================================================================
   CONTROLLER — listens to the user, updates the Model, tells the View.
   ===================================================================== */

const Controller = {

  transitioning: false,
  reposLoading: false,
  lastWheel: 0,
  audioUnlocked: false,
  userMuted: false,
  bgmHeldSilent: false,

  init() {
    View.init();
    this.bindMenu();
    this.bindSlots();
    this.bindStats();
    this.bindCerts();
    this.bindKeyboard();
    this.bindAudioUnlock();
    this.bindBgm();
    this.bindContactForm();
  },

  /* ---------- Contact form ---------- */
  bindContactForm() {
    const form = document.getElementById("contact-form");
    if (!form) return;
    const status = document.getElementById("form-status");
    const btn = form.querySelector(".form-send");

    form.addEventListener("submit", async e => {
      e.preventDefault();
      const data = Object.fromEntries(new FormData(form).entries());
      if (data._honey) return;
      if (!data.name.trim() || !data.email.trim() || !data.message.trim()) {
        status.textContent = "Fill in all three fields first.";
        return;
      }
      btn.disabled = true;
      status.textContent = "Sending…";
      try {
        const res = await fetch(`https://formsubmit.co/ajax/${Model.contactEmail}`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "Accept": "application/json" },
          body: JSON.stringify({
            name: data.name,
            email: data.email,
            message: data.message,
            _subject: `Portfolio message from ${data.name}`,
          }),
        });
        if (!res.ok) throw new Error(res.status);
        status.textContent = "Sent! I'll get back to you soon.";
        form.reset();
        this.play();
      } catch {
        status.textContent = "Couldn't reach the relay, opening your email app instead…";
        const subject = encodeURIComponent(`Portfolio message from ${data.name}`);
        const body = encodeURIComponent(`${data.message}\n\nReply to: ${data.email}`);
        location.href = `mailto:${Model.contactEmail}?subject=${subject}&body=${body}`;
      } finally {
        btn.disabled = false;
      }
    });
  },

  /* ---------- Navigation ---------- */
  goTo(screen) {
    if (this.transitioning || screen === Model.state.screen) return;
    this.transitioning = true;
    this.play();
    const fromHome = Model.state.screen === "home";
    if (fromHome) View.confirmMenu(true);

    View.wipe(
      () => {
        Model.state.screen = screen;
        View.showScreen(screen);
        if (screen === "projects") this.loadProjects();
        if (screen === "skills") this.loadSkills();
        if (screen === "certifications") this.loadCertifications();
      },
      () => { this.transitioning = false; View.confirmMenu(false); }
    );
  },

  select(index) {
    const n = View.els.menuItems.length;
    const next = (index + n) % n;
    if (next !== Model.state.menuIndex) this.play();
    Model.state.menuIndex = next;
    View.setMenuSelection(next);
  },

  /* ---------- Screen data loading ---------- */
  async loadProjects() {
    if (!Model.state.slots) {
      Model.state.slots = Model.buildSlots();
      View.renderSlots(Model.state.slots);
    }
    View.replaySlotIntro();
    this.selectSlot(Model.state.slotIndex, true);
    if (Model.state.reposLoaded || this.reposLoading) return;
    this.reposLoading = true;
    const { repos, featuredData, live } = await Model.fetchRepos();
    Model.state.slots = Model.buildSlots(featuredData, repos);
    View.renderSlots(Model.state.slots);
    View.setRepoStatus(live
      ? `${repos.length} repositories · live from GitHub`
      : "Showing pinned work · GitHub API unavailable right now");
    this.selectSlot(Model.state.slotIndex, true);
    Model.state.reposLoaded = true;
    this.reposLoading = false;
  },

  selectSlot(index, silent) {
    const slots = Model.state.slots;
    if (!slots || !slots.length) return;
    const next = Math.max(0, Math.min(slots.length - 1, index));
    if (!silent && next !== Model.state.slotIndex) this.play();
    Model.state.slotIndex = next;
    View.selectSlot(next);
  },

  openSlot() {
    const s = Model.state.slots && Model.state.slots[Model.state.slotIndex];
    if (!s) return;
    this.play();
    window.open(s.url, "_blank", "noopener");
  },

  loadSkills() {
    if (!Model.state.skillsBuilt) {
      View.renderSkills(Model.skills, Model.skills.map(g => Model.skillRank(g)));
      Model.state.skillsBuilt = true;
    }
    View.replayStatIntro();
    this.selectStat(Model.state.statIndex, true);
  },

  selectStat(index, force) {
    const n = Model.skills.length;
    const next = ((index % n) + n) % n;
    if (!force && next === Model.state.statIndex) return;
    if (!force) this.play();
    Model.state.statIndex = next;
    const g = Model.skills[next];
    View.showStat(next, g, Model.skillRank(g));
  },

  loadCertifications() {
    if (!Model.state.certsBuilt) {
      View.renderCertParty(Model.certifications);
      Model.state.certsBuilt = true;
    }
    this.selectCert(Model.state.certIndex, true);
  },

  selectCert(index, force) {
    const n = Model.certifications.length;
    const next = ((index % n) + n) % n;
    if (!force && next === Model.state.certIndex) return;
    if (!force) this.play();
    Model.state.certIndex = next;
    View.showCert(next, Model.certifications[next]);
  },

  /* ---------- Sound ---------- */
  play() {
    if (this.audioUnlocked) View.playSelect();
  },

  bindAudioUnlock() {
    const unlock = () => this.unlockAudio();
    addEventListener("pointerdown", unlock, { capture: true });
    addEventListener("keydown", unlock, { capture: true });
    addEventListener("touchstart", unlock, { capture: true, passive: true });
  },

  unlockAudio() {
    this.audioUnlocked = true;
    this.bgmHeldSilent = false;
    this.startBgm(false);
  },

  startBgm(allowMutedFallback) {
    const bgm = document.getElementById("bgm");
    const vol = document.getElementById("bgm-vol");
    if (!bgm || this.userMuted) return;
    if (vol) bgm.volume = Number(vol.value) / 100;
    bgm.muted = false;
    const attempt = bgm.play();
    if (!attempt) return;
    attempt.catch(() => {
      if (!allowMutedFallback || this.audioUnlocked) return;
      this.bgmHeldSilent = true;
      bgm.muted = true;
      bgm.play().catch(() => {});
    });
  },

  bindBgm() {
    const bgm = document.getElementById("bgm");
    const mute = document.getElementById("bgm-mute");
    const vol = document.getElementById("bgm-vol");
    if (!bgm || !mute || !vol) return;

    const applyVol = () => {
      const v = Number(vol.value) / 100;
      bgm.volume = v;
      bgm.muted = this.userMuted || (!this.audioUnlocked && this.bgmHeldSilent);
      const silent = this.userMuted || v === 0;
      mute.classList.toggle("is-muted", silent);
      mute.setAttribute("aria-pressed", silent ? "true" : "false");
      mute.textContent = silent ? "MUTE" : "BGM";
    };

    bgm.volume = Number(vol.value) / 100;
    applyVol();
    bgm.load();
    this.startBgm(true);

    const resumeIfAllowed = () => {
      if (this.userMuted) return;
      if (this.audioUnlocked) this.startBgm(false);
      else this.startBgm(true);
    };
    bgm.addEventListener("canplay", resumeIfAllowed);
    bgm.addEventListener("canplaythrough", resumeIfAllowed);
    bgm.addEventListener("ended", () => {
      if (!this.userMuted) bgm.play().catch(() => {});
    });

    mute.addEventListener("click", e => {
      e.stopPropagation();
      this.userMuted = !this.userMuted;
      this.audioUnlocked = true;
      this.bgmHeldSilent = false;
      applyVol();
      if (!this.userMuted) this.startBgm(false);
      else bgm.pause();
    });

    vol.addEventListener("input", () => {
      if (Number(vol.value) > 0) this.userMuted = false;
      this.audioUnlocked = true;
      this.bgmHeldSilent = false;
      applyVol();
      if (!this.userMuted) this.startBgm(false);
    });
  },

  /* ---------- Input bindings ---------- */
  bindMenu() {
    View.els.menuItems.forEach((item, i) => {
      item.addEventListener("mouseenter", () => this.select(i));
      item.addEventListener("click", () => this.goTo(item.dataset.target));
    });

    document.querySelectorAll("[data-back]").forEach(b =>
      b.addEventListener("click", () => this.goTo("home")));

    document.getElementById("big-name").addEventListener("click", () => {
      if (Model.state.screen !== "home") this.goTo("home");
      else this.play();
    });
  },

  bindSlots() {
    const list = View.els.slotList;
    const screen = document.getElementById("screen-projects");

    // First click on a slot selects it; clicking the selected slot opens it.
    list.addEventListener("click", e => {
      const el = e.target.closest(".slot");
      if (!el) return;
      const i = Number(el.dataset.i);
      if (i !== Model.state.slotIndex) { e.preventDefault(); this.selectSlot(i); }
      else this.play();
    });
    // Keyboard focus (Tab) follows the selection; mouse focus does not.
    list.addEventListener("focusin", e => {
      const el = e.target.closest(".slot");
      if (el && el.matches(":focus-visible")) this.selectSlot(Number(el.dataset.i));
    });

    screen.addEventListener("wheel", e => {
      if (View.compactLoad() || Math.abs(e.deltaY) < 4) return;
      e.preventDefault();
      const now = performance.now();
      if (now - this.lastWheel < 150) return;
      this.lastWheel = now;
      this.selectSlot(Model.state.slotIndex + Math.sign(e.deltaY));
    }, { passive: false });

    let touchY = null;
    screen.addEventListener("touchstart", e => { touchY = e.touches[0].clientY; }, { passive: true });
    screen.addEventListener("touchend", e => {
      if (touchY == null || View.compactLoad()) return;
      const dy = touchY - e.changedTouches[0].clientY;
      if (Math.abs(dy) > 40) this.selectSlot(Model.state.slotIndex + Math.sign(dy));
      touchY = null;
    }, { passive: true });
  },

  bindStats() {
    const labels = document.getElementById("stat-labels");
    labels.addEventListener("click", e => {
      const b = e.target.closest(".stat");
      if (b) this.selectStat(Number(b.dataset.i));
    });
    labels.addEventListener("focusin", e => {
      const b = e.target.closest(".stat");
      if (b) this.selectStat(Number(b.dataset.i));
    });
  },

  bindCerts() {
    const party = document.getElementById("eq-party");
    ["click", "focusin"].forEach(type =>
      party.addEventListener(type, e => {
        const b = e.target.closest(".eq-member");
        if (b) this.selectCert(Number(b.dataset.i));
      }));
    // Picking a slot opens the module list, like choosing an equipment slot.
    document.getElementById("eq-slots").addEventListener("click", e => {
      if (e.target.closest(".eq-slot")) this.openCertList(true);
    });
    document.getElementById("eq-list").addEventListener("click", e => {
      if (e.target.closest(".eq-list-back")) this.openCertList(false);
    });
  },

  openCertList(on) {
    if (Model.state.certListing === on) return;
    Model.state.certListing = on;
    this.play();
    View.setCertListing(on);
  },

  bindKeyboard() {
    addEventListener("keydown", e => {
      if (e.target.closest("#audio-dock, input, textarea")) return;
      if (Model.state.screen === "home") {
        if (e.key === "ArrowDown") { this.select(Model.state.menuIndex + 1); e.preventDefault(); }
        else if (e.key === "ArrowUp") { this.select(Model.state.menuIndex - 1); e.preventDefault(); }
        else if (e.key === "Enter") {
          this.goTo(View.els.menuItems[Model.state.menuIndex].dataset.target);
        }
      } else if (Model.state.screen === "certifications") {
        if (e.key === "ArrowDown" || e.key === "ArrowRight") { this.selectCert(Model.state.certIndex + 1); e.preventDefault(); }
        else if (e.key === "ArrowUp" || e.key === "ArrowLeft") { this.selectCert(Model.state.certIndex - 1); e.preventDefault(); }
        else if (e.key === "Enter" && !e.target.closest("a,button")) this.openCertList(true);
        else if (e.key === "Escape") {
          if (Model.state.certListing) this.openCertList(false);
          else this.goTo("home");
        }
      } else if (Model.state.screen === "skills") {
        if (e.key === "ArrowRight" || e.key === "ArrowDown") { this.selectStat(Model.state.statIndex + 1); e.preventDefault(); }
        else if (e.key === "ArrowLeft" || e.key === "ArrowUp") { this.selectStat(Model.state.statIndex - 1); e.preventDefault(); }
        else if (e.key === "Escape") this.goTo("home");
      } else if (Model.state.screen === "projects" && Model.state.slots) {
        if (e.key === "ArrowDown") { this.selectSlot(Model.state.slotIndex + 1); e.preventDefault(); }
        else if (e.key === "ArrowUp") { this.selectSlot(Model.state.slotIndex - 1); e.preventDefault(); }
        else if (e.key === "Enter" && !e.target.closest("a,button")) this.openSlot();
        else if (e.key === "Escape") this.goTo("home");
      } else if (e.key === "Escape") {
        this.goTo("home");
      }
    });
  },
};

Controller.init();
