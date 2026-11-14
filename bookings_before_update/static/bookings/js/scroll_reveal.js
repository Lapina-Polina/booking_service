document.addEventListener("DOMContentLoaded", function () {
    // 1. Появление при скролле
    if ("IntersectionObserver" in window) {
        const observer = new IntersectionObserver((entries) => {
            entries.forEach(entry => {
                if (entry.isIntersecting) {
                    entry.target.classList.add("revealed");
                    observer.unobserve(entry.target);
                }
            });
        }, { threshold: 0.05, rootMargin: "0px 0px -80px 0px" });

        document.querySelectorAll(".card, .rooms-header, .rooms-grid, #schedule, .step-card").forEach(el => {
            el.classList.add("reveal-init");
            observer.observe(el);
        });
    }

    // 2. 3D Tilt карточек
    document.querySelectorAll(".room-card").forEach(card => {
        // Глайр (блик)
        const glare = document.createElement("div");
        glare.className = "glare";
        card.appendChild(glare);

        card.addEventListener("mousemove", (e) => {
            const rect = card.getBoundingClientRect();
            const x = e.clientX - rect.left;
            const y = e.clientY - rect.top;
            const centerX = rect.width / 2;
            const centerY = rect.height / 2;

            const rotateX = ((y - centerY) / centerY) * -10;
            const rotateY = ((x - centerX) / centerX) * 10;

            card.style.transform = `rotateX(${rotateX}deg) rotateY(${rotateY}deg) scale3d(1.02, 1.02, 1.02)`;
            glare.style.background = `radial-gradient(circle at ${x}px ${y}px, rgba(255,255,255,0.6), transparent 50%)`;
            glare.style.opacity = 1;
        });

        card.addEventListener("mouseleave", () => {
            card.style.transform = `rotateX(0) rotateY(0) scale3d(1, 1, 1)`;
            glare.style.opacity = 0;
        });
    });
});