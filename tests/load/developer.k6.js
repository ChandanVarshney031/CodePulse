import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE_URL = (__ENV.BASE_URL || 'http://127.0.0.1:3000').replace(/\/+$/, '');
const USERS = ['octocat', 'torvalds', 'gaearon', 'sindresorhus', 'tj'];

export const options = {
  stages: [
    { duration: '10s', target: Number(__ENV.DEV_RAMP_VUS || 15) },
    { duration: '25s', target: Number(__ENV.DEV_PEAK_VUS || 30) },
    { duration: '10s', target: 0 },
  ],
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<500', 'p(99)<1000'],
    checks: ['rate>0.99'],
  },
};

export default function () {
  const username = USERS[(__VU + __ITER) % USERS.length];
  // 90% shared cached server-token path; 10% synthetic non-real user token to exercise cache bypass
  const useSyntheticUserToken = __ITER % 10 === 0;
  const headers = useSyntheticUserToken
    ? { Authorization: `Bearer mock-user-token-${__VU}` }
    : {};

  const res = http.get(
    `${BASE_URL}/api/github/developer?username=${encodeURIComponent(username)}`,
    { headers, tags: { endpoint: 'developer' } },
  );

  check(res, {
    'developer status is 200': (r) => r.status === 200,
    'developer payload includes username and score': (r) => {
      try {
        const parsed = r.json();
        return Boolean(parsed && parsed.username && typeof parsed.score === 'number');
      } catch {
        return false;
      }
    },
    'developer cache policy header matches token class': (r) => {
      const cc = String(r.headers['Cache-Control'] || '');
      return useSyntheticUserToken
        ? cc.includes('no-store')
        : cc.includes('public');
    },
  });

  sleep(0.1);
}
