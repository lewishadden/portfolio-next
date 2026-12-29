import { ogContentType, ogSize, renderPageCard } from '@/app/_og/OgImage';

export const alt = 'About Lewis Hadden, senior full stack engineer in Peterborough, UK';
export const size = ogSize;
export const contentType = ogContentType;

export default function OpenGraphImage() {
  return renderPageCard({
    station: 'about',
    label: 'About',
    title: ['Hi, I’m Lewis'],
    text: ['A senior full stack engineer with nine', 'years of React, Next.js and Azure.'],
  });
}
