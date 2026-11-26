/* Read-only institutional report viewer. Content is supplied after archive decryption. */
(() => {
  "use strict";
  const readers = new WeakMap();
  const escape = value => String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[char]));

  function inline(value) {
    return String(value).split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g).map(part => {
      if (part.startsWith("**") && part.endsWith("**")) return `<strong>${escape(part.slice(2, -2))}</strong>`;
      if (part.startsWith("`") && part.endsWith("`")) return `<code>${escape(part.slice(1, -1))}</code>`;
      if (part.startsWith("*") && part.endsWith("*")) return `<em>${escape(part.slice(1, -1))}</em>`;
      return escape(part);
    }).join("").replace(/█{2,}/g, '<span class="nodal-medical-redaction">$&</span>');
  }

  function renderBody(lines) {
    const output = [];
    let sectionOpen = false;
    for (let i = 0; i < lines.length;) {
      const line = lines[i].trim();
      if (!line || /^---+$/.test(line)) { i++; continue; }
      if (/^#{1,6}\s/.test(line)) {
        if (sectionOpen) output.push("</section>");
        output.push(`<section class="nodal-medical-section"><h2>${inline(line.replace(/^#{1,6}\s+/, ""))}</h2>`);
        sectionOpen = true;
        i++;
        continue;
      }
      const block = [];
      while (i < lines.length && lines[i].trim() && !/^(?:#{1,6}\s|---+$)/.test(lines[i].trim())) block.push(lines[i++].trim());
      if (block.every(item => item.startsWith(">"))) {
        output.push(`<blockquote class="nodal-medical-transcript"><p>${block.map(item => inline(item.replace(/^>\s?/, ""))).join("<br>")}</p></blockquote>`);
      } else if (block.every(item => item.startsWith("— "))) {
        output.push(`<ul>${block.map(item => `<li>${inline(item.slice(2))}</li>`).join("")}</ul>`);
      } else {
        output.push(`<p>${block.map(inline).join("<br>")}</p>`);
      }
    }
    if (sectionOpen) output.push("</section>");
    return output.join("");
  }

  function seal(data) {
    const medical = /^ASC\s*\/\s*MED\b/i.test(String(data.reference));
    const label = medical ? "Emblème médical ASCALON" : "Emblème des archives ASCALON";
    const division = medical ? "DIVISION MÉDICALE" : "ARCHIVES RESTREINTES";
    const mark = medical
      ? '<path d="M69 48h22v21h21v22H91v21H69V91H48V69h21Z" fill="currentColor"/>'
      : '<path d="m80 47 34 62H96L80 79l-16 30H46Zm0 9-25 45h5l20-37 20 37h5Z" fill="currentColor"/>';
    return `<svg class="nodal-medical-seal" viewBox="0 0 160 160" role="img" aria-label="${label}">
      <circle cx="80" cy="80" r="73" fill="none" stroke="currentColor" stroke-width="2"/>
      <circle cx="80" cy="80" r="67" fill="none" stroke="currentColor" stroke-width="1" stroke-dasharray="2 3"/>
      <circle cx="80" cy="80" r="56" fill="none" stroke="currentColor" opacity=".5"/>
      ${mark}
      <text x="80" y="30" fill="currentColor" text-anchor="middle" font-family="Segoe UI,Arial,sans-serif" font-size="9" letter-spacing="2.2">ASCALON</text>
      <text x="80" y="135" fill="currentColor" text-anchor="middle" font-family="Segoe UI,Arial,sans-serif" font-size="7.5" letter-spacing="1.3">${division}</text>
    </svg>`;
  }

  function render(data) {
    const title = String(data.title ?? "Inventaire des implants").trim() || "Inventaire des implants";
    const fileTitle = /\.(?:txt|log)$/i.test(title) ? title : `${title}.txt`;
    const heading = String(data.heading || title.replace(/\.(?:txt|log)$/i, ""));
    const lines = String(data.text ?? "").replace(/\r\n/g, "\n").trimEnd().split("\n");
    const divider = lines.findIndex(line => /^---+$/.test(line.trim()));
    const intro = lines.slice(0, divider < 0 ? 0 : divider).filter(line => line.trim());
    const institution = intro.filter(line => /^#{1,6}\s/.test(line));
    const metadata = intro.filter(line => !/^#{1,6}\s/.test(line));
    return `<div class="nodal-medical-viewer">
      <div class="nodal-medical-toolbar"><div class="nodal-medical-file"><strong>${escape(fileTitle)}</strong><span>Lecture seule</span></div><div class="nodal-medical-tools">
        <button type="button" data-nodal-medical-top>Début du texte</button>
        <button type="button" data-nodal-medical-autoscroll aria-pressed="false">Lecture automatique</button>
      </div></div>
      <div class="nodal-medical-scroll" tabindex="0" role="document" aria-label="${escape(title)}">
        <article class="nodal-medical-document"><header class="nodal-medical-heading">${seal(data)}
          ${institution.map(line => `<p>${inline(line.replace(/^#{1,6}\s+/, ""))}</p>`).join("")}
          <h1>${escape(heading)}</h1><p class="nodal-medical-reference">${escape(data.reference)}</p>
        </header><div class="nodal-medical-meta">${metadata.map(line => `<p>${inline(line.trim())}</p>`).join("")}</div>
        ${renderBody(lines.slice(divider < 0 ? 0 : divider + 1))}
        </article>
      </div>
      <footer class="nodal-medical-status"><span>${escape(data.classification)} · ${escape(data.reference)}</span><output data-nodal-medical-progress aria-label="Position de lecture">0 %</output></footer>
    </div>`;
  }

  function mount(element) {
    if (readers.has(element)) return;
    const scroll = element.querySelector(".nodal-medical-scroll");
    if (!scroll) return;
    const button = element.querySelector("[data-nodal-medical-autoscroll]");
    const progress = element.querySelector("[data-nodal-medical-progress]");
    const listeners = new AbortController();
    let frame = 0, running = false, previousTime = 0, position = scroll.scrollTop;
    const update = () => {
      const maximum = scroll.scrollHeight - scroll.clientHeight;
      const percent = maximum > 0 ? Math.max(0, Math.min(100, Math.round(scroll.scrollTop / maximum * 100))) : 100;
      progress.value = `${percent} %`;
    };
    const pause = () => {
      running = false;
      previousTime = 0;
      cancelAnimationFrame(frame);
      frame = 0;
      button.setAttribute("aria-pressed", "false");
      button.textContent = "Lecture automatique";
    };
    const advance = time => {
      if (!element.isConnected || element.classList.contains("hidden") || !element.classList.contains("is-active") || document.hidden) return pause();
      if (previousTime) {
        position += Math.min(time - previousTime, 64) * .025;
        scroll.scrollTop = position;
      }
      previousTime = time;
      if (scroll.scrollTop >= scroll.scrollHeight - scroll.clientHeight - 1) { update(); pause(); return; }
      frame = requestAnimationFrame(advance);
    };
    button.addEventListener("click", () => {
      if (running) return pause();
      if (scroll.scrollTop >= scroll.scrollHeight - scroll.clientHeight - 1) scroll.scrollTop = 0;
      position = scroll.scrollTop;
      running = true;
      previousTime = 0;
      button.setAttribute("aria-pressed", "true");
      button.textContent = "Mettre en pause";
      frame = requestAnimationFrame(advance);
    }, {signal: listeners.signal});
    element.querySelector("[data-nodal-medical-top]").addEventListener("click", () => {pause(); scroll.scrollTop = 0; scroll.focus({preventScroll: true});}, {signal: listeners.signal});
    scroll.addEventListener("scroll", update, {signal: listeners.signal, passive: true});
    for (const event of ["wheel", "pointerdown", "keydown"]) scroll.addEventListener(event, pause, {signal: listeners.signal, passive: true});
    const resize = new ResizeObserver(update);
    resize.observe(scroll);
    readers.set(element, {pause, dispose() {pause(); listeners.abort(); resize.disconnect();}});
    update();
    scroll.focus({preventScroll: true});
  }

  function pause(element) { readers.get(element)?.pause(); }
  function dispose(element) { readers.get(element)?.dispose(); readers.delete(element); }
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) document.querySelectorAll(".medical-report-window").forEach(pause);
  });
  window.NodalMedicalReportViewer = Object.freeze({render, mount, pause, dispose});
})();
