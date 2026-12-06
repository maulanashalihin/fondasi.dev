import { getCollection } from 'astro:content';
import { OGImageRoute } from 'astro-og-canvas';
import { projects } from '../../data/projects';

const fontFiles = [
  './src/assets/fonts/Inter-Regular.ttf',
  './src/assets/fonts/Inter-Bold.ttf',
  './src/assets/fonts/JetBrainsMono-Regular.ttf',
  './src/assets/fonts/JetBrainsMono-Bold.ttf',
];

const pages: Record<string, { title: string; description: string }> = {
  default: {
    title: 'fondasi.dev — Code is cheap. Speed and security aren’t.',
    description:
      'Notes and deep-dives on web performance, security engineering, and how resilient systems are built.',
  },
  guides: {
    title: 'Guides & Deep-Dives',
    description:
      'Practical explanations of why web systems slow down or leak — and how to build them cleanly from the ground up.',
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
    description: page.description,
    fonts: fontFiles,
    font: {
      title: { families: ['Inter'], weight: 'Bold', size: 72 },
      description: { families: ['Inter'], color: [148, 163, 184], size: 36 },
    },
    bgGradient: [
      [9, 12, 16],
      [15, 20, 28],
    ],
    border: { color: [16, 185, 129], width: 12, side: 'inline-start' },
    padding: 80,
  }),
});
