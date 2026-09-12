// UrbanBarber — interactividad en JavaScript plano. Catálogo y reseñas sin backend.
// PLACEHOLDER: reemplazar nombres, horarios, duración e imágenes en este mismo archivo.

const services = [
  { id: "corte", number: "01", name: "Corte", shortName: "Corte", description: "Un corte preciso y personalizado para renovar tu estilo.", duration: "[Duración]", price: 18000, includes: ["Asesoría de estilo", "Acabado personalizado", "Peinado final"], image: "https://images.unsplash.com/photo-1503951914875-452162b0f3f1?auto=format&fit=crop&w=900&q=85" },
  { id: "corte-cejas", number: "02", name: "Corte y Cejas", shortName: "Corte + cejas", description: "Corte completo con definición de cejas para un acabado más limpio.", duration: "[Duración]", price: 20000, includes: ["Corte personalizado", "Diseño de cejas", "Acabado final"], image: "https://images.unsplash.com/photo-1517832207067-4db24a2ae47c?auto=format&fit=crop&w=900&q=85" },
  { id: "corte-barba", number: "03", name: "Corte y Barba", shortName: "Corte + barba", description: "La combinación esencial para equilibrar corte, contornos y barba.", duration: "[Duración]", price: 25000, includes: ["Corte personalizado", "Perfilado de barba", "Bálsamo final"], image: "https://images.unsplash.com/photo-1512690459411-b9245aed614b?auto=format&fit=crop&w=900&q=85" },
  { id: "corte-barba-cejas", number: "04", name: "Corte, Barba y Cejas", shortName: "Servicio completo", description: "La experiencia completa de UrbanBarber para salir renovado de la silla.", duration: "[Duración]", price: 28000, includes: ["Corte personalizado", "Perfilado de barba", "Diseño de cejas"], image: "https://images.unsplash.com/photo-1512690459411-b9245aed614b?auto=format&fit=crop&w=900&q=85" },
];

const barbers = [
  { name: "[Nombre del barbero]", role: "Barbero principal", specialty: "[Especialidad o estilo]", experience: "[X] años de experiencia", schedule: "[Días y horario]", image: "https://images.unsplash.com/photo-1581382575275-97901c2635b7?auto=format&fit=crop&w=900&q=85", number: "01" },
  { name: "[Segundo barbero]", role: "Barbero especialista", specialty: "[Especialidad o estilo]", experience: "[X] años de experiencia", schedule: "[Días y horario]", image: "https://images.unsplash.com/photo-1622286342621-4bd786c2447c?auto=format&fit=crop&w=900&q=85", number: "02" },
  { name: "[Tercer barbero]", role: "Barbero del equipo", specialty: "[Especialidad o estilo]", experience: "[X] años de experiencia", schedule: "[Días y horario]", image: "https://images.unsplash.com/photo-1621605815971-fbc98d665033?auto=format&fit=crop&w=900&q=85", number: "03" },
];

const galleryItems = [
  { category: "fades", label: "Low fade", image: "https://images.unsplash.com/photo-1517832207067-4db24a2ae47c?auto=format&fit=crop&w=900&q=85" },
  { category: "fades", label: "Textured fade", image: "https://images.unsplash.com/photo-1534297635766-a262cdcb8ee4?auto=format&fit=crop&w=900&q=85" },
  { category: "beards", label: "Beard care", image: "https://images.unsplash.com/photo-1621605815971-fbc98d665033?auto=format&fit=crop&w=900&q=85" },
  { category: "fades", label: "Classic mid fade", image: "https://images.unsplash.com/photo-1512690459411-b9245aed614b?auto=format&fit=crop&w=900&q=85" },
  { category: "color", label: "Color & crop", image: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=900&q=85" },
  { category: "beards", label: "Sharp beard", image: "https://images.unsplash.com/photo-1503951914875-452162b0f3f1?auto=format&fit=crop&w=900&q=85" },
];

const REVIEW_RESET_VERSION = "streetwear-empty-reviews-v1";
const money = (value) => new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 }).format(value);
const qs = (selector, parent = document) => parent.querySelector(selector);
const qsa = (selector, parent = document) => [...parent.querySelectorAll(selector)];

function notify(message, type = "success") {
  const notice = document.createElement("div");
  notice.className = `site-notice site-notice--${type}`;
  notice.textContent = message;
  document.body.appendChild(notice);
  requestAnimationFrame(() => notice.classList.add("is-visible"));
  window.setTimeout(() => { notice.classList.remove("is-visible"); window.setTimeout(() => notice.remove(), 250); }, 3200);
}

function renderBarbers() {
  const grid = qs("#barbersGrid");
  if (!grid) return;
  grid.innerHTML = barbers.map((barber) => `
    <article class="barber-card">
      <div class="barber-card__media"><img src="${barber.image}" alt="${barber.name} — imagen provisional"><span class="barber-card__number">${barber.number}</span><span class="barber-card__arrow">↗</span></div>
      <div class="barber-card__content"><p class="barber-card__role">${barber.role}</p><h3>${barber.name}</h3><p class="barber-card__specialty">${barber.specialty}</p><div class="barber-card__details"><span><b>Experiencia</b>${barber.experience}</span><span><b>Atiende</b>${barber.schedule}</span></div><a class="card-link card-link--dark" href="#booking" data-barber="${barber.name}">Reservar con este barbero <span>↗</span></a></div>
    </article>`).join("");
  qsa("[data-barber]").forEach((link) => link.addEventListener("click", () => { const bookingBarber = qs("#bookingBarber"); if (bookingBarber && link.dataset.barber) { const option = [...bookingBarber.options].find((item) => item.textContent.includes(link.dataset.barber)); if (option) bookingBarber.value = option.value; } }));
}

function renderServices() {
  const grid = qs("#servicesGrid");
  const select = qs("#bookingService");
  if (!grid || !select) return;

  grid.innerHTML = services.map((service) => `
    <article class="service-card">
      <div class="service-card__image"><img src="${service.image}" alt="${service.name} — imagen provisional"><span class="service-card__number">${service.number}</span><span class="service-card__price">${money(service.price)}</span></div>
      <div class="service-card__content"><div class="service-card__meta"><span>${service.shortName}</span><span>◷ ${service.duration}</span></div><h3>${service.name}</h3><p>${service.description}</p><ul>${service.includes.map((item) => `<li>✓ ${item}</li>`).join("")}</ul><a class="card-link" href="#booking" data-service="${service.id}">Agendar este servicio <span>↗</span></a></div>
    </article>`).join("");

  select.innerHTML = services.map((service) => `<option value="${service.id}">${service.name} · ${money(service.price)}</option>`).join("");
  qsa("[data-service]").forEach((link) => link.addEventListener("click", () => { select.value = link.dataset.service; }));
}

function renderGallery(filter = "all") {
  const filters = qs("#galleryFilters");
  const grid = qs("#galleryGrid");
  if (!filters || !grid) return;
  const labels = { all: "Todos", fades: "Fades", beards: "Barbas", color: "Color" };
  filters.innerHTML = Object.entries(labels).map(([key, label]) => `<button class="filter-button${key === filter ? " is-active" : ""}" type="button" data-filter="${key}">${label}</button>`).join("");
  const visible = filter === "all" ? galleryItems : galleryItems.filter((item) => item.category === filter);
  grid.innerHTML = visible.map((item, index) => `<figure class="gallery-tile gallery-tile--${(index % 4) + 1}"><img src="${item.image}" alt="${item.label}, imagen provisional"><figcaption><span>${item.label}</span><span>↗</span></figcaption></figure>`).join("");
  qsa("[data-filter]", filters).forEach((button) => button.addEventListener("click", () => renderGallery(button.dataset.filter)));
}

function getReviews() {
  try {
    const reviews = JSON.parse(localStorage.getItem("urbanbarber_reviews") || "[]");
    return Array.isArray(reviews) ? reviews.filter((review) => review && typeof review.name === "string" && typeof review.comment === "string" && Number(review.rating) >= 1 && Number(review.rating) <= 5) : [];
  } catch { return []; }
}

function saveReviews(reviews) {
  try { localStorage.setItem("urbanbarber_reviews", JSON.stringify(reviews)); } catch { /* storage unavailable */ }
}

function resetReviewsForStreetwear() {
  try {
    if (localStorage.getItem("urbanbarber_reviews_reset") !== REVIEW_RESET_VERSION) {
      localStorage.removeItem("urbanbarber_reviews");
      localStorage.setItem("urbanbarber_reviews_reset", REVIEW_RESET_VERSION);
    }
  } catch { /* storage unavailable */ }
}

function stars(rating, interactive = false) {
  const wrapper = document.createElement("div");
  wrapper.className = interactive ? "review-stars review-stars--interactive" : "review-stars";
  wrapper.setAttribute("aria-label", `${rating} de 5 estrellas`);
  for (let value = 1; value <= 5; value += 1) {
    if (interactive) {
      const button = document.createElement("button");
      button.type = "button"; button.className = value <= rating ? "star-button is-active" : "star-button"; button.textContent = "★"; button.dataset.rating = String(value); button.setAttribute("aria-label", `${value} estrellas`); button.setAttribute("aria-pressed", String(value === rating)); wrapper.appendChild(button);
    } else { const star = document.createElement("span"); star.className = value <= rating ? "star is-filled" : "star is-empty"; star.textContent = value <= rating ? "★" : "☆"; wrapper.appendChild(star); }
  }
  return wrapper;
}

function renderReviews() {
  const list = qs("#reviewList"); const average = qs("#averageRating"); const count = qs("#reviewCount"); const summaryStars = qs("#summaryStars");
  if (!list || !average || !count || !summaryStars) return;
  const reviews = getReviews();
  const averageValue = reviews.length ? (reviews.reduce((sum, review) => sum + Number(review.rating), 0) / reviews.length) : 0;
  average.textContent = reviews.length ? averageValue.toFixed(1) : "—";
  count.textContent = reviews.length ? `${reviews.length} reseña${reviews.length === 1 ? "" : "s"} publicada${reviews.length === 1 ? "" : "s"}` : "Aún no hay reseñas";
  summaryStars.replaceChildren(stars(reviews.length ? Math.round(averageValue) : 0));
  list.replaceChildren();
  if (!reviews.length) {
    const empty = document.createElement("div"); empty.className = "reviews-empty";
    empty.innerHTML = '<div class="reviews-empty__mark">☆</div><h3>Tu historia puede ser la primera.</h3><p>Este espacio se llenará con experiencias reales. No mostramos testimonios de muestra para mantener la comunicación honesta.</p><a href="#reviewForm">Escribir la primera reseña <span>↗</span></a>';
    list.appendChild(empty); return;
  }
  reviews.slice().reverse().forEach((review) => {
    const card = document.createElement("article"); card.className = "review-card";
    const top = document.createElement("div"); top.className = "review-card__top";
    const initial = document.createElement("span"); initial.className = "review-initial"; initial.textContent = review.name.trim().charAt(0).toUpperCase();
    const identity = document.createElement("div"); const name = document.createElement("strong"); name.textContent = review.name; const barber = document.createElement("span"); barber.textContent = review.barber || "Equipo UrbanBarber"; identity.append(name, barber);
    top.append(initial, identity, stars(Number(review.rating))); const text = document.createElement("p"); text.textContent = `“${review.comment}”`; card.append(top, text); list.appendChild(card);
  });
}

function setupReviews() {
  const picker = qs("#ratingPicker"); const form = qs("#reviewForm"); if (!picker || !form) return;
  picker.replaceChildren(stars(0, true)); let selectedRating = 0;
  qsa(".star-button", picker).forEach((button) => button.addEventListener("click", () => { selectedRating = Number(button.dataset.rating); qsa(".star-button", picker).forEach((star) => { const active = Number(star.dataset.rating) <= selectedRating; star.classList.toggle("is-active", active); star.setAttribute("aria-pressed", String(Number(star.dataset.rating) === selectedRating)); }); }));
  form.addEventListener("submit", (event) => { event.preventDefault(); const name = qs("#reviewName").value.trim(); const barber = qs("#reviewBarber").value; const comment = qs("#reviewComment").value.trim(); if (!name || !barber || !comment || !selectedRating) { notify("Completa todos los campos y selecciona una calificación.", "error"); return; } const reviews = [...getReviews(), { id: Date.now(), name, barber, comment, rating: selectedRating }]; saveReviews(reviews); form.reset(); selectedRating = 0; qsa(".star-button", picker).forEach((star) => star.classList.remove("is-active")); renderReviews(); notify("Tu reseña quedó guardada en este dispositivo."); });
}

function setupMenu() {
  const trigger = qs("#menuTrigger"); const navigation = qs("#mobileNavigation"); if (!trigger || !navigation) return;
  const close = () => { navigation.classList.remove("is-visible"); trigger.setAttribute("aria-expanded", "false"); trigger.textContent = "☰"; document.body.classList.remove("nav-is-open"); };
  trigger.addEventListener("click", () => { const open = !navigation.classList.contains("is-visible"); navigation.classList.toggle("is-visible", open); trigger.setAttribute("aria-expanded", String(open)); trigger.textContent = open ? "×" : "☰"; document.body.classList.toggle("nav-is-open", open); });
  qsa("a", navigation).forEach((link) => link.addEventListener("click", close));
  document.addEventListener("keydown", (event) => { if (event.key === "Escape") close(); });
}

function setupBooking() {
  const form = qs("#bookingForm"); if (!form) return;
  qs("#bookingDate").min = new Date().toISOString().split("T")[0];
  form.addEventListener("submit", (event) => { event.preventDefault(); if (!form.checkValidity()) { form.reportValidity(); return; } notify("Prototipo frontend listo. La confirmación se conectará al backend."); });
}

function setupLogin() {
  const modal = qs("#loginModal");
  const trigger = qs("#loginTrigger");
  const mobileTrigger = qs("#mobileLoginTrigger");
  const closeButton = qs("#loginClose");
  const form = qs("#loginForm");
  const googleButton = qs("#googleLoginButton");
  if (!modal || (!trigger && !mobileTrigger)) return;
  let closeTimer;

  const close = () => {
    modal.classList.remove("is-visible");
    modal.setAttribute("aria-hidden", "true");
    document.body.classList.remove("nav-is-open");
    window.clearTimeout(closeTimer);
    closeTimer = window.setTimeout(() => { modal.hidden = true; }, 180);
  };

  const open = () => {
    window.clearTimeout(closeTimer);
    modal.hidden = false;
    modal.setAttribute("aria-hidden", "false");
    requestAnimationFrame(() => modal.classList.add("is-visible"));
    window.setTimeout(() => qs("#loginEmail")?.focus(), 0);
  };

  [trigger, mobileTrigger].filter(Boolean).forEach((button) => button.addEventListener("click", () => {
    qs("#mobileNavigation")?.classList.remove("is-visible");
    const menuTrigger = qs("#menuTrigger");
    menuTrigger?.setAttribute("aria-expanded", "false");
    if (menuTrigger) menuTrigger.textContent = "☰";
    document.body.classList.remove("nav-is-open");
    open();
  }));
  closeButton?.addEventListener("click", close);
  qs("[data-login-close]", modal)?.addEventListener("click", close);
  document.addEventListener("keydown", (event) => { if (event.key === "Escape" && !modal.hidden) close(); });
  form?.addEventListener("submit", (event) => {
    event.preventDefault();
    notify("El formulario está listo para conectarse al backend de autenticación.");
  });
  googleButton?.addEventListener("click", () => {
    notify("El acceso con Google requiere configurar OAuth en el backend.", "error");
  });
}

document.addEventListener("DOMContentLoaded", () => { resetReviewsForStreetwear(); renderBarbers(); renderServices(); renderGallery(); renderReviews(); setupReviews(); setupMenu(); setupBooking(); setupLogin(); });
