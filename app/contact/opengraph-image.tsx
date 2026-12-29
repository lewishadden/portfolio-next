import { ogContentType, ogSize, renderPageCard } from '@/app/_og/OgImage';

export const alt = 'Contact Lewis Hadden, freelance React and Next.js developer';
export const size = ogSize;
export const contentType = ogContentType;

export default function OpenGraphImage() {
  return renderPageCard({
    station: 'contact',
    label: 'Contact',
    title: ['Let’s work', 'together'],
    text: ['Available for freelance and permanent', 'work, remote across the UK and EU.'],
  });
}
