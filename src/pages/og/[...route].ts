import { getCollection } from 'astro:content';
import { OGImageRoute } from 'astro-og-canvas';
import { projects } from '../../data/projects';

const fontFiles = [
  './src/assets/fonts/Inter-Regular.ttf',
  './src/assets/fonts/Inter-Bold.ttf',
  './src/assets/fonts/JetBrainsMono-Regular.ttf',
  './src/assets/fonts/JetBrainsMono-Bold.ttf',
];

/** Clamp description to ~2 lines at 27px so the card stays scannable
 *  and never collides with the baked footer divider. */
function clampDescription(text: string, max = 140): string {
  const oneLine = text.replace(/\s+/g, ' ').trim();
  if (oneLine.length <= max) return oneLine;
  const cut = oneLine.slice(0, max);
  const lastSpace = cut.lastIndexOf(' ');
  const clipped = cut.slice(0, lastSpace > 80 ? lastSpace : max).trimEnd();
  return `${clipped.replace(/[,;:.—-]+$/, '').trimEnd()}…`;
}

/** Shrink long titles so they never blow out the 1200×630 frame. */
function titleSize(title: string): number {
  if (title.length <= 52) return 66;
  if (title.length <= 78) return 58;
  return 50;
}

const pages: Record<string, { title: string; description: string }> = {
  default: {
    title: 'Code is cheap. Speed and security aren’t.',
    description:
      'Notes and deep-dives on web performance, security engineering, and how resilient systems are built.',
  },
  guides: {
    title: 'Guides & Deep-Dives',
    description:
      'Why web systems slow down or leak — and how to build them cleanly from the ground up.',
  },
  benchmarks: {
    title: 'Starter Benchmarks',
    description:
      'Measured numbers for fondasi-go, fondasi-rust, and dulak — pick the right starter.',
  },
  'laravel-benchmark': {
    title: 'Laravel Benchmarks',
    description:
      'Same workload, three Laravel stacks on Postgres — laravel-go, laravel-rust, laravel-php.',
  },
  projects: {
    title: 'Open-Source Tools',
    description: 'Compact, production-ready starters and tools — boring architecture that scales.',
  },
};

for (const guide of await getCollection('guides')) {
  const slug = guide.id.replace(/\.md$/, '');
  pages[`guides/${slug}`] = { title: guide.data.title, description: guide.data.description };
}

for (const project of projects) {
  pages[`projects/${project.slug}`] = { title: project.name, description: project.tagline };
}

export const { getStaticPaths, GET } = await OGImageRoute({
  pages,

  getImageOptions: (_path, page) => ({
    title: page.title,
    description: clampDescription(page.description),
    fonts: fontFiles,
    font: {
      title: {
        families: ['Inter'],
        weight: 'Bold',
        size: titleSize(page.title),
        lineHeight: 1.08,
      },
      description: {
        families: ['Inter'],
        weight: 'Normal',
        color: [148, 163, 184],
        size: 27,
        lineHeight: 1.55,
      },
    },
    logo: {
      path: './src/assets/og/og-logo.png',
      size: [330],
    },
    bgGradient: [
      [13, 20, 32],
      [9, 12, 16],
    ],
    bgImage: {
      path: './src/assets/og/og-bg.png',
      fit: 'fill',
    },
    padding: 72,
  }),
});
