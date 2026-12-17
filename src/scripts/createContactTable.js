import "dotenv/config";
import * as dbModule from "../config/db.js";

const db = dbModule.default;
const initDatabase = dbModule.initDatabase ?? db.initDatabase;

await initDatabase();

await db.query(`
  CREATE TABLE IF NOT EXISTS contact_messages (
    id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    first_name    VARCHAR(100)  NOT NULL,
    last_name     VARCHAR(100)  NOT NULL,
    email         VARCHAR(254)  NOT NULL,
    topic         VARCHAR(150)  NOT NULL,
    message       TEXT          NOT NULL,
    status        ENUM('new', 'read', 'replied', 'spam') NOT NULL DEFAULT 'new',
    ip_address    VARCHAR(64)   NULL,
    user_agent    VARCHAR(255)  NULL,
    created_at    TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_contact_status_created (status, created_at),
    INDEX idx_contact_email (email)
  )
`);

console.log("contact_messages table is ready");
process.exit(0);