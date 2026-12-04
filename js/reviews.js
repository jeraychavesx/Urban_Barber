// UrbanBarber — la página habla con el servidor. No guarda agenda ni reseñas en el navegador.

const TERMS_UPDATED = "23 de septiembre de 2026";
const WEEKDAYS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const STATUS_LABELS = {
  pending: "Pendiente",
  confirmed: "Confirmada",
  completed: "Atendida",
  no_show: "No llegó",
  cancelled_client: "Cancelada por el cliente",
  cancelled_barber: "Cancelada por el barbero",
};
const galleryItems = [
  { category: "fades", label: "Low fade", image: "https://images.unsplash.com/photo-1517832207067-4db24a2ae47c?auto=format&fit=crop&w=900&q=85" },
  { category: "fades", label: "Textured fade", image: "https://images.unsplash.com/photo-1534297635766-a262cdcb8ee4?auto=format&fit=crop&w=900&q=85" },
  { category: "beards", label: "Beard care", image: "https://images.unsplash.com/photo-1621605815971-fbc98d665033?auto=format&fit=crop&w=900&q=85" },
  { category: "fades", label: "Classic mid fade", image: "https://images.unsplash.com/photo-1512690459411-b9245aed614b?auto=format&fit=crop&w=900&q=85" },
  { category: "color", label: "Color & crop", image: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=900&q=85" },
  { category: "beards", label: "Sharp beard", image: "https://images.unsplash.com/photo-1503951914875-452162b0f3f1?auto=format&fit=crop&w=900&q=85" },
];

let shop = {
  openLabel: "10:30 a. m.",
  closeLabel: "8:30 p. m.",
  daysLabel: "Lunes a domingo",
  daysShort: "Lun — Dom",
  slotStep: 15,
  horizonDays: 60,
  depositPercent: null,
  compensationText: "",
};
let barbers = [];
let services = [];
let publicReviews = { average: null, count: 0, reviews: [] };
let currentUser = null;
let csrfToken = "";
let slotToken = 0;
let accountToken = 0;
let passwordForced = false;
let oneTimePassword = "";
let serverOnline = false;
let googleClientId = "";
const LOCAL_ACCOUNTS = "ub_local_accounts";
const LOCAL_SESSION = "ub_local_session";

const FALLBACK_BARBERS = [
  { id: 1, number: "01", name: "Alan Devia", role: "Barbero", phone: "3228337955", phoneLabel: "322 833 7955", initials: "AD", restDay: 0, restShort: "Domingo, por confirmar", restDetail: "Se asumió que descansa todos los domingos. Si no es así, se confirma y se corrige.", badge: "Por confirmar", schedule: "weekdays" },
  { id: 2, number: "02", name: "Juan David Espinoza", role: "Barbero", phone: "3105052816", phoneLabel: "310 505 2816", initials: "JD", restDay: null, restShort: "Día libre por definir", restDetail: "Aún no tiene un día libre fijo. Atiende de lunes a domingo hasta definirlo.", badge: "Por definir", schedule: "daily" },
  { id: 3, number: "03", name: "Edward Martinez", role: "Barbero", phone: "3234937322", phoneLabel: "323 493 7322", initials: "EM", restDay: null, restShort: "Día libre por definir", restDetail: "Aún no tiene un día libre fijo. Atiende de lunes a domingo hasta definirlo.", badge: "Por definir", schedule: "daily" },
  { id: 4, number: "04", name: "Andres Higuera", role: "Barbero", phone: "3244791062", phoneLabel: "324 479 1062", initials: "AH", restDay: null, restShort: "Día libre por definir", restDetail: "Aún no tiene un día libre fijo. Atiende de lunes a domingo hasta definirlo.", badge: "Por definir", schedule: "daily" },
];

const FALLBACK_SERVICES = [
  { id: "corte", number: "01", name: "Corte básico", shortName: "Corte básico", description: "Un corte preciso y personalizado para renovar tu estilo.", durationMinutes: 40, price: 18000, includes: ["Asesoría de estilo", "Acabado personalizado", "Peinado final"], image: "https://images.unsplash.com/photo-1503951914875-452162b0f3f1?auto=format&fit=crop&w=900&q=85" },
  { id: "corte-cejas", number: "02", name: "Corte y cejas", shortName: "Corte + cejas", description: "Corte completo con definición de cejas para un acabado más limpio.", durationMinutes: 50, price: 20000, includes: ["Corte personalizado", "Diseño de cejas", "Acabado final"], image: "https://images.unsplash.com/photo-1517832207067-4db24a2ae47c?auto=format&fit=crop&w=900&q=85" },
  { id: "corte-barba", number: "03", name: "Corte y barba", shortName: "Corte + barba", description: "La combinación esencial para equilibrar corte, contornos y barba.", durationMinutes: 55, price: 25000, includes: ["Corte personalizado", "Perfilado de barba", "Bálsamo final"], image: "https://images.unsplash.com/photo-1512690459411-b9245aed614b?auto=format&fit=crop&w=900&q=85" },
  { id: "paquete", number: "04", name: "Paquete completo", shortName: "Paquete completo", description: "Corte, barba y cejas. La experiencia completa de UrbanBarber.", durationMinutes: 65, price: 28000, includes: ["Corte personalizado", "Perfilado de barba", "Diseño de cejas"], image: "https://images.unsplash.com/photo-1621605815971-fbc98d665033?auto=format&fit=crop&w=900&q=85" },
];

const money = (value) => new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 }).format(value);
const qs = (selector, parent = document) => parent.querySelector(selector);
const qsa = (selector, parent = document) => [...parent.querySelectorAll(selector)];

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[char]));
}

function formatPhone(digits) {
  const clean = String(digits || "");
  if (clean.length !== 10) return clean;
  return `${clean.slice(0, 3)} ${clean.slice(3, 6)} ${clean.slice(6)}`;
}

function formatPhoneIntl(digits) {
  return `+57 ${formatPhone(digits)}`;
}

function normalizePhone(value) {
  let digits = String(value).replace(/\D/g, "");
  if (digits.startsWith("57") && digits.length === 12) digits = digits.slice(2);
  if (digits.length === 10 && digits.startsWith("3")) return digits;
  return "";
}

function timeToMinutes(hhmm) {
  const [hour, minute] = hhmm.split(":").map(Number);
  return hour * 60 + minute;
}

function formatTimeLabel(hhmm) {
  const [hour, minute] = hhmm.split(":").map(Number);
  const suffix = hour >= 12 ? "p. m." : "a. m.";
  const hour12 = hour % 12 || 12;
  return `${hour12}:${String(minute).padStart(2, "0")} ${suffix}`;
}

function formatDateLabel(iso) {
  const [year, month, day] = iso.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  const label = `${WEEKDAYS[date.getDay()]}, ${day} de ${MONTHS[month - 1]} de ${year}`;
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function weekdaySunday0(iso) {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(year, month - 1, day).getDay();
}

function bogotaDate() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Bogota",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function bogotaStamp() {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Bogota",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());
  const get = (type) => parts.find((part) => part.type === type)?.value || "00";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}

function addDays(iso, days) {
  const [year, month, day] = iso.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  date.setDate(date.getDate() + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function dayPart(minutes) {
  if (minutes < 12 * 60) return "Mañana";
  if (minutes < 18 * 60) return "Tarde";
  return "Noche";
}

function roleLabel(role) {
  if (role === "admin") return "Administración";
  if (role === "worker") return "Barbero";
  return "Cliente";
}

function depositPercent() {
  return shop.depositPercent == null || shop.depositPercent === "" ? null : Number(shop.depositPercent);
}

function compensationText() {
  return (shop.compensationText || "").trim();
}

function depositShort() {
  const percent = depositPercent();
  if (percent == null) return "Porcentaje por definir. No se cobra en esta página hasta publicarlo.";
  return `${percent}% del valor del servicio. Se acuerda por WhatsApp al confirmar.`;
}

function compensationShort() {
  const text = compensationText();
  if (!text) return "Se te da una remuneración. El valor se informará más adelante. Si ya pagaste el adelanto, se devuelve.";
  return `Se te da una remuneración: ${text}. Si ya pagaste el adelanto, se devuelve.`;
}

function depositRuleText() {
  const percent = depositPercent();
  if (percent == null) {
    return "Para reservar se debe dar un adelanto de un porcentaje del valor del servicio. Ese porcentaje todavía no está definido. Se publicará en esta página y se informará antes de cobrarlo. Hasta ese momento, esta página no cobra.";
  }
  return `Para reservar se debe dar un adelanto del ${percent}% del valor del servicio. El monto se informa al preparar la reserva y se acuerda por WhatsApp. Esta página no procesa el pago.`;
}

function compensationRuleText() {
  const text = compensationText();
  const amount = text
    ? `La remuneración será ${text}.`
    : "El valor de esa remuneración se definirá más adelante y se informará junto con el porcentaje del adelanto.";
  return `Si el barbero no cumple la cita, se te dará una remuneración. ${amount} Si el adelanto ya se hubiera pagado, se devuelve.`;
}

function isRestDay(barber, iso) {
  return Boolean(iso) && barber.restDay != null && weekdaySunday0(iso) === Number(barber.restDay);
}

function isWhatsapp(url) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && parsed.hostname === "wa.me";
  } catch {
    return false;
  }
}

function notify(message, type = "success", link) {
  qsa(".site-notice").forEach((item) => item.remove());
  const notice = document.createElement("div");
  notice.className = `site-notice site-notice--${type}`;
  notice.textContent = message;
  if (link && isWhatsapp(link.href)) {
    notice.append(" ");
    const anchor = document.createElement("a");
    anchor.href = link.href;
    anchor.target = "_blank";
    anchor.rel = "noopener noreferrer";
    anchor.textContent = link.label;
    notice.append(anchor);
  }
  document.body.appendChild(notice);
  requestAnimationFrame(() => notice.classList.add("is-visible"));
  window.setTimeout(() => {
    notice.classList.remove("is-visible");
    window.setTimeout(() => notice.remove(), 250);
  }, link ? 8000 : 4200);
}

function openExternal(url) {
  if (!isWhatsapp(url)) return false;
  try {
    const opened = window.open(url, "_blank", "noopener,noreferrer");
    if (opened) return true;
  } catch { /* el navegador bloqueó la ventana */ }
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.target = "_blank";
  anchor.rel = "noopener noreferrer";
  anchor.click();
  return false;
}

async function api(path, options = {}) {
  const method = options.method || "GET";
  const headers = { Accept: "application/json" };
  if (options.body) headers["Content-Type"] = "application/json";
  if (method !== "GET" && csrfToken) headers["X-CSRF-Token"] = csrfToken;
  let response;
  try {
    response = await fetch(path, { method, headers, body: options.body, credentials: "same-origin" });
    serverOnline = true;
  } catch {
    serverOnline = false;
    throw new Error("No hay conexión con el servidor. Ábrelo y recarga la página.");
  }
  const data = await response.json().catch(() => ({}));
  if (response.status === 401 && path !== "/api/auth/login") {
    currentUser = null;
    csrfToken = "";
    updateNavAuth();
  }
  if (!response.ok) throw new Error(data.error || "No se pudo completar la acción.");
  if (Object.prototype.hasOwnProperty.call(data, "user")) currentUser = data.user;
  if (data.csrfToken) csrfToken = data.csrfToken;
  return data;
}

function setButtonLabel(button, label) {
  if (!button) return;
  const mark = button.querySelector("span");
  button.replaceChildren(document.createTextNode(`${label} `));
  if (mark) button.append(mark);
}

function updateNavAuth() {
  const label = currentUser ? "Mi cuenta" : "Iniciar sesión";
  setButtonLabel(qs("#loginTrigger"), label);
  setButtonLabel(qs("#mobileLoginTrigger"), label);
}

function renderBookingIdentity() {
  const node = qs("#bookingIdentity");
  if (!node) return;
  if (!currentUser) {
    node.textContent = "Para reservar entra con tu cuenta. El nombre y el celular salen de tu perfil, no de este formulario.";
    return;
  }
  if (currentUser.local) {
    node.textContent = `Sesión local de ${currentUser.name}. La cita no se guarda hasta que el servidor esté conectado.`;
    return;
  }
  if (currentUser.role !== "client") {
    node.textContent = "Esta sesión no es de cliente. Solo un cliente puede crear una reserva.";
    return;
  }
  const phone = currentUser.phone ? formatPhone(currentUser.phone) : "sin celular";
  node.textContent = `Reservas como ${currentUser.name} · ${phone}. Si el celular cambió, actualízalo en Cuenta.`;
}

function renderShopInfo() {
  const range = `${shop.openLabel} – ${shop.closeLabel}`;
  qsa("[data-shop-range]").forEach((element) => { element.textContent = range; });
  qsa("[data-shop-days]").forEach((element) => { element.textContent = shop.daysLabel; });
  const heroHours = qs("#heroHours");
  if (heroHours) heroHours.textContent = `◷ ${shop.daysShort} · ${range}`;
  const deposit = qs("#policyDeposit");
  if (deposit) deposit.textContent = depositShort();
  const compensation = qs("#policyCompensation");
  if (compensation) compensation.textContent = compensationShort();
  const schedule = qs("#footerSchedule");
  if (!schedule) return;
  schedule.replaceChildren();
  [
    [shop.daysLabel, range],
    ["Descanso", "1 día por barbero"],
    ["Alan Devia", "Domingo, por confirmar"],
  ].forEach(([label, value]) => {
    const row = document.createElement("span");
    const strong = document.createElement("b");
    strong.textContent = label;
    row.append(strong, document.createTextNode(value));
    schedule.append(row);
  });
}

function barberSchedule(barber) {
  const days = barber.schedule === "weekdays" ? "Lunes a sábado" : "Lunes a domingo";
  return `${days} · ${shop.openLabel} – ${shop.closeLabel}`;
}

function introMessage(barber) {
  return `Hola ${barber.name}, quiero agendar en UrbanBarber.`;
}

function whatsappIntro(phone, text) {
  return `https://wa.me/57${phone}?text=${encodeURIComponent(text)}`;
}

function renderBarbers() {
  const grid = qs("#barbersGrid");
  if (!grid) return;
  grid.innerHTML = barbers.map((barber) => `
    <article class="barber-card">
      <div class="barber-card__media barber-card__media--mark">
        <span class="barber-card__mono" aria-hidden="true">${escapeHtml(barber.initials)}</span>
        <span class="barber-card__number">${escapeHtml(barber.number)}</span>
        <span class="barber-card__badge">${escapeHtml(barber.badge)}</span>
        <span class="barber-card__arrow">↗</span>
      </div>
      <div class="barber-card__content">
        <p class="barber-card__role">${escapeHtml(barber.role || "Barbero")}</p>
        <h3>${escapeHtml(barber.name)}</h3>
        <p class="barber-card__specialty">${escapeHtml(barberSchedule(barber))}</p>
        <ul class="barber-card__facts">
          <li><b>WhatsApp</b><a class="barber-card__phone" href="${whatsappIntro(barber.phone, introMessage(barber))}" target="_blank" rel="noopener noreferrer">${escapeHtml(barber.phoneLabel || formatPhone(barber.phone))}</a></li>
          <li><b>Descanso</b><span>${escapeHtml(barber.restShort)}</span></li>
        </ul>
        <p class="barber-card__rest">${escapeHtml(barber.restDetail)}</p>
        <a class="card-link card-link--dark" href="#booking" data-barber-id="${barber.id}">Reservar con este barbero <span>↗</span></a>
      </div>
    </article>`).join("");
  qsa("[data-barber-id]").forEach((link) => link.addEventListener("click", () => selectBarber(link.dataset.barberId)));
}

function fillBarberSelects() {
  const booking = qs("#bookingBarber");
  if (!booking) return;
  const current = booking.value;
  booking.replaceChildren();
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = "Selecciona un barbero";
  booking.append(placeholder);
  barbers.forEach((barber) => {
    const option = document.createElement("option");
    option.value = String(barber.id);
    option.textContent = barber.name;
    booking.append(option);
  });
  if (current) booking.value = current;
}

function durationLabel(service) {
  const minutes = Number(service?.durationMinutes);
  if (minutes) return `${minutes} min`;
  return service?.duration || "";
}

function renderServices() {
  const grid = qs("#servicesGrid");
  const select = qs("#bookingService");
  if (!grid || !select) return;
  grid.innerHTML = services.map((service) => `
    <article class="service-card">
      <div class="service-card__image"><img src="${escapeHtml(service.image)}" alt="${escapeHtml(service.name)}" loading="lazy"><span class="service-card__number">${escapeHtml(service.number)}</span><span class="service-card__duration" aria-hidden="true">${escapeHtml(durationLabel(service))}</span><span class="service-card__price">${money(service.price)}</span></div>
      <div class="service-card__content"><div class="service-card__meta"><span>${escapeHtml(service.shortName)}</span><span>◷ ${escapeHtml(durationLabel(service))}</span></div><h3>${escapeHtml(service.name)}</h3><p>${escapeHtml(service.description)}</p><ul>${service.includes.map((item) => `<li>✓ ${escapeHtml(item)}</li>`).join("")}</ul><a class="card-link" href="#booking" data-service="${escapeHtml(service.id)}">Agendar este servicio <span>↗</span></a></div>
    </article>`).join("");
  select.replaceChildren();
  services.forEach((service) => {
    const option = document.createElement("option");
    option.value = service.id;
    option.textContent = `${service.name} · ${durationLabel(service)} · ${money(service.price)}`;
    select.append(option);
  });
  qsa("[data-service]").forEach((link) => link.addEventListener("click", () => {
    select.value = link.dataset.service;
    refreshBooking();
  }));
}

function selectedService() {
  return services.find((service) => service.id === qs("#bookingService")?.value) || null;
}

function selectedBarber() {
  const value = qs("#bookingBarber")?.value;
  return barbers.find((barber) => String(barber.id) === value) || null;
}

function syncBarberAvailability() {
  const select = qs("#bookingBarber");
  const date = qs("#bookingDate")?.value;
  if (!select) return;
  [...select.options].forEach((option) => {
    const barber = barbers.find((item) => String(item.id) === option.value);
    if (!barber) return;
    const blocked = isRestDay(barber, date);
    option.disabled = blocked;
    option.textContent = blocked ? `${barber.name} — descansa ese día` : barber.name;
  });
  if (select.selectedOptions[0]?.disabled) select.value = "";
}

function fillTimePlaceholder(text) {
  const select = qs("#bookingTime");
  if (!select) return;
  select.replaceChildren();
  const option = document.createElement("option");
  option.value = "";
  option.textContent = text;
  select.append(option);
}

function renderSlotOptions(slots) {
  const select = qs("#bookingTime");
  if (!select) return;
  const previous = select.value;
  select.replaceChildren();
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = slots.length ? "Selecciona una hora" : "Sin horarios para esta fecha";
  select.append(placeholder);
  const groups = { Mañana: [], Tarde: [], Noche: [] };
  slots.forEach((hhmm) => groups[dayPart(timeToMinutes(hhmm))].push(hhmm));
  Object.entries(groups).forEach(([label, items]) => {
    if (!items.length) return;
    const group = document.createElement("optgroup");
    group.label = label;
    items.forEach((hhmm) => {
      const option = document.createElement("option");
      option.value = hhmm;
      option.textContent = formatTimeLabel(hhmm);
      group.append(option);
    });
    select.append(group);
  });
  if (previous && [...select.options].some((option) => option.value === previous)) select.value = previous;
}

function updateBookingHint(errorMessage) {
  const hint = qs("#bookingHint");
  if (!hint) return;
  if (errorMessage) {
    hint.textContent = errorMessage;
    hint.classList.add("is-error");
    return;
  }
  hint.classList.remove("is-error");
  const service = selectedService();
  const barber = selectedBarber();
  const date = qs("#bookingDate")?.value;
  const timeSelect = qs("#bookingTime");
  const slots = timeSelect ? [...timeSelect.options].filter((option) => option.value) : [];
  const bits = [];
  if (service && barber && date && !slots.length) bits.push("Ese día no tiene horarios libres. Elige otra fecha.");
  if (service && slots.length) bits.push(`${service.name} dura ${service.durationMinutes ? `${service.durationMinutes} minutos` : durationLabel(service)}. Última hora de inicio: ${formatTimeLabel(slots.at(-1).value)}.`);
  if (barber) bits.push("Al reservar se guarda la cita y se abre el WhatsApp de este barbero. Tú envías el mensaje.");
  if (date && barbers.some((item) => isRestDay(item, date))) bits.push("El día de descanso de un barbero no se puede reservar.");
  hint.textContent = bits.join(" ");
}

async function refreshBooking() {
  syncBarberAvailability();
  const service = selectedService();
  const barber = selectedBarber();
  const date = qs("#bookingDate")?.value;
  if (!service || !barber || !date) {
    fillTimePlaceholder("Selecciona servicio, barbero y fecha");
    updateBookingHint();
    return;
  }
  const token = ++slotToken;
  fillTimePlaceholder("Cargando horarios...");
  try {
    const params = new URLSearchParams({ serviceId: service.id, barberId: String(barber.id), date });
    const data = await api(`/api/slots?${params.toString()}`);
    if (token !== slotToken) return;
    renderSlotOptions(data.slots || []);
    updateBookingHint();
  } catch (error) {
    if (token !== slotToken) return;
    fillTimePlaceholder("Sin horarios");
    updateBookingHint(error.message);
  }
}

function selectBarber(id) {
  const select = qs("#bookingBarber");
  if (!select) return;
  const option = [...select.options].find((item) => item.value === String(id));
  if (!option || option.disabled) {
    updateBookingHint("Ese barbero no atiende el día elegido.");
    notify("Ese barbero no atiende el día elegido.", "error");
    return;
  }
  select.value = String(id);
  refreshBooking();
}

function addTermsBlock(parent, title, body, items) {
  const heading = document.createElement("h3");
  heading.textContent = title;
  parent.append(heading);
  if (body) {
    const paragraph = document.createElement("p");
    paragraph.textContent = body;
    parent.append(paragraph);
  }
  if (!items?.length) return;
  const list = document.createElement("ul");
  items.forEach((item) => {
    const li = document.createElement("li");
    li.textContent = item;
    list.append(li);
  });
  parent.append(list);
}

function renderTerms() {
  const body = qs("#termsBody");
  if (!body) return;
  body.replaceChildren();
  if (depositPercent() == null || !compensationText()) {
    const pending = document.createElement("p");
    pending.className = "terms-pending";
    pending.textContent = "Pendiente de definir: el porcentaje del adelanto y el valor de la remuneración. No se cobra el adelanto hasta publicarlos aquí.";
    body.append(pending);
  }
  addTermsBlock(body, "Horario de atención", `UrbanBarber atiende de ${shop.daysLabel.toLowerCase()}, de ${shop.openLabel} a ${shop.closeLabel}. Los horarios de inicio van cada 15 minutos y el servicio debe terminar a las ${shop.closeLabel} o antes.`);
  addTermsBlock(body, "Duración y valor", "El valor y la duración quedan guardados al reservar, aunque después cambie el catálogo.", services.map((service) => `${service.name}: ${service.durationMinutes || "?"} minutos. ${money(service.price)}.`));
  addTermsBlock(body, "Descanso de los barberos", "Cada barbero descansa un día a la semana. El descanso de Alan Devia se asumió en domingo y esos días no se puede reservar con él hasta confirmarlo. Juan David Espinoza, Edward Martinez y Andres Higuera todavía no tienen un día libre fijo.");
  addTermsBlock(body, "Adelanto para reservar", depositRuleText());
  addTermsBlock(body, "Si no llegas", "Si no llegas a la cita, el adelanto no se devuelve. Esta condición protege el horario y el tiempo del barbero.");
  addTermsBlock(body, "Si llegas a tiempo", "Si llegas a la hora acordada, solo pagas el valor restante del servicio.");
  addTermsBlock(body, "Si el barbero incumple", compensationRuleText());
  addTermsBlock(body, "Reserva y WhatsApp", "La cita se guarda en tu historial como pendiente. Después se abre WhatsApp y tú envías el mensaje. La cita queda confirmada cuando el barbero la confirma. Puedes cancelar solo tu propia visita futura.");
  addTermsBlock(body, "Barberos", "La reserva se dirige al WhatsApp del barbero que elijas.", barbers.map((barber) => `${barber.name} — ${formatPhoneIntl(barber.phone)}. Descanso: ${barber.restShort}.`));
  addTermsBlock(body, "Datos de la cuenta", "Para reservar se usan el nombre y el celular de tu cuenta. Esta página no procesa el pago. Una reseña solo puede publicarla el cliente de una visita ya atendida.");
  const updated = document.createElement("p");
  updated.className = "terms-updated";
  updated.textContent = `Vigentes desde el ${TERMS_UPDATED}.`;
  body.append(updated);
}

function renderGallery(filter = "all") {
  const filters = qs("#galleryFilters");
  const grid = qs("#galleryGrid");
  if (!filters || !grid) return;
  const labels = { all: "Todos", fades: "Fades", beards: "Barbas", color: "Color" };
  filters.innerHTML = Object.entries(labels).map(([key, label]) => `<button class="filter-button${key === filter ? " is-active" : ""}" type="button" data-filter="${key}">${label}</button>`).join("");
  const visible = filter === "all" ? galleryItems : galleryItems.filter((item) => item.category === filter);
  grid.innerHTML = visible.map((item, index) => `<figure class="gallery-tile gallery-tile--${(index % 4) + 1}"><img src="${item.image}" alt="${escapeHtml(item.label)}, imagen provisional" loading="lazy"><figcaption><span>${escapeHtml(item.label)}</span><span>↗</span></figcaption></figure>`).join("");
  qsa("[data-filter]", filters).forEach((button) => button.addEventListener("click", () => renderGallery(button.dataset.filter)));
}

function stars(rating) {
  const wrapper = document.createElement("div");
  wrapper.className = "review-stars";
  wrapper.setAttribute("aria-label", `${rating} de 5 estrellas`);
  for (let value = 1; value <= 5; value += 1) {
    const star = document.createElement("span");
    star.className = value <= rating ? "star is-filled" : "star is-empty";
    star.textContent = value <= rating ? "★" : "☆";
    wrapper.append(star);
  }
  return wrapper;
}

function renderReviews() {
  const list = qs("#reviewList");
  const average = qs("#averageRating");
  const count = qs("#reviewCount");
  const summaryStars = qs("#summaryStars");
  if (!list || !average || !count || !summaryStars) return;
  const reviews = publicReviews.reviews || [];
  average.textContent = publicReviews.count ? Number(publicReviews.average).toFixed(1) : "—";
  count.textContent = publicReviews.count
    ? `${publicReviews.count} reseña${publicReviews.count === 1 ? "" : "s"} publicada${publicReviews.count === 1 ? "" : "s"}`
    : "Aún no hay reseñas";
  summaryStars.replaceChildren(stars(publicReviews.count ? Math.round(publicReviews.average) : 0));
  list.replaceChildren();
  if (!reviews.length) {
    const empty = document.createElement("div");
    empty.className = "reviews-empty";
    const mark = document.createElement("div");
    mark.className = "reviews-empty__mark";
    mark.textContent = "☆";
    const title = document.createElement("h3");
    title.textContent = "Tu historia puede ser la primera.";
    const copy = document.createElement("p");
    copy.textContent = "Este espacio se llena solo con visitas reales ya atendidas. No mostramos testimonios de muestra.";
    empty.append(mark, title, copy);
    list.append(empty);
    return;
  }
  reviews.forEach((review) => {
    const card = document.createElement("article");
    card.className = "review-card";
    const top = document.createElement("div");
    top.className = "review-card__top";
    const initial = document.createElement("span");
    initial.className = "review-initial";
    initial.textContent = review.clientName.trim().charAt(0).toUpperCase();
    const identity = document.createElement("div");
    const name = document.createElement("strong");
    name.textContent = review.clientName;
    const barber = document.createElement("span");
    barber.textContent = review.barberName;
    identity.append(name, barber);
    top.append(initial, identity, stars(Number(review.rating)));
    const text = document.createElement("p");
    text.textContent = `“${review.comment}”`;
    card.append(top, text);
    list.append(card);
  });
}

function closeMobileNav() {
  const navigation = qs("#mobileNavigation");
  const trigger = qs("#menuTrigger");
  navigation?.classList.remove("is-visible");
  trigger?.setAttribute("aria-expanded", "false");
  if (trigger) trigger.textContent = "☰";
  document.body.classList.remove("nav-is-open");
}

function setupMenu() {
  const trigger = qs("#menuTrigger");
  const navigation = qs("#mobileNavigation");
  if (!trigger || !navigation) return;
  trigger.addEventListener("click", () => {
    const open = !navigation.classList.contains("is-visible");
    navigation.classList.toggle("is-visible", open);
    trigger.setAttribute("aria-expanded", String(open));
    trigger.textContent = open ? "×" : "☰";
    document.body.classList.toggle("nav-is-open", open);
  });
  qsa("a, button", navigation).forEach((item) => item.addEventListener("click", closeMobileNav));
  document.addEventListener("keydown", (event) => { if (event.key === "Escape") closeMobileNav(); });
}

function setupDateBounds() {
  const date = qs("#bookingDate");
  if (!date) return;
  const today = bogotaDate();
  date.min = today;
  date.max = addDays(today, shop.horizonDays || 60);
  if (!date.value || date.value < today) date.value = today;
}

function setupBooking() {
  const form = qs("#bookingForm");
  if (!form) return;
  setupDateBounds();
  form.addEventListener("change", (event) => {
    if (event.target === qs("#bookingTerms")) return;
    refreshBooking();
  });
  form.addEventListener("submit", submitBooking);
}

async function submitBooking(event) {
  event.preventDefault();
  if (!currentUser) {
    openLogin("login");
    notify("Entra con tu cuenta para reservar.", "error");
    return;
  }
  if (currentUser.local || !serverOnline) {
    openLogin("login");
    notify("Esta sesión está solo en el navegador. Conecta el servidor para guardar la reserva.", "error");
    return;
  }
  if (currentUser.mustChangePassword) {
    openPasswordModal(true);
    return;
  }
  if (currentUser.role !== "client") {
    notify("Solo una cuenta de cliente puede reservar.", "error");
    return;
  }
  if (!currentUser.phone) {
    notify("Agrega un celular en Cuenta antes de reservar.", "error");
    qs("#account")?.scrollIntoView({ behavior: "smooth" });
    return;
  }
  const terms = qs("#bookingTerms");
  if (!terms?.checked) {
    notify("Acepta los términos para reservar.", "error");
    return;
  }
  const service = selectedService();
  const barber = selectedBarber();
  const date = qs("#bookingDate")?.value;
  const time = qs("#bookingTime")?.value;
  if (!service || !barber || !date || !time) {
    notify("Elige servicio, barbero, fecha y una hora libre.", "error");
    return;
  }
  const button = event.submitter;
  if (button) button.disabled = true;
  try {
    const data = await api("/api/appointments", {
      method: "POST",
      body: JSON.stringify({
        serviceId: service.id,
        barberId: Number(barber.id),
        date,
        time,
        acceptedTerms: true,
      }),
    });
    if (!isWhatsapp(data.whatsappUrl)) throw new Error("La reserva se guardó, pero el enlace de WhatsApp no es válido.");
    openExternal(data.whatsappUrl);
    terms.checked = false;
    notify(`Reserva nº ${data.appointment.id} guardada. Envía el mensaje para que le llegue a ${barber.name}.`, "success", { href: data.whatsappUrl, label: "Abrir WhatsApp" });
    await refreshBooking();
    await renderAccount();
  } catch (error) {
    notify(error.message, "error");
    await refreshBooking();
  } finally {
    if (button) button.disabled = false;
  }
}

function syncModalLock() {
  const open = qsa(".login-modal").some((modal) => !modal.hidden);
  document.body.classList.toggle("modal-is-open", open);
}

function openModal(modal) {
  if (!modal) return;
  modal.hidden = false;
  modal.setAttribute("aria-hidden", "false");
  syncModalLock();
  requestAnimationFrame(() => {
    requestAnimationFrame(() => modal.classList.add("is-visible"));
  });
}

function closeModal(modal) {
  if (!modal || modal.hidden) return;
  modal.classList.remove("is-visible");
  modal.setAttribute("aria-hidden", "true");
  const dialog = qs(".login-modal__dialog", modal);
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    modal.hidden = true;
    syncModalLock();
  };
  dialog?.addEventListener("transitionend", finish, { once: true });
  window.setTimeout(finish, 560);
}

function showAuth(mode) {
  const login = mode !== "register";
  const loginForm = qs("#loginForm");
  const registerForm = qs("#registerForm");
  if (loginForm) loginForm.hidden = !login;
  if (registerForm) registerForm.hidden = login;
  qs("#authTabLogin")?.classList.toggle("is-active", login);
  qs("#authTabRegister")?.classList.toggle("is-active", !login);
  qs("#authTabLogin")?.setAttribute("aria-selected", String(login));
  qs("#authTabRegister")?.setAttribute("aria-selected", String(!login));
  const title = qs("#loginTitle");
  if (title) title.innerHTML = login ? "Tu cuenta,<br><span>tu historial.</span>" : "Crea tu<br><span>cuenta.</span>";
}

function openLogin(mode = "login") {
  showAuth(mode);
  renderServerStatus();
  openModal(qs("#loginModal"));
  window.setTimeout(() => {
    mountGoogleButton();
    qs(mode === "register" ? "#registerName" : "#loginEmail")?.focus();
  }, 60);
}

function closeLogin() {
  closeModal(qs("#loginModal"));
}

function openPasswordModal(forced) {
  passwordForced = Boolean(forced || currentUser?.mustChangePassword);
  const closeButton = qs("#passwordClose");
  if (closeButton) closeButton.hidden = passwordForced;
  const intro = qs("#passwordIntro");
  if (intro) {
    intro.textContent = passwordForced
      ? "Antes de continuar debes reemplazar la clave temporal. No se vuelve a mostrar."
      : "Usa al menos 12 caracteres y una clave distinta a la actual.";
  }
  openModal(qs("#passwordModal"));
  window.setTimeout(() => qs("#currentPassword")?.focus(), 30);
}

function closePasswordModal() {
  if (passwordForced) return;
  closeModal(qs("#passwordModal"));
}

function isGoogleEmail(email) {
  const value = String(email || "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) || value.length > 254) return false;
  const domain = value.split("@")[1];
  return domain === "gmail.com" || domain === "googlemail.com";
}

function nameFromEmail(email) {
  const local = String(email).split("@")[0].replace(/[._-]+/g, " ").replace(/[0-9]/g, "").trim();
  if (local.length < 2) return "Cliente";
  return local.replace(/(^|\s)\S/g, (chunk) => chunk.toUpperCase());
}

function readJsonStore(key) {
  try {
    return JSON.parse(localStorage.getItem(key) || "null");
  } catch {
    return null;
  }
}

function localAccounts() {
  const stored = readJsonStore(LOCAL_ACCOUNTS);
  return Array.isArray(stored) ? stored : [];
}

function saveLocalAccounts(accounts) {
  localStorage.setItem(LOCAL_ACCOUNTS, JSON.stringify(accounts.slice(0, 20)));
}

function clearLocalSession() {
  sessionStorage.removeItem(LOCAL_SESSION);
}

function writeLocalSession(user) {
  sessionStorage.setItem(LOCAL_SESSION, JSON.stringify({
    name: user.name,
    email: user.email,
    phone: user.phone || "",
    provider: user.provider === "google" ? "google" : "password",
  }));
}

function readLocalSession() {
  try {
    const data = JSON.parse(sessionStorage.getItem(LOCAL_SESSION) || "null");
    if (!data || typeof data.email !== "string" || !data.email.includes("@")) return null;
    return {
      id: 0,
      name: String(data.name || "Cliente").slice(0, 70),
      email: String(data.email).slice(0, 254).toLowerCase(),
      phone: String(data.phone || ""),
      role: "client",
      local: true,
      provider: data.provider === "google" ? "google" : "password",
      mustChangePassword: false,
      passwordLogin: data.provider !== "google",
      google: data.provider === "google",
    };
  } catch {
    return null;
  }
}

function restoreLocalSession() {
  if (serverOnline) return;
  const local = readLocalSession();
  if (local) currentUser = local;
}

function startLocalSession(user) {
  const session = {
    id: 0,
    name: String(user.name || "Cliente").slice(0, 70),
    email: String(user.email).trim().toLowerCase(),
    phone: String(user.phone || ""),
    role: "client",
    local: true,
    provider: user.provider === "google" ? "google" : "password",
    mustChangePassword: false,
    passwordLogin: user.provider !== "google",
    google: user.provider === "google",
  };
  currentUser = session;
  writeLocalSession(session);
  const accounts = localAccounts().filter((item) => item.email !== session.email);
  const previous = localAccounts().find((item) => item.email === session.email) || {};
  accounts.unshift({
    email: session.email,
    name: session.name,
    phone: session.phone,
    provider: session.provider,
    salt: previous.salt || "",
    hash: previous.hash || "",
  });
  saveLocalAccounts(accounts);
  updateNavAuth();
  renderBookingIdentity();
}

function updateLocalAccount(user) {
  const accounts = localAccounts();
  const found = accounts.find((item) => item.email === user.email);
  if (!found) return;
  found.name = user.name;
  found.phone = user.phone || "";
  saveLocalAccounts(accounts);
  writeLocalSession(user);
}

async function digestPassword(password, salt) {
  if (!crypto.subtle) throw new Error("Este navegador no puede guardar la clave de forma local.");
  const encoded = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", encoded.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({
    name: "PBKDF2",
    salt: encoded.encode(salt),
    iterations: 80000,
    hash: "SHA-256",
  }, key, 256);
  return [...new Uint8Array(bits)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function randomSalt() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function loginLocal(email, password) {
  const account = localAccounts().find((item) => item.email === email && item.hash && item.salt);
  if (!account) return null;
  const hash = await digestPassword(password, account.salt);
  if (hash !== account.hash) return null;
  return account;
}

function renderServerStatus() {
  const node = qs("#serverStatus");
  if (!node) return;
  if (serverOnline) {
    node.hidden = true;
    node.textContent = "";
    return;
  }
  node.hidden = false;
  node.textContent = "La base de datos no responde. Entra con tu correo de Google: la sesión queda en este navegador hasta que el servidor conecte.";
}

function showGoogleEmailForm(message) {
  const form = qs("#googleEmailForm");
  const note = qs("#googleEmailNote");
  if (form) form.hidden = false;
  if (note && message) note.textContent = message;
  window.setTimeout(() => qs("#googleEmail")?.focus(), 30);
}

function decodeJwtPayload(token) {
  try {
    const part = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const json = decodeURIComponent(atob(part).split("").map((char) => `%${char.charCodeAt(0).toString(16).padStart(2, "0")}`).join(""));
    return JSON.parse(json);
  } catch {
    return null;
  }
}

async function onGoogleCredential(response) {
  const credential = response?.credential;
  if (!credential) {
    notify("Google no entregó el acceso.", "error");
    return;
  }
  if (!serverOnline) {
    const profile = decodeJwtPayload(credential);
    const email = String(profile?.email || "").toLowerCase();
    if (!email) {
      notify("No se pudo leer el correo de Google.", "error");
      return;
    }
    startLocalSession({ name: profile.name || nameFromEmail(email), email, phone: "", provider: "google" });
    closeLogin();
    notify("Sesión local con el correo de Google. El servidor no está conectado, así que no se guardó en la base de datos.");
    await renderAccount();
    return;
  }
  try {
    await api("/api/auth/google", { method: "POST", body: JSON.stringify({ credential }) });
    clearLocalSession();
    closeLogin();
    notify("Sesión iniciada con Google.");
    await afterAuth();
  } catch (error) {
    notify(error.message, "error");
  }
}

function mountGoogleButton() {
  const frame = qs("#googleFrame");
  const slot = qs("#googleButtonSlot");
  const custom = qs("#googleLogin");
  if (!googleClientId || !window.google?.accounts?.id || !slot) {
    if (frame) frame.hidden = true;
    if (custom) custom.hidden = false;
    return;
  }
  google.accounts.id.initialize({
    client_id: googleClientId,
    callback: onGoogleCredential,
    auto_select: false,
    cancel_on_tap_outside: true,
  });
  const width = Math.max(240, Math.min(360, (qs("#loginModal .login-modal__dialog")?.clientWidth || 360) - 56));
  slot.replaceChildren();
  google.accounts.id.renderButton(slot, {
    type: "standard",
    theme: "filled_black",
    size: "large",
    text: "continue_with",
    shape: "rectangular",
    width,
    locale: "es",
  });
  if (frame) frame.hidden = false;
  if (custom) custom.hidden = true;
}

async function loadGoogleConfig() {
  if (!serverOnline) return;
  try {
    const data = await api("/api/public/config");
    googleClientId = String(data.googleClientId || "").trim();
  } catch {
    googleClientId = "";
  }
  if (!googleClientId) return;
  await new Promise((resolve) => {
    if (window.google?.accounts?.id) {
      resolve();
      return;
    }
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client?hl=es";
    script.async = true;
    script.referrerPolicy = "strict-origin-when-cross-origin";
    script.onload = () => resolve();
    script.onerror = () => resolve();
    document.head.appendChild(script);
  });
}

function setupLogin() {
  const modal = qs("#loginModal");
  if (!modal) return;
  [qs("#loginTrigger"), qs("#mobileLoginTrigger")].filter(Boolean).forEach((button) => {
    button.addEventListener("click", (event) => {
      event.preventDefault();
      closeMobileNav();
      if (currentUser?.mustChangePassword) {
        openPasswordModal(true);
        return;
      }
      if (currentUser) {
        qs("#account")?.scrollIntoView({ behavior: "smooth" });
        return;
      }
      openLogin("login");
    });
  });
  qs("#loginClose")?.addEventListener("click", closeLogin);
  qs("[data-login-close]", modal)?.addEventListener("click", closeLogin);
  qs("#authTabLogin")?.addEventListener("click", () => showAuth("login"));
  qs("#authTabRegister")?.addEventListener("click", () => showAuth("register"));
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !modal.hidden && qs("#termsModal")?.hidden && qs("#passwordModal")?.hidden) closeLogin();
  });
  qs("#loginForm")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = event.submitter;
    if (button) button.disabled = true;
    try {
      const email = qs("#loginEmail").value.trim().toLowerCase();
      const password = qs("#loginPassword").value;
      try {
        await api("/api/auth/login", {
          method: "POST",
          body: JSON.stringify({ email, password }),
        });
        clearLocalSession();
        qs("#loginForm").reset();
        closeLogin();
        notify("Sesión iniciada.");
        await afterAuth();
      } catch (error) {
        if (!serverOnline) {
          const account = await loginLocal(email, password);
          if (account) {
            startLocalSession(account);
            qs("#loginForm").reset();
            closeLogin();
            notify("Sesión local. La base de datos no está conectada, así que el historial no se guarda todavía.");
            await renderAccount();
          } else {
            notify("No hay conexión con el servidor ni una cuenta local con esa clave. Crea la cuenta o entra con tu correo de Google.", "error");
          }
        } else {
          notify(error.message, "error");
        }
      }
    } catch (error) {
      notify(error.message, "error");
    } finally {
      if (button) button.disabled = false;
    }
  });
  const phone = qs("#registerPhone");
  phone?.addEventListener("blur", () => {
    const normalized = normalizePhone(phone.value);
    if (normalized) phone.value = formatPhone(normalized);
  });
  qs("#registerForm")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const name = qs("#registerName").value.trim();
    const normalized = normalizePhone(qs("#registerPhone").value);
    if (name.length < 2 || !normalized) {
      notify("Escribe tu nombre y un celular colombiano de 10 dígitos.", "error");
      return;
    }
    const email = qs("#registerEmail").value.trim().toLowerCase();
    const password = qs("#registerPassword").value;
    const button = event.submitter;
    if (button) button.disabled = true;
    try {
      await api("/api/auth/register", {
        method: "POST",
        body: JSON.stringify({ name, email, phone: normalized, password }),
      });
      clearLocalSession();
      qs("#registerForm").reset();
      closeLogin();
      notify("Cuenta creada. Ya puedes reservar.");
      await afterAuth();
    } catch (error) {
      if (!serverOnline) {
        try {
          if (localAccounts().some((item) => item.email === email && item.hash)) {
            notify("Ese correo ya tiene una cuenta en este navegador.", "error");
          } else {
            const salt = randomSalt();
            const hash = await digestPassword(password, salt);
            const accounts = localAccounts().filter((item) => item.email !== email);
            accounts.unshift({ email, name, phone: normalized, provider: "password", salt, hash });
            saveLocalAccounts(accounts);
            startLocalSession({ name, email, phone: normalized, provider: "password" });
            qs("#registerForm").reset();
            closeLogin();
            notify("Cuenta local creada. El servidor no está conectado, así que todavía no se guarda en la base de datos.");
            await renderAccount();
          }
        } catch (localError) {
          notify(localError.message, "error");
        }
      } else {
        notify(error.message, "error");
      }
    } finally {
      if (button) button.disabled = false;
    }
  });
  qs("#googleLogin")?.addEventListener("click", () => {
    if (googleClientId && window.google?.accounts?.id) {
      mountGoogleButton();
      window.google.accounts.id.prompt();
      return;
    }
    const note = serverOnline
      ? "El servidor está conectado, pero Google aún no tiene ID de cliente. Escribe tu Gmail y te llevo a crear la cuenta con clave."
      : "Escribe tu correo @gmail.com. Esta sesión queda solo en este navegador hasta que la base de datos responda.";
    showGoogleEmailForm(note);
  });
  qs("#googleEmailForm")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const email = qs("#googleEmail").value.trim().toLowerCase();
    if (!isGoogleEmail(email)) {
      notify("Usa un correo @gmail.com.", "error");
      return;
    }
    const name = nameFromEmail(email);
    if (serverOnline && googleClientId && window.google?.accounts?.id) {
      notify("Usa el botón de Google para confirmar ese correo.", "error");
      mountGoogleButton();
      return;
    }
    if (serverOnline) {
      const registerEmail = qs("#registerEmail");
      const registerName = qs("#registerName");
      if (registerEmail) registerEmail.value = email;
      if (registerName) registerName.value = name;
      showAuth("register");
      notify("Falta confirmar el correo con Google. Crea la cuenta con ese Gmail y una clave: el servidor sí está conectado.");
      window.setTimeout(() => qs("#registerPhone")?.focus(), 30);
      return;
    }
    startLocalSession({ name, email, phone: "", provider: "google" });
    qs("#googleEmailForm").reset();
    closeLogin();
    notify("Sesión local con tu correo de Google. No está confirmada por Google ni guardada en el servidor.");
    await renderAccount();
  });
}

function setupPassword() {
  qs("#passwordClose")?.addEventListener("click", closePasswordModal);
  qs("#passwordBackdrop")?.addEventListener("click", () => { if (!passwordForced) closePasswordModal(); });
  qs("#passwordLogout")?.addEventListener("click", logout);
  qs("#passwordForm")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const next = qs("#newPassword").value;
    if (next !== qs("#confirmPassword").value) {
      notify("La nueva clave no coincide.", "error");
      return;
    }
    const button = event.submitter;
    if (button) button.disabled = true;
    try {
      await api("/api/auth/password", {
        method: "POST",
        body: JSON.stringify({ currentPassword: qs("#currentPassword").value, newPassword: next }),
      });
      qs("#passwordForm").reset();
      passwordForced = false;
      closeModal(qs("#passwordModal"));
      notify("Clave actualizada.");
      await afterAuth();
    } catch (error) {
      notify(error.message, "error");
    } finally {
      if (button) button.disabled = false;
    }
  });
}

function setupTerms() {
  const modal = qs("#termsModal");
  const dialog = qs(".terms-dialog");
  if (!modal) return;
  const close = () => {
    closeModal(modal);
    if (termsTrigger && document.contains(termsTrigger)) termsTrigger.focus();
  };
  const open = () => {
    closeMobileNav();
    openModal(modal);
    window.setTimeout(() => dialog?.focus(), 30);
  };
  let termsTrigger = null;
  const openFrom = (trigger) => {
    termsTrigger = trigger;
    open();
  };
  document.addEventListener("click", (event) => {
    const trigger = event.target.closest("[data-terms-open]");
    if (!trigger) return;
    event.preventDefault();
    openFrom(trigger);
  });
  qs("#termsClose")?.addEventListener("click", close);
  qs("#termsDone")?.addEventListener("click", close);
  qs("[data-terms-close]", modal)?.addEventListener("click", close);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !modal.hidden) close();
  });
  if (location.hash === "#terms" || location.hash === "#terminos") open();
}

function cardShell(title) {
  const card = document.createElement("article");
  card.className = "account-card";
  if (title) {
    const heading = document.createElement("h3");
    heading.textContent = title;
    card.append(heading);
  }
  return card;
}

function actionButton(label, onClick, accent = false) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = accent ? "button button--accent" : "button button--ghost";
  button.textContent = label;
  button.addEventListener("click", onClick);
  return button;
}

function loggedOutCard() {
  const card = cardShell("Todavía no has entrado");
  const copy = document.createElement("p");
  copy.textContent = "Crea una cuenta o entra para reservar y ver tu historial de visitas. Un barbero ve su agenda. Administración ve todo el local.";
  const actions = document.createElement("div");
  actions.className = "account-actions";
  actions.append(
    actionButton("Iniciar sesión", () => openLogin("login"), true),
    actionButton("Crear cuenta", () => openLogin("register")),
  );
  card.append(copy, actions);
  return card;
}

function phoneForm() {
  const form = document.createElement("form");
  form.className = "account-inline";
  const name = document.createElement("input");
  name.value = currentUser.name;
  name.maxLength = 70;
  name.required = true;
  name.setAttribute("aria-label", "Nombre");
  const phone = document.createElement("input");
  phone.value = formatPhone(currentUser.phone);
  phone.inputMode = "tel";
  phone.maxLength = 20;
  phone.required = true;
  phone.setAttribute("aria-label", "Celular");
  const button = document.createElement("button");
  button.className = "button button--accent";
  button.type = "submit";
  button.textContent = "Guardar contacto";
  form.append(name, phone, button);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const normalized = normalizePhone(phone.value);
    if (name.value.trim().length < 2 || !normalized) {
      notify("Revisa el nombre y el celular.", "error");
      return;
    }
    button.disabled = true;
    try {
      if (currentUser.local) {
        currentUser.name = name.value.trim();
        currentUser.phone = normalized;
        updateLocalAccount(currentUser);
        notify("Contacto guardado en este navegador.");
        renderBookingIdentity();
        await renderAccount();
        return;
      }
      await api("/api/me/profile", {
        method: "PATCH",
        body: JSON.stringify({ name: name.value.trim(), phone: normalized }),
      });
      notify("Contacto actualizado.");
      renderBookingIdentity();
      await renderAccount();
    } catch (error) {
      notify(error.message, "error");
    } finally {
      button.disabled = false;
    }
  });
  return form;
}

function profileCard() {
  const card = cardShell(currentUser.name);
  const meta = document.createElement("p");
  meta.textContent = currentUser.local
    ? `Sesión local · ${currentUser.email}`
    : `${roleLabel(currentUser.role)} · ${currentUser.email}`;
  card.append(meta);
  if (currentUser.local) {
    const note = document.createElement("p");
    note.textContent = currentUser.provider === "google"
      ? "Entraste con un correo de Google en este navegador. Google y el servidor no confirmaron la sesión, así que el historial todavía no se guarda."
      : "Esta sesión vive solo en este navegador. El historial se guarda cuando la base de datos esté conectada.";
    card.append(note);
  }
  if (currentUser.role === "client") card.append(phoneForm());
  const actions = document.createElement("div");
  actions.className = "account-actions";
  if (!currentUser.local && currentUser.passwordLogin !== false) {
    actions.append(actionButton("Cambiar clave", () => openPasswordModal(false)));
  }
  actions.append(actionButton("Salir", logout));
  card.append(actions);
  return card;
}

function visitCard(visit, mode) {
  const card = document.createElement("article");
  card.className = "visit-card";
  const { date, time } = { date: visit.startAt.slice(0, 10), time: visit.startAt.slice(11, 16) };
  const title = document.createElement("h3");
  title.textContent = `${formatDateLabel(date)} · ${formatTimeLabel(time)}`;
  const status = document.createElement("span");
  status.className = `status-pill status-pill--${visit.status}`;
  status.textContent = STATUS_LABELS[visit.status] || visit.status;
  const top = document.createElement("div");
  top.className = "visit-card__top";
  top.append(title, status);
  const detail = document.createElement("p");
  const who = mode === "client" ? visit.barberName : visit.clientName;
  detail.textContent = `${visit.serviceName} · ${visit.durationMinutes} min · ${money(visit.price)} · ${who}`;
  card.append(top, detail);
  if (visit.clientPhone && mode !== "client") {
    const phone = document.createElement("p");
    phone.textContent = `Celular: ${visit.clientPhone}`;
    card.append(phone);
  }
  const actions = document.createElement("div");
  actions.className = "account-actions";
  const future = visit.startAt > bogotaStamp();
  const active = visit.status === "pending" || visit.status === "confirmed";
  if (mode === "client" && active && future) {
    actions.append(actionButton("Cancelar mi visita", () => changeOwnVisit(visit.id, "cancel")));
  }
  if (mode === "client" && visit.status === "completed" && !visit.reviewRating) {
    card.append(reviewComposer(visit));
  }
  if (mode === "worker" || mode === "admin") {
    const endpoint = mode === "worker"
      ? `/api/worker/appointments/${visit.id}/status`
      : `/api/admin/appointments/${visit.id}/status`;
    if (active && visit.status === "pending") actions.append(actionButton("Confirmar", () => changeStatus(endpoint, "confirmed"), true));
    if (active && !future) {
      actions.append(actionButton("Atendida", () => changeStatus(endpoint, "completed"), true));
      actions.append(actionButton("No llegó", () => changeStatus(endpoint, "no_show")));
    }
    if (active) actions.append(actionButton("Cancelar", () => changeStatus(endpoint, "cancelled_barber")));
    if (mode === "admin" && (visit.status === "completed" || visit.status === "no_show")) {
      actions.append(actionButton("Corregir a confirmada", () => changeStatus(endpoint, "confirmed", true)));
    }
  }
  if (actions.childElementCount) card.append(actions);
  return card;
}

function reviewComposer(visit) {
  const form = document.createElement("form");
  form.className = "inline-review";
  const label = document.createElement("span");
  label.textContent = "Reseña de esta visita";
  const rating = document.createElement("select");
  rating.required = true;
  rating.setAttribute("aria-label", "Calificación");
  const empty = document.createElement("option");
  empty.value = "";
  empty.textContent = "Calificación";
  rating.append(empty);
  for (let value = 5; value >= 1; value -= 1) {
    const option = document.createElement("option");
    option.value = String(value);
    option.textContent = `${value} estrella${value === 1 ? "" : "s"}`;
    rating.append(option);
  }
  const comment = document.createElement("textarea");
  comment.required = true;
  comment.minLength = 8;
  comment.maxLength = 500;
  comment.rows = 3;
  comment.placeholder = "Cuéntanos cómo fue, mínimo 8 caracteres.";
  const button = document.createElement("button");
  button.className = "button button--accent";
  button.type = "submit";
  button.textContent = "Publicar reseña";
  form.append(label, rating, comment, button);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    button.disabled = true;
    try {
      await api(`/api/me/visits/${visit.id}/review`, {
        method: "POST",
        body: JSON.stringify({ rating: Number(rating.value), comment: comment.value.trim() }),
      });
      notify("Reseña publicada.");
      await loadReviews();
      await renderAccount();
    } catch (error) {
      notify(error.message, "error");
      button.disabled = false;
    }
  });
  return form;
}

async function changeOwnVisit(id) {
  if (!window.confirm("¿Cancelar esta visita? No se puede deshacer.")) return;
  try {
    await api(`/api/me/visits/${id}/cancel`, { method: "POST", body: "{}" });
    notify("Visita cancelada.");
    await refreshBooking();
    await renderAccount();
  } catch (error) {
    notify(error.message, "error");
  }
}

async function changeStatus(endpoint, status, correction = false) {
  try {
    await api(endpoint, { method: "POST", body: JSON.stringify({ status, correction }) });
    notify("Estado actualizado.");
    await refreshBooking();
    await renderAccount();
  } catch (error) {
    notify(error.message, "error");
  }
}

function visitList(visits, mode, emptyText) {
  const wrap = document.createElement("div");
  wrap.className = "visit-list";
  if (!visits.length) {
    const empty = document.createElement("p");
    empty.className = "account-empty";
    empty.textContent = emptyText;
    wrap.append(empty);
    return wrap;
  }
  visits.forEach((visit) => wrap.append(visitCard(visit, mode)));
  return wrap;
}

async function renderClient(panel, token) {
  const lead = qs("#accountLead");
  if (lead) lead.textContent = "Aquí están tus visitas. Puedes cancelar una futura y reseñar una ya atendida.";
  const data = await api("/api/me/visits");
  if (token !== accountToken) return;
  const card = cardShell("Mis visitas");
  card.append(visitList(data.visits, "client", "Todavía no tienes visitas guardadas."));
  panel.append(card);
}

async function renderWorker(panel, token) {
  const lead = qs("#accountLead");
  if (lead) lead.textContent = "Ves solo tu silla. No puedes cambiar precios, usuarios ni las citas de otro barbero.";
  const [agenda, history] = await Promise.all([
    api("/api/worker/agenda"),
    api("/api/worker/history"),
  ]);
  if (token !== accountToken) return;
  const open = cardShell("Mi agenda");
  open.append(visitList(agenda.visits, "worker", "No tienes citas pendientes."));
  const past = cardShell("Mi historial");
  past.append(visitList(history.visits, "worker", "Todavía no hay visitas cerradas."));
  panel.append(open, past);
}

function labeledInput(label, input) {
  const wrap = document.createElement("label");
  wrap.textContent = label;
  wrap.append(input);
  return wrap;
}

function textInput(value, label) {
  const input = document.createElement("input");
  input.value = value ?? "";
  input.maxLength = 80;
  input.setAttribute("aria-label", label);
  return input;
}

async function renderAdmin(panel, token) {
  const lead = qs("#accountLead");
  if (lead) lead.textContent = "Puedes ver todas las visitas, crear barberos y corregir el catálogo. El historial no se borra.";
  const [catalog, users, visits, audit] = await Promise.all([
    api("/api/admin/catalog"),
    api("/api/admin/users"),
    api("/api/admin/visits"),
    api("/api/admin/audit"),
  ]);
  if (token !== accountToken) return;
  const tabs = document.createElement("div");
  tabs.className = "account-tabs";
  const host = document.createElement("div");
  const pages = {
    visits: () => {
      const card = cardShell("Todas las visitas");
      card.append(visitList(visits.visits, "admin", "Todavía no hay visitas."));
      return card;
    },
    workers: () => workerAdmin(catalog.barbers, users.users),
    barbers: () => barberAdmin(catalog.barbers),
    services: () => serviceAdmin(catalog.services),
    settings: () => settingsAdmin(catalog),
    audit: () => auditAdmin(audit.events),
  };
  const labels = [
    ["visits", "Visitas"],
    ["workers", "Trabajadores"],
    ["barbers", "Barberos"],
    ["services", "Servicios"],
    ["settings", "Ajustes"],
    ["audit", "Auditoría"],
  ];
  const show = (key) => {
    host.replaceChildren(pages[key]());
    qsa("button", tabs).forEach((button) => button.classList.toggle("is-active", button.dataset.tab === key));
  };
  labels.forEach(([key, label]) => {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.tab = key;
    button.textContent = label;
    button.addEventListener("click", () => show(key));
    tabs.append(button);
  });
  if (oneTimePassword) panel.append(secretNotice());
  panel.append(tabs, host);
  show("visits");
}

function secretNotice() {
  const box = document.createElement("div");
  box.className = "secret-box";
  const text = document.createElement("p");
  text.textContent = `Clave temporal, cópiala ahora: ${oneTimePassword}`;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "button button--ghost";
  button.textContent = "Ya la copié";
  button.addEventListener("click", () => {
    oneTimePassword = "";
    box.remove();
  });
  box.append(text, button);
  return box;
}

function workerAdmin(barberRows, users) {
  const card = cardShell("Cuentas de barbero");
  const copy = document.createElement("p");
  copy.textContent = "La clave temporal se muestra una sola vez. El barbero debe cambiarla al entrar.";
  const form = document.createElement("form");
  form.className = "admin-form";
  const name = textInput("", "Nombre del trabajador");
  name.required = true;
  name.placeholder = "Nombre";
  const email = document.createElement("input");
  email.type = "email";
  email.required = true;
  email.placeholder = "correo@ejemplo.com";
  email.setAttribute("aria-label", "Correo del trabajador");
  const barber = document.createElement("select");
  barber.required = true;
  const empty = document.createElement("option");
  empty.value = "";
  empty.textContent = "Silla";
  barber.append(empty);
  barberRows.forEach((item) => {
    const option = document.createElement("option");
    option.value = String(item.id);
    option.textContent = item.name;
    barber.append(option);
  });
  const button = document.createElement("button");
  button.className = "button button--accent";
  button.type = "submit";
  button.textContent = "Crear trabajador";
  form.append(labeledInput("Nombre", name), labeledInput("Correo", email), labeledInput("Silla", barber), button);
  const secret = document.createElement("p");
  secret.className = "secret-box";
  secret.hidden = true;
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    button.disabled = true;
    try {
      const data = await api("/api/admin/workers", {
        method: "POST",
        body: JSON.stringify({ name: name.value.trim(), email: email.value.trim(), barberId: Number(barber.value) }),
      });
      oneTimePassword = data.temporaryPassword;
      form.reset();
      notify("Trabajador creado. Copia la clave temporal antes de salir de esta pantalla.");
      await renderAccount();
    } catch (error) {
      notify(error.message, "error");
    } finally {
      button.disabled = false;
    }
  });
  const list = document.createElement("div");
  list.className = "visit-list";
  users.forEach((user) => {
    const row = document.createElement("article");
    row.className = "visit-card";
    const title = document.createElement("h3");
    title.textContent = user.name;
    const meta = document.createElement("p");
    meta.textContent = `${user.email} · ${roleLabel(user.role)} · ${user.active ? "Activa" : "Inactiva"}`;
    row.append(title, meta);
    if (user.role !== "admin" || user.id !== currentUser.id) {
      const actions = document.createElement("div");
      actions.className = "account-actions";
      actions.append(actionButton(user.active ? "Desactivar" : "Activar", () => toggleUser(user)));
      row.append(actions);
    }
    list.append(row);
  });
  card.append(copy, form, secret, list);
  return card;
}

async function toggleUser(user) {
  const next = !user.active;
  const verb = next ? "activar" : "desactivar";
  if (!window.confirm(`¿Confirmas ${verb} la cuenta de ${user.name}?`)) return;
  try {
    await api(`/api/admin/users/${user.id}`, { method: "PATCH", body: JSON.stringify({ active: next }) });
    notify("Cuenta actualizada.");
    await renderAccount();
  } catch (error) {
    notify(error.message, "error");
  }
}

function barberAdmin(rows) {
  const wrap = document.createElement("div");
  wrap.className = "admin-stack";
  rows.forEach((barber) => {
    const card = cardShell(barber.name);
    const form = document.createElement("form");
    form.className = "admin-form";
    const phone = textInput(formatPhone(barber.phone), "Celular");
    phone.required = true;
    const rest = document.createElement("select");
    const none = document.createElement("option");
    none.value = "";
    none.textContent = "Sin día fijo";
    rest.append(none);
    WEEKDAYS.forEach((day, index) => {
      const option = document.createElement("option");
      option.value = String(index);
      option.textContent = day.charAt(0).toUpperCase() + day.slice(1);
      rest.append(option);
    });
    rest.value = barber.rest_day == null ? "" : String(barber.rest_day);
    const active = document.createElement("input");
    active.type = "checkbox";
    active.checked = Boolean(barber.active);
    const button = document.createElement("button");
    button.className = "button button--accent";
    button.type = "submit";
    button.textContent = "Guardar barbero";
    form.append(labeledInput("Celular", phone), labeledInput("Día de descanso", rest), labeledInput("Activo", active), button);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const normalized = normalizePhone(phone.value);
      if (!normalized) {
        notify("El celular del barbero no es válido.", "error");
        return;
      }
      button.disabled = true;
      try {
        await api(`/api/admin/barbers/${barber.id}`, {
          method: "PATCH",
          body: JSON.stringify({
            phone: normalized,
            restDay: rest.value === "" ? null : Number(rest.value),
            active: active.checked,
          }),
        });
        notify("Barbero actualizado.");
        await loadCatalog();
        await renderAccount();
      } catch (error) {
        notify(error.message, "error");
        button.disabled = false;
      }
    });
    card.append(form);
    wrap.append(card);
  });
  return wrap;
}

function serviceAdmin(rows) {
  const wrap = document.createElement("div");
  wrap.className = "admin-stack";
  rows.forEach((service) => {
    const card = cardShell(service.name);
    const form = document.createElement("form");
    form.className = "admin-form";
    const name = textInput(service.name, "Nombre del servicio");
    name.required = true;
    const duration = document.createElement("input");
    duration.type = "number";
    duration.min = "15";
    duration.max = "180";
    duration.value = String(service.duration_minutes);
    duration.required = true;
    const price = document.createElement("input");
    price.type = "number";
    price.min = "0";
    price.max = "500000";
    price.value = String(service.price);
    price.required = true;
    const active = document.createElement("input");
    active.type = "checkbox";
    active.checked = Boolean(service.active);
    const button = document.createElement("button");
    button.className = "button button--accent";
    button.type = "submit";
    button.textContent = "Guardar servicio";
    form.append(
      labeledInput("Nombre", name),
      labeledInput("Duración en minutos", duration),
      labeledInput("Precio en pesos", price),
      labeledInput("Activo", active),
      button,
    );
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      button.disabled = true;
      try {
        await api(`/api/admin/services/${encodeURIComponent(service.id)}`, {
          method: "PATCH",
          body: JSON.stringify({
            name: name.value.trim(),
            durationMinutes: Number(duration.value),
            price: Number(price.value),
            active: active.checked,
          }),
        });
        notify("Servicio actualizado. Las reservas ya hechas conservan su precio y duración.");
        await loadCatalog();
        await renderAccount();
      } catch (error) {
        notify(error.message, "error");
        button.disabled = false;
      }
    });
    card.append(form);
    wrap.append(card);
  });
  return wrap;
}

function settingsAdmin(catalog) {
  const card = cardShell("Ajustes del local");
  const note = document.createElement("p");
  note.textContent = "Deja el porcentaje vacío si todavía no está definido. Esta página no cobra.";
  const form = document.createElement("form");
  form.className = "admin-form";
  const percent = document.createElement("input");
  percent.inputMode = "numeric";
  percent.placeholder = "Sin definir";
  percent.value = catalog.depositPercent || "";
  percent.setAttribute("aria-label", "Porcentaje de adelanto");
  const compensation = document.createElement("input");
  compensation.maxLength = 180;
  compensation.placeholder = "Sin definir";
  compensation.value = catalog.compensationText || "";
  compensation.setAttribute("aria-label", "Texto de remuneración");
  const button = document.createElement("button");
  button.className = "button button--accent";
  button.type = "submit";
  button.textContent = "Guardar ajustes";
  form.append(labeledInput("Adelanto, de 1 a 90 o vacío", percent), labeledInput("Remuneración si el barbero incumple", compensation), button);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    button.disabled = true;
    try {
      await api("/api/admin/settings", {
        method: "PATCH",
        body: JSON.stringify({
          depositPercent: percent.value.trim(),
          compensationText: compensation.value.trim(),
        }),
      });
      notify("Ajustes guardados.");
      await loadCatalog();
      await renderAccount();
    } catch (error) {
      notify(error.message, "error");
      button.disabled = false;
    }
  });
  card.append(note, form);
  return card;
}

function auditAdmin(events) {
  const card = cardShell("Auditoría reciente");
  const list = document.createElement("div");
  list.className = "visit-list";
  if (!events.length) {
    const empty = document.createElement("p");
    empty.className = "account-empty";
    empty.textContent = "Todavía no hay eventos.";
    list.append(empty);
  }
  events.forEach((event) => {
    const row = document.createElement("article");
    row.className = "visit-card";
    const title = document.createElement("h3");
    title.textContent = event.action;
    const meta = document.createElement("p");
    meta.textContent = `${event.created_at} · ${event.entity} ${event.entity_id || ""} · actor ${event.actor_id || "sistema"}`;
    const detail = document.createElement("p");
    detail.textContent = event.detail;
    row.append(title, meta, detail);
    list.append(row);
  });
  card.append(list);
  return card;
}

async function renderAccount() {
  const panel = qs("#accountPanel");
  if (!panel) return;
  const token = ++accountToken;
  updateNavAuth();
  renderBookingIdentity();
  panel.replaceChildren();
  if (!currentUser) {
    const lead = qs("#accountLead");
    if (lead) lead.textContent = "Entra para ver tus visitas. El historial vive en el servidor, no en este navegador.";
    panel.append(loggedOutCard());
    return;
  }
  if (currentUser.local) {
    const lead = qs("#accountLead");
    if (lead) lead.textContent = "Sesión de este navegador. El historial se guarda cuando la base de datos esté conectada.";
    panel.append(profileCard());
    const history = cardShell("Historial");
    const copy = document.createElement("p");
    copy.textContent = "Todavía no hay visitas guardadas aquí. Para reservar de verdad, el servidor tiene que estar activo.";
    history.append(copy);
    panel.append(history);
    return;
  }
  if (currentUser.mustChangePassword) {
    const lead = qs("#accountLead");
    if (lead) lead.textContent = "Cambia la clave temporal para continuar.";
    const card = cardShell("Clave temporal");
    const copy = document.createElement("p");
    copy.textContent = "No puedes usar la cuenta hasta cambiar esa clave.";
    card.append(copy, actionButton("Cambiar clave", () => openPasswordModal(true), true));
    panel.append(card);
    openPasswordModal(true);
    return;
  }
  panel.append(profileCard());
  try {
    if (currentUser.role === "client") await renderClient(panel, token);
    else if (currentUser.role === "worker") await renderWorker(panel, token);
    else if (currentUser.role === "admin") await renderAdmin(panel, token);
  } catch (error) {
    if (token !== accountToken) return;
    const card = cardShell("No se pudo cargar");
    const copy = document.createElement("p");
    copy.textContent = error.message;
    card.append(copy);
    panel.append(card);
  }
}

async function logout() {
  const localOnly = Boolean(currentUser?.local);
  clearLocalSession();
  if (!localOnly && serverOnline) {
    try {
      await api("/api/auth/logout", { method: "POST", body: "{}" });
    } catch { /* si la sesión ya no existe, igual se limpia la pantalla */ }
  }
  currentUser = null;
  csrfToken = "";
  passwordForced = false;
  closeModal(qs("#passwordModal"));
  closeLogin();
  notify("Sesión cerrada.");
  await renderAccount();
}

async function loadCatalog() {
  const data = await api("/api/public/catalog");
  shop = data.shop;
  barbers = data.barbers;
  services = data.services;
  renderShopInfo();
  renderBarbers();
  renderServices();
  fillBarberSelects();
  renderTerms();
  setupDateBounds();
  await refreshBooking();
}

async function loadReviews() {
  publicReviews = await api("/api/public/reviews");
  renderReviews();
}

async function loadSession() {
  const data = await api("/api/auth/me");
  currentUser = data.user;
  if (data.csrfToken) csrfToken = data.csrfToken;
  updateNavAuth();
  renderBookingIdentity();
}

async function afterAuth() {
  updateNavAuth();
  renderBookingIdentity();
  await renderAccount();
  if (currentUser && !currentUser.mustChangePassword) qs("#account")?.scrollIntoView({ behavior: "smooth" });
}

document.addEventListener("DOMContentLoaded", async () => {
  barbers = FALLBACK_BARBERS;
  services = FALLBACK_SERVICES;
  renderShopInfo();
  renderBarbers();
  renderServices();
  fillBarberSelects();
  renderTerms();
  renderGallery();
  renderReviews();
  setupMenu();
  setupBooking();
  setupLogin();
  setupPassword();
  setupTerms();
  renderAccount();
  try {
    await loadSession();
    if (!currentUser && readLocalSession()) {
      notify("El servidor ya responde. Entra de nuevo para guardar la sesión en la base de datos.");
    }
    await loadCatalog();
    await loadReviews();
    await loadGoogleConfig();
    await renderAccount();
  } catch (error) {
    if (!serverOnline) {
      restoreLocalSession();
      renderServerStatus();
      renderAccount();
      notify("La página ya muestra barberos y duraciones. La base de datos no está conectada: el inicio con Google queda en este navegador.", "error");
    } else {
      notify(error.message, "error");
    }
  }
});
