#!/usr/bin/env python3
"""UrbanBarber — backend local, sin dependencias externas.

Requiere Python 3.11 o superior. No instala paquetes.
En Windows no hace falta tzdata: si falta la zona America/Bogota,
el servidor usa UTC-5, la hora fija de Colombia.

Primera vez, en la misma terminal:

  export URBAN_ADMIN_EMAIL="tu-correo@ejemplo.com"
  export URBAN_ADMIN_PASSWORD="una-clave-de-12-o-mas"
  python3 backend/server.py

Esa clave solo se usa para crear al primer admin. No se vuelve a leer
en los siguientes arranques y nunca se guarda en texto plano.

La página puede llamarse streetwear.html o index.html, en la misma carpeta
que css/ y js/. No hay que instalar ni “conectar” MySQL ni otro motor: al
arrancar se crea el archivo backend/data/urbanbarber.db. No copies ni
publiques esa carpeta.

El servidor arranca aunque todavía no exista un administrador. El registro
y el inicio de sesión de clientes funcionan igual. El admin solo se crea si,
en el primer arranque, están definidas las dos variables de arriba.

Acceso con Google, opcional. El ID de cliente es público; no pongas aquí
un secreto. En Google Cloud, el origen autorizado debe ser el de esta página
(por ejemplo http://127.0.0.1:4173):

  export URBAN_GOOGLE_CLIENT_ID="tu-id.apps.googleusercontent.com"

Por defecto escucha en 127.0.0.1:4173. Para exponerlo en la red local:
  export URBAN_HOST="0.0.0.0"

URBAN_ALLOW_FRAME=1 solo si la página tiene que verse dentro de un marco.
En producción no lo uses: deja el bloqueo de marcos activo.

En producción debe ir detrás de HTTPS. Si no, la cookie de sesión viaja
en claro.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import secrets
import sqlite3
import threading
import traceback
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlparse
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

ROOT = Path(__file__).resolve().parent.parent
DB_PATH = Path(__file__).resolve().parent / "data" / "urbanbarber.db"


def bogota_zone():
    """Hora de Colombia. En Windows Store Python no viene la base IANA."""
    try:
        return ZoneInfo("America/Bogota")
    except (ZoneInfoNotFoundError, ModuleNotFoundError, OSError):
        return timezone(timedelta(hours=-5), name="America/Bogota")


BOGOTA = bogota_zone()
HOST = os.environ.get("URBAN_HOST", "127.0.0.1")
PORT = int(os.environ.get("URBAN_PORT", "4173"))
OPEN_MINUTES = 10 * 60 + 30
CLOSE_MINUTES = 20 * 60 + 30
SLOT_STEP = 15
HORIZON_DAYS = 60
SESSION_HOURS = 12
MAX_BODY = 32_000
SCRYPT_N = 2**14

NAME_RE = re.compile(r"^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ][A-Za-zÁÉÍÓÚÜÑáéíóúüñ'’ .\-]{1,69}$")
WEEKDAYS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"]
MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"]
ACTIVE_STATUSES = ("pending", "confirmed")
TERMINAL = ("completed", "no_show", "cancelled_client", "cancelled_barber")

BARBERS = [
    (1, "Alan Devia", "3228337955", "AD", 0, "Domingo, por confirmar", "Se asumió que descansa todos los domingos. Si no es así, se confirma y se corrige.", "Por confirmar", "weekdays", 1),
    (2, "Juan David Espinoza", "3105052816", "JD", None, "Día libre por definir", "Aún no tiene un día libre fijo. Atiende de lunes a domingo hasta definirlo.", "Por definir", "daily", 2),
    (3, "Edward Martinez", "3234937322", "EM", None, "Día libre por definir", "Aún no tiene un día libre fijo. Atiende de lunes a domingo hasta definirlo.", "Por definir", "daily", 3),
    (4, "Andres Higuera", "3244791062", "AH", None, "Día libre por definir", "Aún no tiene un día libre fijo. Atiende de lunes a domingo hasta definirlo.", "Por definir", "daily", 4),
]

SERVICES = [
    ("corte", "Corte básico", "Corte básico", "Un corte preciso y personalizado para renovar tu estilo.", 40, 18000, ["Asesoría de estilo", "Acabado personalizado", "Peinado final"], "https://images.unsplash.com/photo-1503951914875-452162b0f3f1?auto=format&fit=crop&w=900&q=85", 1),
    ("corte-cejas", "Corte y cejas", "Corte + cejas", "Corte completo con definición de cejas para un acabado más limpio.", 50, 20000, ["Corte personalizado", "Diseño de cejas", "Acabado final"], "https://images.unsplash.com/photo-1517832207067-4db24a2ae47c?auto=format&fit=crop&w=900&q=85", 2),
    ("corte-barba", "Corte y barba", "Corte + barba", "La combinación esencial para equilibrar corte, contornos y barba.", 55, 25000, ["Corte personalizado", "Perfilado de barba", "Bálsamo final"], "https://images.unsplash.com/photo-1512690459411-b9245aed614b?auto=format&fit=crop&w=900&q=85", 3),
    ("paquete", "Paquete completo", "Paquete completo", "Corte, barba y cejas. La experiencia completa de UrbanBarber.", 65, 28000, ["Corte personalizado", "Perfilado de barba", "Diseño de cejas"], "https://images.unsplash.com/photo-1621605815971-fbc98d665033?auto=format&fit=crop&w=900&q=85", 4),
]

LOGIN_ATTEMPTS: dict[str, list[datetime]] = {}
REGISTER_ATTEMPTS: dict[str, list[datetime]] = {}
BOOK_ATTEMPTS: dict[int, list[datetime]] = {}
RATE_LOCK = threading.Lock()
ALLOW_FRAME = os.environ.get("URBAN_ALLOW_FRAME") == "1"
DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
GOOGLE_TOKEN_RE = re.compile(r"^[A-Za-z0-9_\-]{8,}\.[A-Za-z0-9_\-]{8,}\.[A-Za-z0-9_\-]{8,}$")


class ApiError(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status = status
        self.message = message


def now() -> datetime:
    return datetime.now(BOGOTA)


def stamp(value: datetime | None = None) -> str:
    return (value or now()).strftime("%Y-%m-%dT%H:%M:%S")


def day_stamp(value: datetime | None = None) -> str:
    return (value or now()).strftime("%Y-%m-%dT%H:%M")


def parse_local(value: str) -> datetime:
    return datetime.strptime(value, "%Y-%m-%dT%H:%M").replace(tzinfo=BOGOTA)


def minutes_to_hhmm(total: int) -> str:
    return f"{total // 60:02d}:{total % 60:02d}"


def hhmm_to_minutes(value: str) -> int:
    hour, minute = value.split(":")
    return int(hour) * 60 + int(minute)


def duration_long(minutes: int) -> str:
    if minutes < 60:
        return f"{minutes} minutos"
    hours, rest = divmod(minutes, 60)
    if rest == 0:
        return "1 hora" if hours == 1 else f"{hours} horas"
    unit = "hora" if hours == 1 else "horas"
    return f"{hours} {unit} y {rest} minutos"


def duration_short(minutes: int) -> str:
    if minutes < 90:
        return f"{minutes} min"
    hours, rest = divmod(minutes, 60)
    return f"{hours} h" if rest == 0 else f"{hours} h {rest} min"


def format_time_label(hhmm: str) -> str:
    hour, minute = [int(part) for part in hhmm.split(":")]
    suffix = "p. m." if hour >= 12 else "a. m."
    hour12 = hour % 12 or 12
    return f"{hour12}:{minute:02d} {suffix}"


def format_date_label(iso_date: str) -> str:
    year, month, day = [int(part) for part in iso_date.split("-")]
    date = datetime(year, month, day)
    sunday0 = (date.weekday() + 1) % 7
    return f"{WEEKDAYS[sunday0].capitalize()}, {day} de {MONTHS[month - 1]} de {year}"


def money(value: int) -> str:
    return f"${value:,.0f}".replace(",", ".")


def clean_text(value, limit: int, newlines: bool = False) -> str:
    if not isinstance(value, str):
        return ""
    allowed = []
    for char in value:
        if char == "\n" and newlines:
            allowed.append(char)
        elif char >= " " and char != "\x7f":
            allowed.append(char)
    return "".join(allowed).strip()[:limit]


def valid_email(email: str) -> bool:
    if len(email) > 254 or email.count("@") != 1 or any(char.isspace() for char in email):
        return False
    local, domain = email.split("@")
    return bool(local) and "." in domain and ".." not in email


def person_name(value: str, email: str) -> str:
    cleaned = clean_text(value, 70)
    if NAME_RE.fullmatch(cleaned):
        return cleaned
    local = clean_text(email.split("@")[0].replace(".", " ").replace("_", " ").replace("-", " "), 70)
    local = re.sub(r"\d+", "", local).strip()
    if NAME_RE.fullmatch(local):
        return local
    return "Cliente"


def verify_google_id_token(token: str, client_id: str) -> dict:
    if not isinstance(token, str) or not GOOGLE_TOKEN_RE.fullmatch(token) or len(token) > 4096:
        raise ApiError(401, "El acceso de Google no es válido.")
    request = urllib.request.Request(
        "https://oauth2.googleapis.com/tokeninfo?id_token=" + urllib.parse.quote(token, safe=""),
        headers={"Accept": "application/json"},
    )
    try:
        with urllib.request.urlopen(request, timeout=8) as response:
            info = json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError:
        raise ApiError(401, "Google no aceptó ese acceso. Intenta de nuevo.")
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError):
        raise ApiError(503, "No se pudo confirmar el correo con Google.")
    if not isinstance(info, dict):
        raise ApiError(401, "El acceso de Google no es válido.")
    if info.get("aud") != client_id:
        raise ApiError(401, "Ese acceso de Google no corresponde a esta página.")
    if info.get("iss") not in ("accounts.google.com", "https://accounts.google.com"):
        raise ApiError(401, "El acceso de Google no es válido.")
    if str(info.get("email_verified")).lower() not in ("true", "1"):
        raise ApiError(403, "Google no confirmó ese correo.")
    email = clean_text(info.get("email") or "", 254).lower()
    subject = clean_text(info.get("sub") or "", 255)
    if not valid_email(email) or not subject:
        raise ApiError(401, "Google no entregó un correo válido.")
    return {"email": email, "name": person_name(clean_text(info.get("name") or "", 70), email), "sub": subject}


def normalize_phone(value: str) -> str:
    digits = re.sub(r"\D", "", value or "")
    if digits.startswith("57") and len(digits) == 12:
        digits = digits[2:]
    if len(digits) == 10 and digits.startswith("3"):
        return digits
    return ""


def format_phone(digits: str) -> str:
    return f"{digits[:3]} {digits[3:6]} {digits[6:]}"


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=SCRYPT_N, r=8, p=1, dklen=32)
    return f"scrypt${SCRYPT_N}$8$1${salt.hex()}${digest.hex()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        kind, n_raw, r_raw, p_raw, salt_hex, digest_hex = stored.split("$")
        if kind != "scrypt":
            return False
        candidate = hashlib.scrypt(
            password.encode("utf-8"),
            salt=bytes.fromhex(salt_hex),
            n=int(n_raw),
            r=int(r_raw),
            p=int(p_raw),
            dklen=32,
        )
        return secrets.compare_digest(candidate, bytes.fromhex(digest_hex))
    except (ValueError, TypeError):
        return False


DUMMY_HASH = hash_password("temporizador-de-inicio-de-sesion")


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def public_first_name(name: str) -> str:
    return name.split()[0] if name.split() else "Cliente"


def connect() -> sqlite3.Connection:
    connection = sqlite3.connect(DB_PATH, timeout=5)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    connection.execute("PRAGMA journal_mode = WAL")
    connection.execute("PRAGMA busy_timeout = 5000")
    return connection


def init_db() -> None:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    with connect() as connection:
        connection.executescript(
            """
            CREATE TABLE IF NOT EXISTS barbers (
              id INTEGER PRIMARY KEY,
              name TEXT NOT NULL,
              phone TEXT NOT NULL,
              initials TEXT NOT NULL,
              rest_day INTEGER CHECK (rest_day IS NULL OR (rest_day BETWEEN 0 AND 6)),
              rest_short TEXT NOT NULL,
              rest_detail TEXT NOT NULL,
              badge TEXT NOT NULL,
              schedule TEXT NOT NULL,
              sort_order INTEGER NOT NULL,
              active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1))
            );
            CREATE TABLE IF NOT EXISTS services (
              id TEXT PRIMARY KEY,
              name TEXT NOT NULL,
              short_name TEXT NOT NULL,
              description TEXT NOT NULL,
              duration_minutes INTEGER NOT NULL CHECK (duration_minutes BETWEEN 15 AND 180),
              price INTEGER NOT NULL CHECK (price >= 0),
              includes_json TEXT NOT NULL,
              image TEXT NOT NULL,
              sort_order INTEGER NOT NULL,
              active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1))
            );
            CREATE TABLE IF NOT EXISTS users (
              id INTEGER PRIMARY KEY,
              email TEXT NOT NULL UNIQUE,
              password_hash TEXT NOT NULL,
              name TEXT NOT NULL,
              phone TEXT,
              role TEXT NOT NULL CHECK (role IN ('client', 'worker', 'admin')),
              barber_id INTEGER REFERENCES barbers(id),
              active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
              must_change_password INTEGER NOT NULL DEFAULT 0 CHECK (must_change_password IN (0, 1)),
              failed_logins INTEGER NOT NULL DEFAULT 0,
              locked_until TEXT,
              google_sub TEXT,
              password_login INTEGER NOT NULL DEFAULT 1 CHECK (password_login IN (0, 1)),
              created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS sessions (
              token_hash TEXT PRIMARY KEY,
              user_id INTEGER NOT NULL REFERENCES users(id),
              csrf_token TEXT NOT NULL,
              created_at TEXT NOT NULL,
              expires_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS appointments (
              id INTEGER PRIMARY KEY,
              client_id INTEGER NOT NULL REFERENCES users(id),
              barber_id INTEGER NOT NULL REFERENCES barbers(id),
              service_id TEXT NOT NULL REFERENCES services(id),
              start_at TEXT NOT NULL,
              end_at TEXT NOT NULL,
              status TEXT NOT NULL CHECK (status IN ('pending', 'confirmed', 'completed', 'no_show', 'cancelled_client', 'cancelled_barber')),
              client_name TEXT NOT NULL,
              client_phone TEXT NOT NULL,
              price INTEGER NOT NULL,
              duration_minutes INTEGER NOT NULL,
              terms_accepted_at TEXT NOT NULL,
              created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS reviews (
              id INTEGER PRIMARY KEY,
              appointment_id INTEGER NOT NULL UNIQUE REFERENCES appointments(id),
              client_id INTEGER NOT NULL REFERENCES users(id),
              barber_id INTEGER NOT NULL REFERENCES barbers(id),
              rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
              comment TEXT NOT NULL,
              created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS audit_log (
              id INTEGER PRIMARY KEY,
              actor_id INTEGER,
              action TEXT NOT NULL,
              entity TEXT NOT NULL,
              entity_id TEXT,
              detail TEXT NOT NULL,
              created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS settings (
              key TEXT PRIMARY KEY,
              value TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_appt_barber_start ON appointments(barber_id, start_at);
            CREATE INDEX IF NOT EXISTS idx_appt_client_start ON appointments(client_id, start_at);
            CREATE UNIQUE INDEX IF NOT EXISTS idx_appt_one_start
              ON appointments(barber_id, start_at)
              WHERE status IN ('pending', 'confirmed');
            """
        )
        ensure_user_columns(connection)
        refresh_seed_copy(connection)
        if connection.execute("SELECT COUNT(*) AS n FROM barbers").fetchone()["n"] == 0:
            connection.executemany(
                """INSERT INTO barbers
                   (id, name, phone, initials, rest_day, rest_short, rest_detail, badge, schedule, sort_order, active)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)""",
                BARBERS,
            )
        if connection.execute("SELECT COUNT(*) AS n FROM services").fetchone()["n"] == 0:
            connection.executemany(
                """INSERT INTO services
                   (id, name, short_name, description, duration_minutes, price, includes_json, image, sort_order, active)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)""",
                [(item[0], item[1], item[2], item[3], item[4], item[5], json.dumps(item[6], ensure_ascii=False), item[7], item[8]) for item in SERVICES],
            )
        connection.execute("INSERT OR IGNORE INTO settings (key, value) VALUES ('deposit_percent', '')")
        connection.execute("INSERT OR IGNORE INTO settings (key, value) VALUES ('compensation_text', '')")
        ensure_admin(connection)
        connection.commit()


def ensure_user_columns(connection: sqlite3.Connection) -> None:
    columns = {row[1] for row in connection.execute("PRAGMA table_info(users)")}
    if "google_sub" not in columns:
        connection.execute("ALTER TABLE users ADD COLUMN google_sub TEXT")
    if "password_login" not in columns:
        connection.execute("ALTER TABLE users ADD COLUMN password_login INTEGER NOT NULL DEFAULT 1")
    connection.execute(
        "CREATE UNIQUE INDEX IF NOT EXISTS users_google_sub ON users(google_sub) WHERE google_sub IS NOT NULL"
    )


def refresh_seed_copy(connection: sqlite3.Connection) -> None:
    """Actualiza textos de semilla solo si nadie los editó."""
    previous = {
        1: ("Domingos", "Descansa todos los domingos. Es el único descanso fijo.", "Domingo libre"),
        2: ("1 día / semana", "Define con anticipación su día libre de la semana.", "1 día libre"),
        3: ("1 día / semana", "Define con anticipación su día libre de la semana.", "1 día libre"),
        4: ("1 día / semana", "Define con anticipación su día libre de la semana.", "1 día libre"),
    }
    for barber_id, name, _phone, _initials, _rest, rest_short, rest_detail, badge, _schedule, _order in BARBERS:
        old = previous.get(barber_id)
        if not old:
            continue
        connection.execute(
            """UPDATE barbers
               SET rest_short = ?, rest_detail = ?, badge = ?
               WHERE id = ? AND name = ? AND rest_short = ? AND rest_detail = ? AND badge = ?""",
            (rest_short, rest_detail, badge, barber_id, name, old[0], old[1], old[2]),
        )


def ensure_admin(connection: sqlite3.Connection) -> None:
    exists = connection.execute("SELECT id FROM users WHERE role = 'admin' LIMIT 1").fetchone()
    if exists:
        return
    email = os.environ.get("URBAN_ADMIN_EMAIL", "").strip().lower()
    password = os.environ.get("URBAN_ADMIN_PASSWORD", "")
    if not valid_email(email) or len(password) < 12:
        print("Aviso: no hay administrador todavía. La página y las cuentas de clientes funcionan.")
        print("La base es el archivo backend/data/urbanbarber.db. No hay que conectar otro motor.")
        print("Para crear el admin, define URBAN_ADMIN_EMAIL y URBAN_ADMIN_PASSWORD (mínimo 12) y vuelve a arrancar.")
        return
    connection.execute(
        """INSERT INTO users
           (email, password_hash, name, phone, role, active, must_change_password, created_at)
           VALUES (?, ?, 'Administración', NULL, 'admin', 1, 0, ?)""",
        (email, hash_password(password), stamp()),
    )
    print("Admin inicial creado. La clave de entorno ya no hace falta en el próximo arranque.")


def audit(connection: sqlite3.Connection, actor_id: int | None, action: str, entity: str, entity_id: str, detail: dict) -> None:
    connection.execute(
        "INSERT INTO audit_log (actor_id, action, entity, entity_id, detail, created_at) VALUES (?, ?, ?, ?, ?, ?)",
        (actor_id, action, entity, entity_id, json.dumps(detail, ensure_ascii=False), stamp()),
    )


def setting(connection: sqlite3.Connection, key: str) -> str:
    row = connection.execute("SELECT value FROM settings WHERE key = ?", (key,)).fetchone()
    return row["value"] if row else ""


def deposit_percent(connection: sqlite3.Connection) -> int | None:
    raw = setting(connection, "deposit_percent").strip()
    if not raw:
        return None
    try:
        value = int(raw)
    except ValueError:
        return None
    return value if 1 <= value <= 90 else None


def rate_ok(bucket: dict, key, limit: int, window_seconds: int) -> bool:
    current = now()
    with RATE_LOCK:
        recent = [item for item in bucket.get(key, []) if (current - item).total_seconds() < window_seconds]
        if len(recent) >= limit:
            bucket[key] = recent
            return False
        recent.append(current)
        bucket[key] = recent
        return True


def client_ip(handler: BaseHTTPRequestHandler) -> str:
    return handler.client_address[0]


def user_public(row: sqlite3.Row) -> dict:
    keys = set(row.keys())
    return {
        "id": row["id"],
        "email": row["email"],
        "name": row["name"],
        "phone": row["phone"] or "",
        "role": row["role"],
        "barberId": row["barber_id"],
        "mustChangePassword": bool(row["must_change_password"]),
        "google": bool(row["google_sub"]) if "google_sub" in keys and row["google_sub"] else False,
        "passwordLogin": bool(row["password_login"]) if "password_login" in keys else True,
    }


def load_session(connection: sqlite3.Connection, token: str | None) -> tuple[sqlite3.Row, sqlite3.Row] | None:
    if not token or len(token) < 20:
        return None
    row = connection.execute(
        """SELECT s.token_hash, s.csrf_token, s.expires_at, s.user_id,
                  u.id, u.email, u.name, u.phone, u.role, u.barber_id, u.active, u.must_change_password,
                  u.google_sub, u.password_login
           FROM sessions s JOIN users u ON u.id = s.user_id
           WHERE s.token_hash = ?""",
        (token_hash(token),),
    ).fetchone()
    if not row or row["expires_at"] <= stamp() or not row["active"]:
        if row:
            connection.execute("DELETE FROM sessions WHERE token_hash = ?", (row["token_hash"],))
        return None
    return row, row


def require_user(connection: sqlite3.Connection, token: str | None, roles: set[str] | None = None, allow_password_change: bool = False) -> sqlite3.Row:
    found = load_session(connection, token)
    if not found:
        raise ApiError(401, "Tu sesión no es válida. Entra de nuevo.")
    user = found[1]
    if roles and user["role"] not in roles:
        raise ApiError(403, "No tienes permiso para esta acción.")
    if user["must_change_password"] and not allow_password_change:
        raise ApiError(403, "Debes cambiar la clave temporal antes de continuar.")
    return user


def require_csrf(user_session: sqlite3.Row, header_token: str | None) -> None:
    expected = user_session["csrf_token"]
    if not header_token or len(header_token) != len(expected) or not secrets.compare_digest(header_token, expected):
        raise ApiError(403, "La solicitud no pasó la verificación de seguridad. Recarga la página.")


def create_session(connection: sqlite3.Connection, user_id: int) -> tuple[str, str]:
    token = secrets.token_urlsafe(32)
    csrf = secrets.token_urlsafe(24)
    expires = now() + timedelta(hours=SESSION_HOURS)
    connection.execute(
        "INSERT INTO sessions (token_hash, user_id, csrf_token, created_at, expires_at) VALUES (?, ?, ?, ?, ?)",
        (token_hash(token), user_id, csrf, stamp(), stamp(expires)),
    )
    return token, csrf


def weekday_sunday0(date_text: str) -> int:
    year, month, day = [int(part) for part in date_text.split("-")]
    return (datetime(year, month, day).weekday() + 1) % 7


def slot_is_open(date_text: str, time_text: str, duration: int, rest_day: int | None) -> bool:
    try:
        start = hhmm_to_minutes(time_text)
        chosen = datetime.strptime(date_text, "%Y-%m-%d").replace(tzinfo=BOGOTA)
    except ValueError:
        return False
    today = now().date()
    if chosen.date() < today or chosen.date() > today + timedelta(days=HORIZON_DAYS):
        return False
    if rest_day is not None and weekday_sunday0(date_text) == rest_day:
        return False
    if start < OPEN_MINUTES or start + duration > CLOSE_MINUTES:
        return False
    if (start - OPEN_MINUTES) % SLOT_STEP != 0:
        return False
    if chosen.date() == today and start <= now().hour * 60 + now().minute:
        return False
    return True


def slots_for(date_text: str, duration: int, rest_day: int | None) -> list[str]:
    try:
        datetime.strptime(date_text, "%Y-%m-%d")
    except ValueError:
        return []
    results = []
    start = OPEN_MINUTES
    while start + duration <= CLOSE_MINUTES:
        hhmm = minutes_to_hhmm(start)
        if slot_is_open(date_text, hhmm, duration, rest_day):
            results.append(hhmm)
        start += SLOT_STEP
    return results


def whatsapp_url(phone: str, text: str) -> str:
    from urllib.parse import quote
    return f"https://wa.me/57{phone}?text={quote(text)}"


def booking_message(connection: sqlite3.Connection, appointment: sqlite3.Row, barber_name: str, service_name: str) -> str:
    percent = deposit_percent(connection)
    compensation = setting(connection, "compensation_text").strip()
    start = parse_local(appointment["start_at"])
    lines = [
        f"Hola {barber_name}, soy {appointment['client_name']}. Quiero reservar en UrbanBarber.",
        "",
        f"Servicio: {service_name}",
        f"Duración: {duration_long(appointment['duration_minutes'])}",
        f"Valor: {money(appointment['price'])}",
        f"Fecha: {format_date_label(start.strftime('%Y-%m-%d'))}",
        f"Hora: {format_time_label(start.strftime('%H:%M'))}",
        f"Mi WhatsApp: +57 {format_phone(appointment['client_phone'])}",
        f"Reserva nº {appointment['id']}",
        "",
        "Acepto los términos:",
        f"• Adelanto: {percent}% del servicio." if percent else "• Adelanto: porcentaje por definir. Se informa antes de cobrarlo.",
        "• Si no llego, el adelanto no se devuelve.",
        "• Si llego a tiempo, pago solo el restante.",
        f"• Si el barbero incumple, hay remuneración para el cliente{': ' + compensation if compensation else ''}.",
        "",
        "¿Me confirmas ese espacio?",
    ]
    return "\n".join(lines)


def appointment_payload(row: sqlite3.Row, include_client_contact: bool) -> dict:
    payload = {
        "id": row["id"],
        "startAt": row["start_at"],
        "endAt": row["end_at"],
        "status": row["status"],
        "price": row["price"],
        "durationMinutes": row["duration_minutes"],
        "serviceName": row["service_name"],
        "barberName": row["barber_name"],
        "barberId": row["barber_id"],
        "createdAt": row["created_at"],
        "reviewRating": row["review_rating"],
    }
    if include_client_contact:
        payload["clientName"] = row["client_name"]
        payload["clientPhone"] = format_phone(row["client_phone"])
    return payload


APPOINTMENT_SELECT = """
    SELECT a.id, a.client_id, a.barber_id, a.service_id, a.start_at, a.end_at, a.status,
           a.client_name, a.client_phone, a.price, a.duration_minutes, a.created_at,
           b.name AS barber_name, s.name AS service_name, r.rating AS review_rating
    FROM appointments a
    JOIN barbers b ON b.id = a.barber_id
    JOIN services s ON s.id = a.service_id
    LEFT JOIN reviews r ON r.appointment_id = a.id
"""


def transition_allowed(role: str, current: str, new_status: str, start_at: str, correction: bool) -> bool:
    current_time = day_stamp()
    future = start_at > current_time
    if role == "client":
        return new_status == "cancelled_client" and current in ACTIVE_STATUSES and future
    if correction and role == "admin":
        return current in ("no_show", "completed") and new_status == "confirmed"
    if role not in ("worker", "admin"):
        return False
    if current not in ACTIVE_STATUSES:
        return False
    if new_status == "cancelled_barber":
        return True
    if new_status == "confirmed":
        return current == "pending"
    if new_status in ("completed", "no_show"):
        return not future
    return False


class Handler(BaseHTTPRequestHandler):
    server_version = "UrbanBarber"
    sys_version = ""
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt: str, *args) -> None:
        print(f"[{stamp()}] {self.client_address[0]} {fmt % args}")

    def do_GET(self) -> None:
        self.route("GET")

    def do_POST(self) -> None:
        self.route("POST")

    def do_PATCH(self) -> None:
        self.route("PATCH")

    def do_DELETE(self) -> None:
        self.route("DELETE")

    def route(self, method: str) -> None:
        parsed = urlparse(self.path)
        path = unquote(parsed.path)
        try:
            if path.startswith("/api/"):
                self.handle_api(method, path, parse_qs(parsed.query))
            elif method == "GET":
                self.serve_static(path)
            else:
                self.send_api(405, {"error": "Método no permitido."})
        except ApiError as error:
            self.send_api(error.status, {"error": error.message})
        except Exception:
            traceback.print_exc()
            self.send_api(500, {"error": "No se pudo completar la acción."})

    def read_json(self) -> dict:
        length = int(self.headers.get("Content-Length", "0") or "0")
        if length < 0 or length > MAX_BODY:
            raise ApiError(413, "La solicitud es demasiado grande.")
        raw = self.rfile.read(length) if length else b"{}"
        try:
            data = json.loads(raw.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError):
            raise ApiError(400, "El formato de la solicitud no es válido.")
        if not isinstance(data, dict):
            raise ApiError(400, "El formato de la solicitud no es válido.")
        return data

    def cookies(self) -> dict[str, str]:
        found = {}
        header = self.headers.get("Cookie", "")
        for part in header.split(";"):
            if "=" in part:
                key, value = part.split("=", 1)
                found[key.strip()] = value.strip()
        return found

    def send_api(self, status: int, payload: dict, set_cookie: str | None = None, clear_cookie: bool = False) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.add_security_headers(False)
        if clear_cookie:
            self.send_header("Set-Cookie", "ub_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0")
        elif set_cookie:
            secure = "Secure; " if self.headers.get("X-Forwarded-Proto") == "https" else ""
            self.send_header("Set-Cookie", f"ub_session={set_cookie}; HttpOnly; {secure}SameSite=Lax; Path=/; Max-Age={SESSION_HOURS * 3600}")
        self.end_headers()
        self.wfile.write(body)

    def serve_static(self, path: str) -> None:
        if path in ("", "/"):
            relative = "streetwear.html" if (ROOT / "streetwear.html").is_file() else "index.html"
        else:
            relative = path.lstrip("/")
        if relative.startswith("backend") or ".." in relative.split("/"):
            self.send_error(404)
            return
        target = (ROOT / relative).resolve()
        if not target.is_relative_to(ROOT) or not target.is_file():
            self.send_error(404)
            return
        if target.suffix.lower() in {".py", ".db", ".env"} or target.name.startswith("."):
            self.send_error(404)
            return
        data = target.read_bytes()
        kind = {
            ".html": "text/html; charset=utf-8",
            ".css": "text/css; charset=utf-8",
            ".js": "text/javascript; charset=utf-8",
            ".png": "image/png",
            ".jpg": "image/jpeg",
            ".webp": "image/webp",
            ".svg": "image/svg+xml",
        }.get(target.suffix.lower(), "application/octet-stream")
        self.send_response(200)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(data)))
        self.add_security_headers(target.suffix.lower() == ".html")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def handle_api(self, method: str, path: str, query: dict) -> None:
        with connect() as connection:
            connection.execute("DELETE FROM sessions WHERE expires_at <= ?", (stamp(),))
            connection.commit()
            if path == "/api/health" and method == "GET":
                self.send_api(200, {"ok": True, "database": "sqlite"})
                return
            if path == "/api/public/config" and method == "GET":
                self.send_api(200, {"googleClientId": os.environ.get("URBAN_GOOGLE_CLIENT_ID", "").strip()})
                return
            if path == "/api/public/catalog" and method == "GET":
                self.public_catalog(connection)
                return
            if path == "/api/public/reviews" and method == "GET":
                self.public_reviews(connection)
                return
            if path == "/api/slots" and method == "GET":
                self.public_slots(connection, query)
                return
            if path == "/api/auth/register" and method == "POST":
                self.register(connection)
                return
            if path == "/api/auth/login" and method == "POST":
                self.login(connection)
                return
            if path == "/api/auth/google" and method == "POST":
                self.google_login(connection)
                return
            if path == "/api/auth/logout" and method == "POST":
                self.logout(connection)
                return
            if path == "/api/auth/me" and method == "GET":
                self.me(connection)
                return
            if path == "/api/auth/password" and method == "POST":
                self.change_password(connection)
                return
            if path == "/api/me/profile" and method == "PATCH":
                self.patch_profile(connection)
                return
            if path == "/api/appointments" and method == "POST":
                self.create_appointment(connection)
                return
            if path == "/api/me/visits" and method == "GET":
                self.my_visits(connection)
                return
            if path.startswith("/api/me/visits/") and path.endswith("/cancel") and method == "POST":
                self.cancel_visit(connection, path.split("/")[4])
                return
            if path.startswith("/api/me/visits/") and path.endswith("/review") and method == "POST":
                self.review_visit(connection, path.split("/")[4])
                return
            if path == "/api/worker/agenda" and method == "GET":
                self.worker_agenda(connection, upcoming=True)
                return
            if path == "/api/worker/history" and method == "GET":
                self.worker_agenda(connection, upcoming=False)
                return
            if path.startswith("/api/worker/appointments/") and path.endswith("/status") and method == "POST":
                self.change_status(connection, path.split("/")[4], {"worker"})
                return
            if path == "/api/admin/catalog" and method == "GET":
                self.admin_catalog(connection)
                return
            if path == "/api/admin/visits" and method == "GET":
                self.admin_visits(connection)
                return
            if path == "/api/admin/users" and method == "GET":
                self.admin_users(connection)
                return
            if path == "/api/admin/workers" and method == "POST":
                self.create_worker(connection)
                return
            if path.startswith("/api/admin/users/") and method == "PATCH":
                self.patch_user(connection, path.split("/")[4])
                return
            if path.startswith("/api/admin/barbers/") and method == "PATCH":
                self.patch_barber(connection, path.split("/")[4])
                return
            if path.startswith("/api/admin/services/") and method == "PATCH":
                self.patch_service(connection, path.split("/")[4])
                return
            if path == "/api/admin/settings" and method == "PATCH":
                self.patch_settings(connection)
                return
            if path == "/api/admin/audit" and method == "GET":
                self.admin_audit(connection)
                return
            if path.startswith("/api/admin/appointments/") and path.endswith("/status") and method == "POST":
                self.change_status(connection, path.split("/")[4], {"admin"})
                return
            raise ApiError(404, "No existe ese recurso.")

    def add_security_headers(self, with_csp: bool) -> None:
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "strict-origin-when-cross-origin")
        if not ALLOW_FRAME:
            self.send_header("X-Frame-Options", "DENY")
        if not with_csp:
            return
        frame = "" if ALLOW_FRAME else " frame-ancestors 'none';"
        self.send_header(
            "Content-Security-Policy",
            "default-src 'self'; img-src 'self' https://images.unsplash.com data:; "
            "style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; "
            "script-src 'self' https://accounts.google.com; "
            "frame-src https://accounts.google.com; "
            "connect-src 'self' https://accounts.google.com https://oauth2.googleapis.com; "
            "base-uri 'self'; form-action 'self';"
            + frame,
        )

    def session_user(self, connection: sqlite3.Connection, roles: set[str] | None = None, allow_password_change: bool = False) -> sqlite3.Row:
        return require_user(connection, self.cookies().get("ub_session"), roles, allow_password_change)

    def guarded(self, connection: sqlite3.Connection, roles: set[str] | None = None, allow_password_change: bool = False) -> sqlite3.Row:
        user = self.session_user(connection, roles, allow_password_change)
        require_csrf(user, self.headers.get("X-CSRF-Token"))
        return user

    def public_catalog(self, connection: sqlite3.Connection) -> None:
        barbers = [dict(row) for row in connection.execute(
            "SELECT id, name, phone, initials, rest_day, rest_short, rest_detail, badge, schedule, sort_order FROM barbers WHERE active = 1 ORDER BY sort_order"
        )]
        services = []
        for row in connection.execute("SELECT * FROM services WHERE active = 1 ORDER BY sort_order"):
            services.append({
                "id": row["id"],
                "number": f"{row['sort_order']:02d}",
                "name": row["name"],
                "shortName": row["short_name"],
                "description": row["description"],
                "duration": duration_short(row["duration_minutes"]),
                "durationLong": duration_long(row["duration_minutes"]),
                "durationMinutes": row["duration_minutes"],
                "price": row["price"],
                "includes": json.loads(row["includes_json"]),
                "image": row["image"],
            })
        percent = deposit_percent(connection)
        self.send_api(200, {
            "shop": {
                "openLabel": "10:30 a. m.",
                "closeLabel": "8:30 p. m.",
                "daysLabel": "Lunes a domingo",
                "daysShort": "Lun — Dom",
                "slotStep": SLOT_STEP,
                "openMinutes": OPEN_MINUTES,
                "closeMinutes": CLOSE_MINUTES,
                "horizonDays": HORIZON_DAYS,
                "depositPercent": percent,
                "compensationText": setting(connection, "compensation_text"),
            },
            "barbers": [{
                "id": row["id"],
                "number": f"{row['sort_order']:02d}",
                "name": row["name"],
                "role": "Barbero",
                "phone": row["phone"],
                "phoneLabel": format_phone(row["phone"]),
                "initials": row["initials"],
                "restDay": row["rest_day"],
                "restShort": row["rest_short"],
                "restDetail": row["rest_detail"],
                "badge": row["badge"],
                "schedule": row["schedule"],
            } for row in barbers],
            "services": services,
        })

    def public_reviews(self, connection: sqlite3.Connection) -> None:
        rows = connection.execute(
            """SELECT r.rating, r.comment, r.created_at, u.name AS client_name, b.name AS barber_name
               FROM reviews r
               JOIN users u ON u.id = r.client_id
               JOIN barbers b ON b.id = r.barber_id
               ORDER BY r.id DESC LIMIT 50"""
        ).fetchall()
        average = connection.execute("SELECT AVG(rating) AS avg, COUNT(*) AS n FROM reviews").fetchone()
        self.send_api(200, {
            "average": round(average["avg"], 1) if average["n"] else None,
            "count": average["n"],
            "reviews": [{
                "rating": row["rating"],
                "comment": row["comment"],
                "createdAt": row["created_at"],
                "clientName": public_first_name(row["client_name"]),
                "barberName": row["barber_name"],
            } for row in rows],
        })

    def public_slots(self, connection: sqlite3.Connection, query: dict) -> None:
        service_id = clean_text((query.get("serviceId") or [""])[0], 40)
        date_text = clean_text((query.get("date") or [""])[0], 10)
        try:
            barber_id = int((query.get("barberId") or [""])[0])
        except (TypeError, ValueError):
            raise ApiError(404, "Ese servicio o barbero no está disponible.")
        if not DATE_RE.fullmatch(date_text):
            raise ApiError(400, "La fecha no es válida.")
        service = connection.execute("SELECT duration_minutes FROM services WHERE id = ? AND active = 1", (service_id,)).fetchone()
        barber = connection.execute("SELECT rest_day FROM barbers WHERE id = ? AND active = 1", (barber_id,)).fetchone()
        if not service or not barber:
            raise ApiError(404, "Ese servicio o barbero no está disponible.")
        duration = service["duration_minutes"]
        ranges = connection.execute(
            """SELECT start_at, end_at FROM appointments
               WHERE barber_id = ? AND status IN ('pending', 'confirmed') AND start_at LIKE ?""",
            (barber_id, f"{date_text}T%"),
        ).fetchall()
        available = []
        for item in slots_for(date_text, duration, barber["rest_day"]):
            start_at = f"{date_text}T{item}"
            end_at = f"{date_text}T{minutes_to_hhmm(hhmm_to_minutes(item) + duration)}"
            if any(start_at < row["end_at"] and end_at > row["start_at"] for row in ranges):
                continue
            available.append(item)
        self.send_api(200, {"slots": available})

    def register(self, connection: sqlite3.Connection) -> None:
        if not rate_ok(REGISTER_ATTEMPTS, client_ip(self), 5, 3600):
            raise ApiError(429, "Demasiados intentos. Espera un momento.")
        data = self.read_json()
        name = clean_text(data.get("name"), 70)
        email = clean_text(data.get("email"), 254).lower()
        password = data.get("password") if isinstance(data.get("password"), str) else ""
        phone = normalize_phone(clean_text(data.get("phone"), 20))
        if not NAME_RE.match(name):
            raise ApiError(400, "Escribe tu nombre, sin números.")
        if not valid_email(email):
            raise ApiError(400, "El correo no es válido.")
        if len(password) < 12 or len(password) > 128:
            raise ApiError(400, "La clave debe tener entre 12 y 128 caracteres.")
        if not phone:
            raise ApiError(400, "Escribe un celular colombiano de 10 dígitos.")
        try:
            cursor = connection.execute(
                """INSERT INTO users (email, password_hash, name, phone, role, active, must_change_password, created_at)
                   VALUES (?, ?, ?, ?, 'client', 1, 0, ?)""",
                (email, hash_password(password), name, phone, stamp()),
            )
        except sqlite3.IntegrityError:
            raise ApiError(409, "Ese correo ya tiene una cuenta.")
        token, csrf = create_session(connection, cursor.lastrowid)
        audit(connection, cursor.lastrowid, "auth.register", "user", str(cursor.lastrowid), {"role": "client"})
        connection.commit()
        user = connection.execute("SELECT * FROM users WHERE id = ?", (cursor.lastrowid,)).fetchone()
        self.send_api(201, {"user": user_public(user), "csrfToken": csrf}, set_cookie=token)

    def login(self, connection: sqlite3.Connection) -> None:
        ip = client_ip(self)
        if not rate_ok(LOGIN_ATTEMPTS, ip, 10, 900):
            raise ApiError(429, "Demasiados intentos. Espera quince minutos.")
        data = self.read_json()
        email = clean_text(data.get("email"), 254).lower()
        password = data.get("password") if isinstance(data.get("password"), str) else ""
        user = connection.execute("SELECT * FROM users WHERE email = ?", (email,)).fetchone()
        locked = user and user["locked_until"] and user["locked_until"] > stamp()
        stored = user["password_hash"] if user else DUMMY_HASH
        valid = verify_password(password, stored) if not locked else False
        if not user or not valid or not user["active"]:
            if user and user["active"] and not locked:
                failures = user["failed_logins"] + 1
                lock = stamp(now() + timedelta(minutes=15)) if failures >= 8 else None
                connection.execute(
                    "UPDATE users SET failed_logins = ?, locked_until = ? WHERE id = ?",
                    (0 if lock else failures, lock, user["id"]),
                )
                connection.commit()
            raise ApiError(401, "Correo o clave incorrectos.")
        connection.execute("UPDATE users SET failed_logins = 0, locked_until = NULL WHERE id = ?", (user["id"],))
        token, csrf = create_session(connection, user["id"])
        audit(connection, user["id"], "auth.login", "user", str(user["id"]), {})
        connection.commit()
        self.send_api(200, {"user": user_public(user), "csrfToken": csrf}, set_cookie=token)

    def google_login(self, connection: sqlite3.Connection) -> None:
        if not rate_ok(LOGIN_ATTEMPTS, client_ip(self), 10, 900):
            raise ApiError(429, "Demasiados intentos. Espera quince minutos.")
        client_id = os.environ.get("URBAN_GOOGLE_CLIENT_ID", "").strip()
        if not client_id:
            raise ApiError(503, "El acceso con Google todavía no está configurado en el servidor.")
        data = self.read_json()
        info = verify_google_id_token(data.get("credential"), client_id)
        user = connection.execute("SELECT * FROM users WHERE google_sub = ?", (info["sub"],)).fetchone()
        if user and not user["active"]:
            raise ApiError(403, "Esta cuenta está desactivada.")
        if user and user["email"] != info["email"]:
            taken = connection.execute(
                "SELECT id FROM users WHERE email = ? AND id != ?",
                (info["email"], user["id"]),
            ).fetchone()
            if taken:
                raise ApiError(409, "Ese correo de Google ya está en otra cuenta.")
            connection.execute("UPDATE users SET email = ? WHERE id = ?", (info["email"], user["id"]))
        if not user:
            user = connection.execute("SELECT * FROM users WHERE email = ?", (info["email"],)).fetchone()
            if user:
                if user["google_sub"] and user["google_sub"] != info["sub"]:
                    raise ApiError(409, "Ese correo ya está vinculado a otra cuenta de Google.")
                connection.execute("UPDATE users SET google_sub = ? WHERE id = ?", (info["sub"], user["id"]))
            else:
                try:
                    cursor = connection.execute(
                        """INSERT INTO users
                           (email, password_hash, name, phone, role, active, must_change_password, password_login, google_sub, created_at)
                           VALUES (?, ?, ?, NULL, 'client', 1, 0, 0, ?, ?)""",
                        (info["email"], hash_password(secrets.token_urlsafe(32)), info["name"], info["sub"], stamp()),
                    )
                except sqlite3.IntegrityError:
                    raise ApiError(409, "Ese correo ya tiene una cuenta. Entra con la clave o vuelve a intentar.")
                user = connection.execute("SELECT * FROM users WHERE id = ?", (cursor.lastrowid,)).fetchone()
                audit(connection, user["id"], "auth.google_register", "user", str(user["id"]), {"role": "client"})
        if not user["active"]:
            raise ApiError(403, "Esta cuenta está desactivada.")
        if user["must_change_password"]:
            connection.execute("UPDATE users SET must_change_password = 0 WHERE id = ?", (user["id"],))
        connection.execute("UPDATE users SET failed_logins = 0, locked_until = NULL WHERE id = ?", (user["id"],))
        token, csrf = create_session(connection, user["id"])
        audit(connection, user["id"], "auth.google", "user", str(user["id"]), {})
        connection.commit()
        fresh = connection.execute("SELECT * FROM users WHERE id = ?", (user["id"],)).fetchone()
        self.send_api(200, {"user": user_public(fresh), "csrfToken": csrf}, set_cookie=token)

    def logout(self, connection: sqlite3.Connection) -> None:
        token = self.cookies().get("ub_session")
        found = load_session(connection, token)
        if found:
            require_csrf(found[0], self.headers.get("X-CSRF-Token"))
            connection.execute("DELETE FROM sessions WHERE token_hash = ?", (token_hash(token),))
            audit(connection, found[1]["id"], "auth.logout", "user", str(found[1]["id"]), {})
            connection.commit()
        self.send_api(200, {"ok": True}, clear_cookie=True)

    def me(self, connection: sqlite3.Connection) -> None:
        found = load_session(connection, self.cookies().get("ub_session"))
        if not found:
            self.send_api(200, {"user": None})
            return
        self.send_api(200, {"user": user_public(found[1]), "csrfToken": found[0]["csrf_token"]})

    def change_password(self, connection: sqlite3.Connection) -> None:
        user = self.guarded(connection, allow_password_change=True)
        data = self.read_json()
        current = data.get("currentPassword") if isinstance(data.get("currentPassword"), str) else ""
        new_password = data.get("newPassword") if isinstance(data.get("newPassword"), str) else ""
        stored = connection.execute("SELECT password_hash FROM users WHERE id = ?", (user["id"],)).fetchone()
        if not verify_password(current, stored["password_hash"]):
            raise ApiError(401, "La clave actual no coincide.")
        if len(new_password) < 12 or len(new_password) > 128 or new_password == current:
            raise ApiError(400, "La nueva clave debe tener al menos 12 caracteres y ser distinta.")
        connection.execute(
            "UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?",
            (hash_password(new_password), user["id"]),
        )
        connection.execute("DELETE FROM sessions WHERE user_id = ?", (user["id"],))
        token, csrf = create_session(connection, user["id"])
        audit(connection, user["id"], "auth.password", "user", str(user["id"]), {})
        connection.commit()
        fresh = connection.execute("SELECT * FROM users WHERE id = ?", (user["id"],)).fetchone()
        self.send_api(200, {"user": user_public(fresh), "csrfToken": csrf}, set_cookie=token)

    def patch_profile(self, connection: sqlite3.Connection) -> None:
        user = self.guarded(connection)
        data = self.read_json()
        name = clean_text(data.get("name", user["name"]), 70)
        phone = normalize_phone(clean_text(data.get("phone", user["phone"] or ""), 20))
        if not NAME_RE.match(name):
            raise ApiError(400, "El nombre no es válido.")
        if not phone:
            raise ApiError(400, "El celular no es válido. Escríbelo con 10 dígitos.")
        connection.execute("UPDATE users SET name = ?, phone = ? WHERE id = ?", (name, phone, user["id"]))
        audit(connection, user["id"], "profile.update", "user", str(user["id"]), {"phone": phone})
        connection.commit()
        fresh = connection.execute("SELECT * FROM users WHERE id = ?", (user["id"],)).fetchone()
        self.send_api(200, {"user": user_public(fresh)})

    def create_appointment(self, connection: sqlite3.Connection) -> None:
        user = self.guarded(connection, {"client"})
        if not rate_ok(BOOK_ATTEMPTS, user["id"], 8, 3600):
            raise ApiError(429, "Has pedido demasiadas reservas en poco tiempo.")
        data = self.read_json()
        if data.get("acceptedTerms") is not True:
            raise ApiError(400, "Debes aceptar los términos para reservar.")
        service = connection.execute("SELECT * FROM services WHERE id = ? AND active = 1", (data.get("serviceId"),)).fetchone()
        try:
            barber_id = int(data.get("barberId"))
        except (TypeError, ValueError):
            raise ApiError(400, "Elige un barbero.")
        barber = connection.execute("SELECT * FROM barbers WHERE id = ? AND active = 1", (barber_id,)).fetchone()
        date_text = clean_text(data.get("date"), 10)
        time_text = clean_text(data.get("time"), 5)
        if not service or not barber:
            raise ApiError(404, "Ese servicio o barbero no está disponible.")
        if not user["phone"]:
            raise ApiError(400, "Tu cuenta no tiene un celular de contacto.")
        if not slot_is_open(date_text, time_text, service["duration_minutes"], barber["rest_day"]):
            raise ApiError(409, "Ese horario ya no está disponible.")
        start_at = f"{date_text}T{time_text}"
        end_minutes = hhmm_to_minutes(time_text) + service["duration_minutes"]
        end_at = f"{date_text}T{minutes_to_hhmm(end_minutes)}"
        try:
            connection.execute("BEGIN IMMEDIATE")
            clash = connection.execute(
                """SELECT id FROM appointments
                   WHERE barber_id = ? AND status IN ('pending', 'confirmed')
                     AND start_at < ? AND end_at > ?""",
                (barber_id, end_at, start_at),
            ).fetchone()
            if clash:
                connection.execute("ROLLBACK")
                raise ApiError(409, "Ese horario acaba de ocuparse. Elige otro.")
            cursor = connection.execute(
                """INSERT INTO appointments
                   (client_id, barber_id, service_id, start_at, end_at, status, client_name, client_phone,
                    price, duration_minutes, terms_accepted_at, created_at)
                   VALUES (?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?)""",
                (user["id"], barber_id, service["id"], start_at, end_at, user["name"], user["phone"],
                 service["price"], service["duration_minutes"], stamp(), stamp()),
            )
            audit(connection, user["id"], "appointment.create", "appointment", str(cursor.lastrowid), {
                "barberId": barber_id, "serviceId": service["id"], "startAt": start_at,
            })
            connection.commit()
        except sqlite3.IntegrityError:
            connection.execute("ROLLBACK")
            raise ApiError(409, "Ese horario acaba de ocuparse. Elige otro.")
        appointment = connection.execute(APPOINTMENT_SELECT + " WHERE a.id = ?", (cursor.lastrowid,)).fetchone()
        self.send_api(201, {
            "appointment": appointment_payload(appointment, False),
            "whatsappUrl": whatsapp_url(barber["phone"], booking_message(connection, appointment, barber["name"], service["name"])),
        })

    def my_visits(self, connection: sqlite3.Connection) -> None:
        user = self.session_user(connection, {"client"})
        rows = connection.execute(APPOINTMENT_SELECT + " WHERE a.client_id = ? ORDER BY a.start_at DESC", (user["id"],)).fetchall()
        self.send_api(200, {"visits": [appointment_payload(row, False) for row in rows]})

    def cancel_visit(self, connection: sqlite3.Connection, raw_id: str) -> None:
        user = self.guarded(connection, {"client"})
        appointment = self.owned_appointment(connection, raw_id, user["id"])
        if not transition_allowed("client", appointment["status"], "cancelled_client", appointment["start_at"], False):
            raise ApiError(409, "Esa visita ya no se puede cancelar.")
        connection.execute("UPDATE appointments SET status = 'cancelled_client' WHERE id = ?", (appointment["id"],))
        audit(connection, user["id"], "appointment.cancel_client", "appointment", str(appointment["id"]), {})
        connection.commit()
        self.send_api(200, {"ok": True})

    def review_visit(self, connection: sqlite3.Connection, raw_id: str) -> None:
        user = self.guarded(connection, {"client"})
        appointment = self.owned_appointment(connection, raw_id, user["id"])
        if appointment["status"] != "completed":
            raise ApiError(409, "Solo puedes reseñar una visita ya atendida.")
        data = self.read_json()
        try:
            rating = int(data.get("rating"))
        except (TypeError, ValueError):
            rating = 0
        comment = clean_text(data.get("comment"), 500, newlines=True)
        if rating < 1 or rating > 5 or len(comment) < 8:
            raise ApiError(400, "Califica de 1 a 5 y escribe un comentario de al menos 8 caracteres.")
        try:
            connection.execute(
                "INSERT INTO reviews (appointment_id, client_id, barber_id, rating, comment, created_at) VALUES (?, ?, ?, ?, ?, ?)",
                (appointment["id"], user["id"], appointment["barber_id"], rating, comment, stamp()),
            )
        except sqlite3.IntegrityError:
            raise ApiError(409, "Esa visita ya tiene reseña.")
        audit(connection, user["id"], "review.create", "appointment", str(appointment["id"]), {"rating": rating})
        connection.commit()
        self.send_api(201, {"ok": True})

    def owned_appointment(self, connection: sqlite3.Connection, raw_id: str, client_id: int) -> sqlite3.Row:
        try:
            appointment_id = int(raw_id)
        except ValueError:
            raise ApiError(404, "No existe esa visita.")
        row = connection.execute("SELECT * FROM appointments WHERE id = ? AND client_id = ?", (appointment_id, client_id)).fetchone()
        if not row:
            raise ApiError(404, "No existe esa visita.")
        return row

    def worker_agenda(self, connection: sqlite3.Connection, upcoming: bool) -> None:
        user = self.session_user(connection, {"worker"})
        if not user["barber_id"]:
            raise ApiError(403, "Tu usuario no está ligado a una silla.")
        if upcoming:
            clause, order = "a.status IN ('pending', 'confirmed')", "ASC"
        else:
            clause, order = "a.status NOT IN ('pending', 'confirmed')", "DESC"
        rows = connection.execute(
            APPOINTMENT_SELECT + f" WHERE a.barber_id = ? AND {clause} ORDER BY a.start_at {order}",
            (user["barber_id"],),
        ).fetchall()
        self.send_api(200, {"visits": [appointment_payload(row, True) for row in rows]})

    def change_status(self, connection: sqlite3.Connection, raw_id: str, roles: set[str]) -> None:
        user = self.guarded(connection, roles)
        data = self.read_json()
        new_status = data.get("status")
        correction = bool(data.get("correction")) and user["role"] == "admin"
        allowed = {"confirmed", "completed", "no_show", "cancelled_barber"}
        if correction:
            allowed.add("confirmed")
        if new_status not in allowed:
            raise ApiError(400, "Ese estado no es válido.")
        try:
            appointment_id = int(raw_id)
        except ValueError:
            raise ApiError(404, "No existe esa cita.")
        appointment = connection.execute("SELECT * FROM appointments WHERE id = ?", (appointment_id,)).fetchone()
        if not appointment:
            raise ApiError(404, "No existe esa cita.")
        if user["role"] == "worker" and appointment["barber_id"] != user["barber_id"]:
            raise ApiError(403, "Esa cita no es de tu silla.")
        if not transition_allowed(user["role"], appointment["status"], new_status, appointment["start_at"], correction):
            raise ApiError(409, "Ese cambio de estado no está permitido.")
        try:
            connection.execute("UPDATE appointments SET status = ? WHERE id = ?", (new_status, appointment_id))
            audit(connection, user["id"], "appointment.status", "appointment", str(appointment_id), {
                "from": appointment["status"], "to": new_status, "correction": correction,
            })
            connection.commit()
        except sqlite3.IntegrityError:
            connection.rollback()
            raise ApiError(409, "Ese horario ya tiene otra cita activa.")
        self.send_api(200, {"ok": True})

    def admin_catalog(self, connection: sqlite3.Connection) -> None:
        self.session_user(connection, {"admin"})
        barbers = connection.execute(
            "SELECT id, name, phone, rest_day, active FROM barbers ORDER BY sort_order"
        ).fetchall()
        services = connection.execute(
            "SELECT id, name, duration_minutes, price, active FROM services ORDER BY sort_order"
        ).fetchall()
        self.send_api(200, {
            "barbers": [dict(row) for row in barbers],
            "services": [dict(row) for row in services],
            "depositPercent": setting(connection, "deposit_percent"),
            "compensationText": setting(connection, "compensation_text"),
        })

    def admin_visits(self, connection: sqlite3.Connection) -> None:
        self.session_user(connection, {"admin"})
        rows = connection.execute(APPOINTMENT_SELECT + " ORDER BY a.start_at DESC LIMIT 200").fetchall()
        self.send_api(200, {"visits": [appointment_payload(row, True) for row in rows]})

    def admin_users(self, connection: sqlite3.Connection) -> None:
        self.session_user(connection, {"admin"})
        rows = connection.execute(
            "SELECT id, email, name, phone, role, barber_id, active, must_change_password, created_at FROM users ORDER BY id"
        ).fetchall()
        self.send_api(200, {"users": [dict(row) for row in rows]})

    def create_worker(self, connection: sqlite3.Connection) -> None:
        admin = self.guarded(connection, {"admin"})
        data = self.read_json()
        name = clean_text(data.get("name"), 70)
        email = clean_text(data.get("email"), 254).lower()
        try:
            barber_id = int(data.get("barberId"))
        except (TypeError, ValueError):
            raise ApiError(400, "Elige la silla del trabajador.")
        if not NAME_RE.match(name) or not valid_email(email):
            raise ApiError(400, "Revisa el nombre y el correo.")
        if not connection.execute("SELECT id FROM barbers WHERE id = ?", (barber_id,)).fetchone():
            raise ApiError(404, "Ese barbero no existe.")
        if connection.execute("SELECT id FROM users WHERE barber_id = ? AND role = 'worker'", (barber_id,)).fetchone():
            raise ApiError(409, "Esa silla ya tiene un usuario.")
        temporary = "".join(secrets.choice("ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789") for _ in range(16))
        try:
            cursor = connection.execute(
                """INSERT INTO users
                   (email, password_hash, name, phone, role, barber_id, active, must_change_password, created_at)
                   VALUES (?, ?, ?, NULL, 'worker', ?, 1, 1, ?)""",
                (email, hash_password(temporary), name, barber_id, stamp()),
            )
        except sqlite3.IntegrityError:
            raise ApiError(409, "Ese correo ya tiene una cuenta.")
        audit(connection, admin["id"], "worker.create", "user", str(cursor.lastrowid), {"barberId": barber_id})
        connection.commit()
        self.send_api(201, {"userId": cursor.lastrowid, "temporaryPassword": temporary})

    def patch_user(self, connection: sqlite3.Connection, raw_id: str) -> None:
        admin = self.guarded(connection, {"admin"})
        data = self.read_json()
        try:
            user_id = int(raw_id)
        except ValueError:
            raise ApiError(404, "No existe ese usuario.")
        target = connection.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
        if not target:
            raise ApiError(404, "No existe ese usuario.")
        if "active" not in data:
            raise ApiError(400, "No hay cambios permitidos en esa solicitud.")
        active = 1 if data.get("active") else 0
        if target["role"] == "admin" and active == 0:
            others = connection.execute("SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND active = 1 AND id != ?", (user_id,)).fetchone()["n"]
            if others == 0:
                raise ApiError(409, "No puedes desactivar al último admin.")
        connection.execute("UPDATE users SET active = ? WHERE id = ?", (active, user_id))
        if active == 0:
            connection.execute("DELETE FROM sessions WHERE user_id = ?", (user_id,))
        audit(connection, admin["id"], "user.active", "user", str(user_id), {"active": active})
        connection.commit()
        self.send_api(200, {"ok": True})

    def patch_barber(self, connection: sqlite3.Connection, raw_id: str) -> None:
        admin = self.guarded(connection, {"admin"})
        data = self.read_json()
        try:
            barber_id = int(raw_id)
        except ValueError:
            raise ApiError(404, "No existe ese barbero.")
        barber = connection.execute("SELECT * FROM barbers WHERE id = ?", (barber_id,)).fetchone()
        if not barber:
            raise ApiError(404, "No existe ese barbero.")
        phone = normalize_phone(clean_text(data.get("phone", barber["phone"]), 20))
        if not phone:
            raise ApiError(400, "El celular del barbero no es válido.")
        rest_day = data.get("restDay", barber["rest_day"])
        if rest_day in ("", None):
            rest_day = None
        else:
            try:
                rest_day = int(rest_day)
            except (TypeError, ValueError):
                raise ApiError(400, "El día de descanso no es válido.")
            if rest_day < 0 or rest_day > 6:
                raise ApiError(400, "El día de descanso no es válido.")
        active = 1 if data.get("active", barber["active"]) else 0
        connection.execute(
            "UPDATE barbers SET phone = ?, rest_day = ?, active = ? WHERE id = ?",
            (phone, rest_day, active, barber_id),
        )
        audit(connection, admin["id"], "barber.update", "barber", str(barber_id), {"restDay": rest_day, "active": active})
        connection.commit()
        self.send_api(200, {"ok": True})

    def patch_service(self, connection: sqlite3.Connection, service_id: str) -> None:
        admin = self.guarded(connection, {"admin"})
        service_id = clean_text(service_id, 40)
        service = connection.execute("SELECT * FROM services WHERE id = ?", (service_id,)).fetchone()
        if not service:
            raise ApiError(404, "No existe ese servicio.")
        data = self.read_json()
        try:
            duration = int(data.get("durationMinutes", service["duration_minutes"]))
            price = int(data.get("price", service["price"]))
        except (TypeError, ValueError):
            raise ApiError(400, "Precio o duración no válidos.")
        if duration < 15 or duration > 180 or price < 0 or price > 500000:
            raise ApiError(400, "Precio o duración fuera de rango.")
        name = clean_text(data.get("name", service["name"]), 80) or service["name"]
        active = 1 if data.get("active", service["active"]) else 0
        connection.execute(
            "UPDATE services SET name = ?, duration_minutes = ?, price = ?, active = ? WHERE id = ?",
            (name, duration, price, active, service_id),
        )
        audit(connection, admin["id"], "service.update", "service", service_id, {
            "durationMinutes": duration, "price": price, "active": active,
        })
        connection.commit()
        self.send_api(200, {"ok": True})

    def patch_settings(self, connection: sqlite3.Connection) -> None:
        admin = self.guarded(connection, {"admin"})
        data = self.read_json()
        raw = data.get("depositPercent")
        if raw in ("", None):
            percent = ""
        else:
            try:
                value = int(raw)
            except (TypeError, ValueError):
                raise ApiError(400, "El porcentaje no es válido.")
            if value < 1 or value > 90:
                raise ApiError(400, "El porcentaje debe estar entre 1 y 90, o vacío.")
            percent = str(value)
        compensation = clean_text(data.get("compensationText", ""), 180)
        connection.execute("UPDATE settings SET value = ? WHERE key = 'deposit_percent'", (percent,))
        connection.execute("UPDATE settings SET value = ? WHERE key = 'compensation_text'", (compensation,))
        audit(connection, admin["id"], "settings.update", "settings", "shop", {"depositPercent": percent})
        connection.commit()
        self.send_api(200, {"ok": True})

    def admin_audit(self, connection: sqlite3.Connection) -> None:
        self.session_user(connection, {"admin"})
        rows = connection.execute(
            "SELECT id, actor_id, action, entity, entity_id, detail, created_at FROM audit_log ORDER BY id DESC LIMIT 100"
        ).fetchall()
        self.send_api(200, {"events": [dict(row) for row in rows]})


def main() -> None:
    init_db()
    server = ThreadingHTTPServer((HOST, PORT), Handler)
    print(f"UrbanBarber en http://{HOST}:{PORT}")
    if HOST == "0.0.0.0":
        print("Aviso: el servidor está expuesto en la red. Úsalo solo en una red de confianza y, en producción, detrás de HTTPS.")
    server.serve_forever()


if __name__ == "__main__":
    main()
