'use strict';
import { showToast, initHeaderScroll, initMagnetic, initCursorFollower } from './ui.js';
import { initReveal } from './motion.js';
import { initSchedule } from './schedule.js';
import { initCustomSelects, refreshCustomSelect } from './booking-selects.js';
import { initPickers } from './booking-pickers.js';
import { initRoomSelect, initBookingForm, initBookButtons } from './booking-form.js';
import { initSearch } from './search.js';
import { initPrefetch } from './prefetch.js';

// 0. ГЛАЗ ДЛЯ ПАРОЛЯ (Финальный фикс для Safari)
document.addEventListener('click', function(e) {
    const btn = e.target.closest('.toggle-password');
    if (!btn) return;

    e.preventDefault();

    const targetId = btn.getAttribute('data-target');
    const input = document.getElementById(targetId);
    if (!input) return;

    const isPassword = input.getAttribute('type') === 'password';

    // 1. Добавляем класс (для Safari)
    input.classList.toggle('show-password');

    // 2. Меняем тип (для Chrome/Firefox)
    input.setAttribute('type', isPassword ? 'text' : 'password');

    // 3. Меняем цвет иконки
    btn.classList.toggle('is-visible', isPassword);
});

document.addEventListener('DOMContentLoaded', () => {
    // 1. LENIS
    if (typeof Lenis !== 'undefined') {
        const lenis = new Lenis({
            duration: 1.0,
            easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
            direction: 'vertical',
            smooth: true,
            smoothTouch: false,
        });
        window.lenis = lenis;
        function raf(time) { lenis.raf(time); requestAnimationFrame(raf); }
        requestAnimationFrame(raf);
        document.querySelectorAll('a[href^="#"]').forEach(anchor => {
            anchor.addEventListener('click', function (e) {
                e.preventDefault();
                const target = document.querySelector(this.getAttribute('href'));
                if (target) lenis.scrollTo(target, { offset: -80 });
            });
        });
    }

    // 2. Запрет скролла внутри видимых списков
    document.addEventListener('wheel', (e) => {
        const optionsList = e.target.closest('.custom-options');
        if (optionsList) {
            const style = window.getComputedStyle(optionsList);
            const isVisible = style.visibility !== 'hidden' && style.opacity !== '0';
            if (isVisible && optionsList.scrollHeight > optionsList.clientHeight) {
                e.stopPropagation();
            }
        }
    }, { capture: true, passive: false });

    // 3. БАЗА
    try { initHeaderScroll(); } catch (err) { console.error('initHeaderScroll', err); }
    try { initMagnetic(); } catch (err) { console.error('initMagnetic', err); }
    try { initCursorFollower(); } catch (err) { console.error('initCursorFollower', err); }
    try { initReveal(); } catch (err) { console.error('initReveal', err); }
    try { initCustomSelects(); } catch (err) { console.error('initCustomSelects', err); }

    // 4. ПОИСК
    try {
        const searchForm = document.querySelector('.search-form');
        if (searchForm) {
            const dateSelect = searchForm.querySelector('select[name="date"]');
            const startSelect = searchForm.querySelector('select[name="start"]');
            const endSelect = searchForm.querySelector('select[name="end"]');

            if (dateSelect && startSelect && endSelect) {
                const rebuildTimes = () => {
                    const currentDate = dateSelect.value;
                    if (!currentDate) return;

                    const today = new Date();
                    const todayStr = `${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}-${String(today.getDate()).padStart(2,'0')}`;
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
                setTimeout(rebuildTimes, 100);
            }
        }
    } catch (err) { console.error('Search form error', err); }

    // 5. МОДУЛИ
    try { initRoomSelect(); } catch (err) { console.error('initRoomSelect', err); }
    try { initPickers(); } catch (err) { console.error('initPickers', err); }
    try { initBookingForm(); } catch (err) { console.error('initBookingForm', err); }
    try { initBookButtons(); } catch (err) { console.error('initBookButtons', err); }
    try { initSchedule(); } catch (err) { console.error('initSchedule', err); }
    try { initSearch(); } catch (err) { console.error('initSearch', err); }
    try { initPrefetch(); } catch (err) { console.error('initPrefetch', err); }

    // 6. ПРОЖЕКТОР
    try {
        document.querySelectorAll('.room-card').forEach(card => {
            card.addEventListener('mousemove', (e) => {
                const rect = card.getBoundingClientRect();
                card.style.setProperty('--mouse-x', `${e.clientX - rect.left}px`);
                card.style.setProperty('--mouse-y', `${e.clientY - rect.top}px`);
            });
        });
    } catch (err) { console.error('Spotlight error', err); }

    // 7. ОБРАБОТКА DJANGO MESSAGES
    try {
        const alerts = document.querySelectorAll('#ajax-alerts > div');
        if (alerts.length > 0) {
            alerts.forEach(el => {
                const text = el.textContent.trim();
                if (!text) return;
                const tags = el.dataset.tags || '';
                let type = 'success';
                if (tags.includes('error') || el.classList.contains('form-errors-box')) {
                    type = 'error';
                } else if (tags.includes('edit')) {
                    type = 'edit';
                }
                showToast(text, type);
            });
            const ajaxAlerts = document.getElementById('ajax-alerts');
            if (ajaxAlerts) ajaxAlerts.innerHTML = '';
        }
    } catch (err) { console.error('Messages error', err); }
});