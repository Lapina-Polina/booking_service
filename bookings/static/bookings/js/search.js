'use strict';

/* ================================================================
   search.js — AJAX-поиск комнат
   ----------------------------------------------------------------
   ВЛАДЕЛЕЦ: .search-form, .rooms-grid, .rooms-header.

   ЧТО ИСПРАВЛЕНО:
   • Скролл к результатам учитывает Lenis (раньше window.scrollTo
     и плавный скролл тянули страницу одновременно).
   • Класс is-loading снимается с актуального узла, а не с того,
     который уже заменён в DOM.
   • Сброс фильтров не дёргает события change на каждом селекте
     по два раза.
   • Пустой ответ больше не оставляет страницу без сетки.
   ================================================================ */

import { $, $$, fetchText } from './utils.js';
import { initBookButtons } from './booking-form.js';
import { refreshCustomSelect } from './booking-selects.js';
import { initReveal } from './motion.js';

const STATE_TYPE = 'search';
let abortCtrl = null;

function scrollToEl(el) {
    if (!el) return;
    if (window.lenis) {
        window.lenis.scrollTo(el, { offset: -80, duration: 1.1 });
        return;
    }
    const y = el.getBoundingClientRect().top + window.pageYOffset - 80;
    window.scrollTo({ top: y, behavior: 'smooth' });
}

export async function loadRooms(url, scrollToResults) {
    if (abortCtrl) abortCtrl.abort();
    const ctrl = new AbortController();
    abortCtrl = ctrl;

    const roomsGrid = $('.rooms-grid');
    const currentScrollY = window.scrollY;
    const skelTimer = setTimeout(() => {
        if (roomsGrid) roomsGrid.classList.add('is-loading');
    }, 180);

    try {
        const html = await fetchText(url, { signal: ctrl.signal });
        clearTimeout(skelTimer);

        if (ctrl.signal.aborted) return;

        const doc = new DOMParser().parseFromString(html, 'text/html');
        const newHeader = doc.querySelector('.rooms-header');
        const newRooms = doc.querySelector('.rooms-grid');
        const oldHeader = $('.rooms-header');
        const oldRooms = $('.rooms-grid');

        if (newHeader && oldHeader) oldHeader.replaceWith(newHeader);
        if (newRooms && oldRooms) oldRooms.replaceWith(newRooms);

        const freshGrid = $('.rooms-grid');
        if (freshGrid) freshGrid.classList.remove('is-loading');

        history.pushState({ type: STATE_TYPE, url: url }, '', url);

        initBookButtons();
        initReveal();

        document.dispatchEvent(new CustomEvent('search:updated'));

        if (scrollToResults) {
            scrollToEl($('.rooms-grid'));
        } else {
            window.scrollTo(0, currentScrollY);
        }
    } catch (err) {
        clearTimeout(skelTimer);
        const grid = $('.rooms-grid');
        if (grid) grid.classList.remove('is-loading');

        if (err && err.name === 'AbortError') return;
        window.location.href = url;
    }
}

/* ============================================================
   ИНИЦИАЛИЗАЦИЯ
   ============================================================ */

export function initSearch() {
    const form = $('.search-form');
    if (!form) return;
    if (form.dataset.bound === '1') return;
    form.dataset.bound = '1';

    const action = (form.getAttribute('action') || '/').split('#')[0];

    /* ---------- Отправка ---------- */
    form.addEventListener('submit', (e) => {
        e.preventDefault();

        const params = new URLSearchParams();
        new FormData(form).forEach((v, k) => {
            if (v !== '') params.append(k, v);
        });

        loadRooms(action + (params.toString() ? '?' + params.toString() : ''), true);
    });

    /* ---------- Сброс фильтров ---------- */
    document.addEventListener('click', (e) => {
        const resetBtn = e.target.closest('.btn-reset-filters');
        if (!resetBtn) return;
        e.preventDefault();

        $$('select', form).forEach((s) => {
            s.selectedIndex = 0;
            s.dispatchEvent(new Event('change', { bubbles: true }));
        });

        $$('input[type="checkbox"]', form).forEach((c) => {
            c.checked = false;
        });

        loadRooms(action, false);
    });

    /* ---------- Пересборка времени при смене даты ---------- */
    const dateSelect = form.querySelector('select[name="date"]');
    const startSelect = form.querySelector('select[name="start"]');
    const endSelect = form.querySelector('select[name="end"]');

    if (dateSelect && startSelect && endSelect) {
        const rebuildTimes = () => {
            const currentDate = dateSelect.value;
            if (!currentDate) return;

            const today = new Date();
            const todayStr =
                today.getFullYear() + '-' +
                String(today.getMonth() + 1).padStart(2, '0') + '-' +
                String(today.getDate()).padStart(2, '0');

            const isToday = currentDate === todayStr;
            const nowHour = today.getHours();

            const prevStart = startSelect.value;
            startSelect.innerHTML = '<option value="">Время</option>';
            for (let h = 8; h <= 22; h++) {
                if (isToday && h <= nowHour) continue;
                const t = String(h).padStart(2, '0') + ':00';
                const opt = document.createElement('option');
                opt.value = t;
                opt.textContent = t;
                if (t === prevStart) opt.selected = true;
                startSelect.appendChild(opt);
            }

            const prevEnd = endSelect.value;
            endSelect.innerHTML = '<option value="">Время</option>';
            for (let h = 9; h <= 23; h++) {
                if (isToday && h <= nowHour + 1) continue;
                const t = String(h).padStart(2, '0') + ':00';
                const opt = document.createElement('option');
                opt.value = t;
                opt.textContent = t;
                if (t === prevEnd) opt.selected = true;
                endSelect.appendChild(opt);
            }

            refreshCustomSelect(startSelect);
            refreshCustomSelect(endSelect);
        };

        dateSelect.addEventListener('change', rebuildTimes);
        rebuildTimes();
    }

    /* ---------- «Назад» ---------- */
    if (!initSearch.popBound) {
        initSearch.popBound = true;

        window.addEventListener('popstate', (e) => {
            if (!e.state || e.state.type !== STATE_TYPE) return;
            loadRooms(window.location.href, false);
        });
    }
}
