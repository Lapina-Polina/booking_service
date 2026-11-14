document.addEventListener("DOMContentLoaded", function() {
    // --- ТОСТЫ (ПРОВЕРКА НА СУЩЕСТВОВАНИЕ) ---
    function showToast(message, type = 'success') {
        const container = document.getElementById('toast-container');
        if (!container) return;
        const toast = document.createElement('div');
        toast.className = `toast-message toast-${type}`;
        toast.innerHTML = message;
        container.appendChild(toast);
        setTimeout(() => {
            toast.style.animation = 'fadeOut 0.3s ease forwards';
            setTimeout(() => toast.remove(), 300);
        }, 4000);
    }

    const toasts = document.querySelectorAll('.toast-message');
    toasts.forEach(toast => {
        setTimeout(() => {
            toast.style.animation = 'fadeOut 0.3s ease forwards';
            setTimeout(() => toast.remove(), 300);
        }, 4000);
    });

    // --- ОТМЕНА БРОНИ (AJAX) ---
    document.querySelectorAll('.cancel-form').forEach(form => {
        form.addEventListener('submit', function(e) {
            e.preventDefault();
            if (!confirm('Вы уверены, что хотите отменить эту встречу?')) return;
            const btn = this.querySelector('button');
            const originalText = btn.innerText;
            btn.innerText = '...';
            btn.disabled = true;

            fetch(this.action, {
                method: 'POST',
                headers: {
                    'X-Requested-With': 'XMLHttpRequest',
                    'X-CSRFToken': this.querySelector('[name=csrfmiddlewaretoken]').value
                }
            })
            .then(res => res.json())
            .then(data => {
                if (data.status === 'success') {
                    const row = this.closest('tr');
                    row.style.transition = 'opacity 0.3s ease';
                    row.style.opacity = '0';
                    setTimeout(() => {
                        row.remove();
                        const tbody = document.getElementById('bookings-table-body');
                        if (tbody && tbody.children.length === 0) {
                            tbody.innerHTML = `<tr><td colspan="5" style="padding:0;"><div class="empty-state"><p>На сегодня броней пока нет.</p></div></td></tr>`;
                        }
                    }, 300);
                    showToast(data.message, 'success');
                } else {
                    showToast(data.message || 'Ошибка при отмене', 'error');
                    btn.innerText = originalText;
                    btn.disabled = false;
                }
            })
            .catch(err => {
                console.error(err);
                showToast('Ошибка сети при отмене', 'error');
                btn.innerText = originalText;
                btn.disabled = false;
            });
        });
    });

    // --- КАЛЕНДАРЬ И ВРЕМЯ ---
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
            if (!roomSelect.value) {
                currentBusySlots = [];
                renderPickers();
                return;
            }
            let yyyy = selectedDate.getFullYear();
            let mm = String(selectedDate.getMonth() + 1).padStart(2, '0');
            let dd = String(selectedDate.getDate()).padStart(2, '0');
            const dateStr = `${yyyy}-${mm}-${dd}`;
            const apiUrl = roomSelect.getAttribute('data-url') || '/api/busy-slots/';

            fetch(`${apiUrl}?room_id=${roomSelect.value}&date=${dateStr}`)
                .then(res => res.json())
                .then(data => {
                    currentBusySlots = data.busy_slots || [];
                    renderPickers();
                })
                .catch(err => console.error("Ошибка загрузки слотов:", err));
        }

        function renderPickers() {
            startPicker.innerHTML = '';
            endPicker.innerHTML = '';

            const now = new Date();
            const isToday = selectedDate && selectedDate.toDateString() === now.toDateString();
            const minStartHour = isToday ? Math.max(8, now.getHours() + 1) : 8;

            let firstAvailableStart = null;
            let firstAvailableEnd = null;

            startHours.forEach(h => {
                let timeStr = (h < 10 ? '0' : '') + h + ':00';
                let btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'custom-time-btn';
                btn.innerText = timeStr;

                const isPast = isToday && h < minStartHour;
                let isBusy = currentBusySlots.some(slot => {
                    let sH = parseInt(slot.start.split(':')[0]);
                    let eH = parseInt(slot.end.split(':')[0]);
                    return h >= sH && h < eH;
                });

                if (isBusy || isPast) {
                    btn.disabled = true;
                    btn.classList.add('disabled-slot');
                } else {
                    if (!firstAvailableStart) firstAvailableStart = timeStr;
                    btn.onclick = function() {
                        selectedStart = timeStr;
                        if (selectedEnd && parseInt(selectedEnd.split(':')[0]) <= parseInt(timeStr.split(':')[0])) {
                            selectedEnd = null;
                        }
                        renderPickers();
                        updateHiddenInputs();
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
                btn.type = 'button';
                btn.className = 'custom-time-btn';
                btn.innerText = timeStr;

                let startH = selectedStart ? parseInt(selectedStart.split(':')[0]) : 0;
                let isBeforeStart = h <= startH;
                let isTooLong = (h - startH) > 4;
                let isBusy = currentBusySlots.some(slot => {
                    let sH = parseInt(slot.start.split(':')[0]);
                    let sM = parseInt(slot.start.split(':')[1]) || 0;
                    let eH = parseInt(slot.end.split(':')[0]);
                    let eM = parseInt(slot.end.split(':')[1]) || 0;
                    let slotStart = sH + (sM / 60);
                    let slotEnd = eH + (eM / 60);
                    return startH < slotEnd && h > slotStart;
                });

                if (isBusy || isBeforeStart || isTooLong || !selectedStart) {
                    btn.disabled = true;
                    btn.classList.add('disabled-slot');
                } else {
                    if (!firstAvailableEnd) firstAvailableEnd = timeStr;
                    btn.onclick = function() {
                        selectedEnd = timeStr;
                        renderPickers();
                        updateHiddenInputs();
                    };
                    if (selectedEnd === timeStr) btn.classList.add('active');
                }
                endPicker.appendChild(btn);
            });

            if (!selectedEnd || !endPicker.querySelector('.active')) {
                selectedEnd = firstAvailableEnd;
                if (selectedEnd) {
                    let activeBtn = Array.from(endPicker.children).find(b => b.innerText === selectedEnd);
                    if (activeBtn) activeBtn.classList.add('active');
                } else {
                    selectedEnd = null;
                }
            }
            updateHiddenInputs();
        }

        function updateHiddenInputs() {
            if (!selectedDate) return;
            let yyyy = selectedDate.getFullYear();
            let mm = String(selectedDate.getMonth() + 1).padStart(2, '0');
            let dd = String(selectedDate.getDate()).padStart(2, '0');
            if (startInput) startInput.value = selectedStart ? `${yyyy}-${mm}-${dd}T${selectedStart}` : '';
            if (endInput) endInput.value = selectedEnd ? `${yyyy}-${mm}-${dd}T${selectedEnd}` : '';
        }

        for (let i = 0; i < 14; i++) {
            let d = new Date(); d.setDate(d.getDate() + i); d.setHours(0,0,0,0);
            let btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'custom-date-btn' + (i === 0 ? ' active' : '');
            btn.innerHTML = `<small>${i === 0 ? 'СЕГОДНЯ' : daysOfWeek[d.getDay()]}</small><b>${d.getDate()}</b>`;
            btn.onclick = function() {
                document.querySelectorAll('.custom-date-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active'); selectedDate = d;
                selectedStart = null; selectedEnd = null;
                updateTimeSlots();
            };
            datePicker.appendChild(btn);
        }

        updateTimeSlots();

        // --- КАСТОМНЫЙ СЕЛЕКТ ---
        document.querySelectorAll('select').forEach(select => {
            if (select.closest('.custom-select-wrapper')) return;

            const wrapper = document.createElement('div');
            wrapper.className = 'custom-select-wrapper';
            const trigger = document.createElement('div');
            trigger.className = 'custom-select-trigger';

            let selectedText = select.options[select.selectedIndex]?.text || '';
            if (!select.value) {
                if (select.name === 'room') selectedText = 'Выберите переговорную';
                else if (select.name === 'capacity_range') selectedText = 'Любой масштаб';
                else if (select.name === 'start' || select.name === 'end') selectedText = 'Время';
            }

            trigger.innerHTML = `<span>${selectedText}</span><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>`;

            const optionsList = document.createElement('div');
            optionsList.className = 'custom-options';

            Array.from(select.options).forEach((opt, index) => {
                if (select.name === 'room') {
                    if (!opt.value || opt.text.includes('Select an option') || opt.text.includes('---------') || opt.text.trim() === '') return;
                }

                const optionDiv = document.createElement('div');
                optionDiv.className = 'custom-option';
                if (index === select.selectedIndex) optionDiv.classList.add('selected');
                optionDiv.innerHTML = opt.text;

                optionDiv.addEventListener('click', () => {
                    select.selectedIndex = index;
                    trigger.querySelector('span').innerText = opt.text;
                    optionsList.querySelectorAll('.custom-option').forEach(o => o.classList.remove('selected'));
                    optionDiv.classList.add('selected');
                    wrapper.classList.remove('open');
                    let parentCard = select.closest('.card');
                    if(parentCard) parentCard.style.zIndex = '';

                    if (select.name === 'room') {
                        selectedStart = null; selectedEnd = null;
                        updateTimeSlots();
                    }
                });
                optionsList.appendChild(optionDiv);
            });

            trigger.addEventListener('click', (e) => {
                e.stopPropagation();
                document.querySelectorAll('.custom-select-wrapper').forEach(w => { if(w !== wrapper) { w.classList.remove('open'); let p = w.closest('.card'); if(p) p.style.zIndex = ''; } });
                wrapper.classList.toggle('open');
                let parentCard = select.closest('.card');
                if (parentCard) { parentCard.style.zIndex = wrapper.classList.contains('open') ? '1000' : ''; }
            });

            select.style.display = 'none';
            wrapper.appendChild(trigger);
            wrapper.appendChild(optionsList);
            select.parentNode.insertBefore(wrapper, select.nextSibling);
        });

        document.addEventListener('click', () => {
            document.querySelectorAll('.custom-select-wrapper').forEach(w => {
                w.classList.remove('open');
                let p = w.closest('.card');
                if(p) p.style.zIndex = '';
            });
        });

        // --- КЛИК ПО КНОПКЕ «ЗАБРОНИРОВАТЬ» НА КАРТОЧКЕ ---
        document.querySelectorAll('.btn-book-room').forEach(btn => {
            btn.addEventListener('click', function(e) {
                e.preventDefault();
                const roomId = this.getAttribute('data-room-id');
                if (!roomId || !roomSelect) return;

                roomSelect.value = roomId;
                const wrapper = roomSelect.nextElementSibling;
                if (wrapper && wrapper.classList.contains('custom-select-wrapper')) {
                    const trigger = wrapper.querySelector('.custom-select-trigger span');
                    const option = roomSelect.options[roomSelect.selectedIndex];
                    if (trigger && option) trigger.textContent = option.text;
                }

                selectedStart = null;
                selectedEnd = null;
                updateTimeSlots();

                const bookingForm = document.getElementById('booking-form');
                if (bookingForm) {
                    bookingForm.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }
            });
        });
    }
});