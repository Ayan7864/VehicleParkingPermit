
const loginForm = document.getElementById("adminLoginForm");
const messageBox = document.getElementById("message");

loginForm.addEventListener("submit", async function (event) {
    event.preventDefault();

    const username = document.getElementById("username").value.trim();
    const password = document.getElementById("password").value;

    messageBox.textContent = "Checking login...";
    messageBox.style.color = "#2563eb";

    try {
        const response = await fetch("/api/admin/login", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            credentials: "same-origin",
            body: JSON.stringify({
                username: username,
                password: password
            })
        });

        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(result.message || "Invalid username or password.");
        }

        messageBox.textContent = "Login successful!";
        messageBox.style.color = "green";

        window.location.href = "admin.html";

    } catch (error) {
        messageBox.textContent = error.message;
        messageBox.style.color = "red";
    }
});
