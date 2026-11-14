/**
 * calendar.js — модальное окно календаря
 * =====================================================================
 *
 * Назначение:
 *   Показывает детали бронирований выбранного дня в модальном окне
 *   поверх месячной сетки календаря.
 *
 * Откуда берёт данные:
 *   Из <script id="bookings-data" type="application/json">
 *   (Django-тег {{ bookings_data|json_script:"bookings-data" }}).
 *   Внутри — массив объектов вида:
 *     { date, id, title, start, end, room, user, is_mine }
 *
 * Безопасность:
 *   Пользовательские данные (название встречи, имя, комната)
 *   вставляются ТОЛЬКО через textContent. Никакого innerHTML —
 *   XSS-вектора нет.
 *
 * Доступность:
 *   - role="dialog" + aria-modal="true" (ставится защитно, если забыли в HTML)
 *   - focus trap внутри модалки
 *   - возврат фокуса на элемент-триггер после закрытия
 *   - закрытие по Esc, ✕, клику вне окна
 *   - дни с бронями — role="button" tabindex="0" + Enter/Space
 *
 * Побочные эффекты:
 *   - Блокирует скролл body, пока модалка открыта
 *   - Компенсирует исчезновение скроллбара через padding-right,
 *     чтобы интерфейс не «дёргался» вправо
 * =====================================================================
 */

"use strict";

document.addEventListener("DOMContentLoaded", function () {
    "use strict";

    /* =================================================================
       1. ПОИСК ОБЯЗАТЕЛЬНЫХ ЭЛЕМЕНТОВ
       Если календаря на странице нет — тихо выходим, чтобы скрипт
       можно было подключать глобально без ошибок.
       ================================================================= */
    const bookingsEl = document.getElementById("bookings-data");
    const modal = document.getElementById("calendar-modal");

    if (!bookingsEl || !modal) return;

    const modalDate = document.getElementById("modal-date");
    const modalBookings = document.getElementById("modal-bookings");
    const closeButton = modal.querySelector(".modal-close");
    const modalContent = modal.querySelector(".modal-content");

    if (!modalDate || !modalBookings || !closeButton || !modalContent) {
        console.error("[calendar.js] Не найдены обязательные элементы календаря.");
        return;
    }

    /* =================================================================
       2. ЗАЩИТНЫЙ ARIA
       Всё, что можно гарантировать из JS, гарантируем — даже если
       в шаблоне случайно забыли атрибут. Ничего не перезаписываем,
       если атрибут уже есть.
       ================================================================= */
    if (!modal.hasAttribute("role")) {
        modal.setAttribute("role", "dialog");
    }
    if (!modal.hasAttribute("aria-modal")) {
        modal.setAttribute("aria-modal", "true");
    }
    if (!modal.hasAttribute("aria-labelledby")) {
        // Заголовок модалки — это #modal-date
        modal.setAttribute("aria-labelledby", "modal-date");
    }
    if (!closeButton.hasAttribute("aria-label")) {
        closeButton.setAttribute("aria-label", "Закрыть");
    }
    // tabindex="-1" нужен для modalContent.focus() —
    // без него фокус не перейдёт на <div> в крайнем случае
    if (!modalContent.hasAttribute("tabindex")) {
        modalContent.setAttribute("tabindex", "-1");
    }

    /* =================================================================
       3. ПАРСИНГ ДАННЫХ
       json_script даёт валидный JSON, но защищаемся от:
       - пустого textContent (null)
       - битого JSON (руками поправили шаблон)
       ================================================================= */
    let bookingsData;

    try {
        bookingsData = JSON.parse(bookingsEl.textContent || "[]");
    } catch (error) {
        console.error("[calendar.js] Не удалось прочитать данные календаря:", error);
        return;
    }

    if (!Array.isArray(bookingsData)) {
        console.error("[calendar.js] Данные календаря должны быть массивом.");
        return;
    }

    /* =================================================================
       4. ГРУППИРОВКА ПО ДАТЕ
       Строим Map<YYYY-MM-DD, Booking[]>.
       Порядок внутри дня — тот, что отдал бэкенд
       (views.py сортирует по start_time, модалка показывает как есть).
       Невалидные записи (без даты или с плохим форматом) — пропускаем.
       ================================================================= */
    const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
    const bookingsByDate = new Map();

    bookingsData.forEach(function (booking) {
        if (!booking || typeof booking.date !== "string" || !DATE_RE.test(booking.date)) {
            return;
        }

        if (!bookingsByDate.has(booking.date)) {
            bookingsByDate.set(booking.date, []);
        }

        bookingsByDate.get(booking.date).push(booking);
    });

    /* =================================================================
       5. СОСТОЯНИЕ (между открытием и закрытием)
       ================================================================= */
    let previousFocus = null;            // куда вернуть фокус после закрытия
    let previousBodyOverflow = "";       // исходный overflow body
    let previousBodyPaddingRight = "";   // исходный padding-right body
    let overlayMouseDown = false;        // был ли mousedown на оверлее

    /* =================================================================
       6. ОБРАБОТЧИКИ НА ДНИ С БРОНЯМИ
       Дни без броней не кликабельны — незачем открывать пустую модалку.
       ================================================================= */
    document.querySelectorAll(".calendar-cell[data-date]").forEach(function (cell) {
        const dateStr = cell.dataset.date;
        const dayBookings = bookingsByDate.get(dateStr);

        if (!dayBookings || dayBookings.length === 0) return;

        cell.classList.add("is-clickable");
        cell.setAttribute("role", "button");
        cell.setAttribute("tabindex", "0");
        cell.setAttribute("aria-haspopup", "dialog");
        cell.setAttribute("aria-controls", "calendar-modal");

        cell.addEventListener("click", function () {
            openModal(dateStr, dayBookings, cell);
        });

        cell.addEventListener("keydown", function (event) {
            // Enter или Space — открыть, как настоящую кнопку
            if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                openModal(dateStr, dayBookings, cell);
            }
        });
    });

    /* =================================================================
       7. ХЕЛПЕР: БЕЗОПАСНОЕ СОЗДАНИЕ ЭЛЕМЕНТА С ТЕКСТОМ
       textContent — единственный способ вставить пользовательские
       данные без риска XSS. Никакого innerHTML.
       ================================================================= */
    function createTextElement(className, text) {
        const element = document.createElement("div");
        element.className = className;
        element.textContent = typeof text === "string" ? text : "";
        return element;
    }

    /* =================================================================
       8. ОТКРЫТИЕ МОДАЛЬНОГО ОКНА
       ================================================================= */
    function openModal(dateStr, bookings, trigger) {
        // Валидируем дату через создание Date.
        // Date молча принимает "2026-02-30" и превращает в "2026-03-02",
        // поэтому проверяем, что компоненты не «поплыли».
        const parts = dateStr.split("-").map(Number);
        const [year, month, day] = parts;
        const dateObj = new Date(year, month - 1, day);

        if (
            dateObj.getFullYear() !== year ||
            dateObj.getMonth() !== month - 1 ||
            dateObj.getDate() !== day
        ) {
            return;
        }

        // Запоминаем контекст, чтобы вернуть после закрытия
        previousFocus = trigger;
        previousBodyOverflow = document.body.style.overflow;
        previousBodyPaddingRight = document.body.style.paddingRight;

        // Заголовок: "15 января 2026 г."
        modalDate.textContent = dateObj.toLocaleDateString("ru-RU", {
            day: "numeric",
            month: "long",
            year: "numeric",
        });

        // Перерисовываем список броней с нуля
        modalBookings.replaceChildren();

        bookings.forEach(function (booking) {
            const item = document.createElement("div");
            item.className = "modal-booking-item";

            // Время (например, "10:00 — 11:00").
            // start + " — " + end конкатенируется ДО textContent —
            // даже если внутри <script>, он будет показан как текст.
            const start = typeof booking.start === "string" ? booking.start : "";
            const end = typeof booking.end === "string" ? booking.end : "";
            item.appendChild(
                createTextElement("modal-booking-time", start + " — " + end)
            );

            // Комната
            item.appendChild(
                createTextElement("modal-booking-room", booking.room)
            );

            // Название встречи (фолбэк — "Встреча")
            const title = typeof booking.title === "string" && booking.title
                ? booking.title
                : "Встреча";
            item.appendChild(
                createTextElement("modal-booking-title", title)
            );

            // Пользователь + метка «· вы», если бронь принадлежит текущему
            const user = createTextElement("modal-booking-user", booking.user);

            if (booking.is_mine === true) {
                const mine = document.createElement("span");
                mine.className = "modal-booking-mine";
                mine.textContent = "· вы";
                user.appendChild(mine);
            }

            item.appendChild(user);
            modalBookings.appendChild(item);
        });

        // Показ + блокировка скролла + фокус на кнопку закрытия.
        // Компенсируем исчезновение скроллбара через padding-right,
        // чтобы интерфейс не «дёргался» вправо при открытии.
        const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
        if (scrollbarWidth > 0) {
            document.body.style.paddingRight = scrollbarWidth + "px";
        }
        document.body.style.overflow = "hidden";

        modal.classList.add("is-open");
        closeButton.focus();
    }

    /* =================================================================
       9. ЗАКРЫТИЕ МОДАЛЬНОГО ОКНА
       ================================================================= */
    function closeModal() {
        if (!modal.classList.contains("is-open")) return;

        modal.classList.remove("is-open");

        // Восстанавливаем скролл и компенсацию
        document.body.style.overflow = previousBodyOverflow;
        document.body.style.paddingRight = previousBodyPaddingRight;

        // Возврат фокуса на элемент, открывший модалку.
        // isConnected — чтобы не дёргать уже удалённый узел.
        if (previousFocus && previousFocus.isConnected) {
            previousFocus.focus();
        }
    }

    /* =================================================================
       10. ЗАКРЫТИЕ ПО КНОПКЕ ✕
       ================================================================= */
    closeButton.addEventListener("click", closeModal);

    /* =================================================================
       11. ЗАКРЫТИЕ ПО КЛИКУ ВНЕ ОКНА
       Отслеживаем mousedown, чтобы не закрывать модалку,
       если пользователь начал выделение текста внутри контента,
       а отпустил кнопку уже над оверлеем (drag-select).
       ================================================================= */
    modal.addEventListener("mousedown", function (event) {
        overlayMouseDown = (event.target === modal);
    });

    modal.addEventListener("click", function (event) {
        if (event.target === modal && overlayMouseDown) {
            closeModal();
        }
        overlayMouseDown = false;
    });

    /* =================================================================
       12. ESC + FOCUS TRAP
       Пока модалка открыта, Tab/Shift+Tab циклятся внутри неё.
       ================================================================= */
    document.addEventListener("keydown", function (event) {
        if (!modal.classList.contains("is-open")) return;

        // Esc — закрыть
        if (event.key === "Escape") {
            event.preventDefault();
            closeModal();
            return;
        }

        if (event.key !== "Tab") return;

        // Собираем все фокусируемые элементы внутри модалки.
        // tabindex="-1" исключён (это сам modalContent).
        const focusableElements = modal.querySelectorAll(
            'button:not([disabled]), a[href], input:not([disabled]), ' +
            'select:not([disabled]), textarea:not([disabled]), ' +
            '[tabindex]:not([tabindex="-1"])'
        );

        if (focusableElements.length === 0) {
            // Крайний случай: фокусируемых детей нет — держим фокус
            // на modalContent (у него гарантированно есть tabindex="-1").
            event.preventDefault();
            modalContent.focus();
            return;
        }

        const first = focusableElements[0];
        const last = focusableElements[focusableElements.length - 1];

        // Shift+Tab на первом — перекидываем на последний
        if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last.focus();
        }
        // Tab на последнем — перекидываем на первый
        else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
        }
    });
});