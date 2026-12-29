"""
AI BUNK — Smart Digital Fuel Management System
Production-structured Python Flask REST API Backend (MySQL + RBAC + Gateway Verification)

Run locally once Python 3.10+ and MySQL 8+ are installed:
  pip install -r backend/requirements.txt
  cp backend/.env.example backend/.env
  python backend/app.py
"""

import os
import secrets
from datetime import datetime, timedelta
from functools import wraps
from io import BytesIO
from pathlib import Path

from dotenv import load_dotenv
from flask import Flask, jsonify, request, send_file, send_from_directory, session
from werkzeug.security import check_password_hash, generate_password_hash
from werkzeug.utils import secure_filename

import mysql.connector
from mysql.connector import pooling

load_dotenv(Path(__file__).with_name(".env"))

BASE_DIR = Path(__file__).resolve().parent.parent
UPLOAD_DIR = Path(__file__).resolve().parent / "uploads"
LOGO_DIR = UPLOAD_DIR / "logos"
QR_DIR = UPLOAD_DIR / "qr_codes"
for d in (LOGO_DIR, QR_DIR):
    d.mkdir(parents=True, exist_ok=True)

ALLOWED_EXTENSIONS = {"png", "jpg", "jpeg", "webp", "svg"}

app = Flask(__name__, static_folder=str(BASE_DIR), static_url_path="")
app.secret_key = os.getenv("FLASK_SECRET_KEY") or secrets.token_hex(32)
app.config.update(
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SAMESITE="Lax",
    SESSION_COOKIE_SECURE=os.getenv("FLASK_ENV") == "production",
    MAX_CONTENT_LENGTH=5 * 1024 * 1024,  # 5 MB uploads
)

db_pool = None


def get_db():
    global db_pool
    if db_pool is None:
        db_pool = pooling.MySQLConnectionPool(
            pool_name="ai_bunk_pool",
            pool_size=5,
            host=os.getenv("MYSQL_HOST", "127.0.0.1"),
            port=int(os.getenv("MYSQL_PORT", "3306")),
            user=os.getenv("MYSQL_USER", "root"),
            password=os.getenv("MYSQL_PASSWORD", ""),
            database=os.getenv("MYSQL_DATABASE", "ai_bunk"),
        )
    return db_pool.get_connection()


def allowed_file(filename: str) -> bool:
    return "." in filename and filename.rsplit(".", 1)[1].lower() in ALLOWED_EXTENSIONS


def log_admin_activity(conn, admin_id: int, activity: str):
    cur = conn.cursor()
    cur.execute(
        "INSERT INTO admin_activity_logs (admin_id, activity) VALUES (%s, %s)",
        (admin_id, activity[:500]),
    )
    cur.close()


def require_user(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        if not session.get("user_id"):
            return jsonify({"error": "Customer authentication required."}), 401
        return fn(*args, **kwargs)
    return wrapper


def require_admin(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        if not session.get("admin_id") or session.get("role") not in ("SUPER_ADMIN", "OPERATOR"):
            return jsonify({"error": "Admin authorization required."}), 403
        return fn(*args, **kwargs)
    return wrapper


# -------------------- Static & Separate /admintamil Routes --------------------

@app.route("/")
def serve_splash():
    return send_from_directory(BASE_DIR, "index.html")


@app.route("/admintamil")
@app.route("/admintamil/")
def serve_admin_portal():
    """Separate Admin Login & Console route."""
    return send_from_directory(BASE_DIR, "admintamil.html")


@app.route("/uploads/<path:filename>")
def serve_upload(filename):
    return send_from_directory(UPLOAD_DIR, filename)


# -------------------- Public Synchronized Settings & Catalog --------------------

@app.route("/api/public/settings", methods=["GET"])
def public_settings():
    conn = get_db()
    try:
        cur = conn.cursor(dictionary=True)
        cur.execute("SELECT website_logo_url, fastag_recharge_upi_id, updated_at FROM admin_settings ORDER BY id DESC LIMIT 1")
        settings = cur.fetchone() or {}
        cur.execute("SELECT id, name, district FROM locations WHERE is_active = TRUE ORDER BY name")
        locations = cur.fetchall()
        cur.execute(
            """
            SELECT b.id, b.name, b.address, b.fuel_available, l.name AS location,
                   q.upi_id, q.qr_image_url,
                   MAX(CASE WHEN ft.code = 'PETROL' THEN fp.price_per_liter END) AS petrol_price,
                   MAX(CASE WHEN ft.code = 'DIESEL' THEN fp.price_per_liter END) AS diesel_price,
                   MAX(fp.updated_at) AS last_updated
            FROM fuel_bunks b
            JOIN locations l ON l.id = b.location_id
            LEFT JOIN upi_qr_codes q ON q.bunk_id = b.id AND q.is_active = TRUE
            LEFT JOIN fuel_prices fp ON fp.bunk_id = b.id
            LEFT JOIN fuel_types ft ON ft.id = fp.fuel_type_id
            WHERE b.is_active = TRUE
            GROUP BY b.id, b.name, b.address, b.fuel_available, l.name, q.upi_id, q.qr_image_url
            ORDER BY l.name, b.name
            """
        )
        bunks = cur.fetchall()
        cur.execute("SELECT * FROM offers WHERE is_active = TRUE")
        offers = cur.fetchall()
        cur.execute("SELECT * FROM recharge_plans WHERE is_active = TRUE ORDER BY amount ASC")
        plans = cur.fetchall()
        return jsonify({
            "settings": settings,
            "locations": locations,
            "bunks": bunks,
            "offers": offers,
            "plans": plans,
        })
    finally:
        conn.close()


# -------------------- Customer Authentication --------------------

@app.route("/api/auth/register", methods=["POST"])
def register_customer():
    data = request.get_json(force=True)
    full_name = (data.get("full_name") or "").strip()
    email = (data.get("email") or "").strip().lower()
    mobile = (data.get("mobile") or "").strip()
    password = data.get("password") or ""
    confirm = data.get("confirm_password") or ""
    vehicle = (data.get("vehicle_number") or "").strip().upper()

    if not all([full_name, email, mobile, password, vehicle]) or "@" not in email:
        return jsonify({"error": "All registration fields are required with a valid email."}), 400
    if password != confirm or len(password) < 8:
        return jsonify({"error": "Passwords must match and be at least 8 characters."}), 400

    pw_hash = generate_password_hash(password)
    verify_token = secrets.token_urlsafe(32)
    conn = get_db()
    try:
        cur = conn.cursor()
        cur.execute(
            "INSERT INTO users (full_name, email, mobile, vehicle_number) VALUES (%s, %s, %s, %s)",
            (full_name, email, mobile, vehicle),
        )
        user_id = cur.lastrowid
        cur.execute(
            "INSERT INTO user_authentication (user_id, email, password_hash, email_verified, verification_token) VALUES (%s, %s, %s, FALSE, %s)",
            (user_id, email, pw_hash, verify_token),
        )
        fastag_no = f"FASTAG-{secrets.randbelow(9000)+1000}-{secrets.randbelow(9000)+1000}"
        cur.execute(
            "INSERT INTO fastag_accounts (user_id, fastag_number, balance, is_test_account) VALUES (%s, %s, 0.00, TRUE)",
            (user_id, fastag_no),
        )
        conn.commit()
        session["user_id"] = user_id
        return jsonify({"message": "Account created. Please verify your email.", "user_id": user_id, "fastag_number": fastag_no}), 201
    except mysql.connector.IntegrityError:
        conn.rollback()
        return jsonify({"error": "Email address is already registered."}), 409
    finally:
        conn.close()


@app.route("/api/auth/login", methods=["POST"])
def login_customer():
    data = request.get_json(force=True)
    email = (data.get("email") or "").strip().lower()
    password = data.get("password") or ""
    conn = get_db()
    try:
        cur = conn.cursor(dictionary=True)
        cur.execute(
            """
            SELECT u.id, u.full_name, u.email, u.mobile, u.vehicle_number, a.password_hash, a.email_verified
            FROM users u
            JOIN user_authentication a ON a.user_id = u.id
            WHERE a.email = %s AND u.status = 'ACTIVE'
            """,
            (email,),
        )
        row = cur.fetchone()
        if not row or not check_password_hash(row["password_hash"], password):
            return jsonify({"error": "Invalid email or password."}), 401
        session.clear()
        session["user_id"] = row["id"]
        row.pop("password_hash", None)
        return jsonify({"user": row})
    finally:
        conn.close()


@app.route("/api/auth/forgot-password", methods=["POST"])
def forgot_password():
    email = ((request.get_json(force=True) or {}).get("email") or "").strip().lower()
    token = secrets.token_urlsafe(24)
    expires = datetime.utcnow() + timedelta(minutes=30)
    conn = get_db()
    try:
        cur = conn.cursor()
        cur.execute(
            "UPDATE user_authentication SET reset_token = %s, reset_expires_at = %s WHERE email = %s",
            (token, expires, email),
        )
        conn.commit()
        # Send token via configured SMTP / email service in production; never expose token in HTTP response.
        return jsonify({"message": "If that email is registered, a password reset link has been sent."})
    finally:
        conn.close()


@app.route("/api/auth/logout", methods=["POST"])
def logout():
    session.clear()
    return jsonify({"message": "Logged out."})


# -------------------- Admin Auth (/admintamil API) --------------------

@app.route("/api/admin/login", methods=["POST"])
def admin_login():
    data = request.get_json(force=True)
    email = (data.get("email") or "").strip().lower()
    password = data.get("password") or ""
    allowed_email = os.getenv("ADMIN_ALLOWED_EMAIL", "tamil05102006@gmail.com").strip().lower()
    if email != allowed_email:
        return jsonify({"error": "Unauthorized administrator email."}), 403
    conn = get_db()
    try:
        cur = conn.cursor(dictionary=True)
        cur.execute("SELECT * FROM admin WHERE email = %s AND is_active = TRUE", (email,))
        adm = cur.fetchone()
        if not adm or not check_password_hash(adm["password_hash"], password):
            return jsonify({"error": "Unauthorized admin credentials."}), 401
        session.clear()
        session["admin_id"] = adm["id"]
        session["role"] = adm["role"]
        cur.execute("UPDATE admin SET last_login_at = NOW() WHERE id = %s", (adm["id"],))
        log_admin_activity(conn, adm["id"], "Admin signed in.")
        conn.commit()
        return jsonify({"admin": {"id": adm["id"], "email": adm["email"], "role": adm["role"]}})
    finally:
        conn.close()


# -------------------- Admin Logo Upload & Sync --------------------

@app.route("/api/admin/logo", methods=["POST", "DELETE"])
@require_admin
def manage_logo():
    conn = get_db()
    try:
        cur = conn.cursor()
        if request.method == "DELETE":
            cur.execute("UPDATE admin_settings SET website_logo_url = NULL, updated_by = %s", (session["admin_id"],))
            log_admin_activity(conn, session["admin_id"], "Removed website logo.")
            conn.commit()
            return jsonify({"website_logo_url": None})

        file = request.files.get("logo")
        if not file or not file.filename or not allowed_file(file.filename):
            return jsonify({"error": "Upload a valid PNG, JPG, WEBP, or SVG logo image."}), 400
        ext = file.filename.rsplit(".", 1)[1].lower()
        safe_name = f"logo_{secrets.token_hex(8)}.{ext}"
        file.save(LOGO_DIR / safe_name)
        logo_url = f"/uploads/logos/{safe_name}"
        cur.execute(
            "UPDATE admin_settings SET website_logo_url = %s, updated_by = %s",
            (logo_url, session["admin_id"]),
        )
        log_admin_activity(conn, session["admin_id"], f"Updated website logo ({safe_name}).")
        conn.commit()
        return jsonify({"website_logo_url": logo_url})
    finally:
        conn.close()


# -------------------- Admin Per-Bunk UPI QR Code Upload --------------------

@app.route("/api/admin/bunks/<int:bunk_id>/upi-qr", methods=["POST", "DELETE"])
@require_admin
def manage_bunk_qr(bunk_id: int):
    conn = get_db()
    try:
        cur = conn.cursor()
        if request.method == "DELETE":
            cur.execute("UPDATE upi_qr_codes SET qr_image_url = NULL WHERE bunk_id = %s", (bunk_id,))
            log_admin_activity(conn, session["admin_id"], f"Removed UPI QR code for bunk #{bunk_id}.")
            conn.commit()
            return jsonify({"qr_image_url": None})

        upi_id = (request.form.get("upi_id") or "").strip()
        if not upi_id or "@" not in upi_id:
            return jsonify({"error": "A valid registered UPI ID is required."}), 400

        qr_url = None
        file = request.files.get("qr_image")
        if file and file.filename:
            if not allowed_file(file.filename):
                return jsonify({"error": "Invalid QR image format."}), 400
            ext = file.filename.rsplit(".", 1)[1].lower()
            safe_name = f"bunk_{bunk_id}_{secrets.token_hex(6)}.{ext}"
            file.save(QR_DIR / safe_name)
            qr_url = f"/uploads/qr_codes/{safe_name}"

        cur.execute(
            """
            INSERT INTO upi_qr_codes (bunk_id, upi_id, qr_image_url, is_active)
            VALUES (%s, %s, %s, TRUE)
            ON DUPLICATE KEY UPDATE upi_id = VALUES(upi_id),
              qr_image_url = COALESCE(VALUES(qr_image_url), qr_image_url),
              is_active = TRUE
            """,
            (bunk_id, upi_id, qr_url),
        )
        log_admin_activity(conn, session["admin_id"], f"Updated UPI QR/ID for bunk #{bunk_id} ({upi_id}).")
        conn.commit()
        return jsonify({"bunk_id": bunk_id, "upi_id": upi_id, "qr_image_url": qr_url})
    finally:
        conn.close()


# -------------------- Strict Payment Verification & Dispensing --------------------

@app.route("/api/payments/verify", methods=["POST"])
@require_user
def verify_payment():
    """
    Production contract: verify payment ONLY against an authorized UPI payment gateway
    webhook/signature OR authorized FASTag provider API response. Never trust client-supplied
    screenshots, QR scans, or manual transaction IDs as proof of payment.
    """
    data = request.get_json(force=True)
    tx_id = (data.get("transaction_id") or "").strip()
    if not tx_id:
        return jsonify({"error": "transaction_id is required."}), 400

    conn = get_db()
    try:
        cur = conn.cursor(dictionary=True)
        cur.execute(
            "SELECT * FROM transactions WHERE id = %s AND user_id = %s",
            (tx_id, session["user_id"]),
        )
        tx = cur.fetchone()
        if not tx:
            return jsonify({"error": "Transaction not found."}), 404

        if tx["status"] == "SUCCESS":
            return jsonify({"status": "SUCCESS", "message": "Already verified (duplicate prevented)."})

        # TODO: Replace with signed Razorpay/Cashfree/NPCI UPI webhook lookup or NETC FASTag API debit verification.
        return jsonify({
            "transaction_id": tx_id,
            "status": "PENDING",
            "message": "Configure authorized payment gateway / FASTag provider credentials in .env to perform live verification.",
        }), 202
    finally:
        conn.close()


@app.route("/api/dispensing/start", methods=["POST"])
@require_user
def start_dispensing():
    """Refuses to start fuel dispensing unless backend payment verification is SUCCESS."""
    tx_id = ((request.get_json(force=True) or {}).get("transaction_id") or "").strip()
    conn = get_db()
    try:
        cur = conn.cursor(dictionary=True)
        cur.execute(
            """
            SELECT pv.id AS verification_id, t.liters, t.status
            FROM transactions t
            JOIN payment_verifications pv ON pv.transaction_id = t.id
            WHERE t.id = %s AND t.user_id = %s AND pv.verification_status = 'SUCCESS'
            LIMIT 1
            """,
            (tx_id, session["user_id"]),
        )
        verified = cur.fetchone()
        if not verified:
            return jsonify({"error": "Dispensing blocked: payment has not been verified by the gateway."}), 403

        cur.execute(
            """
            INSERT INTO fuel_dispensing (transaction_id, target_liters, status, authorized_by_payment_id, started_at)
            VALUES (%s, %s, 'STARTED', %s, NOW())
            ON DUPLICATE KEY UPDATE status = 'STARTED', started_at = NOW()
            """,
            (tx_id, verified["liters"], verified["verification_id"]),
        )
        conn.commit()
        return jsonify({"transaction_id": tx_id, "dispensing_status": "STARTED", "simulated": True})
    finally:
        conn.close()


@app.route("/api/receipts/<tx_id>/pdf", methods=["GET"])
@require_user
def download_receipt_pdf(tx_id: str):
    """Generates a downloadable PDF receipt ONLY for verified SUCCESS transactions."""
    from reportlab.lib.pagesizes import A4
    from reportlab.pdfgen import canvas

    conn = get_db()
    try:
        cur = conn.cursor(dictionary=True)
        cur.execute(
            """
            SELECT t.*, u.full_name, b.name AS bunk_name, l.name AS location_name, ft.display_name AS fuel_name
            FROM transactions t
            JOIN users u ON u.id = t.user_id
            JOIN fuel_bunks b ON b.id = t.bunk_id
            JOIN locations l ON l.id = t.location_id
            JOIN fuel_types ft ON ft.id = t.fuel_type_id
            WHERE t.id = %s AND t.user_id = %s AND t.status = 'SUCCESS'
            """,
            (tx_id, session["user_id"]),
        )
        tx = cur.fetchone()
        if not tx:
            return jsonify({"error": "Verified receipt not found."}), 404

        buf = BytesIO()
        c = canvas.Canvas(buf, pagesize=A4)
        c.setFont("Helvetica-Bold", 18)
        c.drawCentredString(297, 790, "AI BUNK")
        c.setFont("Helvetica", 11)
        c.drawCentredString(297, 770, "SMART DIGITAL FUEL SYSTEM")
        y = 730
        for label, val in [
            ("Customer Name", tx["full_name"]),
            ("Transaction ID", tx["id"]),
            ("Date / Time", str(tx["created_at"])),
            ("Location", tx["location_name"]),
            ("Petrol Bunk", tx["bunk_name"]),
            ("Fuel Type", tx["fuel_name"]),
            ("Price Per Liter", f"INR {tx['price_per_liter']}"),
            ("Total Liters", f"{tx['liters']} L"),
            ("Original Amount", f"INR {tx['original_amount']}"),
            ("Discount", f"- INR {tx['discount_amount']}"),
            ("Payment Method", tx["payment_method"]),
            ("Total Amount Paid", f"INR {tx['final_amount']}"),
        ]:
            c.drawString(80, y, f"{label}:")
            c.drawString(240, y, str(val))
            y -= 24
        c.setFont("Helvetica-Bold", 12)
        c.drawCentredString(297, y - 30, "THANK YOU! VISIT AI BUNK AGAIN")
        c.showPage()
        c.save()
        buf.seek(0)
        return send_file(buf, as_attachment=True, download_name=f"{tx_id}.pdf", mimetype="application/pdf")
    finally:
        conn.close()


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=int(os.getenv("PORT", "5000")), debug=os.getenv("FLASK_ENV") != "production")
