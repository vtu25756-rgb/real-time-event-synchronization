
const socket = io("http://localhost:3001");


const authPage       = document.getElementById("auth-page");
const appPage        = document.getElementById("app-page");
const eventList      = document.getElementById("events");
const messageInput   = document.getElementById("message");
const emptyState     = document.getElementById("empty-state");
const eventCountEl   = document.getElementById("event-count");
const connectionEl   = document.getElementById("connection-status");
const pulseDot       = document.getElementById("pulse-dot");
const userDisplayName= document.getElementById("user-display-name");
const userAvatar     = document.getElementById("user-avatar");
const clockTime      = document.getElementById("clock-time");
const clockDate      = document.getElementById("clock-date");

const inputUsername  = document.getElementById("input-username");
const inputAvatar    = document.getElementById("input-avatar");
const eventTimePreview = document.getElementById("event-time-preview");
const eventDatePreview = document.getElementById("event-date-preview");


function updateClock() {
    const now = new Date();

    const timeStr = now.toLocaleTimeString("en-IN", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: true
    });

    const dateStr = now.toLocaleDateString("en-IN", {
        weekday: "short",
        year: "numeric",
        month: "short",
        day: "numeric"
    });

    clockTime.textContent = timeStr;
    clockDate.textContent = dateStr;

    if (eventTimePreview) eventTimePreview.textContent = timeStr;
    if (eventDatePreview) eventDatePreview.textContent = dateStr;
}
setInterval(updateClock, 1000);
updateClock();


function switchTab(tab) {
    const loginForm    = document.getElementById("login-form");
    const registerForm = document.getElementById("register-form");
    const tabLogin     = document.getElementById("tab-login");
    const tabRegister  = document.getElementById("tab-register");

    document.getElementById("login-error").textContent    = "";
    document.getElementById("register-error").textContent = "";
    document.getElementById("register-success").textContent = "";

    if (tab === "login") {
        loginForm.style.display    = "block";
        registerForm.style.display = "none";
        tabLogin.classList.add("active");
        tabRegister.classList.remove("active");
    } else {
        loginForm.style.display    = "none";
        registerForm.style.display = "block";
        tabLogin.classList.remove("active");
        tabRegister.classList.add("active");
    }
}


function handleLogin(e) {
    e.preventDefault();
    const username = document.getElementById("login-username").value.trim();
    const password = document.getElementById("login-password").value;
    const errorEl  = document.getElementById("login-error");
    const btn      = document.getElementById("login-btn");

    errorEl.textContent = "";
    btn.disabled = true;
    btn.querySelector("span").textContent = "Signing in...";

    fetch("/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ username, password })
    })
    .then(r => r.json())
    .then(data => {
        btn.disabled = false;
        btn.querySelector("span").textContent = "Sign In";

        if (data.error) {
            errorEl.textContent = data.error;
        } else {
            showApp(data.username);
        }
    })
    .catch(() => {
        btn.disabled = false;
        btn.querySelector("span").textContent = "Sign In";
        errorEl.textContent = "Connection error. Is the server running?";
    });
}


function handleRegister(e) {
    e.preventDefault();
    const username   = document.getElementById("reg-username").value.trim();
    const password   = document.getElementById("reg-password").value;
    const errorEl    = document.getElementById("register-error");
    const successEl  = document.getElementById("register-success");
    const btn        = document.getElementById("register-btn");

    errorEl.textContent   = "";
    successEl.textContent = "";
    btn.disabled = true;
    btn.querySelector("span").textContent = "Creating...";

    fetch("/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ username, password })
    })
    .then(r => r.json())
    .then(data => {
        btn.disabled = false;
        btn.querySelector("span").textContent = "Create Account";

        if (data.error) {
            errorEl.textContent = data.error;
        } else {
            successEl.textContent = "Account created! Switching to login...";
            setTimeout(() => switchTab("login"), 1200);
        }
    })
    .catch(() => {
        btn.disabled = false;
        btn.querySelector("span").textContent = "Create Account";
        errorEl.textContent = "Connection error. Is the server running?";
    });
}


function handleLogout() {
    fetch("/logout", {
        method: "POST",
        credentials: "include"
    }).then(() => {
        eventList.innerHTML = "";
        updateEventCount();
        authPage.classList.add("active");
        appPage.classList.remove("active");
        document.getElementById("login-username").value = "";
        document.getElementById("login-password").value = "";
    });
}


function showApp(username) {
    userDisplayName.textContent = username;
    userAvatar.textContent      = username[0].toUpperCase();
    
    if (inputUsername) inputUsername.textContent = username;
    if (inputAvatar) inputAvatar.textContent = username[0].toUpperCase();

    authPage.classList.remove("active");
    appPage.classList.add("active");
    loadEvents();
}


fetch("/me", { credentials: "include" })
    .then(r => r.json())
    .then(data => {
        if (data.loggedIn) showApp(data.username);
    });


function loadEvents() {
    fetch("/events", { credentials: "include" })
        .then(r => r.json())
        .then(data => {
            eventList.innerHTML = "";
            if (Array.isArray(data)) {
                data.forEach(addEventToUI);
                updateEventCount();
            }
        });
}


function sendEvent() {
    const message = messageInput.value.trim();
    if (!message) return;

    fetch("/event", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ message })
    })
    .then(r => r.json())
    .then(data => {
        if (data.error) {
            if (data.error === "Not authenticated") handleLogout();
        }
    })
    .catch(err => console.error(err));

    messageInput.value = "";
}

messageInput.addEventListener("keypress", (e) => {
    if (e.key === "Enter") sendEvent();
});


function clearEvents() {
    if (!confirm("Clear all events for everyone?")) return;
    fetch("/events", {
        method: "DELETE",
        credentials: "include"
    });
}


socket.on("new_event", (event) => {
    addEventToUI(event);
    updateEventCount();
});

socket.on("clear_events", () => {
    eventList.innerHTML = "";
    updateEventCount();
});

socket.on("connect", () => {
    connectionEl.textContent = "Live — connected";
    pulseDot.classList.remove("disconnected");
});

socket.on("disconnect", () => {
    connectionEl.textContent = "Disconnected";
    pulseDot.classList.add("disconnected");
});


function addEventToUI(event) {
    emptyState.style.display = "none";

    const li = document.createElement("li");

    // Format time
    const dateObj  = event.created_at ? new Date(event.created_at) : new Date();
    const timeStr  = dateObj.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: true });
    const dateStr  = dateObj.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

    li.innerHTML = `
        <span class="event-message">${escapeHtml(event.message)}</span>
        <div class="event-meta">
            <span class="event-user">${escapeHtml(event.username || "Anonymous")}</span>
            <span class="event-time">${dateStr} ${timeStr}</span>
        </div>
    `;
    eventList.prepend(li);
}

function updateEventCount() {
    const total = eventList.querySelectorAll("li").length;
    eventCountEl.textContent = `${total} event${total !== 1 ? "s" : ""}`;
    emptyState.style.display = total === 0 ? "block" : "none";
}

function escapeHtml(str) {
    const d = document.createElement("div");
    d.appendChild(document.createTextNode(str));
    return d.innerHTML;
}