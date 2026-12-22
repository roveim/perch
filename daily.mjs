import { dateKey, dates, excluded, summarize } from './clock.mjs';
import { reportScope } from './report.mjs';

const minute = 60000;
const typical = values => {
  const sorted = [...values].sort((a,b) => a-b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};
const label = s => [...String(s).replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/gu, '').trim()].slice(0, 24).join('');

// Called only inside the worker's serialized stats queue. A persistent local
// date (not a timestamp or site) survives worker restarts and concurrent tabs.
// Claim the first open even if there is no eligible observation.
export async function firstDailyOpen(local, now, openedAt = now) {
  if (!sameLocalDay(openedAt,now)) return false;
  const key = dateKey(now);
  const { perchDailyDate } = await local.get('perchDailyDate');
  if (perchDailyDate === key) return false;
  await local.set({ perchDailyDate: key });
  return true;
}

export function sameLocalDay(openedAt,now) {
  return Number.isFinite(+openedAt) && dateKey(openedAt) === dateKey(now);
}
export function nextLocalDay(now) {
  const next = new Date(now);
  next.setDate(next.getDate()+1);
  next.setHours(0,0,0,0);
  return +next;
}
export function weekStart(now) {
  const day = new Date(now);
  day.setDate(day.getDate() - (day.getDay() + 6) % 7);
  return dateKey(day);
}
export const weeklyReportURL = () => './activity.html?period=last';

// Last Monday to Sunday, for the first open of a week. Weeks are compared only
// when both were recorded on a similar number of days.
export function weeklySummary({now, data, settings}, resolve, hidden = []) {
  if (!settings?.enabled || !settings.since || !data) return null;
  const past = dates(now, 32).filter(k => k < weekStart(now));
  const week = past.slice(-7), before = past.slice(-14, -7);
  if (settings.since > week[0]) return null;
  const scoped = reportScope(data, settings.blocked);
  const observed = keys => keys.filter(k => Object.keys(scoped[k] || {}).length).length;
  const {ms, sites} = summarize(scoped, week, resolve);
  if (observed(week) < 3 || ms < 60 * minute) return null;
  let diff = null;
  if (settings.since <= before[0] && observed(before) >= 3 && Math.abs(observed(week) - observed(before)) <= 2) {
    const prior = summarize(scoped, before, resolve).ms;
    diff = ms - prior;
    if (Math.abs(diff) < Math.max(15 * minute, prior * .05)) diff = 0;
  }
  const [first] = sites.sort((a, b) => b.ms - a.ms || b.n - a.n);
  // Hidden sites count in the total, as in the report, but are never named.
  const privateSites = [...hidden].map(h => h.replace(/^www\./, ''));
  const top = excluded(first.host, privateSites) ? null : label(first.label || first.host) || first.host;
  return {ms, diff, top};
}
// One short line: a week much like the one before is not compared.
export function formatWeekly({ms, diff, top}, t, duration) {
  const lead = diff
    ? t(diff > 0 ? 'w_more' : 'w_less', duration(ms), duration(Math.abs(diff)))
    : t('w_total', duration(ms));
  return top ? t('w_top', lead, top) : lead;
}
export function dailyReportURL(now) {
  return './activity.html?period=yesterday&date='+dates(now,2)[0];
}
function bucket(data, day, resolve, hidden) {
  if (!data[day]) return null;
  const summary = summarize(data,[day],resolve);
  const sites = new Map(), groupDetails = new Map();
  let privateTime=false;
  for (const row of summary.sites) {
    if (!row.ms && !row.n) continue;
    const privateSite = excluded(row.host,hidden);
    if (privateSite && row.ms) privateTime=true;
    sites.set(row.host,{name:label(row.label || row.host)||row.host,ms:row.ms,n:row.n,privateSite});
    if (row.customCategory && row.categoryLabel) {
      const g=groupDetails.get(row.cat)||{name:label(row.categoryLabel),size:0,privateSite:false};
      g.size++;
      g.privateSite ||= privateSite;
      groupDetails.set(row.cat,g);
    }
  }
  if (!sites.size) return null;
  const groups = new Map(summary.cats
    .filter(row=>groupDetails.has(row.cat))
    .map(row=>[row.cat,{...groupDetails.get(row.cat),ms:row.ms}]));
  return {sites,groups,total:summary.ms,privateTime};
}

// No imputation: missing days and days without observations of the subject
// do not contribute to its reference value. Require 3 of 7 prior observed
// site days for 'usual'; with fewer observations compare exact adjacent dates.
export function dailyCandidates({now, data, settings}, resolve, hidden = []) {
  if (!settings?.enabled || !settings.since || !data) return [];
  const keys = dates(now, 32).slice(0, -1).reverse();
  if (settings.since > keys[0] || !data[keys[0]]) return [];
  const privateSites = [...new Set([...hidden].map(h=>h.replace(/^www\./,'')))];
  const scoped = reportScope(data,settings.blocked);
  const memo = new Map();
  const cached = host => {
    if (!memo.has(host)) memo.set(host, resolve(host));
    return memo.get(host);
  };
  const days = keys.map(d => d >= settings.since ? bucket(scoped,d,cached,privateSites) : null);
  const [yesterday, prior] = days;
  if (!yesterday) return [];
  const found = [];
  const emit = (id, kind, message, args, score, basis) =>
    found.push({ id, kind, message, args, score, basis });
  const delta = (id, subject, history, isGroup = false) => {
    const valid = history.slice(0,7).filter(s=>s?.ms > 0);
    const enough = valid.length >= 3;
    const base = enough ? typical(valid.map(x=>x.ms)) : history[0]?.ms;
    if (!base || !subject.ms) return;
    const diff = subject.ms - base, magnitude = Math.abs(diff);
    if (magnitude < (isGroup ? 25 : 15) * minute || magnitude < base * .4) return;
    if (!enough && (diff < 0 || isGroup)) return;
    const message = !enough ? 'd_prev' : diff > 0 ? 'd_up' : 'd_down';
    emit(id, isGroup ? 'category' : 'duration', message,
      [isGroup ? '“' + subject.name + '”' : subject.name, {minutes:magnitude}],
      (isGroup ? 58 : 47) + Math.min(25, magnitude / (3*minute)), enough ? valid.length : 1);
  };
  for (const [id, s] of yesterday.sites) {
    if (s.privateSite) continue;
    const h = days.slice(1).map(d=>d?.sites.get(id));
    const p = h[0], name = s.name;
    delta(id,s,h);
    const trend = [h[2],h[1],p,s];
    if (trend.every((v,i)=>v?.ms>0 && (!i || v.ms-trend[i-1].ms>=3*minute)) &&
        s.ms-h[2].ms >= 20*minute && s.ms >= h[2].ms*1.5) {
      emit(id,'trend','d_trend',[name,{minutes:h[2].ms},{minutes:s.ms}],85,4);
    }
    if (p && !yesterday.privateTime && !prior.privateTime && prior.total >= 10*minute) {
      const extra = yesterday.total - prior.total;
      const part = s.ms - p.ms;
      if (extra >= 25*minute && part >= .6*extra && Math.round(part/minute) < Math.round(extra/minute)) {
        emit(id,'share','d_share',[name,{minutes:part},{minutes:extra}],70+10*part/extra,1);
      }
    }
    if (p?.n >= 6 && s.n>0 && 2*s.n <= p.n && s.ms - p.ms >= 15*minute) {
      emit(id,'inverse','d_inverse',[name,{minutes:s.ms-p.ms}],87,1);
    }
    // A missing calendar day breaks the evidence of absence.
    const gap = h.findIndex(Boolean) + 1;
    if (gap >= 7 && s.ms >= 15*minute && days.slice(1,gap).every(Boolean)) {
      emit(id,'return','d_return',[name,gap,{minutes:s.ms}],78+Math.min(10,gap/3),gap);
    }
    const counts = h.slice(0,7).filter(x=>x?.n>0).map(x=>x.n);
    if (counts.length >= 3) {
      const base = typical(counts);
      if (s.n >= 10 && s.n - base >= 7 && s.n >= 2*base) {
        emit(id,'count','d_count',[name,s.n,s.n/base],60+Math.min(21,3*s.n/base),counts.length);
      }
    } else if (s.n >= 20 && s.n >= 2*Math.max(1,...counts) &&
               s.n >= 2*Math.max(1,...[...yesterday.sites.values()].filter(x=>x!==s).map(x=>x.n))) {
      emit(id,'count','d_high',[name,s.n],44,counts.length);
    }
  }
  for (const [id, g] of yesterday.groups) {
    const samples=days.slice(1,8).map(d=>d?.groups.get(id));
    if (g.size>=2 && g.name && !g.privateSite && !samples.some(v=>v?.privateSite)) {
      delta(id,g,samples,true);
    }
  }
  return found.sort((a,b)=>b.score-a.score || (a.id<b.id?-1:a.id>b.id?1:a.kind.localeCompare(b.kind,'en')));
}

export function formatDaily(candidate, t, language) {
  const minutes = new Intl.NumberFormat(language,{style:'unit',unit:'minute',unitDisplay:'short'});
  const number = new Intl.NumberFormat(language,{maximumFractionDigits:1});
  return t(candidate.message, ...candidate.args.map(v =>
    typeof v === 'object' ? minutes.format(Math.round(v.minutes / minute)) :
    typeof v === 'number' ? number.format(v) : v));
}
