import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE_URL = (__ENV.BASE_URL || 'http://127.0.0.1:3000').replace(/\/+$/, '');
const USERS = ['octocat', 'torvalds', 'gaearon', 'sindresorhus', 'tj'];
const THEMES = ['dark', 'light'];

export const options = {
  stages: [
    { duration: '10s', target: Number(__ENV.BADGE_RAMP_VUS || 20) },
    { duration: '25s', target: Number(__ENV.BADGE_PEAK_VUS || 50) },
    { duration: '10s', target: 0 },
  ],
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<250', 'p(99)<500'],
    checks: ['rate>0.99'],
  },
};

export default function () {
  const username = USERS[(__VU + __ITER) % USERS.length];
  const theme = THEMES[__ITER % THEMES.length];

  const res = http.get(
    `${BASE_URL}/api/badge/${encodeURIComponent(username)}?theme=${theme}`,
    { tags: { endpoint: 'badge' } },
  );

  check(res, {
    'badge status is 200': (r) => r.status === 200,
    'badge content-type is svg': (r) =>
      String(r.headers['Content-Type'] || '').includes('image/svg+xml'),
    'badge body contains valid svg': (r) =>
      typeof r.body === 'string' &&
      r.body.startsWith('<svg') &&
      r.body.includes('</svg>'),
    'badge sets public cache-control': (r) =>
      String(r.headers['Cache-Control'] || '').includes('public'),
  });

  sleep(0.05);
}
