// ==================== ОБЛАЧНАЯ СИНХРОНИЗАЦИЯ (ПРЯМОЙ REST API SUPABASE) ====================
const SUPABASE_URL = 'https://' + 'dvhqubuwierhxlbxzbaw' + '.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_6j8FogTo7VfHcjMQAn5eug_1BvF7clX';

let sbSession = JSON.parse(localStorage.getItem('sbSession') || 'null');
let currentUser = sbSession ? sbSession.user : null;
let authMode = 'login';

function getSbHeaders(useUserToken = false) {
    const token = (useUserToken && sbSession && sbSession.access_token)
        ? sbSession.access_token
        : SUPABASE_ANON_KEY;
    return {
        'apikey': SUPABASE_ANON_KEY,
        'Authorization': 'Bearer ' + token,
        'Content-Type': 'application/json'
    };
}

async function initSupabaseClient() {
    if (currentUser && sbSession) {
        updateAuthUI();
        await syncWithCloud(true);
    }
}

function openAuthModal() {
    document.getElementById('authErrorMsg').style.display = 'none';
    document.getElementById('authModal').classList.add('open');
}

function closeAuthModal() {
    document.getElementById('authModal').classList.remove('open');
}

function setAuthMode(mode, btn) {
    authMode = mode;
    document.querySelectorAll('.auth-mode-tab').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById('authSubmitBtn').textContent = mode === 'login' ? 'Войти в аккаунт' : 'Создать аккаунт';
    document.getElementById('authErrorMsg').style.display = 'none';
}

document.getElementById('authForm').addEventListener('submit', async function(e) {
    e.preventDefault();
    const errEl = document.getElementById('authErrorMsg');
    const email = document.getElementById('authEmail').value.trim();
    const password = document.getElementById('authPassword').value;
    const submitBtn = document.getElementById('authSubmitBtn');

    errEl.style.display = 'none';
    errEl.style.color = '#ef4444';
    submitBtn.disabled = true;

    const endpoint = authMode === 'login'
        ? `${SUPABASE_URL}/auth/v1/token?grant_type=password`
        : `${SUPABASE_URL}/auth/v1/signup`;

    try {
        const res = await fetch(endpoint, {
            method: 'POST',
            headers: getSbHeaders(false),
            body: JSON.stringify({ email, password })
        });
        const data = await res.json();
        submitBtn.disabled = false;

        if (!res.ok) {
            errEl.textContent = data.error_description || data.msg || data.message || 'Ошибка авторизации';
            errEl.style.display = 'block';
            return;
        }

        if (!data.access_token) {
            errEl.style.color = '#15803d';
            errEl.textContent = 'Аккаунт создан! Подтвердите Email по ссылке в письме (или отключите Confirm email в настройках Supabase) и выполните вход.';
            errEl.style.display = 'block';
            return;
        }

        sbSession = data;
        currentUser = data.user;
        localStorage.setItem('sbSession', JSON.stringify(sbSession));
        closeAuthModal();
        await syncWithCloud(true);
        updateAuthUI();
    } catch (err) {
        submitBtn.disabled = false;
        errEl.textContent = 'Ошибка соединения с сервером Supabase. Проверьте интернет или VPN.';
        errEl.style.display = 'block';
    }
});

async function logoutUser() {
    if (sbSession && sbSession.access_token) {
        await fetch(`${SUPABASE_URL}/auth/v1/logout`, {
            method: 'POST',
            headers: getSbHeaders(true)
        }).catch(() => {});
    }
    sbSession = null;
    currentUser = null;
    localStorage.removeItem('sbSession');
    updateAuthUI();
}

function updateAuthUI() {
    const statusText = document.getElementById('authStatusText');
    const loginBtn = document.getElementById('openAuthBtn');
    const logoutBtn = document.getElementById('logoutBtn');

    if (currentUser) {
        statusText.innerHTML = `☁️ Аккаунт: <strong>${currentUser.email}</strong> (синхронизировано)`;
        loginBtn.style.display = 'none';
        logoutBtn.style.display = 'inline-block';
    } else {
        statusText.textContent = '👤 Гостевой режим (данные только в этом браузере)';
        loginBtn.style.display = 'inline-block';
        logoutBtn.style.display = 'none';
    }
}

async function syncWithCloud(isInitialLoad = false) {
    if (!currentUser || !sbSession) return;

    if (isInitialLoad) {
        const res = await fetch(
            `${SUPABASE_URL}/rest/v1/user_tracker_data?user_id=eq.${currentUser.id}&select=*`,
            { headers: getSbHeaders(true) }
        );
        if (res.ok) {
            const rows = await res.json();
            if (rows && rows.length > 0) {
                const data = rows[0];
                results = data.results || [];
                plans = data.plans || [];
                goals = data.goals || [];
                homeworks = data.homeworks || [];

                localStorage.setItem('examResults', JSON.stringify(results));
                localStorage.setItem('examPlans', JSON.stringify(plans));
                localStorage.setItem('examGoals', JSON.stringify(goals));
                localStorage.setItem('examHomeworks', JSON.stringify(homeworks));

                renderAll();
                renderPlans();
                renderGoals();
                updateGoalSelectOptions();
                renderHomeworks();
            } else {
                await pushDataToCloud();
            }
        }
    } else {
        await pushDataToCloud();
    }
}

async function pushDataToCloud() {
    if (!currentUser || !sbSession) return;
    await fetch(`${SUPABASE_URL}/rest/v1/user_tracker_data`, {
        method: 'POST',
        headers: {
            ...getSbHeaders(true),
            'Prefer': 'resolution=merge-duplicates'
        },
        body: JSON.stringify({
            user_id: currentUser.id,
            results: results,
            plans: plans,
            goals: goals,
            homeworks: homeworks,
            updated_at: new Date().toISOString()
        })
    });
}

// ==================== НАВИГАЦИЯ ПО СТРАНИЦАМ ====================
function switchPage(pageName, btnElement) {
    document.querySelectorAll('.page-view').forEach(page => page.classList.remove('active'));
    document.getElementById('page-' + pageName).classList.add('active');

    document.querySelectorAll('.nav-btn').forEach(btn => btn.classList.remove('active'));
    btnElement.classList.add('active');

    if (pageName === 'results') renderChart();
    if (pageName === 'homework') updateGoalSelectOptions();
    if (pageName === 'goals') {
        checkExpiredGoals();
        renderGoals();
    }
}

function getSubjectBadgeClass(subject) {
    if (subject === 'Физика') return 'badge-phys';
    if (subject === 'Русский язык') return 'badge-rus';
    return 'badge-math';
}

function formatDate(dateStr) {
    if (!dateStr) return '';
    return dateStr.split('-').reverse().join('.');
}
// ==================== 1. РЕЗУЛЬТАТЫ, КОНВЕРТЕР И ГРАФИК ====================
document.getElementById('date').valueAsDate = new Date();
let results = JSON.parse(localStorage.getItem('examResults')) || [];
let currentFilter = 'all';
let myChart = null;

const SCORE_TABLES = {
    'Математика': [
        0, 6, 11, 17, 22, 27, 34, 40, 46, 52, 58, 64, 70, 72, 74, 76, 78,
        80, 82, 84, 86, 88, 90, 92, 94, 95, 96, 97, 98, 99, 100, 100, 100
    ],
    'Физика': [
        0, 5, 9, 14, 18, 23, 27, 32, 36, 39, 41, 43, 44, 46, 48, 49, 51,
        53, 54, 56, 58, 59, 61, 62, 64, 65, 67, 68, 70, 71, 73, 74, 76,
        77, 79, 80, 82, 84, 86, 88, 90, 92, 94, 96, 98, 100
    ],
    'Русский язык': [
        0, 3, 5, 8, 10, 12, 15, 17, 20, 22, 24, 27, 29, 32, 34, 36, 37,
        39, 40, 42, 43, 45, 46, 48, 49, 51, 52, 54, 55, 57, 58, 60, 61,
        63, 64, 66, 67, 70, 70, 72, 73, 75, 78, 81, 83, 86, 89, 91, 94, 97, 100
    ]
};

const subjectSelect = document.getElementById('subject');
const primaryInput = document.getElementById('primaryScore');
const secondaryInput = document.getElementById('score');
const maxHint = document.getElementById('maxPrimaryHint');

function convertScore() {
    const subj = subjectSelect.value;
    const scale = SCORE_TABLES[subj];
    const maxVal = scale.length - 1;

    primaryInput.max = maxVal;
    maxHint.textContent = `(макс. ${maxVal})`;

    if (primaryInput.value === '') {
        secondaryInput.value = '';
        return;
    }

    let pVal = parseInt(primaryInput.value, 10);
    if (isNaN(pVal) || pVal < 0) pVal = 0;
    if (pVal > maxVal) {
        pVal = maxVal;
        primaryInput.value = maxVal;
    }

    secondaryInput.value = scale[pVal];
}

subjectSelect.addEventListener('change', convertScore);
primaryInput.addEventListener('input', convertScore);
convertScore();

document.getElementById('examForm').addEventListener('submit', function(e) {
    e.preventDefault();
    const pScore = Number(primaryInput.value);
    const sScore = Number(secondaryInput.value);
    const variantName = document.getElementById('variant').value.trim() || 'Пробник';

    results.push({
        id: Date.now(),
        date: document.getElementById('date').value,
        subject: subjectSelect.value,
        variant: variantName,
        primaryScore: pScore,
        score: sScore
    });

    localStorage.setItem('examResults', JSON.stringify(results));
    pushDataToCloud();
    document.getElementById('variant').value = '';
    primaryInput.value = '';
    secondaryInput.value = '';
    renderAll();
});

function setSubjectFilter(subject, btnElement) {
    currentFilter = subject;
    document.querySelectorAll('#page-results .tab-btn').forEach(btn => btn.classList.remove('active'));
    btnElement.classList.add('active');
    renderAll();
}

function deleteEntry(id) {
    results = results.filter(item => item.id !== id);
    localStorage.setItem('examResults', JSON.stringify(results));
    pushDataToCloud();
    renderAll();
}

function renderAll() {
    renderTable();
    renderChart();
}

function renderTable() {
    const sort = document.getElementById('sortBy').value;
    const tbody = document.getElementById('resultsBody');
    const emptyMsg = document.getElementById('emptyMessage');

    let filtered = results.filter(item => currentFilter === 'all' || item.subject === currentFilter);

    filtered.sort((a, b) => {
        if (sort === 'scoreDesc') return b.score - a.score;
        if (sort === 'scoreAsc') return a.score - b.score;
        if (sort === 'dateDesc') return new Date(b.date) - new Date(a.date);
        if (sort === 'dateAsc') return new Date(a.date) - new Date(b.date);
    });

    tbody.innerHTML = '';
    if (filtered.length === 0) {
        emptyMsg.style.display = 'block';
        return;
    }
    emptyMsg.style.display = 'none';

    filtered.forEach(item => {
        let scoreClass = 'score-high';
        let rowClass = 'row-high';
        if (item.score < 60) { scoreClass = 'score-low'; rowClass = 'row-low'; }
        else if (item.score < 90) { scoreClass = 'score-mid'; rowClass = 'row-mid'; }

        const primaryLabel = item.primaryScore !== undefined
            ? ` <span class="hint-text">(${item.primaryScore} перв.)</span>`
            : '';

        tbody.innerHTML += `
            <tr class="${rowClass}">
                <td>${formatDate(item.date)}</td>
                <td><span class="badge ${getSubjectBadgeClass(item.subject)}">${item.subject}</span></td>
                <td><strong>${item.variant}</strong></td>
                <td><span class="score-pill ${scoreClass}">${item.score} б.</span>${primaryLabel}</td>
                <td><button class="del-btn" onclick="deleteEntry(${item.id})" title="Удалить">✕</button></td>
            </tr>
        `;
    });
}

function renderChart() {
    const chartWrapper = document.getElementById('chartWrapper');
    let filtered = results.filter(item => currentFilter === 'all' || item.subject === currentFilter);

    if (filtered.length === 0 || typeof Chart === 'undefined') {
        chartWrapper.style.display = 'none';
        return;
    }
    chartWrapper.style.display = 'block';

    let sortedByDate = [...filtered].sort((a, b) => new Date(a.date) - new Date(b.date));
    let uniqueDates = [...new Set(sortedByDate.map(item => item.date))];
    let labels = uniqueDates.map(d => formatDate(d));

    const subjectsConfig = [
        { name: 'Математика', color: '#2563eb', bg: 'rgba(37, 99, 235, 0.12)' },
        { name: 'Физика', color: '#9333ea', bg: 'rgba(147, 51, 234, 0.12)' },
        { name: 'Русский язык', color: '#ea580c', bg: 'rgba(234, 88, 12, 0.12)' }
    ];

    let datasets = [];

    if (currentFilter === 'all') {
        subjectsConfig.forEach(subj => {
            let subjItems = sortedByDate.filter(i => i.subject === subj.name);
            if (subjItems.length > 0) {
                let dataPoints = uniqueDates.map(date => {
                    let matches = subjItems.filter(i => i.date === date);
                    return matches.length ? matches[matches.length - 1].score : null;
                });

                datasets.push({
                    label: subj.name,
                    data: dataPoints,
                    borderColor: subj.color,
                    backgroundColor: subj.color,
                    borderWidth: 3,
                    spanGaps: true,
                    tension: 0.35,
                    pointRadius: 5
                });
            }
        });
    } else {
        let subj = subjectsConfig.find(s => s.name === currentFilter);
        labels = sortedByDate.map(i => `${formatDate(i.date)} (${i.variant})`);
        datasets.push({
            label: subj.name,
            data: sortedByDate.map(i => i.score),
            borderColor: subj.color,
            backgroundColor: subj.bg,
            borderWidth: 3,
            fill: true,
            tension: 0.35,
            pointRadius: 6
        });
    }

    if (myChart) myChart.destroy();
    const ctx = document.getElementById('progressChart').getContext('2d');
    myChart = new Chart(ctx, {
        type: 'line',
        data: { labels, datasets },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
                y: { min: 0, max: 100, grid: { color: '#f1f5f9' }, ticks: { stepSize: 10 } },
                x: { grid: { display: false } }
            },
            plugins: {
                legend: { display: currentFilter === 'all', labels: { usePointStyle: true } }
            }
        }
    });
}

// ==================== 2. ПЛАН ПРОБНИКОВ ====================
document.getElementById('planDate').valueAsDate = new Date();
let plans = JSON.parse(localStorage.getItem('examPlans')) || [];

document.getElementById('planForm').addEventListener('submit', function(e) {
    e.preventDefault();
    plans.push({
        id: Date.now(),
        date: document.getElementById('planDate').value,
        subject: document.getElementById('planSubject').value,
        variant: document.getElementById('planVariant').value.trim(),
        done: false
    });
    savePlans();
    document.getElementById('planVariant').value = '';
});

function togglePlan(id) {
    const item = plans.find(p => p.id === id);
    if (item) item.done = !item.done;
    savePlans();
}

function deletePlan(id) {
    plans = plans.filter(p => p.id !== id);
    savePlans();
}

function movePlanToResults(id) {
    const item = plans.find(p => p.id === id);
    if (!item) return;

    document.getElementById('date').value = item.date;
    document.getElementById('subject').value = item.subject;
    document.getElementById('variant').value = item.variant;
    convertScore();

    item.done = true;
    savePlans();

    const firstNavBtn = document.querySelector('.nav-btn');
    switchPage('results', firstNavBtn);
    document.getElementById('primaryScore').focus();
}

function savePlans() {
    localStorage.setItem('examPlans', JSON.stringify(plans));
    pushDataToCloud();
    renderPlans();
}

function renderPlans() {
    const list = document.getElementById('planList');
    const empty = document.getElementById('emptyPlanMsg');

    let sorted = [...plans].sort((a, b) => {
        if (a.done !== b.done) return a.done - b.done;
        return new Date(a.date) - new Date(b.date);
    });

    list.innerHTML = '';
    if (sorted.length === 0) { empty.style.display = 'block'; return; }
    empty.style.display = 'none';

    sorted.forEach(item => {
        list.innerHTML += `
            <div class="list-card ${item.done ? 'done' : ''}">
                <div class="list-left">
                    <input type="checkbox" class="custom-checkbox" ${item.done ? 'checked' : ''} onchange="togglePlan(${item.id})">
                    <div class="item-info">
                        <div class="item-meta">
function renderPlans() {
    const list = document.getElementById('planList');
    const empty = document.getElementById('emptyPlanMsg');

    let sorted = [...plans].sort((a, b) => {
        if (a.done !== b.done) return a.done - b.done;
        return new Date(a.date) - new Date(b.date);
    });

    list.innerHTML = '';
    if (sorted.length === 0) { empty.style.display = 'block'; return; }
    empty.style.display = 'none';

    sorted.forEach(item => {
        const card = document.createElement('div');
        card.className = 'list-card' + (item.done ? ' done' : '');

        const left = document.createElement('div');
        left.className = 'list-left';

        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.className = 'custom-checkbox';
        checkbox.checked = item.done;
        checkbox.onchange = () => togglePlan(item.id);

        const info = document.createElement('div');
        info.className = 'item-info';

        const meta = document.createElement('div');
        meta.className = 'item-meta';

        const dateSpan = document.createElement('span');
        dateSpan.textContent = '📅 ' + formatDate(item.date);

        const badgeSpan = document.createElement('span');
        badgeSpan.className = 'badge ' + getSubjectBadgeClass(item.subject);
        badgeSpan.textContent = item.subject;

        meta.append(dateSpan, badgeSpan);

        const titleDiv = document.createElement('div');
        titleDiv.className = 'item-title';
        titleDiv.textContent = item.variant;

        info.append(meta, titleDiv);
        left.append(checkbox, info);

        const actions = document.createElement('div');
        actions.className = 'list-actions';

        const transferBtn = document.createElement('button');
        transferBtn.type = 'button';
        transferBtn.className = 'transfer-btn';
        transferBtn.textContent = 'Внести балл →';
        transferBtn.onclick = () => movePlanToResults(item.id);

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'del-btn';
        delBtn.textContent = '✕';
        delBtn.onclick = () => deletePlan(item.id);

        actions.append(transferBtn, delBtn);
        card.append(left, actions);
        list.appendChild(card);
    });
}
// ==================== 3. ЦЕЛИ И СУНДУЧОК ====================
let goals = JSON.parse(localStorage.getItem('examGoals') || '[]');
let selectedDurationDays = 30;
let currentChestTab = 'won';

function selectDuration(days, btnElement) {
    selectedDurationDays = days;
    document.querySelectorAll('.dur-btn').forEach(btn => btn.classList.remove('active'));
    btnElement.classList.add('active');
}

document.getElementById('goalForm').addEventListener('submit', function(e) {
    e.preventDefault();
    const endDate = new Date();
    endDate.setDate(endDate.getDate() + selectedDurationDays);
    const deadlineStr = endDate.toISOString().split('T')[0];

    goals.push({
        id: Date.now(),
        subject: document.getElementById('goalSubject').value,
        title: document.getElementById('goalTitle').value.trim(),
        target: Number(document.getElementById('goalTarget').value),
        current: 0,
        deadline: deadlineStr,
        status: 'active'
    });

    saveGoals();
    document.getElementById('goalTitle').value = '';
    document.getElementById('goalTarget').value = '';
});

function checkExpiredGoals() {
    const todayStr = new Date().toISOString().split('T')[0];
    let changed = false;

    goals.forEach(goal => {
        if (goal.status === 'active') {
            if (goal.current >= goal.target) {
                goal.status = 'won';
                changed = true;
            } else if (goal.deadline < todayStr) {
                goal.status = 'failed';
                changed = true;
            }
        }
    });

    if (changed) {
        localStorage.setItem('examGoals', JSON.stringify(goals));
        pushDataToCloud();
    }
}

function addProgressToGoal(goalId, amount) {
    const goal = goals.find(g => g.id === goalId);
    if (!goal || goal.status !== 'active') return;

    goal.current = Math.max(0, goal.current + amount);
    if (goal.current >= goal.target) {
        goal.current = goal.target;
        goal.status = 'won';
    }
    saveGoals();
}

function deleteGoal(id) {
    goals = goals.filter(g => g.id !== id);
    saveGoals();
}

function saveGoals() {
    localStorage.setItem('examGoals', JSON.stringify(goals));
    pushDataToCloud();
    renderGoals();
    updateGoalSelectOptions();
}

function renderGoals() {
    checkExpiredGoals();

    const activeList = document.getElementById('activeGoalsList');
    const emptyMsg = document.getElementById('emptyGoalsMsg');

    const activeGoals = goals.filter(g => g.status === 'active');
    const wonGoals = goals.filter(g => g.status === 'won');
    const failedGoals = goals.filter(g => g.status === 'failed');

    document.getElementById('chestBadge').textContent = wonGoals.length + failedGoals.length;
    document.getElementById('wonCount').textContent = wonGoals.length;
    document.getElementById('failedCount').textContent = failedGoals.length;

    activeList.innerHTML = '';
    if (activeGoals.length === 0) {
        emptyMsg.style.display = 'block';
    } else {
        emptyMsg.style.display = 'none';
        activeGoals.forEach(goal => {
            const percent = Math.min(100, Math.round((goal.current / goal.target) * 100));

            const card = document.createElement('div');
            card.className = 'goal-card';

            const top = document.createElement('div');
            top.className = 'goal-top';

            const infoWrap = document.createElement('div');
            const meta = document.createElement('div');
            meta.className = 'item-meta';

            const badge = document.createElement('span');
            badge.className = 'badge ' + getSubjectBadgeClass(goal.subject);
            badge.textContent = goal.subject;

            const deadlineSpan = document.createElement('span');
            deadlineSpan.textContent = '⏳ До ' + formatDate(goal.deadline);

            meta.append(badge, deadlineSpan);

            const titleDiv = document.createElement('div');
            titleDiv.className = 'item-title';
            titleDiv.textContent = goal.title;

            infoWrap.append(meta, titleDiv);

            const controls = document.createElement('div');
            controls.className = 'goal-controls';

            const minusBtn = document.createElement('button');
            minusBtn.type = 'button';
            minusBtn.className = 'step-btn minus';
            minusBtn.textContent = '−1';
            minusBtn.onclick = () => addProgressToGoal(goal.id, -1);

            const plusBtn = document.createElement('button');
            plusBtn.type = 'button';
            plusBtn.className = 'step-btn';
            plusBtn.textContent = '+1';
            plusBtn.onclick = () => addProgressToGoal(goal.id, 1);

            const delBtn = document.createElement('button');
            delBtn.type = 'button';
            delBtn.className = 'del-btn';
            delBtn.title = 'Удалить';
            delBtn.textContent = '✕';
            delBtn.onclick = () => deleteGoal(goal.id);

            controls.append(minusBtn, plusBtn, delBtn);
            top.append(infoWrap, controls);

            const track = document.createElement('div');
            track.className = 'progress-track';
            const fill = document.createElement('div');
            fill.className = 'progress-fill';
            fill.style.width = percent + '%';
            track.appendChild(fill);

            const stats = document.createElement('div');
            stats.className = 'goal-stats';
            const solvedSpan = document.createElement('span');
            solvedSpan.textContent = `Решено: ${goal.current} из ${goal.target}`;
            const pctSpan = document.createElement('span');
            pctSpan.textContent = percent + '%';
            stats.append(solvedSpan, pctSpan);

            card.append(top, track, stats);
            activeList.appendChild(card);
        });
    }

    renderChestList();
}

function openChestModal() {
    document.getElementById('chestModal').classList.add('open');
    renderChestList();
}

function closeChestModal() {
    document.getElementById('chestModal').classList.remove('open');
}

function closeChestOnBg(e) {
    if (e.target.id === 'chestModal') closeChestModal();
}

function switchChestTab(tabName, btnElement) {
    currentChestTab = tabName;
    document.querySelectorAll('.chest-tab').forEach(btn => btn.classList.remove('active'));
    btnElement.classList.add('active');
    renderChestList();
}

function renderChestList() {
    const chestList = document.getElementById('chestList');
    const emptyChest = document.getElementById('emptyChestMsg');
    const filtered = goals.filter(g => g.status === currentChestTab);

    chestList.innerHTML = '';
    if (filtered.length === 0) {
        emptyChest.style.display = 'block';
        return;
    }
    emptyChest.style.display = 'none';

    filtered.forEach(goal => {
        const percent = Math.min(100, Math.round((goal.current / goal.target) * 100));
        const cardClass = currentChestTab === 'won' ? 'won-card' : 'failed-card';
        const statusIcon = currentChestTab === 'won' ? '🏆 Выполнено' : '❌ Время вышло';

        const card = document.createElement('div');
        card.className = 'goal-card ' + cardClass;

        const top = document.createElement('div');
        top.className = 'goal-top';

        const infoWrap = document.createElement('div');
        const meta = document.createElement('div');
        meta.className = 'item-meta';

        const badge = document.createElement('span');
        badge.className = 'badge ' + getSubjectBadgeClass(goal.subject);
        badge.textContent = goal.subject;

        const statusSpan = document.createElement('span');
        statusSpan.textContent = `${statusIcon} (до ${formatDate(goal.deadline)})`;

        meta.append(badge, statusSpan);

        const titleDiv = document.createElement('div');
        titleDiv.className = 'item-title';
        titleDiv.textContent = goal.title;

        infoWrap.append(meta, titleDiv);

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'del-btn';
        delBtn.title = 'Удалить из архива';
        delBtn.textContent = '✕';
        delBtn.onclick = () => deleteGoal(goal.id);

        top.append(infoWrap, delBtn);

        const track = document.createElement('div');
        track.className = 'progress-track';
        const fill = document.createElement('div');
        fill.className = 'progress-fill';
        fill.style.width = percent + '%';
        track.appendChild(fill);

        const stats = document.createElement('div');
        stats.className = 'goal-stats';
        const resultSpan = document.createElement('span');
        resultSpan.textContent = `Итог: ${goal.current} из ${goal.target}`;
        const pctSpan = document.createElement('span');
        pctSpan.textContent = percent + '%';
        stats.append(resultSpan, pctSpan);

        card.append(top, track, stats);
        chestList.appendChild(card);
    });
}

// ==================== 4. ДОМАШНЕЕ ЗАДАНИЕ И СВЯЗЬ С ЦЕЛЯМИ ====================
let homeworks = JSON.parse(localStorage.getItem('examHomeworks') || '[]');
let currentHwFilter = 'all';

function updateGoalSelectOptions() {
    const selectedSubj = document.getElementById('hwSubject').value;
    const select = document.getElementById('hwGoalLink');
    const activeSubjGoals = goals.filter(g => g.status === 'active' && g.subject === selectedSubj);

    select.innerHTML = '';
    const defaultOpt = document.createElement('option');
    defaultOpt.value = '';
    defaultOpt.textContent = '— Без привязки к цели —';
    select.appendChild(defaultOpt);

    activeSubjGoals.forEach(g => {
        const opt = document.createElement('option');
        opt.value = g.id;
        opt.textContent = `🎯 ${g.title} (${g.current}/${g.target})`;
        select.appendChild(opt);
    });

    toggleAmountField();
}

function toggleAmountField() {
    const hasGoal = document.getElementById('hwGoalLink').value !== '';
    document.getElementById('hwAmountGroup').style.display = hasGoal ? 'block' : 'none';
}

document.getElementById('hwGoalLink').addEventListener('change', toggleAmountField);

document.getElementById('hwForm').addEventListener('submit', function(e) {
    e.preventDefault();
    const goalIdVal = document.getElementById('hwGoalLink').value;
    const goalId = goalIdVal ? Number(goalIdVal) : null;
    const amount = goalId ? Number(document.getElementById('hwAmount').value) : 0;

    let taskText = document.getElementById('hwTask').value.trim();
    if (!taskText) {
        if (goalId) {
            const linkedGoal = goals.find(g => g.id === goalId);
            taskText = linkedGoal ? `${linkedGoal.title} (${amount} шт.)` : `Задания по цели (${amount} шт.)`;
        } else {
            taskText = 'Домашнее задание';
        }
    }

    homeworks.push({
        id: Date.now(),
        subject: document.getElementById('hwSubject').value,
        deadline: document.getElementById('hwDeadline').value,
        task: taskText,
        goalId: goalId,
        amount: amount
    });

    saveHomeworks();
    document.getElementById('hwTask').value = '';
    document.getElementById('hwAmount').value = 1;
});

function setHwFilter(subject, btnElement) {
    currentHwFilter = subject;
    document.querySelectorAll('.hw-tab').forEach(btn => btn.classList.remove('active'));
    btnElement.classList.add('active');
    renderHomeworks();
}

function completeAndRemoveHw(id, btnElement) {
    const hwItem = homeworks.find(h => h.id === id);
    const row = btnElement.closest('.hw-row');
    if (row) row.classList.add('removing');

    if (hwItem && hwItem.goalId) {
        addProgressToGoal(hwItem.goalId, hwItem.amount);
    }

    setTimeout(() => {
        homeworks = homeworks.filter(h => h.id !== id);
        saveHomeworks();
    }, 450);
}

function saveHomeworks() {
    localStorage.setItem('examHomeworks', JSON.stringify(homeworks));
    pushDataToCloud();
    renderHomeworks();
}

function getWeekGroupInfo(deadlineStr) {
    if (!deadlineStr) {
        return {
            key: 'no-deadline',
            title: '📌 Без срока сдачи',
            sortOrder: Number.MAX_SAFE_INTEGER
        };
    }

    const [y, m, d] = deadlineStr.split('-').map(Number);
    const targetDate = new Date(y, m - 1, d);

    const dayOfWeek = targetDate.getDay();
    const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    const monday = new Date(y, m - 1, d + diffToMonday);
    monday.setHours(0, 0, 0, 0);

    const now = new Date();
    const todayDay = now.getDay();
    const diffTodayMonday = todayDay === 0 ? -6 : 1 - todayDay;
    const currentMonday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diffTodayMonday);
    currentMonday.setHours(0, 0, 0, 0);

    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);

    const fmt = (dt) => {
        const dd = String(dt.getDate()).padStart(2, '0');
        const mm = String(dt.getMonth() + 1).padStart(2, '0');
        return `${dd}.${mm}`;
    };

    const weekDiff = Math.round((monday - currentMonday) / (7 * 24 * 60 * 60 * 1000));
    const rangeStr = `${fmt(monday)} – ${fmt(sunday)}`;

    let title = `📅 Неделя ${rangeStr}`;
    if (weekDiff === 0) title = `🔥 Текущая неделя (${rangeStr})`;
    else if (weekDiff === 1) title = `⏭ Следующая неделя (${rangeStr})`;
    else if (weekDiff === -1) title = `⏪ Прошлая неделя (${rangeStr})`;
    else if (weekDiff < -1) title = `⚠️ Просроченные (${rangeStr})`;

    const keyYear = monday.getFullYear();
    const keyMonth = String(monday.getMonth() + 1).padStart(2, '0');
    const keyDay = String(monday.getDate()).padStart(2, '0');

    return {
        key: `${keyYear}-${keyMonth}-${keyDay}`,
        title: title,
        sortOrder: monday.getTime()
    };
}

function renderHomeworks() {
    const list = document.getElementById('hwList');
    const empty = document.getElementById('emptyHwMsg');

    let filtered = homeworks.filter(h => currentHwFilter === 'all' || h.subject === currentHwFilter);

    list.innerHTML = '';
    if (filtered.length === 0) {
        empty.style.display = 'block';
        return;
    }
    empty.style.display = 'none';

    filtered.sort((a, b) => {
        if (!a.deadline && !b.deadline) return 0;
        if (!a.deadline) return 1;
        if (!b.deadline) return -1;
        return new Date(a.deadline) - new Date(b.deadline);
    });

    const groupsMap = new Map();
    filtered.forEach(item => {
        const info = getWeekGroupInfo(item.deadline);
        if (!groupsMap.has(info.key)) {
            groupsMap.set(info.key, { ...info, items: [] });
        }
        groupsMap.get(info.key).items.push(item);
    });

    const sortedGroups = Array.from(groupsMap.values()).sort((a, b) => a.sortOrder - b.sortOrder);

    sortedGroups.forEach(group => {
        const weekGroupDiv = document.createElement('div');
        weekGroupDiv.className = 'hw-week-group';

        const headerDiv = document.createElement('div');
        headerDiv.className = 'hw-week-header';

        const titleSpan = document.createElement('span');
        titleSpan.textContent = group.title;

        const countSpan = document.createElement('span');
        countSpan.className = 'hw-week-count';
        countSpan.textContent = group.items.length;

        headerDiv.append(titleSpan, countSpan);

        const itemsContainer = document.createElement('div');
        itemsContainer.className = 'hw-week-items';

        group.items.forEach(item => {
            const row = document.createElement('div');
            row.className = 'hw-row';

            const textBlock = document.createElement('div');
            textBlock.className = 'hw-text-block';

            const meta = document.createElement('div');
            meta.className = 'item-meta';

            const badge = document.createElement('span');
            badge.className = 'badge ' + getSubjectBadgeClass(item.subject);
            badge.textContent = item.subject;
            meta.appendChild(badge);

            if (item.deadline) {
                const deadlineSpan = document.createElement('span');
                deadlineSpan.textContent = '⏰ До ' + formatDate(item.deadline);
                meta.appendChild(deadlineSpan);
            }

            if (item.goalId) {
                const linkedGoal = goals.find(g => g.id === item.goalId);
                if (linkedGoal) {
                    const goalTag = document.createElement('span');
                    goalTag.className = 'goal-tag';
                    goalTag.textContent = `+${item.amount} в цель «${linkedGoal.title}»`;
                    meta.appendChild(goalTag);
                }
            }

            const titleDiv = document.createElement('div');
            titleDiv.className = 'item-title';
            titleDiv.textContent = item.task;

            textBlock.append(meta, titleDiv);

            const checkBtn = document.createElement('button');
            checkBtn.type = 'button';
            checkBtn.className = 'check-box-cell';
            checkBtn.title = 'Отметить выполненным';
            checkBtn.textContent = '✓';
            checkBtn.onclick = function() {
                completeAndRemoveHw(item.id, this);
            };

            row.append(textBlock, checkBtn);
            itemsContainer.appendChild(row);
        });

        weekGroupDiv.append(headerDiv, itemsContainer);
        list.appendChild(weekGroupDiv);
    });
}

// Первичная инициализация локальных данных и проверка сессии Supabase
renderAll();
renderPlans();
renderGoals();
updateGoalSelectOptions();
renderHomeworks();
initSupabaseClient();
