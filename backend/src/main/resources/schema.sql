CREATE TABLE IF NOT EXISTS account (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(255), email VARCHAR(255) UNIQUE, password VARCHAR(255),
  location VARCHAR(255), role VARCHAR(255), token VARCHAR(255)
);
CREATE TABLE IF NOT EXISTS account_saved_ids (
  account_id BIGINT NOT NULL, saved_ids VARCHAR(255) NOT NULL,
  PRIMARY KEY (account_id, saved_ids),
  FOREIGN KEY (account_id) REFERENCES account(id)
);
CREATE TABLE IF NOT EXISTS opportunity (
  id VARCHAR(255) PRIMARY KEY, available_slots INT NOT NULL, json LONGTEXT
);
CREATE TABLE IF NOT EXISTS application (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT, opportunity_id VARCHAR(255), status VARCHAR(255),
  note VARCHAR(1000), applied_at DATETIME(6),
  UNIQUE (user_id, opportunity_id),
  FOREIGN KEY (user_id) REFERENCES account(id),
  FOREIGN KEY (opportunity_id) REFERENCES opportunity(id)
);
CREATE TABLE IF NOT EXISTS help_request (
  id BIGINT AUTO_INCREMENT PRIMARY KEY, user_id BIGINT,
  title VARCHAR(255), category VARCHAR(255), location VARCHAR(255),
  urgency VARCHAR(255), status VARCHAR(255), requester_name VARCHAR(255),
  description VARCHAR(2000), created_at DATETIME(6),
  FOREIGN KEY (user_id) REFERENCES account(id)
);
CREATE TABLE IF NOT EXISTS help_request_pledgers (
  help_request_id BIGINT NOT NULL, pledgers BIGINT NOT NULL,
  PRIMARY KEY (help_request_id, pledgers),
  FOREIGN KEY (help_request_id) REFERENCES help_request(id),
  FOREIGN KEY (pledgers) REFERENCES account(id)
);
CREATE TABLE IF NOT EXISTS contact_message (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(255), email VARCHAR(255), subject VARCHAR(160),
  message VARCHAR(2000), created_at DATETIME(6)
);
