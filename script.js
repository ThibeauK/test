"use strict";

const CONFIG = {
  mailTo: "nathalie@dscleaning.be",

  // Echt verzenden zonder eigen back-end (optioneel):
  // maak een gratis account bij Web3Forms (web3forms.com) of Formspree en vul in:
  //   Web3Forms: formEndpoint "https://api.web3forms.com/submit" + formAccessKey "jouw-key"
  //   Formspree: formEndpoint "https://formspree.io/f/xxxxxxx"   (formAccessKey leeg laten)
  // Blijft formEndpoint leeg, dan opent de site het e-mailprogramma (mailto:) van de bezoeker.
  formEndpoint: "",
  formAccessKey: "",

  jsonCategorie: "json/categorie.json",
  placeholderAfbeelding: "images/producten/geen-foto.svg",
  mapCategorieen: "images/categorie/",

  // Producten en outlet komen uit een Google Sheet (aanbevolen). In Google Sheets:
  // Bestand > Delen > Publiceren op internet > kies het tabblad (Outlet / Producten) en
  // het formaat "Door komma's gescheiden waarden (.csv)" > Publiceren > kopieer de link.
  // Laat een link leeg (of mislukt het laden) dan wordt het Excel-bestand hieronder gebruikt.
  googleOutletCsv: "https://docs.google.com/spreadsheets/d/e/2PACX-1vSh2aCHQJ7WUFUbja3d8VIzyO3ol_rcHNiegajQMMpyjz9IoQswXLNLbq9dIDxHQg/pub?gid=1750846359&single=true&output=csv",
  googleProductenCsv: "https://docs.google.com/spreadsheets/d/e/2PACX-1vSh2aCHQJ7WUFUbja3d8VIzyO3ol_rcHNiegajQMMpyjz9IoQswXLNLbq9dIDxHQg/pub?gid=1766378872&single=true&output=csv",
  excelBestand: "json/catalogus.xlsx",   
  mapOutlet: "images/producten/PROMO/",  
  mapProducten: "images/producten/",     
  sheetJsUrl: "https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js",  
  btwTekst: "excl. btw",

  uitgelichtMax: 4,
  perPagina: 48,
  minSecondenFormulier: 3,
  maxMailtoLengte: 1900,
};

/* ---------- 2. Hulpfuncties ---------------------------------------------- */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = (t) =>
  String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const euro = (n) => new Intl.NumberFormat("nl-BE", { style: "currency", currency: "EUR" }).format(n);
const norm = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const klem = (n) => Math.min(999, Math.max(1, parseInt(n, 10) || 1));
const slug = (t) => norm(t).replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

async function haalJSON(pad) {
  const res = await fetch(pad);
  if (!res.ok) throw new Error(`${pad}: ${res.status}`);
  return res.json();
}

// localStorage/sessionStorage kunnen geblokkeerd zijn -> val terug op geheugen
const Opslag = {
  geheugen: {},
  lees(soort, sleutel) {
    try { return window[soort].getItem(sleutel); } catch { return this.geheugen[soort + sleutel] ?? null; }
  },
  schrijf(soort, sleutel, waarde) {
    try { window[soort].setItem(sleutel, waarde); } catch { this.geheugen[soort + sleutel] = waarde; }
  },
};

let toastTimer;
function toast(tekst) {
  let el = $("#toast");
  if (!el) {
    el = document.createElement("div");
    el.id = "toast";
    el.setAttribute("role", "status");
    document.body.appendChild(el);
  }
  el.textContent = tekst;
  el.classList.add("zichtbaar");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("zichtbaar"), 2200);
}

const Factuur = {
  SLEUTEL: "dsFactuur",
  lees() {
    try {
      const data = JSON.parse(Opslag.lees("localStorage", this.SLEUTEL) || "[]");
      return Array.isArray(data) ? data : [];
    } catch { return []; }
  },
  schrijf(lijst) {
    Opslag.schrijf("localStorage", this.SLEUTEL, JSON.stringify(lijst));
    document.dispatchEvent(new CustomEvent("factuur:wijzig"));
  },
  voegToe(product, aantal = 1) {
    aantal = klem(aantal);
    const lijst = this.lees();
    const bestaand = lijst.find((i) => i.id === product.id);
    if (bestaand) bestaand.aantal = klem(bestaand.aantal + aantal);
    else lijst.push({
      id: product.id,
      naam: product.naam,
      afbeelding: product.afbeelding || "",
      prijs: product.actie && product.actie.prijs != null ? product.actie.prijs : null,
      aantal,
    });
    this.schrijf(lijst);
  },
  zetAantal(id, aantal) {
    const lijst = this.lees();
    const item = lijst.find((i) => i.id === id);
    if (!item) return;
    item.aantal = klem(aantal);
    this.schrijf(lijst);
  },
  verwijder(id) { this.schrijf(this.lees().filter((i) => i.id !== id)); },
  leeg() { this.schrijf([]); },
  totaal() { return this.lees().reduce((som, i) => som + i.aantal, 0); },
};

let zetZijbalkOpen = () => {};
function voegToeAanFactuur(product, aantal = 1) {
  Factuur.voegToe(product, aantal);
  toast(`${klem(aantal)}× ${product.naam} toegevoegd aan je offerte`);
  if (window.innerWidth > 650) zetZijbalkOpen(true);
}

function koppelAantalKnoppen(container, rijSelector) {
  container.addEventListener("click", (e) => {
    const knop = e.target.closest("button[data-actie]");
    if (!knop) return;
    const id = knop.closest(rijSelector)?.dataset.id;
    const item = Factuur.lees().find((i) => i.id === id);
    if (!item) return;
    const actie = knop.dataset.actie;
    if (actie === "plus") Factuur.zetAantal(id, item.aantal + 1);
    if (actie === "min" && item.aantal > 1) Factuur.zetAantal(id, item.aantal - 1);
    if (actie === "del") Factuur.verwijder(id);
  });
}

function zijbalkItemHTML(i) {
  return `
    <div class="factuur-product" data-id="${esc(i.id)}">
      <div class="factuur-product-aantal">x${i.aantal}</div>
      <img src="${imgSrc(i.afbeelding)}" alt="">
      <div class="factuur-product-bio">
        <div>
          <div class="factuur-product-naam">${esc(i.naam)}</div>
          ${i.prijs != null ? `<div class="factuur-product-prijs">${euro(i.prijs)} ${esc(CONFIG.btwTekst)}</div>` : ""}
          <div class="aantal-knoppen">
            <button type="button" data-actie="min" aria-label="Eén minder" ${i.aantal <= 1 ? "disabled" : ""}>−</button>
            <button type="button" data-actie="plus" aria-label="Eén meer">+</button>
            <button type="button" data-actie="del" class="verwijder" aria-label="Verwijder ${esc(i.naam)}">✕</button>
          </div>
        </div>
      </div>
    </div>`;
}

function bouwZijbalk() {
  if (document.body.dataset.pagina === "factuur" || $("#factuur-prompt")) return;

  document.body.insertAdjacentHTML("afterbegin", `
    <div id="factuur-prompt" class="ingeklapt">
      <div id="factuur-knop">
        <div id="close" class="factuur-knop">
          <a href="#" id="factuur-toggle" aria-label="offerte tonen of verbergen">←</a>
          <span id="factuur-badge"></span>
        </div>
      </div>
      <div id="factuur-lijst">
        <div id="factuur-producten"></div>
        <div id="factuur-bio">
          <div id="factuur-totaal">
            <p>Totaal: </p>
            <h1 id="totaal">0</h1>
          </div>
          <div id="factuur-knop-finaal">
            <a href="factuur.html" id="factuur-pag">Naar Offerte</a>
            <a href="#" id="verstuur-fac">Verzenden</a>
          </div>
        </div>
      </div>
    </div>`);

  const prompt = $("#factuur-prompt");
  const toggle = $("#factuur-toggle");

  zetZijbalkOpen = (open) => {
    prompt.classList.toggle("ingeklapt", !open);
    toggle.textContent = open ? "→" : "←";
    Opslag.schrijf("sessionStorage", "dsFactuurOpen", open ? "1" : "0");
  };
  zetZijbalkOpen(Opslag.lees("sessionStorage", "dsFactuurOpen") === "1");

  toggle.addEventListener("click", (e) => {
    e.preventDefault();
    zetZijbalkOpen(prompt.classList.contains("ingeklapt"));
  });

  const render = () => {
    const lijst = Factuur.lees();
    const totaal = Factuur.totaal();
    $("#factuur-producten").innerHTML = lijst.length
      ? lijst.map(zijbalkItemHTML).join("")
      : `<p class="factuur-leeg">Je offerte is nog leeg.<br>Voeg producten toe om te starten.</p>`;
    $("#totaal").textContent = `${totaal} ${totaal === 1 ? "stuk" : "stuks"}`;
    const badge = $("#factuur-badge");
    badge.textContent = totaal;
    badge.classList.toggle("zichtbaar", totaal > 0);
    $("#verstuur-fac").classList.toggle("uitgeschakeld", totaal === 0);
  };
  render();
  document.addEventListener("factuur:wijzig", render);
  window.addEventListener("storage", (e) => { if (e.key === Factuur.SLEUTEL) render(); }); // andere tab

  koppelAantalKnoppen($("#factuur-producten"), ".factuur-product");

  $("#verstuur-fac").addEventListener("click", (e) => {
    e.preventDefault();
    openVerzendModal();
  });
}


function initMenu() {
  const knop = $("#menu-toggle");
  const nav = $("header nav");
  if (!knop || !nav) return;

  const zet = (open) => {
    nav.classList.toggle("open", open);
    knop.setAttribute("aria-expanded", String(open));
    knop.setAttribute("aria-label", open ? "Menu sluiten" : "Menu openen");
    knop.textContent = open ? "x" : "☰";
    document.body.classList.toggle("geen-scroll", open);
  };
  knop.addEventListener("click", () => zet(!nav.classList.contains("open")));
  $$("a", nav).forEach((a) => a.addEventListener("click", () => zet(false)));
  window.addEventListener("resize", () => { if (window.innerWidth > 650) zet(false); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && nav.classList.contains("open")) zet(false); });
}

function initNavHistory() {
  const el = $("#navhistory");
  if (!el) return;

  const labels = {
    index: "home",
    overons: "over ons",
    producten: "producten",
    "advies-service": "advies&service",
    contact: "contact",
    factuur: "factuur",
  };
  const bestandsnaam = location.pathname.split("/").pop();
  const sleutel = bestandsnaam.replace(/\.html$/, "") || "index";
  const huidig = {
    key: sleutel,
    label: labels[sleutel] || sleutel,
    href: (bestandsnaam || "index.html") + location.search,
  };

  let lijst;
  try { lijst = JSON.parse(Opslag.lees("sessionStorage", "dsNavGeschiedenis") || "[]"); } catch { lijst = []; }
  if (!Array.isArray(lijst)) lijst = [];

  const laatste = lijst[lijst.length - 1];
  if (laatste && laatste.key === huidig.key) lijst[lijst.length - 1] = huidig;
  else if (lijst.some((i) => i.key === huidig.key)) lijst = [huidig];
  else lijst.push(huidig);
  Opslag.schrijf("sessionStorage", "dsNavGeschiedenis", JSON.stringify(lijst));

  el.innerHTML = lijst
    .map((i, n) => `${n ? '<div class="link-arrow">→</div>' : ""}<a class="link" href="${esc(i.href)}">${esc(i.label)}</a>`)
    .join("");
}

const imgSrc = (pad) => esc(encodeURI(pad || CONFIG.placeholderAfbeelding));
const afbeeldingVan = (p) => imgSrc(p.afbeelding);

const isOutlet = (p) => (p.categorieen || []).includes("outlet");
const prijsHTML = (p) =>
  p.actie ? `<p class="adv-product-prijs">${euro(p.actie.prijs)} <br> ${esc(CONFIG.btwTekst)}</p>` : "";

function parseCsv(tekst) {
  const rijen = [];
  let rij = [], veld = "", tussen = false;
  tekst = tekst.replace(/^\uFEFF/, "");
  for (let i = 0; i < tekst.length; i++) {
    const c = tekst[i];
    if (tussen) {
      if (c === '"') { if (tekst[i + 1] === '"') { veld += '"'; i++; } else tussen = false; }
      else veld += c;
    } else if (c === '"') tussen = true;
    else if (c === ",") { rij.push(veld); veld = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && tekst[i + 1] === "\n") i++;
      rij.push(veld); rijen.push(rij); rij = []; veld = "";
    } else veld += c;
  }
  if (veld !== "" || rij.length) { rij.push(veld); rijen.push(rij); }
  return rijen;
}

function tabelUitCsv(tekst) {
  if (/^\s*</.test(tekst)) throw new Error("Geen CSV ontvangen (is het tabblad gepubliceerd?)");
  const [kop, ...rest] = parseCsv(tekst);
  if (!kop) return [];
  return rest
    .filter((r) => r.some((v) => v.trim() !== ""))
    .map((r) => Object.fromEntries(kop.map((k, i) => [k.trim(), r[i] ?? ""])));
}

function laadSheetJS() {
  if (window.XLSX) return Promise.resolve();
  return new Promise((klaar, mislukt) => {
    const s = document.createElement("script");
    s.src = CONFIG.sheetJsUrl;
    s.onload = klaar;
    s.onerror = () => mislukt(new Error("SheetJS kon niet geladen worden"));
    document.head.appendChild(s);
  });
}

let excelBelofte;
function laadExcelBestand() {
  excelBelofte ??= (async () => {
    await laadSheetJS();
    const res = await fetch(CONFIG.excelBestand, { cache: "no-cache" });
    if (!res.ok) throw new Error(`${CONFIG.excelBestand}: ${res.status}`);
    return XLSX.read(await res.arrayBuffer(), { type: "array" });
  })();
  return excelBelofte;
}

// Probeert eerst de Google Sheet, daarna het tabblad uit het Excel-bestand
async function laadTabel(googleUrl, blad) {
  if (googleUrl) {
    try {
      const res = await fetch(googleUrl, { cache: "no-cache" });
      if (!res.ok) throw new Error(`Google Sheet: ${res.status}`);
      return tabelUitCsv(await res.text());
    } catch (err) {
      console.warn("Google Sheet niet bruikbaar, ik gebruik het Excel-bestand.", err);
    }
  }
  const wb = await laadExcelBestand();
  const ws = wb.Sheets[blad];
  if (!ws) throw new Error(`Tabblad "${blad}" ontbreekt in ${CONFIG.excelBestand}`);
  return XLSX.utils.sheet_to_json(ws, { defval: "" });
}

// --- Rijen omzetten naar producten ---
// Kolomnamen worden soepel herkend: "Prijs (excl. btw)" en "prijs" tellen allebei als "prijs"
const kolom = (rij, begin) => {
  const sleutel = Object.keys(rij).find((k) => norm(k).replace(/[^a-z]/g, "").startsWith(begin));
  return sleutel === undefined ? "" : rij[sleutel];
};
const isNee = (waarde) => /^(nee|no|n|0|false)$/i.test(String(waarde).trim());
const fotoPad = (naam, map) => {
  naam = String(naam).trim();
  return naam ? (naam.includes("/") ? naam : map + naam) : "";
};
function leesPrijs(ruw) {
  if (typeof ruw === "number") return ruw;
  let tekst = String(ruw).replace(/[^\d,.-]/g, "");
  if (tekst.includes(",")) tekst = tekst.replace(/\./g, "").replace(",", ".");
  const prijs = parseFloat(tekst);
  return Number.isFinite(prijs) ? prijs : null;
}

function rijNaarOutlet(rij) {
  const naam = String(kolom(rij, "naam")).trim();
  if (!naam || isNee(kolom(rij, "tonen"))) return null;
  const prijs = leesPrijs(kolom(rij, "prijs"));
  const product = {
    id: "outlet-" + slug(naam),
    naam,
    categorieen: ["outlet"],
    afbeelding: fotoPad(kolom(rij, "afbeelding"), CONFIG.mapOutlet),
  };
  if (prijs != null) product.actie = { prijs };
  return product;
}

// zoekPad zet "Papierwaren > WC-papier > Kleine rollen" om naar het pad in categorie.json
function rijenNaarProducten(rijen, zoekPad) {
  const gebruikt = new Set();
  const producten = [];
  rijen.forEach((rij) => {
    const naam = String(kolom(rij, "naam")).trim();
    if (!naam || isNee(kolom(rij, "tonen"))) return;

    const paden = [kolom(rij, "categorie"), kolom(rij, "extra")]
      .map((t) => String(t).trim())
      .filter(Boolean)
      .map((t) => {
        const pad = zoekPad(t);
        if (!pad) console.warn(`Product "${naam}": categorie "${t}" niet gevonden in categorie.json`);
        return pad;
      })
      .filter(Boolean);

    let id = slug(naam) || "product";
    for (let n = 2; gebruikt.has(id); n++) id = `${slug(naam)}-${n}`;
    gebruikt.add(id);

    producten.push({
      id,
      naam,
      categorieen: [...new Set(paden)],
      afbeelding: fotoPad(kolom(rij, "afbeelding"), CONFIG.mapProducten),
    });
  });
  return producten;
}

let outletBelofte;
function laadOutlet() {
  outletBelofte ??= laadTabel(CONFIG.googleOutletCsv, "Outlet").then((rijen) => rijen.map(rijNaarOutlet).filter(Boolean));
  return outletBelofte;
}

// "Producten in de kijker" op de homepage: de eerste rijen van het tabblad Outlet
async function initUitgelicht() {
  const grid = $("#adv-producten");
  if (!grid) return;
  let producten;
  try {
    producten = (await laadOutlet()).slice(0, CONFIG.uitgelichtMax);
  } catch {
    grid.innerHTML = `<p class="form-status fout">Producten konden niet geladen worden.</p>`;
    return;
  }
  if (!producten.length) {
    grid.innerHTML = `<p class="factuur-leeg">Binnenkort nieuwe aanbiedingen.</p>`;
    return;
  }
  grid.innerHTML = producten.map((p) => `
    <div class="adv-product" role="button" tabindex="0" data-id="${esc(p.id)}" aria-label="Voeg ${esc(p.naam)} toe aan je offerte">
      <div class="adv-img-kader">
      <img class="adv-product-img" src="${afbeeldingVan(p)}" alt="${esc(p.naam)}">
      </div>
      <div class="adv-product-bio">
        <div class="adv-product-naamprijs">
        <p class="adv-product-naam">${esc(p.naam)}</p>
        ${prijsHTML(p)}
        </div>
        <p class="adv-product-voegtoe">+ Voeg toe aan offerte</p>
      </div>
    </div>`).join("");

  const voegToe = (kaart) => {
    const product = producten.find((p) => p.id === kaart.dataset.id);
    if (product) voegToeAanFactuur(product, 1);
  };
  grid.addEventListener("click", (e) => { const k = e.target.closest(".adv-product"); if (k) voegToe(k); });
  grid.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    const k = e.target.closest(".adv-product");
    if (k) { e.preventDefault(); voegToe(k); }
  });
}

async function initProducten() {
  const grid = $("#product-grid");
  if (!grid) return;

  let categorieen, rijen, outlet;
  try {
    [categorieen, rijen, outlet] = await Promise.all([
      haalJSON(CONFIG.jsonCategorie),
      laadTabel(CONFIG.googleProductenCsv, "Producten"),
      laadOutlet().catch(() => []),   // geen outlet-tabblad? dan toont de rest van de catalogus gewoon
    ]);
  } catch {
    grid.hidden = false;
    grid.innerHTML = `<p class="form-status fout">De producten konden niet geladen worden. Controleer de Google Sheet-link in script.js of het bestand json/catalogus.xlsx, en open de site via een lokale server (bv. "Live Server" in VS Code).</p>`;
    return;
  }

  const params = new URLSearchParams(location.search);
  const gevraagd = (params.get("c") || "").replace(/^\/+|\/+$/g, "");
  let zoekTekst = params.get("q") || "";
  let getoond = CONFIG.perPagina;


  const perPad = {};
  (function loop(nodes, ouder) {
    nodes.forEach((n) => {
      const pad = ouder ? `${ouder}/${n.id}` : n.id;
      perPad[pad] = n;
      loop(n.children || [], pad);
    });
  })(categorieen, "");

  // "Liquides > Vloer" (namen) of "liquides/vloer" (ids) -> pad in categorie.json. Outlet kan hier niet.
  const gelijk = (a, b) => norm(a).replace(/\s+/g, " ").trim() === norm(b).replace(/\s+/g, " ").trim();
  const zoekPad = (tekst) => {
    if (perPad[tekst] && tekst !== "outlet") return tekst;
    let nodes = categorieen;
    let pad = "";
    for (const deel of tekst.split(/\s*[>›]\s*/)) {
      const n = nodes.find((x) => gelijk(x.name, deel) || x.id === deel.trim());
      if (!n) return null;
      pad = pad ? `${pad}/${n.id}` : n.id;
      nodes = n.children || [];
    }
    return pad === "outlet" ? null : pad;
  };

  // Outlet-producten komen uit het tabblad Outlet, de rest uit het tabblad Producten
  const producten = [...outlet, ...rijenNaarProducten(rijen, zoekPad)];

  const node = perPad[gevraagd] || null;
  const pad = node ? gevraagd : "";
  const kinderen = node ? node.children || [] : categorieen;
  const niveau = !node ? "top" : kinderen.length ? "sub" : "producten";

  const inCategorie = (p, cat) =>
    !cat || (p.categorieen || []).some((c) => c === cat || c.startsWith(cat + "/"));
  const tellers = {};
  const aantalIn = (cat) => (tellers[cat] ??= producten.filter((p) => inCategorie(p, cat)).length);

  $("#cat-tegels").innerHTML = categorieen.map((n) => `
    <a class="cat-tegel" href="producten.html?c=${n.id}">
      <img src="${imgSrc(n.afbeelding ? CONFIG.mapCategorieen + n.afbeelding : "")}" alt="${esc(n.name)}" loading="lazy">
      <p class="caption">${esc(n.name)}</p>
    </a>`).join("");

  $("#sub-lijst").innerHTML = (node ? kinderen : []).map((k) => {
    const kpad = `${pad}/${k.id}`;
    return `<li><a href="producten.html?c=${kpad}"><span>${esc(k.name)}</span><span class="tel">${aantalIn(kpad)}</span></a></li>`;
  }).join("");

  const delen = pad ? pad.split("/") : [];
  const kruimels = delen.map((_, i) => {
    const p = delen.slice(0, i + 1).join("/");
    return `<a href="producten.html?c=${p}">${esc(perPad[p].name)}</a>`;
  });
  $("#broodkruimel").innerHTML = [`<a href="producten.html">Producten</a>`, ...kruimels].join(" › ");
  $("#producten-titel").textContent = node ? node.name : "Producten";

  const zoekveld = $("#zoek");
  zoekveld.value = zoekTekst;
  const perId = new Map(producten.map((p) => [p.id, p]));

  function render() {
    const termen = norm(zoekTekst).split(/\s+/).filter(Boolean);
    const zoeken = termen.length > 0;
    const toonProducten = zoeken || niveau === "producten";

    $("#cat-tegels").hidden = zoeken || niveau !== "top";
    $("#sub-lijst").hidden = zoeken || niveau !== "sub";
    grid.hidden = !toonProducten;
    $("#toon-meer").hidden = true;

    if (!toonProducten) {
      $("#producten-info").textContent = niveau === "top" ? "Kies een categorie." : "Kies een subcategorie.";
      return;
    }

    const lijst = producten.filter((p) => inCategorie(p, pad) && termen.every((t) => norm(p.naam).includes(t)));
    $("#producten-info").textContent = zoeken
      ? `${lijst.length} ${lijst.length === 1 ? "resultaat" : "resultaten"} voor "${zoekTekst.trim()}"`
      : `${lijst.length} ${lijst.length === 1 ? "product" : "producten"}`;

    grid.innerHTML = lijst.length
      ? lijst.slice(0, getoond).map((p) => `
        <div class="product-kaart" data-id="${esc(p.id)}">
          <img class="adv-product-img" src="${afbeeldingVan(p)}" alt="${esc(p.naam)}" loading="lazy">
          <div class="adv-product-bio">
            <p class="adv-product-naam">${esc(p.naam)}</p>
            ${prijsHTML(p)}
          </div>
          <div class="kaart-actie">
            <input type="number" class="kaart-aantal" min="1" max="999" value="1" aria-label="Aantal ${esc(p.naam)}">
            <button type="button" class="knop kaart-knop">Toevoegen</button>
          </div>
        </div>`).join("")
      : `<p class="factuur-leeg">${zoeken ? "Geen producten gevonden." : "In deze categorie staan nog geen producten."}</p>`;

    $("#toon-meer").hidden = lijst.length <= getoond;
  }
  render();

  grid.addEventListener("click", (e) => {
    const knop = e.target.closest(".kaart-knop");
    if (!knop) return;
    const kaart = knop.closest(".product-kaart");
    const invoer = $(".kaart-aantal", kaart);
    const product = perId.get(kaart.dataset.id);
    if (product) voegToeAanFactuur(product, invoer.value);
    invoer.value = 1;
  });
  grid.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && e.target.matches(".kaart-aantal")) $(".kaart-knop", e.target.closest(".product-kaart")).click();
  });

  $("#toon-meer").addEventListener("click", () => { getoond += CONFIG.perPagina; render(); });

  zoekveld.addEventListener("input", () => {
    zoekTekst = zoekveld.value;
    getoond = CONFIG.perPagina;
    const nieuw = new URLSearchParams();
    if (pad) nieuw.set("c", pad);
    if (zoekTekst) nieuw.set("q", zoekTekst);
    history.replaceState(null, "", location.pathname + (nieuw.toString() ? "?" + nieuw.toString().replace(/%2F/g, "/") : ""));
    render();
  });
}

function contactBlok(v) {
  return [
    `Naam: ${v.naam}`,
    v.bedrijf ? `Bedrijf: ${v.bedrijf}` : null,
    `E-mail: ${v.email}`,
    v.nummer ? `Telefoon: ${v.nummer}` : null,
  ].filter(Boolean).join("\n");
}

function factuurBericht(lijst, v) {
  const regels = lijst.map(
    (i) => `- ${i.aantal}x ${i.naam}${i.prijs != null ? ` (actieprijs ${euro(i.prijs)} per stuk ${CONFIG.btwTekst})` : ""}`
  );
  return [
    "Beste Nathalie,", "",
    "Graag ontving ik een prijs voor onderstaande producten.", "",
    contactBlok(v), "",
    "Producten:", ...regels, "",
    ...(v.bericht && v.bericht.trim() ? ["Vragen of opmerkingen:", v.bericht.trim(), ""] : []),
    "Met vriendelijke groeten,", v.naam,
  ].join("\n");
}

function factuurVelden(p, knopTekst = "Verstuur offerte") {
  return `
    <div class="input"><label for="${p}-naam">Naam *</label><input type="text" id="${p}-naam" name="naam" required autocomplete="name"></div>
    <div class="input"><label for="${p}-bedrijf">Bedrijf</label><input type="text" id="${p}-bedrijf" name="bedrijf" autocomplete="organization"></div>
    <div class="input"><label for="${p}-email">E-mail *</label><input type="email" id="${p}-email" name="email" required autocomplete="email"></div>
    <div class="input"><label for="${p}-nummer">Nummer</label><input type="tel" id="${p}-nummer" name="nummer" autocomplete="tel"></div>
    <div class="input"><label for="${p}-bericht">Bericht</label><textarea id="${p}-bericht" name="bericht" placeholder=" Vragen over bepaalde producten? Typ ze hier..."></textarea></div>
    <div class="hp" aria-hidden="true"><label>Website <input type="text" name="website" tabindex="-1" autocomplete="off"></label></div>
    <div class="input"><span class="label-leeg"></span><label class="robot-check"><input type="checkbox" name="robot" required> Ik ben geen robot</label></div>
    <p class="form-status" role="status" aria-live="polite"></p>
    <div class="input knop-rij"><span class="label-leeg"></span><input type="submit" value="${knopTekst}"></div>`;
}

const maakMelder = (el) => (tekst, soort = "") => {
  el.textContent = tekst;
  el.className = "form-status " + soort;
};

function botControle(form) {
  const val = form.elements["website"];
  if (val && val.value) return "bot";
  if (Date.now() - Number(form.dataset.start || 0) < CONFIG.minSecondenFormulier * 1000) return "snel";
  return "ok";
}

// Verstuurt via formEndpoint (indien ingesteld) of opent het e-mailprogramma (mailto:)
async function stuurMail({ onderwerp, tekst, afzender, email, melding }) {
  if (CONFIG.formEndpoint) {
    try {
      melding("Bezig met verzenden…");
      const res = await fetch(CONFIG.formEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          access_key: CONFIG.formAccessKey,
          subject: onderwerp,
          name: afzender,
          email,
          message: tekst,
          botcheck: "",
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.success === false) throw new Error(data.message || res.status);
      melding("Bedankt! Je bericht is verzonden. Nathalie neemt zo snel mogelijk contact met je op.", "ok");
      return { ok: true, modus: "endpoint" };
    } catch {
      melding(`Verzenden is niet gelukt. Probeer het later opnieuw of mail naar ${CONFIG.mailTo}.`, "fout");
      return { ok: false };
    }
  }

  const mailtoUrl = (t) =>
    `mailto:${CONFIG.mailTo}?subject=${encodeURIComponent(onderwerp)}&body=${encodeURIComponent(t.replace(/\n/g, "\r\n"))}`;
  let body = tekst;
  let gekopieerd = false;
  let ingekort = false;
  if (mailtoUrl(body).length > CONFIG.maxMailtoLengte) {
    ingekort = true;
    const nota = "\n\n[Ingekort - de volledige tekst staat op het klembord: plak met Ctrl+V]";
    let n = tekst.length;
    while (n > 0 && mailtoUrl(tekst.slice(0, n) + nota).length > CONFIG.maxMailtoLengte) n = Math.floor(n * 0.9);
    body = tekst.slice(0, n) + nota;
    try { await navigator.clipboard.writeText(tekst); gekopieerd = true; } catch { /* geen toegang tot klembord */ }
  }
  window.location.href = mailtoUrl(body);
  melding(
    ingekort
      ? gekopieerd
        ? "Je e-mailprogramma wordt geopend. Je lijst is lang: de volledige tekst staat op je klembord, plak die (Ctrl+V) in het bericht en klik op verzenden."
        : `Je e-mailprogramma wordt geopend, maar je lijst was te lang om volledig mee te sturen. Mail ze eventueel rechtstreeks naar ${CONFIG.mailTo}.`
      : "Je e-mailprogramma wordt geopend met je bericht. Klik daar op verzenden om het te versturen.",
    "ok"
  );
  return { ok: true, modus: "mailto" };
}

function koppelFactuurFormulier(form, opSucces) {
  form.dataset.start = Date.now();
  const melding = maakMelder($(".form-status", form));

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const lijst = Factuur.lees();
    if (!lijst.length) return melding("Je offerte is nog leeg. Voeg eerst producten toe.", "fout");

    const check = botControle(form);
    if (check === "bot") return melding("Bedankt! Je bericht is verzonden.", "ok"); // bots krijgen niets te zien
    if (check === "snel") return melding("Dat ging wel erg snel. Probeer het over een paar seconden opnieuw.", "fout");

    const v = Object.fromEntries(new FormData(form));
    const knop = $('input[type="submit"]', form);
    knop.disabled = true;
    const res = await stuurMail({
      onderwerp: `Prijsaanvraag - ${v.naam}${v.bedrijf ? ` (${v.bedrijf})` : ""}`,
      tekst: factuurBericht(lijst, v),
      afzender: v.naam,
      email: v.email,
      melding,
    });
    knop.disabled = false;
    if (res.ok && res.modus === "endpoint") {
      Factuur.leeg();
      form.reset();
      form.dataset.start = Date.now();
      if (opSucces) opSucces();
    }
  });
}

function openVerzendModal() {
  const totaal = Factuur.totaal();
  if (!totaal) return toast("Voeg eerst producten toe aan je offerte.");
  if ($("#verzend-modal")) return;

  document.body.insertAdjacentHTML("beforeend", `
    <div id="verzend-modal" role="dialog" aria-modal="true" aria-labelledby="modal-titel">
      <div class="modal-box">
        <button type="button" class="modal-sluit" aria-label="Sluiten">✕</button>
        <h1 id="modal-titel">Offerte verzenden</h1>
        <p>Je verstuurt ${totaal} ${totaal === 1 ? "artikel" : "artikelen"}. Laat hieronder je gegevens en eventuele vragen achter, Nathalie reageert met een prijs op maat.</p>
        <form id="modal-formulier" class="form-stijl">${factuurVelden("modal", "Verstuur offerte")}</form>
      </div>
    </div>`);

  const modal = $("#verzend-modal");
  document.body.classList.add("geen-scroll");

  const sluit = () => {
    modal.remove();
    document.body.classList.remove("geen-scroll");
    document.removeEventListener("keydown", opEscape);
  };
  const opEscape = (e) => { if (e.key === "Escape") sluit(); };
  document.addEventListener("keydown", opEscape);
  modal.addEventListener("click", (e) => { if (e.target === modal) sluit(); });
  $(".modal-sluit", modal).addEventListener("click", sluit);

  koppelFactuurFormulier($("#modal-formulier"), () => { sluit(); toast("Bedankt! Je offerte is verzonden."); });
  $("#modal-naam").focus();
}

function factuurRijHTML(i) {
  return `
    <div class="factuur-rij" data-id="${esc(i.id)}">
      <img src="${imgSrc(i.afbeelding)}" alt="">
      <div class="factuur-rij-naam">
        <div>${esc(i.naam)}</div>
        ${i.prijs != null ? `<div class="adv-product-prijs">Actieprijs ${euro(i.prijs)} per stuk ${esc(CONFIG.btwTekst)}</div>` : ""}
      </div>
      <div class="aantal-regel">
        <button type="button" data-actie="min" aria-label="Eén minder" ${i.aantal <= 1 ? "disabled" : ""}>−</button>
        <input type="number" class="aantal-invoer" min="1" max="999" value="${i.aantal}" aria-label="Aantal ${esc(i.naam)}">
        <button type="button" data-actie="plus" aria-label="Eén meer">+</button>
      </div>
      <button type="button" class="verwijder" data-actie="del">Verwijderen</button>
    </div>`;
}

function initFactuurPagina() {
  const lijstEl = $("#factuur-overzicht-lijst");
  if (!lijstEl) return;

  const render = () => {
    const lijst = Factuur.lees();
    const totaal = Factuur.totaal();
    $("#factuur-teller").textContent = totaal
      ? `${lijst.length} ${lijst.length === 1 ? "product" : "producten"}, ${totaal} ${totaal === 1 ? "stuk" : "stuks"} in totaal`
      : "";
    lijstEl.innerHTML = lijst.length
      ? lijst.map(factuurRijHTML).join("")
      : `<p class="factuur-leeg">Je offerte is nog leeg.</p><a href="producten.html" class="knop">Bekijk de producten</a>`;
  };
  render();
  document.addEventListener("factuur:wijzig", render);
  window.addEventListener("storage", (e) => { if (e.key === Factuur.SLEUTEL) render(); });

  koppelAantalKnoppen(lijstEl, ".factuur-rij");
  lijstEl.addEventListener("change", (e) => {
    if (!e.target.matches(".aantal-invoer")) return;
    Factuur.zetAantal(e.target.closest(".factuur-rij").dataset.id, e.target.value);
  });

  const form = $("#factuur-formulier");
  form.innerHTML = factuurVelden("pagina");
  koppelFactuurFormulier(form);
}

function initContact() {
  const form = $("#contact-formulier");
  if (!form) return;
  form.dataset.start = Date.now();
  const melding = maakMelder($("#contact-status"));

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const check = botControle(form);
    if (check === "bot") return melding("Bedankt! Je bericht is verzonden.", "ok");
    if (check === "snel") return melding("Dat ging wel erg snel. Probeer het over een paar seconden opnieuw.", "fout");

    const v = Object.fromEntries(new FormData(form));
    const volledigeNaam = `${v.voornaam} ${v.name}`.trim();
    const knop = $('input[type="submit"]', form);
    knop.disabled = true;
    const res = await stuurMail({
      onderwerp: `Vraag via de website - ${volledigeNaam}`,
      tekst: `${contactBlok({ naam: volledigeNaam, email: v.email, nummer: v.nummer })}\n\nBericht:\n${v.bericht.trim()}`,
      afzender: volledigeNaam,
      email: v.email,
      melding,
    });
    knop.disabled = false;
    if (res.ok && res.modus === "endpoint") {
      form.reset();
      form.dataset.start = Date.now();
    }
  });
}

document.addEventListener("DOMContentLoaded", () => {
  initMenu();
  initNavHistory();
  bouwZijbalk();
  initUitgelicht();
  initProducten();
  initFactuurPagina();
  initContact();
});