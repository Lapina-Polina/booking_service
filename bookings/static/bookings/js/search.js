'use strict';
import { $, $$, fetchText } from './utils.js';
import { initBookButtons } from './booking-form.js';
import { refreshCustomSelect } from './booking-selects.js';
import { initReveal } from './motion.js';

const STATE_TYPE = 'search';
let abortCtrl = null;

export async function loadRooms(url, scrollToResults) {
    if (abortCtrl) abortCtrl.abort();
    const myCtrl = new AbortController();
    abortCtrl = myCtrl;

    const roomsGrid = $('.rooms-grid');
    const skelTimer = setTimeout(() => roomsGrid?.classList.add('is-loading'), 180);
    const currentScrollY = window.scrollY;

    try {
        const html = await fetchText(url, { signal: myCtrl.signal });
        clearTimeout(skelTimer);
        roomsGrid?.classList.remove('is-loading');

        const doc = new DOMParser().parseFromString(html, 'text/html');
        const newHeader = doc.querySelector('.rooms-header');
        const oldHeader = $('.rooms-header');
        const newRooms = doc.querySelector('.rooms-grid');
        const oldRooms = $('.rooms-grid');

        if (oldHeader && newHeader) oldHeader.replaceWith(newHeader);
        if (oldRooms && newRooms) oldRooms.replaceWith(newRooms);

        history.pushState({ type: STATE_TYPE, url }, '', url);
        initBookButtons();
        initReveal();

        if (scrollToResults) {
            const target = $('#rooms-grid');
            if (target) {
                const y = target.getBoundingClientRect().top + window.pageYOffset - 80;
                window.scrollTo({ top: y, behavior: 'smooth' });
            }
        } else {
            window.scrollTo(0, currentScrollY);
        }
    } catch (err) {
        clearTimeout(skelTimer);
        roomsGrid?.classList.remove('is-loading');
        if (err.name !== 'AbortError') window.location.href = url;
    }
}

export function initSearch() {
    const form = $('.search-form');
    if (!form) return;
    if (form.dataset.bound === '1') return;
    form.dataset.bound = '1';

    form.addEventListener('submit', (e) => {
        e.preventDefault();
        const params = new URLSearchParams();
        new FormData(form).forEach((v, k) => { if (v !== '') params.append(k, v); });
        const base = (form.getAttribute('action') || '/').split('#')[0];
        loadRooms(base + (params.toString() ? '?' + params.toString() : ''), true);
    });

    document.addEventListener('click', (e) => {
        const resetBtn = e.target.closest('.btn-reset-filters');
        if (!resetBtn) return;
        e.preventDefault();

        const dateSelect = form.querySelector('select[name="date"]');
        if (dateSelect) {
            dateSelect.selectedIndex = 0;
            dateSelect.dispatchEvent(new Event('change', { bubbles: true }));
        }

        $$('select', form).forEach(s => {
            if (s === dateSelect) return;
            s.selectedIndex = 0;
            const wrapper = s.nextElementSibling;
            if (wrapper && wrapper.classList.contains('custom-select-wrapper')) {
                const trigger = wrapper.querySelector('.custom-select-trigger span');
                if (trigger) trigger.textContent = s.options[0]?.text || 'Время';
                wrapper.querySelectorAll('.custom-option').forEach(o => o.classList.remove('selected'));
            }
        });

        $$('input[type="checkbox"]', form).forEach(c => {
            c.checked = false;
            c.dispatchEvent(new Event('change', { bubbles: true }));
        });

        loadRooms((form.getAttribute('action') || '/').split('#')[0], false);
    });

    const dateSelect = form.querySelector('select[name="date"]');
    const startSelect = form.querySelector('select[name="start"]');
    const endSelect = form.querySelector('select[name="end"]');

    if (dateSelect && startSelect && endSelect) {
        const rebuildTimes = () => {
            const currentDate = dateSelect.value;
            if (!currentDate) return;

            const today = new Date();
            const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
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

    // «Назад» — только для состояний, созданных поиском
    if (!initSearch.popBound) {
        initSearch.popBound = true;
        window.addEventListener('popstate', (e) => {
            if (e.state?.type !== STATE_TYPE) return;
            loadRooms(window.location.href, false);
        });
    }
}
