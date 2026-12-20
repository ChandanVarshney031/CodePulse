import badgeScenario from './badge.k6.js';
import developerScenario from './developer.k6.js';

export const options = {
  scenarios: {
    badge_burst: {
      executor: 'ramping-vus',
      exec: 'runBadge',
      startVUs: 0,
      stages: [
        { duration: '10s', target: Number(__ENV.BADGE_RAMP_VUS || 20) },
        { duration: '25s', target: Number(__ENV.BADGE_PEAK_VUS || 50) },
        { duration: '10s', target: 0 },
      ],
    },
    developer_compare: {
      executor: 'ramping-vus',
      exec: 'runDeveloper',
      startVUs: 0,
      stages: [
        { duration: '10s', target: Number(__ENV.DEV_RAMP_VUS || 15) },
        { duration: '25s', target: Number(__ENV.DEV_PEAK_VUS || 30) },
        { duration: '10s', target: 0 },
      ],
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    'http_req_duration{scenario:badge_burst}': ['p(95)<250', 'p(99)<500'],
    'http_req_duration{scenario:developer_compare}': ['p(95)<500', 'p(99)<1000'],
    checks: ['rate>0.99'],
  },
};

export function runBadge() {
  badgeScenario();
}

export function runDeveloper() {
  developerScenario();
}
