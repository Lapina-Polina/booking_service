'use strict';
import { $, prefersReducedMotion } from './utils.js';

/* ============================================================
   ТОСТЫ
   ============================================================ */
export function showToast(message, type = 'success', duration = 4500) {
    if (prefersReducedMotion()) duration = 2000;

    let container = document.querySelector('.toast-container');
    if (!container) {
        container = document.createElement('div');
        container.className = 'toast-container';
        container.setAttribute('role', 'status');
        container.setAttribute('aria-live', 'polite');
        document.body.appendChild(container);
    }

    const toast = document.createElement('div');
    toast.className = `toast-message toast-message--${type}`;
    toast.textContent = String(message || '');

    // Иконка. Цвет и отступы — в CSS (.toast-icon), не в JS.
    const icon = document.createElement('span');
    icon.className = 'toast-icon';
    icon.setAttribute('aria-hidden', 'true');

    if (type === 'error') {
        icon.textContent = '✕';
    } else if (type === 'edit') {
        icon.textContent = '✎';
    } else {
        icon.textContent = '✓';
    }

    toast.prepend(icon);
    container.appendChild(toast);

    setTimeout(() => {
        toast.style.animation = 'none'; // снимаем фиксацию анимации входа
        toast.style.transition = 'opacity 0.3s ease, transform 0.3s ease';
        toast.style.opacity = '0';
        toast.style.transform = 'translateY(-10px)';
        setTimeout(() => toast.remove(), 300);
    }, duration);
}

/* ============================================================
   ШАПКА ПРИ СКРОЛЛЕ
   ============================================================ */
export function initHeaderScroll() {
    const header = $('.vk-header');
    if (!header) return;

    let lastY = window.scrollY;
    let ticking = false;

    const update = () => {
        const y = window.scrollY;
        header.classList.toggle('is-scrolled', y > 20);
        header.classList.toggle('is-hidden', y > lastY && y > 120);
        lastY = y;
        ticking = false;
    };

    window.addEventListener('scroll', () => {
        if (!ticking) {
            requestAnimationFrame(update);
            ticking = true;
        }
    }, { passive: true });
}
