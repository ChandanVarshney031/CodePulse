export interface WeeklyDigestData {
  username: string;
  name: string;
  weekKey?: string;
  xpGainedThisWeek: number;
  currentXp?: number;
  currentLevel?: number;
  challengesCompletedThisWeek: number;
  completedChallengeTitles?: string[];
  commitsThisWeek: number;
  prsThisWeek: number;
  starsGainedThisWeek: number;
  rankCurrent: number;
  rankDelta: number;
  recommendedRival: {
    username: string;
    score: number;
    avatarUrl?: string;
  } | null;
  activeQuest: {
    title: string;
    progress: number;
    goal: number;
  } | null;
  unsubscribeUrl: string;
  settingsUrl?: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatRankDelta(rankDelta: number): { symbol: string; color: string } {
  if (rankDelta > 0) {
    return { symbol: `▲ ${rankDelta} positions`, color: '#10b981' };
  }
  if (rankDelta < 0) {
    return { symbol: `▼ ${Math.abs(rankDelta)} positions`, color: '#ef4444' };
  }
  return { symbol: 'No change', color: '#94a3b8' };
}

export function renderWeeklyDigestHtml(data: WeeklyDigestData): string {
  const { symbol: rankDeltaLabel, color: rankColor } = formatRankDelta(
    data.rankDelta,
  );
  const displayName = escapeHtml(data.name || data.username);
  const safeUsername = escapeHtml(data.username);
  const safeUnsubscribeUrl = escapeHtml(data.unsubscribeUrl);
  const safeSettingsUrl = escapeHtml(
    data.settingsUrl || 'http://localhost:3000/settings',
  );
  const rankDisplay = data.rankCurrent > 0 ? `#${data.rankCurrent}` : 'Unranked';
  const completedTitles = (data.completedChallengeTitles ?? []).slice(0, 3);

  const rivalSection = data.recommendedRival
    ? `
      <div class="card-section">
        <div class="card-title">⚔️ Recommended Battle Rival</div>
        <div class="rival-box">
          <div>
            <strong style="color: #f1f5f9; font-size: 15px;">@${escapeHtml(data.recommendedRival.username)}</strong>
            <div style="font-size: 12px; color: #94a3b8;">Rating: ${data.recommendedRival.score} XP</div>
          </div>
          <a href="http://localhost:3000/battles/create?target=${encodeURIComponent(data.recommendedRival.username)}" class="btn-action">Challenge</a>
        </div>
      </div>`
    : '';

  const questSection =
    data.activeQuest && data.activeQuest.goal > 0
      ? `
      <div class="card-section">
        <div class="card-title">🎯 Active Quest Progress</div>
        <div style="display: flex; justify-content: space-between; font-size: 13px; color: #e2e8f0;">
          <span>${escapeHtml(data.activeQuest.title)}</span>
          <span>${data.activeQuest.progress} / ${data.activeQuest.goal}</span>
        </div>
        <div class="progress-bar-bg">
          <div class="progress-bar-fill" style="width: ${Math.min(100, Math.round((data.activeQuest.progress / data.activeQuest.goal) * 100))}%;"></div>
        </div>
      </div>`
      : '';

  const completedListHtml =
    completedTitles.length > 0
      ? `<ul style="margin: 10px 0 0; padding-left: 18px; color: #cbd5e1; font-size: 13px;">${completedTitles
          .map((title) => `<li>${escapeHtml(title)}</li>`)
          .join('')}</ul>`
      : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Your CodePulse Weekly Digest</title>
  <style>
    body {
      background-color: #0b0f19;
      color: #e2e8f0;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
      margin: 0;
      padding: 0;
      -webkit-font-smoothing: antialiased;
    }
    .wrapper {
      max-width: 600px;
      margin: 20px auto;
      background: #111827;
      border: 1px solid #1f2937;
      border-radius: 16px;
      overflow: hidden;
      box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.5);
    }
    .header {
      background: linear-gradient(135deg, #4f46e5 0%, #7c3aed 100%);
      padding: 32px 24px;
      text-align: center;
    }
    .header h1 {
      margin: 0;
      color: #ffffff;
      font-size: 26px;
      font-weight: 800;
      letter-spacing: -0.5px;
    }
    .header p {
      margin: 8px 0 0;
      color: #c7d2fe;
      font-size: 14px;
    }
    .content {
      padding: 32px 24px;
    }
    .greeting {
      font-size: 18px;
      font-weight: 600;
      margin-bottom: 24px;
      color: #f8fafc;
    }
    .stats-grid {
      display: table;
      width: 100%;
      margin-bottom: 20px;
    }
    .stat-box {
      display: table-cell;
      width: 33.33%;
      background: #1f2937;
      border: 1px solid #374151;
      border-radius: 12px;
      padding: 16px;
      text-align: center;
    }
    .stat-number {
      font-size: 24px;
      font-weight: 800;
      color: #60a5fa;
      margin-bottom: 4px;
    }
    .stat-label {
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: #9ca3af;
    }
    .rank-banner {
      background: #182234;
      border: 1px solid #2563eb;
      border-radius: 12px;
      padding: 16px 20px;
      margin-bottom: 24px;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .card-section {
      background: #1e293b;
      border: 1px solid #334155;
      border-radius: 12px;
      padding: 20px;
      margin-bottom: 24px;
    }
    .card-title {
      font-size: 14px;
      font-weight: 700;
      color: #94a3b8;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      margin-bottom: 12px;
    }
    .rival-box {
      display: flex;
      align-items: center;
      justify-content: space-between;
    }
    .btn-action {
      display: inline-block;
      background: #6366f1;
      color: #ffffff;
      padding: 8px 16px;
      border-radius: 8px;
      text-decoration: none;
      font-weight: 600;
      font-size: 13px;
    }
    .progress-bar-bg {
      background: #334155;
      height: 8px;
      border-radius: 4px;
      overflow: hidden;
      margin: 10px 0;
    }
    .progress-bar-fill {
      background: #10b981;
      height: 100%;
    }
    .footer {
      border-top: 1px solid #1f2937;
      padding: 20px;
      text-align: center;
      font-size: 12px;
      color: #6b7280;
    }
    .footer a {
      color: #9ca3af;
      text-decoration: underline;
    }
  </style>
</head>
<body>
  <div class="wrapper">
    <div class="header">
      <h1>CodePulse Weekly Pulse</h1>
      <p>Your performance breakdown &amp; competitive intel${data.weekKey ? ` (${escapeHtml(data.weekKey)})` : ''}</p>
    </div>
    <div class="content">
      <div class="greeting">Hey ${displayName} (@${safeUsername}), here is your weekly summary:</div>

      <table class="stats-grid" cellspacing="8">
        <tr>
          <td class="stat-box">
            <div class="stat-number">+${data.xpGainedThisWeek}</div>
            <div class="stat-label">XP Gained</div>
          </td>
          <td class="stat-box">
            <div class="stat-number">${data.challengesCompletedThisWeek}</div>
            <div class="stat-label">Challenges Done</div>
          </td>
          <td class="stat-box">
            <div class="stat-number">${rankDisplay}</div>
            <div class="stat-label">Global Rank</div>
          </td>
        </tr>
      </table>

      <div class="rank-banner">
        <div>
          <div style="font-size: 12px; color: #94a3b8;">Weekly Rank Change</div>
          <div style="font-size: 20px; font-weight: 800; color: #f8fafc;">${rankDisplay}</div>
        </div>
        <div style="font-size: 16px; font-weight: 700; color: ${rankColor};">
          ${rankDeltaLabel}
        </div>
      </div>

      <table class="stats-grid" cellspacing="8">
        <tr>
          <td class="stat-box">
            <div class="stat-number">${data.commitsThisWeek}</div>
            <div class="stat-label">Commits</div>
          </td>
          <td class="stat-box">
            <div class="stat-number">${data.prsThisWeek}</div>
            <div class="stat-label">Pull Requests</div>
          </td>
          <td class="stat-box">
            <div class="stat-number">${data.starsGainedThisWeek}</div>
            <div class="stat-label">Stars Gained</div>
          </td>
        </tr>
      </table>

      <div class="card-section">
        <div class="card-title">🏆 Progress Snapshot</div>
        <div style="font-size: 13px; color: #e2e8f0;">
          Level ${data.currentLevel ?? 1} &middot; Total XP: ${data.currentXp ?? 0} &middot; Challenges Completed This Week: ${data.challengesCompletedThisWeek}
        </div>
        ${completedListHtml}
      </div>

      ${rivalSection}
      ${questSection}
    </div>
    <div class="footer">
      <p>You received this email because you opted into weekly performance digests.</p>
      <p><a href="${safeUnsubscribeUrl}">Unsubscribe from Weekly Digest</a> | <a href="${safeSettingsUrl}">Notification Settings</a></p>
    </div>
  </div>
</body>
</html>`;
}

export function renderWeeklyDigestText(data: WeeklyDigestData): string {
  const { symbol: rankDeltaLabel } = formatRankDelta(data.rankDelta);
  const rankDisplay = data.rankCurrent > 0 ? `#${data.rankCurrent}` : 'Unranked';
  const lines = [
    `CodePulse Weekly Digest${data.weekKey ? ` (${data.weekKey})` : ''}`,
    `Hey ${data.name || data.username} (@${data.username}), here is your weekly summary:`,
    `- XP Gained: +${data.xpGainedThisWeek} XP (Level ${data.currentLevel ?? 1}, Total ${data.currentXp ?? 0} XP)`,
    `- Rank: ${rankDisplay} (${rankDeltaLabel})`,
    `- Challenges Completed: ${data.challengesCompletedThisWeek}`,
    `- Activity: ${data.commitsThisWeek} commits, ${data.prsThisWeek} pull requests, ${data.starsGainedThisWeek} stars`,
  ];

  if (data.completedChallengeTitles && data.completedChallengeTitles.length > 0) {
    lines.push(
      `- Completed Challenges: ${data.completedChallengeTitles.slice(0, 3).join(', ')}`,
    );
  }
  if (data.recommendedRival) {
    lines.push(
      `- Recommended Rival: @${data.recommendedRival.username} (${data.recommendedRival.score} XP)`,
    );
  }
  if (data.activeQuest) {
    lines.push(
      `- Active Quest: ${data.activeQuest.title} (${data.activeQuest.progress}/${data.activeQuest.goal})`,
    );
  }
  lines.push('');
  lines.push(`Unsubscribe immediately: ${data.unsubscribeUrl}`);
  return lines.join('\n');
}
