"use strict";

document.addEventListener("DOMContentLoaded", function() {

    /* =================================================================
       1. AJAX ОТПРАВКА ФОРМЫ БРОНИРОВАНИЯ
       ================================================================= */
    const ajaxForm = document.getElementById('booking-form-ajax');
    const alertsBox = document.getElementById('ajax-alerts');

    if (ajaxForm && alertsBox) {
        ajaxForm.addEventListener('submit', function(e) {
            e.preventDefault();
            alertsBox.innerHTML = '';

            const submitBtn = this.querySelector('button[type="submit"]');
            const originalText = submitBtn.innerText;
            submitBtn.innerText = 'Отправка...';
            submitBtn.disabled = true;

            const formData = new FormData(this);

            fetch(this.action, {
                method: 'POST',
                body: formData,
                headers: {
                    'X-Requested-With': 'XMLHttpRequest',
                    'X-CSRFToken': formData.get('csrfmiddlewaretoken')
                }
            })
            .then(res => res.json())
            .then(data => {
                submitBtn.innerText = originalText;
                submitBtn.disabled = false;

                if (data.status === 'success') {
                    const successBox = document.createElement('div');
                    successBox.className = 'form-success-box';
                    successBox.innerHTML = `
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>
                        <div>${data.message}</div>
                    `;
                    alertsBox.appendChild(successBox);

                    this.reset();
                    setTimeout(() => { window.location.reload(); }, 4000); // Перезагрузка после успеха (чтобы обновить календарь)

                } else if (data.status === 'error') {
                    let errHtml = '';
                    const fieldNames = {
                        'room': 'Локация', 'start_time': 'Время начала', 'end_time': 'Время окончания',
                        'title': 'Цель встречи', '__all__': 'Внимание'
                    };

                    if (data.errors) {
                        for (const [field, errList] of Object.entries(data.errors)) {
                            const label = fieldNames[field] ? `<b>${fieldNames[field]}:</b> ` : '';
                            errList.forEach(err => { errHtml += `<div style="margin-bottom: 4px;">${label}${err}</div>`; });
                        }
                    } else {
                        errHtml = `<div>${data.message}</div>`;
                    }

                    const errorBox = document.createElement('div');
                    errorBox.className = 'form-errors-box';
                    errorBox.innerHTML = `
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>
                        <div>${errHtml}</div>
                    `;
                    alertsBox.appendChild(errorBox);
                }
            })
            .catch(err => {
                console.error("[room_list.js] Ошибка сети:", err);
                submitBtn.innerText = originalText;
                submitBtn.disabled = false;
                alertsBox.innerHTML = `<div class="form-errors-box"><div>Ошибка сети. Пожалуйста, попробуйте еще раз.</div></div>`;
            });
        });
    }

    /* =================================================================
       2. УМНАЯ ОТМЕНА БРОНИ (РАБОТАЕТ ДАЖЕ ПОСЛЕ AJAX ОБНОВЛЕНИЯ ТАБЛИЦЫ)
       Используем делегирование событий на document.
       ================================================================= */
    document.addEventListener('submit', function(e) {
        if (!e.target.classList.contains('cancel-form')) return;

        e.preventDefault();
        if (!confirm('Вы уверены, что хотите отменить эту встречу?')) return;

        const form = e.target;
        const btn = form.querySelector('button');
        const originalText = btn.innerText;
        btn.innerText = '...';
        btn.disabled = true;

        fetch(form.action, {
            method: 'POST',
            headers: {
                'X-Requested-With': 'XMLHttpRequest',
                'X-CSRFToken': form.querySelector('[name=csrfmiddlewaretoken]').value
            }
        })
        .then(res => res.json())
        .then(data => {
            if (data.status === 'success') {
                const row = form.closest('tr');
                row.style.transition = 'opacity 0.3s ease';
                row.style.opacity = '0';
                setTimeout(() => {
                    row.remove();
                    const tbody = document.getElementById('bookings-table-body');
                    if (tbody && tbody.children.length === 0) {
                        tbody.innerHTML = `<tr><td colspan="5" style="padding:0;"><div class="empty-state"><p>На этот день броней пока нет.</p></div></td></tr>`;
                    }
                }, 300);
            } else {
                btn.innerText = originalText;
                btn.disabled = false;
            }
        });
    });

    /* =================================================================
       3. AJAX НАВИГАЦИЯ ПО ДНЯМ (БЕЗ ПЕРЕЗАГРУЗКИ СТРАНИЦЫ)
       ================================================================= */
    document.addEventListener('click', function(e) {
        const navBtn = e.target.closest('.schedule-nav-btn');
        if (!navBtn) return;

        e.preventDefault(); // Блокируем перезагрузку страницы
        const url = navBtn.getAttribute('href');
        const scheduleContent = document.getElementById('schedule-content');

        if (!scheduleContent) return;

        // Визуальный эффект загрузки
        scheduleContent.style.opacity = '0.5';
        scheduleContent.style.pointerEvents = 'none';

        // Загружаем страницу по новой ссылке
        fetch(url)
            .then(res => res.text())
            .then(html => {
                const parser = new DOMParser();
                const doc = parser.parseFromString(html, 'text/html');
                const newContent = doc.getElementById('schedule-content');

                if (newContent) {
                    scheduleContent.innerHTML = newContent.innerHTML;
                    scheduleContent.style.opacity = '1';
                    scheduleContent.style.pointerEvents = 'auto';

                    // Обновляем URL в адресной строке без скролла
                    window.history.pushState({}, '', url);
                }
            })
            .catch(err => {
                console.error("[room_list.js] Ошибка загрузки расписания:", err);
                scheduleContent.style.opacity = '1';
                scheduleContent.style.pointerEvents = 'auto';
            });
    });

    /* =================================================================
       4. АВТОСКРЫТИЕ TOAST-УВЕДОМЛЕНИЙ
       ================================================================= */
    const toasts = document.querySelectorAll('.toast-message');
    toasts.forEach(toast => {
        setTimeout(() => {
            toast.style.animation = 'fadeOut 0.3s ease forwards';
            setTimeout(() => toast.remove(), 300);
        }, 6000);
    });

    /* =================================================================
       5. КАЛЕНДАРЬ И ПИКЕРЫ ВРЕМЕНИ
       ================================================================= */
    const datePicker = document.getElementById('date-picker');
    const startPicker = document.getElementById('start-picker');
    const endPicker = document.getElementById('end-picker');
    const startInput = document.querySelector('#id_start_time');
    const endInput = document.querySelector('#id_end_time');
    const roomSelect = document.querySelector('#id_room');

    if (datePicker && roomSelect) {
        let selectedDate = new Date();
        let selectedStart = null;
        let selectedEnd = null;
        let currentBusySlots = [];

        const daysOfWeek = ['ВС', 'ПН', 'ВТ', 'СР', 'ЧТ', 'ПТ', 'СБ'];
        const startHours = Array.from({length: 15}, (_, i) => i + 8);
        const endHours = Array.from({length: 15}, (_, i) => i + 9);

        function updateTimeSlots() {
            if (!selectedDate) return;
            if (!roomSelect.value) { currentBusySlots = []; renderPickers(); return; }
            let yyyy = selectedDate.getFullYear();
            let mm = String(selectedDate.getMonth() + 1).padStart(2, '0');
            let dd = String(selectedDate.getDate()).padStart(2, '0');
            const apiUrl = roomSelect.getAttribute('data-url') || '/api/busy-slots/';

            fetch(`${apiUrl}?room_id=${roomSelect.value}&date=${yyyy}-${mm}-${dd}`)
                .then(res => res.json())
                .then(data => { currentBusySlots = data.busy_slots || []; renderPickers(); })
                .catch(err => console.error("[room_list.js] Ошибка слотов:", err));
        }

        function renderPickers() {
            startPicker.innerHTML = ''; endPicker.innerHTML = '';
            const now = new Date();
            const isToday = selectedDate && selectedDate.toDateString() === now.toDateString();
            const minStartHour = isToday ? Math.max(8, now.getHours() + 1) : 8;
            let firstAvailableStart = null; let firstAvailableEnd = null;

            startHours.forEach(h => {
                let timeStr = (h < 10 ? '0' : '') + h + ':00';
                let btn = document.createElement('button');
                btn.type = 'button'; btn.className = 'custom-time-btn'; btn.innerText = timeStr;

                const isPast = isToday && h < minStartHour;
                let isBusy = currentBusySlots.some(slot => {
                    let sH = parseInt(slot.start.split(':')[0]);
                    let eH = parseInt(slot.end.split(':')[0]);
                    return h >= sH && h < eH;
                });

                if (isBusy || isPast) { btn.disabled = true; btn.classList.add('disabled-slot'); }
                else {
                    if (!firstAvailableStart) firstAvailableStart = timeStr;
                    btn.onclick = function() {
                        selectedStart = timeStr;
                        if (selectedEnd && parseInt(selectedEnd.split(':')[0]) <= parseInt(timeStr.split(':')[0])) selectedEnd = null;
                        renderPickers(); updateHiddenInputs();
                    };
                    if (selectedStart === timeStr) btn.classList.add('active');
                }
                startPicker.appendChild(btn);
            });

            if (!selectedStart || !startPicker.querySelector('.active')) {
                selectedStart = firstAvailableStart;
                if (selectedStart) {
                    let activeBtn = Array.from(startPicker.children).find(b => b.innerText === selectedStart);
                    if (activeBtn) activeBtn.classList.add('active');
                }
            }

            endHours.forEach(h => {
                let timeStr = (h < 10 ? '0' : '') + h + ':00';
                let btn = document.createElement('button');
                btn.type = 'button'; btn.className = 'custom-time-btn'; btn.innerText = timeStr;

                let startH = selectedStart ? parseInt(selectedStart.split(':')[0]) : 0;
                let isBeforeStart = h <= startH;
                let isTooLong = (h - startH) > 4;
                let isBusy = currentBusySlots.some(slot => {
                    let sH = parseInt(slot.start.split(':')[0]); let sM = parseInt(slot.start.split(':')[1]) || 0;
                    let eH = parseInt(slot.end.split(':')[0]); let eM = parseInt(slot.end.split(':')[1]) || 0;
                    return startH < (eH + eM/60) && h > (sH + sM/60);
                });

                if (isBusy || isBeforeStart || isTooLong || !selectedStart) { btn.disabled = true; btn.classList.add('disabled-slot'); }
                else {
                    if (!firstAvailableEnd) firstAvailableEnd = timeStr;
                    btn.onclick = function() { selectedEnd = timeStr; renderPickers(); updateHiddenInputs(); };
                    if (selectedEnd === timeStr) btn.classList.add('active');
                }
                endPicker.appendChild(btn);
            });

            if (!selectedEnd || !endPicker.querySelector('.active')) {
                selectedEnd = firstAvailableEnd;
                if (selectedEnd) {
                    let activeBtn = Array.from(endPicker.children).find(b => b.innerText === selectedEnd);
                    if (activeBtn) activeBtn.classList.add('active');
                } else { selectedEnd = null; }
            }
            updateHiddenInputs();
        }

        function updateHiddenInputs() {
            if (!selectedDate) return;
            let yyyy = selectedDate.getFullYear(); let mm = String(selectedDate.getMonth() + 1).padStart(2, '0'); let dd = String(selectedDate.getDate()).padStart(2, '0');
            if (startInput) startInput.value = selectedStart ? `${yyyy}-${mm}-${dd}T${selectedStart}` : '';
            if (endInput) endInput.value = selectedEnd ? `${yyyy}-${mm}-${dd}T${selectedEnd}` : '';
        }

        for (let i = 0; i < 14; i++) {
            let d = new Date(); d.setDate(d.getDate() + i); d.setHours(0,0,0,0);
            let btn = document.createElement('button');
            btn.type = 'button'; btn.className = 'custom-date-btn' + (i === 0 ? ' active' : '');
            btn.innerHTML = `<small>${i === 0 ? 'СЕГОДНЯ' : daysOfWeek[d.getDay()]}</small><b>${d.getDate()}</b>`;
            btn.onclick = function() {
                document.querySelectorAll('.custom-date-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active'); selectedDate = d; selectedStart = null; selectedEnd = null;
                updateTimeSlots();
            };
            datePicker.appendChild(btn);
        }

        updateTimeSlots();

        /* КАСТОМНЫЙ СЕЛЕКТ */
        document.querySelectorAll('select').forEach(select => {
            if (select.closest('.custom-select-wrapper')) return;
            const wrapper = document.createElement('div'); wrapper.className = 'custom-select-wrapper';
            const trigger = document.createElement('div'); trigger.className = 'custom-select-trigger';

            let selectedText = select.options[select.selectedIndex]?.text || '';
            if (!select.value) {
                if (select.name === 'room') selectedText = 'Выберите переговорную';
                else if (select.name === 'capacity_range') selectedText = 'Любой масштаб';
                else if (select.name === 'start' || select.name === 'end') selectedText = 'Время';
            }

            trigger.innerHTML = `<span>${selectedText}</span><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>`;
            const optionsList = document.createElement('div'); optionsList.className = 'custom-options';

            Array.from(select.options).forEach((opt, index) => {
                if (select.name === 'room' && (!opt.value || opt.text.includes('Select an option') || opt.text.includes('---------') || opt.text.trim() === '')) return;
                const optionDiv = document.createElement('div'); optionDiv.className = 'custom-option';
                if (index === select.selectedIndex) optionDiv.classList.add('selected');
                optionDiv.innerHTML = opt.text;

                optionDiv.addEventListener('click', () => {
                    select.selectedIndex = index;
                    trigger.querySelector('span').innerText = opt.text;
                    optionsList.querySelectorAll('.custom-option').forEach(o => o.classList.remove('selected'));
                    optionDiv.classList.add('selected'); wrapper.classList.remove('open');
                    if(select.closest('.card')) select.closest('.card').style.zIndex = '';
                    if (select.name === 'room') { selectedStart = null; selectedEnd = null; updateTimeSlots(); }
                });
                optionsList.appendChild(optionDiv);
            });

            trigger.addEventListener('click', (e) => {
                e.stopPropagation();
                document.querySelectorAll('.custom-select-wrapper').forEach(w => { if(w !== wrapper) { w.classList.remove('open'); if(w.closest('.card')) w.closest('.card').style.zIndex = ''; } });
                wrapper.classList.toggle('open');
                if (select.closest('.card')) select.closest('.card').style.zIndex = wrapper.classList.contains('open') ? '1000' : '';
            });

            select.style.display = 'none';
            wrapper.appendChild(trigger); wrapper.appendChild(optionsList); select.parentNode.insertBefore(wrapper, select.nextSibling);
        });

        document.addEventListener('click', () => {
            document.querySelectorAll('.custom-select-wrapper').forEach(w => { w.classList.remove('open'); if(w.closest('.card')) w.closest('.card').style.zIndex = ''; });
        });

        /* КЛИК ПО КНОПКЕ ЗАБРОНИРОВАТЬ НА КАРТОЧКЕ */
        document.querySelectorAll('.btn-book-room').forEach(btn => {
            btn.addEventListener('click', function(e) {
                e.preventDefault();
                const roomId = this.getAttribute('data-room-id');
                if (!roomId || !roomSelect) return;
                roomSelect.value = roomId;
                const wrapper = roomSelect.nextElementSibling;
                if (wrapper && wrapper.classList.contains('custom-select-wrapper')) {
                    const option = roomSelect.options[roomSelect.selectedIndex];
                    if (wrapper.querySelector('.custom-select-trigger span') && option) wrapper.querySelector('.custom-select-trigger span').textContent = option.text;
                }
                selectedStart = null; selectedEnd = null; updateTimeSlots();
                document.getElementById('booking-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            });
        });
    }
});