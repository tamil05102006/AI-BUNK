# AI BUNK — Smart Digital Fuel Management System

A responsive dual-format (**Website + Installable Mobile App / PWA**) smart digital petrol bunk management platform built with a **Deep Velvet Wine / Soft Blush Pearl / Warm Cream / Polished Rose Gold** theme, paired with a separate **`/admintamil`** Administrator Console and a production-structured **Python Flask + MySQL** backend.

## Features
- **Dual Format (Website + App/PWA):** Installable via `manifest.json` + `sw.js`, plus a 1-click **App View / Web View** toggle in the header and mobile bottom navigation bar.
- **5-Second Welcome Splash (`index.html`)** auto-redirecting to the main dashboard (`home.html`).
- **Fuel Calculator (`choose-fuel.html`):** Petrol/Diesel radio selection with live bidirectional Liters ↔ ₹ calculation.
- **Location-Based Fuel Bunks (`fuel-bunks.html`):** Anthiyur, Bhavani, Erode + admin-added locations with configurable sample prices, availability, last-updated timestamps, and per-bunk UPI IDs.
- **Strict Payment Verification (`payment-method.html` & `payment-summary.html`):**
  - Displays admin-uploaded per-bunk **UPI QR Code** and registered UPI ID.
  - FASTag card/balance verification (`AMOUNT NOT AVAILABLE IN YOUR FASTAG`).
  - Transaction statuses (`PENDING`, `SUCCESS`, `FAILED`, `CANCELLED`, `EXPIRED`) with duplicate-payment protection.
  - Fuel dispensing (`fuel-filling-status.html`) stays locked until verified `SUCCESS`.
- **FASTag Recharge & Offers (`fastag-recharge.html`, `offers-rewards.html`):** Monthly plans (`₹5,000` ₹2/L, `₹10,000` ₹4/L), Yearly Unlimited Subscription (`₹50,000`, FASTag ONLY), and `10%` UPI-only discount (incompatible offers never combined).
- **Digital Bill & History (`digital-bill.html`, `transaction-history.html`):** Printable/PDF receipts generated strictly for verified transactions, plus searchable/filterable ledger & CSV export.
- **Customer Email Auth & Profile (`login.html`, `register.html`, `customer-profile.html`).**
- **Separate Admin Portal (`/admintamil`):** Restricted email/password login, live Website Logo Upload & global sync, Locations & Fuel Bunks manager, per-bunk UPI QR Code upload, full **Offer & Plan Add/Edit/Delete CRUD**, customer/FASTag test account panel, dispensing monitor, and activity logs.

## Production Backend (`backend/`)
Includes a complete 20-table MySQL schema (`backend/schema.sql`) and Flask REST API (`backend/app.py`):
```bash
pip install -r backend/requirements.txt
cp backend/.env.example backend/.env
# Load backend/schema.sql into MySQL 8+, then:
python backend/app.py
```

## Notes
- Hosted on Vercel as an interactive frontend simulation with `localStorage` persistence and clearly labelled simulated payment verification & dispensing.
- Configure signed payment gateway webhooks (UPI) and authorized FASTag provider APIs in `backend/.env` before handling real money.
