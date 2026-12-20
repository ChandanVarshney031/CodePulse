export interface DiscordApplicationCommandDefinition {
  name: string;
  description: string;
  type: 1;
  options?: Array<{
    name: string;
    description: string;
    type: 3 | 6;
    required?: boolean;
    choices?: Array<{ name: string; value: string }>;
  }>;
}

export const DISCORD_SLASH_COMMANDS: DiscordApplicationCommandDefinition[] = [
  {
    name: 'rank',
    description: "Check a developer's CodePulse level, XP, and global rank",
    type: 1,
    options: [
      {
        name: 'user',
        description: 'Discord user to inspect (defaults to you)',
        type: 6, // USER
        required: false,
      },
    ],
  },
  {
    name: 'stats',
    description: "View a developer's CodePulse coding stats and activity",
    type: 1,
    options: [
      {
        name: 'user',
        description: 'Discord user to inspect (defaults to you)',
        type: 6, // USER
        required: false,
      },
    ],
  },
  {
    name: 'battle',
    description: 'Challenge a linked friend to a head-to-head CodePulse battle',
    type: 1,
    options: [
      {
        name: 'opponent',
        description: 'Discord user to challenge',
        type: 6, // USER
        required: true,
      },
      {
        name: 'category',
        description: 'Battle focus category',
        type: 3, // STRING
        required: false,
        choices: [
          { name: 'Algorithms', value: 'Algorithms' },
          { name: 'Full-Stack', value: 'Full-Stack' },
          { name: 'Frontend', value: 'Frontend' },
          { name: 'Backend', value: 'Backend' },
          { name: 'Open Source', value: 'Open Source' },
        ],
      },
    ],
  },
];
