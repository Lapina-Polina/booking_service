'use strict';

/* ================================================================
   calendar.js — месячная сетка и модальное окно дня
   ----------------------------------------------------------------
   Подключение в calendar.html:
     <script src="{% static 'bookings/js/calendar.js' %}"></script>
   Обычный скрипт, НЕ модуль: import/export запрещены.

   Стрелки месяца в шаблоне размечены как .segmented-nav__btn —
   именно по этому классу и перехватывается клик. Раньше код искал
   .calendar-arrow-btn, которого нет, поэтому клик уходил по href
   и страница перезагружалась целиком.

   Данные дня: <script id="bookings-data" type="application/json">.
   Пользовательский текст вставляется только через textContent.
   ================================================================ */

let bound = false;
let els = null;
let byDate = new Map();

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/* Ссылки навигации по месяцам (в calendar.html — segmented-nav) */
const NAV_SELECTOR =
    '.calendar-page .segmented-nav__btn[href], ' +
    '.calendar-page .segmented-nav__action[href]';

function parseBookings(text) {
    let data;
    try {
        data = JSON.parse(text || '[]');
    } catch (error) {
        console.error('[calendar.js] Не удалось прочитать данные календаря:', error);
        return new Map();
    }

    if (!Array.isArray(data)) {
        console.error('[calendar.js] Данные календаря должны быть массивом.');
        return new Map();
    }

    const map = new Map();

    data.forEach((booking) => {
        if (!booking || typeof booking.date !== 'string' || !DATE_RE.test(booking.date)) return;
        if (!map.has(booking.date)) map.set(booking.date, []);
        map.get(booking.date).push(booking);
    });

    /* Порядок внутри дня не зависит от бэкенда */
    map.forEach((list) => {
        list.sort((a, b) => String(a.start || '').localeCompare(String(b.start || '')));
    });

    return map;
}

function createTextElement(className, text) {
    const element = document.createElement('div');
    element.className = className;
    element.textContent = typeof text === 'string' ? text : '';
    return element;
}

function openModal(dateStr, bookings, trigger) {
    if (!els) return;

    const parts = dateStr.split('-').map(Number);
    const year = parts[0];
    const month = parts[1];
    const day = parts[2];
    const dateObj = new Date(year, month - 1, day);

    if (
        dateObj.getFullYear() !== year ||
        dateObj.getMonth() !== month - 1 ||
        dateObj.getDate() !== day
    ) {
        return;
    }

    const alreadyOpen = els.modal.classList.contains('is-open');

    if (!alreadyOpen) {
        els.previousFocus = trigger;
        els.previousBodyOverflow = document.body.style.overflow;
        els.previousBodyPaddingRight = document.body.style.paddingRight;
    }

    els.modalDate.textContent = dateObj.toLocaleDateString('ru-RU', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
    });

    els.modalBookings.replaceChildren();

    bookings.forEach((booking) => {
        const item = document.createElement('div');
        item.className = 'modal-booking-item';

        const start = typeof booking.start === 'string' ? booking.start : '';
        const end = typeof booking.end === 'string' ? booking.end : '';
        item.appendChild(createTextElement('modal-booking-time', start + ' — ' + end));
        item.appendChild(createTextElement('modal-booking-room', booking.room));

        const title = typeof booking.title === 'string' && booking.title
            ? booking.title
            : 'Встреча';
        item.appendChild(createTextElement('modal-booking-title', title));

        const user = createTextElement('modal-booking-user', booking.user);

        if (booking.is_mine === true) {
            const mine = document.createElement('span');
            mine.className = 'modal-booking-mine';
            mine.textContent = '· вы';
            user.appendChild(mine);
        }

        item.appendChild(user);
        els.modalBookings.appendChild(item);
    });

    if (alreadyOpen) {
        els.closeButton.focus();
        return;
    }

    const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
    if (scrollbarWidth > 0) {
        document.body.style.paddingRight = scrollbarWidth + 'px';
    }
    document.body.style.overflow = 'hidden';

    if (window.lenis) window.lenis.stop();

    els.modal.classList.add('is-open');
    els.closeButton.focus();
}

function closeModal() {
    if (!els) return;
    if (!els.modal.classList.contains('is-open')) return;

    els.modal.classList.remove('is-open');

    document.body.style.overflow = els.previousBodyOverflow;
    document.body.style.paddingRight = els.previousBodyPaddingRight;

    if (window.lenis) window.lenis.start();

    if (els.previousFocus && els.previousFocus.isConnected) {
        els.previousFocus.focus({ preventScroll: true });
    }
}

function bindGlobals() {
    if (bound) return;
    bound = true;

    els.closeButton.addEventListener('click', closeModal);

    els.modal.addEventListener('mousedown', (event) => {
        els.overlayMouseDown = (event.target === els.modal);
    });

    els.modal.addEventListener('click', (event) => {
        if (event.target === els.modal && els.overlayMouseDown) closeModal();
        els.overlayMouseDown = false;
    });

    document.addEventListener('keydown', (event) => {
        if (!els.modal.classList.contains('is-open')) return;

        if (event.key === 'Escape') {
            event.preventDefault();
            closeModal();
            return;
        }

        if (event.key !== 'Tab') return;

        const focusable = els.modal.querySelectorAll(
            'button:not([disabled]), a[href], input:not([disabled]), ' +
            'select:not([disabled]), textarea:not([disabled]), ' +
            '[tabindex]:not([tabindex="-1"])'
        );

        if (!focusable.length) {
            event.preventDefault();
            els.modalContent.focus();
            return;
        }

        const first = focusable[0];
        const last = focusable[focusable.length - 1];

        if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
        }
    });
}

function bindCells() {
    document.querySelectorAll('.calendar-cell[data-date]').forEach((cell) => {
        if (cell.dataset.calBound === '1') return;

        const dateStr = cell.dataset.date;
        const dayBookings = byDate.get(dateStr);

        if (!dayBookings || !dayBookings.length) return;

        cell.dataset.calBound = '1';
        cell.classList.add('is-clickable');
        cell.setAttribute('role', 'button');
        cell.setAttribute('tabindex', '0');
        cell.setAttribute('aria-haspopup', 'dialog');
        cell.setAttribute('aria-controls', 'calendar-modal');

        cell.addEventListener('click', () => openModal(dateStr, dayBookings, cell));

        cell.addEventListener('keydown', (event) => {
            if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                openModal(dateStr, dayBookings, cell);
            }
        });
    });
}

function initCalendar() {
    const bookingsEl = document.getElementById('bookings-data');
    const modal = document.getElementById('calendar-modal');

    if (!bookingsEl || !modal) return;

    const modalDate = document.getElementById('modal-date');
    const modalBookings = document.getElementById('modal-bookings');
    const closeButton = modal.querySelector('.modal-close');
    const modalContent = modal.querySelector('.modal-content');

    if (!modalDate || !modalBookings || !closeButton || !modalContent) {
        console.error('[calendar.js] Не найдены обязательные элементы календаря.');
        return;
    }

    /* Защитный ARIA */
    if (!modal.hasAttribute('role')) modal.setAttribute('role', 'dialog');
    if (!modal.hasAttribute('aria-modal')) modal.setAttribute('aria-modal', 'true');
    if (!modal.hasAttribute('aria-labelledby')) modal.setAttribute('aria-labelledby', 'modal-date');
    if (!closeButton.hasAttribute('aria-label')) closeButton.setAttribute('aria-label', 'Закрыть');
    if (!modalContent.hasAttribute('tabindex')) modalContent.setAttribute('tabindex', '-1');

    /* Колесо внутри модалки не прокручивает страницу */
    modal.setAttribute('data-lenis-prevent', 'true');

    els = {
        modal,
        modalDate,
        modalBookings,
        closeButton,
        modalContent,
        previousFocus: null,
        previousBodyOverflow: '',
        previousBodyPaddingRight: '',
        overlayMouseDown: false,
    };

    byDate = parseBookings(bookingsEl.textContent);
    bindGlobals();
    bindCells();
}

/* ================================================================
   ПЕРЕЛИСТЫВАНИЕ МЕСЯЦА
   ================================================================ */
let monthCtrl = null;
let monthBusy = false;

function wait(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

/* Страховка: вернуть позицию, если браузер её всё же сдвинул */
function keepScroll(y) {
    if (window.lenis && typeof window.lenis.scrollTo === 'function') {
        window.lenis.scrollTo(y, { immediate: true, force: true });
    }
    window.scrollTo(0, y);
}

/* Месяц из ссылки: по нему определяется направление слайда */
function monthKey(url) {
    try {
        return new URL(url, location.href).searchParams.get('month') || '';
    } catch (_) {
        return '';
    }
}

/* Навигация обновляется НА МЕСТЕ: узел не удаляется, поэтому
   фокус и позиция скролла не теряются. Раньше блок заменялся
   целиком — отсюда сброс скролла. */
function updateNav(doc) {
    const freshNav = doc.querySelector('.calendar-page .segmented-nav');
    const oldNav = document.querySelector('.calendar-page .segmented-nav');
    if (!freshNav || !oldNav) return;

    const focused = document.activeElement;
    const focusKey = focused && oldNav.contains(focused)
        ? focused.getAttribute('aria-label')
        : null;

    oldNav.innerHTML = freshNav.innerHTML;

    if (focusKey) {
        const again = Array.from(oldNav.querySelectorAll('a'))
            .find((a) => a.getAttribute('aria-label') === focusKey);
        if (again) again.focus({ preventScroll: true });
    }
}

async function flipMonth(href, back) {
    if (monthBusy) return;

    const grid = document.querySelector('.month-calendar');
    if (!grid) return;

    monthBusy = true;
    if (monthCtrl) monthCtrl.abort();
    monthCtrl = new AbortController();

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const DUR = 460;
    const EASE = 'cubic-bezier(0.16, 1, 0.3, 1)';
    const scrollY = window.scrollY;

    try {
        /* Сначала сеть — пустого календаря не бывает */
        const res = await fetch(href, {
            headers: { 'X-Requested-With': 'XMLHttpRequest' },
            credentials: 'same-origin',
            signal: monthCtrl.signal,
        });
        if (!res.ok) throw new Error('HTTP ' + res.status);

        const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
        const freshGrid = doc.querySelector('.month-calendar');
        if (!freshGrid) throw new Error('нет сетки');

        updateNav(doc);

        /* Данные для модалки дня */
        const freshData = doc.getElementById('bookings-data');
        const dataEl = document.getElementById('bookings-data');
        if (freshData && dataEl) {
            dataEl.textContent = freshData.textContent;
            byDate = parseBookings(freshData.textContent);
        }

        if (reduce) {
            grid.innerHTML = freshGrid.innerHTML;
            bindCells();
            if (window.lenis) window.lenis.resize();
            history.replaceState(history.state, '', href);
            return;
        }

        /* ---------- СЛАЙД ----------
           Два месяца лежат рядом в треке шириной 200%.
           Трек абсолютный: анимация высоты контейнера не пересчитывает
           ячейки календаря — двигается только transform. */
        const hBefore = grid.offsetHeight;

        const oldLayer = document.createElement('div');
        oldLayer.setAttribute('aria-hidden', 'true');
        while (grid.firstChild) oldLayer.appendChild(grid.firstChild);

        const newLayer = document.createElement('div');
        newLayer.innerHTML = freshGrid.innerHTML;

        const LAYER = 'flex:0 0 50%;width:50%;min-width:0;';
        oldLayer.style.cssText = LAYER;
        newLayer.style.cssText = LAYER;

        const track = document.createElement('div');
        track.style.cssText =
            'position:absolute;top:0;left:0;display:flex;align-items:flex-start;' +
            'width:200%;will-change:transform;';

        if (back) {
            /* назад: новый слева, старый справа → едем вправо */
            track.append(newLayer, oldLayer);
            track.style.transform = 'translate3d(-50%,0,0)';
        } else {
            /* вперёд: старый слева, новый справа → едем влево */
            track.append(oldLayer, newLayer);
            track.style.transform = 'translate3d(0,0,0)';
        }

        grid.style.position = 'relative';
        grid.style.overflow = 'hidden';
        grid.style.overflowAnchor = 'none';
        grid.style.height = hBefore + 'px';
        grid.appendChild(track);

        const hAfter = newLayer.offsetHeight;
        void grid.offsetHeight;   /* фиксируем стартовое состояние */

        track.style.transition = 'transform ' + DUR + 'ms ' + EASE;
        grid.style.transition = 'height ' + DUR + 'ms ' + EASE;

        requestAnimationFrame(() => {
            requestAnimationFrame(() => {
                track.style.transform = back
                    ? 'translate3d(0,0,0)'
                    : 'translate3d(-50%,0,0)';
                grid.style.height = hAfter + 'px';
            });
        });

        await wait(DUR + 60);
        if (!grid.isConnected) return;

        /* Возврат к обычному DOM: высота уже равна hAfter — скачка нет */
        grid.innerHTML = freshGrid.innerHTML;
        grid.removeAttribute('style');

        bindCells();

        if (window.lenis) window.lenis.resize();

        if (Math.abs(window.scrollY - scrollY) > 1) keepScroll(scrollY);

        history.replaceState(history.state, '', href);
    } catch (err) {
        grid.querySelectorAll('div[style*="200%"]').forEach((n) => n.remove());
        grid.removeAttribute('style');

        if (err.name !== 'AbortError') {
            window.location.href = href;
        }
    } finally {
        monthBusy = false;
    }
}

let navBound = false;

function initMonthNav() {
    if (navBound) return;
    if (!document.querySelector('.month-calendar')) return;
    navBound = true;

    document.addEventListener('click', (event) => {
        const link = event.target.closest(NAV_SELECTOR);
        if (!link) return;
        if (link.getAttribute('aria-disabled') === 'true') return;

        event.preventDefault();

        const href = link.getAttribute('href');
        if (!href) return;

        /* Направление: сравниваем месяц в ссылке с текущим */
        const target = monthKey(href);
        const current = monthKey(location.href);

        let back;
        if (target && current && target !== current) {
            back = target < current;
        } else {
            back = /предыдущ|prev/i.test(link.getAttribute('aria-label') || '');
        }

        flipMonth(href, back);
    });
}

function boot() {
    initCalendar();
    initMonthNav();
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
} else {
    boot();
}
