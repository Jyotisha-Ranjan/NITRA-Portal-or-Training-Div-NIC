// js/app.js
// NITRA Main Coordinator and Bootstrap Script

// Dark Mode Toggle Logic
function initTheme() {
    const savedTheme = localStorage.getItem("nitra_theme") || "light";
    if (savedTheme === "dark") {
        document.body.classList.add("dark-mode");
        document.documentElement.setAttribute("data-bs-theme", "dark");
        document.documentElement.setAttribute("data-theme", "dark");
        const toggleBtn = document.getElementById("theme-toggle");
        if (toggleBtn) toggleBtn.innerHTML = '<i class="fas fa-sun"></i>';
    } else {
        document.documentElement.setAttribute("data-bs-theme", "light");
        document.documentElement.setAttribute("data-theme", "light");
    }
}

function toggleTheme() {
    const isDark = document.body.classList.toggle("dark-mode");
    const themeStr = isDark ? "dark" : "light";
    document.documentElement.setAttribute("data-bs-theme", themeStr);
    document.documentElement.setAttribute("data-theme", themeStr);
    localStorage.setItem("nitra_theme", themeStr);
    const toggleBtn = document.getElementById("theme-toggle");
    if (toggleBtn) {
        toggleBtn.innerHTML = isDark ? '<i class="fas fa-sun"></i>' : '<i class="fas fa-moon"></i>';
    }
}

// Global Portal Search
async function handleGlobalSearch(e) {
    e.preventDefault();
    const query = document.getElementById("global_search_input").value.trim().toLowerCase();
    if (!query) return;
    const headerTop = document.querySelector(".header-top");
    if (headerTop && headerTop.classList.contains("search-open")) {
        headerTop.classList.remove("search-open");
        const toggleBtn = document.getElementById("mobile-search-toggle");
        if (toggleBtn) toggleBtn.setAttribute("aria-expanded", "false");
    }

    // Search algorithm across all database models
    const apps = await db.getApplications();
    const trainings = await db.getTraining();
    const events = await db.getEvents();
    const demos = await db.getDemos();

    // Check match outcomes
    const matchedApp = apps.find(a => a.id.toLowerCase() === query || a.name.toLowerCase().includes(query));
    if (matchedApp) {
        window.location.hash = `#track-internship?id=${matchedApp.id}`;
        document.getElementById("global_search_input").value = "";
        return;
    }

    const matchedDemo = demos.find(d => d.id.toLowerCase() === query || d.orgName.toLowerCase().includes(query));
    if (matchedDemo) {
        window.location.hash = `#track-demo?id=${matchedDemo.id}`;
        document.getElementById("global_search_input").value = "";
        return;
    }

    const matchedTraining = trainings.find(t => t.title.toLowerCase().includes(query) || t.description.toLowerCase().includes(query));
    if (matchedTraining) {
        window.location.hash = "#training";
        // Wait minor delay for render then filter
        setTimeout(() => {
            const searchInput = document.getElementById("train_search");
            if (searchInput) {
                searchInput.value = query;
                filterTrainings();
            }
        }, 100);
        document.getElementById("global_search_input").value = "";
        return;
    }

    const matchedEvent = events.find(ev => ev.title.toLowerCase().includes(query) || ev.description.toLowerCase().includes(query));
    if (matchedEvent) {
        window.location.hash = "#events";
        document.getElementById("global_search_input").value = "";
        return;
    }

    alert(`No matching results found for keyword: "${query}". Try searching an Application ID or topic.`);
}

// Dropdown and Mobile Menu Dismiss Controller
function closeNavbarDropdowns() {
    document.querySelectorAll(".dropdown-menu").forEach(m => {
        m.classList.remove("show");
        m.style.removeProperty("display");
    });
    document.querySelectorAll(".dropdown, .nav-item.dropdown").forEach(d => {
        d.classList.remove("show");
        d.classList.add("nav-dropdown-closed");
        setTimeout(() => d.classList.remove("nav-dropdown-closed"), 350);
    });
    document.querySelectorAll(".dropdown-toggle").forEach(t => {
        t.setAttribute("aria-expanded", "false");
        t.classList.remove("show");
    });
    const navList = document.getElementById("nav-list-wrapper");
    if (navList) navList.classList.remove("open");
    if (document.activeElement && typeof document.activeElement.blur === 'function') {
        document.activeElement.blur();
    }
}
window.closeNavbarDropdowns = closeNavbarDropdowns;

// Mobile Hamburger Menu Toggle
function toggleMobileMenu() {
    const navList = document.getElementById("nav-list-wrapper");
    if (navList) {
        navList.classList.toggle("open");
    }
}

// Header Login Button & Navbar State Sync
function updateLoginButton() {
    const loginText = document.getElementById("header-login-text");
    const loginBtn = document.getElementById("header-login-btn");
    const isLoggedIn = typeof auth !== "undefined" && auth.getCurrentUser() !== null;
    const newText = isLoggedIn ? "Logged In" : "Login";

    if (loginText) {
        if (loginText.textContent !== newText) {
            loginText.textContent = newText;
        }
    } else if (loginBtn) {
        const icon = loginBtn.querySelector("i");
        const iconHtml = icon ? icon.outerHTML + " " : "";
        loginBtn.innerHTML = iconHtml + `<span id="header-login-text">${newText}</span>`;
    }
}
window.updateLoginButton = updateLoginButton;

function updateNavbarVisibility() {
    const navBar = document.getElementById("main-nav-bar") || document.querySelector(".nav-bar");
    const isLoggedIn = typeof auth !== "undefined" && auth.getCurrentUser() !== null;
    if (navBar) {
        navBar.style.display = isLoggedIn ? "none" : "";
    }
}
window.updateNavbarVisibility = updateNavbarVisibility;

// App Bootstrapper
document.addEventListener("DOMContentLoaded", () => {
    // 1. Initialize databases and configurations
    db.init();
    auth.init();
    initTheme();
    updateLoginButton();
    updateNavbarVisibility();

    // 2. Register hash router maps
    router.addRoute("#home", renderHome);
    router.addRoute("#internships", renderInternships);
    router.addRoute("#apply-internship", renderApplyInternship);
    router.addRoute("#internship-apply", renderApplyInternship);
    router.addRoute("#track-internship", renderTrackInternship);
    router.addRoute("#training", renderTraining);
    router.addRoute("#bootcamp", renderBootcamp);
    router.addRoute("#bootcamps", renderBootcamp);
    router.addRoute("#inhouse-training", renderInhouseTraining);
    router.addRoute("#inhouse_training", renderInhouseTraining);
    router.addRoute("#inhouse", renderInhouseTraining);
    router.addRoute("#events", renderEvents);
    router.addRoute("#tech-demo", renderProductPresentation);
    router.addRoute("#presentations", renderProductPresentation);
    router.addRoute("#propose-demo", renderProductPresentation);
    router.addRoute("#propose-presentation", renderProductPresentation);
    router.addRoute("#propose-product-presentation", renderProductPresentation);
    router.addRoute("#track-demo", renderTrackPresentation);
    router.addRoute("#track-presentation", renderTrackPresentation);
    router.addRoute("#live-stream", renderLiveStream);
    router.addRoute("#feedback", renderFeedback);
    router.addRoute("#about", renderAbout);
    router.addRoute("#contact", renderContact);
    router.addRoute("#programme-detail", renderProgrammeDetail);
    router.addRoute("#verify-cert", renderCertificateVerificationPage);
    router.addRoute("#verify-certificate", renderCertificateVerificationPage);
    router.addRoute("#admin", renderAdmin);
    router.addRoute("#propose-event", async (params) => {
        const user = typeof auth !== 'undefined' ? auth.getCurrentUser() : null;
        if (!user) {
            router.navigateTo("#admin");
            return;
        }
        await renderAdmin({ tab: "propose-event", ...params });
    });
    router.addRoute("#proposals", async (params) => {
        const user = typeof auth !== 'undefined' ? auth.getCurrentUser() : null;
        if (!user) {
            router.navigateTo("#admin");
            return;
        }
        const userRole = user ? ((user.role === 'nic_officer' || user.role === 'nic officer') ? 'NIC Officer' : user.role) : '';
        if (userRole === 'mentor' || userRole === 'NIC Officer') {
            await renderAdmin({ tab: "propose-event", ...params });
        } else {
            await renderAdmin({ tab: "proposals", ...params });
        }
    });
    router.addRoute("#mentor-interns", async (params) => {
        const user = typeof auth !== 'undefined' ? auth.getCurrentUser() : null;
        if (!user) {
            router.navigateTo("#admin");
            return;
        }
        await renderAdmin({ tab: "assigned_interns", ...params });
    });
    router.addRoute("#my-assigned-interns", async (params) => {
        const user = typeof auth !== 'undefined' ? auth.getCurrentUser() : null;
        if (!user) {
            router.navigateTo("#admin");
            return;
        }
        await renderAdmin({ tab: "assigned_interns", ...params });
    });
    router.addRoute("#admin-my-interns", async (params) => {
        const user = typeof auth !== 'undefined' ? auth.getCurrentUser() : null;
        if (!user) {
            router.navigateTo("#admin");
            return;
        }
        await renderAdmin({ tab: "assigned_interns", ...params });
    });
    router.addRoute("#mentor-reports", async (params) => {
        router.navigateTo("#mentor-interns");
    });
    router.addRoute("#internships-admin", async (params) => {
        const user = typeof auth !== 'undefined' ? auth.getCurrentUser() : null;
        if (user && user.role === 'mentor') {
            await renderAdmin({ tab: "assigned_interns", ...params });
        } else {
            await renderAdmin({ tab: "internships", ...params });
        }
    });

    // 3. Global click delegates & header controllers
    const themeBtn = document.getElementById("theme-toggle");
    if (themeBtn) themeBtn.addEventListener("click", toggleTheme);

    const searchForm = document.getElementById("global-search-form");
    if (searchForm) searchForm.addEventListener("submit", handleGlobalSearch);

    // Mobile Search Toggle Controller
    const searchToggleBtn = document.getElementById("mobile-search-toggle");
    const headerTopEl = document.querySelector(".header-top");
    const searchInputEl = document.getElementById("global_search_input");
    if (searchToggleBtn && headerTopEl) {
        searchToggleBtn.addEventListener("click", (e) => {
            e.preventDefault();
            e.stopPropagation();
            const isOpen = headerTopEl.classList.toggle("search-open");
            searchToggleBtn.setAttribute("aria-expanded", isOpen ? "true" : "false");
            if (isOpen && searchInputEl) {
                setTimeout(() => searchInputEl.focus(), 60);
            }
        });

        document.addEventListener("keydown", (e) => {
            if (e.key === "Escape" && headerTopEl.classList.contains("search-open")) {
                headerTopEl.classList.remove("search-open");
                searchToggleBtn.setAttribute("aria-expanded", "false");
                searchToggleBtn.focus();
            }
        });

        document.addEventListener("click", (e) => {
            if (headerTopEl.classList.contains("search-open")) {
                const searchFormEl = document.getElementById("global-search-form");
                if (searchFormEl && !searchFormEl.contains(e.target) && e.target !== searchToggleBtn && !searchToggleBtn.contains(e.target)) {
                    headerTopEl.classList.remove("search-open");
                    searchToggleBtn.setAttribute("aria-expanded", "false");
                }
            }
        });
    }

    
    // Dropdown toggle click interactions
    document.querySelectorAll(".dropdown-toggle").forEach(toggle => {
        toggle.addEventListener("click", (e) => {
            e.preventDefault();
            e.stopPropagation();
            const dropdownParent = toggle.closest(".dropdown");
            if (dropdownParent) {
                const menu = dropdownParent.querySelector(".dropdown-menu");
                if (menu) {
                    const isShown = menu.classList.contains("show");
                    document.querySelectorAll(".dropdown-menu.show").forEach(m => m.classList.remove("show"));
                    document.querySelectorAll(".dropdown.show").forEach(d => d.classList.remove("show"));
                    if (!isShown) {
                        menu.classList.add("show");
                        dropdownParent.classList.add("show");
                    }
                }
            }
        });
    });

    document.addEventListener("click", (e) => {
        if (!e.target.closest(".dropdown")) {
            document.querySelectorAll(".dropdown-menu.show").forEach(m => m.classList.remove("show"));
            document.querySelectorAll(".dropdown.show").forEach(d => d.classList.remove("show"));
        }
    });

    const hamburger = document.getElementById("mobile-menu-btn");
    if (hamburger) hamburger.addEventListener("click", toggleMobileMenu);

    // Close menu when clicking outside on mobile
    document.addEventListener("click", (e) => {
        const navList = document.getElementById("nav-list-wrapper");
        const mobileBtn = document.getElementById("mobile-menu-btn");
        if (navList && navList.classList.contains("open") && !navList.contains(e.target) && e.target !== mobileBtn && !mobileBtn.contains(e.target)) {
            navList.classList.remove("open");
        }
    });

    // Close dropdown menus on link clicks
    document.querySelectorAll(".nav-link:not(.dropdown-toggle), .dropdown-item").forEach(link => {
        link.addEventListener("click", () => {
            closeNavbarDropdowns();
        });
    });

    // Initialize layout route checking
    router.handleHashChange();

    // Check and show upcoming programmes welcome popup on first visit per session
    setTimeout(() => {
        if (typeof initUpcomingProgrammesModal === "function") {
            initUpcomingProgrammesModal();
        }
    }, 400);
});

if (typeof window.openInternshipApplyModal === 'undefined') {
    window.openInternshipApplyModal = function(e) {
        if (typeof navigateToInternshipForm === 'function') {
            return navigateToInternshipForm(e);
        }
    };
}

