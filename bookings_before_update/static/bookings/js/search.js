'use strict';
import { $, $$, fetchText } from './utils.js';
import { initBookButtons } from './booking-form.js';

let abortCtrl = null;

export async function loadRooms(url, scrollToResults) {
    if (abortCtrl) abortCtrl.abort();
    const myCtrl = new AbortController();
    abortCtrl = myCtrl;

    const roomsGrid = $('.rooms-grid');
    const skelTimer = setTimeout(() => roomsGrid?.classList.add('is-loading'), 180);

    // ЗАПОМИНАЕМ ПОЗИЦИЮ СКРОЛЛА (САМУЮ ВЕРХНЮЮ ТОЧКУ)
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

        history.pushState({ url }, '', url);
        initBookButtons();

        if (scrollToResults) {
            // Скролл к результатам (только если нажали "Найти")
            const target = $('#rooms-grid');
            if (target) {
                const y = target.getBoundingClientRect().top + window.pageYOffset - 80;
                window.scrollTo({ top: y, behavior: 'smooth' });
            }
        } else {
            // ВОЗВРАЩАЕМ НА ТУ ЖЕ ПОЗИЦИЮ (если нажали "Сбросить")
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

    // 1. Обработка поиска
    form.addEventListener('submit', (e) => {
        e.preventDefault();
        const params = new URLSearchParams();
        new FormData(form).forEach((v, k) => { if (v !== '') params.append(k, v); });
        const base = (form.getAttribute('action') || '/').split('#')[0];
        loadRooms(base + (params.toString() ? '?' + params.toString() : ''), true);
    });

    // 2. ГЛОБАЛЬНЫЙ ПЕРЕХВАТ КЛИКА ПО "СБРОСИТЬ" (Ловит все кнопки на странице)
    document.addEventListener('click', function(e) {
        const resetBtn = e.target.closest('.btn-reset-filters');
        if (!resetBtn) return; // Если кликнули не по сбросу — игнорируем

        e.preventDefault(); // ЖЕСТКО БЛОКИРУЕМ ПЕРЕЗАГРУЗКУ СТРАНИЦЫ
        e.stopPropagation();

        // Очищаем все селекты в форме
        $$('select', form).forEach(s => {
            s.selectedIndex = 0;
            s.dispatchEvent(new Event('change', { bubbles: true }));
            const wrapper = s.closest('.custom-select-wrapper');
            if (wrapper) {
                const trigger = wrapper.querySelector('.custom-select-trigger span');
                if (trigger) trigger.textContent = s.options[0]?.text || 'Выберите';
                wrapper.querySelectorAll('.custom-option').forEach(o => o.classList.remove('selected'));
            }
        });

        // Очищаем чекбоксы оборудования
        $$('input[type="checkbox"]', form).forEach(c => {
            c.checked = false;
            c.dispatchEvent(new Event('change', { bubbles: true }));
        });

        // Загружаем комнаты на том же месте
        loadRooms((form.getAttribute('action') || '/').split('#')[0], false);
    });
}