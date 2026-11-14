'use strict';
import { $, $$, fetchJSON, fetchText, csrfToken } from './utils.js';
import { showToast } from './ui.js';

let scheduleAbortCtrl = null;

export function bindCancelForms() {
    $$('.cancel-form').forEach(form => {
        if (form.dataset.bound === '1') return;
        form.dataset.bound = '1';
        form.addEventListener('submit', async (e) => {
            e.preventDefault();

            const btn = form.querySelector('button[type="submit"]');
            const row = form.closest('tr');
            if (!btn || !row) return;

            btn.disabled = true;
            row.classList.add('is-optimistic-removing');

            try {
                const data = await fetchJSON(form.action, {
                    method: 'POST',
                    headers: { 'X-CSRFToken': csrfToken() },
                });
                if (data.status !== 'success') throw new Error(data.message || 'Не удалось');

                row.classList.add('is-removing');
                setTimeout(() => {
                    row.remove();
                    // Если после удаления строк не осталось — рисуем красивую заглушку
                    if (!$('#bookings-table-body tr:not(.empty-row)')) renderEmpty();
                }, 260);

                showToast(data.message || 'Бронь отменена', 'success');
            } catch (err) {
                row.classList.remove('is-optimistic-removing');
                btn.disabled = false;
                showToast(err.message || 'Ошибка', 'error');
            }
        });
    });
}

function renderEmpty() {
    const tbody = $('#bookings-table-body');
    if (!tbody) return;

    // Вставляем красивую карточку вместо текста
    tbody.innerHTML = `
        <tr class="empty-row">
            <td colspan="5">
                <div class="premium-empty-state">
                    <div class="premium-empty-icon">
                        <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                            <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
                            <line x1="16" y1="2" x2="16" y2="6"></line>
                            <line x1="8" y1="2" x2="8" y2="6"></line>
                            <line x1="3" y1="10" x2="21" y2="10"></line>
                        </svg>
                    </div>
                    <h3>На этот день у вас пока нет броней</h3>
                    <p>Самое время запланировать встречу, собрать команду и забронировать переговорную.</p>
                    <a href="#booking-form" class="btn">Забронировать</a>
                </div>
            </td>
        </tr>
    `;
}

export function bindScheduleNav() {
    $$('.schedule-nav-btn').forEach(link => {
        if (link.dataset.bound === '1') return;
        link.dataset.bound = '1';
        link.addEventListener('click', (e) => {
            e.preventDefault();
            const newDate = link.getAttribute('data-date');
            if (!newDate) return;
            const url = new URL(window.location.href);
            url.searchParams.set('date', newDate);
            loadSchedule(url.toString(), { push: true });
        });
    });
}

export async function loadSchedule(url, { push } = {}) {
    if (scheduleAbortCtrl) scheduleAbortCtrl.abort();
    const myCtrl = new AbortController();
    scheduleAbortCtrl = myCtrl;

    const current = $('#schedule-content');
    if (!current) return;

    const startHeight = current.offsetHeight;
    current.style.height = `${startHeight}px`;
    current.style.overflow = 'hidden';
    current.style.transition = 'opacity 0.25s ease, transform 0.25s ease';

    current.style.opacity = '0';
    current.style.transform = 'translateY(8px)';

    try {
        const html = await fetchText(url, { signal: myCtrl.signal });
        const doc = new DOMParser().parseFromString(html, 'text/html');
        const fresh = doc.getElementById('schedule-content');
        if (!fresh) return;

        await new Promise(r => setTimeout(r, 250));
        if (myCtrl.signal.aborted) return;

        current.innerHTML = fresh.innerHTML;

        current.style.height = 'auto';
        const endHeight = current.offsetHeight;
        current.style.height = `${startHeight}px`;

        current.style.transition = 'none';
        current.style.transform = 'translateY(-8px)';
        void current.offsetWidth;

        requestAnimationFrame(() => {
            current.style.transition = 'opacity 0.4s ease, transform 0.4s cubic-bezier(0.16, 1, 0.3, 1), height 0.4s cubic-bezier(0.16, 1, 0.3, 1)';
            current.style.opacity = '1';
            current.style.transform = 'translateY(0)';
            current.style.height = `${endHeight}px`;
        });

        setTimeout(() => {
            current.style.height = '';
            current.style.overflow = '';
            current.style.transition = '';
            current.style.transform = '';
            current.style.opacity = '';
        }, 450);

        bindScheduleNav();
        bindCancelForms();
        if (push) history.pushState({ url }, '', url);
    } catch (err) {
        if (err.name !== 'AbortError') {
            current.style.opacity = '';
            current.style.transform = '';
            current.style.height = '';
            current.style.overflow = '';
            window.location.href = url;
        }
    }
}

export async function refreshScheduleContent() {
    const current = $('#schedule-content');
    if (!current) return;

    const startHeight = current.offsetHeight;
    current.style.height = `${startHeight}px`;
    current.style.overflow = 'hidden';
    current.style.transition = 'opacity 0.25s ease, transform 0.25s ease';
    current.style.opacity = '0';
    current.style.transform = 'translateY(8px)';

    try {
        const html = await fetchText(window.location.href);
        const doc = new DOMParser().parseFromString(html, 'text/html');
        const fresh = doc.getElementById('schedule-content');
        if (!fresh) return;

        await new Promise(r => setTimeout(r, 250));

        current.innerHTML = fresh.innerHTML;

        current.style.height = 'auto';
        const endHeight = current.offsetHeight;
        current.style.height = `${startHeight}px`;

        current.style.transition = 'none';
        current.style.transform = 'translateY(-8px)';
        void current.offsetWidth;

        requestAnimationFrame(() => {
            current.style.transition = 'opacity 0.4s ease, transform 0.4s cubic-bezier(0.16, 1, 0.3, 1), height 0.4s cubic-bezier(0.16, 1, 0.3, 1)';
            current.style.opacity = '1';
            current.style.transform = 'translateY(0)';
            current.style.height = `${endHeight}px`;
        });

        setTimeout(() => {
            current.style.height = '';
            current.style.overflow = '';
            current.style.transition = '';
            current.style.transform = '';
            current.style.opacity = '';
        }, 450);

        bindCancelForms();
        bindScheduleNav();
    } catch (_) {
        current.style.opacity = '';
        current.style.transform = '';
        current.style.height = '';
        current.style.overflow = '';
    }
}

export function initSchedule() {
    bindScheduleNav();
    bindCancelForms();
    window.addEventListener('popstate', () => loadSchedule(window.location.href, { push: false }));
}