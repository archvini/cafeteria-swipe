"use strict";

const STORAGE_KEY = "cafeteria-swipe:favorites";
const SEARCH_RADIUS_M = 2000;
const SWIPE_DISTANCE = 110; // px
const SWIPE_VELOCITY = 0.6;
const OVERPASS_URL = "https://overpass-api.de/api/interpreter";

const $ = (id) => document.getElementById(id);
const els = {
  status: $("status"),
  deck: $("deck"),
  actions: $("actions"),
  hint: $("hint"),
  btnLike: $("btn-like"),
  btnSkip: $("btn-skip"),
  btnFavs: $("btn-favs"),
  btnClose: $("btn-close"),
  panel: $("favs-panel"),
  list: $("favs-list"),
  count: $("fav-count"),
};

let queue = [];
let busy = false;

/* ---------- localStorage ---------- */

function loadFavs() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) || [];
  } catch {
    return [];
  }
}

function saveFavs(favs) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(favs));
  els.count.textContent = favs.length;
}

function addFav(place) {
  const favs = loadFavs();
  if (!favs.some((f) => f.id === place.id)) saveFavs([...favs, place]);
}

function removeFav(id) {
  saveFavs(loadFavs().filter((f) => f.id !== id));
  renderFavs();
}

/* ---------- Localização + OpenStreetMap (Overpass API) ---------- */

function getPosition() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error("Seu navegador não suporta geolocalização."));
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      () => reject(new Error("Permita o acesso à localização para encontrar cafeterias perto de você.")),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  });
}

function distanceM(a, b) {
  const R = 6371000;
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function formatDistance(m) {
  return m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`;
}

function buildAddress(tags) {
  const street = [tags["addr:street"], tags["addr:housenumber"]].filter(Boolean).join(", ");
  return [street, tags["addr:suburb"] || tags["addr:neighbourhood"], tags["addr:city"]]
    .filter(Boolean)
    .join(" - ");
}

async function searchCafes(center) {
  const query = `
    [out:json][timeout:25];
    (
      node["amenity"="cafe"](around:${SEARCH_RADIUS_M},${center.lat},${center.lng});
      way["amenity"="cafe"](around:${SEARCH_RADIUS_M},${center.lat},${center.lng});
    );
    out center tags 60;`;

  const res = await fetch(OVERPASS_URL, {
    method: "POST",
    body: new URLSearchParams({ data: query }),
  });
  if (!res.ok) throw new Error("O serviço do OpenStreetMap está ocupado. Tente de novo em instantes.");
  const data = await res.json();

  const savedIds = new Set(loadFavs().map((f) => f.id));

  return data.elements
    .filter((el) => el.tags?.name)
    .map((el) => {
      const lat = el.lat ?? el.center?.lat;
      const lng = el.lon ?? el.center?.lon;
      return {
        id: `${el.type}/${el.id}`,
        name: el.tags.name,
        address: buildAddress(el.tags) || "Endereço não informado no OpenStreetMap",
        hours: el.tags.opening_hours || null,
        distance: distanceM(center, { lat, lng }),
        url: `https://www.openstreetmap.org/${el.type}/${el.id}`,
        photo: null,
      };
    })
    .filter((p) => !savedIds.has(p.id))
    .sort((a, b) => a.distance - b.distance);
}

/* ---------- Cards ---------- */

function buildCard(place) {
  const card = document.createElement("article");
  card.className = "card";

  const ph = document.createElement("div");
  ph.className = "no-photo";
  ph.textContent = "☕";
  card.append(ph);

  const info = document.createElement("div");
  info.className = "info";
  const h3 = document.createElement("h3");
  h3.textContent = place.name;
  const addr = document.createElement("p");
  addr.className = "addr";
  addr.textContent = place.address;
  const dist = document.createElement("span");
  dist.className = "rating";
  dist.textContent = `📍 a ${formatDistance(place.distance)}`;
  info.append(h3, addr, dist);
  if (place.hours) {
    const hours = document.createElement("small");
    hours.className = "addr";
    hours.textContent = `🕒 ${place.hours}`;
    info.append(hours);
  }
  card.append(info);

  const like = document.createElement("span");
  like.className = "stamp like";
  like.textContent = "CURTI";
  const skip = document.createElement("span");
  skip.className = "stamp skip";
  skip.textContent = "PULAR";
  card.append(like, skip);

  return card;
}

function renderDeck() {
  els.deck.replaceChildren();
  const visible = queue.slice(0, 3);

  // o primeiro da fila precisa ser o último no DOM (fica por cima)
  [...visible].reverse().forEach((place, i, arr) => {
    const card = buildCard(place);
    if (i === arr.length - 1) {
      card.classList.add("top");
      attachSwipe(card);
    }
    els.deck.append(card);
  });

  if (queue.length === 0) {
    els.actions.hidden = true;
    els.hint.hidden = true;
    showStatus("Acabaram as cafeterias por aqui. ", "Buscar de novo");
  }
}

function attachSwipe(card) {
  const likeStamp = card.querySelector(".stamp.like");
  const skipStamp = card.querySelector(".stamp.skip");
  const hammer = new Hammer(card);
  hammer.get("pan").set({ direction: Hammer.DIRECTION_HORIZONTAL, threshold: 5 });

  hammer.on("pan", (e) => {
    card.style.transition = "none";
    card.style.transform = `translateX(${e.deltaX}px) rotate(${e.deltaX / 18}deg)`;
    const strength = Math.min(Math.abs(e.deltaX) / SWIPE_DISTANCE, 1);
    likeStamp.style.opacity = e.deltaX > 0 ? strength : 0;
    skipStamp.style.opacity = e.deltaX < 0 ? strength : 0;
  });

  hammer.on("panend", (e) => {
    const far = Math.abs(e.deltaX) > SWIPE_DISTANCE;
    const fast = Math.abs(e.velocityX) > SWIPE_VELOCITY;
    if (far || fast) {
      decide(e.deltaX > 0 ? "like" : "skip");
    } else {
      card.style.transition = "";
      card.style.transform = "";
      likeStamp.style.opacity = 0;
      skipStamp.style.opacity = 0;
    }
  });
}

function decide(direction) {
  if (busy || queue.length === 0) return;
  busy = true;

  const card = els.deck.querySelector(".card.top");
  const place = queue.shift();
  if (direction === "like") addFav(place);

  const x = direction === "like" ? 700 : -700;
  card.style.transition = "transform 0.3s ease";
  card.style.transform = `translateX(${x}px) rotate(${x / 18}deg)`;

  setTimeout(() => {
    renderDeck();
    busy = false;
  }, 280);
}

/* ---------- Favoritas ---------- */

function renderFavs() {
  const favs = loadFavs();
  els.list.replaceChildren();

  if (favs.length === 0) {
    const p = document.createElement("p");
    p.className = "empty";
    p.textContent = "Nenhuma favorita ainda. Deslize para a direita para salvar!";
    els.list.append(p);
    return;
  }

  favs.forEach((f) => {
    const li = document.createElement("li");

    const t = document.createElement("div");
    t.className = "thumb";
    t.textContent = "☕";
    li.append(t);

    const meta = document.createElement("div");
    meta.className = "meta";
    const name = document.createElement("strong");
    name.textContent = f.name;
    const addr = document.createElement("small");
    addr.textContent = f.address || "";
    meta.append(name, addr);
    if (f.url) {
      const a = document.createElement("a");
      a.href = f.url;
      a.target = "_blank";
      a.rel = "noopener";
      a.textContent = "Ver no OpenStreetMap";
      meta.append(a);
    }

    const rm = document.createElement("button");
    rm.className = "remove";
    rm.type = "button";
    rm.setAttribute("aria-label", `Remover ${f.name}`);
    rm.textContent = "🗑";
    rm.addEventListener("click", () => removeFav(f.id));

    li.append(meta, rm);
    els.list.append(li);
  });
}

/* ---------- Fluxo principal ---------- */

function showStatus(text, retryLabel) {
  els.status.textContent = text;
  if (retryLabel) {
    const b = document.createElement("button");
    b.className = "chip";
    b.type = "button";
    b.textContent = retryLabel;
    b.addEventListener("click", start);
    els.status.append(b);
  }
}

async function start() {
  els.actions.hidden = true;
  els.hint.hidden = true;
  els.deck.replaceChildren();

  try {
    showStatus("Procurando sua localização…");
    const center = await getPosition();

    showStatus("Buscando cafeterias…");
    queue = await searchCafes(center);

    if (queue.length === 0) {
      showStatus("Nenhuma cafeteria nova por perto. ", "Tentar de novo");
      return;
    }

    showStatus(`${queue.length} cafeterias encontradas.`);
    els.actions.hidden = false;
    els.hint.hidden = false;
    renderDeck();
  } catch (err) {
    console.error(err);
    showStatus(`${err.message} `, "Tentar de novo");
  }
}

els.btnLike.addEventListener("click", () => decide("like"));
els.btnSkip.addEventListener("click", () => decide("skip"));
els.btnFavs.addEventListener("click", () => {
  renderFavs();
  els.panel.hidden = false;
});
els.btnClose.addEventListener("click", () => (els.panel.hidden = true));

els.count.textContent = loadFavs().length;
start();
