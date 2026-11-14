'use strict';

export function initReveal() {
    if (!('IntersectionObserver' in window)) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // Каскад для карточек
    const staggerContainers = document.querySelectorAll('.rooms-grid, .rules-grid, .how-it-works-grid');
    staggerContainers.forEach(container => {
        container.classList.add('reveal-stagger');
        Array.from(container.children).forEach((child, index) => {
            child.style.setProperty('--reveal-i', index);
        });
    });

    // Одиночные блоки
    const singleTargets = document.querySelectorAll('h1, .card, .rule-card, .step-card, .rooms-header, #booking-form, #schedule');
    singleTargets.forEach(el => {
        if (el.closest('.reveal-stagger')) return;
        el.classList.add('reveal');
    });

    if (reduced) {
        document.querySelectorAll('.reveal, .reveal-stagger').forEach(el => el.classList.add('is-revealed'));
        return;
    }

    const observer = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
            if (!entry.isIntersecting) return;
            entry.target.classList.add('is-revealed');
            observer.unobserve(entry.target);
        });
    }, {
        threshold: 0.1,
        rootMargin: '0px 0px -40px 0px'
    });

    document.querySelectorAll('.reveal, .reveal-stagger').forEach(el => observer.observe(el));
}