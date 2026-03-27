const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const cors = require("cors");
const path = require("path");
const session = require("express-session");
const bcrypt = require("bcryptjs");
const db = require("./db");

const app = express();
const server = http.createServer(app);

const io = new Server(server, {
    cors: { origin: "*" }
});

app.use(cors({ origin: true, credentials: true }));
app.use(express.json());
app.use(session({
    secret: "realtime-secret-key-2024",
    resave: false,
    saveUninitialized: false,
    cookie: { maxAge: 1000 * 60 * 60 * 24 } // 1 day
}));

app.use(express.static(path.join(__dirname, "../client")));

// ─── Auth Middleware ────────────────────────────────────────────────────────
function requireAuth(req, res, next) {
    if (!req.session.user) {
        return res.status(401).json({ error: "Not authenticated" });
    }
    next();
}

// Ensure users table exists
db.query(`
    CREATE TABLE IF NOT EXISTS users (
        id INT AUTO_INCREMENT PRIMARY KEY,
        username VARCHAR(100) UNIQUE NOT NULL,
        password VARCHAR(255) NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
`, (err) => {
    if (err) console.error("Error creating users table:", err);
    else console.log("Users table ready");
});

// Ensure events table exists with all required columns
db.query(`
    CREATE TABLE IF NOT EXISTS events (
        id INT AUTO_INCREMENT PRIMARY KEY,
        message TEXT NOT NULL,
        username VARCHAR(100),
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
`, (err) => {
    if (err) { console.error("Error creating events table:", err); return; }
    console.log("Events table ready");

    // Check for missing columns and add them (safe for older MySQL versions)
    const checkAndAdd = (col, definition) => {
        db.query(
            `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
             WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'events' AND COLUMN_NAME = ?`,
            [col],
            (err, rows) => {
                if (err) return console.error(`INFORMATION_SCHEMA check ${col}:`, err.message);
                if (rows.length === 0) {
                    db.query(`ALTER TABLE events ADD COLUMN ${definition}`, (e) => {
                        if (e) console.error(`ALTER ${col}:`, e.message);
                        else console.log(`Added column ${col} to events table`);
                    });
                }
            }
        );
    };

    checkAndAdd("username",   "username VARCHAR(100)");
    checkAndAdd("created_at", "created_at DATETIME DEFAULT CURRENT_TIMESTAMP");
});

// ─── Auth Routes ─────────────────────────────────────────────────────────────
app.post("/register", async (req, res) => {
    const { username, password } = req.body;
    if (!username || !password) return res.status(400).json({ error: "Username and password required" });

    const hashed = await bcrypt.hash(password, 10);
    db.query("INSERT INTO users (username, password) VALUES (?, ?)", [username, hashed], (err) => {
        if (err) {
            if (err.code === "ER_DUP_ENTRY") return res.status(409).json({ error: "Username already taken" });
            return res.status(500).json({ error: "Database error" });
        }
        res.json({ success: true, message: "Account created. You can now login." });
    });
});

app.post("/login", (req, res) => {
    const { username, password } = req.body;
    if (!username || !password) return res.status(400).json({ error: "Username and password required" });

    db.query("SELECT * FROM users WHERE username = ?", [username], async (err, results) => {
        if (err) return res.status(500).json({ error: "Database error" });
        if (results.length === 0) return res.status(401).json({ error: "Invalid username or password" });

        const user = results[0];
        const match = await bcrypt.compare(password, user.password);
        if (!match) return res.status(401).json({ error: "Invalid username or password" });

        req.session.user = { id: user.id, username: user.username };
        res.json({ success: true, username: user.username });
    });
});

app.post("/logout", (req, res) => {
    req.session.destroy(() => {
        res.json({ success: true });
    });
});

app.get("/me", (req, res) => {
    if (req.session.user) {
        res.json({ loggedIn: true, username: req.session.user.username });
    } else {
        res.json({ loggedIn: false });
    }
});

// ─── Event Routes ─────────────────────────────────────────────────────────────
app.post("/event", requireAuth, (req, res) => {
    const { message } = req.body;
    const username = req.session.user.username;

    if (!message) return res.status(400).json({ error: "Message is required" });

    const sql = "INSERT INTO events (message, username) VALUES (?, ?)";
    db.query(sql, [message, username], (err, result) => {
        if (err) return res.status(500).json({ error: "Database error" });

        const newEvent = {
            id: result.insertId,
            message,
            username,
            created_at: new Date().toISOString()
        };

        io.emit("new_event", newEvent);
        res.json(newEvent);
    });
});

app.get("/events", requireAuth, (req, res) => {
    db.query("SELECT * FROM events ORDER BY id DESC LIMIT 50", (err, results) => {
        if (err) return res.status(500).json({ error: "Database error" });
        res.json(results);
    });
});

app.delete("/events", requireAuth, (req, res) => {
    db.query("DELETE FROM events", (err) => {
        if (err) return res.status(500).send(err);
        io.emit("clear_events");
        res.send("All events deleted");
    });
});

// ─── Socket.io ───────────────────────────────────────────────────────────────
io.on("connection", (socket) => {
    console.log("User connected:", socket.id);
    socket.on("disconnect", () => {
        console.log("User disconnected:", socket.id);
    });
});

const PORT = 3001;
server.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
});