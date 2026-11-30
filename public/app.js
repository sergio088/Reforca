const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const escapeHtml = (value = '') => String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
let user = null;
let teachers = [];
let offers = [];
let selectedTeacher = null;
let selectedOffer = null;
let authMode = 'login';
let toastTimer;
let csrfToken = null;

async function getCsrfToken() {
  if (csrfToken) return csrfToken;
  const response = await fetch('/api/csrf', { credentials: 'same-origin' });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.csrfToken) throw new Error('Não foi possível iniciar a sessão segura. Recarregue a página.');
  csrfToken = result.csrfToken;
  return csrfToken;
}

async function api(url, options = {}) {
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
  const method = String(options.method || 'GET').toUpperCase();
  const isMutating = !['GET', 'HEAD', 'OPTIONS'].includes(method);
  if (isMutating) await getCsrfToken();
  const response = await fetch(url, {
    credentials: 'same-origin',
    headers: {
      ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
      ...(isMutating ? { 'X-CSRF-Token': csrfToken } : {}),
      ...(options.headers || {})
    },
    ...options,
    body: options.body && typeof options.body !== 'string' && !isFormData ? JSON.stringify(options.body) : options.body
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
function closeModal(element) {
  element.classList.remove('open');
  if (element.id === 'bookingModal') selectedOffer = null;
}

function initials(name = '') {
  return String(name).trim().split(/\s+/).slice(0, 2).map((part) => part[0] || '').join('').toUpperCase() || '✦';
}

function avatarHtml(id, name, hasAvatar, className, fallbackClass = className) {
  return hasAvatar
    ? `<img class="${className}" src="/api/profile/avatar/${id}" alt="Foto de ${escapeHtml(name)}" loading="lazy" decoding="async">`
    : `<div class="${fallbackClass}">${escapeHtml(initials(name))}</div>`;
}

function setUser(nextUser) {
  user = nextUser || null;
  $('#dashboardBtn').hidden = !user;
  $('#dashboardBtn').textContent = user ? (user.role === 'admin' ? 'Painel da curadoria' : 'Minha área') : 'Entrar';
  $('#loginBtn').hidden = Boolean(user);
  $('#teachBtn').hidden = user?.role === 'teacher' || user?.role === 'admin';
  $('.nav').hidden = user?.role === 'admin';
  $('#backToSearch').hidden = user?.role === 'admin';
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
  if (user?.role === 'admin') return;
  $('#publicPage').hidden = false;
  $('#dashboardPage').hidden = true;
  loadAll();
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
      <div class="teacher-head">${avatarHtml(teacher.id, teacher.name, teacher.has_avatar, 'photo', 'photo')}
      <div><h3>${escapeHtml(teacher.name)}</h3><div class="subject">${escapeHtml(teacher.subject)} · ${escapeHtml(teacher.level)} · <span style="color:var(--green)">✓ Verificado</span></div>${teacher.headline ? `<div class="subject" style="margin-top:4px">${escapeHtml(teacher.headline)}</div>` : ''}</div>
      <div class="rating"><span>★</span> ${teacher.rating ? Number(teacher.rating).toFixed(1).replace('.', ',') : 'Novo'}</div></div>
      <p class="bio">${escapeHtml(teacher.bio || 'Professor disponível para aulas online.')}</p>
      <div class="tags"><span class="tag">${teacher.review_count} avaliações</span>${teacher.city ? `<span class="tag">${escapeHtml(teacher.city)}</span>` : ''}${teacher.experience_years ? `<span class="tag">${teacher.experience_years} anos</span>` : ''}${(teacher.tags || []).slice(0, 3).map((tag) => `<span class="tag">${escapeHtml(tag)}</span>`).join('')}${(teacher.availability || []).map((time) => `<span class="tag">${escapeHtml(time)}</span>`).join('')}</div>
      <div class="card-bottom"><div class="price"><strong>R$ ${teacher.hourly_rate}</strong> <small>/ aula</small></div><button class="btn btn-green book" data-teacher="${teacher.id}">Pedir aula</button></div>
      <div style="display:flex;gap:12px;align-items:center;margin-top:12px"><button class="link view-profile" data-teacher="${teacher.id}">Ver perfil completo</button><button class="link report" data-teacher="${teacher.id}">Denunciar perfil</button></div>
    </article>`).join('') : '<div class="empty">Nenhum professor encontrado para estes filtros.</div>';
}

function searchParams() {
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
  return params;
}

async function loadTeachers() {
  try { const result = await api(`/api/teachers?${searchParams()}`); renderTeachers(result.teachers); }
  catch (error) { $('#teacherGrid').innerHTML = `<div class="empty">${escapeHtml(error.message)}. Confira se o servidor e o Neon estão conectados.</div>`; }
}

function renderOffers(list) {
  offers = list;
  $('#offerGrid').innerHTML = list.length ? list.map((offer) => `
    <article class="offer-card">
      <h3>${escapeHtml(offer.title)}</h3>
      <div class="when">${dateLabel(offer.starts_at)} · ${offer.duration_min} min</div>
      <div class="teacher-line">${avatarHtml(offer.teacher_id, offer.teacher_name, offer.has_avatar, 'photo', 'photo')}<span>${escapeHtml(offer.teacher_name)} · ${escapeHtml(offer.subject)} · ${escapeHtml(offer.level)}</span></div>
      <p>${escapeHtml(offer.description || 'Aula disponível para pedido.')}</p>
      <div class="card-bottom"><div class="price"><strong>R$ ${offer.price}</strong> <small>/ aula</small></div><button class="btn btn-green book-offer" data-offer="${offer.id}" data-teacher="${offer.teacher_id}">Pedir esta aula</button></div>
    </article>`).join('') : '<div class="empty">Nenhuma aula anunciada com estes filtros. Você pode pedir uma aula diretamente no perfil de um professor.</div>';
}

async function loadOffers() {
  try { const result = await api(`/api/offers?${searchParams()}`); renderOffers(result.offers); }
  catch (error) { $('#offerGrid').innerHTML = `<div class="empty">${escapeHtml(error.message)}.</div>`; }
}

async function loadAll() { await Promise.all([loadTeachers(), loadOffers()]); }

async function openTeacherProfile(id) {
  try {
    const { teacher } = await api(`/api/teachers/${id}`);
    $('#profileModalTitle').textContent = teacher.name;
    const reviews = teacher.reviews.length
      ? teacher.reviews.map((review) => `<div class="review-item"><strong>${review.rating}/5</strong> ${review.rating ? '★'.repeat(review.rating) : ''}<small style="color:var(--muted);margin-left:8px">${dateLabel(review.created_at)}</small>${review.comment ? `<p style="margin:5px 0 0">${escapeHtml(review.comment)}</p>` : ''}</div>`).join('')
      : '<p style="color:var(--muted)">Ainda não há avaliações publicadas.</p>';
    $('#profileContent').innerHTML = `
      <div class="profile-head">${avatarHtml(teacher.id, teacher.name, teacher.has_avatar, 'avatar-preview', 'avatar-fallback')}
        <div><strong style="font-size:18px">${escapeHtml(teacher.name)}</strong><div style="color:var(--muted)">${escapeHtml(teacher.subject)} · ${escapeHtml(teacher.level)}</div><div style="color:var(--green);font-weight:700">✓ Perfil verificado</div></div></div>
      ${teacher.headline ? `<p style="font-weight:700">${escapeHtml(teacher.headline)}</p>` : ''}
      <p>${escapeHtml(teacher.about || teacher.bio || 'Professor disponível para aulas online.')}</p>
      <div class="tags">${teacher.city ? `<span class="tag">${escapeHtml(teacher.city)}</span>` : ''}${teacher.experience_years ? `<span class="tag">${teacher.experience_years} anos de experiência</span>` : ''}${(teacher.tags || []).map((tag) => `<span class="tag">${escapeHtml(tag)}</span>`).join('')}${(teacher.availability || []).map((time) => `<span class="tag">${escapeHtml(time)}</span>`).join('')}</div>
      <p><strong>R$ ${teacher.hourly_rate}</strong> por aula · <span>★</span> ${teacher.rating ? Number(teacher.rating).toFixed(1).replace('.', ',') : 'Novo'} (${teacher.review_count} avaliações)</p>
      ${teacher.video_intro_url ? `<p><a href="${escapeHtml(teacher.video_intro_url)}" target="_blank" rel="noopener">Assistir vídeo de apresentação</a></p>` : ''}
      <h3 style="font:700 16px Manrope;margin-top:18px">Avaliações</h3>${reviews}
      <button class="btn btn-green profile-book" data-teacher="${teacher.id}" style="margin-top:16px">Pedir aula com ${escapeHtml(teacher.name.split(' ')[0])}</button>`;
    const bookButton = $('.profile-book', $('#profileContent'));
    if (bookButton) bookButton.addEventListener('click', () => {
      selectedOffer = null;
      selectedTeacher = teacher.id;
      if (!teachers.some((item) => String(item.id) === String(teacher.id))) {
        teachers.push({ id: teacher.id, name: teacher.name, subject: teacher.subject, hourly_rate: teacher.hourly_rate });
      }
      closeModal($('#profileModal'));
      bookLesson();
    });
    openModal('#profileModal');
  } catch (error) { showToast(error.message); }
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
  const pendingNotice = profile?.status === 'pending'
    ? '<div class="notice" style="margin-bottom:16px"><strong>Perfil aguardando aprovação.</strong> A curadoria revisa novos cadastros e libera o perfil para a busca. Você receberá a confirmação ao entrar novamente na sua área.</div>'
    : '';
  const profileForm = profile ? `<div class="dash-card"><h3>Meu perfil público</h3>
    <div class="profile-head">${avatarHtml(data.user.id, data.user.name, data.user.has_avatar, 'avatar-preview', 'avatar-fallback')}<div><strong>${escapeHtml(data.user.name)}</strong><div style="color:var(--muted)">Foto e dados exibidos para quem buscar aulas</div></div></div>
    <form id="profileForm">
      <label class="field"><span>Foto de perfil (JPG, PNG ou WebP — até 2 MB)</span><input type="file" name="avatar" accept="image/jpeg,image/png,image/webp"></label>
      ${data.user.has_avatar ? '<label class="field" style="margin-top:-6px"><span><input type="checkbox" name="removeAvatar" value="1"> Remover foto atual</span></label>' : ''}
      <label class="field"><span>Matéria</span><input value="${escapeHtml(profile.subject)}" disabled></label>
      <label class="field"><span>Título do perfil</span><input name="headline" maxlength="120" value="${escapeHtml(profile.headline || '')}" placeholder="Ex.: Equações sem medo"></label>
      <label class="field"><span>Resumo curto (aparece no card)</span><textarea name="bio" maxlength="500">${escapeHtml(profile.bio)}</textarea></label>
      <label class="field"><span>Sobre mim (aparece no perfil completo)</span><textarea name="about" maxlength="2000">${escapeHtml(profile.about || '')}</textarea></label>
      <label class="field"><span>Cidade</span><input name="city" maxlength="80" value="${escapeHtml(profile.city || '')}"></label>
      <label class="field"><span>Anos de experiência</span><input name="experienceYears" type="number" min="0" max="60" value="${profile.experience_years ?? ''}"></label>
      <label class="field"><span>Especialidades (separadas por vírgula)</span><input name="tags" maxlength="300" value="${escapeHtml((profile.tags || []).join(', '))}" placeholder="Álgebra, Geometria"></label>
      <label class="field"><span>Link de vídeo de apresentação (HTTPS, opcional)</span><input name="videoIntroUrl" type="url" maxlength="500" value="${escapeHtml(profile.video_intro_url || '')}"></label>
      <label class="field"><span>Série atendida</span><select name="level"><option ${profile.level === 'Fundamental II' ? 'selected' : ''}>Fundamental II</option><option ${profile.level === 'Ensino médio' ? 'selected' : ''}>Ensino médio</option></select></label>
      <label class="field"><span>Preço por aula (R$)</span><input name="hourlyRate" type="number" min="20" max="500" value="${profile.hourly_rate}"></label>
      <div class="field"><span>Disponibilidade</span>${['Manhã', 'Tarde', 'Noite'].map((time) => `<label style="display:inline-flex;gap:6px;align-items:center;margin-right:14px"><input type="checkbox" name="availability" value="${time}" ${(profile.availability || []).includes(time) ? 'checked' : ''}> ${time}</label>`).join('')}</div>
      <button class="btn btn-green">Salvar perfil</button>
    </form></div>` : '';
  const ownOffers = data.offers || [];
  const canPost = profile?.status === 'verified';
  const offerSection = `<div class="dash-card"><h3>Meus anúncios de aula</h3>${canPost ? `<form id="offerForm"><label class="field"><span>Título do anúncio</span><input name="title" required minlength="5" maxlength="120" placeholder="Ex.: Revisão de funções"></label><label class="field"><span>Data e horário</span><input name="startsAt" type="datetime-local" required></label><label class="field"><span>Duração (minutos)</span><select name="durationMin"><option>30</option><option selected>50</option><option>60</option><option>90</option></select></label><label class="field"><span>Preço (R$)</span><input name="price" type="number" min="20" max="500" value="${profile.hourly_rate}"></label><label class="field"><span>Série</span><select name="level"><option>Fundamental II</option><option>Ensino médio</option></select></label><label class="field"><span>Descrição</span><textarea name="description" maxlength="1000"></textarea></label><button class="btn btn-green">Publicar anúncio</button></form>` : '<div class="notice">Seu perfil precisa ser aprovado pela curadoria antes de publicar aulas.</div>'}<div style="margin-top:16px">${ownOffers.length ? ownOffers.map((offer) => `<article class="dash-item"><strong>${escapeHtml(offer.title)}</strong><small>${dateLabel(offer.starts_at)} · ${offer.duration_min} min · R$ ${offer.price} · ${offer.status === 'open' ? 'Ativo na busca' : 'Fechado'}</small><small>${escapeHtml(offer.description || '')}</small><div class="dash-actions">${offer.status === 'open' ? actionButton('close-offer', 'Fechar anúncio', offer.id) : actionButton('reopen-offer', 'Reabrir anúncio', offer.id)}${actionButton('delete-offer', 'Excluir', offer.id)}</div></article>`).join('') : '<p>Você ainda não publicou aulas.</p>'}</div></div>`;
  const lessonList = lessons.length ? lessons.map((lesson) => `<article class="dash-item"><strong>${escapeHtml(lesson.subject)} · ${escapeHtml(lesson.learner_name || lesson.student_name)}</strong><small>${dateLabel(lesson.scheduled_at)} · ${lessonStatus(lesson)}</small><small>Responsável: ${escapeHtml(lesson.student_name)} (${escapeHtml(lesson.student_email)})</small><small>Pedido: ${escapeHtml(lesson.request_note || 'Sem observações.')}</small>${lesson.payment_status ? `<small>Pagamento: ${paymentStatus(lesson)}</small>` : ''}${lesson.meeting_url && ['accepted', 'completed'].includes(lesson.status) ? `<small><a href="${escapeHtml(lesson.meeting_url)}" target="_blank" rel="noopener">Abrir videochamada demonstrativa</a></small>` : ''}${lesson.progress_summary ? `<small>Resumo registrado: ${escapeHtml(lesson.progress_summary)}</small>` : ''}<div class="dash-actions">${lesson.status === 'pending' ? actionButton('accept', 'Aceitar pedido', lesson.id, 'btn-green') + actionButton('decline', 'Recusar', lesson.id) : ''}${lesson.status === 'accepted' ? actionButton('complete', 'Marcar aula concluída', lesson.id, 'btn-green') : ''}${lesson.status === 'completed' && !lesson.progress_summary ? actionButton('summary', 'Registrar resumo', lesson.id) : ''}</div></article>`).join('') : '<p>Nenhum pedido de aula ainda.</p>';
  return `${pendingNotice}${profileForm}${offerSection}<div class="dash-card"><h3>Pedidos e aulas</h3>${lessonList}</div><div class="notice">Anúncios publicados aparecem na busca dos alunos. A videochamada e a movimentação de pagamento são demonstrativas e não devem ser usadas com alunos reais.</div>`;
}

const adminTabs = [
  ['overview', 'Visão geral'],
  ['teachers', 'Professores'],
  ['reports', 'Denúncias'],
  ['accounts', 'Contas'],
  ['finance', 'Financeiro']
];
let adminTab = 'overview';
let adminRoleFilter = '';

const brl = (value) => Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const percent = (value) => `${Math.round(Number(value || 0) * 100)}%`;
const dateShort = (value) => new Date(value).toLocaleDateString('pt-BR');

function metricCard(label, value, hint = '') {
  return `<div class="metric"><small>${escapeHtml(label)}</small><strong>${value}</strong><span>${escapeHtml(hint)}</span></div>`;
}

function roleBadge(role) {
  const cls = role === 'admin' ? '' : role === 'teacher' ? 'warn' : 'bad';
  return `<span class="badge ${cls}">${escapeHtml(({ student: 'Aluno/responsável', teacher: 'Professor', admin: 'Curadoria' })[role] || role)}</span>`;
}

function adminChart(monthly) {
  const max = Math.max(1, ...monthly.map((item) => item.net));
  return `<div class="chart">${monthly.map((item) => `
    <div class="chart-col"><strong style="font-size:11px">${brl(item.net)}</strong><div class="chart-bar" style="height:${Math.max(4, Math.round((item.net / max) * 80))}px"></div><span>${escapeHtml(item.label)}</span><span>${item.lessons} aulas</span></div>`).join('')}</div>`;
}

function adminOverview(data) {
  const o = data.overview || {};
  const revenue = o.revenue || {};
  const users = o.users || {};
  const teachers = o.teachers || {};
  const reports = o.reports || {};
  const lessons = o.lessons || {};
  return `<div class="metric-grid">
    ${metricCard('Usuários', users.total || 0, `${users.new_this_month || 0} novos este mês`)}
    ${metricCard('Professores ativos', teachers.verified || 0, `${teachers.pending || 0} aguardando aprovação`)}
    ${metricCard('Aulas concluídas', lessons.completed || 0, `${lessons.active || 0} em andamento`)}
    ${metricCard('Ganho da plataforma', brl(revenue.feeMonth), 'neste mês')}
    ${metricCard('Denúncias abertas', reports.open || 0, `${reports.reviewed || 0} revisadas`)}
    ${metricCard('Anúncios ativos', o.offers?.open || 0, `${o.offers?.total || 0} no total`)}
  </div>
  <div class="dashboard-grid" style="margin-top:16px">
    <div class="dash-card"><h3>Receita líquida da plataforma (6 meses)</h3>${adminChart(o.monthly || [])}
      <p style="font-size:12px;color:var(--muted)">Taxa de ${percent(o.rate)} sobre aulas concluídas. Geral: ${brl(revenue.feeAll)} de taxa sobre ${brl(revenue.grossAll)} em aulas.</p></div>
    <div class="dash-card"><h3>Atalhos</h3><div style="display:grid;gap:8px">
      <button class="btn btn-outline admin-tab" data-admin-tab="teachers">Revisar professores pendentes (${teachers.pending || 0})</button>
      <button class="btn btn-outline admin-tab" data-admin-tab="reports">Ver denúncias abertas (${reports.open || 0})</button>
      <button class="btn btn-outline admin-tab" data-admin-tab="accounts">Administrar contas (${users.total || 0})</button>
      <button class="btn btn-green admin-tab" data-admin-tab="finance">Abrir painel financeiro</button>
    </div></div>
  </div>`;
}

function adminTeachers(data) {
  const all = data.accounts || [];
  const teachers = all.filter((account) => account.role === 'teacher');
  const pending = data.pendingTeachers || [];
  return `<div class="dash-card"><h3>Professores pendentes (${pending.length})</h3>${pending.length ? pending.map((teacher) => `<article class="dash-item"><strong>${escapeHtml(teacher.name)} · ${escapeHtml(teacher.subject)}</strong><small>${escapeHtml(teacher.email)} · ${brl(teacher.hourly_rate)}/aula</small><small>${escapeHtml(teacher.bio)}</small><div class="dash-actions">${actionButton('approve', 'Aprovar perfil', teacher.id, 'btn-green')}${actionButton('suspend', 'Suspender', teacher.id)}</div></article>`).join('') : '<p>Não há cadastros pendentes.</p>'}</div>
  <div class="dash-card"><h3>Todos os professores (${teachers.length})</h3><table class="admin-table"><thead><tr><th>Professor</th><th>E-mail</th><th>Matéria</th><th>Status</th><th>Aulas</th><th>Ações</th></tr></thead><tbody>${teachers.map((teacher) => `<tr><td>${escapeHtml(teacher.name)}</td><td>${escapeHtml(teacher.email)}</td><td>${escapeHtml(teacher.subject || '—')}</td><td>${escapeHtml(({ pending: 'Pendente', verified: 'Verificado', suspended: 'Suspenso' })[teacher.teacher_status] || '—')}</td><td>${teacher.lessons_as_teacher}</td><td><div class="dash-actions">${teacher.teacher_status !== 'verified' ? actionButton('approve', 'Aprovar', teacher.id, 'btn-green') : ''}${teacher.teacher_status !== 'suspended' ? actionButton('suspend', 'Suspender', teacher.id) : ''}</div></td></tr>`).join('') || '<tr><td colspan="6">Nenhum professor cadastrado.</td></tr>'}</tbody></table></div>`;
}

function adminReports(data) {
  const reports = data.reports || [];
  return `<div class="dash-card"><h3>Denúncias (${reports.length})</h3>${reports.length ? reports.map((report) => `<article class="dash-item"><strong>${escapeHtml(report.teacher_name)} · ${report.status === 'open' ? '<span class="badge warn">Em análise</span>' : '<span class="badge">Revisada</span>'}</strong><small>Por ${escapeHtml(report.reporter_name)} · ${dateLabel(report.created_at)}</small><small>${escapeHtml(report.reason)}</small>${report.status === 'open' ? `<div class="dash-actions">${actionButton('review-report', 'Marcar revisada', report.id, 'btn-green')}${actionButton('suspend', 'Suspender professor', report.teacher_id)}</div>` : ''}</article>`).join('') : '<p>Nenhuma denúncia.</p>'}</div>`;
}

function adminAccounts(data) {
  const users = data.accounts || [];
  return `<div class="dash-card"><h3>Contas (${users.length})</h3>
    <label class="field"><span>Filtrar por classe</span><select id="accountRoleFilter"><option value="">Todas</option>${['student', 'teacher', 'admin'].map((role) => `<option value="${role}" ${adminRoleFilter === role ? 'selected' : ''}>${({ student: 'Aluno/responsável', teacher: 'Professor', admin: 'Curadoria' })[role]}</option>`).join('')}</select></label>
    <table class="admin-table"><thead><tr><th>Nome</th><th>E-mail</th><th>Classe</th><th>Situação</th><th>Aulas</th><th>Desde</th><th>Alterar classe</th></tr></thead><tbody>${users.map((account) => `<tr>
      <td>${escapeHtml(account.name)}${account.student_name ? `<br><small>${escapeHtml(account.student_name)}</small>` : ''}</td>
      <td>${escapeHtml(account.email)}</td><td>${roleBadge(account.role)}</td>
      <td>${account.teacher_status ? escapeHtml(({ pending: 'Pendente', verified: 'Verificado', suspended: 'Suspenso' })[account.teacher_status] || account.teacher_status) : '—'}</td>
      <td>${account.lessons_as_teacher} prof. / ${account.lessons_as_student} aluno</td>
      <td>${dateShort(account.created_at)}</td>
      <td>${account.role === 'admin' ? '<small>Somente via banco</small>' : `<form class="role-form" data-role-form="${account.id}"><select name="role"><option value="student" ${account.role === 'student' ? 'selected' : ''}>Aluno</option><option value="teacher" ${account.role === 'teacher' ? 'selected' : ''}>Professor</option></select><button class="btn btn-outline">Salvar</button></form>`}</td>
    </tr>`).join('') || '<tr><td colspan="7">Nenhuma conta encontrada.</td></tr>'}</tbody></table>
    <div class="notice" style="margin-top:14px">Contas de curadoria não aparecem aqui para alteração: são criadas somente por <code>ADMIN_EMAIL</code> no .env ou por <code>npm run create:admin</code>.</div>
  </div>`;
}

function adminFinance(data) {
  const o = data.overview || {};
  const revenue = o.revenue || {};
  return `<div class="metric-grid">
    ${metricCard('Bruto · mês', brl(revenue.grossMonth), `${o.lessons?.this_month || 0} aulas no mês`)}
    ${metricCard('Taxa · mês', brl(revenue.feeMonth), percent(o.rate))}
    ${metricCard('Líquido · mês', brl(revenue.netMonth), 'repasse aos professores')}
    ${metricCard('Previsto (confirmadas)', brl(revenue.pendingGross), 'ainda não concluídas')}
    ${metricCard('Bruto · geral', brl(revenue.grossAll), `${o.lessons?.completed || 0} aulas concluídas`)}
    ${metricCard('Ganho · geral', brl(revenue.feeAll), 'desde o início')}
  </div>
  <div class="dash-card" style="margin-top:16px"><h3>Evolução mensal</h3>${adminChart(o.monthly || [])}</div>
  <div class="dashboard-grid" style="margin-top:16px">
    <div class="dash-card"><h3>Últimas aulas</h3><table class="admin-table"><thead><tr><th>Data</th><th>Professor</th><th>Aluno</th><th>Valor</th><th>Taxa</th><th>Status</th></tr></thead><tbody>${(o.recentLessons || []).map((lesson) => `<tr><td>${dateShort(lesson.scheduled_at)}</td><td>${escapeHtml(lesson.teacher_name)}</td><td>${escapeHtml(lesson.student_name)}</td><td>${brl(lesson.price)}</td><td>${brl(lesson.price * (o.rate || 0))}</td><td>${escapeHtml(lessonStatus(lesson))}</td></tr>`).join('') || '<tr><td colspan="6">Nenhuma aula registrada.</td></tr>'}</tbody></table></div>
    <div class="dash-card"><h3>Maiores professores por faturamento</h3>${(o.topTeachers || []).length ? (o.topTeachers || []).map((teacher, index) => `<article class="dash-item"><strong>${index + 1}. ${escapeHtml(teacher.name)}</strong><small>Bruto ${brl(teacher.gross)} · taxa ${brl(teacher.fee)}</small></article>`).join('') : '<p>Ainda não há aulas concluídas.</p>'}
    <div class="notice" style="margin-top:12px">Valores simulados para demonstração. A taxa é configurável por <code>PLATFORM_FEE_RATE</code> no .env (padrão 15%).</div></div>
  </div>`;
}

function adminDashboard(data) {
  $('#dashRole').textContent = 'Painel da curadoria';
  $('#dashTitle').textContent = `Olá, ${data.user.name}!`;
  $('#dashIntro').textContent = 'Gestão de professores, denúncias, contas e receita da plataforma.';
  const active = adminTabs.find(([id]) => id === adminTab)?.[1] || 'Visão geral';
  const content = adminTab === 'teachers' ? adminTeachers(data)
    : adminTab === 'reports' ? adminReports(data)
    : adminTab === 'accounts' ? adminAccounts(data)
    : adminTab === 'finance' ? adminFinance(data)
    : adminOverview(data);
  return `<div class="admin-tabs">${adminTabs.map(([id, label]) => `<button class="btn btn-outline admin-tab ${adminTab === id ? 'active' : ''}" data-admin-tab="${id}">${label}</button>`).join('')}</div>
    <div class="admin-current">${escapeHtml(active)}</div><div id="adminTabContent">${content}</div>`;
}

function wrapAdminTables(root) {
  $$('.admin-table', root).forEach((table) => {
    if (table.parentElement?.classList.contains('table-scroll')) return;
    const wrapper = document.createElement('div');
    wrapper.className = 'table-scroll';
    table.parentNode.insertBefore(wrapper, table);
    wrapper.appendChild(table);
  });
}

async function openDashboard() {
  if (!user) return openAuth('login');
  try {
    const data = await api('/api/dashboard');
    if (user.role === 'admin') {
      const query = adminRoleFilter ? `?role=${encodeURIComponent(adminRoleFilter)}` : '';
      const [overview, accounts] = await Promise.all([api('/api/admin/overview'), api(`/api/admin/users${query}`)]);
      data.overview = overview;
      data.accounts = accounts.users;
    }
    $('#publicPage').hidden = true;
    $('#dashboardPage').hidden = false;
    $('#dashContent').innerHTML = user.role === 'teacher' ? teacherDashboard(data) : user.role === 'admin' ? adminDashboard(data) : studentDashboard(data);
    wrapAdminTables($('#dashContent'));
    $('#backToSearch').onclick = showPublicPage;
    const profileForm = $('#profileForm');
    if (profileForm) profileForm.addEventListener('submit', saveProfile);
    const offerForm = $('#offerForm');
    if (offerForm) {
      offerForm.addEventListener('submit', createOffer);
      const offerDate = $('[name="startsAt"]', offerForm);
      const earliest = new Date(Date.now() + 60 * 60 * 1000);
      earliest.setMinutes(earliest.getMinutes() - earliest.getTimezoneOffset());
      offerDate.min = earliest.toISOString().slice(0, 16);
    }
    const roleFilter = $('#accountRoleFilter');
    if (roleFilter) roleFilter.addEventListener('change', () => { adminRoleFilter = roleFilter.value; openDashboard(); });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  } catch (error) { showToast(error.message); }
}

async function saveProfile(event) {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  const payload = {
    bio: form.get('bio'),
    about: form.get('about'),
    headline: form.get('headline'),
    city: form.get('city'),
    experienceYears: form.get('experienceYears'),
    tags: String(form.get('tags') || '').split(','),
    videoIntroUrl: form.get('videoIntroUrl'),
    hourlyRate: form.get('hourlyRate'),
    level: form.get('level'),
    availability: form.getAll('availability')
  };
  try {
    await api('/api/profile', { method: 'PATCH', body: payload });
    const avatar = form.get('avatar');
    if (avatar && avatar.size) {
      const upload = new FormData();
      upload.append('avatar', avatar);
      await api('/api/profile/avatar', { method: 'POST', body: upload });
    } else if (form.get('removeAvatar') === '1') {
      await api('/api/profile/avatar', { method: 'DELETE' });
    }
    showToast('Perfil atualizado.');
    await openDashboard();
  } catch (error) { showToast(error.message); }
}

async function createOffer(event) {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(event.currentTarget).entries());
  try {
    await api('/api/offers', { method: 'POST', body: { ...data, startsAt: new Date(data.startsAt).toISOString(), price: Number(data.price), durationMin: Number(data.durationMin) } });
    showToast('Anúncio publicado. Já aparece na busca dos alunos.');
    await openDashboard();
  } catch (error) { showToast(error.message); }
}

async function changeUserRole(form) {
  const id = form.dataset.roleForm;
  const role = $('[name="role"]', form).value;
  try {
    await api(`/api/admin/users/${id}/role`, { method: 'PATCH', body: { role } });
    showToast('Classe da conta atualizada.');
    await openDashboard();
  } catch (error) { showToast(error.message); }
}

async function handleDashboardAction(button) {
  const action = button.dataset.action;
  const id = button.dataset.id;
  try {
    if (['close-offer', 'reopen-offer'].includes(action)) {
      await api(`/api/offers/${id}`, { method: 'PATCH', body: { status: action === 'close-offer' ? 'closed' : 'open' } });
      showToast(action === 'close-offer' ? 'Anúncio fechado. Ele saiu da busca.' : 'Anúncio reaberto na busca.');
    } else if (action === 'delete-offer') {
      await api(`/api/offers/${id}`, { method: 'DELETE' });
      showToast('Anúncio excluído.');
    } else if (['approve', 'suspend'].includes(action)) {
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
  $('#modalTitle').textContent = selectedOffer ? selectedOffer.title : `Aula de ${teacher.subject}`;
  $('#modalTeacher').textContent = selectedOffer
    ? `${teacher.name} · ${selectedOffer.title} · R$ ${selectedOffer.price}/aula · ${selectedOffer.duration_min} min. Você pode ajustar o horário antes de enviar.`
    : `${teacher.name} · R$ ${teacher.hourly_rate}/aula. O pedido ficará visível na área do professor.`;
  const date = $('[name="lessonAt"]');
  const message = $('[name="message"]');
  const earliest = new Date(Date.now() + 60 * 60 * 1000);
  earliest.setMinutes(earliest.getMinutes() - earliest.getTimezoneOffset());
  date.min = earliest.toISOString().slice(0, 16);
  if (selectedOffer) {
    const offerDate = new Date(selectedOffer.starts_at);
    offerDate.setMinutes(offerDate.getMinutes() - offerDate.getTimezoneOffset());
    date.value = offerDate.toISOString().slice(0, 16);
    message.value = `Anúncio: ${selectedOffer.title}. ${selectedOffer.description || ''}`.trim();
  } else {
    date.value = '';
    message.value = '';
  }
  openModal('#bookingModal');
}

$('#bookingForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  try {
    await api('/api/lessons', { method: 'POST', body: { teacherId: Number(selectedTeacher), offerId: selectedOffer?.id || null, scheduledAt: new Date(form.get('lessonAt')).toISOString(), note: form.get('message') } });
    event.currentTarget.reset(); selectedOffer = null; closeModal($('#bookingModal')); showToast('Pedido enviado ao professor.'); await openDashboard();
  } catch (error) { showToast(error.message); }
});

$('#teacherGrid').addEventListener('click', async (event) => {
  const book = event.target.closest('.book');
  if (book) { selectedOffer = null; selectedTeacher = book.dataset.teacher; await bookLesson(); return; }
  const viewProfile = event.target.closest('.view-profile');
  if (viewProfile) { await openTeacherProfile(viewProfile.dataset.teacher); return; }
  const report = event.target.closest('.report');
  if (report) {
    if (!user) { openAuth('login'); showToast('Entre como aluno/responsável para denunciar um perfil.'); return; }
    if (user.role !== 'student') { showToast('A denúncia está disponível na conta de aluno/responsável.'); return; }
    const reason = prompt('Descreva o motivo da denúncia. O perfil será suspenso enquanto a curadoria analisa.');
    if (!reason) return;
    try { await api(`/api/teachers/${report.dataset.teacher}/report`, { method: 'POST', body: { reason } }); showToast('Perfil suspenso e denúncia enviada à curadoria.'); await loadAll(); }
    catch (error) { showToast(error.message); }
  }
});

$('#offerGrid').addEventListener('click', async (event) => {
  const button = event.target.closest('.book-offer');
  if (!button) return;
  selectedOffer = offers.find((offer) => String(offer.id) === String(button.dataset.offer)) || null;
  selectedTeacher = button.dataset.teacher;
  if (!selectedOffer) {
    const teacher = teachers.find((item) => String(item.id) === String(selectedTeacher));
    if (teacher) selectedOffer = { id: button.dataset.offer, title: teacher.subject, price: teacher.hourly_rate, duration_min: 50, description: '', starts_at: new Date(Date.now() + 86400000).toISOString() };
  }
  await bookLesson();
});

$('#dashContent').addEventListener('click', (event) => {
  const tab = event.target.closest('[data-admin-tab]');
  if (tab) { adminTab = tab.dataset.adminTab; openDashboard(); return; }
  const button = event.target.closest('.dash-action');
  if (button) handleDashboardAction(button);
});

$('#dashContent').addEventListener('submit', (event) => {
  const form = event.target.closest('[data-role-form]');
  if (form) { event.preventDefault(); changeUserRole(form); }
});

$('#searchForm').addEventListener('submit', (event) => { event.preventDefault(); loadAll(); $('#professores').scrollIntoView({ behavior: 'smooth' }); });
$('#filters').addEventListener('click', (event) => {
  const button = event.target.closest('[data-filter]'); if (!button) return;
  $$('.chip', $('#filters')).forEach((chip) => chip.classList.toggle('active', chip === button)); loadAll();
});
$('#clearBtn').addEventListener('click', () => {
  $('#searchInput').value = ''; $('#levelSelect').value = ''; $('#scheduleSelect').value = ''; $('#priceSelect').value = '';
  $$('.chip', $('#filters')).forEach((chip) => chip.classList.toggle('active', chip.dataset.filter === 'Todas')); loadAll();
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
  try { await getCsrfToken(); } catch { /* a chamada abaixo também tenta novamente se precisar */ }
  try { const result = await api('/api/me'); setUser(result.user); }
  catch { setUser(null); }
  await loadAll();
  if (user?.role === 'admin') await openDashboard();
}
init();
