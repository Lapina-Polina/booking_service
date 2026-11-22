'use strict';

let revealObserver = null;

export function initReveal() {
    if (!('IntersectionObserver' in window)) return;

    // 1. Сетки для каскада
    const grids = document.querySelectorAll('.rooms-grid, .rules-grid, .how-it-works-grid');
    grids.forEach(grid => {
        grid.classList.add('reveal-stagger');
        Array.from(grid.children).forEach((child, index) => {
            child.style.setProperty('--reveal-i', index);
        });
    });

    // 2. Одиночные блоки
    const singles = document.querySelectorAll('h1, .card, #booking-form, #schedule, .rooms-header');
    singles.forEach(el => {
        if (!el.closest('.reveal-stagger')) el.classList.add('reveal');
    });

    // 3. Наблюдатель (пересоздаём, старый отключаем — иначе утечка при каждом AJAX-поиске)
    if (revealObserver) revealObserver.disconnect();
    revealObserver = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
            if (entry.isIntersecting) {
                entry.target.classList.add('is-revealed');
                revealObserver.unobserve(entry.target);
            }
        });
    }, { threshold: 0.1, rootMargin: '0px 0px -40px 0px' });

    document.querySelectorAll('.reveal, .reveal-stagger').forEach(el => revealObserver.observe(el));

    // 4. Прожектор на карточках — вешаем один раз на карточку
    document.querySelectorAll('.room-card').forEach(card => {
        if (card.dataset.spotlightBound === '1') return;
        card.dataset.spotlightBound = '1';
        card.addEventListener('mousemove', (e) => {
            const rect = card.getBoundingClientRect();
            card.style.setProperty('--mouse-x', `${e.clientX - rect.left}px`);
            card.style.setProperty('--mouse-y', `${e.clientY - rect.top}px`);
        });
    });
}
