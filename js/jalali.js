/* jalali.js — Gregorian <-> Jalali (Shamsi) conversion, dependency-free */
'use strict';

const Jalali = (() => {
  const FA_MONTHS = ['فروردین','اردیبهشت','خرداد','تیر','مرداد','شهریور','مهر','آبان','آذر','دی','بهمن','اسفند'];
  const FA_WEEKDAYS = ['یکشنبه','دوشنبه','سه‌شنبه','چهارشنبه','پنجشنبه','جمعه','شنبه'];

  function div(a, b) { return Math.trunc(a / b); }

  function g2d(gy, gm, gd) {
    let d = div((gy + div(gm - 8, 6) + 100100) * 1461, 4)
      + div(153 * ((gm + 9) % 12) + 2, 5)
      + gd - 34840408;
    d = d - div(div(gy + div(gm - 8, 6) + 100100, 100) * 3, 4) + 752;
    return d;
  }

  function d2g(jdn) {
    let j = 4 * jdn + 139361631;
    j = j + div(div(4 * jdn + 183187720, 146097) * 3, 4) * 4 - 3908;
    const i = div((j % 1461), 4) * 5 + 308;
    const gd = div(i % 153, 5) + 1;
    const gm = (div(i, 153) % 12) + 1;
    const gy = div(j, 1461) - 100100 + div(8 - gm, 6);
    return [gy, gm, gd];
  }

  function g2j(gy, gm, gd) {
    return d2j(g2d(gy, gm, gd));
  }

  function j2g(jy, jm, jd) {
    return d2g(j2d(jy, jm, jd));
  }

  function jalCal(jy) {
    const breaks = [-61,9,38,199,426,686,756,818,1111,1181,1210,1635,2060,2097,2192,2262,2324,2394,2456,3178];
    const bl = breaks.length;
    const gy = jy + 621;
    let leapJ = -14, jp = breaks[0];
    if (jy < jp || jy >= breaks[bl - 1]) throw new Error('Invalid Jalali year ' + jy);
    let jump = 0;
    for (let i = 1; i < bl; i += 1) {
      const jm = breaks[i];
      jump = jm - jp;
      if (jy < jm) break;
      leapJ = leapJ + div(jump, 33) * 8 + div(jump % 33, 4);
      jp = jm;
    }
    let n = jy - jp;
    leapJ = leapJ + div(n, 33) * 8 + div((n % 33) + 3, 4);
    if ((jump % 33) === 4 && (jump - n) === 4) leapJ += 1;
    const leapG = div(gy, 4) - div((div(gy, 100) + 1) * 3, 4) - 150;
    const march = 20 + leapJ - leapG;
    if (jump - n < 6) n = n - jump + div(jump + 4, 33) * 33;
    let leap = ((n + 1) % 33 - 1) % 4;
    if (leap === -1) leap = 4;
    return { leap, gy, march };
  }

  function j2d(jy, jm, jd) {
    const r = jalCal(jy);
    return g2d(r.gy, 3, r.march) + (jm - 1) * 31 - div(jm, 7) * (jm - 7) + jd - 1;
  }

  function d2j(jdn) {
    let gy = d2g(jdn)[0];
    let jy = gy - 621;
    let r = jalCal(jy);
    let jdn1f = g2d(r.gy, 3, r.march);
    let k = jdn - jdn1f;
    if (k >= 0) {
      if (k <= 185) {
        const jm = 1 + div(k, 31);
        const jd = (k % 31) + 1;
        return [jy, jm, jd];
      } else {
        k -= 186;
      }
    } else {
      jy -= 1;
      k += 179 + (isLeapJY(jy) ? 1 : 0);
    }
    const jm = 7 + div(k, 30);
    const jd = (k % 30) + 1;
    return [jy, jm, jd];
  }

  function isLeapJY(jy) {
    return jalCal(jy).leap === 0;
  }

  function today() {
    const d = new Date();
    return g2j(d.getFullYear(), d.getMonth() + 1, d.getDate());
  }

  function todayString() {
    const [jy, jm, jd] = today();
    return `${jy}/${Utils.pad2(jm)}/${Utils.pad2(jd)}`;
  }

  function toFaString([jy, jm, jd]) {
    return Utils.toFaDigits(`${jy}/${Utils.pad2(jm)}/${Utils.pad2(jd)}`);
  }

  function parseJalaliString(str) {
    const en = Utils.toEnDigits(str).trim();
    const m = en.match(/^(\d{3,4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/);
    if (!m) return null;
    return [parseInt(m[1], 10), parseInt(m[2], 10), parseInt(m[3], 10)];
  }

  function jalaliToGregorianDate(jy, jm, jd) {
    const [gy, gm, gd] = j2g(jy, jm, jd);
    return new Date(gy, gm - 1, gd);
  }

  function monthName(jm) { return FA_MONTHS[jm - 1] || ''; }
  function weekdayName([jy, jm, jd]) {
    const g = jalaliToGregorianDate(jy, jm, jd);
    return FA_WEEKDAYS[g.getDay()];
  }

  function compare(a, b) {
    // a, b: [jy,jm,jd]
    if (a[0] !== b[0]) return a[0] - b[0];
    if (a[1] !== b[1]) return a[1] - b[1];
    return a[2] - b[2];
  }

  function addDays([jy, jm, jd], days) {
    const jdn = j2d(jy, jm, jd) + days;
    return d2j(jdn);
  }

  function startOfWeek(jdate) {
    // Persian week starts Saturday
    const g = jalaliToGregorianDate(...jdate);
    const dow = g.getDay(); // 0=Sun..6=Sat
    const diff = (dow + 1) % 7; // days since Saturday
    return addDays(jdate, -diff);
  }

  function startOfMonth([jy, jm]) { return [jy, jm, 1]; }
  function daysInMonth(jy, jm) {
    if (jm <= 6) return 31;
    if (jm <= 11) return 30;
    return isLeapJY(jy) ? 30 : 29;
  }

  return {
    FA_MONTHS, FA_WEEKDAYS,
    g2j, j2g, today, todayString, toFaString, parseJalaliString,
    jalaliToGregorianDate, monthName, weekdayName, compare, addDays,
    startOfWeek, startOfMonth, daysInMonth, isLeapJY,
  };
})();
