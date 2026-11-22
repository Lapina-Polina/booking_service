'use strict';
import { showToast, initHeaderScroll } from './ui.js';
import { initReveal } from './motion.js';
import { initSchedule } from './schedule.js';
import { initCustomSelects } from './booking-selects.js';
import { initPickers } from './booking-pickers.js';
import { initRoomSelect, initBookingForm, initBookButtons } from './booking-form.js';
import { initSearch } from './search.js';
import { initPrefetch } from './prefetch.js';

// ГЛАЗ ДЛЯ ПАРОЛЯ
document.addEventListener('click', function (e) {
    const btn = e.target.closest('.toggle-password');
    if (!btn) return;
    e.preventDefault();
    const targetId = btn.getAttribute('data-target');
    const input = document.getElementById(targetId);
    if (!input) return;
    const isPassword = input.getAttribute('type') === 'password';
    input.classList.toggle('show-password');
    input.setAttribute('type', isPassword ? 'text' : 'password');
    btn.classList.toggle('is-visible', isPassword);
});

document.addEventListener('DOMContentLoaded', () => {
    // 1. LENIS (плавный скролл)
    if (typeof Lenis !== 'undefined') {
        const lenis = new Lenis({
            duration: 1.0,
            easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
            smooth: true,
            smoothTouch: false,
        });
        window.lenis = lenis;
        function raf(time) { lenis.raf(time); requestAnimationFrame(raf); }
        requestAnimationFrame(raf);

        // Skip-link (#main-content) не перехватываем — иначе ломается перенос фокуса
        document.querySelectorAll('a[href^="#"]').forEach(anchor => {
            if (anchor.classList.contains('skip-link')) return;
            anchor.addEventListener('click', function (e) {
                const href = this.getAttribute('href');
                if (!href || href === '#') return;
                const target = document.querySelector(href);
                if (!target) return;
                e.preventDefault();
                lenis.scrollTo(target, { offset: -80 });
            });
        });
    }

    // 2. БАЗА
    try { initHeaderScroll(); } catch (err) { console.error(err); }
    try { initReveal(); } catch (err) { console.error(err); }
    try { initCustomSelects(); } catch (err) { console.error(err); }

    // 3. МОДУЛИ
    try { initRoomSelect(); } catch (err) { console.error(err); }
    try { initPickers(); } catch (err) { console.error(err); }
    try { initBookingForm(); } catch (err) { console.error(err); }
    try { initBookButtons(); } catch (err) { console.error(err); }
    try { initSchedule(); } catch (err) { console.error(err); }
    try { initSearch(); } catch (err) { console.error(err); }
    try { initPrefetch(); } catch (err) { console.error(err); }

    // 4. DJANGO MESSAGES → тосты
    try {
        const alerts = document.querySelectorAll('#ajax-alerts > div');
        if (alerts.length > 0) {
            alerts.forEach(el => {
                const text = el.textContent.trim();
                if (!text) return;
                const tags = el.dataset.tags || '';
                let type = 'success';
                if (tags.includes('error')) type = 'error';
                else if (tags.includes('edit')) type = 'edit';
                showToast(text, type);
            });
            const ajaxAlerts = document.getElementById('ajax-alerts');
            if (ajaxAlerts) ajaxAlerts.innerHTML = '';
        }
    } catch (err) { console.error(err); }
});
