'use strict';
import { $, $$, prefersReducedMotion } from './utils.js';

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
    toast.className = `toast-message toast-${type}`;
    toast.textContent = String(message || '');

    // Всё визуальное — в CSS: ui.css для десктопа, mobile.css для мобилы
    toast.style.pointerEvents = 'auto';

    const icon = document.createElement('span');
    icon.style.cssText = 'margin-right:8px;font-weight:900;font-size:16px;flex-shrink:0;';

    if (type === 'error') {
        icon.style.color = '#FF3B30';
        icon.textContent = '✕';
    } else if (type === 'edit') {
        icon.style.color = '#34C759';
        icon.textContent = '✎';
    } else {
        icon.style.color = '#34C759';
        icon.textContent = '✓';
    }

    toast.prepend(icon);
    container.appendChild(toast);

    setTimeout(() => {
        toast.style.animation = 'none'; // Снимаем фиксацию анимации
        toast.style.transition = 'opacity 0.3s ease, transform 0.3s ease';
        toast.style.opacity = '0';
        toast.style.transform = 'translateY(-10px)';
        setTimeout(() => toast.remove(), 300);
    }, duration);
}

export function initCursorFollower() {
    if (prefersReducedMotion() || window.matchMedia('(hover: none)').matches) return;

    document.body.classList.add('has-custom-cursor');
    const dot = document.createElement('div');
    dot.className = 'cursor-dot';
    const ring = document.createElement('div');
    ring.className = 'cursor-ring';
    document.body.appendChild(ring);
    document.body.appendChild(dot);

    let mx = -100, my = -100, rx = -100, ry = -100, dx = -100, dy = -100;

    document.addEventListener('mousemove', (e) => {
        mx = e.clientX; my = e.clientY;
    }, { passive: true });

    (function loop() {
        dx += (mx - dx) * 0.35;
        dy += (my - dy) * 0.35;
        dot.style.transform = `translate3d(${dx - 4}px, ${dy - 4}px, 0)`;

        rx += (mx - rx) * 0.14;
        ry += (my - ry) * 0.14;
        ring.style.transform = `translate3d(${rx - 18}px, ${ry - 18}px, 0)`;
        requestAnimationFrame(loop);
    })();

    document.addEventListener('mouseover', (e) => {
        const interactive = e.target.closest('a, button, [role="button"], select, .custom-select-trigger, .room-card');
        const isHover = !!interactive;
        dot.classList.toggle('is-hover', isHover);
        ring.classList.toggle('is-hover', isHover);
    });

    document.addEventListener('mouseleave', () => { dot.style.opacity = '0'; ring.style.opacity = '0'; });
    document.addEventListener('mouseenter', () => { dot.style.opacity = '1'; ring.style.opacity = '1'; });
}

export function initHeaderScroll() {
    const header = $('.vk-header');
    if (!header) return;
    let lastY = window.scrollY, ticking = false;
    const update = () => {
        const y = window.scrollY;
        header.classList.toggle('is-scrolled', y > 20);
        header.classList.toggle('is-hidden', y > lastY && y > 120);
        lastY = y; ticking = false;
    };
    window.addEventListener('scroll', () => {
        if (!ticking) { requestAnimationFrame(update); ticking = true; }
    }, { passive: true });
}

export function initMagnetic() {
    if (prefersReducedMotion() || window.matchMedia('(hover: none)').matches) return;
    const strength = 0.35;
    $$('[data-magnetic]').forEach(el => {
        let rafId = null, tx = 0, ty = 0, cx = 0, cy = 0;
        const animate = () => {
            cx += (tx - cx) * 0.15;
            cy += (ty - cy) * 0.15;
            el.style.transform = `translate3d(${cx}px, ${cy}px, 0)`;
            if (Math.abs(tx - cx) > 0.1 || Math.abs(ty - cy) > 0.1) rafId = requestAnimationFrame(animate);
            else rafId = null;
        };
        el.addEventListener('mousemove', (e) => {
            const r = el.getBoundingClientRect();
            tx = (e.clientX - r.left - r.width / 2) * strength;
            ty = (e.clientY - r.top - r.height / 2) * strength;
            if (!rafId) rafId = requestAnimationFrame(animate);
        });
        el.addEventListener('mouseleave', () => {
            tx = 0; ty = 0;
            if (!rafId) rafId = requestAnimationFrame(animate);
        });
    });
}