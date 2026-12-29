-- AI BUNK — Complete MySQL Schema (20 Tables)
-- Covers Sections 18 & 21.I with primary keys, foreign keys, unique constraints, and indexes.

CREATE DATABASE IF NOT EXISTS ai_bunk CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE ai_bunk;

-- 1. users
CREATE TABLE users (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  full_name VARCHAR(120) NOT NULL,
  email VARCHAR(160) NOT NULL UNIQUE,
  mobile VARCHAR(20) NOT NULL,
  vehicle_number VARCHAR(30) NOT NULL,
  status ENUM('ACTIVE', 'SUSPENDED') NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_users_vehicle (vehicle_number)
) ENGINE=InnoDB;

-- 2. user_authentication (Section 21.I)
CREATE TABLE user_authentication (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL UNIQUE,
  email VARCHAR(160) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  email_verified BOOLEAN NOT NULL DEFAULT FALSE,
  verification_token VARCHAR(128) NULL,
  reset_token VARCHAR(128) NULL,
  reset_expires_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_user_auth_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 3. admin
CREATE TABLE admin (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  full_name VARCHAR(120) NOT NULL,
  email VARCHAR(160) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('SUPER_ADMIN', 'OPERATOR') NOT NULL DEFAULT 'SUPER_ADMIN',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  last_login_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- 4. admin_settings (Section 21.I)
CREATE TABLE admin_settings (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  website_logo_url VARCHAR(512) NULL,
  fastag_recharge_upi_id VARCHAR(120) NOT NULL DEFAULT 'tamil05102006@okicici',
  updated_by BIGINT UNSIGNED NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_admin_settings_admin FOREIGN KEY (updated_by) REFERENCES admin(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- 5. admin_activity_logs (Section 21.I)
CREATE TABLE admin_activity_logs (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  admin_id BIGINT UNSIGNED NOT NULL,
  activity VARCHAR(500) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_admin_logs_admin (admin_id, created_at),
  CONSTRAINT fk_admin_logs_admin FOREIGN KEY (admin_id) REFERENCES admin(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 6. locations
CREATE TABLE locations (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL UNIQUE,
  district VARCHAR(100) NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- 7. fuel_bunks
CREATE TABLE fuel_bunks (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  location_id INT UNSIGNED NOT NULL,
  name VARCHAR(150) NOT NULL,
  address VARCHAR(255) NULL,
  fuel_available BOOLEAN NOT NULL DEFAULT TRUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_bunks_location (location_id),
  CONSTRAINT fk_bunks_location FOREIGN KEY (location_id) REFERENCES locations(id) ON DELETE RESTRICT
) ENGINE=InnoDB;

-- 8. fuel_types
CREATE TABLE fuel_types (
  id TINYINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(20) NOT NULL UNIQUE,
  display_name VARCHAR(50) NOT NULL
) ENGINE=InnoDB;

-- 9. fuel_prices (separate configurable rates per bunk and fuel type)
CREATE TABLE fuel_prices (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  bunk_id BIGINT UNSIGNED NOT NULL,
  fuel_type_id TINYINT UNSIGNED NOT NULL,
  price_per_liter DECIMAL(10, 2) NOT NULL,
  is_sample_price BOOLEAN NOT NULL DEFAULT TRUE,
  updated_by BIGINT UNSIGNED NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_bunk_fuel_type (bunk_id, fuel_type_id),
  CONSTRAINT fk_prices_bunk FOREIGN KEY (bunk_id) REFERENCES fuel_bunks(id) ON DELETE CASCADE,
  CONSTRAINT fk_prices_fuel_type FOREIGN KEY (fuel_type_id) REFERENCES fuel_types(id) ON DELETE RESTRICT,
  CONSTRAINT fk_prices_admin FOREIGN KEY (updated_by) REFERENCES admin(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- 10. upi_qr_codes (Section 21.I)
CREATE TABLE upi_qr_codes (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  bunk_id BIGINT UNSIGNED NOT NULL UNIQUE,
  upi_id VARCHAR(120) NOT NULL,
  qr_image_url VARCHAR(512) NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_upi_qr_bunk FOREIGN KEY (bunk_id) REFERENCES fuel_bunks(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 11. fastag_accounts
CREATE TABLE fastag_accounts (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL UNIQUE,
  fastag_number VARCHAR(64) NOT NULL UNIQUE,
  provider_name VARCHAR(80) NOT NULL DEFAULT 'SIMULATED_NETC_PROVIDER',
  balance DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  status ENUM('ACTIVE', 'BLOCKED', 'LOW_BALANCE') NOT NULL DEFAULT 'ACTIVE',
  is_test_account BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_fastag_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 12. recharge_plans
CREATE TABLE recharge_plans (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(40) NOT NULL UNIQUE,
  name VARCHAR(120) NOT NULL,
  amount DECIMAL(10, 2) NOT NULL,
  discount_per_liter DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
  validity_days INT UNSIGNED NOT NULL,
  is_unlimited BOOLEAN NOT NULL DEFAULT FALSE,
  payment_method_only ENUM('FASTAG') NOT NULL DEFAULT 'FASTAG',
  terms TEXT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- 13. fastag_recharges
CREATE TABLE fastag_recharges (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  fastag_account_id BIGINT UNSIGNED NOT NULL,
  plan_id INT UNSIGNED NULL,
  amount DECIMAL(10, 2) NOT NULL,
  upi_id VARCHAR(120) NOT NULL,
  gateway_reference VARCHAR(128) NULL UNIQUE,
  status ENUM('PENDING', 'SUCCESS', 'FAILED', 'CANCELLED', 'EXPIRED') NOT NULL DEFAULT 'PENDING',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  verified_at DATETIME NULL,
  CONSTRAINT fk_recharge_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_recharge_fastag FOREIGN KEY (fastag_account_id) REFERENCES fastag_accounts(id) ON DELETE CASCADE,
  CONSTRAINT fk_recharge_plan FOREIGN KEY (plan_id) REFERENCES recharge_plans(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- 14. subscriptions
CREATE TABLE subscriptions (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  fastag_account_id BIGINT UNSIGNED NOT NULL,
  plan_id INT UNSIGNED NOT NULL,
  start_date DATE NOT NULL,
  expiry_date DATE NOT NULL,
  status ENUM('ACTIVE', 'EXPIRED', 'CANCELLED') NOT NULL DEFAULT 'ACTIVE',
  daily_safety_cap_liters DECIMAL(10, 2) NULL,
  terms_accepted_at DATETIME NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_subs_user_status (user_id, status),
  CONSTRAINT fk_sub_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_sub_fastag FOREIGN KEY (fastag_account_id) REFERENCES fastag_accounts(id) ON DELETE CASCADE,
  CONSTRAINT fk_sub_plan FOREIGN KEY (plan_id) REFERENCES recharge_plans(id) ON DELETE RESTRICT
) ENGINE=InnoDB;

-- 15. offers
CREATE TABLE offers (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(40) NOT NULL UNIQUE,
  title VARCHAR(150) NOT NULL,
  applies_to ENUM('UPI', 'FASTAG') NOT NULL,
  discount_percent DECIMAL(5, 2) NOT NULL DEFAULT 0.00,
  discount_per_liter DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
  description TEXT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- 16. transactions
CREATE TABLE transactions (
  id VARCHAR(32) PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  bunk_id BIGINT UNSIGNED NOT NULL,
  location_id INT UNSIGNED NOT NULL,
  fuel_type_id TINYINT UNSIGNED NOT NULL,
  offer_id INT UNSIGNED NULL,
  subscription_id BIGINT UNSIGNED NULL,
  liters DECIMAL(10, 2) NOT NULL,
  price_per_liter DECIMAL(10, 2) NOT NULL,
  original_amount DECIMAL(12, 2) NOT NULL,
  discount_amount DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  final_amount DECIMAL(12, 2) NOT NULL,
  payment_method ENUM('UPI', 'FASTAG') NOT NULL,
  status ENUM('PENDING', 'SUCCESS', 'FAILED', 'CANCELLED', 'EXPIRED') NOT NULL DEFAULT 'PENDING',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_tx_user_created (user_id, created_at),
  INDEX idx_tx_status (status),
  CONSTRAINT fk_tx_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT,
  CONSTRAINT fk_tx_bunk FOREIGN KEY (bunk_id) REFERENCES fuel_bunks(id) ON DELETE RESTRICT,
  CONSTRAINT fk_tx_location FOREIGN KEY (location_id) REFERENCES locations(id) ON DELETE RESTRICT,
  CONSTRAINT fk_tx_fuel_type FOREIGN KEY (fuel_type_id) REFERENCES fuel_types(id) ON DELETE RESTRICT,
  CONSTRAINT fk_tx_offer FOREIGN KEY (offer_id) REFERENCES offers(id) ON DELETE SET NULL,
  CONSTRAINT fk_tx_sub FOREIGN KEY (subscription_id) REFERENCES subscriptions(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- 17. payments
CREATE TABLE payments (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  transaction_id VARCHAR(32) NOT NULL UNIQUE,
  payment_method ENUM('UPI', 'FASTAG') NOT NULL,
  upi_id VARCHAR(120) NULL,
  fastag_number VARCHAR(64) NULL,
  amount DECIMAL(12, 2) NOT NULL,
  idempotency_key VARCHAR(64) NOT NULL UNIQUE,
  status ENUM('PENDING', 'SUCCESS', 'FAILED', 'CANCELLED', 'EXPIRED') NOT NULL DEFAULT 'PENDING',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_payments_tx FOREIGN KEY (transaction_id) REFERENCES transactions(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 18. payment_verifications (Section 21.I)
CREATE TABLE payment_verifications (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  transaction_id VARCHAR(32) NOT NULL,
  payment_method ENUM('UPI', 'FASTAG') NOT NULL,
  gateway_transaction_id VARCHAR(128) NULL UNIQUE,
  payment_amount DECIMAL(12, 2) NOT NULL,
  verification_status ENUM('PENDING', 'SUCCESS', 'FAILED', 'CANCELLED', 'EXPIRED') NOT NULL DEFAULT 'PENDING',
  raw_provider_payload JSON NULL,
  verified_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_pv_tx (transaction_id),
  CONSTRAINT fk_pv_tx FOREIGN KEY (transaction_id) REFERENCES transactions(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 19. fuel_dispensing
CREATE TABLE fuel_dispensing (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  transaction_id VARCHAR(32) NOT NULL UNIQUE,
  nozzle_number VARCHAR(20) NOT NULL DEFAULT 'NOZZLE-01',
  target_liters DECIMAL(10, 2) NOT NULL,
  liters_filled DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
  status ENUM('LOCKED', 'STARTED', 'IN_PROGRESS', 'COMPLETED', 'ABORTED') NOT NULL DEFAULT 'LOCKED',
  authorized_by_payment_id BIGINT UNSIGNED NULL,
  started_at DATETIME NULL,
  completed_at DATETIME NULL,
  CONSTRAINT fk_disp_tx FOREIGN KEY (transaction_id) REFERENCES transactions(id) ON DELETE CASCADE,
  CONSTRAINT fk_disp_pay FOREIGN KEY (authorized_by_payment_id) REFERENCES payment_verifications(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- 20. receipts
CREATE TABLE receipts (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  transaction_id VARCHAR(32) NOT NULL UNIQUE,
  receipt_number VARCHAR(40) NOT NULL UNIQUE,
  pdf_url VARCHAR(512) NULL,
  generated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_receipt_tx FOREIGN KEY (transaction_id) REFERENCES transactions(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- Seed essential reference catalog (no fake customers or fake transactions)
INSERT IGNORE INTO fuel_types (code, display_name) VALUES
  ('PETROL', 'Petrol'),
  ('DIESEL', 'Diesel');

INSERT IGNORE INTO locations (name, district) VALUES
  ('Anthiyur', 'Erode'),
  ('Bhavani', 'Erode'),
  ('Erode', 'Erode');

INSERT IGNORE INTO recharge_plans (code, name, amount, discount_per_liter, validity_days, is_unlimited, terms) VALUES
  ('MONTHLY_5000', '₹5,000 Monthly FASTag Plan', 5000.00, 2.00, 30, FALSE, 'Valid for FASTag fuel payments only. Cannot be combined with UPI offer.'),
  ('MONTHLY_10000', '₹10,000 Monthly FASTag Plan', 10000.00, 4.00, 30, FALSE, 'Valid for FASTag fuel payments only. Cannot be combined with UPI offer.'),
  ('YEARLY_50000', '₹50,000 Yearly Unlimited Fuel Plan', 50000.00, 0.00, 365, TRUE, 'FASTag only. 1 registered personal vehicle. Fair-use cap: 100 L/day. No commercial resale.');

INSERT IGNORE INTO offers (code, title, applies_to, discount_percent, discount_per_liter, description) VALUES
  ('UPI_10_OFF', '10% UPI Fuel Discount', 'UPI', 10.00, 0.00, '10% off per liter exclusively on verified UPI fuel payments.');

INSERT IGNORE INTO admin_settings (website_logo_url, fastag_recharge_upi_id)
VALUES (NULL, 'tamil05102006@okicici');
