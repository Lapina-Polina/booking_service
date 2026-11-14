document.addEventListener("DOMContentLoaded", function() {
    // ==========================================
    // 1. ЛОГИКА КАСТОМНОГО СЕЛЕКТА
    // ==========================================
    const wrapper = document.getElementById('custom-room-select');
    const hiddenSelect = document.getElementById('id_room');

    if (wrapper && hiddenSelect) {
        const trigger = wrapper.querySelector('.custom-select-trigger');
        const triggerText = document.getElementById('room-trigger-text');
        const options = wrapper.querySelectorAll('.custom-option');

        if (hiddenSelect.value) {
            options.forEach(opt => {
                if (opt.dataset.value === hiddenSelect.value) {
                    opt.classList.add('selected');
                    triggerText.textContent = opt.textContent;
                }
            });
        }

        trigger.addEventListener('click', (e) => {
            e.stopPropagation();
            wrapper.classList.toggle('open');
        });

        options.forEach(opt => {
            opt.addEventListener('click', () => {
                options.forEach(o => o.classList.remove('selected'));
                opt.classList.add('selected');
                hiddenSelect.value = opt.dataset.value;
                triggerText.textContent = opt.textContent;
                wrapper.classList.remove('open');
            });
        });

        document.addEventListener('click', (e) => {
            if (!wrapper.contains(e.target)) wrapper.classList.remove('open');
        });
    }

    // ==========================================
    // 2. ЛОГИКА КАЛЕНДАРЯ И ВРЕМЕНИ
    // ==========================================
    const datePicker = document.getElementById('date-picker');
    const startPicker = document.getElementById('start-picker');
    const endPicker = document.getElementById('end-picker');
    const startInput = document.querySelector('#id_start_time');
    const endInput = document.querySelector('#id_end_time');

    // ВАЖНО: Убрали проверку на startInput и endInput, чтобы календарь рисовался всегда, если есть контейнеры
    if (!datePicker || !startPicker || !endPicker) return;

    let currentStart = startInput ? startInput.value : null;
    let currentEnd = endInput ? endInput.value : null;

    let selectedDate = new Date();
    let selectedStart = "10:00";
    let selectedEnd = "11:00";

    function parseDate(str) {
        if (!str) return null;
        let d = new Date(str);
        return isNaN(d.getTime()) ? null : d;
    }

    if (currentStart) {
        let parts = currentStart.split('T');
        if (parts.length === 2) {
            let d = parseDate(parts[0]); if (d) selectedDate = d;
            selectedStart = parts[1].substring(0, 5);
        } else {
            let spaceParts = currentStart.split(' ');
            if (spaceParts.length === 2) {
                let d = parseDate(spaceParts[0]); if (d) selectedDate = d;
                selectedStart = spaceParts[1].substring(0, 5);
            }
        }
    }
    if (currentEnd) {
        let parts = currentEnd.split('T');
        if (parts.length === 2) {
            selectedEnd = parts[1].substring(0, 5);
        } else {
            let spaceParts = currentEnd.split(' ');
            if (spaceParts.length === 2) {
                selectedEnd = spaceParts[1].substring(0, 5);
            }
        }
    }

    const daysOfWeek = ['ВС', 'ПН', 'ВТ', 'СР', 'ЧТ', 'ПТ', 'СБ'];
    const startHours = Array.from({length: 15}, (_, i) => i + 8);
    const endHours = Array.from({length: 15}, (_, i) => i + 9);

    function formatDate(dateObj) {
        let yyyy = dateObj.getFullYear();
        let mm = String(dateObj.getMonth() + 1).padStart(2, '0');
        let dd = String(dateObj.getDate()).padStart(2, '0');
        return `${yyyy}-${mm}-${dd}`;
    }

    function renderPickers() {
        datePicker.innerHTML = '';
        startPicker.innerHTML = '';
        endPicker.innerHTML = '';

        let today = new Date();
        let currentDateStr = formatDate(selectedDate);

        for (let i = 0; i < 7; i++) {
            let d = new Date(); d.setDate(today.getDate() + i);
            let dateStr = formatDate(d);
            let btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'custom-date-btn' + (dateStr === currentDateStr ? ' active' : '');
            btn.innerHTML = `<small>${i === 0 ? 'СЕГОДНЯ' : daysOfWeek[d.getDay()]}</small><b>${d.getDate()}</b>`;
            btn.onclick = function() {
                selectedDate = d; renderPickers(); updateHiddenInputs();
            };
            datePicker.appendChild(btn);
        }

        startHours.forEach(h => {
            let timeStr = (h < 10 ? '0' : '') + h + ':00';
            let btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'custom-time-btn' + (timeStr === selectedStart ? ' active' : '');
            btn.innerText = timeStr;
            btn.onclick = function() {
                selectedStart = timeStr;
                if (selectedEnd && parseInt(selectedEnd.split(':')[0]) <= parseInt(timeStr.split(':')[0])) selectedEnd = null;
                renderPickers(); updateHiddenInputs();
            };
            startPicker.appendChild(btn);
        });

        endHours.forEach(h => {
            let timeStr = (h < 10 ? '0' : '') + h + ':00';
            let btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'custom-time-btn';
            btn.innerText = timeStr;

            let startH = selectedStart ? parseInt(selectedStart.split(':')[0]) : 0;
            if ((h - startH) > 4 || h <= startH) {
                btn.disabled = true;
                btn.classList.add('disabled-slot');
            } else {
                if (selectedEnd === timeStr) btn.classList.add('active');
                btn.onclick = function() {
                    selectedEnd = timeStr; renderPickers(); updateHiddenInputs();
                };
            }
            endPicker.appendChild(btn);
        });
    }

    function updateHiddenInputs() {
        let dateStr = formatDate(selectedDate);
        if (startInput) startInput.value = selectedStart ? `${dateStr}T${selectedStart}` : '';
        if (endInput) endInput.value = selectedEnd ? `${dateStr}T${selectedEnd}` : '';
    }

    renderPickers();
});