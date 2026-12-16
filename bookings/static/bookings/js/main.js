'use strict';

/* ================================================================
   main.js — единственная точка входа
   ----------------------------------------------------------------
   Порядок важен: сначала восстановление позиции, потом каркас,
   потом модули, в конце reveal (чтобы все блоки уже были в DOM).

   ЧЕГО ЗДЕСЬ НЕТ:
   • initRoomSelect — дубль выбора комнаты (владелец initRoomPick).
   • initPrefetch — при Cache-Control: no-store префетч бесполезен.
   • inline-скрипта выбора комнаты — жил в room_list.html.
   • второго обработчика скролла шапки — владелец ui.js.
   ================================================================ */

import { showToast, initHeaderScroll } from './ui.js';
import { initReveal, revealAll } from './motion.js';
import { initGallery } from './gallery.js';
import { initSchedule } from './schedule.js';
import { initCustomSelects } from './booking-selects.js';
import { initPickers } from './booking-pickers.js';
import { initRoomPick, initBookingForm, initBookButtons } from './booking-form.js';
import { initSearch } from './search.js';

/* ================================================================
   ГЛАЗ ДЛЯ ПАРОЛЯ
   Делегирование: работает и на страницах, добавленных позже.
   ================================================================ */
document.addEventListener('click', (e) => {
    const btn = e.target.closest('.toggle-password');
    if (!btn) return;

    e.preventDefault();

    const input = document.getElementById(btn.getAttribute('data-target'));
    if (!input) return;

    const isPassword = input.getAttribute('type') === 'password';
    input.setAttribute('type', isPassword ? 'text' : 'password');
    btn.classList.toggle('is-visible', isPassword);
    btn.setAttribute('aria-pressed', isPassword ? 'true' : 'false');
});

/* ================================================================
   ВОССТАНОВЛЕНИЕ ПОЗИЦИИ СКРОЛЛА
   ----------------------------------------------------------------
   Зачем: листание календаря по стрелкам месяца — это переход на
   новую страницу. Браузер сбрасывает скролл вверх, и человек
   «теряет место». Сохраняем позицию перед уходом и возвращаем
   её при загрузке.

   Работает только на страницах календаря: на остальных нативное
   поведение браузера лучше (кнопка «Назад» возвращает точно).
   ================================================================ */
const SCROLL_KEY = 'core:scroll-y';

function isCalendarPage() {
    return !!document.querySelector('.month-calendar');
}

function initScrollRestore() {
    if (!isCalendarPage()) return false;

    /* Браузер не должен восстанавливать сам — иначе два механизма
       будут спорить и страница дёрнется дважды */
    if ('scrollRestoration' in history) {
        history.scrollRestoration = 'manual';
    }

    const saved = sessionStorage.getItem(SCROLL_KEY);
    sessionStorage.removeItem(SCROLL_KEY);

    if (saved === null) return false;

    const y = parseInt(saved, 10);
    if (!Number.isFinite(y) || y <= 0) return false;

    /* Пользователь вернулся на то же место — «всплывать» там нечему,
       поэтому reveal отключаем целиком, а не ждём наблюдателя */
    revealAll();

    requestAnimationFrame(() => {
        if (window.lenis) {
            /* resize() обязателен: без него Lenis держит высоту
               документа, вычисленную до отрисовки, и scrollTo упирается
               в старый предел. */
            window.lenis.resize();
            window.lenis.scrollTo(y, { immediate: true });
        } else {
            window.scrollTo(0, y);
        }
    });

    return true;
}

/* Запоминаем позицию перед уходом на другую страницу сайта */
document.addEventListener('click', (e) => {
    if (!isCalendarPage()) return;

    const link = e.target.closest('a[href]');
    if (!link) return;

    const href = link.getAttribute('href');
    if (!href || href.startsWith('#') || link.target === '_blank') return;
    if (link.hasAttribute('download')) return;

    try {
        const url = new URL(href, location.href);
        if (url.origin !== location.origin) return;
        sessionStorage.setItem(SCROLL_KEY, String(window.scrollY));
    } catch (_) { /* некорректный URL — просто не сохраняем */ }
}, true);

/* ================================================================
   ПЛАВНЫЙ СКРОЛЛ (Lenis) + ЯКОРЯ
   ================================================================ */
function initSmoothScroll() {
    if (typeof Lenis === 'undefined') return null;

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return null;

    const lenis = new Lenis({
        duration: 1.05,
        /* ease-out-expo: быстрый старт, длинный мягкий выдох —
           это и есть «плавность как в Apple» */
        easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
        smoothWheel: true,
        smoothTouch: false,
    });

    window.lenis = lenis;

    let rafId = null;

    function loop(time) {
        lenis.raf(time);
        rafId = requestAnimationFrame(loop);
    }

    function startLoop() {
        if (rafId) return;
        rafId = requestAnimationFrame(loop);
    }

    function stopLoop() {
        if (!rafId) return;
        cancelAnimationFrame(rafId);
        rafId = null;
    }

    startLoop();

    /* Не жжём кадры на скрытой вкладке */
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) stopLoop();
        else startLoop();
    });

    /* Единственный механизм прокрутки к якорю.
       skip-link не перехватываем — иначе ломается перенос фокуса. */
    document.addEventListener('click', (e) => {
        const anchor = e.target.closest('a[href^="#"]');
        if (!anchor || anchor.classList.contains('skip-link')) return;

        const href = anchor.getAttribute('href');
        if (!href || href === '#') return;

        /* getElementById, а не querySelector: "#2024" не сломает парсер */
        const target = document.getElementById(href.slice(1));
        if (!target) return;

        e.preventDefault();
        lenis.scrollTo(target, { offset: -80, duration: 1.1 });
    });

    return lenis;
}

/* ================================================================
   ЗАПУСК
   ================================================================ */
function boot() {
    /* 0. Позиция скролла — до всего остального, чтобы reveal
          не успел спрятать блоки */
    let restored = false;
    try { restored = initScrollRestore(); } catch (err) { console.error('[main] scroll-restore', err); }

    initSmoothScroll();

    /* 1. Каркас */
    try { initHeaderScroll(); } catch (err) { console.error('[main] header', err); }
    try { initCustomSelects(); } catch (err) { console.error('[main] selects', err); }

    /* 2. Форма брони */
    try { initRoomPick(); } catch (err) { console.error('[main] room-pick', err); }
    try { initPickers(); } catch (err) { console.error('[main] pickers', err); }
    try { initBookingForm(); } catch (err) { console.error('[main] booking-form', err); }
    try { initBookButtons(); } catch (err) { console.error('[main] book-buttons', err); }

    /* 3. Расписание, поиск, галерея */
    try { initSchedule(); } catch (err) { console.error('[main] schedule', err); }
    try { initSearch(); } catch (err) { console.error('[main] search', err); }
    try { initGallery(); } catch (err) { console.error('[main] gallery', err); }

    /* 4. Появление блоков — последним, когда DOM готов.
          Если позицию только что восстановили — reveal отключён,
          повторный вызов ничего не испортит. */
    if (!restored) {
        try { initReveal(); } catch (err) { console.error('[main] reveal', err); }
    }

    /* 5. Django messages → тосты */
    try {
        const alerts = document.querySelectorAll('#ajax-alerts > div');
        if (alerts.length) {
            alerts.forEach((el) => {
                const text = el.textContent.trim();
                if (!text) return;

                const tags = el.dataset.tags || '';
                let type = 'success';
                if (tags.indexOf('error') !== -1) type = 'error';
                else if (tags.indexOf('edit') !== -1) type = 'edit';

                showToast(text, type);
            });

            const box = document.getElementById('ajax-alerts');
            if (box) box.innerHTML = '';
        }
    } catch (err) { console.error('[main] messages', err); }
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
} else {
    boot();
}
