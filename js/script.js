
document.addEventListener("DOMContentLoaded", function () {

    // Highlight active navigation link
    const currentPage = window.location.pathname.split("/").pop();

    document.querySelectorAll("nav a").forEach(link => {
        const linkPage = link.getAttribute("href");

        if (linkPage === currentPage) {
            link.style.background = "#f39c12";
            link.style.color = "#ffffff";
            link.style.padding = "8px 12px";
            link.style.borderRadius = "5px";
        }
    });

    // Set today's date in date fields
    const dateInputs = document.querySelectorAll('input[type="date"]');

    const today = new Date();
    const localDate = new Date(
        today.getTime() - today.getTimezoneOffset() * 60000
    ).toISOString().split("T")[0];

    dateInputs.forEach(input => {
        if (!input.value) {
            input.value = localDate;
        }
    });

    // Confirm logout if a logout link exists
    document.querySelectorAll("[data-confirm-logout]").forEach(element => {
        element.addEventListener("click", function (event) {
            if (!confirm("Are you sure you want to logout?")) {
                event.preventDefault();
            }
        });
    });

});
