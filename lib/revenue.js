// Cálculos financeiros demonstrativos da plataforma (taxa sobre aulas concluídas).
const money = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;

function monthKey(date) {
  const value = new Date(date);
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}`;
}

function buildMonthlyRevenue(lessons, rate) {
  const now = new Date();
  const months = [];
  for (let offset = 5; offset >= 0; offset -= 1) {
    const date = new Date(now.getFullYear(), now.getMonth() - offset, 1);
    const key = monthKey(date);
    const label = date.toLocaleString('pt-BR', { month: 'short' }).replace('.', '').toUpperCase();
    months.push({ key, label, lessons: 0, gross: 0, fee: 0, net: 0 });
  }
  for (const lesson of lessons) {
    if (lesson.status !== 'completed') continue;
    const bucket = months.find((item) => item.key === monthKey(lesson.scheduled_at));
    if (!bucket) continue;
    bucket.lessons += 1;
    bucket.gross = money(bucket.gross + lesson.price);
    bucket.fee = money(bucket.fee + lesson.price * rate);
    bucket.net = money(bucket.net + lesson.price * (1 - rate));
  }
  return months;
}

function summarizeRevenue(lessons, rate) {
  const completed = lessons.filter((lesson) => lesson.status === 'completed');
  const grossAll = money(completed.reduce((sum, lesson) => sum + lesson.price, 0));
  const currentMonth = monthKey(new Date());
  const grossMonth = money(
    completed.filter((lesson) => monthKey(lesson.scheduled_at) === currentMonth)
      .reduce((sum, lesson) => sum + lesson.price, 0)
  );
  const pendingGross = money(
    lessons.filter((lesson) => lesson.status === 'accepted').reduce((sum, lesson) => sum + lesson.price, 0)
  );
  const byTeacher = new Map();
  for (const lesson of completed) {
    byTeacher.set(lesson.teacher_name, (byTeacher.get(lesson.teacher_name) || 0) + lesson.price);
  }
  const topTeachers = [...byTeacher.entries()]
    .map(([name, gross]) => ({ name, gross: money(gross), fee: money(gross * rate) }))
    .sort((a, b) => b.gross - a.gross)
    .slice(0, 5);
  return {
    grossAll,
    feeAll: money(grossAll * rate),
    netAll: money(grossAll * (1 - rate)),
    grossMonth,
    feeMonth: money(grossMonth * rate),
    netMonth: money(grossMonth * (1 - rate)),
    pendingGross,
    topTeachers
  };
}

module.exports = { money, monthKey, buildMonthlyRevenue, summarizeRevenue };
