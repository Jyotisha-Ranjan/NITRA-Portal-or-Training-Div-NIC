// js/router.js
// NITRA Hash Router for Single Page Application

class NitraRouter {
    constructor() {
        this.routes = {};
        this.currentRoute = "";
        window.addEventListener("hashchange", () => this.handleHashChange());
        window.addEventListener("DOMContentLoaded", () => this.handleHashChange());
    }

    addRoute(hash, renderFunction) {
        this.routes[hash] = renderFunction;
    }

    navigateTo(hash) {
        window.location.hash = hash;
    }

    handleHashChange() {
        let hash = window.location.hash || "#home";
        
        // Handle parameters if any (e.g. #track-internship?id=NITRA-INT-2026-001)
        let params = {};
        if (hash.includes("?")) {
            const parts = hash.split("?");
            hash = parts[0];
            const paramString = parts[1];
            paramString.split("&").forEach(param => {
                const keyValue = param.split("=");
                params[keyValue[0]] = decodeURIComponent(keyValue[1] || "");
            });
        }

        this.currentRoute = hash;
        
        // Explicitly dismiss open dropdown menus on route transition
        if (typeof closeNavbarDropdowns === "function") {
            closeNavbarDropdowns();
        } else if (typeof window.closeNavbarDropdowns === "function") {
            window.closeNavbarDropdowns();
        } else {
            document.querySelectorAll(".dropdown-menu.show").forEach(m => m.classList.remove("show"));
            document.querySelectorAll(".dropdown.show, .nav-item.dropdown.show").forEach(d => d.classList.remove("show"));
            document.querySelectorAll(".dropdown-toggle").forEach(t => t.setAttribute("aria-expanded", "false"));
        }

        // Close and remove Internship Terms modal & backdrop when leaving internship routes
        if (hash !== "#internships" && hash !== "#apply-internship" && hash !== "#internship-apply") {
            if (typeof closeInternshipTermsModal === "function") {
                closeInternshipTermsModal(false);
            } else if (typeof window.closeInternshipTermsModal === "function") {
                window.closeInternshipTermsModal(false);
            } else {
                const termsBackdrop = document.getElementById("internship-terms-modal-backdrop");
                if (termsBackdrop) termsBackdrop.remove();
            }
        }

        // Stop homepage live carousel interval when leaving #home
        if (hash !== "#home") {
            if (window.homeLiveInterval) {
                clearInterval(window.homeLiveInterval);
                window.homeLiveInterval = null;
            }
            if (window.homeUpdatesInterval) {
                clearInterval(window.homeUpdatesInterval);
                window.homeUpdatesInterval = null;
            }
        }

        // Dynamic active state on navigation menus
        this.updateActiveNavLinks(hash);

        // Update header login button and navbar visibility state
        if (typeof updateLoginButton === 'function') {
            updateLoginButton();
        }
        if (typeof updateNavbarVisibility === 'function') {
            updateNavbarVisibility();
        }

        // Render the view
        if (this.routes[hash]) {
            Promise.resolve(this.routes[hash](params)).catch(err => {
                console.error("Error rendering route:", err);
            });
        } else {
            console.error(`Route ${hash} not found. Redirecting to #home.`);
            this.navigateTo("#home");
        }
        
        // Scroll to top on page navigation
        window.scrollTo(0, 0);
    }

    updateActiveNavLinks(hash) {
        const presentationHashes = ["#presentations", "#tech-demo", "#track-presentation", "#track-demo"];
        document.querySelectorAll(".nav-link").forEach(link => {
            const href = link.getAttribute("href");
            if (href === hash || (presentationHashes.includes(href) && presentationHashes.includes(hash))) {
                link.classList.add("active");
            } else {
                link.classList.remove("active");
            }
        });
        document.querySelectorAll(".dropdown-item").forEach(item => {
            const href = item.getAttribute("href");
            if (href === hash || (href === "#presentations" && hash === "#tech-demo") || (href === "#track-presentation" && hash === "#track-demo")) {
                item.classList.add("active");
            } else {
                item.classList.remove("active");
            }
        });
    }
}

const router = new NitraRouter();
window.router = router; // Export to global namespace
