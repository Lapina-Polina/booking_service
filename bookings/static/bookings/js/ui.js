'use strict';
import { $, prefersReducedMotion } from './utils.js';

/* ================================================================
   ui.js — тосты и шапка
   ----------------------------------------------------------------
   ВЛАДЕЛЕЦ: .toast-message и .vk-header.is-scrolled.
   Шапку больше никто не трогает — premium.js больше не вешает
   второй scroll-листенер.
   ================================================================ */

/* ============================================================
   ТОСТЫ
   ============================================================ */

/**
 * @param {string} message
 * @param {'success'|'error'|'edit'} type
 * @param {number} duration мс
 */
export function showToast(message, type = 'success', duration = 5000) {
    if (prefersReducedMotion()) duration = 2000;

    let container = document.querySelector('.toast-container');
    if (!container) {
        container = document.createElement('div');
        container.className = 'toast-container';
        container.setAttribute('role', 'status');
        document.body.appendChild(container);
    }

    /* Ошибку объявляем сразу (assertive), остальное — по готовности */
    container.setAttribute('aria-live', type === 'error' ? 'assertive' : 'polite');

    const toast = document.createElement('div');
    toast.className = 'toast-message toast-message--' + type;

    const icon = document.createElement('span');
    icon.className = 'toast-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = type === 'error' ? '✕' : type === 'edit' ? '✎' : '✓';

    const text = document.createElement('span');
    text.className = 'toast-text';
    text.textContent = String(message || '');

    toast.appendChild(icon);
    toast.appendChild(text);
    container.appendChild(toast);

    /* ---------- Автоскрытие с паузой ----------
       WCAG 2.2.1: пользователь должен успеть прочитать.
       Наведение или фокус останавливают таймер. */
    let remaining = duration;
    let startedAt = Date.now();
    let timer = null;
    let closed = false;

    function dismiss() {
        if (closed) return;
        closed = true;
        if (timer) {
            clearTimeout(timer);
            timer = null;
        }
        /* Класс вместо инлайн-стилей: выход описан в CSS (.is-hiding) */
        toast.classList.add('is-hiding');
        setTimeout(() => toast.remove(), 320);
    }

    function start() {
        startedAt = Date.now();
        timer = setTimeout(dismiss, remaining);
    }

    function pause() {
        if (!timer || closed) return;
        clearTimeout(timer);
        timer = null;
        remaining -= Date.now() - startedAt;
    }

    function resume() {
        if (timer || closed) return;
        if (remaining <= 0) {
            dismiss();
            return;
        }
        start();
    }

    toast.addEventListener('mouseenter', pause);
    toast.addEventListener('mouseleave', resume);
    toast.addEventListener('focusin', pause);
    toast.addEventListener('focusout', resume);

    /* Клик — закрыть сразу */
    toast.addEventListener('click', dismiss);

    start();
    return toast;
}

/* ============================================================
   ШАПКА ПРИ СКРОЛЛЕ — единственный владелец
   ============================================================ */
export function initHeaderScroll() {
    const header = $('.vk-header');
    if (!header) return;

    let ticking = false;

    function update() {
        header.classList.toggle('is-scrolled', window.scrollY > 8);
        ticking = false;
    }

    window.addEventListener('scroll', () => {
        if (!ticking) {
            requestAnimationFrame(update);
            ticking = true;
        }
    }, { passive: true });

    update();
}
