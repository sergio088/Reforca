const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const escapeHtml = (value = '') => String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
let user = null;
let teachers = [];
let selectedTeacher = null;
let authMode = 'login';
let toastTimer;

async function api(url, options = {}) {
  const response = await fetch(url, {
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
    body: options.body && typeof options.body !== 'string' ? JSON.stringify(options.body) : options.body
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || 'Não foi possível concluir a ação.');
  return result;
}

function showToast(message) {
  const toast = $('#toast');
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 4200);
}

function openModal(id) { $(id).classList.add('open'); }
function closeModal(element) { element.classList.remove('open'); }

function setUser(nextUser) {
  user = nextUser || null;
  $('#dashboardBtn').hidden = !user;
  $('#dashboardBtn').textContent = user ? 'Minha área' : 'Entrar';
  $('#loginBtn').hidden = Boolean(user);
  $('#teachBtn').hidden = user?.role === 'teacher' || user?.role === 'admin';
  let logout = $('#logoutBtn');
  if (user && !logout) {
    logout = document.createElement('button');
    logout.id = 'logoutBtn';
    logout.className = 'btn btn-outline';
    logout.textContent = 'Sair';
    $('.actions').append(logout);
    logout.addEventListener('click', async () => {
      try { await api('/api/auth/logout', { method: 'POST' }); setUser(null); showPublicPage(); showToast('Você saiu da sua conta.'); }
      catch (error) { showToast(error.message); }
    });
  }
  if (logout) logout.hidden = !user;
}

function showPublicPage() {
  $('#publicPage').hidden = false;
  $('#dashboardPage').hidden = true;
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function openAuth(mode = 'login') {
  authMode = mode;
  $('#infoTitle').textContent = mode === 'login' ? 'Acesse sua conta' : 'Crie sua conta';
  $('#infoText').textContent = mode === 'login' ? 'Entre para acompanhar suas aulas e pedidos.' : 'Escolha o tipo de cadastro e comece a usar o Reforça.';
  $('#authContent').innerHTML = `
    <div class="auth-switch"><button class="btn ${mode === 'login' ? 'btn-green' : 'btn-outline'}" data-auth-mode="login">Entrar</button><button class="btn ${mode === 'register' ? 'btn-green' : 'btn-outline'}" data-auth-mode="register">Criar conta</button></div>
    <form id="authForm">
      ${mode === 'register' ? `<label class="field"><span>Nome</span><input name="name" required maxlength="100" autocomplete="name"></label>
      <label class="field"><span>Perfil</span><select name="role"><option value="student">Aluno / responsável</option><option value="teacher">Professor</option></select></label>
      <div id="studentExtra"><label class="field"><span>Nome do aluno</span><input name="studentName" required maxlength="100"></label><label class="field"><span>E-mail do responsável</span><input name="guardianEmail" required type="email"></label></div>
      <div id="teacherExtra" hidden><label class="field"><span>Matéria</span><select name="subject"><option>Matemática</option><option>Português</option><option>Ciências</option><option>Inglês</option><option>História</option></select></label><label class="field"><span>Série atendida</span><select name="level"><option>Fundamental II</option><option>Ensino médio</option></select></label><label class="field"><span>Preço por aula (R$)</span><input name="hourlyRate" type="number" min="20" max="500" value="40"></label><label class="field"><span>Apresentação</span><textarea name="bio" maxlength="500" placeholder="Conte sobre sua experiência"></textarea></label></div>` : ''}
      <label class="field"><span>E-mail</span><input name="email" required type="email" autocomplete="email"></label>
      <label class="field"><span>Senha (mínimo 8 caracteres)</span><input name="password" required type="password" minlength="8" autocomplete="${mode === 'login' ? 'current-password' : 'new-password'}"></label>
      <button class="btn btn-green">${mode === 'login' ? 'Entrar' : 'Criar conta'}</button>
    </form>`;
  const role = $('[name="role"]', $('#authContent'));
  if (role) role.addEventListener('change', () => {
    $('#teacherExtra').hidden = role.value !== 'teacher';
    $('#studentExtra').hidden = role.value === 'teacher';
    $('[name="studentName"]', $('#studentExtra')).required = role.value !== 'teacher';
    $('[name="guardianEmail"]', $('#studentExtra')).required = role.value !== 'teacher';
  });
  $$('[data-auth-mode]', $('#authContent')).forEach((button) => button.addEventListener('click', () => openAuth(button.dataset.authMode)));
  $('#authForm').addEventListener('submit', submitAuth);
  openModal('#infoModal');
}

async function submitAuth(event) {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  const data = Object.fromEntries(form.entries());
  try {
    const result = authMode === 'login'
      ? await api('/api/auth/login', { method: 'POST', body: data })
      : await api('/api/auth/register', { method: 'POST', body: data });
    setUser(result.user);
    closeModal($('#infoModal'));
    showToast(result.message || `Bem-vindo, ${result.user.name}!`);
    await openDashboard();
  } catch (error) { showToast(error.message); }
}

function openTeacherSignup() {
  $('#teacherAuthContent').innerHTML = `
    <form id="teacherSignupForm">
      <label class="field"><span>Nome</span><input required name="name" maxlength="100"></label>
      <label class="field"><span>E-mail</span><input required type="email" name="email"></label>
      <label class="field"><span>Senha (mínimo 8 caracteres)</span><input required type="password" name="password" minlength="8"></label>
      <label class="field"><span>Matéria</span><select name="subject"><option>Matemática</option><option>Português</option><option>Ciências</option><option>Inglês</option><option>História</option></select></label>
      <label class="field"><span>Série atendida</span><select name="level"><option>Fundamental II</option><option>Ensino médio</option></select></label>
      <label class="field"><span>Preço por aula (R$)</span><input name="hourlyRate" type="number" min="20" max="500" value="40"></label>
      <label class="field"><span>Apresentação</span><textarea name="bio" maxlength="500" required></textarea></label>
      <button class="btn btn-green">Criar conta de professor</button>
    </form><p style="font-size:12px;color:var(--muted)">O perfil fica pendente até a curadoria aprovar. Não envie dados ou documentos reais nesta demonstração.</p>
    <button class="link" id="teacherLogin">Já tenho conta de professor — entrar</button>`;
  $('#teacherSignupForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget).entries());
    data.role = 'teacher';
    try {
      const result = await api('/api/auth/register', { method: 'POST', body: data });
      setUser(result.user); closeModal($('#teacherModal')); showToast(result.message); await openDashboard();
    } catch (error) { showToast(error.message); }
  });
  $('#teacherLogin').addEventListener('click', () => { closeModal($('#teacherModal')); openAuth('login'); });
  openModal('#teacherModal');
}

function renderTeachers(list) {
  teachers = list;
  const grid = $('#teacherGrid');
  grid.innerHTML = list.length ? list.map((teacher) => `
    <article class="teacher">
      <div class="teacher-head"><div class="photo">${({ 'Matemática': '∑', 'Português': '✎', 'Ciências': '⚗', 'Inglês': 'A', 'História': '⌛' })[teacher.subject] || '✦'}</div>
      <div><h3>${escapeHtml(teacher.name)}</h3><div class="subject">${escapeHtml(teacher.subject)} · ${escapeHtml(teacher.level)} · <span style="color:var(--green)">✓ Verificado</span></div></div>
      <div class="rating"><span>★</span> ${teacher.rating ? Number(teacher.rating).toFixed(1).replace('.', ',') : 'Novo'}</div></div>
      <p class="bio">${escapeHtml(teacher.bio || 'Professor disponível para aulas online.')}</p>
      <div class="tags"><span class="tag">${teacher.review_count} avaliações</span>${(teacher.availability || []).map((time) => `<span class="tag">${escapeHtml(time)}</span>`).join('')}</div>
      <div class="card-bottom"><div class="price"><strong>R$ ${teacher.hourly_rate}</strong> <small>/ aula</small></div><button class="btn btn-green book" data-teacher="${teacher.id}">Pedir aula</button></div>
      <button class="link report" data-teacher="${teacher.id}" style="margin-top:12px;padding:4px 0">Denunciar perfil</button>
    </article>`).join('') : '<div class="empty">Nenhum professor encontrado para estes filtros.</div>';
}

async function loadTeachers() {
  const params = new URLSearchParams();
  const q = $('#searchInput').value.trim();
  const level = $('#levelSelect').value;
  const time = $('#scheduleSelect').value;
  const price = $('#priceSelect').value;
  const activeChip = $('.chip.active');
  if (q) params.set('q', q);
  if (level) params.set('level', level);
  if (time) params.set('time', time);
  if (price) params.set('maxPrice', price);
  if (activeChip && activeChip.dataset.filter !== 'Todas') params.set('subject', activeChip.dataset.filter);
  try { const result = await api(`/api/teachers?${params}`); renderTeachers(result.teachers); }
  catch (error) { $('#teacherGrid').innerHTML = `<div class="empty">${escapeHtml(error.message)}. Confira se o servidor e o Neon estão conectados.</div>`; }
}

function lessonStatus(lesson) {
  return ({ pending: 'Aguardando resposta do professor', accepted: 'Confirmada', declined: 'Recusada', cancelled_free: 'Cancelada — estorno demonstrativo', cancelled_late: 'Cancelada após o prazo — cobrança demonstrativa', completed: 'Concluída' })[lesson.status] || lesson.status;
}
function paymentStatus(lesson) {
  return ({ pending_demo: 'Aguardando (simulação)', held_demo: 'Retido até a aula (simulação)', released_demo: 'Repasse liberado (simulação)', refunded_demo: 'Estornado (simulação)', late_fee_demo: 'Cobrança tardia (simulação)' })[lesson.payment_status] || lesson.payment_status;
}
function dateLabel(value) { return new Date(value).toLocaleString('pt-BR', { dateStyle: 'medium', timeStyle: 'short' }); }
function actionButton(action, label, id, style = 'btn-outline') { return `<button class="btn ${style} dash-action" data-action="${action}" data-id="${id}">${label}</button>`; }

function studentDashboard(data) {
  const lessons = data.lessons || [];
  $('#dashRole').textContent = 'Área do aluno / responsável';
  $('#dashTitle').textContent = `Olá, ${data.user.student_name || data.user.name}!`;
  $('#dashIntro').textContent = 'Acompanhe pedidos, aulas, pagamentos demonstrativos e seu progresso.';
  return `<div class="dash-card"><h3>Minhas aulas</h3>${lessons.length ? lessons.map((lesson) => `
    <article class="dash-item"><strong>${escapeHtml(lesson.subject)} com ${escapeHtml(lesson.teacher_name)}</strong>
      <small>${dateLabel(lesson.scheduled_at)} · R$ ${lesson.hourly_rate} · ${lessonStatus(lesson)}</small>
      <small>Pagamento: ${paymentStatus(lesson)}</small>
      ${lesson.request_note ? `<small>Pedido: ${escapeHtml(lesson.request_note)}</small>` : ''}
      ${lesson.progress_summary ? `<div class="notice" style="margin-top:9px"><strong>Resumo do professor:</strong> ${escapeHtml(lesson.progress_summary)}</div>` : ''}
      ${lesson.meeting_url && ['accepted', 'completed'].includes(lesson.status) ? `<small><a href="${escapeHtml(lesson.meeting_url)}" target="_blank" rel="noopener">Abrir videochamada demonstrativa</a></small>` : ''}
      ${lesson.rating ? `<small>Sua avaliação: ${lesson.rating}/5${lesson.review_comment ? ` · ${escapeHtml(lesson.review_comment)}` : ''}</small>` : ''}
      <div class="dash-actions">${lesson.status === 'accepted' && lesson.payment_status === 'pending_demo' ? actionButton('hold_demo', 'Simular pagamento protegido', lesson.id, 'btn-green') : ''}${['pending', 'accepted'].includes(lesson.status) ? actionButton('cancel', 'Cancelar aula', lesson.id) : ''}${lesson.status === 'completed' && !lesson.rating ? actionButton('review', 'Avaliar aula', lesson.id) : ''}</div>
    </article>`).join('') : '<p>Você ainda não tem aulas. Explore os professores e solicite sua primeira aula.</p>'}</div>
    <div class="notice">A cobrança, retenção, estorno e repasse são simulados. O link de videochamada é ilustrativo; use somente dados fictícios nesta demonstração.</div>`;
}

function teacherDashboard(data) {
  const profile = data.profile;
  const lessons = data.lessons || [];
  $('#dashRole').textContent = 'Área do professor';
  $('#dashTitle').textContent = `Olá, ${data.user.name}!`;
  $('#dashIntro').textContent = profile?.status === 'verified' ? 'Gerencie seu perfil, pedidos e aulas.' : 'Seu perfil ainda não aparece na busca; aguarde a aprovação da curadoria.';
  const profileForm = profile ? `<div class="dash-card"><h3>Meu perfil</h3><form id="profileForm"><label class="field"><span>Matéria</span><input value="${escapeHtml(profile.subject)}" disabled></label><label class="field"><span>Apresentação</span><textarea name="bio" maxlength="500">${escapeHtml(profile.bio)}</textarea></label><label class="field"><span>Série atendida</span><select name="level"><option ${profile.level === 'Fundamental II' ? 'selected' : ''}>Fundamental II</option><option ${profile.level === 'Ensino médio' ? 'selected' : ''}>Ensino médio</option></select></label><label class="field"><span>Preço por aula (R$)</span><input name="hourlyRate" type="number" min="20" max="500" value="${profile.hourly_rate}"></label><label class="field"><span>Disponibilidade</span><select name="availability" multiple size="3">${['Manhã', 'Tarde', 'Noite'].map((time) => `<option ${profile.availability.includes(time) ? 'selected' : ''}>${time}</option>`).join('')}</select><small>Use Ctrl para escolher mais de um horário.</small></label><button class="btn btn-green">Salvar perfil</button></form></div>` : '';
  const lessonList = lessons.length ? lessons.map((lesson) => `<article class="dash-item"><strong>${escapeHtml(lesson.subject)} · ${escapeHtml(lesson.learner_name || lesson.student_name)}</strong><small>${dateLabel(lesson.scheduled_at)} · ${lessonStatus(lesson)}</small><small>Responsável: ${escapeHtml(lesson.student_name)} (${escapeHtml(lesson.student_email)})</small><small>Pedido: ${escapeHtml(lesson.request_note || 'Sem observações.')}</small>${lesson.payment_status ? `<small>Pagamento: ${paymentStatus(lesson)}</small>` : ''}${lesson.meeting_url && ['accepted', 'completed'].includes(lesson.status) ? `<small><a href="${escapeHtml(lesson.meeting_url)}" target="_blank" rel="noopener">Abrir videochamada demonstrativa</a></small>` : ''}${lesson.progress_summary ? `<small>Resumo registrado: ${escapeHtml(lesson.progress_summary)}</small>` : ''}<div class="dash-actions">${lesson.status === 'pending' ? actionButton('accept', 'Aceitar pedido', lesson.id, 'btn-green') + actionButton('decline', 'Recusar', lesson.id) : ''}${lesson.status === 'accepted' ? actionButton('complete', 'Marcar aula concluída', lesson.id, 'btn-green') : ''}${lesson.status === 'completed' && !lesson.progress_summary ? actionButton('summary', 'Registrar resumo', lesson.id) : ''}</div></article>`).join('') : '<p>Nenhum pedido de aula ainda.</p>';
  return `${profileForm}<div class="dash-card"><h3>Pedidos e aulas</h3>${lessonList}</div><div class="notice">A videochamada e a movimentação de pagamento são demonstrativas e não devem ser usadas com alunos reais.</div>`;
}

function adminDashboard(data) {
  $('#dashRole').textContent = 'Área da curadoria';
  $('#dashTitle').textContent = 'Curadoria Reforça';
  $('#dashIntro').textContent = 'Aprove professores e acompanhe as denúncias recebidas.';
  const pending = data.pendingTeachers || [];
  const reports = data.reports || [];
  return `<div class="dashboard-grid"><div class="dash-card"><h3>Professores pendentes (${pending.length})</h3>${pending.length ? pending.map((teacher) => `<article class="dash-item"><strong>${escapeHtml(teacher.name)} · ${escapeHtml(teacher.subject)}</strong><small>${escapeHtml(teacher.email)} · R$ ${teacher.hourly_rate}/aula</small><small>${escapeHtml(teacher.bio)}</small><div class="dash-actions">${actionButton('approve', 'Aprovar perfil', teacher.id, 'btn-green')}${actionButton('suspend', 'Suspender', teacher.id)}</div></article>`).join('') : '<p>Não há cadastros pendentes.</p>'}</div><div class="dash-card"><h3>Denúncias (${reports.length})</h3>${reports.length ? reports.map((report) => `<article class="dash-item"><strong>${escapeHtml(report.teacher_name)} · ${report.status === 'open' ? 'Em análise' : 'Revisada'}</strong><small>Por ${escapeHtml(report.reporter_name)} · ${dateLabel(report.created_at)}</small><small>${escapeHtml(report.reason)}</small>${report.status === 'open' ? `<div class="dash-actions">${actionButton('review-report', 'Marcar revisada', report.id)}</div>` : ''}</article>`).join('') : '<p>Nenhuma denúncia.</p>'}</div></div><div class="notice">A conta de curadoria é fictícia e só existe para a demonstração local.</div>`;
}

async function openDashboard() {
  if (!user) return openAuth('login');
  try {
    const data = await api('/api/dashboard');
    $('#publicPage').hidden = true;
    $('#dashboardPage').hidden = false;
    $('#dashContent').innerHTML = user.role === 'teacher' ? teacherDashboard(data) : user.role === 'admin' ? adminDashboard(data) : studentDashboard(data);
    $('#backToSearch').onclick = showPublicPage;
    const profileForm = $('#profileForm');
    if (profileForm) profileForm.addEventListener('submit', saveProfile);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  } catch (error) { showToast(error.message); }
}

async function saveProfile(event) {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  try {
    await api('/api/profile', { method: 'PATCH', body: { bio: form.get('bio'), level: form.get('level'), hourlyRate: form.get('hourlyRate'), availability: form.getAll('availability') } });
    showToast('Perfil atualizado.'); await openDashboard();
  } catch (error) { showToast(error.message); }
}

async function handleDashboardAction(button) {
  const action = button.dataset.action;
  const id = button.dataset.id;
  try {
    if (['approve', 'suspend'].includes(action)) {
      await api(`/api/admin/teachers/${id}`, { method: 'PATCH', body: { status: action === 'approve' ? 'verified' : 'suspended' } });
      showToast(action === 'approve' ? 'Professor aprovado.' : 'Professor suspenso.');
    } else if (action === 'review-report') {
      await api(`/api/admin/reports/${id}`, { method: 'PATCH', body: {} }); showToast('Denúncia marcada como revisada.');
    } else if (action === 'summary') {
      const summary = prompt('Resumo curto da aula para o responsável:');
      if (summary === null) return;
      await api(`/api/lessons/${id}/summary`, { method: 'PATCH', body: { summary } }); showToast('Resumo salvo.');
    } else if (action === 'review') {
      const rating = Number(prompt('Que nota você dá para a aula? Digite de 1 a 5.', '5'));
      if (!rating) return;
      const comment = prompt('Comentário opcional sobre a aula:', '') ?? '';
      await api(`/api/lessons/${id}/review`, { method: 'POST', body: { rating, comment } }); showToast('Avaliação registrada.');
    } else {
      await api(`/api/lessons/${id}/action`, { method: 'PATCH', body: { action } });
      showToast(({ accept: 'Pedido aceito.', decline: 'Pedido recusado.', complete: 'Aula marcada como concluída.', cancel: 'Aula cancelada conforme a política de 12 horas.', hold_demo: 'Pagamento protegido simulado.' })[action] || 'Alteração salva.');
    }
    await openDashboard();
  } catch (error) { showToast(error.message); }
}

async function bookLesson() {
  if (!user) { openAuth('login'); showToast('Entre como aluno/responsável para pedir uma aula.'); return; }
  if (user.role !== 'student') { showToast('Apenas a conta de aluno/responsável pode solicitar aulas.'); return; }
  const teacher = teachers.find((item) => String(item.id) === String(selectedTeacher));
  if (!teacher) return;
  $('#modalTitle').textContent = `Aula de ${teacher.subject}`;
  $('#modalTeacher').textContent = `${teacher.name} · R$ ${teacher.hourly_rate}/aula. O pedido ficará visível na área do professor.`;
  const date = $('[name="lessonAt"]');
  const earliest = new Date(Date.now() + 60 * 60 * 1000);
  earliest.setMinutes(earliest.getMinutes() - earliest.getTimezoneOffset());
  date.min = earliest.toISOString().slice(0, 16);
  openModal('#bookingModal');
}

$('#bookingForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  try {
    await api('/api/lessons', { method: 'POST', body: { teacherId: Number(selectedTeacher), scheduledAt: new Date(form.get('lessonAt')).toISOString(), note: form.get('message') } });
    event.currentTarget.reset(); closeModal($('#bookingModal')); showToast('Pedido enviado ao professor.'); await openDashboard();
  } catch (error) { showToast(error.message); }
});

$('#teacherGrid').addEventListener('click', async (event) => {
  const book = event.target.closest('.book');
  if (book) { selectedTeacher = book.dataset.teacher; await bookLesson(); return; }
  const report = event.target.closest('.report');
  if (report) {
    if (!user) { openAuth('login'); showToast('Entre como aluno/responsável para denunciar um perfil.'); return; }
    if (user.role !== 'student') { showToast('A denúncia está disponível na conta de aluno/responsável.'); return; }
    const reason = prompt('Descreva o motivo da denúncia. O perfil será suspenso enquanto a curadoria analisa.');
    if (!reason) return;
    try { await api(`/api/teachers/${report.dataset.teacher}/report`, { method: 'POST', body: { reason } }); showToast('Perfil suspenso e denúncia enviada à curadoria.'); await loadTeachers(); }
    catch (error) { showToast(error.message); }
  }
});

$('#dashContent').addEventListener('click', (event) => {
  const button = event.target.closest('.dash-action');
  if (button) handleDashboardAction(button);
});

$('#searchForm').addEventListener('submit', (event) => { event.preventDefault(); loadTeachers(); $('#professores').scrollIntoView({ behavior: 'smooth' }); });
$('#filters').addEventListener('click', (event) => {
  const button = event.target.closest('[data-filter]'); if (!button) return;
  $$('.chip', $('#filters')).forEach((chip) => chip.classList.toggle('active', chip === button)); loadTeachers();
});
$('#clearBtn').addEventListener('click', () => {
  $('#searchInput').value = ''; $('#levelSelect').value = ''; $('#scheduleSelect').value = ''; $('#priceSelect').value = '';
  $$('.chip', $('#filters')).forEach((chip) => chip.classList.toggle('active', chip.dataset.filter === 'Todas')); loadTeachers();
});

$('#loginBtn').addEventListener('click', () => openAuth('login'));
$('#teachBtn').addEventListener('click', openTeacherSignup);
$('#dashboardBtn').addEventListener('click', openDashboard);
$('#backToSearch').addEventListener('click', showPublicPage);
$$('[data-close]').forEach((button) => button.addEventListener('click', () => closeModal(button.closest('.modal'))));
$$('.modal').forEach((modal) => modal.addEventListener('click', (event) => { if (event.target === modal) closeModal(modal); }));
document.addEventListener('keydown', (event) => { if (event.key === 'Escape') $$('.modal.open').forEach(closeModal); });
$('.brand').addEventListener('click', showPublicPage);

async function init() {
  try { const result = await api('/api/me'); setUser(result.user); }
  catch { setUser(null); }
  await loadTeachers();
}
init();
